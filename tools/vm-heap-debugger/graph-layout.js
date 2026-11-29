// 3D Dominator Tree & Reference Graph Layout + CSR Graph Analysis:
//   GraphIndex::dominators(ROOT_ID) -> immed dom, depth, retained_bytes
//   GraphIndex::connectedComponents({ weaklyConnected: false }) -> Tarjan SCC cycles
//   GraphIndex::shortestPath(ROOT_ID, selectedId) -> shortest retainer path
// Packs node poses & tints via bro.table.packDirtyToKernelBuffer / packToKernelBuffer.

import { KIND_DEFS, ROOT_ID, MAX_NODES, MAX_EDGES, formatHexAddr } from "./vm-sim.js";

const POSE_PACK = { layout: 'aos', fields: ['x', 'y', 'z', 'scale'] };
const TINT_PACK = { layout: 'aos', fields: ['r', 'g', 'b', 'glow'] };

export function createGraphLayoutEngine() {
  // Fixed-capacity GPU KernelBuffers updated across dirty chunks using packDirtyToKernelBuffer,
  // paired with a persistent renderTbl so ReactiveQuery.refreshFromSnapshot tracks real dirtyVersions.
  const poseKb = bro.kernel.createBuffer(MAX_NODES * 16);
  const tintKb = bro.kernel.createBuffer(MAX_NODES * 16);
  const renderTbl = bro.table.create({
    id: 'i32', kind: 'i32',
    x: 'f32', y: 'f32', z: 'f32', scale: 'f32',
    r: 'f32', g: 'f32', b: 'f32', glow: 'f32',
    retained_bytes: 'f32', self_bytes: 'f32', dom_depth: 'i32', scc_size: 'i32',
  });
  let spatialReady = false;
  let lastState = null;

  function build3dState(tick, nodesSnap, edgesSnap, selectedId = ROOT_ID, highlightCycles = true) {
    const t0 = performance.now();

    const graph = bro.table.createGraph(edgesSnap, {
      srcCol: 'src',
      dstCol: 'dst',
      weightCol: 'weight',
      directed: true,
      buildReverse: true,
    });

    const domTbl = graph.dominators(ROOT_ID, {
      nodeTable: nodesSnap,
      nodeIdCol: 'id',
      selfWeightCol: 'self_bytes',
    });

    const sccTbl = graph.connectedComponents({ weaklyConnected: false });
    const domMs = performance.now() - t0;

    // Map nodeId -> original row fields from frozen nodesSnap
    const nRows = nodesSnap.rowCount;
    const byId = new Map();
    for (let i = 0; i < nRows; i++) {
      const id = nodesSnap.get(i, 'id') | 0;
      byId.set(id, {
        id,
        addr: nodesSnap.get(i, 'addr'),
        kind: nodesSnap.get(i, 'kind') | 0,
        gen: nodesSnap.get(i, 'gen') | 0,
        allocTick: nodesSnap.get(i, 'alloc_tick') | 0,
        selfBytes: Number(nodesSnap.get(i, 'self_bytes') || 0),
      });
    }

    // Map Tarjan SCC id -> member count, and nodeId -> sccSize
    const sccCounts = new Map();
    const nodeToScc = new Map();
    for (let i = 0; i < sccTbl.rowCount; i++) {
      const nid = sccTbl.get(i, 'node_id') | 0;
      const cid = sccTbl.get(i, 'component_id') | 0;
      nodeToScc.set(nid, cid);
      sccCounts.set(cid, (sccCounts.get(cid) || 0) + 1);
    }
    let multiSccGroups = 0;
    for (const cnt of sccCounts.values()) {
      if (cnt > 1) multiSccGroups++;
    }

    // Parse dominators table: cols { node_id, idom, dom_depth, dominated_count, retained_weight }
    const domInfo = new Map();
    const childrenMap = new Map();
    let totalRetained = 0;
    let maxRetainedNonRoot = 1;
    for (let i = 0; i < domTbl.rowCount; i++) {
      const nid = domTbl.get(i, 'node_id') | 0;
      const idom = domTbl.get(i, 'idom') | 0;
      const depth = domTbl.get(i, 'dom_depth') | 0;
      const domCnt = domTbl.get(i, 'dominated_count') | 0;
      const retained = Number(domTbl.get(i, 'retained_weight') || 0);
      if (nid === ROOT_ID) totalRetained = retained;
      else if (retained > maxRetainedNonRoot) maxRetainedNonRoot = retained;
      domInfo.set(nid, { nid, idom, depth, domCnt, retained });
      if (nid !== ROOT_ID && idom >= 0) {
        if (!childrenMap.has(idom)) childrenMap.set(idom, []);
        childrenMap.get(idom).push(nid);
      }
    }

    // Deterministic angular tree layout grouped by immediate-dominator hierarchy
    const posMap = new Map();
    const placeSubtree = (nid, depth, a0, a1, radiusStep) => {
      const midAngle = (a0 + a1) * 0.5;
      const r = depth === 0 ? 0.0 : (3.4 + (depth - 1) * radiusStep);
      const y = depth === 0 ? 4.2 : (3.5 - depth * 2.15 + Math.sin(midAngle * 3.0) * 0.45);
      posMap.set(nid, [Math.cos(midAngle) * r, y, Math.sin(midAngle) * r]);

      const kids = childrenMap.get(nid) || [];
      if (kids.length === 0) return;
      kids.sort((a, b) => ((domInfo.get(b)?.retained || 0) - (domInfo.get(a)?.retained || 0)));
      const totalW = kids.reduce((acc, k) => acc + Math.max(1, Math.log2(1 + (domInfo.get(k)?.retained || 100))), 0);
      let cursor = a0;
      for (const k of kids) {
        const w = Math.max(1, Math.log2(1 + (domInfo.get(k)?.retained || 100)));
        const span = ((a1 - a0) * w) / totalW;
        placeSubtree(k, depth + 1, cursor, cursor + span, 3.6);
        cursor += span;
      }
    };
    placeSubtree(ROOT_ID, 0, 0, Math.PI * 2.0, 3.8);

    // Unreachable / orphan nodes (if any after GC thrash removeRow) rest on an outer ring
    let orphanIdx = 0;
    for (const [nid] of byId) {
      if (!posMap.has(nid)) {
        const ang = orphanIdx * 0.72;
        posMap.set(nid, [Math.cos(ang) * 20.0, -5.0, Math.sin(ang) * 20.0]);
        orphanIdx++;
      }
    }

    // Shortest retainer path from GC Root to selected node
    const selMeta = byId.has(selectedId) ? selectedId : ROOT_ID;
    const pathRes = selMeta === ROOT_ID
      ? { found: true, nodes: [ROOT_ID], edgeLocs: [], totalWeight: 0 }
      : graph.shortestPath(ROOT_ID, selMeta, { weighted: false });
    const pathEdgeSet = new Set();
    const pathNodeSet = new Set(pathRes.nodes || []);
    for (let i = 0; i + 1 < (pathRes.nodes || []).length; i++) {
      pathEdgeSet.add(`${pathRes.nodes[i]}->${pathRes.nodes[i + 1]}`);
    }

    // Sync active nodes into persistent renderTbl so dirtyVersion advances monotonically across ticks/scrubs
    const activeIds = Array.from(byId.keys()).sort((a, b) => a - b);
    const activeCount = Math.min(MAX_NODES, activeIds.length);
    const idArr = new Int32Array(activeCount);
    const kindArr = new Int32Array(activeCount);
    const xArr = new Float32Array(activeCount);
    const yArr = new Float32Array(activeCount);
    const zArr = new Float32Array(activeCount);
    const sArr = new Float32Array(activeCount);
    const rArr = new Float32Array(activeCount);
    const gArr = new Float32Array(activeCount);
    const bArr = new Float32Array(activeCount);
    const wArr = new Float32Array(activeCount);
    const retArr = new Float32Array(activeCount);
    const selfArr = new Float32Array(activeCount);
    const depthArr = new Int32Array(activeCount);
    const sccArr = new Int32Array(activeCount);

    let cycleNodeCount = 0;
    let totalSelfBytes = 0;
    const topDominators = [];

    for (let i = 0; i < activeCount; i++) {
      const nid = activeIds[i];
      const meta = byId.get(nid);
      const di = domInfo.get(nid) || { idom: -1, depth: 0, domCnt: 0, retained: meta.selfBytes };
      const sccSz = sccCounts.get(nodeToScc.get(nid)) || 1;
      const inCycle = sccSz > 1;
      if (inCycle) cycleNodeCount++;
      totalSelfBytes += meta.selfBytes;

      const [px, py, pz] = posMap.get(nid) || [0, 0, 0];
      const def = KIND_DEFS[meta.kind] || KIND_DEFS[3];
      const retRatio = nid === ROOT_ID ? 1.0 : Math.min(1.0, di.retained / maxRetainedNonRoot);
      const sc = nid === ROOT_ID
        ? 0.92
        : (0.24 + Math.min(0.68, Math.log10(1 + di.retained / 1024) * 0.25));

      let cr = def.rgb[0], cg = def.rgb[1], cb = def.rgb[2], glow = 0.28 + retRatio * 0.45;
      if (nid === selMeta && selMeta !== ROOT_ID) {
        cr = 0.95; cg = 0.98; cb = 1.00; glow = 1.35;
      } else if (highlightCycles && inCycle) {
        cr = 1.00; cg = 0.22; cb = 0.78; glow = 0.95;
      } else if (nid !== ROOT_ID && retRatio > 0.65) {
        cr = 1.00; cg = 0.28; cb = 0.22; glow = 0.85;
      } else if (pathNodeSet.has(nid) && nid !== ROOT_ID) {
        glow = 0.72;
      }

      idArr[i] = nid;
      kindArr[i] = meta.kind;
      xArr[i] = px; yArr[i] = py; zArr[i] = pz; sArr[i] = sc;
      rArr[i] = cr; gArr[i] = cg; bArr[i] = cb; wArr[i] = glow;
      retArr[i] = di.retained;
      selfArr[i] = meta.selfBytes;
      depthArr[i] = di.depth;
      sccArr[i] = sccSz;

      if (nid !== ROOT_ID) {
        topDominators.push({
          id: nid,
          addrHex: formatHexAddr(meta.addr),
          kindName: def.name,
          retained: di.retained,
          domCnt: di.domCnt,
          sccSz,
        });
      }
    }

    const prevCount = renderTbl.rowCount;
    const shared = Math.min(prevCount, activeCount);
    for (let i = 0; i < shared; i++) {
      renderTbl.updateRow(i, {
        id: idArr[i], kind: kindArr[i],
        x: xArr[i], y: yArr[i], z: zArr[i], scale: sArr[i],
        r: rArr[i], g: gArr[i], b: bArr[i], glow: wArr[i],
        retained_bytes: retArr[i], self_bytes: selfArr[i], dom_depth: depthArr[i], scc_size: sccArr[i],
      });
    }
    for (let i = prevCount - 1; i >= activeCount; i--) {
      renderTbl.removeRow(i);
    }
    if (prevCount > activeCount) {
      renderTbl.compact();
    }
    if (activeCount > shared) {
      renderTbl.insertMany({
        id: idArr.subarray(shared), kind: kindArr.subarray(shared),
        x: xArr.subarray(shared), y: yArr.subarray(shared), z: zArr.subarray(shared), scale: sArr.subarray(shared),
        r: rArr.subarray(shared), g: gArr.subarray(shared), b: bArr.subarray(shared), glow: wArr.subarray(shared),
        retained_bytes: retArr.subarray(shared), self_bytes: selfArr.subarray(shared),
        dom_depth: depthArr.subarray(shared), scc_size: sccArr.subarray(shared),
      });
    }
    if (!spatialReady) {
      renderTbl.createSpatialIndex('pos3d', ['x', 'y', 'z'], 2.5);
      spatialReady = true;
    }

    // Pack dirty chunks directly into persistent GPU KernelBuffers!
    const posePackRes = renderTbl.packDirtyToKernelBuffer(0, POSE_PACK, poseKb);
    renderTbl.packDirtyToKernelBuffer(0, TINT_PACK, tintKb);

    // Build oriented edge instances Float32Array (max MAX_EDGES)
    const eCount = Math.min(MAX_EDGES, edgesSnap.rowCount);
    const edgeData = new Float32Array(eCount * 16);
    let activeEdges = 0;
    for (let i = 0; i < eCount; i++) {
      const sId = edgesSnap.get(i, 'src') | 0;
      const dId = edgesSnap.get(i, 'dst') | 0;
      const p0 = posMap.get(sId);
      const p1 = posMap.get(dId);
      if (!p0 || !p1) continue;

      const dx = p1[0] - p0[0];
      const dy = p1[1] - p0[1];
      const dz = p1[2] - p0[2];
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (len < 1e-4) continue;

      const ux = dx / len, uy = dy / len, uz = dz / len;
      // Right vector = normalize(cross(ref, up)) where cylinder local Y aligns with (ux, uy, uz)
      const rx0 = Math.abs(uy) > 0.9 ? 0.0 : 0.0;
      const ry0 = Math.abs(uy) > 0.9 ? 0.0 : 1.0;
      const rz0 = Math.abs(uy) > 0.9 ? 1.0 : 0.0;
      let sx = ry0 * uz - rz0 * uy;
      let sy = rz0 * ux - rx0 * uz;
      let sz = rx0 * uy - ry0 * ux;
      const slen = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1.0;
      sx /= slen; sy /= slen; sz /= slen;
      const fx = uy * sz - uz * sy;
      const fy = uz * sx - ux * sz;
      const fz = ux * sy - uy * sx;

      const onPath = pathEdgeSet.has(`${sId}->${dId}`);
      const dScc = sccCounts.get(nodeToScc.get(dId)) || 1;
      const sScc = sccCounts.get(nodeToScc.get(sId)) || 1;
      const isCycleEdge = (dScc > 1 && sScc > 1 && nodeToScc.get(sId) === nodeToScc.get(dId));
      const isDomEdge = (domInfo.get(dId)?.idom === sId);

      const rad = onPath ? 1.45 : (isCycleEdge ? 1.15 : (isDomEdge ? 0.78 : 0.48));
      const mx = (p0[0] + p1[0]) * 0.5;
      const my = (p0[1] + p1[1]) * 0.5;
      const mz = (p0[2] + p1[2]) * 0.5;

      const o = activeEdges * 16;
      edgeData[o + 0] = sx * rad; edgeData[o + 1] = ux * len; edgeData[o + 2] = fx * rad;  edgeData[o + 3] = mx;
      edgeData[o + 4] = sy * rad; edgeData[o + 5] = uy * len; edgeData[o + 6] = fy * rad;  edgeData[o + 7] = my;
      edgeData[o + 8] = sz * rad; edgeData[o + 9] = uz * len; edgeData[o + 10] = fz * rad; edgeData[o + 11] = mz;

      if (onPath) {
        edgeData[o + 12] = 0.35; edgeData[o + 13] = 0.96; edgeData[o + 14] = 1.00; edgeData[o + 15] = 1.0;
      } else if (isCycleEdge) {
        edgeData[o + 12] = 1.00; edgeData[o + 13] = 0.25; edgeData[o + 14] = 0.80; edgeData[o + 15] = 1.0;
      } else if (isDomEdge) {
        edgeData[o + 12] = 0.96; edgeData[o + 13] = 0.74; edgeData[o + 14] = 0.28; edgeData[o + 15] = 0.9;
      } else {
        edgeData[o + 12] = 0.30; edgeData[o + 13] = 0.46; edgeData[o + 14] = 0.68; edgeData[o + 15] = 0.55;
      }
      activeEdges++;
    }

    topDominators.sort((a, b) => b.retained - a.retained);

    lastState = {
      tick,
      domMs,
      liveNodes: activeCount,
      liveEdges: activeEdges,
      liveBytes: totalRetained > 0 ? totalRetained : totalSelfBytes,
      totalSelfBytes,
      cycleNodes: cycleNodeCount,
      sccCount: multiSccGroups,
      selectedId: selMeta,
      selectedMeta: byId.get(selMeta) || null,
      selectedDom: domInfo.get(selMeta) || null,
      selectedSccSize: sccCounts.get(nodeToScc.get(selMeta)) || 1,
      shortestPath: pathRes,
      topDominators: topDominators.slice(0, 5),
      renderTbl,
      posePackRes,
      edgeData: edgeData.subarray(0, activeEdges * 16),
    };
    return lastState;
  }

  return {
    poseKb,
    tintKb,
    get lastState() { return lastState; },
    build3dState,
  };
}
