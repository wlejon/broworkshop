// Crisp HiDPI 2D Canvas charts + 3D Projected Callout Overlay for Chronos Memory Profiler.

import { KIND_DEFS, ROOT_ID } from "./vm-sim.js";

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

function fmtBytes(b) {
  const sign = b < 0 ? '-' : '';
  const ab = Math.abs(b);
  if (ab >= 1024 * 1024) return `${sign}${(ab / (1024 * 1024)).toFixed(2)} MB`;
  return `${sign}${(ab / 1024).toFixed(ab >= 10240 ? 0 : 1)} KB`;
}

function colorForKindName(kn) {
  if (/ArrayBuffer|Array$/.test(kn) && /Float|Uint|Int|ArrayBuffer/.test(kn)) return '#ff9243';
  if (/Closure|Function/.test(kn)) return '#ff4fd8';
  if (/Map|Set|Array|Elements/.test(kn)) return '#39e58c';
  if (/String/.test(kn)) return '#8b9eff';
  if (/SlotBlock|ValueBlock|NumberBlock/.test(kn)) return '#7d8faa';
  return '#34d4ff';
}

export function drawRetainedHistoryChart(canvas, winTbl, focusTick, baselineTick = null) {
  const { w, h, ctx } = fitCanvas(canvas);
  ctx.clearRect(0, 0, w, h);

  const n = winTbl ? winTbl.rowCount : 0;
  const padL = 56, padR = 14, padT = 24, padB = 22;
  const plotW = Math.max(30, w - padL - padR);
  const plotH = Math.max(24, h - padT - padB);
  if (n === 0) return;

  const hasExt = Array.isArray(winTbl.schema) && winTbl.schema.some((c) => c.name === 'external_bytes');
  const ticks = [], bytes = [], avgs = [], exts = [];
  let maxVal = 1024, lastDelta = 0;
  for (let i = 0; i < n; i++) {
    const t = winTbl.get(i, 'tick') | 0;
    const b = Number(winTbl.get(i, 'live_bytes') || 0);
    const a = Number(winTbl.get(i, 'roll_bytes') || b);
    const e = hasExt ? Number(winTbl.get(i, 'external_bytes') || 0) : 0;
    lastDelta = Number(winTbl.get(i, 'delta_bytes') || 0);
    ticks.push(t); bytes.push(b); avgs.push(a); exts.push(e);
    if (b > maxVal) maxVal = b;
    if (a > maxVal) maxVal = a;
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1;
  for (let k = 0; k <= 2; k++) {
    const gy = padT + (plotH * k) / 2;
    ctx.beginPath(); ctx.moveTo(padL, gy); ctx.lineTo(padL + plotW, gy); ctx.stroke();
  }

  const xOf = (idx) => n <= 1 ? padL + plotW * 0.5 : padL + (idx / (n - 1)) * plotW;
  const yOf = (val) => padT + plotH - (val / maxVal) * plotH;

  // Total retained area fill
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = xOf(i), y = yOf(bytes[i]);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.lineTo(xOf(n - 1), padT + plotH);
  ctx.lineTo(xOf(0), padT + plotH);
  ctx.closePath();
  ctx.fillStyle = 'rgba(52, 212, 255, 0.14)';
  ctx.fill();

  // External buffer floor area when available
  if (hasExt) {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = xOf(i), y = yOf(exts[i]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.lineTo(xOf(n - 1), padT + plotH);
    ctx.lineTo(xOf(0), padT + plotH);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 146, 67, 0.20)';
    ctx.fill();
  }

  // Total live line
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = xOf(i), y = yOf(bytes[i]);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = '#34d4ff';
  ctx.lineWidth = 2;
  ctx.stroke();

  if (n > 1) {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = xOf(i), y = yOf(avgs[i]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#ffd447';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const drawMarker = (tickVal, col, lbl) => {
    const idx = ticks.indexOf(tickVal);
    if (idx < 0) return;
    const fx = xOf(idx);
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(fx, padT); ctx.lineTo(fx, padT + plotH); ctx.stroke();
    ctx.fillStyle = col;
    ctx.font = '600 9px monospace';
    if (fx < padL + 36) {
      ctx.textAlign = 'left';
      ctx.fillText(lbl, fx + 4, padT + 9);
    } else if (fx > w - padR - 28) {
      ctx.textAlign = 'right';
      ctx.fillText(lbl, fx - 4, padT + 9);
    } else {
      ctx.textAlign = 'center';
      ctx.fillText(lbl, fx, padT + 9);
    }
  };
  if (baselineTick !== null && baselineTick !== focusTick) drawMarker(baselineTick, '#39e58c', `BASE t${baselineTick}`);
  drawMarker(focusTick, '#ff4fd8', `t${focusTick}`);

  ctx.fillStyle = '#9bb0d0';
  ctx.font = '10px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(fmtBytes(maxVal), 4, padT + 8);
  ctx.fillText('0 KB', 4, padT + plotH);
  ctx.textAlign = 'right';
  const sign = lastDelta >= 0 ? '+' : '';
  ctx.fillText(`Snaps: ${n} · Last Δ: ${sign}${fmtBytes(lastDelta)}`, w - padR, 14);
}

export function drawLiveBreakdownChart(canvas, state) {
  const { w, h, ctx } = fitCanvas(canvas);
  ctx.clearRect(0, 0, w, h);
  const sg = state?.subgraph;
  if (!sg) return;

  const padL = 14, padR = 14, padT = 26, padB = 24;
  const plotW = Math.max(40, w - padL - padR);
  const plotH = Math.max(24, h - padT - padB);

  const showDiff = Boolean(sg.hasDiff && sg.diff && sg.diff.kindDeltas.length > 0);
  if (showDiff) {
    const rows = sg.diff.kindDeltas.slice(0, 6);
    const n = rows.length;
    const slotW = plotW / Math.max(1, n);
    const barW = Math.min(68, slotW * 0.62);
    let maxAbs = 1024;
    for (const r of rows) maxAbs = Math.max(maxAbs, Math.abs(r.bytesDelta));

    for (let i = 0; i < n; i++) {
      const r = rows[i];
      const cx = padL + i * slotW + slotW * 0.5;
      const bh = Math.max(4, (Math.abs(r.bytesDelta) / maxAbs) * plotH);
      const bx = cx - barW * 0.5;
      const by = padT + plotH - bh;
      const col = r.bytesDelta >= 0 ? '#ff5c6c' : '#39e58c';

      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.fillRect(bx, padT, barW, plotH);
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.88;
      ctx.fillRect(bx, by, barW, bh);
      ctx.globalAlpha = 1.0;

      ctx.fillStyle = '#e8f1ff';
      ctx.font = '600 10px monospace';
      ctx.textAlign = 'center';
      const cntTxt = r.countDelta >= 0 ? `+${r.countDelta}` : `${r.countDelta}`;
      ctx.fillText(`${cntTxt} · ${r.bytesDelta >= 0 ? '+' : ''}${fmtBytes(r.bytesDelta)}`, cx, Math.max(padT + 10, by - 4));

      ctx.fillStyle = '#9bb0d0';
      ctx.font = '10px sans-serif';
      ctx.fillText(r.kindName.slice(0, 11), cx, h - 7);
    }

    ctx.fillStyle = sg.diff.bytesDelta >= 0 ? '#ff9ea8' : '#7cf0b4';
    ctx.font = '600 10px monospace';
    ctx.textAlign = 'right';
    const sign = sg.diff.bytesDelta >= 0 ? '+' : '';
    ctx.fillText(`Δ t=${sg.diff.fromTick}->t=${sg.diff.toTick}: ${sign}${fmtBytes(sg.diff.bytesDelta)}`, w - padR, 14);
    return;
  }

  const rows = (sg.kindSummary || []).slice(0, 7);
  const n = Math.max(1, rows.length);
  const slotW = plotW / n;
  const barW = Math.min(64, slotW * 0.62);
  let maxB = 1024;
  for (const r of rows) if (r.totalBytes > maxB) maxB = r.totalBytes;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const cx = padL + i * slotW + slotW * 0.5;
    const bh = Math.max(4, (r.totalBytes / maxB) * plotH);
    const bx = cx - barW * 0.5;
    const by = padT + plotH - bh;

    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fillRect(bx, padT, barW, plotH);
    ctx.fillStyle = colorForKindName(r.kindName);
    ctx.globalAlpha = 0.88;
    ctx.fillRect(bx, by, barW, bh);
    ctx.globalAlpha = 1.0;

    ctx.fillStyle = '#e6eeff';
    ctx.font = '600 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${r.count} · ${fmtBytes(r.totalBytes)}`, cx, Math.max(padT + 10, by - 4));

    ctx.fillStyle = '#9bb0d0';
    ctx.font = '10px sans-serif';
    ctx.fillText(r.kindName.slice(0, 11), cx, h - 7);
  }

  ctx.fillStyle = '#9bb0d0';
  ctx.font = '10px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${state.totalNodes} objs · GC ${fmtBytes(state.totalSelfBytes)} · Ext ${fmtBytes(state.externalBytes)}`, w - padR, 14);
}

export function drawKindSelfBytesChart(canvas, kindRows, rqInfo) {
  const { w, h, ctx } = fitCanvas(canvas);
  ctx.clearRect(0, 0, w, h);

  const byKind = new Map();
  let totalSelf = 0;
  for (const r of kindRows || []) {
    byKind.set(r.kind | 0, r);
    totalSelf += Number(r.sumSelf || 0);
  }

  const padL = 14, padR = 14, padT = 26, padB = 24;
  const plotW = Math.max(40, w - padL - padR);
  const plotH = Math.max(24, h - padT - padB);
  const n = KIND_DEFS.length;
  const slotW = plotW / n;
  const barW = Math.min(62, slotW * 0.62);

  let maxBytes = 1024;
  for (const k of KIND_DEFS) {
    const val = Number(byKind.get(k.id)?.sumSelf || 0);
    if (val > maxBytes) maxBytes = val;
  }

  for (let i = 0; i < n; i++) {
    const kd = KIND_DEFS[i];
    const r = byKind.get(kd.id);
    const cnt = r ? (r.count | 0) : 0;
    const sumB = r ? Number(r.sumSelf || 0) : 0;
    const cx = padL + i * slotW + slotW * 0.5;
    const bh = (sumB / maxBytes) * plotH;
    const bx = cx - barW * 0.5;
    const by = padT + plotH - bh;

    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fillRect(bx, padT, barW, plotH);
    ctx.fillStyle = kd.hex;
    ctx.globalAlpha = 0.88;
    ctx.fillRect(bx, by, barW, bh);
    ctx.globalAlpha = 1.0;

    ctx.fillStyle = '#e6eeff';
    ctx.font = '600 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${cnt} · ${fmtBytes(sumB)}`, cx, Math.max(padT + 10, by - 4));
    ctx.fillStyle = '#9bb0d0';
    ctx.font = '10px sans-serif';
    ctx.fillText(kd.name, cx, h - 7);
  }

  if (rqInfo) {
    ctx.fillStyle = '#9bb0d0';
    ctx.font = '10px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`Total ${fmtBytes(totalSelf)} · RQ recomp=${rqInfo.recomputedChunks} reused=${rqInfo.reusedChunks}`, w - padR, 14);
  }
}

function drawTag(ctx, x, y, text, border, bg, fg = '#e8f1ff', placedBoxes = null) {
  ctx.font = '600 11px sans-serif';
  const tw = ctx.measureText(text).width;
  const bw = tw + 12, bh = 20;
  const rx = x - bw * 0.5, ry = y - bh * 0.5;
  if (placedBoxes) {
    for (const b of placedBoxes) {
      if (rx < b.x + b.w + 4 && rx + bw + 4 > b.x && ry < b.y + b.h + 3 && ry + bh + 3 > b.y) return false;
    }
    placedBoxes.push({ x: rx, y: ry, w: bw, h: bh });
  }
  ctx.fillStyle = bg;
  ctx.fillRect(rx, ry, bw, bh);
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.strokeRect(rx + 0.5, ry + 0.5, bw - 1, bh - 1);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
  return true;
}

export function drawHeapOverlayLabels(canvas, vp, cur, preset) {
  const { w, h, ctx } = fitCanvas(canvas);
  ctx.clearRect(0, 0, w, h);
  if (!cur) return;

  const project = (world) => {
    const p = vp.toScreen(world);
    if (!p || p.behind) return null;
    if (p.x < 40 || p.x > w - 40 || p.y < 66 || p.y > h - 38) return null;
    return [p.x, p.y];
  };

  const placed = [];

  if (cur.mode === 'live') {
    const apexLbl = cur.focusMeta ? cur.focusMeta.label : 'GC ROOT';
    const rp = project([cur.rootPos[0], cur.rootPos[1] + 1.35, cur.rootPos[2]]);
    if (rp) {
      const focusBytes = cur.focusId === 0 ? cur.liveBytes : (cur.focusMeta?.retainedWeight || cur.liveBytes);
      drawTag(ctx, rp[0], rp[1],
        `${apexLbl} (${fmtBytes(focusBytes)})`,
        '#ffd447', 'rgba(34,26,8,0.88)', '#ffe899', placed);
    }

    if (cur.selectedMeta && cur.selectedId !== cur.focusId) {
      const sp = project([cur.selectedPos[0], cur.selectedPos[1] + 1.05, cur.selectedPos[2]]);
      if (sp) {
        const retB = cur.selectedDom?.retainedWeight || cur.selectedMeta.totalBytes || 0;
        const shortLbl = String(cur.selectedMeta.label || '').slice(0, 28);
        drawTag(ctx, sp[0], sp[1] - 4,
          `SELECTED: ${shortLbl} (${fmtBytes(retB)})`,
          '#34d4ff', 'rgba(8,30,48,0.92)', '#dff7ff', placed);
      }
    }

    for (const hub of cur.overlayHubs || []) {
      if (hub.id === cur.selectedId || hub.id === cur.focusId) continue;
      const hp = project([hub.pos[0], hub.pos[1] + 1.1, hub.pos[2]]);
      if (!hp) continue;
      const shortLbl = String(hub.label || hub.kindName).slice(0, 24);
      const isNewDiff = Boolean(cur.subgraph?.hasDiff && hub.isNew);
      drawTag(ctx, hp[0], hp[1],
        isNewDiff ? `NEW: ${shortLbl} · ${fmtBytes(hub.retained)}` : `${shortLbl} · ${fmtBytes(hub.retained)}`,
        isNewDiff ? '#ff5c6c' : 'rgba(80,180,255,0.55)',
        isNewDiff ? 'rgba(62,16,24,0.90)' : 'rgba(10,18,32,0.80)',
        isNewDiff ? '#ffd6d6' : '#cde4ff',
        placed);
    }
    return;
  }

  // Simulated scenario labels
  const rp = project([cur.rootPos[0], cur.rootPos[1] + 1.35, cur.rootPos[2]]);
  if (rp) drawTag(ctx, rp[0], rp[1], `GC ROOT (${fmtBytes(cur.liveBytes)})`, '#ffd447', 'rgba(34,26,8,0.86)', '#ffe899', placed);

  for (const sub of cur.subsystemSummaries || []) {
    const sp = project([sub.pos[0], sub.pos[1] + 1.15, sub.pos[2]]);
    if (!sp) continue;
    const share = cur.liveBytes > 0 ? Math.round((sub.retained / cur.liveBytes) * 100) : 0;
    const isLeak = (preset === 'closure_leak' && sub.id === cur.topSub?.id && share >= 45);
    const isCycleHub = (preset === 'cyclic_cache' && sub.label === 'CacheMap' && cur.sccCount > 0);
    if (isLeak) {
      drawTag(ctx, sp[0], sp[1] - 6, `LEAK SUSPECT: ${sub.label} (${share}% · ${fmtBytes(sub.retained)})`,
        '#ff4b4b', 'rgba(64,14,22,0.92)', '#ffd6d6', placed);
    } else if (isCycleHub) {
      drawTag(ctx, sp[0], sp[1] - 6, `SCC CYCLES: ${sub.label} (${cur.sccCount} rings · ${fmtBytes(sub.retained)})`,
        '#ff4fd8', 'rgba(56,14,48,0.92)', '#ffd6f6', placed);
    } else {
      drawTag(ctx, sp[0], sp[1], `${sub.label} · ${fmtBytes(sub.retained)}`,
        'rgba(80,180,255,0.55)', 'rgba(10,18,32,0.80)', '#cde4ff', placed);
    }
  }

  if (cur.selectedMeta && cur.selectedId !== ROOT_ID && cur.selectedMeta.kind !== 1) {
    const sp = project([cur.selectedPos[0], cur.selectedPos[1] + 0.85, cur.selectedPos[2]]);
    if (sp) {
      drawTag(ctx, sp[0], sp[1] - 8,
        `SELECTED: ${cur.selectedMeta.label} (${fmtBytes(cur.selectedDom?.retained || cur.selectedMeta.selfBytes)})`,
        '#34d4ff', 'rgba(8,30,48,0.92)', '#dff7ff', placed);
    }
  }
}
