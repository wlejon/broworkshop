// Headless acceptance test for Zero-Copy Arrow Stream & Anomaly Workbench.

import { check, test, frames, waitFor, clickOn, shot, text, q, done } from "/lib/kit/test.js";

waitFor(() => {
  const app = globalThis.__arrowWorkbench;
  return app && /ready/.test(text('#status')) && app.ingest.table.rowCount >= 16384;
}, 'arrow-stream-workbench booted and populated initial 4 chunks', 25000);

const app = globalThis.__arrowWorkbench;
frames(10);

test('boot: 3D helical telemetry cloud rendered via canonical shaderBuffer path', () => {
  check(app.ingest.table.chunkCount >= 4, `at least 4 telemetry chunks present (got ${app.ingest.table.chunkCount})`);
  check(typeof app.cloudNode.setInstanceBuffer === 'undefined', 'canonical shaderBuffer path only');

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
  check(lit > 600, `3D telemetry helix rendered non-black pixels (lit=${lit})`);
  shot('arrow-stream-workbench');
});

test('ring stream eviction + zero-copy chunk + SIMD-JIT window anomaly + dirty GPU pack', () => {
  // Pause auto-stream so chunk assertions are deterministic
  app.state.paused = true;

  // Trigger 1-chunk in-place mutation while <= 8 chunks: dirty pack touches 1 chunk & RQ reuses the rest!
  const chunksBefore = app.ingest.table.chunkCount;
  const spikeRes = app.injectSpikeInPlace();
  check(spikeRes.packRes.chunksTouched === 1,
    `in-place anomaly packDirtyToKernelBuffer touched 1 chunk (got ${spikeRes.packRes.chunksTouched})`);
  check(spikeRes.reusedChunks === Math.max(0, chunksBefore - 1),
    `ReactiveQuery reused ${chunksBefore - 1} clean chunks (got ${spikeRes.reusedChunks})`);
  check(spikeRes.anomalyCount > 0 && spikeRes.windowRows > 0,
    `materializeDerived + Query.window detected ${spikeRes.anomalyCount} anomalies`);

  // Attach an externalized TypedArray zero-copy chunk
  const zRes = app.appendZeroCopyChunk();
  check(app.ingest.totalZeroCopyChunks >= 1 && zRes.windowRows > 0,
    `appendZeroCopyChunk attached external TypedArrays (zeroCopy=${app.ingest.totalZeroCopyChunks})`);

  // Push additional chunks until ring eviction caps chunkCount <= 8
  for (let i = 0; i < 6; i++) app.pushChunk(-1, 0);
  check(app.ingest.table.chunkCount <= 8,
    `ring cap kept chunkCount <= 8 (got ${app.ingest.table.chunkCount})`);
  check(app.ingest.totalEvictedChunks >= 1,
    `evictOldestChunks evicted ${app.ingest.totalEvictedChunks} old chunks`);
});

test('arrow ipc: in-memory toArrowIpc/fromArrowIpc + disk saveArrowIpc/mmapArrowIpc with U64 seq', () => {
  clickOn('#btn-arrow-ipc');
  frames(2);
  check(app.state.arrowMem && app.state.arrowMem.ok && app.state.arrowMem.bytes > 100000,
    `in-memory Arrow IPC verified (${app.state.arrowMem?.bytes} B)`);

  clickOn('#btn-arrow-mmap');
  frames(2);
  check(app.state.arrowMmap && app.state.arrowMmap.ok && app.state.arrowMmap.bytes > 100000,
    `zero-copy mmap Arrow IPC file verified (${app.state.arrowMmap?.bytes} B)`);
});

done('arrow-stream-workbench');
