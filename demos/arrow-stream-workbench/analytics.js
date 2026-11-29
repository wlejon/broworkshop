// Stream Analytics Pipeline:
//   - Brass SIMD-JIT materializeDerived(..., { jit: true })
//   - Partitioned Query.window (rolling_avg, rolling_max, delta, cum_sum)
//   - ReactiveQuery per-channel census (reused vs recomputed chunks)
//   - RangeIndex top-K anomaly leaderboard + SpatialIndex click probe
//   - packDirtyToKernelBuffer into persistent GPU KernelBuffers

import { MAX_RENDER_POINTS, CHANNEL_COUNT } from "./ingest.js";

const q = bro.table;

const POSE_PACK = { layout: 'aos', fields: ['x', 'y', 'z', 'scale'] };
const TINT_PACK = { layout: 'aos', fields: ['r', 'g', 'b', 'glow'] };

export function createStreamAnalytics(telemetryTable) {
  const poseKb = bro.kernel.createBuffer(MAX_RENDER_POINTS * 16);
  const tintKb = bro.kernel.createBuffer(MAX_RENDER_POINTS * 16);

  let censusRq = telemetryTable.query()
    .groupBy(['channel'])
    .agg({
      count: q.count(),
      meanVal: q.avg('val'),
      maxVal: q.max('val'),
    })
    .orderBy('channel')
    .reactive();

  // Tail-window reactive query tracking per-channel anomalies directly on live table
  let lastPackedVersion = 0;
  let lastPackRes = { rowsPacked: 0, chunksTouched: 0, bytesWritten: 0 };
  let lastCensusRes = { rows: [], recomputedChunks: 0, reusedChunks: 0 };
  let lastDerivedRows = 0;
  let lastWindowRows = 0;
  let lastAnomalyCount = 0;

  function ensureIndexes() {
    telemetryTable.createSpatialIndex('pos3d', ['x', 'y', 'z'], 2.5);
  }

  function packGpuBuffers(evictedChunks = 0) {
    // If ring evicted chunks, linear chunk offsets shifted, so repack all live chunks (sinceVer=0).
    // Otherwise pack ONLY dirty chunks since lastPackedVersion!
    const sinceVer = evictedChunks > 0 ? 0 : lastPackedVersion;
    const pRes = telemetryTable.packDirtyToKernelBuffer(sinceVer, POSE_PACK, poseKb);
    telemetryTable.packDirtyToKernelBuffer(sinceVer, TINT_PACK, tintKb);
    lastPackedVersion = telemetryTable.version;
    lastPackRes = pRes;
    return pRes;
  }

  function analyze(focusChannel = 0, threshold = 1.1) {
    ensureIndexes();

    const cq = censusRq.refresh();
    lastCensusRes = {
      rows: cq.table ? cq.table.toArray() : [],
      recomputedChunks: cq.recomputedChunks | 0,
      reusedChunks: cq.reusedChunks | 0,
    };

    // 1. Brass SIMD-JIT derived telemetry column (deviation = val - baseline, abs_dev = abs(val - baseline))
    const derived = telemetryTable.materializeDerived([
      { name: 'deviation', type: 'f32', expr: q.sub(q.col('val'), q.col('baseline')) },
      { name: 'abs_dev', type: 'f32', expr: q.abs(q.sub(q.col('val'), q.col('baseline'))) },
    ], { jit: true });
    lastDerivedRows = derived.rowCount;

    // 2. Partitioned Query.window over each channel ordered by tick
    const focusSlice = derived.query()
      .where(q.eq('channel', focusChannel | 0))
      .orderBy('tick')
      .toTable();

    const windowed = focusSlice.evaluateWindows([
      {
        op: 'rolling_avg',
        alias: 'roll_avg',
        inputCol: 'val',
        partitionBy: ['channel'],
        orderBy: 'tick',
        framePreceding: 12,
      },
      {
        op: 'rolling_max',
        alias: 'roll_max',
        inputCol: 'abs_dev',
        partitionBy: ['channel'],
        orderBy: 'tick',
        framePreceding: 12,
      },
      {
        op: 'delta',
        alias: 'step_delta',
        inputCol: 'val',
        partitionBy: ['channel'],
        orderBy: 'tick',
        defaultValue: 0,
      },
      {
        op: 'cum_sum',
        alias: 'cum_energy',
        inputCol: 'abs_dev',
        partitionBy: ['channel'],
        orderBy: 'tick',
      },
    ]);
    lastWindowRows = windowed.rowCount;

    // 3. RangeIndex over derived 'abs_dev' for exact Top-K Anomaly Leaderboard
    derived.createRangeIndex('abs_dev');
    const anomRows = derived.query()
      .where(q.ge('abs_dev', threshold))
      .orderBy('abs_dev', true)
      .toTable();
    lastAnomalyCount = anomRows.rowCount;

    const topAnomalies = [];
    const topK = Math.min(5, anomRows.rowCount);
    for (let i = 0; i < topK; i++) {
      topAnomalies.push({
        seq: anomRows.get(i, 'seq'),
        tick: anomRows.get(i, 'tick') | 0,
        channel: anomRows.get(i, 'channel') | 0,
        val: Number(anomRows.get(i, 'val') || 0),
        absDev: Number(anomRows.get(i, 'abs_dev') || 0),
      });
    }

    // Build compact tail window array for 2D signal chart (last <= 160 samples of focus channel)
    const chartSamples = [];
    const wn = windowed.rowCount;
    const start = Math.max(0, wn - 160);
    for (let i = start; i < wn; i++) {
      chartSamples.push({
        tick: windowed.get(i, 'tick') | 0,
        val: Number(windowed.get(i, 'val') || 0),
        rollAvg: Number(windowed.get(i, 'roll_avg') || 0),
        absDev: Number(windowed.get(i, 'abs_dev') || 0),
        isAnomaly: Number(windowed.get(i, 'abs_dev') || 0) >= threshold,
      });
    }

    return {
      chartSamples,
      topAnomalies,
      anomalyCount: lastAnomalyCount,
      censusRows: lastCensusRes.rows,
      recomputedChunks: lastCensusRes.recomputedChunks,
      reusedChunks: lastCensusRes.reusedChunks,
      packRes: lastPackRes,
      derivedRows: lastDerivedRows,
      windowRows: lastWindowRows,
    };
  }

  return {
    poseKb,
    tintKb,
    get lastPackRes() { return lastPackRes; },
    get lastCensusRes() { return lastCensusRes; },
    get lastAnomalyCount() { return lastAnomalyCount; },
    packGpuBuffers,
    analyze,
  };
}
