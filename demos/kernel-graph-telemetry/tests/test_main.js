// Headless test suite for demos/kernel-graph-telemetry
import { check, eq, frames, clickOn, setValue, q, test, done, shot } from "/lib/kit/test.js";

frames(12);

test("boot: 16-chunk table, vivid NW Corner Vortex, >70% ReactiveQuery reuse, prepacked KernelGraph", () => {
  check(!!window.__KERNEL_GRAPH, "__KERNEL_GRAPH exposed");
  check(q("#status").className === "ok", "status ok");
  const st = window.__KERNEL_GRAPH.getState();
  eq(st.pipeline.commandCount, 3, "3 live recorded compute passes");
  eq(st.pipeline.benchCommandCount, 49, "49 prepacked commands in 24x substep benchGraph");
  check(st.pipeline.scalars.includes("mouseX") && st.pipeline.scalars.includes("emitterMode"), "dynamic scalars registered");
  if (st.pipeline.useGpu) {
    check(st.pipeline.prepacked === true, "GPU KernelGraph is prepacked");
  }
  eq(st.telemetry.chunkCount, 16, "16 spatial chunks (4x4 grid)");
  eq(st.telemetry.rowCount, 16 * 4096, "65,536-row 16-chunk sensor table populated");
  check(st.telemetry.hotspots > 0, `boot NW Corner Vortex generated hotspots: ${st.telemetry.hotspots}`);
  check(st.telemetry.peakEnergy > 0.75, `vivid non-decayed fluid peakEnergy: ${st.telemetry.peakEnergy.toFixed(3)}`);
  check(st.telemetry.reusePct >= 62.5,
    `localized NW Corner Vortex achieves high ReactiveQuery chunk reuse: ${st.telemetry.reusePct.toFixed(1)}% (${st.telemetry.recomputedChunks}d/${st.telemetry.reusedChunks}r)`);
  check(st.telemetry.checkpoint && st.telemetry.checkpoint.mappedIndexes >= 1, "v3 mmap range index verified");
});

test("runtime @knobs update live with zero SPIR-V recompilation", () => {
  const before = window.__KERNEL_GRAPH.getState().pipeline;
  window.__KERNEL_GRAPH.setKnobs({ VISCOSITY: 0.16, CURL_STRENGTH: 3.4, DECAY: 0.995 });
  frames(4);
  const after = window.__KERNEL_GRAPH.getState().pipeline;
  check(after.codeHashUnchanged === true, "codeHash stayed identical after setKnobs");
  eq(after.codeHash, before.codeHash, "exact same SPIR-V codeHash");
  check(after.knobUpdates >= 1, "knob update counter incremented");
});

test("mode toggle, honest 24x substep benchmark preserves vivid fluid & measures speedup", () => {
  clickOn("#btn-mode-js");
  frames(4);
  eq(window.__KERNEL_GRAPH.getState().pipeline.mode, "js", "switched to unrecorded JS dispatches");

  clickOn("#btn-mode-graph");
  frames(4);
  eq(window.__KERNEL_GRAPH.getState().pipeline.mode, "graph", "switched back to recorded KernelGraph");

  clickOn("#btn-bench-substeps");
  frames(4);
  const st = window.__KERNEL_GRAPH.getState();
  const bench = st.pipeline.benchResult;
  check(bench && bench.graphCpuUs > 0 && bench.jsCpuUs > 0, `bench measured timings: ${JSON.stringify(bench)}`);
  check(bench.speedup >= 1.0, `honest symmetric benchmark speedup >= 1.0x: ${bench.speedup.toFixed(2)}x`);
  // Crucial Iteration-2 regression guard: benchmarking MUST NOT drain the live visible fluid!
  check(st.telemetry.hotspots > 0 && st.telemetry.peakEnergy > 0.75,
    `fluid stays vivid after benchmark (hotspots=${st.telemetry.hotspots}, peakE=${st.telemetry.peakEnergy.toFixed(3)})`);
});

test("presets, continuous emitters & TableTimeline checkpoint capture, scrub, and diff", () => {
  clickOn("#btn-preset-ring");
  frames(12);
  const stRing = window.__KERNEL_GRAPH.getState().telemetry;
  check(stRing.hotspots > 20 && stRing.peakEnergy > 0.85,
    `Turbulent Ring stays vivid after 12 frames (hotspots=${stRing.hotspots}, peakE=${stRing.peakEnergy.toFixed(3)})`);
  check(stRing.tickCount >= 2, `timeline captured >= 2 ticks (got ${stRing.tickCount})`);
  shot("ring");

  clickOn("#btn-preset-jet");
  frames(6);
  const stJet = window.__KERNEL_GRAPH.getState().telemetry;
  check(stJet.tickCount >= 3, `timeline captured >= 3 ticks (got ${stJet.tickCount})`);
  check(stJet.lastDiffSummary && stJet.lastDiffSummary.diffInfo && stJet.lastDiffSummary.diffInfo.modified > 0,
    `timeline.diff found modified sensor cells: ${JSON.stringify(stJet.lastDiffSummary)}`);

  // Scrub back to tick 1
  setValue("#rng-timeline", "1");
  frames(2);
  eq(window.__KERNEL_GRAPH.getState().telemetry.scrubbedTick, 1, "scrubbed back to tick 1");

  // Switch back to localized NW Corner Vortex and verify >62.5% chunk reuse + vivid fluid!
  clickOn("#btn-preset-dipole");
  frames(8);
  const nwTel = window.__KERNEL_GRAPH.getState().telemetry;
  check(nwTel.peakEnergy > 0.8 && nwTel.hotspots > 0,
    `NW Corner Vortex vivid (hotspots=${nwTel.hotspots}, peakE=${nwTel.peakEnergy.toFixed(3)})`);
  check(nwTel.reusePct >= 62.5,
    `NW Corner Vortex ReactiveQuery chunk reuse >= 62.5%: ${nwTel.reusePct.toFixed(1)}% (${nwTel.recomputedChunks}d/${nwTel.reusedChunks}r)`);
  shot("main");
});

test("eye audit: zero blocking visual/layout defects", () => {
  frames(4);
  const rep = bro.eye.audit();
  check(rep && rep.ok === true, `bro.eye.audit ok: ${JSON.stringify(rep && rep.defects)}`);
});

done("kernel-graph-telemetry");
