// Crisp HiDPI 2D charts for Zero-Copy Arrow Stream Workbench:
//   1. Focus Channel Signal + Query.window Rolling Avg + Anomaly Spike Markers
//   2. 8-Chunk Ring Buffer Dirty Pack vs Zero-Work Reuse strip

import { MAX_RING_CHUNKS } from "./ingest.js";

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

  let minV = -2.0, maxV = 2.0;
  for (const s of samples) {
    if (s.val < minV) minV = s.val;
    if (s.val > maxV) maxV = s.val;
  }
  const span = Math.max(1.0, maxV - minV);
  const xOf = (i) => n <= 1 ? padL + plotW * 0.5 : padL + (i / (n - 1)) * plotW;
  const yOf = (v) => padT + plotH - ((v - minV) / span) * plotH;

  // Baseline zero grid
  const y0 = yOf(0);
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padL, y0);
  ctx.lineTo(padL + plotW, y0);
  ctx.stroke();

  // Raw signal trace
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = xOf(i), y = yOf(samples[i].val);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = '#28e0ff';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Query.window RollingAvg trace
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = xOf(i), y = yOf(samples[i].rollAvg);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = '#ffd447';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 3]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Anomaly markers
  let anomHits = 0;
  for (let i = 0; i < n; i++) {
    if (!samples[i].isAnomaly) continue;
    anomHits++;
    const x = xOf(i), y = yOf(samples[i].val);
    ctx.fillStyle = '#ff4b4b';
    ctx.beginPath();
    ctx.arc(x, y, 3.3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#9bb0d0';
  ctx.font = '10px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(maxV.toFixed(1), 6, padT + 8);
  ctx.fillText(minV.toFixed(1), 6, padT + plotH);
  ctx.textAlign = 'right';
  ctx.fillText(`CH${focusChannel} · samples=${n} · window spikes=${anomHits} (|Δ|>=${threshold.toFixed(1)})`, w - padR, 14);
}

export function drawRingChunksChart(canvas, chunkCount, dirtyChunksTouched, rqReused, totalEvicted) {
  const { w, h, ctx } = fitCanvas(canvas);
  ctx.clearRect(0, 0, w, h);

  const padL = 14, padR = 14, padT = 26, padB = 24;
  const plotW = Math.max(40, w - padL - padR);
  const plotH = Math.max(24, h - padT - padB);
  const gap = 6;
  const cellW = Math.max(12, (plotW - gap * (MAX_RING_CHUNKS - 1)) / MAX_RING_CHUNKS);

  for (let c = 0; c < MAX_RING_CHUNKS; c++) {
    const x = padL + c * (cellW + gap);
    const active = c < chunkCount;
    const isDirty = active && (c >= chunkCount - dirtyChunksTouched);

    ctx.fillStyle = !active ? '#121927' : (isDirty ? '#ff9f43' : '#1f496e');
    ctx.fillRect(x, padT, cellW, plotH);
    ctx.strokeStyle = !active ? '#233046' : (isDirty ? '#ffd18c' : '#3d78ad');
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, padT + 0.5, cellW - 1, plotH - 1);

    ctx.fillStyle = !active ? '#586986' : (isDirty ? '#09101a' : '#cfe3ff');
    ctx.font = '600 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(!active ? 'FREE' : (isDirty ? 'DIRTY' : 'REUSE'), x + cellW * 0.5, padT + plotH * 0.5 + 3);

    ctx.fillStyle = '#8fa4c6';
    ctx.font = '10px monospace';
    ctx.fillText(`slot${c}`, x + cellW * 0.5, h - 7);
  }

  ctx.fillStyle = '#9bb0d0';
  ctx.font = '10px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(
    `Chunks ${chunkCount}/${MAX_RING_CHUNKS} · Packed=${dirtyChunksTouched} · Reused=${rqReused} · Evicted=${totalEvicted}`,
    w - padR,
    14
  );
}
