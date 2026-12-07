// Metropolis: a city grown from its land, where the land will carry one
// (world/site.js). A street field (tensor streamlines shaped by the hills and
// the district cores) traces the roads; the blocks between them fill with
// lots by zone; every building is composed of masses (podiums, shafts, wings,
// roofs, plant), each one record the GPU draws with its facade and rooms
// (lib/city). Terrain streams through bro.tiles; the sky is lib/kit's daylight.
// It is flown over (WASD, drag to look). The whole city is bodies on the GPU
// (lib/wreck): a shot fired from the eye (F, G) cuts what it strikes into
// bonded chunks and knocks them loose, and an asteroid (M) levels downtown;
// what nothing holds up any more falls.

import { SKY, daylight } from "/lib/kit/sky.js";
import { loadOrGenerateCity, growInWorker } from "/lib/city/cache.js";
import { createBuildingRenderer } from "/lib/city/building_render.js";
import { createTrafficRenderer } from "/lib/city/traffic_render.js";
import { createInteriors } from "/lib/city/interior.js";
import { MASS_FLOATS } from "/lib/city/buildings.js";
import { createWreck } from "/lib/wreck/solver.js";
import { createWreckSound } from "/lib/wreck/sound.js";
import { createAsteroid } from "/lib/wreck/asteroid.js";
import { createPall } from "/lib/wreck/pall.js";
import { createGrowthView } from "/lib/city/growth_view.js";
import { emptyGround } from "/lib/city/ground.js";
import { terrainHeight } from "/app/world/terrain_field.js";
import { makeSite, chosenSeed, growSeed, takeCarry, siteView } from "/app/world/site.js";
import { createTerrainStream } from "/app/world/terrain_stream.js";
import { createFlyCamera } from "/app/player/fly.js";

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

// The land first, before the city on it: the terrain without roads, which
// the city's are laid into once it has grown.
const terrain = createTerrainStream(scene, emptyGround(SITE.half));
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
let cars = null;
let interiors = null;
let wreck = null, wreckSound = null, asteroid = null;
// (Strikes done whose dust still hangs over the city.)
const fading = [];
const balls = [];
// (How many balls each of the wreck's ball numbers has been: a ball whose number a later one took is dropped.)
const ballGen = [];
const BALL_HAND = 0.1;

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
        createTrafficRenderer(scene, city.graph, city.field.density, readLib('city/car.bk'), { count: 12000, lines: city.transit, masses: city.masses }).then((t) => { cars = t; }),
    ];
    // (Watched, made sunk: nothing stands until it rises.)
    const tl = perf.now();
    status('drawing the buildings');
    const [, b] = await Promise.all([terrain.whenReady(), createBuildingRenderer(scene, city.masses, readLib('city/building.bk'), { sunk: watch })]);
    const tb = perf.now();
    if (watch) b.rise({ from: [SITE.centers[0].x, SITE.centers[0].z], speed: 900 });
    buildings = b;
    buildings.setNight(NIGHT[timeMode]);
    terrain.node.setShaderBuffer('masses', b.masses);
    if (watch) { status('raising the buildings'); await until(() => !b.rising, 60000); }
    // The interiors cut the open buildings' footprints out of the ground too.
    const tr = perf.now();
    status('furnishing the rooms');
    await nextFrame();
    interiors = createInteriors(scene, city.masses, b, [terrain.node], { groundAt: terrainHeight });
    const ti = perf.now();
    // The whole city as bodies on the GPU, for shots (F, G) and an asteroid's strike (M).
    // (--wreck-hz n, --wreck-substeps N, --wreck-every N, --wreck-cell m: the wreck's step and
    // broadphase, for measuring it.)
    const wa = (f) => { const i = bro.app.argv.indexOf(f); return i >= 0 ? Number(bro.app.argv[i + 1]) : undefined; };
    status('making the city breakable');
    wreck = await createWreck(scene, city, b, { hz: wa('--wreck-hz'), substeps: wa('--wreck-substeps'), every: wa('--wreck-every'), cell: wa('--wreck-cell'),
                                                grit: wa('--wreck-grit'), onRubble: (pts, r) => cars?.block(pts, r) });
    wreck.setNight(NIGHT[timeMode]);
    // (Told of no blast yet, here: told first in the first strike's frame, the buildings and the
    // wreck took 2.8 ms of it; 0.3 since.)
    wreck.setGlass([]); b.setGlass?.([]);
    // (What breaks and lands heard where it does: --mute for none.)
    if (!bro.app.argv.includes('--mute')) wreckSound = createWreckSound(scene, wreck);
    const tw = perf.now();
    status('starting the traffic');
    await Promise.all(roads);
    setTimeMode(timeMode);
    status('ready');
    // (Where the load went, after the city was read: what keeps the window waiting.)
    console.log(`metropolis: stood up in ${(perf.now() - tl).toFixed(0)} ms: buildings ${(tb - tl).toFixed(0)}, risen ${(tr - tb).toFixed(0)}, ` +
                `interiors ${(ti - tr).toFixed(0)}, wreck ${(tw - ti).toFixed(0)}, traffic after ${(perf.now() - tw).toFixed(0)}`);
})();
// (Stood up, or failed: the loading screen goes once what is building is done.)
ready.finally(() => { standing = true; if (loadStageEl) loadStageEl.textContent = 'finishing what is building'; });

const todButtons = [...document.querySelectorAll('#todButtons [data-tod]')];
for (const b of todButtons) b.addEventListener('click', () => setTimeMode(b.dataset.tod));
function setTimeMode(tm) {
    if (!SKY_PRESETS[tm]) return;
    timeMode = tm;
    sky.apply(tm);
    pallSun = 1;
    buildings?.setNight(NIGHT[tm]);
    cars?.setNight(NIGHT[tm]);
    wreck?.setNight(NIGHT[tm]);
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
    else if (k === 'm') strike();
    else if (k === 'n') grow(randomSeed());
    else if (e.key === '[') grow(Math.max(0, SEED - 1));
    else if (e.key === ']') grow(SEED + 1);
});

// Where a ray from `o` along unit `d` first meets a mass's box as the city
// was built (or the ground; the ground alone with `ground`), within `far` m:
// { t, mass } (mass -1 for the ground), or null.
function rayCity(o, d, far, { ground = false } = {}) {
    const D = city.masses.data;
    let best = far, hit = -1;
    // (One slab of the box: narrows [t0, t1] to where the ray is within [lo, hi] along it.)
    let t0 = 0, t1 = 0;
    const slab = (p, v, lo, hi) => {
        if (Math.abs(v) < 1e-9) { if (p < lo || p > hi) t0 = Infinity; return; }
        let a = (lo - p) / v, b = (hi - p) / v;
        if (a > b) { const x = a; a = b; b = x; }
        if (a > t0) t0 = a;
        if (b < t1) t1 = b;
    };
    for (let i = 0, n = ground ? 0 : city.masses.count; i < n; i++) {
        const k = i * MASS_FLOATS, hw = D[k + 4], h = D[k + 5], hd = D[k + 6];
        // (Passed by when the ray misses the sphere about the box, or meets it past the best.)
        const rx = o[0] - D[k], ry = o[1] - D[k + 1] - 0.5 * h, rz = o[2] - D[k + 2];
        const along = -(rx * d[0] + ry * d[1] + rz * d[2]), rr = hw * hw + 0.25 * h * h + hd * hd;
        if (rx * rx + ry * ry + rz * rz - along * along > rr) continue;
        if (along - Math.sqrt(rr) > best) continue;
        const c = Math.cos(D[k + 3]), s = Math.sin(D[k + 3]);
        // (In the mass's frame: local x = c wx - s wz, z = s wx + c wz, about its foot.)
        t0 = 0; t1 = best;
        slab(c * rx - s * rz, c * d[0] - s * d[2], -hw, hw);
        slab(ry + 0.5 * h, d[1], 0, h);
        slab(s * rx + c * rz, s * d[0] + c * d[2], -hd, hd);
        if (t0 <= t1 && t0 < best) { best = t0; hit = i; }
    }
    if (hit < 0) {
        for (let t = 5; t < best; t *= 1.03) {
            if (o[1] + d[1] * t <= city.graded(o[0] + d[0] * t, o[2] + d[2] * t)) return { t, mass: -1 };
        }
        return null;
    }
    return { t: best, mass: hit };
}

// A ball of `mass` kg and `radius` m from just ahead of the eye, along its
// view at `speed` m/s: seen flying to what it strikes (the wreck's bodies as
// they are now, standing, fallen or broken, else the ground), and there the
// wreck's shot (its reach and the speed it throws chunks at from the ball's
// energy and the chunks' weight).
function fireFromEye(mass, radius, speed) {
    if (!wreck) return null;
    const st = cam.state(), f = st.fwd;
    const o = [st.pos[0] + f[0] * (radius + 2), st.pos[1] + f[1] * (radius + 2), st.pos[2] + f[2] * (radius + 2)];
    const far = 6000, ground = rayCity(o, f, far, { ground: true });
    const node = scene.createMesh({ mesh: bro.mesh.Mesh.sphere(1, 24, 16), color: [0.05, 0.05, 0.05], roughness: 0.6, castsShadow: true, name: 'ball' });
    node.setScale(radius, radius, radius);
    node.setPosition(...o);
    const energy = 0.5 * mass * speed * speed;
    // (Where it meets the wreck is read back a frame or two on: till then it waits.)
    const ray = wreck.ray(o, f, ground ? ground.t : far);
    balls.push({ node, o, f, speed, t: 0, end: ground ? ground.t : 3 * speed, strikes: false, ground: !!ground, ray, radius, mass,
                 // (As far in as its energy pays for: lib/wreck/shape.bk's reach_of, half of it spent.)
                 reach: Math.min(20, Math.cbrt(0.5 * energy / 2.7e6)), throwAt: Math.max(8, speed * mass / (mass + 2e5)) });
    return ground;
}
function updateBalls(dt) {
    for (let i = balls.length - 1; i >= 0; i--) {
        const b = balls[i];
        // (Held where it was fired till the wreck's ray is back, a frame or two: one flying on
        // meanwhile was inside the wall by then, and struck nothing there.)
        if (b.ray?.ready) {
            if (b.ray.t < b.end) { b.end = Math.max(0, b.ray.t - b.radius * 0.5); b.strikes = true; }
            b.ray = null;
        }
        // (Struck: a body of the wreck's now, drawn where it is, till it is gone or its number is
        // taken by a ball thrown since.)
        if (b.id !== undefined) {
            const p = wreck.ballPose(b.id);
            if (p[3] >= 0) { b.placed = true; b.node.setPosition(p[0], p[1], p[2]); b.node.quaternion = [p[4], p[5], p[6], p[7]]; }
            if ((b.placed && p[3] < 0) || b.gen !== ballGen[b.id]) { b.node.destroy?.(); balls.splice(i, 1); }
            continue;
        }
        b.t = Math.min(b.ray ? 0 : b.end, b.t + b.speed * dt);
        b.node.setPosition(b.o[0] + b.f[0] * b.t, b.o[1] + b.f[1] * b.t, b.o[2] + b.f[2] * b.t);
        if (b.hand !== undefined) {
            if ((b.hand -= dt) > 0) continue;
            const v = b.speed, p = [b.o[0] + b.f[0] * b.t, b.o[1] + b.f[1] * b.t, b.o[2] + b.f[2] * b.t];
            // (Its lowest corner clear of the ground: struck low, its path went on into it.)
            p[1] = Math.max(p[1], city.graded(p[0], p[2]) + b.radius * 1.45);
            b.id = wreck.ball({ position: p, velocity: [b.f[0] * v, b.f[1] * v, b.f[2] * v], mass: b.mass, radius: b.radius });
            b.gen = ballGen[b.id] = (ballGen[b.id] ?? 0) + 1;
            continue;
        }
        if (b.ray || b.t < b.end) continue;
        if (b.strikes) {
            const at = [b.o[0] + b.f[0] * b.t, b.o[1] + b.f[1] * b.t, b.o[2] + b.f[2] * b.t];
            wreck.shot({ position: at, dir: b.f, reach: b.reach, speed: b.throwAt });
            // (It goes on, through the break it made, at what of its speed the blow left it:
            // what it struck thrown at throwAt took the rest.)
            // (On its own path for BALL_HAND s first, into the break: what it broke is made a job
            // or two on, and a body handed over at once met the building whole there and stopped.)
            const v = Math.max(0, b.speed - b.throwAt) * 0.7;
            // (No further than the break goes.)
            b.o = at; b.t = 0; b.speed = v; b.end = b.reach; b.strikes = false; b.hand = BALL_HAND;
            continue;
        }
        // (Come down on the ground: the wreck's from there, at its speed, to bounce, roll and
        // strike what it comes to. Its lowest corner clear of the ground where it came down.)
        if (b.ground && b.id === undefined) {
            const at = [b.o[0] + b.f[0] * b.t, b.o[1] + b.f[1] * b.t + b.radius * 1.45, b.o[2] + b.f[2] * b.t];
            b.id = wreck.ball({ position: at, velocity: b.f.map((v) => v * b.speed), mass: b.mass, radius: b.radius });
            b.gen = ballGen[b.id] = (ballGen[b.id] ?? 0) + 1;
            continue;
        }
        b.node.destroy?.();
        balls.splice(i, 1);
    }
}

// The last two impacts, for the windows their air blasts break, the power they take and the
// dust their palls lay (facade.bk's blown_at, dust_at): their age is sent to the buildings, the
// wreck's pieces and the ground each frame until the pall has settled out (pall.js: 6 minutes),
// then left.
const blasts = [];
function updateGlass() {
    if (!blasts.length || blasts.every((b) => b.age > 361)) return;
    for (const b of blasts) b.age = (wreck?.stats.physT ?? 0) - b.t0;
    buildings?.setGlass(blasts);
    wreck?.setGlass(blasts);
    terrain.setBlast(blasts[0].age, blasts[0].r);
    cars?.setBlast([blasts[0].x, blasts[0].z, blasts[0].age, blasts[0].r]);
}

// Each impact's dust pall (lib/wreck/pall.js), on the physics' clock, until it has settled out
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
        const P = palls[i], a = (wreck?.stats.physT ?? 0) - P.t0;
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

// An asteroid at where the eye looks on the ground (else downtown): seen coming for two
// seconds, then the wreck's impact there (its crater dug into the ground drawn too).
function strike(at, opts = {}) {
    if (!wreck || asteroid) return null;
    if (!at) {
        const st = cam.state(), f = st.fwd;
        at = null;
        for (let s = 20; s < 12000 && f[1] < 0; s *= 1.05) {
            const x = st.pos[0] + f[0] * s, y = st.pos[1] + f[1] * s, z = st.pos[2] + f[2] * s;
            if (y <= city.graded(x, z)) { at = [x, city.graded(x, z), z]; break; }
        }
        const c = SITE.centers[0];
        at ??= [c.x, city.graded(c.x, c.z), c.z];
    }
    const a = asteroid = createAsteroid(scene, {
        target: at, radius: opts.radius ?? 70, night: NIGHT[timeMode],
        onStrike: () => {
            const cr = wreck.impact({ ...opts, position: at });
            terrain.setCrater(cr.x, cr.z, cr.radius, cr.depth);
            a.ignite(cr.radius, cr.wrecked, (x, z) => city.graded(x, z));
            cars?.blast({ x: cr.x, z: cr.z, r0: cr.radius, r1: cr.blast, speed: cr.speed, front: cr.front, wrecked: cr.wrecked });
            blasts.unshift({ x: cr.x, z: cr.z, r: cr.wrecked, t0: wreck.stats.physT ?? 0, age: 0 });
            blasts.length = Math.min(blasts.length, 2);
            const pall = idlePalls.pop() ?? createPall(scene);
            pall.node.visible = true;
            pall.strike([cr.x, at[1], cr.z], cr.wrecked);
            palls.push({ pall, t0: wreck.stats.physT ?? 0 });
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
        (wreck?.stats.steps ? `wreck: ${wreck.stats.awake} of ${wreck.stats.bodies} bodies awake, ${(100 * (wreck.stats.movingVolume ?? 0) / Math.max(1, wreck.stats.volume ?? 0)).toFixed(0)}% of the city moving\n` : '') +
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
    cam.update(dt);
    const st = cam.state();
    terrain.update(st.pos, st.fwd, st.up, viewOf(st));
    sky.update(dt);
    cars?.update(dt, st.pos, st.fwd);
    interiors?.update(st.pos, NIGHT[timeMode], dt);
    updateBalls(dt);
    asteroid?.update(dt);
    // (A strike done, its dust still hangs: another may come meanwhile.)
    if (asteroid?.done) { fading.push(asteroid); asteroid = null; }
    for (let i = fading.length - 1; i >= 0; i--) { fading[i].update(dt); if (fading[i].gone) { fading[i].destroy(); fading.splice(i, 1); } }
    wreck?.update(dt);
    updateGlass();
    updatePall(st.pos);
    // (The cars a blast throws heard crashing with the wreck.)
    if (wreckSound && cars) wreckSound.add(cars.takeCrashes());
    wreckSound?.update();
    buildings?.update(dt);
    growth.update(dt);
    showStats(dt, st);
    requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
if (bro.app.argv.includes('--bench')) ready.then(() => import('./tests/bench_window.js')).then((b) => b.run(globalThis.__metropolis));

globalThis.__metropolis = {
    scene, sky, terrain, cam, seed: SEED, site: SITE, growSeed: grow, get city() { return city; }, get ground() { return city?.ground; }, get cars() { return cars; }, get interiors() { return interiors; }, get buildings() { return buildings; },
    fireFromEye, rayCity, get wreck() { return wreck; }, get wreckSound() { return wreckSound; }, get asteroid() { return asteroid; }, strike,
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
};
