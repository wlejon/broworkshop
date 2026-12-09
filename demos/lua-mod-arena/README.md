# Lua Mod Arena — One-Heap Lua 5.4 + JS Live Modding Arena

Showcases `bro.lua` (`brasslua` Lua 5.4 JIT + `brass::gc::Fiber` coroutines sharing `brass::gc::Heap` directly with JavaScript).

## Features

- **Zero-Copy Shared-Heap Simulation**: JavaScript creates a live `arena` state object (`48` drones, `14` crystals, `16` pooled hazards, and a Coroutine Boss) and binds it into Lua via `bro.lua.setGlobal('arena', arena)`. Every frame, Lua reads and mutates entity velocities, roles, targets, boss phase, and shockwaves directly in place on the shared GC heap with zero JSON serialization.
- **4 Live Lua 5.4 Cartridges (`/app/mods/`)**:
  - `coroutine_boss.lua` — 5-phase Lua 5.4 `coroutine.create` / `coroutine.yield` boss (`patrol -> telegraph -> dash -> spiral_burst -> recharge`) + escort swarm coroutine.
  - `harvester_flock.lua` — Boids flocking (separation, alignment, cohesion) + crystal harvesting.
  - `orbital_shield.lua` — 3 counter-rotating geometric shield rings + synchronized counter-pulse waves.
  - `chaos_mutator.lua` — Dual rotating gravity wells + alternating vortex pull & burst slingshots.
- **Live Hot-Apply Editor (`Ctrl+Enter`)**: Compiles via `bro.lua.eval(code, { tier, sourceName })` and swaps behaviors mid-frame without resetting the arena. Syntax or runtime Lua errors appear cleanly in an inline error banner while the previous working mod keeps running.
- **Execution Tier Telemetry & Benchmark**: Toggle Brass `ExecutionTier` (`auto`, `baseline`, `interp`) live and run the **100-Tick Tier Benchmark** comparing `auto` vs `baseline` vs `interp` side-by-side.

## Run & Validate

```bash
# Run interactively
../bro/build-release/bro demos/lua-mod-arena

# Validate smoke, tests, eye audit, and bronze check
bash scripts/validate.sh demos/lua-mod-arena
bash scripts/validate.sh --eye demos/lua-mod-arena
bash scripts/validate.sh --check demos/lua-mod-arena
```
