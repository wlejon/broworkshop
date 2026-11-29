// Chronos VM & 3D Heap Dominator Debugger — Workload Simulation,
// U64 pointer allocation, StreamIngestor batching, and dual TableTimelines.

const q = bro.table;

export const MAX_NODES = 4096;
export const MAX_EDGES = 8192;
export const ROOT_ID = 0;

export const KIND_DEFS = [
  { id: 0, name: 'GC Root',   hex: '#ffd447', rgb: [1.00, 0.83, 0.28] },
  { id: 1, name: 'CallFrame', hex: '#34d4ff', rgb: [0.20, 0.83, 1.00] },
  { id: 2, name: 'Closure',   hex: '#ff4fd8', rgb: [1.00, 0.31, 0.85] },
  { id: 3, name: 'Object',    hex: '#39e58c', rgb: [0.22, 0.90, 0.55] },
  { id: 4, name: 'Buffer',    hex: '#ff9243', rgb: [1.00, 0.57, 0.26] },
  { id: 5, name: 'String',    hex: '#8b9eff', rgb: [0.55, 0.62, 1.00] },
];

export const PRESET_META = {
  closure_leak: {
    label: 'CLOSURE LEAK',
    desc: 'Event listeners capture growing Buffer closures off a persistent dispatcher, steadily inflating retained bytes.',
  },
  cyclic_cache: {
    label: 'CYCLIC CACHE',
    desc: 'Strong mutual object rings (A -> B -> C -> A) trap stale buffers inside Tarjan SCC cycles.',
  },
  gc_thrash: {
    label: 'GC THRASH',
    desc: 'Rapid nursery churn allocates short-lived trees, promotes survivors (gen++), and frees dead frames via removeRow.',
  },
  tree_churn: {
    label: 'TREE CHURN',
    desc: 'Balanced AST & CallFrame fan-out with deep dominator subtrees and occasional leaf compaction.',
  },
};

const NODE_SCHEMA = {
  id: 'i32',
  addr: 'u64',
  kind: 'i32',
  gen: 'i32',
  alloc_tick: 'i32',
  self_bytes: 'f32',
  retained_bytes: 'f32',
  dom_depth: 'i32',
  scc_size: 'i32',
  x: 'f32',
  y: 'f32',
  z: 'f32',
  scale: 'f32',
  r: 'f32',
  g: 'f32',
  b: 'f32',
  glow: 'f32',
};

const EDGE_SCHEMA = {
  src: 'i32',
  dst: 'i32',
  kind: 'i32',
  weight: 'f32',
};

const TELEMETRY_SCHEMA = {
  tick: 'i32',
  live_nodes: 'i32',
  live_bytes: 'f32',
  cycle_nodes: 'i32',
  scc_count: 'i32',
  dom_ms: 'f32',
};

export function formatHexAddr(val) {
  if (typeof val === 'bigint') return '0x' + val.toString(16).padStart(12, '0');
  const n = Math.max(0, Math.floor(Number(val) || 0));
  return '0x' + n.toString(16).padStart(12, '0');
}

export function createVmHeapSession(preset = 'closure_leak') {
  const nodesTable = q.create(NODE_SCHEMA);
  const edgesTable = q.create(EDGE_SCHEMA);
  const telemetryTable = q.create(TELEMETRY_SCHEMA);

  const nodeTimeline = q.createTimeline(nodesTable, { keyframeInterval: 6, maxTicks: 128 });
  const edgeTimeline = q.createTimeline(edgesTable, { keyframeInterval: 6, maxTicks: 128 });
  const nodeStream = q.createStream(NODE_SCHEMA, { maxChunks: 0, maxPendingChunks: 32, dropOnOverflow: false });

  let seed = 0x7a2f9b11;
  const rnd = () => {
    seed = (seed ^ (seed << 13)) >>> 0;
    seed = (seed ^ (seed >>> 17)) >>> 0;
    seed = (seed ^ (seed << 5)) >>> 0;
    return seed / 4294967296.0;
  };

  let currentPreset = preset;
  let nextId = 0;
  let nextAddr = 0x00007f4000100000n;
  let currentTick = 0;

  // Live mirrors for fast simulation bookkeeping & timeline RowLoc edits/removals
  const nodeMeta = []; // { id, loc, kind, gen, selfBytes, ephemeral }
  const anchorIds = []; // long-lived hubs / dispatchers / frames
  const ephemeralQueue = []; // { id, loc, edgeLocs: [] }
  const cycleRings = []; // recent cycle clusters

  function allocAddr(bytes) {
    const a = nextAddr;
    const aligned = BigInt(Math.max(64, (Math.ceil(bytes / 64) * 64)));
    nextAddr += aligned;
    return a;
  }

  function addNode(kind, selfBytes, tick, ephemeral = false) {
    if (nextId >= MAX_NODES - 1) return null;
    const id = nextId++;
    const def = KIND_DEFS[kind] || KIND_DEFS[3];
    const addr = allocAddr(selfBytes);
    const row = {
      id,
      addr,
      kind,
      gen: kind === 0 ? 3 : 0,
      alloc_tick: tick,
      self_bytes: selfBytes,
      retained_bytes: selfBytes,
      dom_depth: kind === 0 ? 0 : 1,
      scc_size: 1,
      x: (rnd() - 0.5) * 6,
      y: (rnd() - 0.5) * 2,
      z: (rnd() - 0.5) * 6,
      scale: 0.45,
      r: def.rgb[0],
      g: def.rgb[1],
      b: def.rgb[2],
      glow: 0.35,
    };
    const loc = nodeTimeline.appendRow(row);
    const meta = { id, loc, kind, gen: row.gen, selfBytes, ephemeral };
    nodeMeta.push(meta);
    return meta;
  }

  function addEdge(src, dst, kind = 0, weight = 1.0) {
    if (edgesTable.rowCount >= MAX_EDGES - 1) return null;
    return edgeTimeline.appendRow({ src, dst, kind, weight });
  }

  // Bootstrap Tick 0: GC Root + primary VM execution spine (CallFrames & Registries)
  function seedInitialHeap() {
    const root = addNode(0, 512, 0, false);
    anchorIds.push(root.id);

    const frameCount = 5;
    for (let f = 0; f < frameCount; f++) {
      const frame = addNode(1, 2048 + rnd() * 2048, 0, false);
      addEdge(root.id, frame.id, 1, 1.0);
      anchorIds.push(frame.id);

      const children = 3;
      for (let c = 0; c < children; c++) {
        const kid = addNode(3, 1024 + rnd() * 3072, 0, false);
        addEdge(frame.id, kid.id, 0, 1.0);
        if (rnd() < 0.65) {
          const buf = addNode(4, 4096 + rnd() * 12288, 0, false);
          addEdge(kid.id, buf.id, 0, 1.0);
        } else {
          const str = addNode(5, 512 + rnd() * 2048, 0, false);
          addEdge(kid.id, str.id, 0, 1.0);
        }
      }
    }

    // Exercise StreamIngestor path cleanly during startup telemetry validation
    nodeStream.pushRow({
      id: nextId++,
      addr: allocAddr(2048),
      kind: 5,
      gen: 1,
      alloc_tick: 0,
      self_bytes: 2048,
      retained_bytes: 2048,
      dom_depth: 1,
      scc_size: 1,
      x: 0, y: 1.5, z: 0, scale: 0.4,
      r: KIND_DEFS[5].rgb[0], g: KIND_DEFS[5].rgb[1], b: KIND_DEFS[5].rgb[2], glow: 0.4,
    });
    nodeStream.flush();
    // Drain straight into nodesTable & wire an edge so streamed strings belong to VM Root
    const beforeRows = nodesTable.rowCount;
    const drained = nodeStream.drain(nodesTable);
    if (drained > 0) {
      const streamedId = nodesTable.get(beforeRows, 'id') | 0;
      addEdge(ROOT_ID, streamedId, 0, 1.0);
      nodeMeta.push({ id: streamedId, loc: null, kind: 5, gen: 1, selfBytes: 2048, ephemeral: false });
    }

    nodeTimeline.commit(0, 'boot');
    edgeTimeline.commit(0, 'boot');
  }

  function stepPreset(tick) {
    if (currentPreset === 'closure_leak') {
      // One hub accumulates chained Closure -> Buffer retainers every tick
      const hubId = anchorIds[1] ?? ROOT_ID;
      let parentId = hubId;
      for (let i = 0; i < 3; i++) {
        const cls = addNode(2, 2048 + rnd() * 2048, tick, false);
        if (!cls) break;
        addEdge(parentId, cls.id, 2, 1.5);
        // Retained big backing Buffer owned exclusively by closure
        const buf = addNode(4, 16384 + tick * 1536 + rnd() * 8192, tick, false);
        if (buf) addEdge(cls.id, buf.id, 2, 2.0);
        const capStr = addNode(5, 1024 + rnd() * 1024, tick, false);
        if (capStr) addEdge(cls.id, capStr.id, 0, 1.0);
        if (i === 0) parentId = cls.id;
      }
      // Update hub self_bytes slightly so timeline diff tracks modified cells too
      const hubMeta = nodeMeta[hubId];
      if (hubMeta && hubMeta.loc) {
        hubMeta.selfBytes += 512;
        nodeTimeline.updateCell(hubMeta.loc, 'self_bytes', hubMeta.selfBytes);
      }
    } else if (currentPreset === 'cyclic_cache') {
      const hubId = anchorIds[1 + (tick % Math.max(1, anchorIds.length - 1))] ?? ROOT_ID;
      // Allocate 3-node or 4-node strong cycle attached under hub
      const ringLen = 3 + (tick % 2);
      const ring = [];
      for (let i = 0; i < ringLen; i++) {
        const kind = i === 0 ? 3 : (i === 1 ? 2 : 4);
        const sz = kind === 4 ? (12288 + rnd() * 16384) : (2048 + rnd() * 4096);
        const n = addNode(kind, sz, tick, false);
        if (n) ring.push(n);
      }
      if (ring.length >= 2) {
        addEdge(hubId, ring[0].id, 1, 1.0);
        for (let i = 0; i < ring.length; i++) {
          const next = ring[(i + 1) % ring.length];
          addEdge(ring[i].id, next.id, 3, 2.0);
        }
        // Attach a trailing leaf buffer dominated by the cycle
        const leaf = addNode(4, 8192 + rnd() * 12288, tick, false);
        if (leaf) addEdge(ring[ring.length - 1].id, leaf.id, 0, 1.0);
        cycleRings.push(ring.map((n) => n.id));
      }
    } else if (currentPreset === 'gc_thrash') {
      // Evict older nursery objects every 2 ticks via removeRow
      if (tick >= 2 && ephemeralQueue.length > 0) {
        const batch = ephemeralQueue.shift();
        for (const el of batch.edges) edgeTimeline.removeRow(el);
        for (const nl of batch.nodes) nodeTimeline.removeRow(nl);
      }
      // Promote surviving anchor generations
      for (let i = 1; i < Math.min(4, anchorIds.length); i++) {
        const m = nodeMeta[anchorIds[i]];
        if (m && m.loc && m.gen < 3) {
          m.gen += 1;
          nodeTimeline.updateCell(m.loc, 'gen', m.gen);
        }
      }
      // Allocate a fresh ephemeral nursery group
      const hubId = anchorIds[1 + (tick % Math.max(1, anchorIds.length - 1))] ?? ROOT_ID;
      const ephNodes = [];
      const ephEdges = [];
      const tmpFrame = addNode(1, 1536, tick, true);
      if (tmpFrame) {
        ephNodes.push(tmpFrame.loc);
        const e0 = addEdge(hubId, tmpFrame.id, 1, 1.0);
        if (e0) ephEdges.push(e0);
        for (let k = 0; k < 4; k++) {
          const obj = addNode(k === 0 ? 4 : 3, k === 0 ? 10240 : 2048, tick, true);
          if (obj) {
            ephNodes.push(obj.loc);
            const ek = addEdge(tmpFrame.id, obj.id, 0, 1.0);
            if (ek) ephEdges.push(ek);
          }
        }
      }
      if (ephNodes.length > 0) ephemeralQueue.push({ nodes: ephNodes, edges: ephEdges });
    } else {
      // tree_churn: balanced fan-out subtrees under multiple frames
      const parentAnchor = anchorIds[Math.floor(rnd() * anchorIds.length)] ?? ROOT_ID;
      const subRoot = addNode(1, 2048 + rnd() * 2048, tick, false);
      if (subRoot) {
        addEdge(parentAnchor, subRoot.id, 1, 1.0);
        if (anchorIds.length < 36) anchorIds.push(subRoot.id);
        for (let b = 0; b < 3; b++) {
          const mid = addNode(b === 0 ? 2 : 3, 2048 + rnd() * 4096, tick, false);
          if (mid) {
            addEdge(subRoot.id, mid.id, 0, 1.0);
            const leaf = addNode(b === 1 ? 4 : 5, b === 1 ? 8192 + rnd() * 8192 : 1024 + rnd() * 2048, tick, false);
            if (leaf) addEdge(mid.id, leaf.id, 0, 1.0);
          }
        }
      }
    }
  }

  seedInitialHeap();

  function advanceTick() {
    currentTick += 1;
    stepPreset(currentTick);
    nodeTimeline.commit(currentTick, `${currentPreset}:t${currentTick}`);
    edgeTimeline.commit(currentTick, `${currentPreset}:t${currentTick}`);
    return currentTick;
  }

  function recordTelemetry(stats) {
    telemetryTable.insert({
      tick: stats.tick | 0,
      live_nodes: stats.liveNodes | 0,
      live_bytes: Number(stats.liveBytes || 0),
      cycle_nodes: stats.cycleNodes | 0,
      scc_count: stats.sccCount | 0,
      dom_ms: Number(stats.domMs || 0),
    });
  }

  function snapshotPair(tick) {
    const t = Math.max(nodeTimeline.minTick, Math.min(nodeTimeline.maxTick, tick | 0));
    const nodesSnap = nodeTimeline.snapshotAt(t);
    const edgesSnap = edgeTimeline.snapshotAt(t);
    return { tick: t, nodesSnap, edgesSnap };
  }

  return {
    get preset() { return currentPreset; },
    get currentTick() { return currentTick; },
    get minTick() { return nodeTimeline.minTick; },
    get maxTick() { return nodeTimeline.maxTick; },
    get tickCount() { return nodeTimeline.tickCount; },
    nodesTable,
    edgesTable,
    telemetryTable,
    nodeTimeline,
    edgeTimeline,
    nodeStream,
    advanceTick,
    recordTelemetry,
    snapshotPair,
  };
}
