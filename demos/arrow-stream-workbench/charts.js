// Crisp HiDPI 2D charts + 3D Projected Lane & Spike Callouts for Telemetry Monitor.

import { CHANNEL_DEFS, MAX_RING_CHUNKS, laneX } from "./ingest.js";

function fitCanvas(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(16, Math.round(canvas.clientWidth || 360));
  const h = Math.max(16, Math.round(canvas.clientHeight || 130));
  const bw = Math.round(w * dpr);
  const bh = Math.round(h * dpr);
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { w, h, ctx };
}

export function drawSignalWindowChart(canvas, samples, focusChannel, threshold) {
  const { w, h, ctx } = fitCanvas(canvas);
  ctx.clearRect(0, 0, w, h);

  const n = samples ? samples.length : 0;
  const padL = 40, padR = 14, padT = 24, padB = 22;
  const plotW = Math.max(30, w - padL - padR);
  const plotH = Math.max(24, h - padT - padB);
  if (n === 0) return;

  let minV = -1.6, maxV = 2.4;
  for (const s of samples) {
    if (s.val < minV) minV = s.val;
    if (s.val > maxV) maxV = s.val;
  }
  const span = Math.max(1.0, maxV - minV);
  const xOf = (i) => n <= 1 ? padL + plotW * 0.5 : padL + (i / (n - 1)) * plotW;
  const yOf = (v) => padT + plotH - ((v - minV) / span) * plotH;

  const y0 = yOf(0);
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(padL, y0); ctx.lineTo(padL + plotW, y0); ctx.stroke();

  const chDef = CHANNEL_DEFS[focusChannel] || CHANNEL_DEFS[0];

  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = xOf(i), y = yOf(samples[i].val);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = chDef.hex;
  ctx.lineWidth = 1.7;
  ctx.stroke();

  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = xOf(i), y = yOf(samples[i].rollAvg);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = '#ffd447';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 3]);
  ctx.stroke();
  ctx.setLineDash([]);

  let anomHits = 0;
  for (let i = 0; i < n; i++) {
    if (!samples[i].isAnomaly) continue;
    anomHits++;
    const x = xOf(i), y = yOf(samples[i].val);
    ctx.fillStyle = '#ff4b4b';
    ctx.beginPath();
    ctx.arc(x, y, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#9bb0d0';
  ctx.font = '10px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(maxV.toFixed(1), 6, padT + 8);
  ctx.fillText(minV.toFixed(1), 6, padT + plotH);
  ctx.textAlign = 'right';
  ctx.fillText(`${chDef.name} · tail=${n} · spikes=${anomHits} (|Δ|>=${threshold.toFixed(1)})`, w - padR, 14);
}

export function drawRingSlotsChart(canvas, gpuSlots, chunksUploaded, rqReused, rqTotal, totalEvicted) {
  const { w, h, ctx } = fitCanvas(canvas);
  ctx.clearRect(0, 0, w, h);

  const padL = 14, padR = 14, padT = 26, padB = 24;
  const plotW = Math.max(40, w - padL - padR);
  const plotH = Math.max(24, h - padT - padB);
  const gap = 6;
  const cellW = Math.max(12, (plotW - gap * (MAX_RING_CHUNKS - 1)) / MAX_RING_CHUNKS);

  for (let c = 0; c < MAX_RING_CHUNKS; c++) {
    const st = (gpuSlots && gpuSlots[c]) || { active: false, dirty: false };
    const x = padL + c * (cellW + gap);

    ctx.fillStyle = !st.active ? '#121927' : (st.dirty ? '#ff9f43' : '#1f496e');
    ctx.fillRect(x, padT, cellW, plotH);
    ctx.strokeStyle = !st.active ? '#233046' : (st.dirty ? '#ffd18c' : '#3d78ad');
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, padT + 0.5, cellW - 1, plotH - 1);

    ctx.fillStyle = !st.active ? '#586986' : (st.dirty ? '#09101a' : '#cfe3ff');
    ctx.font = '600 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(!st.active ? 'FREE' : (st.dirty ? 'UPLOAD' : 'REUSE'), x + cellW * 0.5, padT + plotH * 0.5 + 3);

    ctx.fillStyle = '#8fa4c6';
    ctx.font = '10px monospace';
    ctx.fillText(`slot${c}`, x + cellW * 0.5, h - 7);
  }

  ctx.fillStyle = '#9bb0d0';
  ctx.font = '10px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(
    `GPU Upload=${chunksUploaded}/${MAX_RING_CHUNKS} · RQ Reused=${rqReused}/${rqTotal} · Evicted=${totalEvicted}`,
    w - padR,
    14
  );
}

function drawPill(ctx, x, y, text, border, bg, fg = '#e8f1ff') {
  ctx.font = '600 10.5px sans-serif';
  const tw = ctx.measureText(text).width;
  const bw = tw + 10, bh = 18;
  const rx = x - bw * 0.5, ry = y - bh * 0.5;
  ctx.fillStyle = bg;
  ctx.fillRect(rx, ry, bw, bh);
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.strokeRect(rx + 0.5, ry + 0.5, bw - 1, bh - 1);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
}

export function drawTelemetryOverlay(canvas, vp, focusChannel, topAnomalies) {
  const { w, h, ctx } = fitCanvas(canvas);
  ctx.clearRect(0, 0, w, h);

  const project = (world) => {
    const p = vp.toScreen(world);
    if (!p || p.behind) return null;
    if (p.x < 30 || p.x > w - 30 || p.y < 50 || p.y > h - 38) return null;
    return [p.x, p.y];
  };

  // 1. Project channel lane labels along front edge of each 3D ribbon
  for (const ch of CHANNEL_DEFS) {
    const p = project([laneX(ch.id), -1.5, 13.0]);
    if (!p) continue;
    const isFocus = (ch.id === focusChannel);
    drawPill(
      ctx, p[0], p[1], ch.name,
      isFocus ? '#ffd447' : ch.hex,
      isFocus ? 'rgba(54,42,10,0.92)' : 'rgba(9,15,28,0.84)',
      isFocus ? '#fff2b0' : '#d8e8ff'
    );
  }

  // 2. Time axis direction cue on the left side rail
  const pOld = project([laneX(0) - 2.6, -1.5, -11.5]);
  const pNew = project([laneX(0) - 2.6, -1.5, 11.5]);
  if (pOld && pNew) {
    drawPill(ctx, pOld[0], pOld[1], 'OLDEST (-Z)', 'rgba(120,160,220,0.45)', 'rgba(10,16,28,0.75)', '#9cb4d6');
    drawPill(ctx, pNew[0], pNew[1], 'NEWEST (+Z)', 'rgba(120,160,220,0.45)', 'rgba(10,16,28,0.75)', '#9cb4d6');
  }

  // 3. Callout badge directly above the top 2 highest anomaly spikes in 3D
  const count = Math.min(2, (topAnomalies || []).length);
  for (let i = 0; i < count; i++) {
    const a = topAnomalies[i];
    const sp = project([a.pos[0], a.pos[1] + 0.9, a.pos[2]]);
    if (!sp) continue;
    const def = CHANNEL_DEFS[a.channel] || CHANNEL_DEFS[0];
    drawPill(
      ctx, sp[0], sp[1] - 6,
      `SPIKE ${def.name} · +${a.absDev.toFixed(2)}`,
      '#ff4b4b', 'rgba(68,14,20,0.92)', '#ffd6d6'
    );
  }
}
