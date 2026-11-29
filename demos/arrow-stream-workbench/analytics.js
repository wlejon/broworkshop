// Stream Analytics + Fixed-Slot GPU Ring Upload Pipeline:
//   - Fixed GPU ring slot per globally unique chunkId: slot = chunkId % 8 -> packChunkToKernelBuffer!
//   - chunkId-keyed ReactiveQuery reuses 7/8 chunks across BOTH in-place edits AND ring eviction!
//   - Brass SIMD-JIT materializeDerived(..., { jit: true })
//   - Partitioned Query.window (rolling_avg, rolling_max, delta, cum_sum)
//   - RangeIndex Top-K Anomaly Leaderboard + SpatialIndex click probe

import { MAX_RING_CHUNKS, CHUNK_ROWS, MAX_RENDER_POINTS } from "./ingest.js";

const q = bro.table;

const POSE_PACK = { layout: 'aos', fields: ['x', 'y', 'z', 'scale'] };
const TINT_PACK = { layout: 'aos', fields: ['r', 'g', 'b', 'glow'] };

export function createStreamAnalytics(telemetryTable) {
  const poseKb = bro.kernel.createBuffer(MAX_RENDER_POINTS * 16);
  const tintKb = bro.kernel.createBuffer(MAX_RENDER_POINTS * 16);

  // Stable GPU slot allocator: map each live globally unique chunkId -> fixed slot [0..7]
  // so temporary tables incrementing global chunkId never shift or collide with live slots!
  const gpuSlots = Array.from({ length: MAX_RING_CHUNKS }, () => ({ chunkId: 0, dirtyVersion: 0, active: false }));
  const chunkIdToSlot = new Map();
  let lastDirtySlots = new Set();

  const censusRq = telemetryTable.query()
    .groupBy(['channel'])
    .agg({
      count: q.count(),
      meanVal: q.avg('val'),
      maxVal: q.max('val'),
    })
    .orderBy('channel')
    .reactive();

  let lastPackRes = { rowsPacked: 0, chunksTouched: 0, bytesWritten: 0, dirtySlots: [] };
  let lastCensusRes = { rows: [], recomputedChunks: 0, reusedChunks: 0 };
  let lastAnomalyCount = 0;

  function packRingSlotsToGpu() {
    const nChunks = telemetryTable.chunkCount;
    const liveIds = new Set();
    for (let ci = 0; ci < nChunks; ci++) {
      liveIds.add(telemetryTable.chunkId(ci));
    }

    // 1. Release slots belonging to evicted chunks
    for (const [cid, slot] of Array.from(chunkIdToSlot.entries())) {
      if (!liveIds.has(cid)) {
        chunkIdToSlot.delete(cid);
        gpuSlots[slot].active = false;
        gpuSlots[slot].chunkId = 0;
        gpuSlots[slot].dirtyVersion = 0;
      }
    }

    const dirtySlots = [];
    let chunksTouched = 0;
    let rowsPacked = 0;
    let bytesWritten = 0;

    // 2. Claim free slots for newly appended chunks and upload ONLY new or dirty slots
    for (let ci = 0; ci < nChunks; ci++) {
      const cid = telemetryTable.chunkId(ci);
      const dv = telemetryTable.chunkDirtyVersion(ci);
      let slot = chunkIdToSlot.get(cid);
      if (slot === undefined) {
        slot = gpuSlots.findIndex((s) => !s.active);
        if (slot < 0) slot = ci % MAX_RING_CHUNKS;
        chunkIdToSlot.set(cid, slot);
      }
      const cur = gpuSlots[slot];
      if (!cur.active || cur.chunkId !== cid || cur.dirtyVersion !== dv) {
        const dstRowOff = slot * CHUNK_ROWS;
        const p = telemetryTable.packChunkToKernelBuffer(ci, dstRowOff, POSE_PACK, poseKb);
        telemetryTable.packChunkToKernelBuffer(ci, dstRowOff, TINT_PACK, tintKb);
        cur.chunkId = cid;
        cur.dirtyVersion = dv;
        cur.active = true;
        dirtySlots.push(slot);
        chunksTouched++;
        rowsPacked += p.rowsPacked | 0;
        bytesWritten += p.bytesWritten | 0;
      }
    }

    lastDirtySlots = new Set(dirtySlots);
    lastPackRes = { rowsPacked, chunksTouched, bytesWritten, dirtySlots };
    return lastPackRes;
  }

  function analyze(focusChannel = 0, threshold = 1.1) {
    telemetryTable.createSpatialIndex('pos3d', ['x', 'y', 'z'], 2.5);

    const cq = censusRq.refresh();
    lastCensusRes = {
      rows: cq.table ? cq.table.toArray() : [],
      recomputedChunks: cq.recomputedChunks | 0,
      reusedChunks: cq.reusedChunks | 0,
    };

    // 1. Brass SIMD-JIT derived deviation columns
    const derived = telemetryTable.materializeDerived([
      { name: 'deviation', type: 'f32', expr: q.sub(q.col('val'), q.col('baseline')) },
      { name: 'abs_dev', type: 'f32', expr: q.abs(q.sub(q.col('val'), q.col('baseline'))) },
    ], { jit: true });

    // 2. Partitioned Query.window over inspected channel ordered by tick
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

    // 3. RangeIndex over abs_dev for exact Top-K Anomaly Leaderboard + 3D Spike Callout position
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
        pos: [
          Number(anomRows.get(i, 'x') || 0),
          Number(anomRows.get(i, 'y') || 0),
          Number(anomRows.get(i, 'z') || 0),
        ],
      });
    }

    const chartSamples = [];
    const wn = windowed.rowCount;
    const start = Math.max(0, wn - 180);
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
      gpuSlots: gpuSlots.map((s, idx) => ({ slot: idx, active: s.active, dirty: lastDirtySlots.has(idx) })),
      derivedRows: derived.rowCount,
      windowRows: windowed.rowCount,
    };
  }

  return {
    poseKb,
    tintKb,
    get lastPackRes() { return lastPackRes; },
    get lastCensusRes() { return lastCensusRes; },
    get lastAnomalyCount() { return lastAnomalyCount; },
    packRingSlotsToGpu,
    analyze,
  };
}
