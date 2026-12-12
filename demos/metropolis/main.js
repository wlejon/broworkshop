// Metropolis: a city grown from its land, where the land will carry one
// (world/site.js). A street field (tensor streamlines shaped by the hills and
// the district cores) traces the roads; the blocks between them fill with
// lots by zone; every building is composed of masses (podiums, shafts, wings,
// roofs, plant), each one record the GPU draws with its facade and rooms
// (lib/city). Terrain streams through bro.tiles, farmland, woods and ponds
// round the city out to the horizon (scenery/far_land.js, shaders/country.bk);
// the sky is lib/kit's daylight with lib/nature's cumulus and cirrus over it,
// the city's glow on it at night (scenery/night_sky.js). The streets have their
// lamps, signals, shelters and furniture (scenery/street_props.js) and trees
// (scenery/trees.js), the houses their drives, paths, hedges, fences and walls
// (scenery/yards.js), the flat roofs their plant, pipes, water tanks and masts
// (scenery/rooftops.js), the residential streets their poles and overhead
// wires (scenery/powerlines.js); pigeons wheel over the roofs by day (scenery/birds.js),
// the tallest towers carry red obstruction lights at night (scenery/beacons.js),
// and R wets the streets as after rain, puddles in their low spots and ruts.
// It is flown over (WASD, drag to look). The ground and every mass's box are
// colliders in a bro.dynamics world: a ball fired from the eye (F, G) is a
// body in it, waking the buildings it nears into structures that dent and
// break (world/breakage.js) and rolling in the streets, and an asteroid (M)
// digs its crater, taking what stood in it, its blast breaking the glass and
// its dust hanging over the city.

import { SKY, daylight } from "/lib/kit/sky.js";
import { loadOrGenerateCity, growInWorker } from "/lib/city/cache.js";
import { createBuildingRenderer } from "/lib/city/building_render.js";
import { createInteriors } from "/lib/city/interior.js";
import { MASS_FLOATS } from "/lib/city/buildings.js";
import { createAsteroid } from "/lib/impact/asteroid.js";
import { createPall } from "/lib/impact/pall.js";
import { createGrowthView } from "/lib/city/growth_view.js";
import { emptyGround } from "/lib/city/ground.js";
import { terrainHeight } from "/app/world/terrain_field.js";
import { makeSite, chosenSeed, growSeed, takeCarry, siteView } from "/app/world/site.js";
import { createTerrainStream } from "/app/world/terrain_stream.js";
import { createFlyCamera } from "/app/player/fly.js";
import { createFarLand } from "/app/scenery/far_land.js";
import { nightSkyPath } from "/app/scenery/night_sky.js";
import { createBeacons } from "/app/scenery/beacons.js";
import { createClouds } from "/lib/nature/clouds.js";
import { createBirds } from "/app/scenery/birds.js";
import { createBreakage } from "/app/world/breakage.js";
import { createFlow } from "/lib/impact/flow.js";
import { createBlast } from "/lib/impact/blast.js";
import { createYielding } from "/lib/impact/yielding.js";
import { createStreetProps } from "/app/scenery/street_props.js";
import { createYards } from "/app/scenery/yards.js";
import { createRooftops } from "/app/scenery/rooftops.js";
import { createPowerlines } from "/app/scenery/powerlines.js";
import { createTrees } from "/app/scenery/trees.js";
import { createPedestrians } from "/app/scenery/pedestrians.js";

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

// A city's air: its boundary layer holds more haze than a clear day's in the
// country (lighting-api.js "The air's haze": turbidity 19 a fine day's 40 km,
// 40 a hazy one's 20 km), so the towers across it go blue-grey and the land
// past it into the horizon's sky.
const CITY_AIR = (t) => ({ ...SKY.afternoon.atmosphere, turbidity: t });
const SKY_PRESETS = {
    day:   { ...SKY.afternoon, atmosphere: CITY_AIR(16), exposure: { mode: 'auto', meter: 'incident' } },
    dusk:  { ...SKY.golden,    atmosphere: CITY_AIR(16), exposure: { mode: 'auto', meter: 'incident' } },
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
// The night sky's glow (scenery/night_sky.js: its horizon 1 in the panorama's
// units), and the haze the distance fades into by night, its horizon's colour.
const NIGHT_GLOW = 0.3;
const NIGHT_GLOW_FOG = [1.0 * NIGHT_GLOW * 0.7, 0.56 * NIGHT_GLOW * 0.7, 0.30 * NIGHT_GLOW * 0.7];

// (The ground the light bounces up from: a city's, asphalt and paving with
// its parks, not grass; a face turned down takes its colour.)
const sky = daylight(scene, { presets: SKY_PRESETS, order: ['day', 'dusk', 'night'], pcf: 3, ground: [0.10, 0.11, 0.09] });
sky.apply('day');
sky.setScale(16);

// Fair-weather heaps and a high veil drifting over the city on a westerly,
// their shade going over the streets (lib/nature/clouds.js); fewer by dusk,
// and few by night (they would be dark shapes on the city's glow).
const CLOUDS = { day: { cover: 0.42, ice: 0.45 }, dusk: { cover: 0.35, ice: 0.6 }, night: { cover: 0.1, ice: 0.1 } };
const CLOUD_WIND = [0.8, 0.6];
let clouds = null;
createClouds(scene, null, sky.sun).then((c) => { clouds = c; c.set(cloudsFor(timeMode)); });
// After rain (R): the streets, roofs and walls wet and glossy, the heaps
// thicker by day.
let wet = false;
const cloudsFor = (tm) => (wet && tm !== 'night' ? { ...CLOUDS[tm], cover: 0.72 } : CLOUDS[tm]);
function setWet(on) {
    wet = on;
    scene.setWetness(on ? 0.6 : 0);
    clouds?.set(cloudsFor(timeMode));
    document.getElementById('wetButton')?.classList.toggle('active', on);
}
// Contact shading at a room's scale (corners, under shelves and desks); from
// a street or the air it is under a pixel and costs the same.
scene.setSSAO({ enabled: true, radius: 0.6, intensity: 1, bias: 0.02 });
// Reflections of what is on screen in the glass: the street and the lit
// city across it (~0.15 ms).
scene.setSSR({ enabled: true, maxDistance: 600, steps: 96, thickness: 8 });

const cam = createFlyCamera(canvas, scene);

// The land first, before the city on it: the terrain without roads, which
// the city's are laid into once it has grown.
const terrain = createTerrainStream(scene, emptyGround(SITE.half));
// And past it, the country to the horizon.
const farLand = createFarLand(scene);
// Unified CPU physics world bridged directly to terrain_produce.bk (@cpu) and city.masses.
const LAYER_GROUND = 1, LAYER_MASS = 2;
const world = bro.dynamics.createWorld({ gravity: [0, -9.81, 0], workers: 'auto' });
const groundBody = world.addKernelField({
    kernel: terrain.groundKernel(),
    domain: 'plane',
    cell: 2.0,
    patchCells: 16,
    minHeight: -120,
    maxHeight: 400,
    layers: LAYER_GROUND,
});
let massTable = -1;
cam.setWorld(world, { mask: LAYER_GROUND | LAYER_MASS, ground: groundBody });
if (typeof AudioContext !== 'undefined') { try { globalThis.__metroAudioCtx = new AudioContext(); } catch (_) {} }
if (bro.audio?.bindWorld) {
    bro.audio.bindScene?.(scene);
    scene.bindAudioListenerToCamera?.(true);
    bro.audio.bindWorld(world);
    bro.audio.setBodyMaterial?.(world, groundBody, 'asphalt');
}
function syncGroundPhysics(center = null, radius = -1) {
    world.updateKernelField(groundBody, center ? { kernel: terrain.groundKernel(), center, radius } : { kernel: terrain.groundKernel() });
}
// The streets drawn on it as they are traced.
const growth = createGrowthView(scene, { height: terrainHeight });

let timeMode = 'day';
const palls = [];
// (Made at load, hidden till a strike takes one and hidden again when it has settled: made in
// the strike's frame, each was 1.2 ms of it, a frame already full.)
const idlePalls = [createPall(scene), createPall(scene)];
for (const p of idlePalls) p.node.visible = false;
let pallSun = 1;
let city = null;
let buildings = null;
let interiors = null;
let breakage = null;
// What a strike's blast overwhelms, thrown as chunks (lib/impact/flow.js, blast.js).
let flow = null, blast = null, yielding = null;
// The street furniture: lamps, signals, signs, benches (scenery/street_props.js).
let props = null;
let yards = null;
let roofs = null;
let power = null;
// The pigeons (scenery/birds.js), by the time of day's sun; when the last strike was.
let birds = null, lastStrike = -1e9;
const BIRD_DAY = { day: { elevation: 40, dark: 0 }, dusk: { elevation: 4, dark: 0.4 }, night: { elevation: -10, dark: 1 } };
// The street, park, yard and woods trees about the eye (scenery/trees.js).
let trees = null;
// The people on the sidewalks and in the parks about the eye (scenery/pedestrians.js).
let peds = null;
let beacons = null;
let asteroid = null;
// (Strikes done whose dust still hangs over the city.)
const fading = [];
const balls = [];
// The physics' clock (s): the world's steps, and the strikes' ages on it.
const STEP = 1 / 60;
let simT = 0, stepDebt = 0;

const statusEl = document.getElementById('status');
const loadStageEl = document.getElementById('loadStage');
const status = (s) => { if (statusEl) statusEl.textContent = s; if (loadStageEl) loadStageEl.textContent = s; };

// The loading screen (index.html #loading): over the scene till the city stands (`ready`) and
// nothing is left building, what is building listed as it goes: bro's (bro.building(): shaders,
// pipelines, kernels, their CPU builds, native code) and the scene's own (scene.pendingWork():
// the terrain's tiles, the shadow pages), the time since the page began. The scene renders
// behind it the while, so what its first frames need is built here, not in front of you.
const loadingEl = document.getElementById('loading');
const loadWorkEl = document.getElementById('loadWork'), loadTimeEl = document.getElementById('loadTime');
let standing = false;
const loadT0 = performance.now();
function building() {
    const lines = bro.building?.() ?? [];
    // (Pipelines are bro.building()'s too; the exposure settles in view.)
    for (const p of scene.pendingWork()) if (!p.startsWith('pipelines') && !p.startsWith('exposure')) lines.push(p);
    return lines;
}
function showLoading() {
    const lines = building();
    loadWorkEl.replaceChildren(...lines.map((l) => { const d = document.createElement('div'); d.className = 'busy'; d.textContent = l; return d; }));
    loadTimeEl.textContent = `${((performance.now() - loadT0) / 1000).toFixed(1)} s`;
    if (!standing || lines.length) { requestAnimationFrame(showLoading); return; }
    console.log(`metropolis: loaded in ${((performance.now() - loadT0) / 1000).toFixed(1)} s`);
    document.getElementById('hud').hidden = false;
    document.getElementById('hudHint').hidden = false;
    loadingEl.classList.add('gone');
    setTimeout(() => { loadingEl.hidden = true; }, 450);
}
requestAnimationFrame(showLoading);
const STAGES = { field: 'reading the land', streets: 'tracing the streets', graph: 'joining the roads', ground: 'grading the roads',
    lots: 'dividing the blocks', masses: 'designing the buildings', done: 'reading the city' };
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const until = async (ok, ms) => { const t = performance.now(); while (!ok() && performance.now() - t < ms) await nextFrame(); };

// The roads into the ground, and once the tiles under the traced lines are
// made again with them, the lines faded out.
let roadsLaid = null;
function layRoads(ground) {
    terrain.setGround(ground);
    syncGroundPhysics();
    roadsLaid ??= until(() => terrain.stats().pending === 0, 4000).then(() => growth.fade(1200));
    return roadsLaid;
}

// The city, staged so it can be watched growing (on a new seed, or a cold
// start that grows it here): streets traced on the land, the roads laid into
// the ground, the buildings rising from
// downtown out, then the rooms.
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
        syncGroundPhysics();
        growth.destroy();
    }
    // Register all city building masses into bro.dynamics as a lazy BVH InstanceTable.
    {
        const D = city.masses.data, n = city.masses.count;
        const rows = new Float32Array(n * 7);
        for (let i = 0; i < n; i++) {
            const k = i * MASS_FLOATS, o = i * 7;
            const h = D[k + 5], plinth = D[k + 9];
            rows[o] = D[k];
            rows[o + 1] = D[k + 1] + 0.5 * (h - plinth);
            rows[o + 2] = D[k + 2];
            rows[o + 3] = D[k + 3];
            rows[o + 4] = D[k + 4];
            rows[o + 5] = 0.5 * (h + plinth);
            rows[o + 6] = D[k + 6];
        }
        massTable = world.addInstanceTable({ shape: 'yawBox', data: rows, count: n, layers: LAYER_MASS, maxCached: 2048 });
    }
    // (Watched, made sunk: nothing stands until it rises.)
    const tl = perf.now();
    status('drawing the buildings');
    const [, b] = await Promise.all([terrain.whenReady(), createBuildingRenderer(scene, city.masses, readLib('city/building.bk'), { sunk: watch })]);
    const tb = perf.now();
    if (watch) b.rise({ from: [SITE.centers[0].x, SITE.centers[0].z], speed: 900 });
    buildings = b;
    buildings.setNight(NIGHT[timeMode]);
    terrain.node.setShaderBuffer('masses', b.masses);
    // The tall buildings' obstruction lights.
    beacons = await createBeacons(scene, city.masses, b.masses);
    beacons.setNight(NIGHT[timeMode]);
    if (watch) { status('raising the buildings'); await until(() => !b.rising, 60000); }
    // The interiors cut the open buildings' footprints out of the ground too.
    const tr = perf.now();
    status('furnishing the rooms');
    await nextFrame();
    interiors = createInteriors(scene, city.masses, b, [terrain.node], { groundAt: terrainHeight });
    const ti = perf.now();
    // (Told of no blast yet, here: told first in the first strike's frame, the buildings took
    // milliseconds of it.)
    b.setGlass?.([]);
    status('making the buildings breakable');
    breakage = await createBreakage(scene, world, city, b, interiors, massTable,
        { layers: LAYER_MASS, mask: LAYER_GROUND | LAYER_MASS, eye: () => cam.state().pos });
    flow = await createFlow(scene, { world, layers: LAYER_MASS, mask: LAYER_GROUND | LAYER_MASS });
    blast = createBlast({
        masses: city.masses.data, count: city.masses.count, flow,
        // (The ground about a strike in one native batch: the worker lands the chunks on it.)
        groundGrid: (x0, z0, cell, nx, nz) =>
            world.sampleFieldBatch(groundBody, null, new Float32Array(nx * nz), { grid: { origin: [x0, z0], cell, nx } }),
        // (Broken: drawn no more, met no more, woken or not.)
        onGone: (ids) => {
            buildings.hide(ids);
            for (const i of ids) world.setInstanceActive(massTable, i, false);
            breakage.takeMasses(ids);
        },
        // (Pushed hard, not overwhelmed: met as its structure where the eye is near.)
        onYield: (i, dir, v, t) => yielding.yieldTo(i, dir, v, t),
        onTiers: (s) => console.log(`metropolis: impact: ${s.crater} masses in the crater, ${s.flow} overwhelmed, ${s.yielded} pushed, ${s.chunks} chunks`),
    });
    yielding = createYielding({
        destruction: breakage.destruction, masses: city.masses.data, eye: () => cam.state().pos,
    });
    await blast.whenReady();
    status('standing the street furniture');
    props = await createStreetProps(scene, city, { groundBatch: (xz, out) => world.sampleFieldBatch(groundBody, xz, out) });
    yards = await createYards(scene, city, { groundBatch: (xz, out) => world.sampleFieldBatch(groundBody, xz, out) });
    roofs = await createRooftops(scene, city.masses, buildings.masses);
    power = await createPowerlines(scene, city, { groundBatch: (xz, out) => world.sampleFieldBatch(groundBody, xz, out), avoid: yards.onDrive });
    for (const o of [props, yards, power]) o.setNight(NIGHT[timeMode]);
    birds = await createBirds(scene, city, terrainHeight);
    if (!bro.app.argv.includes('--no-trees')) {
        status('planting the trees');
        trees = await createTrees(scene, city, { terrainHeight });
        trees.setNight(NIGHT[timeMode]);
        trees.update(cam.state().pos, simT);
    }
    if (!bro.app.argv.includes('--no-peds')) {
        status('peopling the streets');
        peds = await createPedestrians(scene, city, { groundBatch: (xz, out) => world.sampleFieldBatch(groundBody, xz, out),
            heightAt: terrainHeight, shelters: props.shelters, poles: props.lamps, treeSites: trees?.sites });
        peds.update(cam.state().pos, simT);
    }
    setTimeMode(timeMode);
    status('ready');
    // (Where the load went, after the city was read: what keeps the window waiting.)
    console.log(`metropolis: stood up in ${(perf.now() - tl).toFixed(0)} ms: buildings ${(tb - tl).toFixed(0)}, risen ${(tr - tb).toFixed(0)}, ` +
                `interiors ${(ti - tr).toFixed(0)}`);
})();
// (Stood up, or failed: the loading screen goes once what is building is done.)
ready.finally(() => { standing = true; if (loadStageEl) loadStageEl.textContent = 'finishing what is building'; });

const todButtons = [...document.querySelectorAll('#todButtons [data-tod]')];
for (const b of todButtons) b.addEventListener('click', () => setTimeMode(b.dataset.tod));
document.getElementById('wetButton')?.addEventListener('click', () => setWet(!wet));
function setTimeMode(tm) {
    if (!SKY_PRESETS[tm]) return;
    timeMode = tm;
    sky.apply(tm);
    // By night the city's own glow is the sky (scenery/night_sky.js), and the
    // distance fades into it.
    if (tm === 'night') {
        scene.setEnvironment({ hdr: nightSkyPath(), intensity: NIGHT_GLOW, rotation: 0 });
        scene.setFog({ start: 900, end: 16000, color: NIGHT_GLOW_FOG });
    }
    pallSun = 1;
    buildings?.setNight(NIGHT[tm]);
    props?.setNight(NIGHT[tm]);
    yards?.setNight(NIGHT[tm]);
    power?.setNight(NIGHT[tm]);
    trees?.setNight?.(NIGHT[tm]);
    peds?.setNight(NIGHT[tm]);
    breakage?.setNight(NIGHT[tm]);
    beacons?.setNight(NIGHT[tm]);
    clouds?.set(cloudsFor(tm));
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
    else if (k === 'r') setWet(!wet);
    else if (k === 'h') { const h = document.getElementById('hud'); h.hidden = !h.hidden; }
    else if (k === 'f') fireFromEye(2000, 0.6, 150);
    else if (k === 'g') fireFromEye(400000, 2.5, 90);
    else if (k === 'm') strike();
    else if (k === 'n') grow(randomSeed());
    else if (e.key === '[') grow(Math.max(0, SEED - 1));
    else if (e.key === ']') grow(SEED + 1);
});

// Where a ray from `o` along `d` first meets a mass's box or the graded/cratered
// ground (via bro.dynamics BVH + .bk field raycast), within `far` m:
// { t, mass, point, normal } (mass -1 for the ground), or null.
function rayCity(o, d, far, { ground = false } = {}) {
    const mask = ground ? LAYER_GROUND : (LAYER_GROUND | LAYER_MASS);
    const hit = world.stepping && world.raycastSnapshot
        ? world.raycastSnapshot(o, d, far, mask)
        : world.raycast(o, d, far, mask);
    if (!hit) return null;
    return { t: hit.distance, mass: hit.body === massTable ? hit.instance : -1, point: hit.point, normal: hit.normal };
}

// A ball of `mass` kg and `radius` m from just ahead of the eye, along its view at `speed`
// m/s: a body of the world's, falling as it flies, waking the buildings it nears into their
// structures (world/breakage.js), breaking what it strikes hard enough and rolling where it
// comes down. Gone after
// BALL_LIFE s, or once it has fallen off the land.
const BALL_LIFE = 60;
function fireFromEye(mass, radius, speed) {
    if (!city) return;
    const st = cam.state(), f = st.fwd;
    const o = [st.pos[0] + f[0] * (radius + 2), st.pos[1] + f[1] * (radius + 2), st.pos[2] + f[2] * (radius + 2)];
    const node = scene.createMesh({ mesh: bro.mesh.Mesh.sphere(1, 24, 16), color: [0.05, 0.05, 0.05], roughness: 0.6, castsShadow: true, name: 'ball' });
    node.setScale(radius, radius, radius);
    node.setPosition(...o);
    const body = world.addSphere({ position: o, radius, mass, friction: 0.6, restitution: 0.2, material: 'steel' });
    bro.audio?.setBodyMaterial?.(world, body, 'steel');
    world.setVelocity(body, f.map((x) => x * speed));
    balls.push({ node, body, r: radius, age: 0 });
}
// The world stepped at STEP on the frames' time (while anything moves in it or a building is
// woken), and the balls and broken buildings drawn where it has them. Each step runs on the
// world's own thread (stepAsync) while the page draws: when one is due, what the last did is
// taken (which waits for it, if it is still going), and the next begun; between, the page
// reads only the world's published snapshot, and draws a step behind. One step a frame at
// most: when a step costs more than the time it covers, the world slows rather than owe.
let stepped = false;
function stepWorld(dt) {
    if (!balls.length && !breakage?.active) {
        if (stepped) { world.join(); breakage?.afterStep(STEP); stepped = false; }
        stepDebt = 0;
        return;
    }
    stepDebt = Math.min(stepDebt + dt, 2 * STEP);
    if (stepDebt >= STEP) {
        if (stepped) breakage?.afterStep(STEP);
        for (let i = balls.length - 1; i >= 0; i--) {
            const b = balls[i], p = world.pose(b.body);
            if (b.age > BALL_LIFE || p[1] < world.sampleField(groundBody, p[0], p[2]) - 50) {
                world.removeBody(b.body); b.node.destroy?.(); balls.splice(i, 1);
            }
        }
        breakage?.hold(balls.map((b) => ({ p: world.pose(b.body), v: world.velocity(b.body), r: b.r })));
        world.stepAsync(STEP, 4);
        stepped = true;
        stepDebt -= STEP;
    }
    const alpha = Math.max(0, Math.min(1, stepDebt / STEP));
    breakage?.update(dt, alpha);
    for (const b of balls) {
        b.age += dt;
        const p = world.poseSnapshot(b.body, alpha);
        b.node.setPosition(p[0], p[1], p[2]);
        b.node.quaternion = [p[3], p[4], p[5], p[6]];
    }
}

// The last two impacts, for the windows their air blasts break, the power they take and the
// dust their palls lay (facade.bk's blown_at, dust_at): their age is sent to the buildings and
// the ground each frame until the pall has settled out (pall.js: 6 minutes), then left.
const blasts = [];
function updateGlass() {
    if (!blasts.length || blasts.every((b) => b.age > 361)) return;
    for (const b of blasts) b.age = simT - b.t0;
    buildings?.setGlass(blasts);
    terrain.setBlast(blasts[0].age, blasts[0].r);
}

// Each impact's dust pall (lib/impact/pall.js), on the physics' clock, until it has settled out
// (6 minutes; another strike meanwhile has its own beside it: one pall taken over by the next
// struck, the first's dust went in a frame); by night lit from below by its fires
// (asteroid.js: burning till 80 s, dying down over the last 20). Inside them the sun is
// dimmed by their dust over the eye (`pallSun`, the share left on the sun light;
// setTimeMode's preset sets the sun again, and it to 1). (Declared by timeMode.)
function updatePall(eye) {
    if (!palls.length && pallSun === 1) return;
    const d = sky.sun.direction, n = Math.hypot(d[0], d[1], d[2]) || 1, toSun = [-d[0] / n, -d[1] / n, -d[2] / n];
    let s = 1;
    for (let i = palls.length - 1; i >= 0; i--) {
        const P = palls[i], a = simT - P.t0;
        if (a > 360) { P.pall.node.visible = false; idlePalls.push(P.pall); palls.splice(i, 1); continue; }
        const f = 0.6 * NIGHT[timeMode] * Math.max(0, Math.min(1, (80 - a) / 20, a / 4));
        P.pall.setGlow([f, 0.45 * f, 0.12 * f]);
        P.pall.update(a);
        s *= P.pall.sunThrough(eye, toSun);
    }
    s = Math.max(0.02, s);
    if (Math.abs(s - pallSun) > 0.002) {
        sky.sun.intensity *= s / pallSun;
        pallSun = s;
        // (The incident meter dims the sun and sky it reads by the volume's own rays: on the sun
        // dimmed as well it counts the dust twice. Taken back in full the street inside stood
        // near black; left, washed out. Half is a camera's metering for a dim brown day.)
        const ex = sky.preset?.exposure ?? {};
        if (ex.mode === 'auto') scene.setExposure({ ...ex, compensation: (ex.compensation ?? 0) + 0.5 * Math.log2(s) });
    }
    for (const P of palls) P.pall.setSunLeft(pallSun);
}

// An impact at `p`: a crater `crater` m across dug into the ground (drawn, and the physics'
// ground), and its blast, `speed` m/s at the crater's rim falling as the square of the way
// out, met by each mass as it reaches it at FRONT m/s (lib/impact/blast.js): what stood in the
// crater thrown out of it, what the blast overwhelms broken and thrown, the glass broken out
// to `blast` m; `wrecked` how far out it throws what stands at 15 m/s.
const FRONT = 500;
function impact(p, { crater = 300, blast: reach = 1200, speed = 120 } = {}) {
    const r0 = crater / 2, depth = crater * 0.2;
    // (Each step's wall ms, logged: the strike's frame is the one to watch.)
    const clock = () => (globalThis.perf?.now ? globalThis.perf.now() : performance.now());
    const ms = [clock()];
    terrain.setCrater(p[0], p[2], r0, depth);
    ms.push(clock());
    syncGroundPhysics([p[0], 0, p[2]], r0 * 2.6);
    ms.push(clock());
    if (blast) {
        const b = blast.strike({ at: p, r0, speed, t: simT, front: FRONT });
        ms.push(clock());
        const d = ms.slice(1).map((m, i) => (m - ms[i]).toFixed(1));
        console.log(`metropolis: impact: crater ${d[0]} ms, ground ${d[1]} ms, blast ${d[2]} ms (the ground about it ${b.ground.toFixed(1)}, sent ${b.send.toFixed(1)})`);
    }
    const wrecked = r0 * Math.sqrt(speed / 15);
    props?.strike({ x: p[0], z: p[2], radius: r0, wrecked, t0: simT, front: FRONT });
    yards?.strike({ x: p[0], z: p[2], radius: r0, wrecked, t0: simT, front: FRONT });
    roofs?.strike({ x: p[0], z: p[2], wrecked, t0: simT });
    power?.strike({ x: p[0], z: p[2], radius: r0, wrecked, t0: simT, front: FRONT });
    peds?.strike({ x: p[0], z: p[2], wrecked, t0: simT, front: FRONT });
    lastStrike = simT;
    trees?.impact({ x: p[0], z: p[2], r0, depth, speed, wrecked, t0: simT, front: FRONT });
    return { x: p[0], z: p[2], radius: r0, depth, wrecked, blast: reach, speed, front: FRONT };
}

// An asteroid at where the eye looks on the ground (else downtown): seen coming for two
// seconds, then its impact there.
function strike(at, opts = {}) {
    if (!city || asteroid) return null;
    if (!at) {
        const st = cam.state(), f = st.fwd;
        const hit = f[1] < 0 ? world.raycast(st.pos, f, 12000, LAYER_GROUND) : null;
        if (hit) at = hit.point;
        const c = SITE.centers[0];
        at ??= [c.x, world.sampleField(groundBody, c.x, c.z), c.z];
    }
    const a = asteroid = createAsteroid(scene, {
        target: at, radius: opts.radius ?? 70, night: NIGHT[timeMode],
        onStrike: () => {
            const cr = impact(at, opts);
            a.ignite(cr.radius, cr.wrecked, (x, z) => world.sampleField(groundBody, x, z));
            blasts.unshift({ x: cr.x, z: cr.z, r: cr.wrecked, t0: simT, age: 0 });
            blasts.length = Math.min(blasts.length, 2);
            const pall = idlePalls.pop() ?? createPall(scene);
            pall.node.visible = true;
            pall.strike([cr.x, at[1], cr.z], cr.wrecked);
            palls.push({ pall, t0: simT });
        },
    });
    return at;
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
        `${mean.toFixed(2)} ms/frame (worst ${statWorst.toFixed(1)})  gpu ${Math.max(0, cs.gpuMs ?? 0).toFixed(2)} ms\n` +
        (balls.length ? `${balls.length} balls · physics ${world.snapshotStats.stepMs.toFixed(2)} ms a step\n` : '') +
        (city ? `${city.masses.buildings.length} buildings ·${(city.graph.edges.reduce((a, e) => a + e.len, 0) / 1000).toFixed(0)} km of road\n` : `${growth.lines} streets traced\n`) +
        `x ${st.pos[0].toFixed(0)} z ${st.pos[2].toFixed(0)} · ${agl.toFixed(0)} m up`;
    statFrames = 0; statWorst = 0;
}

// The view the tile cache selects for: use window.innerWidth/Height directly
// (canvas fills 100vw x 100vh) so reading it does not force synchronous DOM
// layout after showStats() dirties the HUD text every 500 ms.
const viewOf = (st) => ({ width: window.innerWidth || canvas.width, height: window.innerHeight || canvas.height, fov: st.fov });

let last = performance.now();
// The tick's parts timed on the wall's clock, and the slowest tick's kept: { ms, at (simT),
// parts: { name: ms } } (a headless run's performance.now() rides its virtual clock).
const wall = () => (globalThis.perf?.now ? globalThis.perf.now() : performance.now());
let worstTick = { ms: 0, at: 0, parts: {} };
function tick() {
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.0001, (now - last) / 1000));
    last = now;
    const parts = {};
    let w = wall();
    const t0 = w;
    const part = (name) => { const x = wall(); parts[name] = x - w; w = x; };
    cam.update(dt);
    const st = cam.state();
    part('camera');
    terrain.update(st.pos, st.fwd, st.up, viewOf(st));
    sky.update(dt);
    clouds?.update(dt, CLOUD_WIND, st.pos);
    interiors?.update(st.pos, NIGHT[timeMode], dt);
    breakage?.setEye(st.pos);
    part('terrain, sky, interiors');
    simT += dt;
    trees?.update(st.pos, simT);
    part('trees');
    stepWorld(dt);
    part('world');
    blast?.update(simT);
    part('blast');
    flow?.update(simT);
    part('flow');
    yielding?.update(simT);
    part('yielding');
    asteroid?.update(dt);
    // (A strike done, its dust still hangs: another may come meanwhile.)
    if (asteroid?.done) { fading.push(asteroid); asteroid = null; }
    for (let i = fading.length - 1; i >= 0; i--) { fading[i].update(dt); if (fading[i].gone) { fading[i].destroy(); fading.splice(i, 1); } }
    part('asteroid');
    updateGlass();
    props?.update(simT);
    yards?.update(simT);
    roofs?.update(simT);
    power?.update(simT);
    peds?.update(st.pos, simT);
    // (The pigeons are off for two minutes after a strike.)
    birds?.update(dt, st.pos, BIRD_DAY[timeMode], simT - lastStrike < 120);
    updatePall(st.pos);
    buildings?.update(dt);
    growth.update(dt);
    showStats(dt, st);
    part('glass, pall, buildings, hud');
    if (w - t0 > worstTick.ms) worstTick = { ms: w - t0, at: simT, parts };
    requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
if (bro.app.argv.includes('--bench')) ready.then(() => import('./tests/bench_window.js')).then((b) => b.run(globalThis.__metropolis));

globalThis.__metropolis = {
    scene, sky, terrain, cam, world, groundBody, get massTable() { return massTable; }, seed: SEED, site: SITE, growSeed: grow, get city() { return city; }, get ground() { return city?.ground; }, get interiors() { return interiors; }, get buildings() { return buildings; }, get breakage() { return breakage; }, get flow() { return flow; }, get blast() { return blast; }, get yielding() { return yielding; }, get props() { return props; }, get yards() { return yards; }, get roofs() { return roofs; }, get power() { return power; },
    get clouds() { return clouds; }, get beacons() { return beacons; }, get birds() { return birds; }, get trees() { return trees; }, get peds() { return peds; },
    /** The slowest tick yet { ms, at, parts } (resetWorstTick() to start over). */
    get worstTick() { return worstTick; }, resetWorstTick() { worstTick = { ms: 0, at: 0, parts: {} }; }, get palls() { return palls; },
    fireFromEye, get balls() { return balls; }, rayCity, impact, get asteroid() { return asteroid; }, strike,
    whenReady: () => ready,
    setTimeMode, setWet,
    setPose: (pos, yaw, pitch) => {
        cam.setPose(pos, yaw, pitch);
        const st = cam.state();
        terrain.update(st.pos, st.fwd, st.up, viewOf(st));
        trees?.update(st.pos);
        peds?.update(st.pos);
    },
    lookAt(eye, target) {
        const dx = target[0] - eye[0], dy = target[1] - eye[1], dz = target[2] - eye[2];
        this.setPose(eye, Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
    },
};
