// ui/canvases.js — High-DPI interactive canvases for:
// 1) #spectrum-canvas: Draggable target chord bars, .bk eigenmode needles,
//    bro.ear measured partial peaks, cent error badges & click-to-solo modes.
// 2) #wave-canvas: Struck/bowed PCM waveform + Schroeder dB decay curve +
//    live autodiff convergence history (cents RMS & Focus-Quiet dB contrast).
// 3) #field-hud: Transparent vector HUD stacked over the GPU 'kernel' canvas
//    for draggable Quiet/Focus/Listener zones & live .bk probe() crosshairs.

import { fitCanvas } from "/lib/kit/gauges.js";
import { MODE_LABELS } from "/app/kernels/modal_physics.js";
import { CHAMBER_EXTENT } from "/app/kernels/wave_chamber.js";

const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

export function freqToNoteName(hz) {
  if (!Number.isFinite(hz) || hz <= 16) return '--';
  const midi = Math.round(69 + 12 * Math.log2(hz / 440));
  const note = NOTE_NAMES[((midi % 12) + 12) % 12];
  const oct = Math.floor(midi / 12) - 1;
  return `${note}${oct}`;
}

export function createSpectrumRack(canvas, { onDragTarget, onSoloMode }) {
  let state = null;
  let draggingIdx = -1;
  const minLog = Math.log2(75);
  const maxLog = Math.log2(4800);

  const padL = 42, padR = 18, padT = 36, padB = 26;

  function hzToX(hz, w) {
    const t = (Math.log2(Math.max(75, Math.min(4800, hz))) - minLog) / (maxLog - minLog);
    return padL + t * Math.max(10, w - padL - padR);
  }

  function xToHz(x, w) {
    const t = Math.max(0, Math.min(1, (x - padL) / Math.max(10, w - padL - padR)));
    return Math.pow(2, minLog + t * (maxLog - minLog));
  }

  function draw(nextState) {
    if (nextState) state = nextState;
    if (!state) return;
    const { ctx, w, h } = fitCanvas(canvas);
    ctx.clearRect(0, 0, w, h);

    // Subtle dark studio gradient background
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0c111b');
    bg.addColorStop(1, '#080b12');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const plotH = Math.max(20, h - padT - padB);
    const baseY = padT + plotH;

    // Musical octave grid lines
    const gridHz = [110, 220, 440, 880, 1760, 3520];
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    for (const f of gridHz) {
      const x = hzToX(f, w);
      ctx.strokeStyle = 'rgba(71, 95, 130, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, baseY);
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(`${f >= 1000 ? (f / 1000).toFixed(1) + 'k' : f} Hz`, x, h - 8);
    }

    // Horizontal baseline
    ctx.strokeStyle = 'rgba(100, 125, 165, 0.45)';
    ctx.beginPath();
    ctx.moveTo(padL, baseY);
    ctx.lineTo(w - padR, baseY);
    ctx.stroke();

    const { targetHz, modalHz, modeWeights, modeGains, ear, soloMode, familyKey } = state;
    const labels = MODE_LABELS[familyKey] || MODE_LABELS.bell;

    // 1. Draw bro.ear measured audio partials as translucent emerald/cyan glow halos
    if (ear && ear.partials) {
      for (const p of ear.partials) {
        if (!p.freqHz || p.freqHz < 75 || p.freqHz > 4800) continue;
        const x = hzToX(p.freqHz, w);
        const normDb = Math.max(0.12, Math.min(1.0, (p.peakDb + 58) / 56));
        const bh = normDb * plotH * 0.92;
        ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.fillRect(x - 6, baseY - bh, 12, bh);
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x - 5, baseY - bh);
        ctx.lineTo(x + 5, baseY - bh);
        ctx.stroke();
      }
    }

    // 2. Draw Target Chord Pillars (amber dashed target gates) and Live .bk Eigenmodes
    for (let k = 0; k < 8; k++) {
      const thz = targetHz[k];
      const mhz = modalHz[k];
      const wt = modeWeights[k];
      const gain = modeGains ? modeGains[k] : 0.7;
      if (thz < 75 || thz > 4800) continue;

      const tx = hzToX(thz, w);
      const mx = hzToX(mhz, w);
      const cents = 1200 * Math.log2(Math.max(24, mhz) / Math.max(24, thz));
      const absC = Math.abs(cents);
      const isSolo = soloMode === k;

      // Target bar height by weight
      const th = (0.28 + 0.65 * Math.min(1, wt / 3.8)) * plotH;

      // Target gate bracket
      ctx.save();
      ctx.strokeStyle = draggingIdx === k ? '#fef08a' : 'rgba(242, 184, 75, 0.62)';
      ctx.lineWidth = draggingIdx === k ? 2.5 : 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(tx, baseY);
      ctx.lineTo(tx, baseY - th);
      ctx.stroke();
      ctx.restore();

      // Target diamond handle at top
      ctx.fillStyle = draggingIdx === k ? '#fef08a' : '#f2b84b';
      ctx.beginPath();
      ctx.moveTo(tx, baseY - th - 5);
      ctx.lineTo(tx + 5, baseY - th);
      ctx.lineTo(tx, baseY - th + 5);
      ctx.lineTo(tx - 5, baseY - th);
      ctx.closePath();
      ctx.fill();

      // Pull arrow showing autodiff force vector (modal -> target)
      if (Math.abs(tx - mx) > 4 && wt > 0.25) {
        const ay = baseY - th * 0.55;
        ctx.strokeStyle = absC < 8 ? 'rgba(52, 211, 153, 0.65)' : 'rgba(251, 191, 36, 0.75)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(mx, ay);
        ctx.lineTo(tx, ay);
        ctx.stroke();
      }

      // Live .bk eigenmode needle
      const mh = (0.24 + 0.68 * Math.min(1, 0.35 + 0.65 * gain)) * plotH;
      const needleColor = isSolo ? '#f8fafc' : (absC < 6 ? '#34d399' : (absC < 25 ? '#fbbf24' : '#fb7185'));
      ctx.strokeStyle = needleColor;
      ctx.lineWidth = isSolo ? 3.5 : 2.5;
      ctx.beginPath();
      ctx.moveTo(mx, baseY);
      ctx.lineTo(mx, baseY - mh);
      ctx.stroke();

      // Cap dot
      ctx.fillStyle = needleColor;
      ctx.beginPath();
      ctx.arc(mx, baseY - mh, isSolo ? 4.5 : 3.2, 0, Math.PI * 2);
      ctx.fill();

      // Mode label & cent delta (only for top 5 or solo so labels never collide)
      if (k < 5 || isSolo) {
        ctx.font = isSolo ? 'bold 10px monospace' : '9px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#e2e8f0';
        const shortLbl = `M${k}`;
        ctx.fillText(shortLbl, mx, baseY - mh - 8);
        if (wt >= 0.5 || isSolo) {
          ctx.fillStyle = needleColor;
          const sign = cents >= 0 ? '+' : '';
          ctx.fillText(`${sign}${cents.toFixed(0)}¢`, mx, baseY - mh - 19);
        }
      }
    }

    // Legend along top-right, clear of the 'All Modes' / 'Solo M# (Clear)' button
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f2b84b';
    ctx.fillText('◆ Drag Target', w - 148, 20);
    ctx.fillStyle = '#34d399';
    ctx.fillText('● .bk Mode (Click=Solo)', w - 234, 20);
    ctx.fillStyle = '#7dd3fc';
    ctx.fillText('▮ bro.ear', w - 368, 20);

    // Axis label on left
    ctx.save();
    ctx.translate(14, padT + plotH * 0.5);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.fillText('Partial Energy', 0, 0);
    ctx.restore();
  }

  function hitTest(ev) {
    if (!state) return { target: -1, mode: -1 };
    const rect = canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const w = rect.width || 400;
    let bestT = -1, bestTDist = 16;
    let bestM = -1, bestMDist = 14;
    for (let k = 0; k < 8; k++) {
      const dt = Math.abs(x - hzToX(state.targetHz[k], w));
      if (dt < bestTDist) { bestTDist = dt; bestT = k; }
      const dm = Math.abs(x - hzToX(state.modalHz[k], w));
      if (dm < bestMDist) { bestMDist = dm; bestM = k; }
    }
    return { target: bestT, mode: bestM, x, w };
  }

  canvas.addEventListener('pointerdown', (ev) => {
    const hit = hitTest(ev);
    if (hit.target >= 0 && !ev.shiftKey) {
      draggingIdx = hit.target;
      canvas.setPointerCapture?.(ev.pointerId);
      draw();
    } else if (hit.mode >= 0 && onSoloMode) {
      onSoloMode(hit.mode === state.soloMode ? -1 : hit.mode);
    }
  });

  canvas.addEventListener('pointermove', (ev) => {
    if (draggingIdx < 0 || !state) return;
    const rect = canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const newHz = xToHz(x, rect.width || 400);
    if (onDragTarget) onDragTarget(draggingIdx, newHz);
  });

  canvas.addEventListener('pointerup', () => {
    draggingIdx = -1;
    draw();
  });

  canvas.addEventListener('dblclick', (ev) => {
    const hit = hitTest(ev);
    if (hit.mode >= 0 && onSoloMode) onSoloMode(hit.mode === state.soloMode ? -1 : hit.mode);
  });

  return { draw };
}

export function createWaveConvergenceScope(canvas) {
  function draw({ clip, ear, tuningHistory, chamberHistory }) {
    const { ctx, w, h } = fitCanvas(canvas);
    ctx.clearRect(0, 0, w, h);

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0c111b');
    bg.addColorStop(1, '#080b12');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const topY = 34;
    const midY = topY + (h - topY - 12) * 0.52;
    const botY = h - 14;
    const padX = 12;
    const plotW = Math.max(20, w - padX * 2);

    // ── Upper half: Time-domain rendered PCM waveform from SynthGraph ──
    const waveCy = (topY + midY) * 0.5;
    const waveHalfH = (midY - topY) * 0.44;

    ctx.strokeStyle = 'rgba(71, 95, 130, 0.30)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, waveCy);
    ctx.lineTo(w - padX, waveCy);
    ctx.stroke();

    const samples = clip ? (clip.getChannelData ? clip.getChannelData(0) : (clip.samples || clip)) : null;
    if (samples && samples.length > 64) {
      // Show crisp 48 ms attack transient so individual modal beat cycles are visible
      const sr = clip.sampleRate || 48000;
      const nShow = Math.min(samples.length, Math.floor(sr * 0.048));
      let peak = 0.05;
      for (let j = 0; j < nShow; j++) {
        const a = Math.abs(samples[j]);
        if (a > peak) peak = a;
      }
      const normScale = (waveHalfH * 0.84) / peak;

      // Subtle filled waveform silhouette
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.beginPath();
      ctx.moveTo(padX, waveCy);
      const pts = Math.min(480, Math.floor(plotW));
      for (let i = 0; i < pts; i++) {
        const idx = Math.min(nShow - 1, Math.floor((i / Math.max(1, pts - 1)) * (nShow - 1)));
        const x = padX + (i / Math.max(1, pts - 1)) * plotW;
        const y = waveCy - samples[idx] * normScale;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(padX + plotW, waveCy);
      ctx.closePath();
      ctx.fill();

      // Crisp cyan oscilloscope trace
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      for (let i = 0; i < pts; i++) {
        const idx = Math.min(nShow - 1, Math.floor((i / Math.max(1, pts - 1)) * (nShow - 1)));
        const x = padX + (i / Math.max(1, pts - 1)) * plotW;
        const y = waveCy - samples[idx] * normScale;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Overlay bro.ear full-duration decay envelope in burnished amber
      if (ear && ear.timeline && ear.timeline.length > 1) {
        ctx.strokeStyle = '#f2b84b';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        for (let i = 0; i < ear.timeline.length; i++) {
          const sl = ear.timeline[i];
          const x = padX + (i / (ear.timeline.length - 1)) * plotW;
          const dbNorm = Math.max(0, Math.min(1, (sl.rmsDb + 60) / 60));
          const y = midY - 4 - dbNorm * (midY - topY - 8);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      ctx.font = '9px monospace';
      ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
      ctx.textAlign = 'left';
      ctx.fillText('0–48 ms transient', padX + 2, topY + 10);
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(242, 184, 75, 0.85)';
      ctx.fillText('bro.ear RMS decay', w - padX - 2, topY + 10);
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Strike sculpture to capture 48 kHz SynthGraph waveform', w * 0.5, waveCy + 4);
    }

    // Divider between waveform and autodiff convergence plot
    ctx.strokeStyle = 'rgba(71, 95, 130, 0.45)';
    ctx.beginPath();
    ctx.moveTo(padX, midY + 4);
    ctx.lineTo(w - padX, midY + 4);
    ctx.stroke();

    // ── Lower half: Live Autodiff Optimization Trajectories ──
    const convTop = midY + 18;
    const convH = Math.max(24, botY - convTop);
    ctx.font = '10px monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f2b84b';
    const tuneLbl = tuningHistory && tuningHistory.length > 1
      ? `Tuning Error: ${tuningHistory[0].toFixed(0)}¢ → ${tuningHistory[tuningHistory.length - 1].toFixed(1)}¢`
      : 'Tuning Error (¢ RMS)';
    ctx.fillText(tuneLbl, padX, midY + 15);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#34d399';
    const roomLbl = chamberHistory && chamberHistory.length > 1
      ? `Room Δ: ${chamberHistory[0].toFixed(1)} → +${chamberHistory[chamberHistory.length - 1].toFixed(1)} dB`
      : 'Room Contrast (ΔdB)';
    ctx.fillText(roomLbl, w - padX, midY + 15);

    if (tuningHistory && tuningHistory.length > 1) {
      const maxC = Math.max(40, tuningHistory[0], ...tuningHistory);
      ctx.strokeStyle = '#f2b84b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < tuningHistory.length; i++) {
        const x = padX + (i / (tuningHistory.length - 1)) * plotW;
        const y = botY - (Math.min(maxC, tuningHistory[i]) / maxC) * convH;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    if (chamberHistory && chamberHistory.length > 1) {
      const maxDb = Math.max(18, ...chamberHistory);
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < chamberHistory.length; i++) {
        const x = padX + (i / (chamberHistory.length - 1)) * plotW;
        const norm = Math.max(0, Math.min(1, (chamberHistory[i] + 2) / (maxDb + 2)));
        const y = botY - norm * convH;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  return { draw };
}

export function createFieldHudOverlay(canvas, { onMoveZone, onHoverField }) {
  let dragTarget = null; // 'quiet' | 'focus' | 'listener'
  let lastState = null;

  function worldToPx(x, z, w, h) {
    return [
      ((x / CHAMBER_EXTENT) * 0.5 + 0.5) * w,
      ((z / CHAMBER_EXTENT) * 0.5 + 0.5) * h,
    ];
  }

  function pxToWorld(px, py, w, h) {
    return [
      ((px / Math.max(1, w)) * 2.0 - 1.0) * CHAMBER_EXTENT,
      ((py / Math.max(1, h)) * 2.0 - 1.0) * CHAMBER_EXTENT,
    ];
  }

  function draw(state) {
    if (state) lastState = state;
    if (!lastState) return;
    const { ctx, w, h } = fitCanvas(canvas);
    ctx.clearRect(0, 0, w, h);

    const { fieldMode, quietZone, focusZone, listenerPos, zoneStats, hoverPx } = lastState;

    const drawBadge = (text, cx, cy, fg, border) => {
      ctx.font = 'bold 10px monospace';
      const tw = ctx.measureText(text).width + 10;
      const bx = cx - tw * 0.5;
      const by = cy - 11;
      ctx.fillStyle = 'rgba(8, 12, 22, 0.82)';
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(bx, by, tw, 15, 4);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = fg;
      ctx.fillText(text, cx, cy);
    };

    if (fieldMode === 'chamber') {
      // Instrument origin marker at (0, 0)
      const [sx, sy] = worldToPx(0, 0, w, h);
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(sx, sy, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(sx - 9, sy); ctx.lineTo(sx + 9, sy);
      ctx.moveTo(sx, sy - 9); ctx.lineTo(sx, sy + 9);
      ctx.stroke();

      // Quiet Zone circle (indigo)
      const [qx, qy] = worldToPx(quietZone.x, quietZone.z, w, h);
      const qr = (quietZone.r / (CHAMBER_EXTENT * 2)) * Math.min(w, h);
      ctx.fillStyle = 'rgba(99, 102, 241, 0.18)';
      ctx.strokeStyle = '#818cf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(qx, qy, qr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawBadge(`QUIET ${zoneStats ? zoneStats.quietDb.toFixed(1) : '--'} dB`, qx, qy - qr - 6, '#e0e7ff', 'rgba(129, 140, 248, 0.65)');

      // Focus Zone circle (gold)
      const [fx, fy] = worldToPx(focusZone.x, focusZone.z, w, h);
      const fr = (focusZone.r / (CHAMBER_EXTENT * 2)) * Math.min(w, h);
      ctx.fillStyle = 'rgba(242, 184, 75, 0.18)';
      ctx.strokeStyle = '#f2b84b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(fx, fy, fr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawBadge(`FOCUS ${zoneStats ? zoneStats.focusDb.toFixed(1) : '--'} dB`, fx, fy - fr - 6, '#fef3c7', 'rgba(242, 184, 75, 0.72)');

      // Listener marker (cyan diamond)
      const [lx, ly] = worldToPx(listenerPos[0], listenerPos[2], w, h);
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#082f49';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(lx, ly - 7);
      ctx.lineTo(lx + 7, ly);
      ctx.lineTo(lx, ly + 7);
      ctx.lineTo(lx - 7, ly);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      drawBadge('EAR', lx, ly + 21, '#bae6fd', 'rgba(56, 189, 248, 0.75)');
    } else {
      // Chladni axis labels
      ctx.font = '10px monospace';
      ctx.fillStyle = 'rgba(226, 232, 240, 0.80)';
      ctx.textAlign = 'left';
      ctx.fillText('u = 0 (Rim/End)', 10, h - 32);
      ctx.textAlign = 'right';
      ctx.fillText('u = 1 (Crown/End)', w - 10, h - 32);
    }

    // Hover reticle
    if (hoverPx) {
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(hoverPx[0], hoverPx[1], 7, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  canvas.addEventListener('pointerdown', (ev) => {
    if (!lastState || lastState.fieldMode !== 'chamber') return;
    const rect = canvas.getBoundingClientRect();
    const px = ev.clientX - rect.left;
    const py = ev.clientY - rect.top;
    const w = rect.width || 300, h = rect.height || 300;
    const [qx, qy] = worldToPx(lastState.quietZone.x, lastState.quietZone.z, w, h);
    const [fx, fy] = worldToPx(lastState.focusZone.x, lastState.focusZone.z, w, h);
    const [lx, ly] = worldToPx(lastState.listenerPos[0], lastState.listenerPos[2], w, h);
    if (Math.hypot(px - qx, py - qy) < 34) dragTarget = 'quiet';
    else if (Math.hypot(px - fx, py - fy) < 34) dragTarget = 'focus';
    else if (Math.hypot(px - lx, py - ly) < 22) dragTarget = 'listener';
    if (dragTarget) canvas.setPointerCapture?.(ev.pointerId);
  });

  canvas.addEventListener('pointermove', (ev) => {
    const rect = canvas.getBoundingClientRect();
    const px = ev.clientX - rect.left;
    const py = ev.clientY - rect.top;
    const w = rect.width || 300, h = rect.height || 300;
    if (dragTarget && onMoveZone) {
      const [wx, wz] = pxToWorld(px, py, w, h);
      onMoveZone(dragTarget, Math.max(-3.2, Math.min(3.2, wx)), Math.max(-3.2, Math.min(3.2, wz)));
    }
    if (onHoverField) {
      onHoverField(px / w, py / h, [px, py]);
    }
  });

  canvas.addEventListener('pointerup', () => { dragTarget = null; });
  canvas.addEventListener('pointerleave', () => {
    dragTarget = null;
    if (onHoverField) onHoverField(-1, -1, null);
  });

  return { draw };
}
