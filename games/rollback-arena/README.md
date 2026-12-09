# Rollback Arena

Compiler-Verified 3D Physics Rollback Duel built on `bro` (`bronze check --deterministic` + `bro.dynamics` Box3D rigid-body physics + `bro.scene` 3D PBR + `createRollbackNetplay`).

## Highlights

- **Compiler-Verified Deterministic Simulation (`sim.js`)**: Passes `bronze check --deterministic games/rollback-arena/sim.js` with **0 lockstep hazards**. Pure integer bitmask inputs, fixed 60 Hz Box3D `world.step(1/60, 4)`, and exact 512-byte `Float32Array` binary snapshots.
- **Playable 3D Hover-Striker Arena**: Two heavy 3D hover-strikers (Cyan P1 vs Coral P2) and 6 dynamic physics crates on a suspended octagonal platform. First to 3 knockouts wins!
  - `WASD` / `Arrows`: Hover thrust
  - `Space`: Turbo-Ram impulse burst
  - `E`: Radial Shockwave push
  - Playable **1P vs Deterministic Bot** or **Local 2P**
- **Live Dual-Peer Rollback & Network Impairment HUD**:
  - Peer A and Peer B run as two separate `RollbackSession` instances with independent Box3D worlds over a simulated network pipe.
  - Adjust **Latency (0–160 ms)** and **Jitter (0–40 ms)** live.
  - Press **`L`** (*Inject 8-Frame Lag Spike*) to trigger visible magenta rollback & re-simulation bursts on the **64-Frame Rollback Ring Timeline Canvas**.
  - Press **`T`** (*Tamper Peer State*) to corrupt Peer A's state and trigger the live **DESYNC DETECTED** FNV-1a checksum alarm, with one-click **Resync (`R`)**.

## Run & Validate

```bash
bro games/rollback-arena
bash scripts/validate.sh games/rollback-arena
bash scripts/validate.sh --eye games/rollback-arena
bash scripts/validate.sh --check games/rollback-arena
../bro/build-release/bronze check --deterministic games/rollback-arena/sim.js
```
