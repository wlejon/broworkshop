# broworkshop

Showcase apps, games, demos, and starter templates for the [bro](https://github.com/wlejon/bro) runtime.

`bro` runs these app folders directly with no build step; the engine capabilities they exercise live in `bro` and its sibling libraries. See bro's [ecosystem index](https://github.com/wlejon/bro/blob/main/docs/ecosystem.md) for the full repo graph, and [helmapps](https://github.com/wlejon/helmapps) for the `helm` desktop's core apps.

## Running

With a sibling `bro` checkout built beside this repo (`../bro`, built per bro's `BUILDING.md`):

```bash
# Windows
../bro/build/Release/bro.exe .               # app launcher
../bro/build/Release/bro.exe games/snake     # launch a single app

# Linux / macOS
../bro/build/bro .
../bro/build/bro games/snake
```

## Validating

```bash
scripts/validate.sh                  # boot-smoke every app + run tests (no ML)
scripts/validate.sh --ml demos/stt-lab
scripts/validate.sh --help
```

Results are compared against [`tests/baseline.txt`](tests/baseline.txt) so regressions stand out from pre-existing failures. See [CLAUDE.md](CLAUDE.md) for runner flags, app tags, and platform baselines.

## Foundations

| Category | Toolkit | Starter Template |
|----------|---------|------------------|
| Tools, demos, labs, AI apps | [`lib/kit/`](lib/kit/README.md) | [`templates/kit-app/`](templates/kit-app/) |
| Games | [`lib/arcade/`](lib/arcade/README.md) | [`games/arcade-template/`](games/arcade-template/) |

- **Kit references:** `demos/stt-lab`, `demos/lm-playground`, `demos/spatial-hash`, `demos/lighting-demo`, `tools/shader-lab`.
- **Arcade references:** `games/snake`, `games/breakout`, `games/tumble` (3D).

## Adding an App

1. Copy a starter template from `templates/` or `games/arcade-template/`.
2. Configure `bro.json` with `{ "title", "width", "height", "lib": "../../lib", "permissions": [] }`.
3. Declare only needed capabilities (`files`, `net`, `spawn`, `mic`, etc.; see [bro permissions](https://github.com/wlejon/bro/blob/main/docs/apps.md#permissions)). Without `files`, writes are limited to `bro.app.dataDir`, `cacheDir`, `configDir`, temp, and user-picked paths.
4. Implement `index.html` and modules; add headless tests in `tests/test_*.js`.
5. Register the app in `launcher/apps.json`, and tag it `ml` in `tests/app-tags.txt` if it requires model weights.

## Layout

| Path | Contents |
|------|----------|
| `lib/` | Shared toolkits (`kit/`, `arcade/`) and domain modules ([`lib/README.md`](lib/README.md)) |
| `lib-tests/` | Unit tests for `lib/` |
| `games/` | Games built on `lib/arcade/` |
| `demos/` | Engine, ML, and graphics demos |
| `tools/` | Editors and utilities |
| `ai/` | Agent and pipeline experiments |
| `templates/` | App skeletons (`kit-app/`, `worker-sim/`) |
| `launcher/` | App grid (`apps.json` lists every app) |
| `scripts/` | Validation runner (`validate.sh`) |
| `tests/` | Validation baselines and app tags |
| `docs/` | Promotion candidates and formal verification reports |

## Documentation

- [CLAUDE.md](CLAUDE.md) — Architecture, permissions, testing conventions, and developer workflow.
- [lib/README.md](lib/README.md) — Shared libraries index (`lib/kit/`, `lib/arcade/`, domain modules).
- [docs/promotion-candidates.md](docs/promotion-candidates.md) — Workshop code slated for promotion into `bro`.
- [docs/formal_discovery_report.md](docs/formal_discovery_report.md) — Bronze static prover audit report across the ecosystem.

## License

MIT License. See [LICENSE](LICENSE) for details.
