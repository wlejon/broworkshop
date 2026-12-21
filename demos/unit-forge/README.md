# Unit Forge: Neural RPG Combat Machine Architect & Balance Proving Ground

Empirical testbed for synthesizing player-designed RPG combat machines from free-form natural language into working, balanced, real-time compiled combat units.

## Architecture
- **Parts Catalog (`parts_catalog.js`):** 8 Chassis, 5 Locomotion drives, 6 Dual-Pool Flux/Heat Cores, 8 Primary Weapons, 10 Triggers, 9 Carriers, 8 Gates, 11 Effectors, 8 Secondaries, 6 Combat Doctrines, 20-point integer attribute budget, and a 12-unit Anchor Roster.
- **Brass SMT Coherence & MIR Compiler (`machine_compile.js`):** In-process `bro.lm.createVerifiedValidator` integer budget enforcement, 6-pathology equilibrium/coherence audit & repair, 48-float machine feature encoder, and loop-free topology-cached Flat-JS → Brass MIR slot circuit compiler.
- **Native Arena Simulation (`arena_sim.js`):** Deterministic 60 Hz arena over `bro.ai.game` (`NavGrid`, ORCA avoidance, `computeLeadAim`, `hasLineOfSight`), dual-pool Flux + Heat lockout physics, 1v1 duels with full behavioral telemetry, and a 4-stage PvE Dungeon Gauntlet.
- **NL Architect (`nl_architect.js`):** Distilled 4-layer pointer-copy `unit_architect+copy:4` Reflex sliver (`bro.lm.loadReflex`) vs zero-shot `Qwen3.5-0.8B` (`bro.lm.loadQwen35`) with cached `Grammar.jsonSchema`.
- **GPU Neural Surrogate Balancer (`balance_ecosystem.js`):** Trainable `MLP([144, 128, 64, 1])` via `/lib/bro-nn.js` over `bro.tensor` predicting antisymmetric pairwise win probabilities, paired with a bounded active governor (`alpha in [0.65, 1.45]`).
- **Articulated 3D Proving Ground (`machine_3d.js`, `main.js`):** Multi-node articulated 3D machines in `bro.scene` with distinct hull silhouettes, animated locomotion rigs, independently yawing weapon turrets with recoil, heat-reactive thermal vents, and Fresnel shield domes.

## Running the Full 5-Experiment Balance Suite
```bash
# Linux / macOS (Windows: ../bro/build/Release/bro-headless.exe)
../bro/build-release/bro-headless --grant files \
  demos/unit-forge demos/unit-forge/cli.js -- full-suite
```
Writes detailed empirical results to `tests/out/unit_forge_report.json`.
