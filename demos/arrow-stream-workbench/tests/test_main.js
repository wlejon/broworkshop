// Headless acceptance test for Zero-Copy Telemetry & Anomaly Monitor.

import { check, test, frames, waitFor, clickOn, shot, text, q, done } from "/lib/kit/test.js";

waitFor(() => {
  const app = globalThis.__arrowWorkbench;
  return app && /ready/.test(text('#status')) && app.ingest.table.rowCount === 32768;
}, 'arrow-stream-workbench booted with full 8-slot sliding ring (32,768 rows)', 25000);

const app = globalThis.__arrowWorkbench;
app.state.paused = true;
frames(10);

test('boot: 8-channel 3D waterfall rendered + steady-state 7/8 chunk reuse after eviction', () => {
  check(app.ingest.table.chunkCount === 8, `8 ring chunks active (got ${app.ingest.table.chunkCount})`);
  check(app.ingest.totalEvictedChunks >= 1, `initial ring rollover evicted >=1 chunk (got ${app.ingest.totalEvictedChunks})`);
  const res = app.state.lastAnalysis;
  check(res.reusedChunks === 7 && res.recomputedChunks === 1,
    `chunkId-keyed ReactiveQuery reused 7/8 chunks across eviction (got reused=${res.reusedChunks}, recomp=${res.recomputedChunks})`);
  check(res.packRes.chunksTouched === 1,
    `fixed-slot packChunkToKernelBuffer uploaded only 1/8 chunk (got ${res.packRes.chunksTouched})`);

  const rect = q('#gpu-canvas').getBoundingClientRect();
  const img = getPixels(
    Math.round(rect.left + rect.width * 0.15),
    Math.round(rect.top + rect.height * 0.15),
    Math.round(rect.width * 0.70),
    Math.round(rect.height * 0.70)
  );
  let lit = 0;
  for (let i = 0; i < img.data.length; i += 4) {
    if (img.data[i] + img.data[i + 1] + img.data[i + 2] > 42) lit++;
  }
  check(lit > 600, `3D 8-channel waterfall rendered visible pixels (lit=${lit})`);
  shot('arrow-stream-workbench');
});

test('sliding ring streaming + zero-copy chunk + in-place spike preserve 7/8 reuse', () => {
  // Stream 3 more chunks (each evicts 1 oldest & uploads ONLY 1 slot!)
  for (let i = 0; i < 3; i++) {
    const r = app.pushChunk(-1, 0);
    check(r.reusedChunks === 7 && r.recomputedChunks === 1,
      `stream step ${i}: ReactiveQuery reused 7/8 chunks across eviction (reused=${r.reusedChunks})`);
    check(r.packRes.chunksTouched === 1,
      `stream step ${i}: GPU ring uploaded 1/8 slot (touched=${r.packRes.chunksTouched})`);
  }

  // Attach full 4096-row externalized zero-copy chunk -> still 7/8 reuse!
  const zRes = app.appendZeroCopyChunk();
  check(app.ingest.totalZeroCopyChunks >= 1, 'external zero-copy chunk attached');
  check(zRes.reusedChunks === 7 && zRes.recomputedChunks === 1,
    `zero-copy chunk attach reused 7/8 chunks (reused=${zRes.reusedChunks})`);
  check(zRes.packRes.chunksTouched === 1,
    `zero-copy chunk GPU upload touched 1/8 slot (touched=${zRes.packRes.chunksTouched})`);

  // In-place spike mutation on tail chunk -> 1/8 upload & 7/8 reuse!
  const spikeRes = app.injectSpikeInPlace();
  check(spikeRes.packRes.chunksTouched === 1 && spikeRes.reusedChunks === 7,
    `in-place spike kept 1-slot upload & 7/8 RQ reuse`);
  check(spikeRes.anomalyCount > 0 && spikeRes.windowRows > 0,
    `SIMD-JIT + Query.window detected ${spikeRes.anomalyCount} anomalies`);
});

test('arrow ipc: in-memory toArrowIpc/fromArrowIpc + disk saveArrowIpc/mmapArrowIpc with U64 seq', () => {
  clickOn('#btn-arrow-ipc');
  frames(2);
  check(app.state.arrowMem && app.state.arrowMem.ok && app.state.arrowMem.bytes > 200000,
    `in-memory Arrow IPC verified (${app.state.arrowMem?.bytes} B)`);

  clickOn('#btn-arrow-mmap');
  frames(2);
  check(app.state.arrowMmap && app.state.arrowMmap.ok && app.state.arrowMmap.bytes > 200000,
    `zero-copy mmap Arrow IPC file verified (${app.state.arrowMmap?.bytes} B)`);
});

done('arrow-stream-workbench');
