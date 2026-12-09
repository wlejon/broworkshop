# Agent Studio — `<appview>` + `bro.eye` Live Agent Workbench

Interactive showcase of two signature `bro` superpowers working together:

1. **Isolated `<appview>` Compartments** — runs untrusted guest folder apps inline with their own identity, `bro.json` permissions, membrane-isolated `contentDocument === null`, `expose()` capability RPC (`bro.app.host.*`), inline `permissionrequest` interception, `apperror` / `unresponsive` / `terminated` containment, and 8 ms fiber time-slicing so a busy guest can never stall the host UI.
2. **Closed-Loop `bro.eye.audit()` Visual Self-Repair** — runs `bro.eye.audit()` inside the guest compartment to detect pixel-grounded contrast failures, overlapping elements, and clipped controls, overlays labeled bounding boxes directly on top of the live `<appview>`, applies deterministic CSS fixes to the editable guest in `bro.app.cacheDir`, reloads the compartment, shows the unified patch diff, and verifies that defects drop to `0` (`AUDIT PASS`).

## Built-In Scenarios

1. **Flawed Dashboard (`dashboard-buggy`)** — Contains 3 real `bro.eye`-detectable UI defects (low-contrast `#525866` text on `#2c303a`, overlapping `#live-badge` over `#header-title`, and a clipped `#cta-deploy` button inside a narrow `overflow: hidden` box). Click **Auto-Repair Defects (Closed Loop)** to patch, reload, re-audit, and confirm `100 / 100 AUDIT PASS`.
2. **Capability RPC (`capability-notes`)** — Declares `"permissions": ["files"]`. Invokes `bro.app.host.notify()` across the membrane and triggers an inline **Permission Gate** card (`Allow` / `Deny`) when attempting to read a host file outside its compartment.
3. **Fiber Stress (`fiber-stress`)** — Runs a heavy prime-sieve compute loop inside 8 ms fiber slices and throws uncaught exceptions (`apperror`) while the **60 FPS Host Pulse Oscillator** in the header stays smooth.

## Run & Test

```bash
# Launch interactive workbench
../bro/build-release/bro tools/agent-studio

# Run headless smoke, tests, bro.eye audit, and bronze check
bash scripts/validate.sh tools/agent-studio
bash scripts/validate.sh --eye tools/agent-studio
bash scripts/validate.sh --check tools/agent-studio
```
