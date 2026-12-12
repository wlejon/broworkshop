# RuneSiege — Modular Part Forge & PvE MOBA Dungeon

Playable prototype of the two-loop overlapping RPG Character Part Forge + PvE MOBA Siege Dungeon built on `bro`:

- **Compositional RPG Parts (`parts.js`)**: Body Chassis, Resource Cores, Trigger Sensors (`cast_active`, `on_basic_hit`, `on_kill`, `on_damaged`, `aura_pulse`), Spatial Carriers (`bolt_volley`, `tri_shard`, `arc_mortar`, `ground_zone`, `phase_dash`, `chain_beam`, `auto_turret`), Signal Modifiers, Payload Effectors, Open-Vocabulary Status Tags, and hierarchical Sub-Part Contracts (`compileSubPartContract`).
- **Zero-Interpreter Part-Graph → JS → Brass SSA MIR Compiler & SMT Verifier (`compiler.js`)**: Topologically compiles character Part assemblies directly into flat allocation-free JS functions JIT-compiled by `bronze`/`brass`, verified and auto-repaired by `bro.lm.createVerifiedValidator` (`brass::verify::BVContext`) and `bro.prove`.
- **Direct-Part `LMReflexModel` + `LMReflexTrainer` (`reflex_forge.js`)**: Standalone cache-resident Reflex micro-model (`withCopyHead` + `withCopyNext`) trained directly on Part tuples (no intermediate text DSL), decoding natural-language intent under `Grammar` + mid-generation Brass SMT masking, supporting live GPU DAgger teaching (`trainStep` + `syncToModel`), and running the PvE Citadel Wave Quartermaster (`scoreCandidates` + `filterCandidates`).
- **PvE MOBA Siege Dungeon (`sim.js` + `scene_view.js`)**: Twin siege lanes, Bastion Towers, Central Jungle Rune Guardians dropping Relic Part Assemblies, Sanctuary & Citadel Cores on `bro.ai.game` (`NavGrid` A* + 60 Hz ORCA local avoidance).

## Run & Validate

```bash
../bro/build-release/bro games/runesiege
bash scripts/validate.sh games/runesiege
bash scripts/validate.sh --eye games/runesiege
bash scripts/validate.sh --check games/runesiege
```
