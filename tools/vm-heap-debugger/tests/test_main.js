// Headless acceptance test for Chronos Memory Profiler (3D Heap Dominator & Leak Debugger).

import { check, test, frames, waitFor, clickOn, shot, text, q, done } from "/lib/kit/test.js";

waitFor(() => {
  const app = globalThis.__vmHeapDebugger;
  return app && /ready/.test(text('#status')) && app.layout.lastState && app.layout.lastState.liveNodes >= 60;
}, 'vm-heap-debugger booted with named subsystems and initial leak ticks', 25000);

const app = globalThis.__vmHeapDebugger;
frames(10);

test('boot: 3D spiral funnel layout, semantic labels, exclusive self-bytes sum = 100% of heap', () => {
  const st = app.layout.lastState;
  check(st.liveNodes >= 60, `live heap nodes present (got ${st.liveNodes})`);
  check(st.selectedMeta && st.selectedMeta.label === 'EventBus',
    `top leak subsystem labeled EventBus (got ${st.selectedMeta?.label})`);
  check(/Memory Leak Suspected/.test(text('#verdict-box')),
    'plain-English leak diagnosis rendered in verdict box');
  // Exclusive self-bytes from Snapshot ReactiveQuery must equal totalSelfBytes (no double-counting!)
  const diffRatio = Math.abs(app.state.lastSelfSum - st.totalSelfBytes) / Math.max(1, st.totalSelfBytes);
  check(diffRatio < 0.01,
    `exclusive self-bytes sum (${app.state.lastSelfSum}) matches heap total (${st.totalSelfBytes})`);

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
  check(lit > 600, `3D dominator tree rendered visible pixels (lit=${lit})`);
  shot('vm-heap-debugger');
});

test('late-tick spiral leak + time-travel scrub + .brtl save/load', () => {
  clickOn('#btn-burst');
  clickOn('#btn-burst');
  frames(4);
  const maxT = app.session.maxTick;
  check(maxT >= 32, `burst advanced timeline to t=${maxT}`);
  // Snapshot at t=32 should still render cleanly without curved arc clumping
  shot('vm-heap-debugger-late');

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

test('cyclic_cache & gc_thrash: Tarjan SCC cycles + named retainer path + removeRow diff', () => {
  app.resetSession('cyclic_cache');
  app.stepSimulation(4);
  frames(2);
  const cyc = app.layout.lastState;
  check(cyc.cycleNodes >= 9 && cyc.sccCount >= 3,
    `Cyclic Cache detects Tarjan SCC rings (${cyc.cycleNodes} cycle nodes in ${cyc.sccCount} rings)`);
  check(/Reference Cycles Detected/.test(text('#verdict-box')),
    'verdict box reports Tarjan SCC reference cycles');
  check(cyc.namedPath.length >= 2, `named retainer chain traced (${cyc.namedPath.join(' -> ')})`);

  app.resetSession('gc_thrash');
  app.stepSimulation(6);
  const thrashDiff = app.runTimelineDiff(1, app.session.maxTick);
  check(thrashDiff.removed.length > 0,
    `GC Thrash removeRow recorded ${thrashDiff.removed.length} freed rows in timeline diff`);
  frames(3);
});

done('vm-heap-debugger');
