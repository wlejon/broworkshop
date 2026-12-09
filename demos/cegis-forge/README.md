# CEGIS Forge — Neuro-Symbolic Function Synthesizer & SMT Validator

Showcases `bro.lm`'s in-process CDCL bitvector SMT solver (`BVSolver`) running on the same heap as JavaScript via `bro.lm.synthesizeVerifiedFunction`, `bro.lm.createVerifiedValidator`, and `bro.lm.solveWithProver`.

## Features

- **Tab 1 — Function Synthesis Arena**:
  - 6 curated 32-bit bitvector synthesis challenges (*Overflow-Safe Midpoint*, *Branchless `abs(x)`*, *Branchless `max(a, b)`*, *Clamp to `[0, 255]`*, *Isolate Lowest Set Bit*, *Armor Damage Floor*) plus a **Custom Spec** editor.
  - Starts from realistic buggy drafts (e.g. `(a + b) >> 1` int32 signed overflow) so `BVSolver` discovers concrete counterexamples round-by-round before proving the repaired function and issuing a deterministic 64-hex `certificateHash` and callable `result.fn(...)`.
  - High-DPI **Domain & Counterexample Proof Map** canvas plotting fault regions, red SMT counterexample pins, emerald verified space, and a live gold **Playground** probe crosshair.
- **Tab 2 — SMT Config Validator & Repair (`VerifiedValidator`)**:
  - Interactive *Starship Power & Thermal Budget* configurator (`reactor`, `shields`, `weapons`, `engines`, `coolant`) with 5 cross-field invariants.
  - Every slider displays live emerald feasible-range brackets computed via `validator.validDomainForField(partial, field)`.
  - 3 invalid LLM draft presets with violation badges, one-click **SMT Repair (`validator.repair`)**, **Objective Optimization (`bro.lm.solveWithProver`)**, and live **Constrained Decoding Grammar** probes (`validator.grammar()` & `fieldGrammar()`).

## Run & Validate

```bash
# Run interactively
../bro/build-release/bro demos/cegis-forge

# Validate smoke, tests, eye audit, and bronze check
bash scripts/validate.sh demos/cegis-forge
bash scripts/validate.sh --eye demos/cegis-forge
bash scripts/validate.sh --check demos/cegis-forge
```
