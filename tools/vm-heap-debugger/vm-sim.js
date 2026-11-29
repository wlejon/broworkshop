// Chronos Memory Profiler — Realistic VM Heap Scenarios with Named Subsystems,
// U64 pointer allocation, StreamIngestor batching, and dual TableTimelines.

const q = bro.table;

export const MAX_NODES = 4096;
export const MAX_EDGES = 8192;
export const ROOT_ID = 0;

export const KIND_DEFS = [
  { id: 0, name: 'GC Root',   hex: '#ffd447', rgb: [1.00, 0.83, 0.28] },
  { id: 1, name: 'Subsystem', hex: '#34d4ff', rgb: [0.20, 0.83, 1.00] },
  { id: 2, name: 'Closure',   hex: '#ff4fd8', rgb: [1.00, 0.31, 0.85] },
  { id: 3, name: 'Object',    hex: '#39e58c', rgb: [0.22, 0.90, 0.55] },
  { id: 4, name: 'Buffer',    hex: '#ff9243', rgb: [1.00, 0.57, 0.26] },
  { id: 5, name: 'String',    hex: '#8b9eff', rgb: [0.55, 0.62, 1.00] },
];

export const SUBSYSTEM_NAMES = [
  'EventBus',
  'CacheMap',
  'WorkerPool',
  'ASTCompiler',
  'AssetStore',
];

export const PRESET_META = {
  closure_leak: {
    label: 'CLOSURE LEAK',
    badgeClass: 'warn',
    desc: 'Unremoved listeners on EventBus capture growing PCMBuffer closures every tick.',
  },
  cyclic_cache: {
    label: 'CYCLIC CACHE',
    badgeClass: 'warn',
    desc: 'CacheMap entries form strong reference cycles (EntryA -> Closure -> Buffer -> EntryA).',
  },
  gc_thrash: {
    label: 'GC THRASH',
    badgeClass: 'ok',
    desc: 'Short-lived WorkerPool frames churn rapidly while GC sweeps dead nursery batches.',
  },
  tree_churn: {
    label: 'BALANCED AST',
    badgeClass: 'ok',
    desc: 'ASTCompiler & AssetStore grow balanced subtrees without a single runaway retainer.',
  },
};

const NODE_SCHEMA = {
  id: 'i32',
  addr: 'u64',
  kind: 'i32',
  label: 'string',
  gen: 'i32',
  alloc_tick: 'i32',
  self_bytes: 'f32',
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

  const nodeMeta = [];
  const subsystemIds = []; // 5 named subsystems under GC Root
  const treeAnchors = [];
  const ephemeralQueue = [];

  function allocAddr(bytes) {
    const a = nextAddr;
    const aligned = BigInt(Math.max(64, Math.ceil(bytes / 64) * 64));
    nextAddr += aligned;
    return a;
  }

  function addNode(kind, label, selfBytes, tick, ephemeral = false) {
    if (nextId >= MAX_NODES - 1) return null;
    const id = nextId++;
    const addr = allocAddr(selfBytes);
    const row = {
      id,
      addr,
      kind,
      label,
      gen: kind === 0 ? 3 : (kind === 1 ? 2 : 0),
      alloc_tick: tick,
      self_bytes: selfBytes,
    };
    const loc = nodeTimeline.appendRow(row);
    const meta = { id, loc, kind, label, gen: row.gen, selfBytes, ephemeral };
    nodeMeta.push(meta);
    return meta;
  }

  function addEdge(src, dst, kind = 0, weight = 1.0) {
    if (edgesTable.rowCount >= MAX_EDGES - 1) return null;
    return edgeTimeline.appendRow({ src, dst, kind, weight });
  }

  function seedInitialHeap() {
    const root = addNode(0, 'GC Root', 1024, 0, false);
    treeAnchors.push(root.id);

    const subChildren = [
      ['ListenerTable', 'PacketQueue', 'MetricsMap'],
      ['LRUBucket[0]', 'LRUBucket[1]', 'EvictQueue'],
      ['JobRing', 'WorkerCtx[0]', 'WorkerCtx[1]'],
      ['SymbolTable', 'IRBlockPool', 'TypeCache'],
      ['TextureAtlas', 'ShaderCache', 'FontGlyphs'],
    ];

    for (let s = 0; s < SUBSYSTEM_NAMES.length; s++) {
      const sub = addNode(1, SUBSYSTEM_NAMES[s], 4096 + s * 512, 0, false);
      addEdge(root.id, sub.id, 1, 1.0);
      subsystemIds.push(sub.id);
      treeAnchors.push(sub.id);

      for (let c = 0; c < subChildren[s].length; c++) {
        const kid = addNode(3, subChildren[s][c], 2048 + rnd() * 2048, 0, false);
        addEdge(sub.id, kid.id, 0, 1.0);
        if (c === 0) {
          const buf = addNode(4, `${SUBSYSTEM_NAMES[s]}Buf`, 6144 + rnd() * 6144, 0, false);
          addEdge(kid.id, buf.id, 0, 1.0);
        } else {
          const str = addNode(5, `${subChildren[s][c]}Key`, 512 + rnd() * 1024, 0, false);
          addEdge(kid.id, str.id, 0, 1.0);
        }
      }
    }

    // Stream an initial interned symbol via StreamIngestor path
    nodeStream.pushRow({
      id: nextId++,
      addr: allocAddr(2048),
      kind: 5,
      label: 'RuntimeManifest',
      gen: 2,
      alloc_tick: 0,
      self_bytes: 2048,
    });
    nodeStream.flush();
    const beforeRows = nodesTable.rowCount;
    const drained = nodeStream.drain(nodesTable);
    if (drained > 0) {
      const sid = nodesTable.get(beforeRows, 'id') | 0;
      addEdge(ROOT_ID, sid, 0, 1.0);
      nodeMeta.push({ id: sid, loc: null, kind: 5, label: 'RuntimeManifest', gen: 2, selfBytes: 2048, ephemeral: false });
    }

    nodeTimeline.commit(0, 'boot');
    edgeTimeline.commit(0, 'boot');
  }

  function stepPreset(tick) {
    if (currentPreset === 'closure_leak') {
      // EventBus (subsystemIds[0]) retains unbounded onPacket() closures + 16-32KB buffers
      const busId = subsystemIds[0] ?? ROOT_ID;
      for (let i = 0; i < 2; i++) {
        const cls = addNode(2, `onPacket()#${tick}_${i}`, 2048 + rnd() * 1536, tick, false);
        if (!cls) break;
        addEdge(busId, cls.id, 2, 1.5);
        const buf = addNode(4, `PCMBuffer[${16 + (tick % 16)}KB]`, 16384 + (tick % 16) * 1024, tick, false);
        if (buf) addEdge(cls.id, buf.id, 2, 2.0);
        const tag = addNode(5, `topic:/pkt/${tick}`, 512 + rnd() * 512, tick, false);
        if (tag) addEdge(cls.id, tag.id, 0, 1.0);
      }
      const busMeta = nodeMeta[busId];
      if (busMeta && busMeta.loc) {
        busMeta.selfBytes += 512;
        nodeTimeline.updateCell(busMeta.loc, 'self_bytes', busMeta.selfBytes);
      }
    } else if (currentPreset === 'cyclic_cache') {
      // CacheMap (subsystemIds[1]) traps strong 3-object reference rings (Tarjan SCC > 1)
      const cacheId = subsystemIds[1] ?? ROOT_ID;
      const entry = addNode(3, `CacheEntry#${tick}`, 3072, tick, false);
      const cb = addNode(2, `evictCb#${tick}()`, 2048, tick, false);
      const payload = addNode(4, `Blob[${24 + (tick % 8) * 4}KB]`, 24576 + (tick % 8) * 4096, tick, false);
      if (entry && cb && payload) {
        addEdge(cacheId, entry.id, 1, 1.0);
        addEdge(entry.id, cb.id, 3, 2.0);
        addEdge(cb.id, payload.id, 3, 2.0);
        addEdge(payload.id, entry.id, 3, 2.0); // back-edge closes strong cycle!
      }
    } else if (currentPreset === 'gc_thrash') {
      // WorkerPool (subsystemIds[2]) allocates ephemeral jobs and GC sweeps older batches
      if (tick >= 2 && ephemeralQueue.length > 0) {
        const batch = ephemeralQueue.shift();
        for (const el of batch.edges) edgeTimeline.removeRow(el);
        for (const nl of batch.nodes) nodeTimeline.removeRow(nl);
      }
      for (let i = 0; i < Math.min(3, subsystemIds.length); i++) {
        const m = nodeMeta[subsystemIds[i]];
        if (m && m.loc && m.gen < 3) {
          m.gen += 1;
          nodeTimeline.updateCell(m.loc, 'gen', m.gen);
        }
      }
      const poolId = subsystemIds[2] ?? ROOT_ID;
      const ephNodes = [];
      const ephEdges = [];
      const job = addNode(3, `TempJob#${tick}`, 2048, tick, true);
      if (job) {
        ephNodes.push(job.loc);
        const e0 = addEdge(poolId, job.id, 1, 1.0);
        if (e0) ephEdges.push(e0);
        for (let k = 0; k < 3; k++) {
          const leaf = addNode(k === 0 ? 4 : 5, k === 0 ? `ScratchBuf#${tick}` : `LogLine#${tick}_${k}`, k === 0 ? 12288 : 1024, tick, true);
          if (leaf) {
            ephNodes.push(leaf.loc);
            const ek = addEdge(job.id, leaf.id, 0, 1.0);
            if (ek) ephEdges.push(ek);
          }
        }
      }
      if (ephNodes.length > 0) ephemeralQueue.push({ nodes: ephNodes, edges: ephEdges });
    } else {
      // tree_churn: balanced fan-out across ASTCompiler & AssetStore
      const subId = subsystemIds[(tick + 3) % subsystemIds.length] ?? ROOT_ID;
      const branch = addNode(3, `ASTBlock#${tick}`, 3072, tick, false);
      if (branch) {
        addEdge(subId, branch.id, 1, 1.0);
        for (let b = 0; b < 2; b++) {
          const leaf = addNode(b === 0 ? 4 : 5, b === 0 ? `Bytecode[${4 + b * 4}KB]` : `Ident#${tick}_${b}`, b === 0 ? 6144 : 1536, tick, false);
          if (leaf) addEdge(branch.id, leaf.id, 0, 1.0);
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
    subsystemIds,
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
