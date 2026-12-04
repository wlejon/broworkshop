# lib — shared code for the workshop apps

The engine mounts this folder at `/lib`; apps import what they need
(`import { boot } from "/lib/kit/app.js"`). ES modules, no bundler.

| Folder / file | For | Read |
|---------------|-----|------|
| [`kit/`](kit/README.md) | tools, demos, labs, ai apps: theme + layout, DOM and widget helpers, weights lookup, 3D viewport, audio, ML, agent, editor plumbing, headless test helpers | [kit/README.md](kit/README.md), skeleton `templates/kit-app/` |
| [`arcade/`](arcade/README.md) | games: loop, view, input, audio, save, the screen/HUD shell, 3D stage, boards, effects, scores | [arcade/README.md](arcade/README.md), skeleton `games/arcade-template/` |

The arcade builds on the kit where they overlap (`arcade/scene3d.js` uses the
kit's orbit camera and pick rays); the kit never imports the arcade.

## Domain libraries (top level)

Self-contained modules that are not part of either foundation, each with
its usage in the file's header comment.

| Module | What | Used by |
|--------|------|---------|
| `markdown.js` | streaming-safe Markdown → escaped HTML (LLM output) | kit/chat-view, tools/desktop-notebook |
| `linediff.js` | LCS line diff as `ctx` / `del` / `add` ops | kit/chat-view |
| `openrouter.js` | OpenRouter model catalog, picker, `chatCompletion` with retries | kit/agent-llm, kit/agent-backend, ai/maker-agent |
| `tot-reasoning.js` | Tree-of-Thought search over `bro.ai.game.createGenericMcts` | lib-tests only (a library for LLM apps) |
| `netroom.js` | lobby + tagged-JSON messages over `bro.net` | arcade/netplay, games/crater |
| `bot-aim.js` | turret aim with reaction lag, turn rate and a fire cone | games/fps, demos/ai-arena |
| `crosshair.js` | screen-centre reticle overlay (bloom, ADS) | games/fps, demos/terrain |
| `system-menu.js` | `bro.menu` bar: File, View, Debug (inspector, perf HUD) | kit/app.js `boot()`, the hands-off speech/image labs |
| `sweep-runner.js` | content-addressed parameter sweeps rendered to disk | demos/krea2-lab |
| `bro-nn.js` | small trainable `bro.tensor` networks (conv / linear layers, a conv U-Net, an MLP, Adam) saved to and loaded from `.safetensors` | demos/lumina-stage, demos/caustic-atelier, demos/aether-duel |
| `fit.js` | `knobFitter` (Adam over a brokernel module's runtime knobs, the gradient from its knob AD) and `scouting` (a fit from several starts, the best going on) | lib/match, demos/apprentice, demos/dem-match, demos/hunch-lab |
| `match/` | hand-written generators fitted to real things by their gradients on the GPU: `terrain.bk` + `terrain_fit.js` to a place's elevation (`dem.js`: Copernicus tiles in bro-data/earth-dem, and about a place the Blue Marble's month and the Black Marble's night lights, a 2025 day's MODIS clouds (Terra, Aqua in its gaps) and cloud-top heights, and a recent day's GOES weather every 10 minutes (cover, tops, by its infrared and its visible band), each cached under bro-data), `material.bk` + `material_fit.js` to a photoscanned material (`swatches.js`: the barks in assets, ambientCG sets in bro-data/materials); each generator also drawn by the renderer itself, its source a fragment hook with the fitted knobs written in (`terrain_hook.js`, `material_hook.js`), or a module of its own name for any hook (`modules.js`: two fits of one generator side by side) | demos/landform-match, demos/material-match, demos/fitted-world |
| `city/` | a city grown from a site: street field and tensor streamlines (`field.js`, `streets.js`), planar road graph with blocks, roads that end at the water pruned (`graph.js`), frontage and corner lots, and lots backing onto the water (`lots.js`), buildings composed of masses by zone (`buildings.js`: podiums and shafts, setbacks, wings, attics, roofs, plant, crowns, a skyline peaking at the district cores), all in `generate.js`; GPU-side: `building.bk` + `building_render.js` (every mass one instanced record), drawn by `facade.bk` (a mass's surface at any point of its own frame: facade, rooms, night windows, roof), `ground.js` (road segments and block surfaces for a terrain kernel and ground shader); breakable: `structure.js` (a building's structural members, sized by its style's system: bays, slabs, walls, columns, and their joints), `destruction.js` + `destruction.bk` (the city's masses breakable in a `bro.dynamics` world: a building wakes into a structure of its members when something reaches it, the ground under it into tiles of triangles, each cell drawn with its facade, rooms and breaks, dust and crumbs from lib/destruct), the physics in `destruction_sim.js`: off the page in `destruction_worker.js` in a world of its own, or on the page in the host's world (`opts.world`: the host's own bodies strike the buildings, it steps the world and calls `afterStep()`, `raycast()` finds standing cells, `press()` / `strike()` load and dent them for what has no body, such as a walker's feet, and `breakPane()` breaks a window's glass out of its wall, the rooms' glass with it; `hold()` keeps the buildings about the host's bodies woken, lays the graded ground under them (`opts.ground`) and has `desc_worker.js` describe the buildings they are coming to ahead, so waking one costs the page only standing it up) | demos/metropolis, demos/scaler, tools/mech-builder |
| `climber/` | climbing machines a player drives through a breakable city: the capsule controller that runs, slides, steps, thrusts, and grabs a wall to climb it, climbing its ledge or letting go only when asked (`controller.js`), a chase camera whose up follows it, with shake (`camera.js`), the 12 t four-legged walker and the 1 m two-legged scout drawn over it, their feet finding what they stand on (`walker.js`, `biped.js`), the units together: driven one at a time, their weight on the buildings through their feet, footfalls and landings that dent, the walker's ram that tears through a wall and the scout's that breaks a pane and goes in (`units.js`), and how it all feels: glass shards, SynthGraph thuds, stomps, ticks, cracks and whooshes heard from the camera, the camera shaken (`feel.js`) | demos/scaler, demos/metropolis |
| `destruct/` | structures that stand by their loads and break by force: `solver.js` + `solver.bk` (boxes on the GPU through `bro.kernel`: structures of members and joints added as they are needed, shots fired into them, stepped at 60 Hz), `builder.js` + `build_worker.js` (structures built for a solver off its thread), `dust.js` + `dust.bk` (the dust raised, a lit scene volume of puffs), `grit.js` + `grit.bk` (the crumbs and shards loose pieces shed as they fall: a GPU kernel's ballistic bits, drawn as small lit boxes) | lib/city/destruction.js |
| `foundry/` | mechanisms compiled into assemblies: SI materials (`materials.js`), parts with typed ports and effort/flow paths rated from their materials (`parts.js`: motors, engines, batteries, spur/planetary/worm/bevel/chain stages, clutches, shear pins, lead screws, pumps, rams, booms, winches), the 24 axis-aligned rotations (`rot.js`), the compiler that places children port face to port face and reduces a design to a contract a parent uses as a part, with the statics of its joints (each boom's holding torque against what hangs beyond it, stretched out) and what each mount lifts at its reach (`compile.js`), and the starter ladder (`designs.js`: reducer → drive pod → slew drive, joint and linear actuators → arm segment → two-link arm, plus crane, excavator and city-scale starters); a design's controls, deck layout, solids and kinematics (`operate.js`); machines stood in a `bro.dynamics` yard from their contracts, with a hook on the line of each winch a design carries, run at what its drive gives through the drum, crates, pads and deliveries the world checks, on ground that may rise (a height field: benches, walls, ramps; `groundAt`) (`site.js`); pilots that drive machines through their controls (inching loads off, guiding them onto their marks, laying slender pieces down on a deck, driving round what stands in the way and up only the slopes it climbs and its load rides) and a crew that plans deliveries across machines, handing pieces over at spots a pair both reach, one machine at a time in the ground between two, or by a carrier driven between them, and lifting a piece too heavy for one crane with two; the player drives any machine in that crew, told their part and where to go (`pilot.js`); and the yards to work in (`yards.js`) | demos/foundry |
| `mech/` | mechs built from foundational pieces: structure, armour, joints (hinge, swivel, ball), feet, wheels, thrusters, reactors, batteries, gyros, cockpits, weapons and details, each with its mass, cost, power and torque (`pieces.js`, geometry in `geo.js`, materials and liveries in `materials.js`, the brokernel shader `shaders/mech.bk`); a blueprint compiled into rigid segments split at the joints, mirrored twins, and what it can do found from how the pieces go together (legs down to feet with ankles, steered or skid wheels, lift and boost by where thrusters point, aimed weapons), with its budgets: cost class, power supply against draw, the store, leg torque load, balance and speeds (`compile.js`); CCD inverse kinematics over any joint chain (legs reach from the foot in, guns aim from the body out, eased back toward rest, solved again from rest when a solve settles in a fold) (`ik.js`) and a stepping gait for any number of legs, which also steps up a wall onto footholds (`gait.js`); a scene node per segment and per-piece raycasts (`render.js`); a `bro.dynamics` runtime walking and jumping (the legs push off, harder the less they carry and the lighter it is), climbing (with `opts.env`, its feet stand on, press into and kick footholds in what has no body, such as a city's standing buildings; walked at a face it reaches the top of, it climbs it, its hull let through the wall, and hangs there when let go), driving (differential, traction control, braking), flying (a hovering craft keeps off the ground and points fixed guns with its nose) and firing it on one energy store (`sim.js`); starter designs: a biped, a quad, a 6×6, a VTOL gunship and a hexapod (`designs.js`). `tests/look_*.js` shoot pieces, designs and walks to judge by | tools/mech-builder |

`system-menu.js` and `sweep-runner.js` would belong in the kit, but the
hands-off labs import them by these paths; they move when those labs do.

## Tests

`lib-tests/` is a harness app for unit tests of `lib/` code: `test_*.js`
there import what they test from `/lib` (`history`, `project`,
`tot-reasoning`) or exercise engine bindings the kit leans on (sprites and particles, polygon triangulation). `scripts/validate.sh
lib-tests` runs them. Tests for app-owned code live in the app's `tests/`.

## Conventions

- ES modules with named exports; no globals.
- Degrade cleanly when an optional engine feature is compiled out.
- Static markup stays in the app's HTML; modules build only repeated or
  data-driven UI.
- A helper moves here when several apps need it; one caller keeps it in the
  app. Keep files under ~1k lines.
