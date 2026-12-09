// src/fastcdc_lab.js — Mode 1: FastCDC Shift-Resilience & BLAKE3 SIMD Lab
import { $, readout, fmtBytes } from "/lib/kit/index.js";

const BASE_SIZE = 256 * 1024;

function buildRealisticAsset(size = BASE_SIZE) {
  const buf = new Uint8Array(size);
  const hdr = new TextEncoder().encode("BROASSET\x00v2\nsections=mesh,mip0,audio,meta\n");
  buf.set(hdr, 0);
  let s = 0x51a7c391;
  for (let i = hdr.length; i < size - 1024; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const sec = i >> 16;
    buf[i] = ((s >>> 24) ^ ((sec * 53 + (i & 31)) & 0xff)) & 0xff;
  }
  const foot = new TextEncoder().encode(JSON.stringify({
    asset: "terrain_biome_pack",
    bytes: size,
    lodCount: 4,
    checksumAlgo: "BLAKE3-SIMD",
  }));
  buf.set(foot, size - foot.length);
  return buf;
}

function fixedChunks(buf, chunkSize) {
  const out = [];
  for (let off = 0; off < buf.length; off += chunkSize) {
    const end = Math.min(buf.length, off + chunkSize);
    const slice = buf.subarray(off, end);
    out.push({ hash: bro.cas.hash(slice), offset: off, size: end - off });
  }
  return out;
}

function cdcOptions(avgSize) {
  return {
    minSize: Math.max(2048, avgSize >> 2),
    avgSize,
    maxSize: avgSize << 2,
    normalization: 1,
  };
}

function measureBlake3Throughput(buf) {
  const iters = 32;
  const p0 = performance.now();
  const w0 = Date.now();
  let last = "";
  for (let i = 0; i < iters; i++) {
    last = bro.cas.hash(buf);
  }
  const pDt = performance.now() - p0;
  const wDt = Date.now() - w0;
  const dtMs = pDt >= 0.1 ? pDt : Math.max(0.5, wDt);
  const dtSec = dtMs / 1000;
  const mb = (buf.length * iters) / (1024 * 1024);
  const mbps = dtSec > 0 ? mb / dtSec : 0;
  return { mbps, ms: dtMs / iters, digest: last };
}

export function createFastCdcLab(app) {
  const canvas = $("#canvas-ribbon");
  const ctx = canvas.getContext("2d");

  const kv = readout("#fastcdc-kv", {
    bufSize: "Buffer size",
    fixedCnt: "Fixed chunks",
    cdcCnt: "FastCDC chunks",
    cdcTime: "FastCDC time",
    rootHash: "Buffer BLAKE3",
  });

  const hoverKv = readout("#fastcdc-hover-kv", {
    track: "Track",
    index: "Chunk #",
    range: "Byte range",
    size: "Size",
    status: "Status",
    hash: "BLAKE3",
  });

  const baseline = buildRealisticAsset(BASE_SIZE);
  let current = new Uint8Array(baseline);
  let avgSize = 16384;
  let editCount = 0;
  let lastMutation = "Baseline (0 edits)";
  let editMarkers = [];

  let baseFixedSet = new Set();
  let baseCdcSet = new Set();
  let baseCdcMap = new Map();
  let curFixed = [];
  let curCdc = [];
  let metrics = {
    fixedReusePct: 100,
    cdcReusePct: 100,
    fixedMatched: 0,
    cdcMatched: 0,
    fixedTotal: 0,
    cdcTotal: 0,
    cdcBytesReused: 0,
    fixedBytesReused: 0,
    mbps: 0,
    cdcMs: 0,
    digest: "",
  };
  let hovered = null;
  let selected = null;
  let firstResync = null;
  let layoutRects = [];

  function recomputeBaseline() {
    const bf = fixedChunks(baseline, avgSize);
    const bc = bro.cas.chunk(baseline, cdcOptions(avgSize));
    baseFixedSet = new Set(bf.map((c) => c.hash));
    baseCdcSet = new Set(bc.map((c) => c.hash));
    baseCdcMap = new Map(bc.map((c, idx) => [c.hash, { ...c, idx }]));
  }

  function autoSelectDetailChunks() {
    const firstMut = curCdc.find((c) => !c.reused);
    if (firstMut) {
      selected = { track: "FastCDC", chunk: firstMut };
      const afterMut = curCdc.find((c) => c.idx > firstMut.idx && c.reused);
      firstResync = afterMut ? { track: "FastCDC", chunk: afterMut } : null;
    } else {
      selected = curCdc.length ? { track: "FastCDC", chunk: curCdc[0] } : null;
      firstResync = curCdc.length > 1 ? { track: "FastCDC", chunk: curCdc[1] } : selected;
    }
  }

  function analyze() {
    const fChunks = fixedChunks(current, avgSize);
    const t0 = performance.now();
    const cChunks = bro.cas.chunk(current, cdcOptions(avgSize));
    const cdcMs = performance.now() - t0;

    curFixed = fChunks.map((c, idx) => ({ ...c, idx, reused: baseFixedSet.has(c.hash) }));
    curCdc = cChunks.map((c, idx) => ({ ...c, idx, reused: baseCdcSet.has(c.hash) }));

    let fixedMatched = 0, fixedBytes = 0;
    for (const c of curFixed) {
      if (c.reused) { fixedMatched++; fixedBytes += c.size; }
    }
    let cdcMatched = 0, cdcBytes = 0;
    for (const c of curCdc) {
      if (c.reused) { cdcMatched++; cdcBytes += c.size; }
    }

    const perf = measureBlake3Throughput(current);
    metrics = {
      fixedReusePct: (fixedBytes / Math.max(1, current.length)) * 100,
      cdcReusePct: (cdcBytes / Math.max(1, current.length)) * 100,
      fixedMatched,
      cdcMatched,
      fixedTotal: curFixed.length,
      cdcTotal: curCdc.length,
      cdcBytesReused: cdcBytes,
      fixedBytesReused: fixedBytes,
      mbps: perf.mbps,
      cdcMs,
      digest: perf.digest,
    };

    autoSelectDetailChunks();
    updateDom();
    draw();
  }

  function renderDetailStrip() {
    const selCard = $("#cdc-card-selected");
    const resCard = $("#cdc-card-resync");

    if (selected) {
      const c = selected.chunk;
      selCard.className = "cas-detail-card " + (c.reused ? "emerald" : "coral");
      $("#cdc-sel-title").textContent = `${selected.track} Chunk #${c.idx} (Selected)`;
      const badge = $("#cdc-sel-badge");
      badge.textContent = c.reused ? "REUSED" : "MUTATED / NEW";
      badge.className = "cas-pill " + (c.reused ? "add" : "del");
      $("#cdc-sel-meta").textContent = `Offset ${c.offset.toLocaleString()}..${(c.offset + c.size).toLocaleString()} B · Size ${fmtBytes(c.size)} (${c.size.toLocaleString()} B)`;
      $("#cdc-sel-hash").textContent = c.hash;
    }

    if (firstResync) {
      const r = firstResync.chunk;
      const baseMatch = baseCdcMap.get(r.hash);
      resCard.className = "cas-detail-card emerald";
      $("#cdc-resync-title").textContent = editCount > 0
        ? `FastCDC Chunk #${r.idx} — First Re-Synced Match`
        : `FastCDC Chunk #${r.idx} — Baseline Anchor`;
      const badge = $("#cdc-resync-badge");
      badge.textContent = editCount > 0 ? "RE-SYNCED · REUSED" : "BASELINE";
      badge.className = "cas-pill add";
      const shiftNote = baseMatch && baseMatch.offset !== r.offset
        ? ` · shifted +${r.offset - baseMatch.offset} B from baseline #${baseMatch.idx}`
        : "";
      $("#cdc-resync-meta").textContent = `Offset ${r.offset.toLocaleString()}..${(r.offset + r.size).toLocaleString()} B · Size ${fmtBytes(r.size)}${shiftNote}`;
      $("#cdc-resync-hash").textContent = r.hash;
    } else {
      resCard.className = "cas-detail-card";
      $("#cdc-resync-title").textContent = "Re-Synchronized Chunk";
      $("#cdc-resync-badge").textContent = "NONE";
      $("#cdc-resync-badge").className = "cas-pill del";
      $("#cdc-resync-meta").textContent = "No identical downstream FastCDC chunk matched baseline.";
      $("#cdc-resync-hash").textContent = "—";
    }
  }

  function updateDom() {
    $("#kpi-fixed-reuse").textContent = metrics.fixedReusePct.toFixed(1) + "%";
    $("#kpi-fixed-sub").textContent = `${metrics.fixedMatched} / ${metrics.fixedTotal} chunks reused`;
    $("#kpi-cdc-reuse").textContent = metrics.cdcReusePct.toFixed(1) + "%";
    $("#kpi-cdc-sub").textContent = `${metrics.cdcMatched} / ${metrics.cdcTotal} chunks reused`;
    $("#kpi-blake3-mbps").textContent = `${metrics.mbps.toFixed(0)} MB/s`;
    $("#kpi-blake3-lanes").textContent = `${bro.cas.simdDegree}-lane SIMD BLAKE3`;
    const deltaSaved = Math.max(0, metrics.cdcBytesReused - metrics.fixedBytesReused);
    $("#kpi-bytes-saved").textContent = fmtBytes(deltaSaved);
    $("#kpi-mutation-label").textContent = lastMutation;

    const badgeTp = $("#badge-throughput");
    if (badgeTp) badgeTp.textContent = `${metrics.mbps.toFixed(0)} MB/s`;

    kv.set({
      bufSize: fmtBytes(current.length),
      fixedCnt: String(metrics.fixedTotal),
      cdcCnt: String(metrics.cdcTotal),
      cdcTime: `${metrics.cdcMs.toFixed(2)} ms`,
      rootHash: metrics.digest.slice(0, 14) + "…",
    });

    const active = hovered || selected;
    if (active) {
      hoverKv.set({
        track: active.track,
        index: `#${active.chunk.idx}`,
        range: `${fmtBytes(active.chunk.offset)} → ${fmtBytes(active.chunk.offset + active.chunk.size)}`,
        size: fmtBytes(active.chunk.size),
        status: active.chunk.reused ? "REUSED (unchanged)" : "NEW / INVALIDATED",
        hash: active.chunk.hash.slice(0, 16) + "…",
      });
    } else {
      hoverKv.set({
        track: "Click ribbon",
        index: "—",
        range: "—",
        size: "—",
        status: "—",
        hash: "—",
      });
    }

    renderDetailStrip();
  }

  function draw() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!(w > 20 && h > 20)) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = "#0b0f17";
    ctx.fillRect(0, 0, w, h);

    const padX = 24;
    const innerW = Math.max(120, w - padX * 2);
    const totalLen = Math.max(1, current.length);

    // Byte ruler near top with headroom above for non-overlapping mutation callout pills
    const rulerY = 44;
    ctx.strokeStyle = "#243044";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, rulerY);
    ctx.lineTo(padX + innerW, rulerY);
    ctx.stroke();

    ctx.fillStyle = "#94a3b8";
    ctx.font = "11px ui-monospace, monospace";
    const ticks = 8;
    for (let i = 0; i <= ticks; i++) {
      const f = i / ticks;
      const x = padX + f * innerW;
      ctx.beginPath();
      ctx.moveTo(x, rulerY - 4);
      ctx.lineTo(x, rulerY + 4);
      ctx.stroke();
      const lbl = `${Math.round((f * totalLen) / 1024)}K`;
      ctx.fillText(lbl, i === ticks ? x - 26 : x - 10, rulerY - 8);
    }

    const availH = Math.max(150, h - rulerY - 26);
    const gapBetween = 48;
    const ribbonH = Math.max(64, Math.min(96, Math.floor((availH - gapBetween - 32) / 2)));
    const yFixed = rulerY + 34;
    const yCdc = yFixed + ribbonH + gapBetween;

    // Draw non-overlapping mutation callout pills ABOVE the ruler/top ribbon + small gap caret
    for (let mi = 0; mi < editMarkers.length; mi++) {
      const m = editMarkers[mi];
      const mx = padX + (m.offset / totalLen) * innerW;

      ctx.font = "600 10.5px ui-monospace, monospace";
      const tw = ctx.measureText(m.label).width;
      const pw = tw + 14;
      const ph = 18;
      const px = Math.max(padX, Math.min(padX + innerW - pw, mx - pw / 2 + mi * 4));
      const py = 6;

      // Amber callout pill above ruler
      ctx.fillStyle = "rgba(251, 191, 36, 0.18)";
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fde68a";
      ctx.fillText(m.label, px + 7, py + 12.5);

      // Clean pointer stem down to top border of Fixed ribbon (stops BEFORE chunk text!)
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(mx, py + ph);
      ctx.lineTo(mx, yFixed - 6);
      ctx.stroke();

      ctx.fillStyle = "#fbbf24";
      ctx.beginPath();
      ctx.moveTo(mx, yFixed - 1);
      ctx.lineTo(mx - 4.5, yFixed - 7);
      ctx.lineTo(mx + 4.5, yFixed - 7);
      ctx.closePath();
      ctx.fill();

      // Secondary crisp downward caret in the gutter between ribbons (never crossing text!)
      const gutTop = yFixed + ribbonH + 4;
      const gutBot = yCdc - 4;
      ctx.strokeStyle = "rgba(251, 191, 36, 0.7)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(mx, gutTop);
      ctx.lineTo(mx, gutBot - 4);
      ctx.stroke();
      ctx.fillStyle = "#fbbf24";
      ctx.beginPath();
      ctx.moveTo(mx, gutBot);
      ctx.lineTo(mx - 4, gutBot - 6);
      ctx.lineTo(mx + 4, gutBot - 6);
      ctx.closePath();
      ctx.fill();
    }

    layoutRects = [];

    const drawRibbon = (label, sublabel, chunks, y, trackName, accentPct) => {
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "600 12px ui-monospace, monospace";
      ctx.fillText(label, padX, y - 10);

      ctx.fillStyle = accentPct >= 70 ? "#86efac" : "#fca5a5";
      ctx.font = "600 12px ui-monospace, monospace";
      const subW = ctx.measureText(sublabel).width;
      ctx.fillText(sublabel, padX + innerW - subW, y - 10);

      ctx.fillStyle = "#111827";
      ctx.strokeStyle = "#263248";
      ctx.lineWidth = 1;
      ctx.fillRect(padX, y, innerW, ribbonH);
      ctx.strokeRect(padX, y, innerW, ribbonH);

      for (const c of chunks) {
        const rx = padX + (c.offset / totalLen) * innerW;
        const rw = Math.max(2, (c.size / totalLen) * innerW);
        const isHover = hovered && hovered.track === trackName && hovered.chunk.idx === c.idx;
        const isSel = selected && selected.track === trackName && selected.chunk.idx === c.idx;
        const isResync = firstResync && firstResync.track === trackName && firstResync.chunk.idx === c.idx && editCount > 0;

        ctx.fillStyle = c.reused
          ? (isHover ? "#34d399" : "#16a34a")
          : (isHover ? "#fb7185" : "#dc2626");
        ctx.fillRect(rx + 0.75, y + 2, Math.max(1, rw - 1.5), ribbonH - 4);

        ctx.fillStyle = c.reused ? "rgba(187, 247, 208, 0.25)" : "rgba(254, 202, 202, 0.25)";
        ctx.fillRect(rx + 0.75, y + 2, Math.max(1, rw - 1.5), 4);

        if (isSel || isResync) {
          ctx.strokeStyle = isSel ? "#ffffff" : "#7dd3fc";
          ctx.lineWidth = 2;
          ctx.strokeRect(rx + 1.5, y + 2.5, Math.max(1, rw - 3), ribbonH - 5);
        }

        if (rw >= 44) {
          ctx.fillStyle = "#091017";
          ctx.font = "700 10.5px ui-monospace, monospace";
          ctx.fillText(c.hash.slice(0, 6), rx + 5, y + ribbonH * 0.46);
          ctx.fillStyle = "rgba(9, 16, 23, 0.88)";
          ctx.font = "10px ui-monospace, monospace";
          ctx.fillText(`${Math.round(c.size / 1024)}K`, rx + 5, y + ribbonH * 0.46 + 14);
        }

        layoutRects.push({ x: rx, y, w: rw, h: ribbonH, track: trackName, chunk: c });
      }
    };

    drawRibbon(
      `TOP: Naive Fixed-Size Chunking (${Math.round(avgSize / 1024)} KB stride)`,
      `${metrics.fixedReusePct.toFixed(1)}% reused (${metrics.fixedMatched}/${metrics.fixedTotal})`,
      curFixed,
      yFixed,
      "Fixed-Size",
      metrics.fixedReusePct
    );

    drawRibbon(
      `BOTTOM: Gear-Hashed FastCDC (bro.cas.chunk, avg ${Math.round(avgSize / 1024)} KB)`,
      `${metrics.cdcReusePct.toFixed(1)}% reused (${metrics.cdcMatched}/${metrics.cdcTotal})`,
      curCdc,
      yCdc,
      "FastCDC",
      metrics.cdcReusePct
    );

    ctx.restore();
  }

  function spliceBytes(offset, count, label) {
    const next = new Uint8Array(current.length + count);
    next.set(current.subarray(0, offset), 0);
    for (let i = 0; i < count; i++) {
      next[offset + i] = ((i * 37 + editCount * 19 + 0xa5) & 0xff);
    }
    next.set(current.subarray(offset), offset + count);
    current = next;
    editCount++;
    lastMutation = `${label} (#${editCount})`;
    editMarkers.push({ offset, label });
    if (editMarkers.length > 3) editMarkers.shift();
    analyze();
    app.status.ok(`FastCDC ${metrics.cdcReusePct.toFixed(1)}% reuse vs Fixed ${metrics.fixedReusePct.toFixed(1)}% after ${label}`);
  }

  function insert48() { spliceBytes(2048, 48, "+48B @ 2KB"); }
  function splice128() { spliceBytes(Math.floor(current.length * 0.45), 128, "+128B @ mid"); }

  function edit1() {
    const off = Math.floor(current.length * 0.25);
    current[off] ^= 0xff;
    editCount++;
    lastMutation = `Flip 1 byte @ ${fmtBytes(off)} (#${editCount})`;
    editMarkers.push({ offset: off, label: "1B flip" });
    if (editMarkers.length > 3) editMarkers.shift();
    analyze();
    app.status.ok(`Single-byte edit: FastCDC ${metrics.cdcReusePct.toFixed(1)}% reuse, Fixed ${metrics.fixedReusePct.toFixed(1)}%`);
  }

  function reset() {
    current = new Uint8Array(baseline);
    editCount = 0;
    lastMutation = "Baseline (0 edits)";
    editMarkers = [];
    hovered = null;
    analyze();
    app.status.ok("Reset 256 KB buffer to baseline");
  }

  function setAvgSize(sz) {
    avgSize = Number(sz) || 16384;
    recomputeBaseline();
    analyze();
  }

  function selectChunk(track, idx) {
    const arr = track === "Fixed-Size" ? curFixed : curCdc;
    if (arr && arr[idx]) {
      selected = { track, chunk: arr[idx] };
      updateDom();
      draw();
    }
  }

  $("#btn-insert-48").addEventListener("click", insert48);
  $("#btn-splice-128").addEventListener("click", splice128);
  $("#btn-edit-1").addEventListener("click", edit1);
  $("#btn-reset-buf").addEventListener("click", reset);
  $("#sel-avg-size").addEventListener("change", (e) => setAvgSize(Number(e.target.value)));

  canvas.addEventListener("mousemove", (e) => {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const hit = layoutRects.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) || null;
    if (hit !== hovered) {
      hovered = hit;
      updateDom();
      draw();
    }
  });
  canvas.addEventListener("click", (e) => {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const hit = layoutRects.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) || null;
    if (hit) {
      selected = { track: hit.track, chunk: hit.chunk };
      updateDom();
      draw();
    }
  });
  canvas.addEventListener("mouseleave", () => {
    if (hovered) { hovered = null; updateDom(); draw(); }
  });

  recomputeBaseline();
  analyze();

  return {
    insert48,
    splice128,
    edit1,
    reset,
    setAvgSize,
    selectChunk,
    redraw: draw,
    getState: () => ({
      avgSize,
      bufferBytes: current.length,
      editCount,
      lastMutation,
      metrics: { ...metrics },
      selected: selected ? { track: selected.track, idx: selected.chunk.idx, hash: selected.chunk.hash, reused: selected.chunk.reused } : null,
      firstResync: firstResync ? { track: firstResync.track, idx: firstResync.chunk.idx, hash: firstResync.chunk.hash, reused: firstResync.chunk.reused } : null,
    }),
  };
}
