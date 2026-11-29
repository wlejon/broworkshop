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
  if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  return `${(b / 1024).toFixed(0)} KB`;
}

export function drawRetainedHistoryChart(canvas, winTbl, focusTick) {
  const { w, h, ctx } = fitCanvas(canvas);
  ctx.clearRect(0, 0, w, h);

  const n = winTbl ? winTbl.rowCount : 0;
  const padL = 52, padR = 14, padT = 24, padB = 22;
  const plotW = Math.max(30, w - padL - padR);
  const plotH = Math.max(24, h - padT - padB);
  if (n === 0) return;

  const ticks = [], bytes = [], avgs = [];
  let maxVal = 1024, lastDelta = 0;
  for (let i = 0; i < n; i++) {
    const t = winTbl.get(i, 'tick') | 0;
    const b = Number(winTbl.get(i, 'live_bytes') || 0);
    const a = Number(winTbl.get(i, 'roll_bytes') || b);
    lastDelta = Number(winTbl.get(i, 'delta_bytes') || 0);
    ticks.push(t); bytes.push(b); avgs.push(a);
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

  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = xOf(i), y = yOf(bytes[i]);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = '#34d4ff';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = xOf(i), y = yOf(avgs[i]);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = '#ffd447';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 3]);
  ctx.stroke();
  ctx.setLineDash([]);

  const fi = ticks.indexOf(focusTick);
  if (fi >= 0) {
    const fx = xOf(fi);
    ctx.strokeStyle = '#ff4fd8';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(fx, padT); ctx.lineTo(fx, padT + plotH); ctx.stroke();
  }

  ctx.fillStyle = '#9bb0d0';
  ctx.font = '10px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(fmtBytes(maxVal), 4, padT + 8);
  ctx.fillText('0 KB', 4, padT + plotH);
  ctx.textAlign = 'right';
  const sign = lastDelta >= 0 ? '+' : '';
  ctx.fillText(`Ticks: ${n} · Last Δ: ${sign}${(lastDelta / 1024).toFixed(1)} KB`, w - padR, 14);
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
    const r = byKind.get(k.id);
    const val = r ? Number(r.sumSelf || 0) : 0;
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

function drawTag(ctx, x, y, text, border, bg, fg = '#e8f1ff') {
  ctx.font = '600 11px sans-serif';
  const tw = ctx.measureText(text).width;
  const bw = tw + 12, bh = 20;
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

export function drawHeapOverlayLabels(canvas, vp, cur, preset) {
  const { w, h, ctx } = fitCanvas(canvas);
  ctx.clearRect(0, 0, w, h);
  if (!cur) return;

  const project = (world) => {
    const p = vp.toScreen(world);
    if (!p || p.behind) return null;
    if (p.x < 30 || p.x > w - 30 || p.y < 52 || p.y > h - 38) return null;
    return [p.x, p.y];
  };

  // 1. GC Root tag
  const rp = project([cur.rootPos[0], cur.rootPos[1] + 1.35, cur.rootPos[2]]);
  if (rp) drawTag(ctx, rp[0], rp[1], `GC ROOT (${fmtBytes(cur.liveBytes)})`, '#ffd447', 'rgba(34,26,8,0.86)', '#ffe899');

  // 2. Top 5 Subsystem labels + Leak / Cycle suspect callout
  for (const sub of cur.subsystemSummaries || []) {
    const sp = project([sub.pos[0], sub.pos[1] + 1.15, sub.pos[2]]);
    if (!sp) continue;
    const share = cur.liveBytes > 0 ? Math.round((sub.retained / cur.liveBytes) * 100) : 0;
    const isLeak = (preset === 'closure_leak' && sub.id === cur.topSub?.id && share >= 45);
    const isCycleHub = (preset === 'cyclic_cache' && sub.label === 'CacheMap' && cur.sccCount > 0);
    if (isLeak) {
      drawTag(ctx, sp[0], sp[1] - 6, `LEAK SUSPECT: ${sub.label} (${share}% · ${fmtBytes(sub.retained)})`,
        '#ff4b4b', 'rgba(64,14,22,0.92)', '#ffd6d6');
    } else if (isCycleHub) {
      drawTag(ctx, sp[0], sp[1] - 6, `SCC CYCLES: ${sub.label} (${cur.sccCount} rings · ${fmtBytes(sub.retained)})`,
        '#ff4fd8', 'rgba(56,14,48,0.92)', '#ffd6f6');
    } else {
      drawTag(ctx, sp[0], sp[1], `${sub.label} · ${fmtBytes(sub.retained)}`,
        'rgba(80,180,255,0.55)', 'rgba(10,18,32,0.80)', '#cde4ff');
    }
  }

  // 3. Selected node pointer if not already one of the top subsystem hubs
  if (cur.selectedMeta && cur.selectedId !== ROOT_ID && cur.selectedMeta.kind !== 1) {
    const sp = project([cur.selectedPos[0], cur.selectedPos[1] + 0.85, cur.selectedPos[2]]);
    if (sp) {
      drawTag(ctx, sp[0], sp[1] - 8,
        `SELECTED: ${cur.selectedMeta.label} (${fmtBytes(cur.selectedDom?.retained || cur.selectedMeta.selfBytes)})`,
        '#34d4ff', 'rgba(8,30,48,0.92)', '#dff7ff');
    }
  }
}
