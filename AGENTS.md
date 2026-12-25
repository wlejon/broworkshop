# AGENTS.md

Guidance for agents working in **broworkshop**: the showcase apps, games, demos, and tools for the [bro](https://github.com/wlejon/bro) runtime. Apps are plain HTML, CSS, and ES modules run directly by `bro` with zero native build step. Do not edit `../bro` or sibling engine repos from here.

## Layout

| Path | Contents |
|---|---|
| `apps/` | Apps for everyday use |
| `games/` | Games on `lib/arcade/` (`games/arcade-template/` is the starter) |
| `demos/` | Engine, graphics, physics, audio, and ML demos and labs |
| `tools/` | Editors and utilities |
| `ai/` | Agent and pipeline experiments |
| `templates/` | Copy-to-start skeletons (`kit-app/`, `worker-sim/`) |
| `lib/` | Shared toolkits (`kit/`, `arcade/`) and domain libraries ([`lib/README.md`](lib/README.md)) |
| `lib-tests/` | Unit test harness app for `lib/` |
| `launcher/` | App grid (`launcher/apps.json` lists every app on disk; `launcher/tests/` verifies it) |
| `scripts/validate.sh` | Boot-smoke, test, eye-audit, `bro.verify` MCTS audit, and `bronze check` runner |
| `scripts/judge-apps.sh` | Opens each app in turn and prints what is wrong to look at and to use, as a table ([`lib/judge-app`](lib/judge-app/README.md)) |
| `tests/` | `baseline.txt`, platform baselines, and `app-tags.txt` (`tests/out/` is gitignored scratch) |

An app is a folder containing `index.html` and `bro.json` (`{ "title", "width", "height", "lib": "../../lib", "permissions": [] }`). The engine mounts `/app` (the app folder) and `/lib` (`broworkshop/lib/`); load scripts via `<script type="module" src="/app/main.js">` and import from `"/lib/..."`.

## Permissions & Optional APIs

Declare the narrowest capability set an app needs in `bro.json`'s `"permissions"` array (`files`, `net`, `spawn`, `mic`, etc.; see `../bro/docs/apps.md`):

- Without `files`, an app writes only `bro.app.configDir`, `dataDir`, `cacheDir`, OS temp, and user-picked paths, never its own app folder. Under `$HOME`, reads are limited to those paths, `/app`, `/lib`, and model directories.
- `net` covers remote `fetch` / XHR / WebSocket / `net` / `http` and model downloads; local `/app` fetches need nothing.
- `spawn` covers `child_process`, `bro.app.spawn` / `open`, and `<terminal>`. `mic` covers `getUserMedia`, `bro.mic`, `bro.listen`, and `bro.kws.listen`.
- Optional capability packs, OS-gated namespaces, and GPU-gated namespaces report `.available === false` when absent or unsupported on the current machine. Always check `.available` and degrade cleanly.

## Building Apps

- **Tools, demos, labs, AI apps:** build on `lib/kit/` ([`lib/kit/README.md`](lib/kit/README.md)) starting from `templates/kit-app/` (or `templates/worker-sim/` for worker-offloaded sims).
- **Games:** build on `lib/arcade/` ([`lib/arcade/README.md`](lib/arcade/README.md)) starting from `games/arcade-template/`.
- **Models & weights:** prefer `bro.models` for managed downloads/cache, and `findWeights` / `requireWeights` from `lib/kit/weights.js` with repo-relative candidates (override root via `BRO_WEIGHTS`). Never hardcode absolute checkout paths.
- **3D & editors:** reuse `lib/kit/viewport3d.js`, `camera.js`, `math3d.js`, `history.js`, `project.js`, and `editor.js` instead of duplicating plumbing.

## Running & Validating

Windowed runs use a sibling `bro` build:
- Linux / macOS: `../bro/build-release/bro .` or `../bro/build-release/bro demos/dom-lab`
- Windows: `../bro/build/Release/bro.exe .` or `../bro/build/Release/bro.exe demos/dom-lab`

Headless validation auto-discovers the newest `../bro/build*/bro-headless` (or `Release/bro-headless.exe`); override with `BRO_HEADLESS` (and `BRONZE` for `--check`):

```bash
bash scripts/validate.sh                         # --smoke and --tests on all non-ML apps
bash scripts/validate.sh demos/dom-lab           # single app or glob ('demos/*-lab')
bash scripts/validate.sh --smoke --quick         # fast 20-frame boot smoke
bash scripts/validate.sh --tests lib-tests       # run test scripts only
bash scripts/validate.sh --eye demos/dom-lab     # assert bro.eye.audit().ok
bash scripts/validate.sh --verify [--quick] demos/dom-lab  # run bro.verify.run() 6-pillar MCTS verifier
bash scripts/validate.sh --check [--deterministic] demos/dom-lab   # run `bronze check`
bash scripts/validate.sh --ml demos/stt-lab      # include `ml`-tagged targets
bash scripts/validate.sh --net                   # include `net`-tagged targets
bash scripts/validate.sh --smoke --shots         # save tests/out/shots/*.png
bash scripts/validate.sh --regressions           # fail only on regressions vs baseline
bash scripts/validate.sh --write-baseline tests/baseline.txt
```

- Every run passes `--grant declared`. Test scripts live in `<app>/tests/test_*.js` (ES modules importing `/lib/kit/test.js`) and run with CWD = repo root. Tests whose own harness writes outside `/app` via `fs` use a `grant=files` tag in `tests/app-tags.txt` (harness `screenshot()` needs none).
- Tag new ML, network, or hardware-gated targets in `tests/app-tags.txt`.
- Verify UI changes visually with headless screenshots (`../bro/docs/headless.md`); `htmlayout` is not Chromium.

## Conventions

- **ES modules, no bundler, no Python.** Tooling is bash or JS run on `bro-headless`.
- **Keep files strictly under 1,000 lines.** Split large modules by responsibility.
- **Keep shared code minimal.** Promote helpers into `lib/kit/`, `lib/arcade/`, or top-level `lib/` only when multiple apps use them.
- **Showcase the engine honestly.** Report engine bugs upstream in `../bro` rather than papering over them with hacks.
- Leave local scratch state (`tools/mesh-viewer/.storage.json`, `tools/media-inspector/samples/`) untouched.
