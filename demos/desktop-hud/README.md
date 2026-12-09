# Desktop HUD — Click-Through Glass Companion & Hit-Region Lab

Interactive showcase of `bro.window.transparent` and `bro.window.clickThrough` — automatic CSS hit-test input masking on transparent always-on-top desktop windows (`hit_region.cpp`).

Every pixel outside the floating Glass Companion Islands lands on `<html>`/`<body>` (all background and X-Ray canvases use `pointer-events: none`), so `bro` automatically derives the exact OS input region (Wayland `wl_surface.set_input_region`, X11 XShape, macOS `ignoresMouseEvents`, Windows `WS_EX_TRANSPARENT`) directly from CSS layout with zero native glue.

## Glass Companion Islands

1. **Engine Pulse (`#pulse-island`)** — Draggable live FPS readout, frame pacing jitter, and 60-frame timing sparkline canvas.
2. **Quick-Pod (`#quickpod-island`)** — Expandable companion drawer with Pomodoro countdown timer, ambient Web Audio (`AudioContext`) synth chimes (`432 Hz`, `528 Hz`, `660 Hz`), and quick note scratchpad. Expanding or collapsing dynamically reshapes the live CSS hit-region footprint.
3. **Click-Through Control Dock (`#control-dock`)** — Live toggles for `bro.window.clickThrough`, `bro.window.alwaysOnTop`, **X-Ray Hit Regions**, and **Simulated Desktop Backdrop** (off by default, so the real desktop shows through the glass; turn it on to try pass-through clicks against a mock desktop, as the headless test does), snap layout presets (*HUD Corners*, *Corner Pills*, *Docked Strip*), and real-time coverage + pointer-probe telemetry.

## Run & Test

```bash
# Launch transparent glass companion HUD
../bro/build-release/bro demos/desktop-hud

# Run headless smoke, tests, bro.eye audit, and bronze check
bash scripts/validate.sh demos/desktop-hud
bash scripts/validate.sh --eye demos/desktop-hud
bash scripts/validate.sh --check demos/desktop-hud
```
