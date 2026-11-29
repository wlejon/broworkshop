// Headless acceptance test for Chronos VM & 3D Heap Dominator Debugger.

import { check, test, frames, waitFor, clickOn, shot, text, q, done } from "/lib/kit/test.js";

waitFor(() => {
  const app = globalThis.__vmHeapDebugger;
  return app && /ready/.test(text('#status')) && app.layout.lastState && app.layout.lastState.liveNodes >= 20;
}, 'vm-heap-debugger booted and rendered initial dominator tree', 25000);

const app = globalThis.__vmHeapDebugger;
frames(10);

test('boot: 3D dominator tree rendered + U64 pointer formatting', () => {
  const st = app.layout.lastState;
  check(st.liveNodes >= 20, `live heap nodes present (got ${st.liveNodes})`);
  check(st.liveEdges >= 19, `heap edges present (got ${st.liveEdges})`);
  check(st.selectedMeta && typeof st.selectedMeta.addr !== 'undefined', 'U64 node address preserved');
  check(typeof app.nodesMesh.setInstanceBuffer === 'undefined', 'canonical shaderBuffer path only');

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
  check(lit > 500, `3D dominator tree rendered visible pixels (lit=${lit})`);
  shot('vm-heap-debugger');
});

test('time-travel & diff: scrub backwards/forwards + .brtl save/load round-trip', () => {
  clickOn('#btn-burst');
  frames(2);
  const maxT = app.session.maxTick;
  check(maxT >= 12, `burst advanced timeline (maxTick=${maxT})`);

  const liveBytesEnd = app.layout.lastState.liveBytes;
  const earlyState = app.inspectTick(1, false);
  check(earlyState.liveBytes < liveBytesEnd,
    `time-travel to t=1 restores smaller heap (${earlyState.liveBytes} < ${liveBytesEnd})`);

  const diff = app.runTimelineDiff(0, maxT);
  check(diff.added.length > 0 && diff.modified.length > 0,
    `timeline diff captures added=${diff.added.length} & modified=${diff.modified.length}`);

  const saved = app.saveAndReloadTimeline();
  check(saved.ok && saved.bytes > 200, `.brtl save + loadTimeline round-trip ok (${saved.bytes} B)`);
});

test('cyclic_cache & gc_thrash: Tarjan SCC cycles + shortest retainer path + removeRow diff', () => {
  app.resetSession('cyclic_cache');
  app.stepSimulation(4);
  frames(2);
  const cyc = app.layout.lastState;
  check(cyc.cycleNodes >= 3 && cyc.sccCount >= 1,
    `Cyclic Cache detects Tarjan SCC cycles (${cyc.cycleNodes} cycle nodes in ${cyc.sccCount} rings)`);
  check(cyc.shortestPath && cyc.shortestPath.found && cyc.shortestPath.nodes.length >= 2,
    `shortestPath traces GC Root retainer chain (${cyc.shortestPath?.nodes?.join('->')})`);

  app.resetSession('gc_thrash');
  app.stepSimulation(6);
  const thrashDiff = app.runTimelineDiff(1, app.session.maxTick);
  check(thrashDiff.removed.length > 0,
    `GC Thrash removeRow recorded ${thrashDiff.removed.length} freed rows in timeline diff`);
  frames(3);
});

done('vm-heap-debugger');
