// Metropolis: a city grown from its land, where the land will carry one
// (world/site.js). A street field (tensor streamlines shaped by the hills and
// the district cores) traces the roads; the blocks between them fill with
// lots by zone; every building is composed of masses (podiums, shafts, wings,
// roofs, plant), each one record the GPU draws with its facade and rooms
// (lib/city). Terrain streams through bro.tiles; the sky is lib/kit's daylight.
// It is flown over (WASD, drag to look); shots fired from the eye wake the
// buildings they come at into their structures, which they dent and break.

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
import { createStepPacer } from "/lib/kit/dynamics3d.js";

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

// --- the world the shots fly in ---------------------------------------------------------------
const ENV = 1;
const world = bro.dynamics.createWorld({ gravity: [0, -9.81, 0], workers: 4 });

// The world, at 60 Hz, each step on the world's own thread while frames are drawn: at each
// tick, what the last step did to the buildings, and the next begun. A tick whose last step is
// not done, when waiting for it would stall the frame (createStepPacer), is left for a later
// frame (false), and the next step takes the time it owes.
let worldAcc = 0, lastDt = 1 / 60;
const pacer = createStepPacer(world);
function stepWorld(dt) {
    if (!pacer.ready()) return false;
    destruction?.afterStep(lastDt);
    world.stepAsync(dt, 4);
    lastDt = dt;
    return true;
}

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
    // Every building breakable: woken into its structure by a shot coming at
    // it, the graded ground laid in the world under it; back to sleep when let be.
    destruction = await createCityDestruction(scene, city, b, {
        interiors, heights: terrain.heights, eye: () => cam.state().pos,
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
    const k = e.key.toLowerCase();
    if (e.key === '1') setTimeMode('day');
    else if (e.key === '2') setTimeMode('dusk');
    else if (e.key === '3') setTimeMode('night');
    else if (k === 'h') { const h = document.getElementById('hud'); h.hidden = !h.hidden; }
    else if (k === 'f') fireFromEye(2000, 0.6, 150);
    else if (k === 'g') fireFromEye(400000, 2.5, 90);
    else if (k === 'n') grow(randomSeed());
    else if (e.key === '[') grow(Math.max(0, SEED - 1));
    else if (e.key === ']') grow(SEED + 1);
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
        `x ${st.pos[0].toFixed(0)} z ${st.pos[2].toFixed(0)} · ${agl.toFixed(0)} m up`;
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
    cam.update(dt);
    const st = cam.state();
    if (destruction) {
        // (No more than two ticks owed, and a step takes all that is: a world slower to step
        // than 60 Hz keeps the clock in longer steps, not slow motion.)
        worldAcc = Math.min(worldAcc + dt, 2 / 60);
        if (worldAcc >= 1 / 60 - 1e-6 && stepWorld(worldAcc)) worldAcc = 0;
    }
    terrain.update(st.pos, st.fwd, st.up, viewOf(st));
    sky.update(dt);
    cars?.update(dt, st.pos, st.fwd);
    interiors?.update(st.pos, NIGHT[timeMode], dt);
    destruction?.setEye(st.pos);
    destruction?.update(dt, worldAcc / lastDt);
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
    world,
};
