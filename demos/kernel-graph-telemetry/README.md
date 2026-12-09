# KernelGraph Telemetry — Recorded Vulkan GPU Graph + Living Table

Showcases recorded multi-dispatch GPU compute graphs via `bro.kernel.record` rendering directly to `canvas.getContext('kernel')`, wired closed-loop into `bro.table` (`ReactiveQuery`, `TableTimeline`, range index & v3 `mmap`) and `/lib/living-table/` (`createLivingVitalsPanel` + `living.css`).

## Architecture

1. **Multi-Pass `.bk` Compute Pipeline (`sim.bk`)**
   - `inject_and_advect`: Vorticity confinement + semi-Lagrangian advection + pointer vortex impulses (`mouseX`, `mouseY`, `mouseDx`, `mouseDy`, `inject`, `preset` via `rec.scalar(...)`) and live zero-recompile `@knob` constants (`VISCOSITY`, `CURL_STRENGTH`, `DECAY`).
   - `diffuse_and_measure`: Viscosity diffusion relaxation + 32×32 (1,024 sensor cell) energy & vorticity readback into a dedicated `KernelBuffer`.
   - `render_field`: Oklch/plasma colormap + streamline contours rendered directly into the RGBA8 `KernelBuffer` presented by `canvas.getContext('kernel')`.
   - Falls back cleanly to CPU `kernel.run` + 2D canvas when Vulkan compute is unavailable (`--no-gpu`).

2. **Recorded `KernelGraph` vs Unrecorded JS Dispatches**
   - Recorded once via `bro.kernel.record((rec) => { ... })` with `graph.commandCount === 3`, `graph.prepacked === true`, and chainable zero-alloc `.set(...)` dynamic scalar updates.
   - Interactive toggle & 24× substep benchmark comparing recorded `KernelGraph.run()` vs unrecorded JS dispatches.

3. **Closed-Loop `bro.table` + Living Table Vitals**
   - Streams GPU sensor readbacks into a 4-chunk spatial quadrant `bro.table` (`id`, `gx`, `gy`, `energy`, `vorticity`, `zone`).
   - Drives a live `ReactiveQuery` filtering hotspot cells (`energy > threshold`) so localized vortex activity dirties only touched chunks while untouched chunks are reused (`recomputedChunks` vs `reusedChunks` in `createLivingVitalsPanel`).
   - Captures `TableTimeline` checkpoints (`commitSnapshot`) with interactive scrubbing (`snapshotAt`) and cell-level diffs (`diff`), plus `.brotable` v3 `mmap` index verification.

## Run & Test

```bash
bro demos/kernel-graph-telemetry
bash scripts/validate.sh demos/kernel-graph-telemetry
bash scripts/validate.sh --eye demos/kernel-graph-telemetry
bash scripts/validate.sh --check demos/kernel-graph-telemetry
```
