// creek.js — builds the creek in a scene: its ground, stones, plants, log,
// water and mist, under the hour's light and the sky's clouds.
import { createDay } from "/lib/nature/day.js";
import { createYear } from "/lib/nature/year.js";
import { createClouds } from "/lib/nature/clouds.js";
import { createBreeze } from "/lib/nature/wind.js";
import { createWeather } from "/lib/nature/weather.js";
import { grid, hook } from "/lib/nature/build.js";
import { createHaze } from "/lib/nature/haze.js";
import { layered, loadScan } from "/lib/nature/scans.js";
import { createTerrain } from "/lib/nature/terrain.js";
import { createWoods } from "/lib/nature/walk.js";
import { createBirds } from "/app/birds.js";
import { createDipper, topOf } from "/app/dipper.js";
import { createDeer } from "/app/deer.js";
import { createHeron } from "/app/heron.js";
import { createGeese } from "/app/geese.js";
import { createFinches } from "/app/finches.js";
import { createLife } from "/app/life.js";
import { createStirs } from "/app/stirs.js";
import { createLeaves } from "/app/leaves.js";
import { createLamps } from "/lib/nature/lamps.js";
import { createFire } from "/app/fire.js";
import { createFireflies } from "/app/fireflies.js";
import { noise, smooth, middle, halfWidth, landAt, soilAt, told, REACH, HEARTH } from "/app/land.js";
import { laying } from "/app/around.js";
import { createStones, BOULDERS } from "/app/stones.js";
import { createGrass, createTrees } from "/app/plants.js";
import { createHerbs } from "/app/herbs.js";
import { createLog, dripsOf } from "/app/log.js";
import { createBirches } from "/app/birch.js";
import { createDrips } from "/app/drips.js";
import { createDragonflies } from "/app/dragonflies.js";
import { createWebs } from "/app/webs.js";
import { createMoss } from "/app/moss.js";

// The sun's and the moon's ways over the glen (day.js). They are drawn for
// this glen, which opens to the sky only up the stream and down: the sun goes
// down, and the moon comes up, where it opens.
const SUN = [[6, 2, 22], [8, 21, 16], [13, 62, -120], [17, 32, -280], [19.5, 6, -350], [20.5, -2.2, -357], [21.2, -7, -358], [22.5, -16, -356], [25, -24, -350], [28, -12, -342], [30, 2, -338]];
// (The moon climbs quickly: while it is low, all that stands up out of the
// dark is lit and the ground it stands on is not, and trees look to glow.)
const MOON = [[21, -0.5, 3], [21.6, 2.4, 4], [22.2, 13, 8], [23, 20, 13], [26, 42, 90], [28.4, 6, 178], [30, -8, 182]];

/** The ground's height as drawn near by, the scans' relief on it: land.bk's `ground`. */
const groundOf = (scans) => (x, z) => {
    const soil = soilAt(x, z);
    return landAt(x, z) + (1 - soil) * 0.02 * scans.gravel.at(x / scans.gravel.size, z / scans.gravel.size) + soil * 0.035 * scans.litter.at(x / scans.litter.size, z / scans.litter.size);
};

// The boulders the stream parts round, as circles at the waterline.
const PARTING = BOULDERS.map(([side, z, size]) => ({ x: middle(z) + side, z, a: size * 1.15 })).filter((b) => landAt(b.x, b.z) < 0);

/** The current at (x, z), `across` from the middle: out = [vx, vz, how broken the water is]. */
function currentAt(x, z, across, depth, out) {
    const bend = (middle(z + 0.1) - middle(z - 0.1)) / 0.2, l = Math.hypot(bend, 1), t = across / (halfWidth(z) + 0.05);
    const speed = 0.12 + 0.7 * Math.max(0, 1 - t * t);
    let vx = speed * bend / l, vz = speed / l, broken = 0.25 * smooth(0.2, 0.05, depth);
    for (const b of PARTING) {
        const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz);
        if (d > 5 * b.a) continue;
        // Parted as ideal water round a post, slack and churned in its lee.
        const nx = dx / (d || 1), nz = dz / (d || 1), k = Math.min(1, (b.a / d) ** 2), along = vx * nx + vz * nz;
        vx -= k * (2 * along * nx - vx); vz -= k * (2 * along * nz - vz);
        const lee = dz > 0 ? Math.exp(-(((dx - dz * bend) / (b.a * 0.9)) ** 2)) * Math.exp(-dz / (2.2 * b.a)) : 0;
        vx *= 1 - 0.7 * lee; vz *= 1 - 0.7 * lee;
        broken += 0.8 * lee + 0.7 * Math.exp(-(((d - b.a) / (0.3 * b.a)) ** 2));
    }
    out[0] = vx; out[1] = vz; out[2] = Math.min(1, broken + 0.25 + 0.35 * noise(x * 0.8, 2.2, z * 0.5));
}

async function createWater(scene) {
    const flow = [0, 0, 0];
    const node = scene.createMesh({
        name: 'water', color: [0.04, 0.05, 0.03, 0.5], roughness: 0.04, castsShadow: false, restless: true,
        data: grid(60, 1400, (u, v, o) => {
            const t = v * 2 - 1, z = 620 * Math.sinh(4 * t) / Math.sinh(4), across = (u - 0.5) * 2 * (halfWidth(z) + 0.35), x = middle(z) + across, depth = -landAt(x, z);
            currentAt(x, z, across, depth, flow);
            o.p[0] = x; o.p[1] = 0; o.p[2] = z;
            o.uv[0] = across; o.uv[1] = z;
            o.c[0] = Math.max(0, depth); o.c[1] = Math.max(0, flow[2]); o.c[2] = flow[0]; o.c[3] = flow[1];
        }),
    });
    await hook(node, 'water');
    return node;
}

/** How many of the sorts laid about the eye have their turn in a frame. */
const EACH = 5;

/** `step(part)` is told each of loading.js's parts as it is begun, and waited for. */
export async function createCreek(scene, step) {
    await step('land');
    const scans = Object.fromEntries(['gravel', 'litter', 'earth', 'grass', 'rock', 'cliff', 'moss', 'bark'].map((n) => [n, loadScan(n)]));
    const groundAt = groundOf(scans);
    // What follows the eye, laid about it as it goes.
    const maps = layered([scans.gravel, scans.litter, scans.earth, scans.grass, scans.cliff]);
    const terrain = await createTerrain(scene, laying, {
        relief: [scans.gravel, scans.litter],
        uniforms: { sizes: [scans.gravel.size, scans.litter.size, scans.earth.size, scans.grass.size], rock_size: scans.cliff.size, fine: 0.5, reach: REACH, hearth: [HEARTH.x, HEARTH.z] },
        textures: { scans: maps.matter, reliefs: maps.relief, told },
    });
    const about = [terrain.update];
    const ground = terrain.node;
    await step('stones');
    const mossy = [], stones = await createStones(scene, scans, about, mossy);
    // (The boulders are the mossy ones so far: those the water comes round.)
    const perches = mossy.map(topOf).filter(([x, y, z]) => y > 0.05 && Math.abs(x - middle(z)) < halfWidth(z) + 0.5);
    await step('trees');
    const trees = await createTrees(scene, scans);
    await step('birches');
    const birches = await createBirches(scene, scans, trees.stands);
    trees.push(...birches.nodes);
    const round = createWoods(trees.spruces, trees.stands.slice(trees.spruces.length));
    await step('grass');
    const grass = await createGrass(scene, scans, about, round);
    await step('herbs');
    const herbs = await createHerbs(scene, about);
    await step('log');
    const log = await createLog(scene, scans, mossy), moss = await createMoss(scene, scans, mossy);
    await step('water');
    const water = await createWater(scene);

    const sun = scene.createLight({ type: 'directional', castsShadow: true });
    // (Blades, needles and shingle are finer than a pixel: gathered over
    // renders they settle, for half of what four samples each cost.)
    scene.setTemporalAA({ sharpness: 0.4 });
    // (Looked up no farther off a surface, nor spread wider, than a blade of
    // grass lies over the soil and is broad, or the turf has no shadows in it.)
    sun.shadowNormalBias = 0.003;
    scene.setShadowQuality({ pcfTaps: 3 });
    scene.setSSAO({ radius: 0.15, intensity: 1, bias: 0.005 });
    scene.setBounce({ voxel: 0.1 });
    scene.setSSR({ enabled: true, maxDistance: 40, steps: 48, thickness: 0.25 });
    // Drawn in this order: the clouds, and the mist before them.
    await step('sky');
    const clouds = await createClouds(scene, water, sun), breeze = createBreeze(scene);
    const haze = await createHaze(scene, { density: 0.0045, height: 3.6, water: [water] });
    const fire = await createFire(scene, scans, clouds.field, water);
    // (It is lit as the sun goes: there to sit by while the sky is still bright.)
    const day = createDay(scene, { sun, ground: [0.09, 0.1, 0.06], haze, clouds, sunWay: SUN, moonWay: MOON, onTurn: (now) => { fire.dusk = smooth(0.08, 0.3, now.dark); } });
    const fireflies = await createFireflies(scene);
    await step('birds');
    const birds = await createBirds(scene), dipper = await createDipper(scene, perches), life = await createLife(scene, { fire, breeze });
    await step('deer');
    const deer = await createDeer(scene, trees.stands), heron = await createHeron(scene), finches = await createFinches(scene, { stands: trees.stands, groundAt });
    await step('leaves');
    const leaves = await createLeaves(scene, { current: currentAt, breeze, groundAt, birches: birches.standing });
    const lamps = createLamps(scene, 1), weather = await createWeather(scene, { day, breeze, lamps, groundAt });
    lamps.add(fire.light);
    const geese = await createGeese(scene), stirs = createStirs(water, currentAt);
    life.trout.onRise = heron.onStir = ([x, , z], hard) => stirs.at(x, z, hard);
    deer.onDrink = (d) => stirs.at(d.x + 1.05 * Math.sin(d.yaw), d.z + 1.05 * Math.cos(d.yaw), 0.35);
    const dragonflies = await createDragonflies(scene, groundAt);
    const drips = await createDrips(scene, dripsOf(), trees.stands);
    drips.onDrop = ([x, , z]) => stirs.at(x, z, 0.35);
    // The dew settles through the night and is gone by noon; a shower leaves as much.
    const webs = await createWebs(scene, log.boughs), bedewed = [webs, ...grass.filter((n) => /sward|lip/.test(n.name))];
    const leafy = [...birches.nodes, ...grass.filter((n) => /scrub/.test(n.name))];
    const year = createYear(scene, {
        plants: [ground, ...birches.nodes, ...grass.filter((n) => n.name !== 'roots'), ...herbs], others: [leaves.lying, leaves.fall],
        onTurn: (now) => { day.setYear(now); water.setShaderUniform('frost', now.ice); },
    });
    year.apply(year.at);
    let dew = -1, through = -1;
    const settle = () => {
        const lit = Math.round((1 - 0.8 * smooth(-5, -10, day.elevation)) * 50) / 50;
        if (lit !== through) for (const n of leafy) n.setShaderUniform('through', through = lit);
        const { elevation: el, hour } = day, night = smooth(-2, -14, el), morning = hour < 12 && hour > 3 ? smooth(48, 24, el) : 0;
        const now = Math.round(Math.max(night * 0.6, morning, weather.wet * 0.85) * (1 - day.cold) * 50) / 50;
        if (now !== dew) for (const n of bedewed) n.setShaderUniform('dew', dew = now);
    };
    let here = [0, 2, 0];
    const update = (dt) => {
        day.update(dt);
        year.update(dt);
        weather.update(dt, here);
        settle();
        // (No spider spins in the frost.)
        webs.visible = day.cold < 0.5;
        birds.update(dt, here, day);
        dipper.update(dt, here, day);
        deer.update(dt, here, day);
        heron.update(dt, here, day);
        finches.update(dt, here, day);
        geese.update(dt, here, day);
        breeze.update(dt);
        life.update(dt, here, day);
        dragonflies.update(dt, here, day);
        leaves.update(dt, here, year.falling);
        drips.update(dt, here, weather.wet);
        stirs.update(dt);
        clouds.update(dt, breeze.way, here);
        fire.update(dt, breeze, weather.rain);
        lamps.update();
        fireflies.update(day);
    };

    /**
     * The eye is at [x, y, z]: lay what comes within its reach. What is laid
     * about it goes by whole cells, so many at a step: as it walks, each sort
     * has its turn, a few a frame, and only a leap lays them all at once.
     */
    let turn = 0;
    const stand = (eye) => {
        const leapt = Math.hypot(eye[0] - here[0], eye[2] - here[2]) > 1;
        here = [...eye];
        if (leapt || turn === 0) for (const lay of about) lay(eye);
        else {
            about[0](eye);
            for (let i = 0; i < EACH; i++) about[1 + (turn + i) % (about.length - 1)](eye);
        }
        turn += EACH;
    };

    const creek = { scene, day, year, weather, sun, haze, clouds, breeze, fire, birds, dipper, deer, heron, finches, geese, life, dragonflies, fireflies, leaves, water, stirs, drips, log, webs, moss, ground, stones, grass, herbs, trees, birches: birches.standing, round, groundAt, about, update, stand };
    return creek;
}

/** Where the creek is looked at from: an eye and what it looks at, heights over the ground or the water. */
export const VIEWS = {
    bank: { eye: [-2.6, 1.55, 5.2], at: [0.9, 0.1, -2.2], fov: 46 },
    waterline: { eye: [-0.35, 0.32, 3.1], at: [0.55, 0.12, -2.5], fov: 40 },
    stones: { eye: [-1.75, 0.62, 2.1], at: [-1.35, 0.0, 0.75], fov: 36 },
    log: { eye: [0.9, 0.75, -0.5], at: [2.5, 0.3, -2.7], fov: 42 },
    downstream: { eye: [-1.2, 1.5, -5.5], at: [0.6, 0.4, 6], fov: 50 },
    close: { eye: [-2.15, 0.2, 1.5], at: [-1.75, 0.0, 1.1], fov: 34 },
    turf: { eye: [3.4, 0.35, 2.2], at: [4.6, 0.15, 0.2], fov: 40 },
    glen: { eye: [34, 5, 46], at: [0, 0, -20], fov: 46 },
    above: { eye: [-10, 60, 95], at: [8, 0, -30], fov: 44 },
};
