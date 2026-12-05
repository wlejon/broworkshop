// Metropolis: a city grown from its land, where the land will carry one
// (world/site.js). A street field (tensor streamlines shaped by the hills and
// the district cores) traces the roads; the blocks between them fill with
// lots by zone; every building is composed of masses (podiums, shafts, wings,
// roofs, plant), each one record the GPU draws with its facade and rooms
// (lib/city). Terrain streams through bro.tiles; the sky is lib/kit's daylight.
// It is flown over (WASD, drag to look), or driven (E): lib/climber's walker
// and scout dropped where the view meets the city, the buildings about them
// woken into their structures, which they climb, dent, ram through and break
// the glass of to go in, in the one bro.dynamics world the shots fly in too.

import { SKY, daylight } from "/lib/kit/sky.js";
import { loadOrGenerateCity, growInWorker } from "/lib/city/cache.js";
import { createBuildingRenderer } from "/lib/city/building_render.js";
import { createTrafficRenderer } from "/lib/city/traffic_render.js";
import { createInteriors } from "/lib/city/interior.js";
import { createCityDestruction } from "/lib/city/destruction.js";
import { createGrowthView } from "/lib/city/growth_view.js";
import { emptyGround } from "/lib/city/ground.js";
import { terrainHeight } from "/app/world/terrain_field.js";
import { makeSite, chosenSeed, growSeed, takeCarry, siteView } from "/app/world/site.js";
import { createTerrainStream } from "/app/world/terrain_stream.js";
import { createFlyCamera } from "/app/player/fly.js";
import { createChaseCamera } from "/lib/climber/camera.js";
import { createUnits } from "/lib/climber/units.js";
import { createFeel } from "/lib/climber/feel.js";
import { createStepPacer } from "/lib/kit/dynamics3d.js";
import { MASS_FLOATS } from "/lib/city/buildings.js";

const fs = require('fs');
const readLib = (p) => fs.readFileSync(bro.resolvePath('/lib/' + p), 'utf8');

// The site: its land and districts grown from a seed (--seed N, or
// picked in the HUD; world/site.js). Made first: everything below reads it.
const SEED = chosenSeed();
const SITE = makeSite(SEED);
// The view and time of day the last city was left at, when it handed on to
// this one (a seed picked in the HUD): kept, and the city watched growing.
const CARRY = takeCarry();

const canvas = document.getElementById('stage');
canvas.width = window.innerWidth || 1600;
canvas.height = window.innerHeight || 960;
const scene = canvas.getContext('scene');
if (!scene || !bro.tiles) {
    document.getElementById('unavailable').hidden = false;
    throw new Error('Metropolis requires bro.scene and bro.tiles');
}

const SKY_PRESETS = {
    day:   { ...SKY.afternoon, exposure: { mode: 'auto', meter: 'incident' } },
    dusk:  { ...SKY.golden,    exposure: { mode: 'auto', meter: 'incident' } },
    night: {
        label: 'Night',
        hdri: 'dikhololo_night', envIntensity: 0.02, envRotation: 0.0,
        sun: { direction: [-0.35, -0.78, -0.50], color: [0.58, 0.70, 0.96], intensity: 0.25 },
        shadow: false,
        exposure: { mode: 'fixed', ev: 3.5 },
        fog: { start: 60, end: 900, color: [0.004, 0.006, 0.012] },
        ambientFallback: [0.004, 0.005, 0.008],
        emissiveGain: 1, fireflies: 0,
    },
};
const NIGHT = { day: 0, dusk: 0.55, night: 1 };

// (The ground the light bounces up from: a city's, asphalt and paving with
// its parks, not grass; a face turned down takes its colour.)
const sky = daylight(scene, { presets: SKY_PRESETS, order: ['day', 'dusk', 'night'], pcf: 3, ground: [0.10, 0.11, 0.09] });
sky.apply('day');
sky.setScale(16);
// Contact shading at a room's scale (corners, under shelves and desks); from
// a street or the air it is under a pixel and costs the same.
scene.setSSAO({ enabled: true, radius: 0.6, intensity: 1, bias: 0.02 });
// Reflections of what is on screen in the glass: the street and the lit
// city across it (~0.15 ms).
scene.setSSR({ enabled: true, maxDistance: 600, steps: 96, thickness: 8 });

const cam = createFlyCamera(canvas, scene);

// --- driving (E): lib/climber's units in the city ------------------------------------------
// The walker and the scout, dropped where the view meets the city: the buildings about them
// woken into their structures and the ground laid under them as they go (destruction.hold),
// all in the one world the shots fly in too. Tab takes the one driven between them.
const ENV = 1, CLIMBER = 2;
const world = bro.dynamics.createWorld({ gravity: [0, -9.81, 0], workers: 4 });
// The nearest surface along a ray: the ground's tiles and the shots, or a standing cell.
function raycast(o, d, max) {
    let best = null;
    const h = world.raycast(o, d, max, ENV);
    if (h) best = { point: h.point, normal: h.normal, body: h.body, distance: h.distance, g: -1, part: 'body ' + h.body };
    if (destruction) {
        const s = destruction.raycast(o, d, best ? best.distance + 0.05 : max);
        if (s && (!best || s.distance < best.distance + 0.05)) {
            best = { point: s.point, normal: s.normal, body: -1, distance: s.distance, g: s.g, part: s.part, hit: s, get drawn() { return (this._drawn ??= destruction.drawn(s)); } };
        }
    }
    return best;
}
const chase = createChaseCamera(scene, { raycast });
const feel = createFeel(scene, { cam: chase, raycast });
// The city as the units see it: its standing cells, struck, pressed and their panes broken.
const cityOf = () => (destruction && {
    raycast: (o, d, max) => destruction.raycast(o, d, max),
    drawn: (hit) => destruction.drawn(hit),
    press: (hit, p, f, dt) => destruction.press(hit.g, p, f, dt),
    strike: (hit, p, v, m, size, widest) => destruction.strike(hit.g, p, v, m, size, widest),
    breakPane: (hit, slack) => destruction.breakPane(hit.g, hit.cell, hit.point, slack),
});
const units = createUnits(scene, world, { cam: chase, raycast, city: cityOf, env: ENV, climber: CLIMBER, on: feel.on });
units.setVisible(false);
let driving = false;

// Where the view first meets the city: the ground, or the top of a building it comes down on.
function massTopAt(x, z) {
    if (!city) return -Infinity;
    const D = city.masses.data;
    let top = -Infinity;
    for (let i = 0; i < city.masses.count; i++) {
        const o = i * MASS_FLOATS;
        const dx = x - D[o], dz = z - D[o + 2];
        if (dx * dx + dz * dz > (D[o + 4] + D[o + 6]) ** 2) continue;
        const c = Math.cos(D[o + 3]), s = Math.sin(D[o + 3]);
        if (Math.abs(c * dx - s * dz) < D[o + 4] && Math.abs(s * dx + c * dz) < D[o + 6]) top = Math.max(top, D[o + 1] + D[o + 5] + (D[o + 12] > 0.5 ? D[o + 13] : 0));
    }
    return top;
}
function viewMeets() {
    const st = cam.state(), groundAt = city?.graded ?? terrainHeight;
    let p = st.pos;
    for (let t = 0; t < 1500; t += 2) {
        const q = [st.pos[0] + st.fwd[0] * t, st.pos[1] + st.fwd[1] * t, st.pos[2] + st.fwd[2] * t];
        const top = Math.max(groundAt(q[0], q[2]), massTopAt(q[0], q[2]));
        if (q[1] <= top) return [q[0], top, q[2]];
        p = q;
    }
    return [p[0], Math.max(groundAt(p[0], p[2]), massTopAt(p[0], p[2])), p[2]];
}

/** Drive (the units dropped where the view meets the city) or fly again (from the chase camera's eye). */
function setDriving(on) {
    if (on === driving || (on && !destruction)) return;
    driving = on;
    if (on) {
        const at = viewMeets(), st = cam.state();
        units.place([at[0], at[1] + 1.6, at[2]]);
        // (The buildings and ground about them now, before they fall.)
        holdUnits();
        chase.setSize(units.cur().spec.size);
        chase.face(st.yaw, -0.22);
    } else {
        const c = chase.state, f = chase.aim();
        cam.setPose(c.eye, Math.atan2(-f[0], -f[2]), Math.asin(Math.max(-1, Math.min(1, f[1]))));
        destruction?.hold([]);
        if (document.pointerLockElement === canvas) document.exitPointerLock?.();
    }
    units.setVisible(on);
    const hint = document.getElementById('hudHint');
    if (hint) hint.textContent = on ? DRIVE_HINT : FLY_HINT;
}
const FLY_HINT = 'drag to look · WASD fly · Space/C up/down · Shift faster · E drive here · 1/2/3 day/dusk/night · F fire · G heavy shot · N new city · [ ] prev/next city · H hide HUD';
const DRIVE_HINT = 'click to look · WASD move · Shift sprint · Space launch where you look, hold to thrust · Ctrl/C crouch, slide · F ram where you look · G grab a wall, on one up its ledge or let go · [ ] weight · V capsule · Tab walker / scout · R back · E fly · 1/2/3 day/dusk/night';

// The buildings about each unit stand woken, and what each reaches in a moment.
function holdUnits() {
    destruction?.hold(units.list.map((u) => ({ p: u.ctl.state.p, v: u.ctl.state.v, r: 6 + 14 * u.spec.size })));
}

// The world, at 60 Hz (by the units' clock while driving), each step on the world's own
// thread while frames are drawn: at each tick, what the last step did to the buildings, the
// units driven and held to, and the next begun. A tick whose last step is not done, when
// waiting for it would stall the frame (createStepPacer), is left for a later frame (false):
// the world then runs slower than the clock.
let worldAcc = 0, lastDt = 1 / 60;
const pacer = createStepPacer(world);
function stepWorld(dt, drive) {
    if (!pacer.ready()) return false;
    destruction?.afterStep(lastDt);
    if (driving) holdUnits();
    drive?.(dt);
    world.stepAsync(dt, 4);
    lastDt = dt;
    return true;
}

const dkeys = new Set();
let jumpQueued = false, grabQueued = false;
const dinput = { wish: [0, 0, 0], sprint: false, crouch: false, jumpHeld: false, grab: false };
function readDriveInput() {
    const f = (dkeys.has('w') ? 1 : 0) - (dkeys.has('s') ? 1 : 0), r = (dkeys.has('d') ? 1 : 0) - (dkeys.has('a') ? 1 : 0);
    const b = chase.basis();
    dinput.wish = [b.fwd[0] * f + b.right[0] * r, b.fwd[1] * f + b.right[1] * r, b.fwd[2] * f + b.right[2] * r];
    dinput.sprint = dkeys.has('shift');
    dinput.crouch = dkeys.has('control') || dkeys.has('c');
    dinput.jumpHeld = dkeys.has(' ');
}
window.addEventListener('keyup', (e) => dkeys.delete(e.key.toLowerCase()));
canvas.addEventListener('mousedown', () => {
    if (driving && canvas.requestPointerLock && document.pointerLockElement !== canvas) canvas.requestPointerLock();
});
window.addEventListener('mousemove', (e) => {
    if (driving && (document.pointerLockElement === canvas || (e.buttons & 1))) chase.look(e.movementX || 0, e.movementY || 0);
});

// The land first, before the city on it: the terrain without roads, which
// the city's are laid into once it has grown.
const terrain = createTerrainStream(scene, emptyGround(SITE.half));
// The streets drawn on it as they are traced.
const growth = createGrowthView(scene, { height: terrainHeight });

let timeMode = 'day';
let city = null;
let buildings = null;
let cars = null;
let interiors = null;
let destruction = null;

const statusEl = document.getElementById('status');
const status = (s) => { if (statusEl) statusEl.textContent = s; };
const STAGES = { field: 'reading the land', streets: 'tracing the streets', graph: 'joining the roads', ground: 'grading the roads',
    lots: 'dividing the blocks', masses: 'designing the buildings', done: 'reading the city' };
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const until = async (ok, ms) => { const t = performance.now(); while (!ok() && performance.now() - t < ms) await nextFrame(); };

// The roads into the ground, and once the tiles under the traced lines are
// made again with them, the lines faded out.
let roadsLaid = null;
function layRoads(ground) {
    terrain.setGround(ground);
    roadsLaid ??= until(() => terrain.stats().pending === 0, 4000).then(() => growth.fade(1200));
    return roadsLaid;
}

// The city, staged so it can be watched growing (on a new seed, or a cold
// start that grows it here): streets traced on the land, the roads laid into
// the ground, the traffic on them, the buildings rising from
// downtown out, then the rooms and what breaks.
const ready = (async () => {
    // A land too rough for a city grows none: the country alone, and why.
    if (SITE.unfit) {
        console.log(`metropolis: seed ${SEED}: ${SITE.unfit.reason}`);
        growth.destroy();
        status(SITE.unfit.reason);
        return;
    }
    // Grown in a worker into the app's cache (world/grow_worker.js,
    // lib/city/city_worker.js; keyed on lib/city and world/), so the window
    // stays live while it grows, its streets sent here as they are traced;
    // the page then reads it back.
    const tg = perf.now();
    status('growing the city');
    const grown = await growInWorker(new URL('./world/grow_worker.js', import.meta.url), {
        sources: ['/app/world'], params: { seed: SEED },
        onProgress: (p) => {
            if (p.stage) status(STAGES[p.stage] ?? p.stage);
            if (p.lines) growth.add(p.lines);
            if (p.ground) layRoads({ ...p.ground, surf: new Uint32Array(Math.ceil(p.ground.info.surfCells ** 2 / 4)) });
        },
    });
    if (!grown.ok) console.warn(`metropolis: city worker failed (${grown.error}); growing it here`);
    else console.log(`metropolis: city grown in a worker in ${(perf.now() - tg).toFixed(0)} ms (${grown.hit ? 'cached' : 'generated'})`);
    const t0 = perf.now();
    const { city: c, hit: cityCached } = loadOrGenerateCity(SITE, { sources: ['/app/world'] });
    city = c;
    console.log(`metropolis: city in ${(perf.now() - t0).toFixed(0)} ms (${cityCached ? 'cache hit' : 'cache miss'}): ${city.graph.edges.length} roads, ${city.lots.length} lots, ${city.masses.count} masses`,
        JSON.stringify(Object.fromEntries(Object.entries(city.timings).map(([k, v]) => [k, Math.round(v)]))));

    // Watched when a seed was picked here (the view carried over) or the
    // city was grown while the window was open; else it stands at once.
    const watch = CARRY != null || growth.lines > 0;
    if (watch && growth.lines === 0) {
        // (Grown before: its streets played back as they were traced.)
        status('tracing the streets');
        growth.play(city.streetLines, 3000);
        await until(() => !growth.playing, 10000);
    }

    status('laying the roads');
    if (watch) {
        // (Its blocks' surfaces with them, or the roads too if a played-back city's.)
        const laid = layRoads(city.ground);
        await laid;
    } else {
        terrain.setGround(city.ground);
        growth.destroy();
    }
    const roads = [
        // Traffic on the road graph, simulated in a worker: lanes both ways, lights at the junctions.
        createTrafficRenderer(scene, city.graph, city.field.density, readLib('city/car.bk'), { count: 12000, lines: city.transit }).then((t) => { cars = t; }),
    ];
    // (Watched, made sunk: nothing stands until it rises.)
    const [, b] = await Promise.all([terrain.whenReady(), createBuildingRenderer(scene, city.masses, readLib('city/building.bk'), { sunk: watch })]);
    if (watch) b.rise({ from: [SITE.centers[0].x, SITE.centers[0].z], speed: 900 });
    buildings = b;
    buildings.setNight(NIGHT[timeMode]);
    terrain.node.setShaderBuffer('masses', b.masses);
    if (watch) { status('raising the buildings'); await until(() => !b.rising, 60000); }
    // The interiors cut the open buildings' footprints out of the ground too.
    interiors = createInteriors(scene, city.masses, b, [terrain.node], { groundAt: terrainHeight });
    // Every building breakable: woken into its structure by what comes at it
    // (a shot, or a unit driven about it), in the world the units move in,
    // the graded ground laid in it under them; back to sleep when let be.
    destruction = await createCityDestruction(scene, city, b, {
        interiors, heights: terrain.heights, eye: () => (driving ? chase.state.eye : cam.state().pos),
        world, ground: true, restore: true, layers: ENV,
    });
    await Promise.all(roads);
    setTimeMode(timeMode);
    status('ready');
})();

const todButtons = [...document.querySelectorAll('#todButtons [data-tod]')];
for (const b of todButtons) b.addEventListener('click', () => setTimeMode(b.dataset.tod));
function setTimeMode(tm) {
    if (!SKY_PRESETS[tm]) return;
    timeMode = tm;
    sky.apply(tm);
    buildings?.setNight(NIGHT[tm]);
    cars?.setNight(NIGHT[tm]);
    destruction?.setNight(NIGHT[tm]);
    terrain.setNight(NIGHT[tm] > 0.5 ? 1 : 0);
    for (const b of todButtons) b.classList.toggle('active', b.dataset.tod === tm);
}

// The first view: where the last city was left (a seed picked in the HUD),
// else from 60 m up off downtown's corner, looking in (where a city stands).
if (CARRY?.pos) {
    cam.setPose(CARRY.pos, CARRY.yaw, CARRY.pitch);
    setTimeMode(CARRY.tod);
} else {
    const dt = SITE.centers[0] ?? { x: SITE.unfit.x, z: SITE.unfit.z }, eye = siteView(SITE).at(-700, -500, 0);
    eye[1] = terrainHeight(eye[0], eye[2]) + 60;
    const dx = dt.x - eye[0], dz = dt.z - eye[2];
    cam.setPose(eye, Math.atan2(-dx, -dz), -0.12);
}

// The seed: shown in the HUD, and another grown from it (the page reloads,
// opening where this view is and watching the new city grow).
const seedEl = document.getElementById('seed');
if (seedEl) seedEl.value = String(SEED);
const randomSeed = () => 1 + Math.floor(Math.random() * 999999);
const grow = (seed) => {
    const st = cam.state();
    growSeed(seed, { pos: st.pos, yaw: st.yaw, pitch: st.pitch, tod: timeMode });
};
document.getElementById('seedPrev')?.addEventListener('click', () => grow(Math.max(0, SEED - 1)));
document.getElementById('seedNext')?.addEventListener('click', () => grow(SEED + 1));
document.getElementById('seedNew')?.addEventListener('click', () => grow(randomSeed()));
seedEl?.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter' && Number.isFinite(Number(seedEl.value))) grow(Number(seedEl.value));
});

window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase(), first = !dkeys.has(k);
    if (e.key === '1') setTimeMode('day');
    else if (e.key === '2') setTimeMode('dusk');
    else if (e.key === '3') setTimeMode('night');
    else if (k === 'h') { const h = document.getElementById('hud'); h.hidden = !h.hidden; }
    else if (k === 'e') { if (first) setDriving(!driving); }
    else if (driving) {
        // The units' keys (lib/climber), while driving.
        if (k === 'tab') { e.preventDefault?.(); if (first) units.switchTo((units.active + 1) % units.list.length); }
        else if (k === ' ') { if (first) jumpQueued = true; }
        else if (k === 'g') { if (first) grabQueued = true; }
        else if (k === 'r') { if (first) units.respawn(); }
        else if (k === 'f') { if (first) units.bash(); }
        else if (k === 'v') { if (first) units.toggleCapsule(); }
        else if (k === '[') units.weight(1 / 1.5);
        else if (k === ']') units.weight(1.5);
    }
    else if (e.key.toLowerCase() === 'f') fireFromEye(2000, 0.6, 150);
    else if (e.key.toLowerCase() === 'g') fireFromEye(400000, 2.5, 90);
    else if (e.key.toLowerCase() === 'n') grow(randomSeed());
    else if (e.key === '[') grow(Math.max(0, SEED - 1));
    else if (e.key === ']') grow(SEED + 1);
    dkeys.add(k);
});

// A ball of `mass` kg and `radius` m from just ahead of the eye, along its
// view at `speed` m/s.
function fireFromEye(mass, radius, speed) {
    if (!destruction) return null;
    const st = cam.state();
    const f = st.fwd, p = [st.pos[0] + f[0] * (radius + 2), st.pos[1] + f[1] * (radius + 2), st.pos[2] + f[2] * (radius + 2)];
    return destruction.fire({ shape: 'sphere', radius, mass, position: p, velocity: [f[0] * speed, f[1] * speed, f[2] * speed] });
}

const statsEl = document.getElementById('perfStats');
let statFrames = 0, statAt = 0, statWorst = 0, statLast = 0;
// (Frames timed by the clock, not the loop's dt, which is held to 50 ms.)
function showStats(dt, st) {
    const now = performance.now();
    if (statLast) statWorst = Math.max(statWorst, now - statLast);
    statLast = now;
    statFrames++;
    if (now - statAt < 500) return;
    const mean = (now - statAt) / statFrames;
    statAt = now;
    const cs = scene.cullStats();
    const agl = st.pos[1] - terrainHeight(st.pos[0], st.pos[2]);
    statsEl.textContent =
        `${mean.toFixed(2)} ms/frame (worst ${statWorst.toFixed(1)})  gpu ${Math.max(0, cs.gpuMs ?? 0).toFixed(2)} ms` +
        (destruction ? `  physics ${pacer.stepMs.toFixed(1)} ms a step` : '') + '\n' +
        (city ? `${city.masses.buildings.length} buildings ·${(city.graph.edges.reduce((a, e) => a + e.len, 0) / 1000).toFixed(0)} km of road · ${cars?.drawn ?? 0} of ${cars?.cars ?? 0} cars drawn\n` : `${growth.lines} streets traced\n`) +
        `x ${st.pos[0].toFixed(0)} z ${st.pos[2].toFixed(0)} · ${agl.toFixed(0)} m up` +
        (driving ? `\n${units.status()}` : '');
    statFrames = 0; statWorst = 0;
}

// The view the tile cache selects for: the canvas as shown (its CSS box fills
// the window, which can be resized after canvas.width was set), so tiles at
// the screen's edges are inside its frustum.
const viewOf = (st) => ({ width: canvas.clientWidth || canvas.width, height: canvas.clientHeight || canvas.height, fov: st.fov });

let last = performance.now();
function tick() {
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.0001, (now - last) / 1000));
    last = now;
    pacer.frame();
    let st;
    if (driving) {
        readDriveInput();
        dinput.grab = grabQueued;
        units.tick(dt, dinput, jumpQueued, stepWorld);
        jumpQueued = false;
        grabQueued = false;
        if (globalThis.__metropolis?.viewOverride) globalThis.__metropolis.viewOverride(scene, units.cur().look);
        const c = chase.state;
        st = { pos: c.eye.slice(), fwd: chase.aim(), up: c.up.slice(), fov: c.fov };
    } else {
        cam.update(dt);
        st = cam.state();
        // (The world on at 60 Hz for the shots.)
        if (destruction) {
            // (No more than two ticks owed, and a step takes all that is: a world slower to step
            // than 60 Hz keeps the clock in longer steps, not slow motion.)
            worldAcc = Math.min(worldAcc + dt, 2 / 60);
            if (worldAcc >= 1 / 60 - 1e-6 && stepWorld(worldAcc)) worldAcc = 0;
        }
    }
    feel.update(dt);
    terrain.update(st.pos, st.fwd, st.up, viewOf(st));
    sky.update(dt);
    cars?.update(dt, st.pos, st.fwd);
    interiors?.update(st.pos, NIGHT[timeMode], dt);
    destruction?.setEye(st.pos);
    destruction?.update(dt, driving ? units.worldAlpha : worldAcc / lastDt);
    buildings?.update(dt);
    growth.update(dt);
    showStats(dt, st);
    requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
if (bro.app.argv.includes('--bench')) ready.then(() => import('./tests/bench_window.js')).then((b) => b.run(globalThis.__metropolis));

globalThis.__metropolis = {
    scene, sky, terrain, cam, seed: SEED, site: SITE, growSeed: grow, get city() { return city; }, get ground() { return city?.ground; }, get cars() { return cars; }, get interiors() { return interiors; }, get buildings() { return buildings; },
    get destruction() { return destruction; }, fireFromEye,
    whenReady: () => ready,
    setTimeMode,
    setPose: (pos, yaw, pitch) => {
        cam.setPose(pos, yaw, pitch);
        const st = cam.state();
        terrain.update(st.pos, st.fwd, st.up, viewOf(st));
    },
    lookAt(eye, target) {
        const dx = target[0] - eye[0], dy = target[1] - eye[1], dz = target[2] - eye[2];
        this.setPose(eye, Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
    },
    // Driving: what a test drives and reads (ctl, look: the unit driven).
    world, units, chase, feel, raycast, setDriving, get driving() { return driving; },
    get ctl() { return units.cur().ctl; },
    get look() { return units.cur().look; },
    drive: dkeys,
    jump() { jumpQueued = true; },
    grab() { grabQueued = true; },
    viewOverride: null,   // (scene, look) => sets the camera instead of the chase camera: a test's fixed view
};
