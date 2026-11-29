// Zero-Copy Telemetry Ingest Engine (8-Channel Parallel Waterfall Geometry):
//   - StreamIngestor ring buffer (pushTypedBatch -> drain with maxChunks=8)
//   - Externalized TypedArray chunk zero-copy attach (appendZeroCopyChunk)
//   - ARROW1 IPC serialization & zero-copy mmap verification

const fs = require('fs');
const os = require('os');
const path = require('path');

const q = bro.table;

export const CHANNEL_COUNT = 8;
export const CHUNK_ROWS = 4096;
export const MAX_RING_CHUNKS = 8;
export const MAX_RENDER_POINTS = CHUNK_ROWS * MAX_RING_CHUNKS;
export const LANE_SPACING = 3.6;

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

export function laneX(ch) {
  return (ch - (CHANNEL_COUNT - 1) * 0.5) * LANE_SPACING;
}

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
      const baseSignal = Math.sin(t * 0.045 + ch * 0.8) * 0.55 + Math.cos(t * 0.018 + ch * 1.5) * 0.25;
      const noise = (rnd() - 0.5) * 0.16;
      let spike = 0.0;
      const spikeCenter = Math.floor(numTicks * 0.55);
      if (spikeChannel >= 0 && ch === spikeChannel) {
        const dist = Math.abs(localTick - spikeCenter);
        if (dist < 14) spike = spikeGain * Math.exp(-(dist * dist) / 24.0);
      } else if (rnd() < 0.0018) {
        spike = 1.45 + rnd() * 1.1;
      }

      const val = baseSignal + noise + spike;
      const dev = Math.abs(val - baseSignal);
      const isSpike = dev > 0.95;

      const def = CHANNEL_DEFS[ch];
      // Clean parallel 3D waterfall coordinates:
      //   X = sensor channel lane (-12.6 .. +12.6)
      //   Z = sweeping time coordinate (-12 .. +12)
      //   Y = calm waveform near 0, anomalies shoot dramatically upward as tall crimson peaks!
      const lx = laneX(ch) + Math.sin(t * 0.12 + ch) * 0.12;
      const lz = ((t % totalWindowTicks) / totalWindowTicks) * 24.0 - 12.0;
      const ly = isSpike ? (1.4 + dev * 2.4) : (val * 0.95);

      arrays.seq[i] = nextSeq++;
      arrays.tick[i] = t;
      arrays.channel[i] = ch;
      arrays.val[i] = val;
      arrays.baseline[i] = baseSignal;
      arrays.x[i] = lx;
      arrays.y[i] = ly;
      arrays.z[i] = lz;
      arrays.scale[i] = isSpike ? 0.26 : 0.085;

      if (isSpike) {
        arrays.r[i] = 1.00;
        arrays.g[i] = 0.20;
        arrays.b[i] = 0.18;
        arrays.glow[i] = 1.35;
      } else {
        arrays.r[i] = def.rgb[0];
        arrays.g[i] = def.rgb[1];
        arrays.b[i] = def.rgb[2];
        arrays.glow[i] = 0.34 + Math.min(0.40, dev * 0.35);
      }
    }
    tickCursor += numTicks;
  }

  function evictToRingCap() {
    if (table.chunkCount <= MAX_RING_CHUNKS) return 0;
    const excess = table.chunkCount - MAX_RING_CHUNKS;
    const evicted = table.evictOldestChunks(excess);
    totalEvictedChunks += evicted;
    return evicted;
  }

  function pushStreamChunk(spikeChannel = -1, spikeGain = 2.45) {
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

  function appendZeroCopyExternalChunk(spikeChannel = 2) {
    // Full 4096-row externalized zero-copy chunk maps cleanly onto one fixed GPU ring slot!
    const n = CHUNK_ROWS;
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

  function mutateLatestChunkInPlace(spikeChannel = 0) {
    const rows = table.rowCount;
    if (rows < 128) return 0;
    const start = Math.max(0, rows - 160);
    for (let i = start; i < rows; i++) {
      if ((i % CHANNEL_COUNT) === spikeChannel) {
        const base = Number(table.get(i, 'baseline') || 0);
        const rel = ((i - start) / 160) - 0.5;
        const bump = 2.65 * Math.exp(-(rel * rel) / 0.045);
        if (bump > 0.85) {
          table.updateRow(i, {
            val: base + bump,
            y: 1.5 + bump * 2.4,
            scale: 0.28,
            r: 1.00,
            g: 0.18,
            b: 0.20,
            glow: 1.45,
          });
        }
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
