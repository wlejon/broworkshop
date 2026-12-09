// KernelGraph Telemetry — Recorded Vulkan KernelGraph + Closed-Loop 16-Chunk Living Table
import { boot, $, params, readout, stats, fpsMeter, toggleButton, frameLoop } from "/lib/kit/index.js";
import { createGpuPipeline, SIM_W, SIM_H } from "/app/src/gpu_pipeline.js";
import { createTelemetryTable } from "/app/src/telemetry_table.js";

const app = boot();
const canvas = $("#sim-canvas");
const statBar = stats("#stats", {
  fps: "fps",
  mode: "dispatch",
  chunks: "reactive",
  ticks: "timeline",
});
const fps = fpsMeter();

const pipeline = createGpuPipeline(canvas);
const telemetry = createTelemetryTable(app);

const graphKv = readout("#graph-meta-kv", {
  commands: "Live / Bench",
  scalars: "Scalars",
  prepacked: "Prepacked",
  speedup: "CPU speedup",
  totalGpu: "Sync GPU+CPU",
});

const hashKv = readout("#knob-hash-kv", {
  codeHash: "SPIR-V codeHash",
  updates: "Live updates",
});

// Header badges
$("#badge-backend").textContent = pipeline.useGpu ? "Vulkan KernelGraph" : "CPU Kernel Fallback";
$("#badge-backend").className = "k-badge " + (pipeline.useGpu ? "ok" : "warn");
const initInfo = pipeline.getInfo();
$("#badge-prepacked").textContent = initInfo.prepacked
  ? `prepacked (${initInfo.commandCount} live / ${initInfo.benchCommandCount} bench)`
  : "cpu fallback";

// Runtime @knob sliders (0-recompile in-place GPU knob updates)
const knobState = {
  VISCOSITY: pipeline.knobs.VISCOSITY,
  CURL_STRENGTH: pipeline.knobs.CURL_STRENGTH,
  DECAY: pipeline.knobs.DECAY,
  contourGain: pipeline.contourGain,
};

params("#knob-controls", knobState, {
  VISCOSITY:     { min: 0.01, max: 0.55, step: 0.01, label: "viscosity", fmt: (v) => v.toFixed(2) },
  CURL_STRENGTH: { min: 0.0, max: 6.0, step: 0.1, label: "curlStrength", fmt: (v) => v.toFixed(1) },
  DECAY:         { min: 0.94, max: 0.999, step: 0.001, label: "decay", fmt: (v) => v.toFixed(3) },
  contourGain:   { min: 0.0, max: 1.5, step: 0.05, label: "contours", fmt: (v) => v.toFixed(2) },
}, {
  onChange(k, v) {
    if (k === "contourGain") {
      pipeline.contourGain = v;
    } else {
      pipeline.setKnobs({ [k]: v });
    }
    updateMetaPanels();
  },
});

function updateMetaPanels() {
  const info = pipeline.getInfo();
  const ts = telemetry.getState();
  const b = info.benchResult;

  graphKv.set({
    commands: `${info.commandCount} / ${info.benchCommandCount} cmds`,
    scalars: `${info.scalars.length} (${info.scalars.slice(0, 3).join(", ")}…)`,
    prepacked: info.prepacked ? "true (zero-alloc)" : "false",
    speedup: b ? `${b.speedup.toFixed(2)}× (CPU submit)` : "click bench",
    totalGpu: b ? `${b.graphTotalUs.toFixed(0)} vs ${b.jsTotalUs.toFixed(0)} µs` : "—",
  });
  hashKv.set({
    codeHash: String(info.codeHash || "—").slice(0, 14),
    updates: `${info.knobUpdates} (${info.codeHashUnchanged ? "0 recompiles" : "recompiled"})`,
  });

  if (b) {
    $("#kpi-graph-us").textContent = `${b.graphCpuUs.toFixed(1)} µs`;
    $("#kpi-graph-sub").textContent = `${b.dispatchesPerBatch} cmds · ${b.speedup.toFixed(2)}× faster submit`;
    $("#kpi-js-us").textContent = `${b.jsCpuUs.toFixed(1)} µs`;
    $("#kpi-js-sub").textContent = `${b.dispatchesPerBatch}× JS dispatch()`;
  }

  statBar.set({
    fps: fps.fps.toFixed(0),
    mode: info.mode === "graph" ? "KernelGraph" : "UnrecordedJS",
    chunks: `${ts.recomputedChunks}d/${ts.reusedChunks}r (${Math.round(ts.reusePct)}%)`,
    ticks: String(ts.tickCount),
  });
}

// Mode toggle
const btnModeGraph = $("#btn-mode-graph");
const btnModeJs = $("#btn-mode-js");
function setMode(m) {
  pipeline.mode = m;
  btnModeGraph.classList.toggle("active", pipeline.mode === "graph");
  btnModeJs.classList.toggle("active", pipeline.mode === "js");
  app.status.ok(`Switched to ${pipeline.mode === "graph" ? "Recorded KernelGraph.run()" : "Unrecorded JS Dispatches"}`);
  updateMetaPanels();
}
btnModeGraph.addEventListener("click", () => setMode("graph"));
btnModeJs.addEventListener("click", () => setMode("js"));

$("#btn-bench-substeps").addEventListener("click", () => {
  const res = pipeline.benchmarkSubsteps(30);
  // Keep live fluid frame crisp and telemetry fresh without draining visible buffers
  pipeline.stepOnce({ dt: 0.72, inject: 0, preset: 0 });
  telemetry.ingestSensors(pipeline.readSensorsSync());
  app.status.ok(
    `24× bench (${res.dispatchesPerBatch} cmds): Graph ${res.graphCpuUs.toFixed(1)} µs vs JS ${res.jsCpuUs.toFixed(1)} µs (${res.speedup.toFixed(2)}× CPU submit)`
  );
  updateMetaPanels();
});

// Pointer vortex injection into dynamic KernelGraph scalars
const pointer = {
  down: false,
  x: SIM_W * 0.5,
  y: SIM_H * 0.5,
  dx: 0,
  dy: 0,
  pulse: 0,
};

function updatePointerFromEvent(e) {
  const r = canvas.getBoundingClientRect();
  if (!(r.width > 0 && r.height > 0)) return;
  const nx = Math.max(0, Math.min(SIM_W - 1, ((e.clientX - r.left) / r.width) * SIM_W));
  const ny = Math.max(0, Math.min(SIM_H - 1, ((e.clientY - r.top) / r.height) * SIM_H));
  pointer.dx = (nx - pointer.x) * 2.2;
  pointer.dy = (ny - pointer.y) * 2.2;
  pointer.x = nx;
  pointer.y = ny;
}

canvas.addEventListener("pointerdown", (e) => {
  pointer.down = true;
  updatePointerFromEvent(e);
  pointer.dx = 0;
  pointer.dy = 0;
  pointer.pulse = 1.0;
});
canvas.addEventListener("pointermove", (e) => {
  if (!pointer.down) return;
  updatePointerFromEvent(e);
  pointer.pulse = 1.0;
});
window.addEventListener("pointerup", () => { pointer.down = false; });

function injectImpulseAt(x, y, dx = 4.0, dy = -3.0, strength = 1.2) {
  pointer.x = x;
  pointer.y = y;
  pointer.dx = dx;
  pointer.dy = dy;
  pointer.pulse = strength;
  pipeline.stepOnce({
    dt: 0.72,
    mouseX: x,
    mouseY: y,
    mouseDx: dx,
    mouseDy: dy,
    inject: strength,
    preset: 0,
  });
  telemetry.ingestSensors(pipeline.readSensorsSync());
  updateMetaPanels();
}

// Presets: set continuous emitter mode so active preset stays vivid & never decays to black
function triggerPreset(code, label) {
  // Always clear cleanly first so switching presets isolates spatial chunks accurately
  pipeline.emitterMode = code === 4 ? 0 : code;
  pipeline.emitterGain = code === 4 ? 0.0 : 1.0;

  pipeline.stepOnce({ dt: 0.72, preset: 4, inject: 0, emitterMode: 0, emitterGain: 0 });
  telemetry.ingestSensors(pipeline.readSensorsSync());

  if (code !== 4) {
    pipeline.stepOnce({ dt: 0.72, preset: code, inject: 0, emitterMode: code, emitterGain: 1.0 });
    for (let i = 0; i < 6; i++) {
      pipeline.stepOnce({ dt: 0.72, preset: 0, inject: 0, emitterMode: code, emitterGain: 1.0 });
    }
    telemetry.ingestSensors(pipeline.readSensorsSync());
  }

  telemetry.captureCheckpoint(label);
  app.status.ok(`Injected preset: ${label}`);
  updateMetaPanels();
}

$("#btn-preset-dipole").addEventListener("click", () => triggerPreset(1, "NW Corner Vortex"));
$("#btn-preset-ring").addEventListener("click", () => triggerPreset(2, "Turbulent Ring"));
$("#btn-preset-jet").addEventListener("click", () => triggerPreset(3, "Shear Jet"));
$("#btn-preset-clear").addEventListener("click", () => triggerPreset(4, "Clear Field"));

// Hotspot threshold & Timeline controls
$("#rng-threshold").addEventListener("input", (e) => {
  telemetry.setThreshold(Number(e.target.value));
  updateMetaPanels();
});
$("#btn-capture-ckpt").addEventListener("click", () => {
  telemetry.ingestSensors(pipeline.readSensorsSync());
  const rec = telemetry.captureCheckpoint(`manual #${telemetry.getState().tickCount + 1}`);
  app.status.ok(`Captured TableTimeline checkpoint tick #${rec.tick}`);
  updateMetaPanels();
});
$("#btn-mmap-audit").addEventListener("click", () => {
  telemetry.runMmapAudit();
  updateMetaPanels();
});
$("#rng-timeline").addEventListener("input", (e) => {
  telemetry.inspectTick(Number(e.target.value));
  updateMetaPanels();
});

// Frame loop
let frameN = 0;
const loop = frameLoop((dt) => {
  frameN++;
  const inject = pointer.down ? 1.0 : pointer.pulse;
  pipeline.stepOnce({
    dt: Math.max(0.35, Math.min(1.0, dt * 42)),
    mouseX: pointer.x,
    mouseY: pointer.y,
    mouseDx: pointer.dx,
    mouseDy: pointer.dy,
    inject,
    preset: 0,
  });
  pointer.dx *= 0.65;
  pointer.dy *= 0.65;
  pointer.pulse *= 0.55;
  if (pointer.pulse < 0.02) pointer.pulse = 0;

  if (frameN % 2 === 0) {
    const s = pipeline.pollSensorsAsync();
    if (s) telemetry.ingestSensors(s);
  }
  fps.tick();
  if (frameN % 6 === 0) updateMetaPanels();
});

const pauseToggle = toggleButton("#btn-pause", {
  labels: ["Pause", "Resume"],
  onChange(paused) {
    if (paused) loop.pause();
    else loop.resume();
    app.status.set(paused ? "paused" : "running", paused ? "warn" : "ok");
  },
});

$("#btn-step").addEventListener("click", () => {
  pipeline.stepOnce({ dt: 0.72, inject: 0, preset: 0 });
  telemetry.ingestSensors(pipeline.readSensorsSync());
  updateMetaPanels();
});

// Boot: seed localized NW Corner Vortex so canvas is vivid & ReactiveQuery skips >= 75% of 16 chunks right away!
triggerPreset(1, "NW Corner Vortex (boot)");
pipeline.benchmarkSubsteps(30);
telemetry.runMmapAudit();
updateMetaPanels();
app.status.ok(`KernelGraph Telemetry ready (${pipeline.useGpu ? "Vulkan KernelGraph" : "CPU fallback"})`);

window.addEventListener("beforeunload", () => {
  loop.stop();
  telemetry.destroy();
  pipeline.destroy();
});

window.__KERNEL_GRAPH = {
  setMode,
  triggerPreset,
  injectImpulseAt,
  benchmarkSubsteps: (n) => {
    const r = pipeline.benchmarkSubsteps(n || 30);
    pipeline.stepOnce({ dt: 0.72, inject: 0, preset: 0 });
    telemetry.ingestSensors(pipeline.readSensorsSync());
    updateMetaPanels();
    return r;
  },
  setKnobs: (o) => { pipeline.setKnobs(o); updateMetaPanels(); },
  setThreshold: (v) => { telemetry.setThreshold(v); updateMetaPanels(); },
  captureCheckpoint: (lbl) => {
    telemetry.ingestSensors(pipeline.readSensorsSync());
    const r = telemetry.captureCheckpoint(lbl || "test");
    updateMetaPanels();
    return r;
  },
  inspectTick: (t) => telemetry.inspectTick(t),
  runMmapAudit: () => telemetry.runMmapAudit(),
  pause: () => { pauseToggle.on = true; loop.pause(); },
  resume: () => { pauseToggle.on = false; loop.resume(); },
  getState: () => ({
    pipeline: pipeline.getInfo(),
    telemetry: telemetry.getState(),
  }),
};
