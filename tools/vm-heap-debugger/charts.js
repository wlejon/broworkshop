// Crisp HiDPI 2D Canvas charts for Chronos VM Heap Debugger:
//   1. Retained Heap & Query.window rolling_avg + delta trajectory
//   2. Object Kinds Retained Bytes from Snapshot-Driven ReactiveQuery

import { KIND_DEFS } from "./vm-sim.js";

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

export function drawRetainedHistoryChart(canvas, winTbl, focusTick) {
  const { w, h, ctx } = fitCanvas(canvas);
  ctx.clearRect(0, 0, w, h);

  const n = winTbl ? winTbl.rowCount : 0;
  const padL = 48, padR = 14, padT = 24, padB = 22;
  const plotW = Math.max(30, w - padL - padR);
  const plotH = Math.max(24, h - padT - padB);

  if (n === 0) return;

  const ticks = [];
  const bytes = [];
  const avgs = [];
  let maxVal = 1024;
  let lastDelta = 0;

  for (let i = 0; i < n; i++) {
    const t = winTbl.get(i, 'tick') | 0;
    const b = Number(winTbl.get(i, 'live_bytes') || 0);
    const a = Number(winTbl.get(i, 'roll_bytes') || b);
    lastDelta = Number(winTbl.get(i, 'delta_bytes') || 0);
    ticks.push(t);
    bytes.push(b);
    avgs.push(a);
    if (b > maxVal) maxVal = b;
    if (a > maxVal) maxVal = a;
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1;
  for (let k = 0; k <= 2; k++) {
    const gy = padT + (plotH * k) / 2;
    ctx.beginPath();
    ctx.moveTo(padL, gy);
    ctx.lineTo(padL + plotW, gy);
    ctx.stroke();
  }

  const xOf = (idx) => n <= 1 ? padL + plotW * 0.5 : padL + (idx / (n - 1)) * plotW;
  const yOf = (val) => padT + plotH - (val / maxVal) * plotH;

  // Area under live_bytes
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = xOf(i), y = yOf(bytes[i]);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.lineTo(xOf(n - 1), padT + plotH);
  ctx.lineTo(xOf(0), padT + plotH);
  ctx.closePath();
  ctx.fillStyle = 'rgba(52, 212, 255, 0.14)';
  ctx.fill();

  // Retained curve
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = xOf(i), y = yOf(bytes[i]);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = '#34d4ff';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Window rolling_avg envelope
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = xOf(i), y = yOf(avgs[i]);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = '#ffd447';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 3]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Scrub marker at focusTick
  const fi = ticks.indexOf(focusTick);
  if (fi >= 0) {
    const fx = xOf(fi);
    ctx.strokeStyle = '#ff4fd8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(fx, padT);
    ctx.lineTo(fx, padT + plotH);
    ctx.stroke();
  }

  ctx.fillStyle = '#9bb0d0';
  ctx.font = '10px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`${(maxVal / 1024).toFixed(0)} KB`, 4, padT + 8);
  ctx.fillText('0 KB', 4, padT + plotH);

  ctx.textAlign = 'right';
  const sign = lastDelta >= 0 ? '+' : '';
  ctx.fillText(`Samples: ${n} · Last Δ: ${sign}${(lastDelta / 1024).toFixed(1)} KB`, w - padR, 14);
}

export function drawKindRetainedChart(canvas, kindRows, rqInfo) {
  const { w, h, ctx } = fitCanvas(canvas);
  ctx.clearRect(0, 0, w, h);

  const byKind = new Map();
  for (const r of kindRows || []) byKind.set(r.kind | 0, r);

  const padL = 14, padR = 14, padT = 26, padB = 24;
  const plotW = Math.max(40, w - padL - padR);
  const plotH = Math.max(24, h - padT - padB);
  const n = KIND_DEFS.length;
  const slotW = plotW / n;
  const barW = Math.min(62, slotW * 0.62);

  let maxBytes = 1024;
  for (const k of KIND_DEFS) {
    const r = byKind.get(k.id);
    const val = r ? Number(r.sumRetained || 0) : 0;
    if (val > maxBytes) maxBytes = val;
  }

  for (let i = 0; i < n; i++) {
    const kd = KIND_DEFS[i];
    const r = byKind.get(kd.id);
    const cnt = r ? (r.count | 0) : 0;
    const sumB = r ? Number(r.sumRetained || 0) : 0;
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
    ctx.fillText(`${cnt} · ${(sumB / 1024).toFixed(0)}K`, cx, Math.max(padT + 10, by - 4));

    ctx.fillStyle = '#9bb0d0';
    ctx.font = '10px sans-serif';
    ctx.fillText(kd.name, cx, h - 7);
  }

  if (rqInfo) {
    ctx.fillStyle = '#9bb0d0';
    ctx.font = '10px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(
      `Snapshot RQ · recomp=${rqInfo.recomputedChunks} reused=${rqInfo.reusedChunks}`,
      w - padR,
      14
    );
  }
}
