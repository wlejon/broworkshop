// Zero-Copy Telemetry Ingest Engine:
//   - StreamIngestor ring buffer (pushTypedBatch -> drain)
//   - Ring eviction (evictOldestChunks keeping <= MAX_RING_CHUNKS)
//   - Externalized TypedArray chunk zero-copy attach (appendZeroCopyChunk)
//   - ARROW1 IPC serialization & zero-copy mmap verification (toArrowIpc / fromArrowIpc / saveArrowIpc / mmapArrowIpc)

const fs = require('fs');
const os = require('os');
const path = require('path');

const q = bro.table;

export const CHANNEL_COUNT = 8;
export const CHUNK_ROWS = 4096;
export const MAX_RING_CHUNKS = 8;
export const MAX_RENDER_POINTS = CHUNK_ROWS * MAX_RING_CHUNKS;

export const CHANNEL_DEFS = [
  { id: 0, name: 'CH0 RF',     hex: '#28e0ff', rgb: [0.16, 0.88, 1.00] },
  { id: 1, name: 'CH1 GyroX',  hex: '#39e58c', rgb: [0.22, 0.90, 0.55] },
  { id: 2, name: 'CH2 GyroY',  hex: '#ffd447', rgb: [1.00, 0.83, 0.28] },
  { id: 3, name: 'CH3 MagZ',   hex: '#ff9243', rgb: [1.00, 0.57, 0.26] },
  { id: 4, name: 'CH4 Therm',  hex: '#ff4fd8', rgb: [1.00, 0.31, 0.85] },
  { id: 5, name: 'CH5 Strain', hex: '#8b9eff', rgb: [0.55, 0.62, 1.00] },
  { id: 6, name: 'CH6 RailV',  hex: '#57ffd8', rgb: [0.34, 1.00, 0.85] },
  { id: 7, name: 'CH7 BusI',   hex: '#ffa4d8', rgb: [1.00, 0.64, 0.85] },
];

export const TELEMETRY_SCHEMA = {
  seq: 'u64',
  tick: 'i32',
  channel: 'i32',
  val: 'f32',
  baseline: 'f32',
  x: 'f32',
  y: 'f32',
  z: 'f32',
  scale: 'f32',
  r: 'f32',
  g: 'f32',
  b: 'f32',
  glow: 'f32',
};

export function createTelemetryIngest() {
  const table = q.create(TELEMETRY_SCHEMA);
  const stream = q.createStream(TELEMETRY_SCHEMA, {
    maxChunks: MAX_RING_CHUNKS,
    maxPendingChunks: 16,
    dropOnOverflow: true,
  });

  // Reusable TypedArray batch buffers for StreamIngestor path
  const bSeq = new BigUint64Array(CHUNK_ROWS);
  const bTick = new Int32Array(CHUNK_ROWS);
  const bChannel = new Int32Array(CHUNK_ROWS);
  const bVal = new Float32Array(CHUNK_ROWS);
  const bBaseline = new Float32Array(CHUNK_ROWS);
  const bX = new Float32Array(CHUNK_ROWS);
  const bY = new Float32Array(CHUNK_ROWS);
  const bZ = new Float32Array(CHUNK_ROWS);
  const bScale = new Float32Array(CHUNK_ROWS);
  const bR = new Float32Array(CHUNK_ROWS);
  const bG = new Float32Array(CHUNK_ROWS);
  const bB = new Float32Array(CHUNK_ROWS);
  const bGlow = new Float32Array(CHUNK_ROWS);

  let nextSeq = 1000000000000n;
  let tickCursor = 0;
  let totalEvictedChunks = 0;
  let totalZeroCopyChunks = 0;
  let phase = 0;

  let seed = 0x5c1a49e1;
  const rnd = () => {
    seed = (seed ^ (seed << 13)) >>> 0;
    seed = (seed ^ (seed >>> 17)) >>> 0;
    seed = (seed ^ (seed << 5)) >>> 0;
    return seed / 4294967296.0;
  };

  function fillBatchArrays(arrays, count, spikeChannel = -1, spikeGain = 0.0) {
    const samplesPerTick = CHANNEL_COUNT;
    const numTicks = Math.floor(count / samplesPerTick);
    const totalWindowTicks = MAX_RING_CHUNKS * (CHUNK_ROWS / CHANNEL_COUNT);

    for (let i = 0; i < count; i++) {
      const ch = i % CHANNEL_COUNT;
      const localTick = Math.floor(i / samplesPerTick);
      const t = tickCursor + localTick;
      const ang = (ch / CHANNEL_COUNT) * Math.PI * 2.0 + t * 0.008;
      const baseSignal = Math.sin(t * 0.06 + ch * 0.9) * 0.8 + Math.cos(t * 0.025 + ch * 1.7) * 0.4;
      const noise = (rnd() - 0.5) * 0.28;
      let spike = 0.0;
      const spikeCenter = Math.floor(numTicks * 0.55);
      if (spikeChannel >= 0 && (ch === spikeChannel || ch === ((spikeChannel + 3) % CHANNEL_COUNT))) {
        const dist = Math.abs(localTick - spikeCenter);
        if (dist < 14) spike = spikeGain * Math.exp(-(dist * dist) / 28.0);
      } else if (rnd() < 0.0035) {
        spike = (rnd() > 0.5 ? 1.0 : -1.0) * (1.35 + rnd() * 0.9);
      }

      const val = baseSignal + noise + spike;
      const dev = Math.abs(val - baseSignal);
      const isSpike = dev > 0.95;

      const def = CHANNEL_DEFS[ch];
      const rad = 7.5 + val * 1.45 + ch * 0.55;
      // Map height cyclically within visible [-8, +8] helix envelope
      const hNorm = ((t % totalWindowTicks) / totalWindowTicks) * 16.0 - 8.0;

      arrays.seq[i] = nextSeq++;
      arrays.tick[i] = t;
      arrays.channel[i] = ch;
      arrays.val[i] = val;
      arrays.baseline[i] = baseSignal;
      arrays.x[i] = Math.cos(ang) * rad;
      arrays.y[i] = hNorm;
      arrays.z[i] = Math.sin(ang) * rad;
      arrays.scale[i] = isSpike ? 0.24 : 0.09;

      if (isSpike) {
        arrays.r[i] = 1.00;
        arrays.g[i] = 0.22;
        arrays.b[i] = 0.18;
        arrays.glow[i] = 1.25;
      } else {
        arrays.r[i] = def.rgb[0];
        arrays.g[i] = def.rgb[1];
        arrays.b[i] = def.rgb[2];
        arrays.glow[i] = 0.35 + Math.min(0.45, dev * 0.4);
      }
    }
    phase += 0.25;
    tickCursor += numTicks;
  }

  function evictToRingCap() {
    if (table.chunkCount <= MAX_RING_CHUNKS) return 0;
    const excess = table.chunkCount - MAX_RING_CHUNKS;
    const evicted = table.evictOldestChunks(excess);
    totalEvictedChunks += evicted;
    return evicted;
  }

  function pushStreamChunk(spikeChannel = -1, spikeGain = 2.4) {
    fillBatchArrays({
      seq: bSeq, tick: bTick, channel: bChannel, val: bVal, baseline: bBaseline,
      x: bX, y: bY, z: bZ, scale: bScale, r: bR, g: bG, b: bB, glow: bGlow,
    }, CHUNK_ROWS, spikeChannel, spikeGain);

    stream.pushTypedBatch(CHUNK_ROWS, {
      seq: bSeq, tick: bTick, channel: bChannel, val: bVal, baseline: bBaseline,
      x: bX, y: bY, z: bZ, scale: bScale, r: bR, g: bG, b: bB, glow: bGlow,
    });
    const prevEvicted = stream.stats().chunksEvicted | 0;
    const drained = stream.drain(table);
    const drainEvicted = (stream.stats().chunksEvicted | 0) - prevEvicted;
    totalEvictedChunks += drainEvicted;
    const manualEvicted = evictToRingCap();
    return { drained, evicted: drainEvicted + manualEvicted };
  }

  function appendZeroCopyExternalChunk(rowCount = 2048, spikeChannel = 2) {
    const n = Math.max(8, Math.min(CHUNK_ROWS, rowCount | 0));
    const ext = {
      seq: new BigUint64Array(n),
      tick: new Int32Array(n),
      channel: new Int32Array(n),
      val: new Float32Array(n),
      baseline: new Float32Array(n),
      x: new Float32Array(n),
      y: new Float32Array(n),
      z: new Float32Array(n),
      scale: new Float32Array(n),
      r: new Float32Array(n),
      g: new Float32Array(n),
      b: new Float32Array(n),
      glow: new Float32Array(n),
    };
    fillBatchArrays(ext, n, spikeChannel, 2.75);
    table.appendZeroCopyChunk(n, ext);
    totalZeroCopyChunks += 1;
    const evicted = evictToRingCap();
    return { rows: n, evicted };
  }

  function mutateLatestChunkInPlace(spikeChannel = 4) {
    // Mutates only the tail chunk in-place via table.set to trigger 1-chunk dirty pack + reuse!
    const rows = table.rowCount;
    if (rows < 64) return 0;
    const def = CHANNEL_DEFS[spikeChannel] || CHANNEL_DEFS[0];
    const start = Math.max(0, rows - 96);
    for (let i = start; i < rows; i++) {
      if ((i % CHANNEL_COUNT) === spikeChannel) {
        const spikeVal = Number(table.get(i, 'baseline') || 0) + 2.65;
        table.updateRow(i, {
          val: spikeVal,
          scale: 0.28,
          r: 1.00,
          g: 0.18,
          b: 0.22,
          glow: 1.40,
        });
      } else {
        table.updateRow(i, {
          glow: 0.42,
          r: def.rgb[0] * 0.7 + 0.3 * Number(table.get(i, 'r') || 0),
        });
      }
    }
    return 1;
  }

  function roundTripArrowBuffer() {
    const t0 = performance.now();
    const bytes = table.toArrowIpc();
    const restored = q.fromArrowIpc(bytes);
    const ms = performance.now() - t0;
    const verified = (
      restored.rowCount === table.rowCount &&
      restored.columnCount === table.columnCount &&
      table.rowCount > 0 &&
      String(restored.get(0, 'seq')) === String(table.get(0, 'seq')) &&
      String(restored.get(table.rowCount - 1, 'seq')) === String(table.get(table.rowCount - 1, 'seq'))
    );
    return { ok: verified, bytes: bytes.byteLength, ms, rows: table.rowCount };
  }

  function saveAndMmapArrow() {
    const filePath = path.join(os.tmpdir(), 'bro_arrow_stream_workbench.arrow');
    const t0 = performance.now();
    const savedOk = table.saveArrowIpc(filePath);
    const snap = q.mmapArrowIpc(filePath);
    const ms = performance.now() - t0;
    const bytes = fs.statSync(filePath).size;
    const verified = (
      savedOk &&
      snap.rowCount === table.rowCount &&
      table.rowCount > 0 &&
      String(snap.get(0, 'seq')) === String(table.get(0, 'seq'))
    );
    snap.close();
    return { ok: verified, bytes, ms, rows: table.rowCount, path: filePath };
  }

  return {
    table,
    stream,
    get totalEvictedChunks() { return totalEvictedChunks; },
    get totalZeroCopyChunks() { return totalZeroCopyChunks; },
    get tickCursor() { return tickCursor; },
    pushStreamChunk,
    appendZeroCopyExternalChunk,
    mutateLatestChunkInPlace,
    roundTripArrowBuffer,
    saveAndMmapArrow,
  };
}
