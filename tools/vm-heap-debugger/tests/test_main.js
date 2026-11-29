// Headless acceptance test for Chronos Memory Profiler (Live Bronze Heap + Simulated Modes).

import { check, test, frames, waitFor, clickOn, shot, text, q, done } from "/lib/kit/test.js";

waitFor(() => {
  const app = globalThis.__vmHeapDebugger;
  return app && /ready/.test(text('#status')) && app.layout.lastState && app.layout.lastState.mode === 'live' && app.layout.lastState.totalNodes >= 5000;
}, 'vm-heap-debugger booted in Live Bronze Heap mode with real snapshot', 25000);

const app = globalThis.__vmHeapDebugger;
frames(10);

test('live boot: real Bronze heap snapshot captured, dominators computed, 3D subtree rendered', () => {
  const st = app.layout.lastState;
  const rec = st.subgraph.rec;
  check(st.totalNodes >= 5000, `real Bronze heap has >= 5000 live objects (got ${st.totalNodes})`);
  check(st.liveBytes >= 500000, `real heap size > 500 KB (got ${st.liveBytes})`);
  check(rec.stats.captureMs >= 0 && rec.stats.captureMs < 2000, `fast snapshot capture (${rec.stats.captureMs.toFixed(1)} ms)`);
  check(st.liveNodes >= 25 && st.liveNodes <= 140, `clean bounded 3D focus subgraph (${st.liveNodes} nodes shown)`);
  check(st.subgraph.kindSummary.length >= 4, `grouped kind summary present (${st.subgraph.kindSummary.length} kinds)`);
  check(st.selectedId !== 0 && st.selectedMeta && st.selectedMeta.label !== 'GC Root',
    `boot auto-selected heaviest real object (got ${st.selectedMeta?.label})`);
  check(/Live Bronze Heap Baseline/.test(text('#verdict-box')), 'verdict box describes real baseline heap');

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
  check(lit > 500, `3D live heap graph rendered visible pixels (lit=${lit})`);
  shot('vm-heap-debugger');
});

test('live leak lab: real allocation diff, constructor breakdown, GC Root retainer chain, subtree drill, GC reclaim', () => {
  const baseBytes = app.layout.lastState.liveBytes;

  clickOn('#btn-alloc-leak');
  clickOn('#btn-snap-gc');
  frames(4);

  const st1 = app.layout.lastState;
  const diff1 = st1.subgraph.diff;
  check(diff1 && diff1.hasDiff, 'baseline diff active after t=1 snapshot');
  check(diff1.bytesDelta >= 1200000, `real leak grew heap by >= 1.2 MB (delta=${diff1.bytesDelta})`);
  check(diff1.extDelta >= 1000000, `external ArrayBuffer slab grew external_bytes >= 1 MB (extDelta=${diff1.extDelta})`);
  check(/Heap Growth Detected/.test(text('#verdict-box')), 'verdict automatically flags real heap growth');

  const hasPacketOrBuf = diff1.labelDeltas.some((d) => /LivePacketLeak|Float32Array|ArrayBuffer/.test(`${d.kindName} ${d.label}`));
  check(hasPacketOrBuf, 'constructor/label delta identifies LivePacketLeak / Float32Array / ArrayBuffer');

  // Retainer path from GC Root to selected leak object must resolve cleanly
  check(st1.subgraph.retainerPath.length >= 2,
    `retainer chain traced (${st1.subgraph.retainerPath.map((h) => h.label).join(' -> ')})`);

  // Switch to Growth Δ tab to show actionable constructor breakdown in panel & drill into leak Map parent
  clickOn('[data-tab="growth"]');
  frames(2);
  check(q('#top-retainers').children.length >= 2, 'Growth Δ tab populated with constructor delta rows');

  const path = st1.subgraph.retainerPath;
  const mapHop = path.find((h) => h.kindName === 'Map' || /^Map/.test(h.label)) || (path.length >= 2 ? path[path.length - 2] : path[0]);
  if (mapHop) {
    app.focusSubtree(mapHop.id);
    frames(4);
    check(app.layout.lastState.focusId === mapHop.id, `drilled subtree onto ${mapHop.label}`);
  }
  shot('vm-heap-debugger-live-diff');

  // Zoom back out to GC Root and release the real leak to prove GC reclamation
  clickOn('#btn-drill-root');
  clickOn('#btn-release-leak');
  frames(4);
  const st2 = app.layout.lastState;
  const reclaimed = st1.liveBytes - st2.liveBytes;
  check(reclaimed >= 700000, `Release + GC reclaimed >= 700 KB (reclaimed=${reclaimed})`);
  check(st2.externalBytes === 0, `external ArrayBuffer store fully reclaimed (ext=${st2.externalBytes})`);
  const rec2 = st2.subgraph.rec;
  const stillHasExtSlab = rec2.labelSummary.some((l) => /ExtBuf\[1080000B\]|ArrayBuf\[8192B\]/.test(l.label));
  check(!stillHasExtSlab, '0 LivePacketLeak / ExtBuf allocations remain live after Release + GC');
});

test('live search filter & slot collapse toggle', () => {
  const input = q('#txt-filter');
  input.value = 'ArrayBuffer';
  input.dispatchEvent(new Event('input'));
  frames(2);
  check(app.layout.lastState.subgraph.searchMatches.length >= 1, 'live search finds ArrayBuffer instances');
  input.value = '';
  input.dispatchEvent(new Event('input'));

  // Toggle Collapse Slots off -> on
  const chk = q('#chk-collapse');
  chk.checked = false;
  chk.dispatchEvent(new Event('change'));
  frames(2);
  check(!app.state.collapseSlots, 'Collapse Slots disabled to inspect raw VM storage blocks');
  chk.checked = true;
  chk.dispatchEvent(new Event('change'));
  frames(2);
});

test('simulated mode regression: closure_leak, cyclic_cache Tarjan SCC, .brtl round-trip', () => {
  app.setMode('sim');
  frames(4);
  const simSt = app.layout.lastState;
  check(simSt.mode === 'sim' && simSt.liveNodes >= 60, 'simulated closure_leak scenario works');
  check(simSt.selectedMeta && simSt.selectedMeta.label === 'EventBus', 'sim top leak labeled EventBus');

  app.resetSession('cyclic_cache');
  app.stepSimulation(4);
  frames(2);
  const cyc = app.layout.lastState;
  check(cyc.cycleNodes >= 9 && cyc.sccCount >= 3, `Cyclic Cache SCC cycles intact (${cyc.cycleNodes} nodes)`);

  const saved = app.saveAndReloadTimeline();
  check(saved.ok && saved.bytes > 200, `.brtl save/load round-trip intact (${saved.bytes} B)`);
});

done('vm-heap-debugger');
