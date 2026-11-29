// 3D Terraced Subsystem + Spiral Leak Funnel Layout + CSR Graph Analysis:
//   GraphIndex::dominators(ROOT_ID) -> immediate dominator, depth, retained_weight
//   GraphIndex::connectedComponents({ weaklyConnected: false }) -> Tarjan SCC cycles
//   GraphIndex::shortestPath(ROOT_ID, selectedId) -> named retainer path
// Packs node poses & tints into persistent GPU KernelBuffers.

import { KIND_DEFS, ROOT_ID, MAX_NODES, MAX_EDGES, formatHexAddr } from "./vm-sim.js";

const POSE_PACK = { layout: 'aos', fields: ['x', 'y', 'z', 'scale'] };
const TINT_PACK = { layout: 'aos', fields: ['r', 'g', 'b', 'glow'] };
const GOLDEN_ANGLE = 2.399963229728653;

export function createGraphLayoutEngine() {
  const poseKb = bro.kernel.createBuffer(MAX_NODES * 16);
  const tintKb = bro.kernel.createBuffer(MAX_NODES * 16);
  let lastState = null;

  function build3dState(tick, nodesSnap, edgesSnap, selectedId = ROOT_ID, preset = 'closure_leak') {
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

    // Read frozen nodesSnap metadata including Dict label names
    const nRows = nodesSnap.rowCount;
    const byId = new Map();
    for (let i = 0; i < nRows; i++) {
      const id = nodesSnap.get(i, 'id') | 0;
      const rawLabel = nodesSnap.get(i, 'label');
      byId.set(id, {
        id,
        addr: nodesSnap.get(i, 'addr'),
        kind: nodesSnap.get(i, 'kind') | 0,
        label: rawLabel ? String(rawLabel) : `Obj#${id}`,
        gen: nodesSnap.get(i, 'gen') | 0,
        allocTick: nodesSnap.get(i, 'alloc_tick') | 0,
        selfBytes: Number(nodesSnap.get(i, 'self_bytes') || 0),
      });
    }

    // Tarjan SCC groups (size > 1 => true strong reference cycle)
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

    // Dominator tree parent -> children map + retained weights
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

    // Compute exact dominated subtree counts directly from the dominator tree
    const countSubtree = (nid) => {
      const info = domInfo.get(nid);
      if (!info) return 0;
      let total = 0;
      for (const k of childrenMap.get(nid) || []) {
        total += 1 + countSubtree(k);
      }
      info.domCnt = total;
      return total;
    };
    countSubtree(ROOT_ID);

    // 3D Terraced Subsystem + Descending Golden-Angle Spiral Funnel layout (zero overlapping arcs!)
    const posMap = new Map();
    posMap.set(ROOT_ID, [0, 6.2, 0]);

    const rootKids = (childrenMap.get(ROOT_ID) || []).slice();
    const subsystemNodes = rootKids.filter((id) => (byId.get(id)?.kind === 1));
    const miscRootKids = rootKids.filter((id) => (byId.get(id)?.kind !== 1));

    const subPos = new Map();
    const subCount = Math.max(1, subsystemNodes.length);
    for (let i = 0; i < subsystemNodes.length; i++) {
      const sid = subsystemNodes[i];
      const ang = (i / subCount) * Math.PI * 2.0 - Math.PI * 0.5;
      const p = [Math.cos(ang) * 9.0, 2.5, Math.sin(ang) * 9.0];
      posMap.set(sid, p);
      subPos.set(sid, { pos: p, ang });
    }
    for (let i = 0; i < miscRootKids.length; i++) {
      const ang = (i + 0.5) * 1.4;
      posMap.set(miscRootKids[i], [Math.cos(ang) * 3.0, 4.4, Math.sin(ang) * 3.0]);
    }

    // Recursive placement beneath each subsystem hub
    const placeLeavesAround = (anchorPos, baseAng, parentId, tierDepth) => {
      const kids = childrenMap.get(parentId) || [];
      if (kids.length === 0) return;
      const m = kids.length;
      for (let i = 0; i < m; i++) {
        const kid = kids[i];
        const inCycle = (sccCounts.get(nodeToScc.get(kid)) || 1) > 1;
        const spread = inCycle ? 1.15 : 1.05;
        const a = baseAng + ((i - (m - 1) * 0.5) * 0.85) + (inCycle ? 0.65 : 0.0);
        const px = anchorPos[0] + Math.cos(a) * spread;
        const py = anchorPos[1] - (inCycle ? 0.45 : 0.55) - (tierDepth > 3 ? 0.2 : 0.0);
        const pz = anchorPos[2] + Math.sin(a) * spread;
        posMap.set(kid, [px, py, pz]);
        placeLeavesAround([px, py, pz], a + 0.5, kid, tierDepth + 1);
      }
    };

    for (const sid of subsystemNodes) {
      const { pos: hub, ang: hubAng } = subPos.get(sid);
      const kids = (childrenMap.get(sid) || []).slice();
      // Keep older allocations near top of spiral, newer descending smoothly downward
      kids.sort((a, b) => a - b);
      const m = kids.length;

      if (m <= 8) {
        for (let i = 0; i < m; i++) {
          const kid = kids[i];
          const a = hubAng + (i - (m - 1) * 0.5) * 0.65;
          const r = 2.4;
          const p = [hub[0] + Math.cos(a) * r, hub[1] - 2.3, hub[2] + Math.sin(a) * r];
          posMap.set(kid, p);
          placeLeavesAround(p, a, kid, 2);
        }
      } else {
        // Descending golden-angle 3D spiral cone: airy, legible even with 200+ leaked retainers!
        const verticalSpan = Math.min(10.5, 3.2 + Math.sqrt(m) * 1.15);
        for (let i = 0; i < m; i++) {
          const kid = kids[i];
          const t = i / Math.max(1, m - 1);
          const a = i * GOLDEN_ANGLE;
          const rad = 1.55 + Math.sqrt(t) * 2.35;
          const p = [
            hub[0] + Math.cos(a) * rad,
            hub[1] - 1.65 - t * verticalSpan,
            hub[2] + Math.sin(a) * rad,
          ];
          posMap.set(kid, p);
          placeLeavesAround(p, a, kid, 2);
        }
      }
    }

    // Any remaining reachable/orphan nodes
    let orphanIdx = 0;
    for (const [nid] of byId) {
      if (!posMap.has(nid)) {
        const ang = orphanIdx * GOLDEN_ANGLE;
        posMap.set(nid, [Math.cos(ang) * 14.0, -6.5, Math.sin(ang) * 14.0]);
        orphanIdx++;
      }
    }

    // Shortest retainer path from GC Root to selected node
    const selId = byId.has(selectedId) ? selectedId : (subsystemNodes[0] ?? ROOT_ID);
    const pathRes = selId === ROOT_ID
      ? { found: true, nodes: [ROOT_ID], edgeLocs: [], totalWeight: 0 }
      : graph.shortestPath(ROOT_ID, selId, { weighted: false });
    const pathEdgeSet = new Set();
    const pathNodeSet = new Set(pathRes.nodes || []);
    for (let i = 0; i + 1 < (pathRes.nodes || []).length; i++) {
      pathEdgeSet.add(`${pathRes.nodes[i]}->${pathRes.nodes[i + 1]}`);
    }

    // Materialize clean render table (with unique global chunkIds, ReactiveQuery never falsely collides!)
    const activeIds = Array.from(byId.keys()).sort((a, b) => a - b);
    const activeCount = Math.min(MAX_NODES, activeIds.length);
    const renderTbl = bro.table.create({
      id: 'i32', kind: 'i32',
      x: 'f32', y: 'f32', z: 'f32', scale: 'f32',
      r: 'f32', g: 'f32', b: 'f32', glow: 'f32',
      retained_bytes: 'f32', self_bytes: 'f32', dom_depth: 'i32', scc_size: 'i32',
    });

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
    const subsystemSummaries = [];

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
        ? 0.96
        : (meta.kind === 1
            ? (0.58 + Math.min(0.42, retRatio * 0.42))
            : (0.20 + Math.min(0.28, Math.log10(1 + di.retained / 1024) * 0.14)));

      let cr = def.rgb[0], cg = def.rgb[1], cb = def.rgb[2], glow = 0.25 + retRatio * 0.38;
      if (nid === selId && selId !== ROOT_ID) {
        cr = 0.95; cg = 0.98; cb = 1.00; glow = 1.25;
      } else if (inCycle) {
        cr = 1.00; cg = 0.20; cb = 0.80; glow = 0.88;
      } else if (meta.kind === 1 && retRatio > 0.55 && preset === 'closure_leak') {
        cr = 1.00; cg = 0.26; cb = 0.24; glow = 0.92;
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

      const entry = {
        id: nid,
        label: meta.label,
        addrHex: formatHexAddr(meta.addr),
        kindName: def.name,
        retained: di.retained,
        selfBytes: meta.selfBytes,
        domCnt: di.domCnt,
        sccSz,
        pos: [px, py, pz],
      };
      if (meta.kind === 1) subsystemSummaries.push(entry);
      if (nid !== ROOT_ID) topDominators.push(entry);
    }

    renderTbl.insertMany({
      id: idArr, kind: kindArr,
      x: xArr, y: yArr, z: zArr, scale: sArr,
      r: rArr, g: gArr, b: bArr, glow: wArr,
      retained_bytes: retArr, self_bytes: selfArr, dom_depth: depthArr, scc_size: sccArr,
    });
    renderTbl.createSpatialIndex('pos3d', ['x', 'y', 'z'], 2.5);

    const posePackRes = renderTbl.packDirtyToKernelBuffer(0, POSE_PACK, poseKb);
    renderTbl.packDirtyToKernelBuffer(0, TINT_PACK, tintKb);

    // Build oriented 3D reference/dominator edges
    const eCount = Math.min(MAX_EDGES, edgesSnap.rowCount);
    const edgeData = new Float32Array(eCount * 16);
    let activeEdges = 0;
    for (let i = 0; i < eCount; i++) {
      const sId = edgesSnap.get(i, 'src') | 0;
      const dId = edgesSnap.get(i, 'dst') | 0;
      const p0 = posMap.get(sId);
      const p1 = posMap.get(dId);
      if (!p0 || !p1) continue;

      const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (len < 1e-4) continue;

      const ux = dx / len, uy = dy / len, uz = dz / len;
      const ry0 = Math.abs(uy) > 0.9 ? 0.0 : 1.0;
      const rz0 = Math.abs(uy) > 0.9 ? 1.0 : 0.0;
      let sx = ry0 * uz - rz0 * uy;
      let sy = rz0 * ux;
      let sz = -ry0 * ux;
      const slen = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1.0;
      sx /= slen; sy /= slen; sz /= slen;
      const fx = uy * sz - uz * sy;
      const fy = uz * sx - ux * sz;
      const fz = ux * sy - uy * sx;

      const onPath = pathEdgeSet.has(`${sId}->${dId}`);
      const dScc = sccCounts.get(nodeToScc.get(dId)) || 1;
      const sScc = sccCounts.get(nodeToScc.get(sId)) || 1;
      const isCycleEdge = (dScc > 1 && sScc > 1 && nodeToScc.get(sId) === nodeToScc.get(dId));
      const isRootEdge = (sId === ROOT_ID);

      const rad = onPath ? 1.55 : (isCycleEdge ? 1.25 : (isRootEdge ? 0.95 : 0.36));
      const mx = (p0[0] + p1[0]) * 0.5;
      const my = (p0[1] + p1[1]) * 0.5;
      const mz = (p0[2] + p1[2]) * 0.5;

      const o = activeEdges * 16;
      edgeData[o + 0] = sx * rad; edgeData[o + 1] = ux * len; edgeData[o + 2] = fx * rad;  edgeData[o + 3] = mx;
      edgeData[o + 4] = sy * rad; edgeData[o + 5] = uy * len; edgeData[o + 6] = fy * rad;  edgeData[o + 7] = my;
      edgeData[o + 8] = sz * rad; edgeData[o + 9] = uz * len; edgeData[o + 10] = fz * rad; edgeData[o + 11] = mz;

      if (onPath) {
        edgeData[o + 12] = 0.28; edgeData[o + 13] = 0.96; edgeData[o + 14] = 1.00; edgeData[o + 15] = 1.0;
      } else if (isCycleEdge) {
        edgeData[o + 12] = 1.00; edgeData[o + 13] = 0.24; edgeData[o + 14] = 0.82; edgeData[o + 15] = 1.0;
      } else if (isRootEdge) {
        edgeData[o + 12] = 0.96; edgeData[o + 13] = 0.78; edgeData[o + 14] = 0.32; edgeData[o + 15] = 0.95;
      } else {
        edgeData[o + 12] = 0.34; edgeData[o + 13] = 0.48; edgeData[o + 14] = 0.70; edgeData[o + 15] = 0.42;
      }
      activeEdges++;
    }

    topDominators.sort((a, b) => b.retained - a.retained);
    subsystemSummaries.sort((a, b) => b.retained - a.retained);
    const totalHeap = totalRetained > 0 ? totalRetained : totalSelfBytes;
    const topSub = subsystemSummaries[0] || null;
    const topShare = topSub && totalHeap > 0 ? (topSub.retained / totalHeap) : 0;

    // Build named retainer chain string for Selected Object inspector
    const namedPath = (pathRes.nodes || []).map((id) => {
      const m = byId.get(id);
      return m ? `${m.label}(#${id})` : `#${id}`;
    });

    lastState = {
      tick,
      domMs,
      liveNodes: activeCount,
      liveEdges: activeEdges,
      liveBytes: totalHeap,
      totalSelfBytes,
      cycleNodes: cycleNodeCount,
      sccCount: multiSccGroups,
      selectedId: selId,
      selectedMeta: byId.get(selId) || null,
      selectedPos: posMap.get(selId) || [0, 0, 0],
      selectedDom: domInfo.get(selId) || null,
      selectedIdomLabel: byId.get(domInfo.get(selId)?.idom)?.label || 'none',
      selectedSccSize: sccCounts.get(nodeToScc.get(selId)) || 1,
      shortestPath: pathRes,
      namedPath,
      topDominators: topDominators.slice(0, 5),
      subsystemSummaries,
      topSub,
      topShare,
      rootPos: posMap.get(ROOT_ID) || [0, 6.2, 0],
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
