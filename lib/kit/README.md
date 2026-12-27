# lib/kit: the toolkit for tools, demos, labs and ai apps

Games use [`lib/arcade/`](../arcade/README.md). Everything else builds on the kit:
one stylesheet for the dark lab look and the standard layout, a handful of
small ES modules for the things every app was hand-rolling, and helpers for
headless tests. No bundler, no framework; pages stay static HTML.

Start from [`templates/kit-app/`](../../templates/kit-app/) (copy the folder),
or [`templates/worker-sim/`](../../templates/worker-sim/) when the work runs
on a worker thread (the same layout plus a `worker-rpc.js` worker streaming
transferred buffers).
Ported examples: `demos/stt-lab` and `demos/lm-playground` (ML labs),
`demos/spatial-hash` (canvas demo), `demos/lighting-demo` (3D viewport),
`tools/shader-lab` (tool).

Widgets take "a selector or an element already in the page" (resolved with
`$`, which throws on a miss) and return a small handle; none owns layout.

**Core** (`index.js` re-exports `app`, `dom`, `ui`, `params`, `prefs`, `weights`, and `look`; import `gauges`, `evidence`, `worker-rpc`, `test`, `motion`, `motion-sheet`, and `sway` directly)

| File | What |
|------|------|
| `kit.css` | design tokens, base controls, layout + component classes (CSS reference below) |
| `index.js` | one import line for app, dom, ui, params, prefs, weights, look |
| `app.js` | `boot()`: menu bar (`../system-menu.js`), status line, error display |
| `dom.js` | `$` (selector or element), `$$`, `h` element builder, `ids`, `clear`, `trackDrag(onMove, onUp)`, `asButton(el, { role, name })` (a row or picture that is pressed gets Tab, Enter and Space), `rowKeys(root, sel, { role, across })` (the same for a list whose rows are drawn anew: one Tab stop, arrows from row to row); formatters `fmtBytes`, `fmtMs`, `fmtClock` (m:ss.s), `clock` (hh:mm:ss) |
| `ui.js` | status line, progress, log, stats, `readout` rows, fps, toggle, segmented, tabs, frame loop, `fixedStep(h)` accumulator, `foldPanels()` |
| `gauges.js` | live values: `levelMeter` (`.k-meter` bar), `historyPlot` (scrolling line plot), `fitCanvas` (HiDPI canvas sizing every canvas widget uses) |
| `evidence.js` | an engine's answer beside what the page checked itself (solver-lab, superopt-lab): `verdict` (`.k-verdict`), `checks` (`.k-checks` ✓/✗/• list, `set` returns the pass tally), `legend`, `presetPicker` (chips), `kitColors()` (the tokens for canvas drawing), `alpha(hex, a)` |
| `params.js` | controls bound to values / objects (`bindControl`, `params`, `logMap`) |
| `float.js`, `float.css` | what comes up over a page: `menu(anchor, entries)` (an entry with `more` opens to others), `ask(title, fields)` dialogs, `form(title, action, rows, make)` for a dialog of an app's own controls, `swatches`, `placeNear(el, rect)`, `pointAt(x, y)` |
| `names.js`, `float.css` | a field to choose in by name with what is found under it: `nameField({ title, find, take, none })`, `offerNames(input, …)` for an input that is there already |
| `words.js` | `wordsBox(input, { suggest, run })`: a box that takes a sentence and shows what can be said while it has the focus; styles in `float.css` |
| `plainly.js` | what such sentences have in common: politeness taken off (`plainly`), numbers in words (`numbered`), inches, pounds, cups and °F (`metric`), "on Monday" and "3 days ago" (`dayed`), "it" (`meaning`), one letter wrong (`mended`), `heard` which reads a sentence with all that, and the refusal `Lost`; no DOM |
| `prefs.js` | `prefStore(key, defaults)`: one localStorage JSON record with `set` / `snapshot` / `restore` |
| `weights.js` | model weight resolution (`BRO_WEIGHTS`, sibling repos, model cache) alongside `bro.models`; no DOM, works in workers |
| `worker-rpc.js` | request/response over a module worker: `workerClient(url)` (page) + `serveWorker(handlers)` / `emit` (worker) |
| `test.js` | headless test helpers (assert, wait, click, type, screenshot, weights skip) |
| `look.js` | headless look capture, image diffing, crop sheets, and in-process A/B GPU timing harness (`captureViews`, `compareLookSets`, `abMeasure`) |
| `motion.js` | headless frame-pair optical-flow motion oracle (`MotionRun`) for analysing rendered motion |
| `motion-sheet.js` | motion oracle sheet rendering, overview maps, timelines, and slit-scan pages |
| `steps.js` | long work in steps with the window drawn in between, so that an app is watched, and used, as it is made: `steps()`, `whole()` |
| `sway.js` | ground-truth vegetation wind/sway evaluator matching `bro.scene`'s GPU wind field and foliage pose |

**3D, physics, animation**

| File | What |
|------|------|
| `camera.js` | `Camera`: orbit and fly camera math (quaternion, gimbal-free) → `scene.setCamera` options |
| `math3d.js` | quaternion / vector helpers: `q`, `v3`, `QI` ({x,y,z,w} objects), `quatFromEuler`, `quatMul`, `quatYTo` ([x,y,z,w] arrays, for nodes and `bro.dynamics`), `toArr` |
| `viewport3d.js` | `sceneViewport`: `bro.scene` canvas + orbit camera + standard mouse controls, `ray(px, py)` / `toScreen(world)`; `orbitControls`, `orbitRotation`, `screenRay`, `worldToScreen`, `localPoint`; re-exports `Camera` |
| `mesh-file.js` | `loadIntoScene(scene, path)`: a glTF / OBJ / PLY / STL file as scene nodes with its materials, and its bounds; `disposeLoaded`, `readMeshFile`, `boundsOf` |
| `flycam.js` | free-fly camera (WASD / Space / C / Shift, drag- or pointer-lock look, optional roll, ground clearance) for terrain-scale scenes |
| `sky.js` | HDRI sky (`skyEnvironment`; fetch HDRIs via `hdri/download.sh`), sun direction + sliders (`sunControls`), a time-of-day rig (`daylight`) |
| `dynamics3d.js` | a `bro.dynamics` world in a scene: body + mesh pairs, `applyMoved`, `structureView`, `rod`, `pickRay` / `raycast` / `raycastLatest`, `createStepPacer` |
| `skeletal.js` | clip authoring for skinned meshes: bone frames, keyframe compile, bone overlay |
| `humanoid.js` | a humanoid clip library (idle/walk/run/crouch/...) + the autoRig bone map |
| `nav3d.js` | `bro.ai.game` navmesh labs: slab/ramp levels, walkable overlays, route ribbons, markers, capsule agents, waypoint walking, link beads, surface picking |

**Editors**

| File | What |
|------|------|
| `history.js` | `History`: undo/redo command stack (do / record / transaction / coalesce / snapshot / marks) |
| `project.js` | `Project`: directory-bundle save/load with schema migrations, dirty tracking from a `History`, autosave |
| `editor.js` | `toolbox` (one current tool, `[data-tool]` buttons) + `documentCommands` (undo / redo / new / open / save + shortcuts + File menu) |
| `nodegraph.js` | node graphs (no DOM): `NodeTypes` registry, `Graph` (cycle-checked, topo order, stable-id serialize), `graphEdits(graph, history)`, `Runner` |
| `nodegraph-view.js` + `nodegraph.css` | the canvas for a `Graph`: DOM cards, port wiring, pan/zoom, `nodePalette` sidebar |
| `text.js` | `bro.text` from JS: UTF-16 ↔ UTF-8 offsets, caret stops, cluster maps (data + drawn on a canvas) |

**Audio, speech, ML**

| File | What |
|------|------|
| `audio.js` | PCM plumbing (no DOM): shared `AudioContext`, decode/resample/concat/gain/peak/dB, `clipPlayer`, `saveWav`, `micRecorder`, `signal` test-audio generators |
| `audio-ui.js` | audio widgets: `peakScope`, `oscilloscope`, `waveView` (trim), `pitchColor`, `sourcePicker` (bro.listen sources), `transport`, `mixerStrips` |
| `speech.js` + `speech.css` | the speech labs' shared view: `clipInput`, `liveInput`, `transcriptView`, `timelineView`, `tokenTable`, `speakerView`, `diarFrames` |
| `ml.js` | ML lab pieces: `deviceBadge` (device / load state chip), `modelRow` (weights field prefilled from weights.js + Load), `pickFolder` / `pickFile` / `pickSaveFile`, `appPath`, `imageDataFromFile`, `canvasFromFile`, `baseName` |
| `kokoro.js` | find and load Kokoro-82M (`bro.tts`) with its G2P assets |
| `imagegen.js` | `bro.diffusion` lab pieces: model picker, prompt + settings panel, run bar, step-wise `runGeneration` with cancel, `imageView`, gallery `imageStrip`, `wordAxes` |
| `imagegen-worker.js` | worker half of imagegen: `loadFamily`, `stepHandlers` (prime / step / reset / search / remove), `wordAxis` |

**Agents**

| File | What |
|------|------|
| `agent.js` | tool-calling agent loop (pi-agent-core's event protocol): `createAgent({ stream, tools, systemPrompt, onEvent, approve })`, `textResult` / `errorResult`, `checkArgs` |
| `agent-tools.js` | agent tools: `codingTools(cwd)` (read/write/edit_file, list_dir, bash, eval_js), `lookTool(fn)` |
| `agent-llm.js` | providers: `brolmStream` (Qwen3 / Qwen3.5 through `bro.lm`, Hermes `<tool_call>` + `<think>` parsing) and `openrouterStream` (native tool calls, via `../openrouter.js`) |
| `agent-qwen4.js` | Qwen4 conversation format and provider (`qwen4Stream`, `renderQwen4`, `encodeQwen4`, `createQwen4Parser`) over `bro.lm` |
| `agent-backend.js` | backend picker toolbar row (OpenRouter key + models, or a local model path + Load), persisted in a prefStore |
| `chat-view.js` + `chat.css` | agent transcript: markdown bubbles (`../markdown.js`), thinking folds, tool cards with diffs (`../linediff.js`), approvals, `contextMeter`, `chatSession` |

## Page skeleton

```html
<link rel="stylesheet" href="/lib/kit/kit.css">
<body class="k-app">
  <header class="k-header"><h1>Title</h1><span class="k-sub">what it shows</span></header>
  <div class="k-toolbar">
    <button id="run" class="primary">Run</button>
    <label class="k-field">speed <input type="range" id="speed" min="0" max="4" step="0.1" value="1"><span class="k-val" id="speedVal"></span></label>
  </div>
  <div class="k-body">
    <aside class="k-side"><div class="k-panel"><h2>Params</h2><div id="params"></div></div></aside>
    <main class="k-main"><div class="k-viewport"><canvas id="view"></canvas></div></main>
  </div>
  <footer class="k-statusbar"><span id="status"></span><span class="k-stats" id="stats"></span></footer>
  <script type="module" src="/app/main.js"></script>
</body>
```

Every region is optional. `.k-side.right` is a right-hand panel; `.k-main.pad`
is a padded scrolling content column; `.k-toolbar.bare` drops the divider.
For a full-window 3D canvas use `<canvas>` + a floating `.k-hud` panel
(`demos/lighting-demo`).

### CSS reference

- **Tokens** (`:root`, override in app CSS): `--k-bg --k-surface --k-input
  --k-border --k-border-hi --k-edge --k-text --k-muted --k-dim --k-value --k-btn
  --k-btn-hover --k-on --k-on-border --k-on-text --k-accent --k-ok --k-warn
  --k-err --k-font --k-font-ui --k-size --k-radius --k-gap --k-pad --k-side-w`.
  Text (`--k-dim` too) has 4.5 to 1 against every surface, `--k-edge`, the edge
  of a field, 3 to 1; another theme's values are chosen to have as much.
- **Controls:** bare `button input select textarea` are styled.
  `button.primary`, `.active` (toggled on), `.danger`, `.small`. What the
  keyboard is on has an outline in `--k-accent`; an app that takes it from
  something puts another sign in its place.
- **Apps for people:** `<body class="k-app k-people">` has reading type, quiet
  header buttons with one `.main`, dialogs and menus (`float.css`) in the same
  colours, and no File/Debug menu unless `boot({ menu })` asks for one.
- **Layout:** `k-app k-header k-sub k-spacer k-toolbar k-body k-side k-main
  k-viewport k-hud k-statusbar`.
- **Grouping:** `k-row` (wrapping flex row; `.k-nowrap`), `k-col`, `k-stack`
  (caption over a full-width control), `k-grid2` (two columns), `k-panel`
  (card; `h2` is its caption; `.fold` via `foldPanels()`), `k-sep`
  (vertical divider), `k-grow`.
- **Components:** `k-field` (label + control + `k-val` readout), `k-chip`
  (`.on`), `k-badge` (small status tag; `.ok .warn .err`), `k-cap` (small
  uppercase caption; a `button.k-link` in it is a text action pushed right),
  `k-progress`, `k-log`, `k-stats`, `k-tabs`, `k-meter` (`levelMeter`),
  `k-strip` (`mixerStrips`), `k-box` (bordered output area), `k-kv`
  (label/value rows built by `readout()`; a row's `.on` turns it green),
  `k-note` (explanatory prose; `.warn` for a caveat), `k-hint` (a centred
  note over an empty `.k-viewport`), `k-gallery` of `k-thumb`s (clickable
  thumbnails; `.active`). Component sheets: `chat.css`, `speech.css`,
  `nodegraph.css`; the imagegen panel classes sit at the end of `kit.css`.
- **Evidence** (`evidence.js`): `k-verdict` (badge + the answer's one
  line), `k-checks` (the page's own checks: ✓ / ✗ / • rows with a dim
  detail line), `k-legend` (a stage caption's swatches; `i.line`, `i.ring`).
- **Dashboards:** `k-deck` inside a `k-main.pad` wraps fixed-width
  `k-panel`s (`--k-card-w`, default 560px; `.wide` spans two); `h3` inside a
  panel is a section heading (window-lab).
- **Text:** `.ok .warn .err .dim`, `k-caption` (a section caption in a
  `.k-main.pad` column, with an optional `span.dim` hint). `[hidden]` always hides.

## Modules

```js
import { boot, $, h, ids, statusLine, logView, stats, fpsMeter, toggleButton,
         tabs, frameLoop, progressBar, params, bindControl, prefStore,
         findWeights, requireWeights, weightPath } from "/lib/kit/index.js";
```

**app.js**: `boot({ menu, status = '#status', catchErrors = true })` installs
the menu bar (`menu` is the `installSystemMenu` options, `false` for none),
wraps `#status` in a `statusLine`, and routes uncaught errors and unhandled
rejections into it (they still reach the engine log and fail headless runs).
Returns `{ status }`.

**dom.js**: `$(sel)` throws on a miss and passes an element through;
`$$(sel)` returns an array;
`h('button.small#go', { onclick, title, dataset, style }, ...children)`;
`ids('status', 'model-path')` → `{ status, modelPath }`; `clear(el)`;
`fmtBytes`, `fmtMs`, `fmtClock(sec, digits)`, `clock`.

**ui.js** (each takes a selector or element already in the page):
- `statusLine(el)` → `set(text, kind)`, `ok`, `warn`, `busy`, `error(errOrText)`
- `progressBar(el)` → `set(0..1)`
- `logView(el, { max, newestFirst, time })` → `add(textOrNode, kind)`, `clear()`
- `stats(el, { key: 'label' })` → `set(key, v)` / `set({...})`; without labels
  it writes to existing `[data-stat=key]` or `#key` elements
- `readout(el, labels)`: `.k-kv` label/value rows built once (labels: an
  object, or an array keyed by index) → `set(key, v, on?)` / `set({...})`
  (writes only changed text; `on` toggles the row's `.on`), `get(key)`,
  `row(key)`, `keys`
- `fpsMeter()` → `tick()` once a frame returns fps
- `toggleButton(el, { on, labels: [off, on], onChange })` → `on`, `toggle()`
- `tabs(bar, { onChange })`: `[data-tab=x]` buttons show `[data-pane=x]`
- `found({ what, detail, value, badge, tone, why, go })`: a finding as a row,
  what it is about with an amount and a badge (`ok warn err`), leading to `go`;
  `why` is the whole sentence, shown when one points at it
- `segmented(el, options, { value, onChange, small = true, title })`: a row
  of exclusive buttons (options: values, `[value, label]` pairs or
  `{ value: label }`); the chosen one is `.active`, each has `data-value`.
  Handle: `value` (get/set; setting does not fire onChange), `buttons`
- `frameLoop(fn(dt, t))` → `pause() resume() step() stop() running`

**params.js**
- `bindControl(input, { out, fmt, onChange, map, reset })` wires one existing control:
  typed values (number / boolean / string), a formatted readout, `input`
  events for ranges and text, `change` for the rest. `map: { to, from }`
  maps a numeric control's position to its value (`logMap(min, max)` gives
  a log slider running 0..1000); right-clicking restores `reset` and fires
  onChange.
- `params(container, state, spec, { onChange(key, value, state) })` builds
  labelled rows for `state`'s fields. Spec entries: `{ min, max, step }` →
  slider, `{ options }` (array, `[value, label]` pairs, or object) → select,
  boolean value → checkbox, `{ type: 'number' | 'text' | 'color' }` (color
  rows show the hex beside the swatch), plus `label`,
  `fmt`, `hint`, `log: true` (log slider over min..max) and `reset`
  (right-click value). Returns `{ set(key, v, silent), refresh(), rows }`.

**weights.js** (alongside `bro.models`): never hardcode absolute checkout paths. Use `bro.models` for managed model downloads and cache lookup, or resolve local weights with candidates relative to the weights root (the directory holding the `bro*` sibling repos):

```js
const dir = findWeights(['brolm/weights/Qwen3.5-0.8B'], { probe: 'config.json' });
if (!dir) status.error(missingWeights('Qwen3.5-0.8B', ['brolm/weights/Qwen3.5-0.8B']));
```

Root = `$BRO_WEIGHTS`, else the nearest ancestor of the app dir holding a
sibling (`brolm`, `brosoundml`, `brodiffusion`, `brovisionml`,
`brosoundml-data`), else the parent of the broworkshop checkout. Relative
candidates are also tried under the model cache (`$BRO_MODELS_DIR`, else
`<user data>/bro/models`). Results are absolute (native loaders resolve
relative paths against the process CWD, brokit's fs against the app dir).
`requireWeights(what, candidates)` throws the "not found" message;
`weightPath(rel)` resolves without checking. No DOM use: works in workers
and test scripts.

**viewport3d.js**:
`sceneViewport(canvas, { orbit: { target, dist, fov, near, far }, controls })`
returns `{ canvas, scene, cam, controls, onFrame(fn), onView(fn),
reframe(pivot, dist, { yaw, pitch }?), ray(px, py), toScreen(world) }` and
pushes the camera every frame; `ray(px, py)` is the engine's
`scene.unprojectLocal` at a canvas-local pixel of the current view and
`toScreen([x, y, z])` its inverse (`scene.projectLocal`)
(`{ x, y, depth, behind }`, canvas-local; tests add the canvas rect to click
a 3D object); `localPoint(canvas, ev)` gives an event's canvas-local pixel;
`onView(fn)` may adjust the `setCamera` options before each push (camera
shake). `orbitRotation(yaw, pitch)` builds an `orbit.rot`. `orbitControls(canvas, cam, { minDist, maxDist,
zoomRate, orbitButton = 2, panButton = 1, pointerLock, onChange, accept })` alone
wires the standard input: right-drag orbit, middle-drag pan (pointer-locked),
wheel zoom; left button stays free for picking; `accept(e)` returning false
leaves a press to the app. Picking math, on the `scene.setCamera` options
(`Camera.orbitViewOpts(cam, canvas)`) and the canvas CSS size:
`screenRay(view, w, h, px, py)` → `{ origin, dir }` and
`worldToScreen(world, view, w, h)` → `{ x, y, depth, behind }`. Camera math
is `camera.js` (`Camera.createOrbit / orbitLook / orbitPan / orbitViewOpts`,
`createFly / flyLook / flyIntegrate / flyViewOpts`, ...), re-exported here.

**flycam.js**: `flyCamera(canvas, { pos, yaw, pitch, speed, boost, lookSpeed,
look: 'drag' | 'lock', lookButton = 2, roll, worldUp, ground(x, z), clearance,
fov, near, far })` → `{ cam, keys, update(dt), pose({ pos, yaw, pitch }),
forward(), locked, altitude, groundHeight, opts, dispose() }`. Call
`scene.setCamera(fly.update(dt))` each frame; `opts` is live (bind speed / fov
sliders to it). Yaw 0 looks down -Z. `look: 'drag'` holds the right button to
look and leaves the left to the app; `'lock'` captures the pointer on click.
Used by demos/terrain.

**sky.js**: `skyEnvironment(scene, { hdri, intensity, rotation })` loads one
of `HDRIS` (falls back to flat ambient); `sunDirection(elevationDeg,
headingDeg)`; `sunControls(container, sunLight, { elevation, heading,
intensity })` builds the three sliders. `daylight(scene, { order, cascades,
atlas, pcf, fireflies, onChange })` owns sun + fill + fog + HDRI per preset
(`DAYLIGHT`) → `{ apply(key), update(dt), setScale(s), current, presets,
order, emissiveGain, sun }`; call `update(dt)` each frame (night fireflies)
and `setScale` with the scene's size so fog and shadows fit. Used by
demos/plant-recipes and demos/flora-lab.

**dynamics3d.js**: a `bro.dynamics` world (`docs/dynamics-api.js`) in a
`bro.scene`. A body spec is what `World.addBox` / `addSphere` / `addCapsule` /
`addCylinder` take, plus `shape` naming which:
- `addBody(world, scene, spec, look)` → `{ body, node }` (a mesh built from
  the same shape, or `look.mesh(scene)`); `addStatic` → `{ body, mesh }`;
  `createBody(world, spec)`; `shapeMesh(scene, spec, look)`.
- `applyMoved(world, nodes)`: after a step, puts the nodes of the bodies it
  moved (a Map from body to node) where their bodies are.
- `rod(scene, color, opts)` → `{ set(a, b), visible, destroy() }`: a
  cylinder spanning two points (cables, normals, tethers).
- `structureView(scene, structure, { color(member, cell) })` →
  `{ node, update(), hide(cells), destroy() }`: a `World.addStructure`
  structure as one instanced box a cell; `update()` after each step puts the
  loose cells on their bodies and takes the crushed ones away
  (`demos/wrecking-lab`).
- `pickRay(vp, lx, ly)` (a sceneViewport + canvas-local pixel, e.g. from
  `localPoint`) → `{ origin, dir }`; `raycast(world, ray, maxDist, mask)` →
  the nearest hit plus the ray; `raycastLatest(world, ray, maxDist, mask)`
  reads the published snapshot without blocking while `stepAsync` is in flight.
- `createStepPacer(world, { budgetMs = 2 })` → `{ frame(), ready(), stepMs }`:
  for steps run on the world's thread (`World.stepAsync`), `ready()` before
  beginning one is true when the last is done or waiting for it fits the
  frame's budget, else false (the step is left for a later frame): a world too
  heavy to keep up runs slower than the clock instead of stalling the frames.

**math3d.js**: `q` ({x,y,z,w}: `mul conj axis rot angle slerp yaw`), `v3`
({x,y,z}: `add sub scale lerp len dist`), `QI`, `toArr`; array quaternions
for nodes and bromesh: `quatFromEuler(x, y, z)`, `quatMul(a, b)`,
`quatYTo(dx, dy, dz)` (+Y onto a direction: cylinders, rods).

**skeletal.js**: authoring clips for `createSkinnedMesh` / the animation
player (`docs/animation-api.js`, `docs/rigging-api.js`) without per-rig code:
- `boneFrames(skeleton, { map, rest })` resolves logical bone names
  (`hips`, `upperArmL`, ...) to the skeleton's indices and rest rotations.
- `compileClip(def, frames, { lenient })` turns a clip def (`{ name,
  duration, tracks: [{ bone, property: 'rotation'|'translation'|'scale',
  keys: [{ time, euler | value }] }] }`) into a bromesh Animation, rotations
  composed onto each bone's rest pose; unknown bones throw unless `lenient`.
  `sampleTracks(duration, { bone: { rot(p), pos(p) } }, steps)` samples
  curves of the phase `p` into such tracks.
- `boneOverlay(scene, node, parents)` → `{ setEnabled(on), update(), enabled }`:
  joint spheres + links that follow the skinned node's live pose;
  `skeletonParents(skeleton)` gives `parents`.

**humanoid.js**: `humanoidClipDefs()` (14 clips: idle, walk, run,
walkBack, walkStrafeL/R, crouchIdle, crouchWalk, wave, point, nod, jump,
root-motion walkRM/runRM), `compileClips(defs, frames,
{ only })` → `{ name: clip }`, `HUMANOID_BONES` (the logical names), and
`AUTORIG_HUMANOID` (`{ map, rest }` for the 22-bone `Rig.autoRig` humanoid).
Used by demos/anim-lab.

**history.js**: `new History({ limit, onChange })`: `do(label, doFn,
undoFn)`, `record(...)` (already applied), `transaction(label, fn)` /
`begin` / `end` / `abort`, `coalesce(pred)` / `endCoalesce()` (a drag is one
entry), `snapshot(label, get, set, mutation)`, `wrap(obj, prop)`, `mark` /
`rewindTo`, `undo` / `redo` / `canUndo` / `canRedo` / `entries()`; events
`change record undo redo`.

**project.js**: `new Project({ app, schema, serialize, deserialize, onNew,
history, migrations, promptDirty, fileExt })`: a `name.bro/project.json`
bundle; `save` / `saveAs` / `saveTo(dir)` (tmp-then-rename), `open` /
`openPath(dir)` (checks the app id, runs migrations, clears history), `new`,
`autosaveEvery(ms)`, `isDirty` (set by history records); events `dirty
saved loaded new change`. Used by scene-editor, tile-editor, node-forge,
synth.

**editor.js**: plumbing for document editors (`tools/scene-editor`):
- `toolbox({ tools, initial, buttons, onChange })`: named tools, one
  current, synced to `[data-tool]` buttons. A tool is any object; the toolbox
  uses its optional `activate() deactivate() busy() cancel()`. Returns
  `{ name, tool, get(n), names, set(n), busy(), cancelAll() }`; `set` cancels
  in-progress gestures first.
- `documentCommands({ history, project, canRun, after, undoButton, redoButton })`:
  undo / redo / new / open / save / save-as for a `History` and a
  `Project`, with Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y /
  Ctrl+S / Ctrl+Shift+S / Ctrl+O / Ctrl+N (ignored while typing in a field)
  and undo/redo buttons that enable with the history. Returns the commands
  plus `menu` (`{ file, handlers }`) for `boot({ menu })`.

**text.js**: `bro.text` offsets are UTF-8 **bytes**; JS strings, Selection
and Range count UTF-16 units. Convert explicitly:
- `u16ToU8(str, i)`, `u8ToU16(str, b)`, `utf8Length`, `sliceByBytes(str, a, b)`,
  `codePoints(str)` (`{ cp, char, u16, u8, u16Len, u8Len }` each),
  `forEachCodePoint`, `codePointLabels` (for code-point strips),
  `isCombining`, `isRtlCodePoint`.
- `shape(text, opts)`: `bro.text.shape` (default Arial 32), throws on null.
- `stepForward/stepBackward(text, opts, byte)`, `caretStops(text, opts)`:
  the byte offsets a caret may occupy (cluster boundaries).
- `clusterMap(text, opts)`: each cluster in visual order with byte + UTF-16
  spans, source text, pen `x`, `advance`, `glyphs`, `rtl`, `ligature`,
  `multiCodePoint`; plus `tiles`, `monotonic`, `reordered`, `advanceSum`.
- `drawClusterMap(canvas, text, opts, { x, baseline, labels, stops, bg })`:
  fillText with a box per cluster at its own pen x (ligatures pink,
  multi-glyph orange, RTL purple), byte-span labels and caret-stop ticks.
  Returns the map. Used by demos/text-lab.

**audio.js**: PCM helpers over one lazily created `AudioContext`
(`audioContext()`); not imported by `index.js`.
- `decodeAudioFile(path, rate)` -> `{ pcm, rate, seconds, srcRate, channels }`
  (mono, resampled to `rate`; null when it cannot decode), `readWav(path, rate)`
  (same shape, 16-bit PCM read raw off disk: no trip through the context
  rate), `downmix(pcm, ch)`.
- `resample(pcm, inRate, outRate)` (linear), `concatPcm(parts)`,
  `gained(pcm, gain, a, b)`, `peakOf(pcm, gain, a, b)`, `toDb(amp)`.
- `clipPlayer()`: `play(pcm, rate)` replaces the previous clip; `stop()`.
- `saveWav(pcm, rate, { path, defaultName, channels })`: 16-bit WAV; with
  no `path` it opens a save dialog (never in tests). Returns the path or null.
- `micRecorder({ rate, chunkFrames, agc, onChunk })`: `start()` / `stop()` -> Float32Array clip over
  `bro.mic` (headless has no device; tests feed PCM instead, see
  games/clap-runner).
- `signal.silence/tone/sweep/clicks/concat(...)`: deterministic test audio.

**gauges.js**: generic live-value widgets (audio labs, procwatch,
laya-triage, media-inspector):
- `levelMeter(target, { min, max, curve, mark, needle })` -> `set(v)`,
  `mark(v)`, `color(css)`; renders a `.k-meter`.
- `historyPlot(canvas, { size, min, max, ref, fmt })` line plot of recent values.
- `fitCanvas(canvas, { width, height })` -> `{ ctx, w, h }` in CSS pixels at
  devicePixelRatio; resizes the backing store only when the box changes.

**audio-ui.js**: audio widgets over elements already in the page; each
returns a small handle (see the doc comment on each export for opts):
- `peakScope(canvas, { history, color })` scrolling peak columns;
  `oscilloscope(canvas, { color, bg, autoscale, glow })` -> `draw(samples)`
  (returns `{ peak, rms }`), a triggered time-domain trace.
- `waveView(canvas, { height, trim, onTrim })` -> `set({ clip, gain,
  analysis, sel })`: min/max waveform, `bro.sense.analyze` tonal/onset
  overlay, draggable trim selection.
- `sourcePicker(select, { refresh })` -> `rebuild()`, `spec()`: mic / system
  loopback / per-app `bro.listen` sources.
- `transport({ toggle, seek, time }, src)`: play/pause + seek + clock over
  any `{ duration, position, seek, setPlaying, playing? }` source; with
  `playing()` the button follows playback that ends or starts elsewhere.
- `mixerStrips(host, rows, { onMute, onSolo, level })` -> `update()`,
  `paint(key, state)`: per-bus M/S + meter rows (`.k-strip`).
Used by demos/listen-lab, input-lab, scene-audio and spatial-audio, and
tools/synth (meters, scopes, oscilloscope, transport).

**worker-rpc.js**: `workerClient(url)` wraps `new Worker(url, { type:
'module' })`: `request(msg, transfer)` -> Promise of the reply (requests
carry `_rid`, replies echo it, `{ type: 'error', message }` rejects),
`post(msg)` fire-and-forget, `on(type, fn)` for events (messages without
`_rid`), `ready` / `isReady` / `onReady(fn)` (the worker posts `'ready'`),
`abandon()` rejects every pending request with `err.abandoned`. In the
worker, `serveWorker({ type: async (msg) => reply })` dispatches by `type`,
replies with the handler's return value (`reply.transfer` = transfer list),
turns a throw into an error reply, and posts `'ready'`; `emit(type, fields,
transfer?)` sends an event (templates/worker-sim streams transferred frame
buffers this way).

**prefs.js**: `prefStore('my-lab.v1', defaults)` -> `{ data, set(patch),
save(), snapshot(), restore(raw) }`. Storage failures are silent. Tests
`snapshot()` first and `restore()` in a `finally`, since headless
localStorage persists to the app's `.storage.json`.

**imagegen.js / imagegen-worker.js**: the shared shell of the
`bro.diffusion` labs (demos/diffusion-lab; its `lab/dit.js` is the smallest
complete render loop). The page builds `modelPicker`, `genPanel`
(fields `seed steps guidance size | width height` map onto
GenerateOptions through `opts()`), `runBar`, `imageView` and `imageStrip`,
then runs `runGeneration(rpc, { prompt, opts, controls, decode(i), ctrl(i),
onStep })`, which primes and then asks for one denoising step per request.
`cancel()` abandons the requests and resets the worker's state. The worker
serves `stepHandlers(() => pipeline)` plus its own `load`. `wordAxes`
(page) and `wordAxis` (worker) build conditioning-space axes from two word
sets. The strip owns the bitmaps added to it; the view only borrows them.

## Headless tests

Test scripts are ES modules compiled in-process by bro-headless, so they
`import` from `/lib` exactly like app code (the engine mounts `/lib` and
`/app` as module roots for the driver script too, and shares the page's
module instances, the `<script type="module" src>` entry included: importing
`/app/main.js` binds the running app, it does not boot a second one). Top-level `await` works. Put them in `<app>/tests/test_*.js`;
`bash scripts/validate.sh <app>` runs them with CWD = repo root.

```js
import { check, eq, near, throws, test, done, frames, pumpUntil, waitFor,
         q, text, center, clickOn, typeInto, setValue, press, shot } from "/lib/kit/test.js";

frames(10);                                        // 10 x 16 ms of virtual time
clickOn('#btn-load');                              // real click: hit test + focus
waitFor(() => /ready/.test(text('#status')), 'model loaded', 600000);
setValue('#threshold', 0.5);                       // fires input + change
test('reply names Paris', () => check(/paris/i.test(text('#reply'))));
shot('after-load');                                // tests/out/shots/<app>-after-load.png
done();                                            // throws if any test() failed
```

- ML tests: `needWeights(what, candidates, { probe })` returns the weights
  path, or logs `SKIP: <what> not found ...` and exits 0 (a machine without
  the weights skips instead of failing); `skip(reason)` does the same for
  any other missing prerequisite.
- A failing check throws; an uncaught throw makes bro-headless exit 1.
  `test(name, fn)` logs ok/FAIL and continues; `done()` throws at the end.
- `frames(n)` advances virtual time. `pumpUntil`/`waitFor` budget in wall
  time (model loads and workers run on real threads) while advancing
  virtual time so callbacks deliver. `simUntil(pred, virtualMs)` budgets in
  virtual time instead: deterministic for in-engine simulation (game loops,
  physics), e.g. `simUntil(() => T.screen === 'complete', 20000)`.
  `waitRealtime(pred, msg, timeoutMs)` steps virtual time at the wall-clock
  rate, so audio plays in real time: for latencies a stream measures in wall
  time against its playhead (yue2-lab's radio interrupt).
- `clickOn` refuses a hidden element or one covered by another; `typeInto`
  clicks then types through the engine; `press('Enter')` sends SDL keys.
- A test's imports are the page's instances, entry module included, and
  they are live bindings: a page module's `let` export that the app later
  reassigns (a rebuilt controller, a reloaded model) reads its current value
  in the test, through `import { x }` and `import * as ns` alike.
- The headless globals (`advanceTime`, `click`, `screenshot`, `getPixel`,
  `wheel`, `mouseDown`, ...) are all still there; see bro's `docs/headless.md`.

## Conventions

- Keep static structure in HTML with kit classes; build only repeated or
  data-driven UI with `h()`.
- App CSS is only what is specific to the app. Reach for a token before a
  literal colour.
- Model paths: `findWeights` with repo-relative candidates, never absolute.
- A widget belongs in the kit when several apps need it. Otherwise it stays
  in the app.
