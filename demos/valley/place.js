// place.js — the valley on the page: its world (world/host.js) taken up where
// it was left, the land and what stands on it drawn from that, and an eye to
// go about in it. All that is here could be thrown away and made again from
// the world at any moment, and some of it is whenever the world is changed.
import { createDay } from "/lib/nature/day.js";
import { createClouds } from "/lib/nature/clouds.js";
import { createBreeze } from "/lib/nature/wind.js";
import { createWeather } from "/lib/nature/weather.js";
import { createHaze } from "/lib/nature/haze.js";
import { grid, hook } from "/lib/nature/build.js";
import { layered, loadScan } from "/lib/nature/scans.js";
import { createTerrain } from "/lib/nature/terrain.js";
import { layStones } from "/lib/nature/stones.js";
import { sow } from "/lib/nature/sward.js";
import { createLoading } from "/lib/nature/loading.js";
import { treadAt } from "/lib/nature/walk.js";
import { noise, smooth } from "/lib/nature/noise.js";
import { createCountry, relay } from "/app/country.js";
import { createFooting, createHerd } from "/app/herd.js";
import { darkAt } from "/app/world/hours.js";
import { createHands } from "/app/hands.js";
import { createPace } from "/app/pace.js";
import { createThings } from "/app/things.js";
import { createSketches } from "/app/sketches.js";
import { createSpells } from "/app/spells.js";
import { createActs } from "/app/world/acts.js";
import { openWorld } from "/app/world/host.js";
import { fileStore, shippedRules } from "/app/world/store.js";
import { REACH } from "/app/world/land.js";

const PARTS = {
    world: ['finding it as it was left', 0.6], land: ['laying the hills', 1.4], stones: ['gathering stones', 1], grass: ['letting the grass come up', 1.6],
    water: ['letting the water in', 0.5], sky: ['raising the clouds', 0.5], deer: ['calling the deer', 1.5], light: ['waiting for the light', 0.6],
};

// The sun's and the moon's ways over the valley (day.js): [hour, elevation, heading].
const SUN = [[6, 2, 62], [8, 21, 40], [13, 62, -20], [17, 32, -80], [19.5, 6, -108], [20.5, -2.2, -118], [21.2, -7, -125], [22.5, -16, -135], [25, -24, -170], [28, -12, -270], [30, 2, -298]];
const MOON = [[19.6, -0.5, 60], [20.2, 2.4, 56], [21, 13, 50], [22.4, 20, 40], [26, 42, 0], [28.4, 6, -60], [30, -8, -80]];
/** The time of the year, as the plants' hooks have it (year.js): early summer. */
const YEAR = [0.25, 0, 1, 0.12];

/** The stream's mesh: coloured by its depth, how broken it is, and its current. */
const waterMesh = (land) => grid(28, 900, (u, v, o) => {
    const t = v * 2 - 1, z = 620 * Math.sinh(4 * t) / Math.sinh(4), across = (u - 0.5) * 2 * (land.halfWidth(z) + 0.35), x = land.middle(z) + across, depth = -land.landAt(x, z);
    const bend = (land.middle(z + 0.1) - land.middle(z - 0.1)) / 0.2, l = Math.hypot(bend, 1), w = across / (land.halfWidth(z) + 0.05);
    const speed = 0.12 + 0.7 * Math.max(0, 1 - w * w);
    o.p[0] = x; o.p[1] = 0; o.p[2] = z;
    o.uv[0] = across; o.uv[1] = z;
    o.c[0] = Math.max(0, depth); o.c[1] = Math.min(1, Math.max(0, 0.25 + 0.25 * smooth(0.2, 0.05, depth) + 0.35 * noise(x * 0.8, 2.2, z * 0.5))); o.c[2] = speed * bend / l; o.c[3] = speed / l;
});

/**
 * Open the valley whose world is `host()`'s: one a server has (net/far.js), or
 * if none is given one of the page's own, kept in `store` (world/store.js) and
 * going by the clock `now`, ms. A 'painter' is not at work in it: it is posed.
 */
export async function openPlace({ store, now = () => Date.now(), role = 'visitor', host = async () => openWorld({ store: store ?? fileStore(`${bro.app.dataDir}/valley.json`), shipped: await shippedRules(), now, seed: 20261219 }) } = {}) {
    const canvas = document.getElementById('stage');
    const fit = () => { canvas.width = Math.max(320, canvas.clientWidth); canvas.height = Math.max(200, canvas.clientHeight); };
    fit();
    addEventListener('resize', fit);
    const loading = createLoading(PARTS);
    try { return await make(canvas.getContext('scene'), canvas, fit, loading, host, role === 'painter'); }
    catch (e) { loading.fail(e); throw e; }
}

async function make(scene, canvas, fit, loading, open, paints) {
    await loading.step('world');
    const host = await open();

    await loading.step('land');
    const country = await createCountry(host.course), { land, laying } = country;
    country.grow(host.world.grass);
    const scans = Object.fromEntries(['gravel', 'litter', 'earth', 'grass', 'cliff', 'rock', 'moss'].map((n) => [n, loadScan(n)]));
    const maps = layered([scans.gravel, scans.litter, scans.earth, scans.grass, scans.cliff]);
    const terrain = await createTerrain(scene, laying, {
        relief: [scans.gravel, scans.litter],
        uniforms: { sizes: [scans.gravel.size, scans.litter.size, scans.earth.size, scans.grass.size], rock_size: scans.cliff.size, fine: 0.5, reach: REACH },
        textures: { scans: maps.matter, reliefs: maps.relief, told: country.told },
    });
    terrain.node.setShaderBuffer('meadow', country.grown);
    const groundAt = (x, z) => land.landAt(x, z);

    // What lies about the eye, laid again whenever the land or the meadow is another.
    await loading.step('stones');
    const about = [], rock = { rock: scans.rock.matter, rock_relief: scans.rock.relief, moss: scans.moss.matter };
    const PEBBLE = { size: 0.3, fine: 0.35, moss_share: 0, bedded: 1 }, COBBLE = { size: 0.45, fine: 0.5, moss_share: 0.25, bedded: 1 };
    await layStones(scene, laying.layAbout, [
        { name: 'pebbles', sort: 0, kinds: 2, thick: 260, least: 0.012, most: 0.021, worn: 0.8, rings: [9, 5, 3], reach: [1.6, 4, 14], cell: 2, down: 0.7, look: PEBBLE },
        { name: 'shingle', sort: 0, kinds: 3, thick: 150, least: 0.021, most: 0.06, worn: 0.8, rings: [12, 6, 3], reach: [2.2, 5.5, 34], cell: 4, down: 0.75, look: PEBBLE },
        { name: 'cobbles', sort: 1, kinds: 5, thick: 8, least: 0.035, most: 0.2, worn: 0.8, rings: [40, 18, 8], reach: [4, 14, 110], cell: 8, look: COBBLE },
        { name: 'blocks', sort: 2, kinds: 3, thick: 0.16, least: 0.17, most: 0.75, worn: 0.2, rings: [64, 30, 12], reach: [8, 25, 260], cell: 16, look: { size: scans.rock.size, fine: 0.5, moss_share: 0.5 } },
    ], about, { maps: rock, look: { hearth: [1e5, 1e5] }, wants: (x, z, side) => country.byStream(x, z, side, 5) });

    await loading.step('grass');
    const grass = await sow(scene, laying.layAbout, [
        { name: 'sward', sort: 0, kinds: 4, thick: 84, cell: 2, tall: 0.19, levels: [[42, 9, 1, 0.085, 1.3], [42, 4, 1, 0.085, 4], [26, 2, 1.6, 0.085, 10], [11, 2, 3.2, 0.1, 17]] },
        { name: 'mid sward', sort: 0, kinds: 4, thick: 15, cell: 5, tall: 0.2, levels: [[42, 4, 1, 0.085, 4], [26, 2, 1.6, 0.085, 10], [22, 2, 2.6, 0.16, 20], [12, 1, 5, 0.22, 46]] },
        { name: 'far sward', sort: 0, kinds: 4, thick: 6, cell: 12, tall: 0.22, levels: [[42, 4, 1, 0.085, 4], [26, 2, 1.6, 0.085, 10], [26, 2, 2.6, 0.2, 24], [12, 1, 6, 0.32, 60], [6, 1, 13, 0.4, 140]] },
        { name: 'floor', sort: 1, kinds: 3, thick: 300, cell: 1, tall: 0.17, levels: [[34, 7, 1.1, 0.11, 1.1], [34, 2, 1.1, 0.11, 3.5], [12, 1, 2.6, 0.11, 10]] },
        { name: 'lip', sort: 2, kinds: 4, thick: 220, cell: 2, tall: 0.2, along: (z) => land.middle(z), levels: [[30, 8, 1.1, 0.07, 1.5], [30, 3, 1.1, 0.07, 7], [10, 2, 3, 0.07, 60]] },
    ], about, country.within);
    for (const n of grass) n.setShaderUniform('year', YEAR);

    await loading.step('water');
    const water = scene.createMesh({ name: 'water', color: [0.04, 0.05, 0.03, 0.5], roughness: 0.04, castsShadow: false, restless: true, data: waterMesh(land) });
    await hook(water, 'water');

    await loading.step('sky');
    const sun = scene.createLight({ type: 'directional', castsShadow: true });
    scene.setTemporalAA({ sharpness: 0.4 });
    sun.shadowNormalBias = 0.003;
    scene.setShadowQuality({ pcfTaps: 3 });
    scene.setSSAO({ radius: 0.15, intensity: 1, bias: 0.005 });
    scene.setBounce({ voxel: 0.1 });
    scene.setSSR({ enabled: true, maxDistance: 40, steps: 48, thickness: 0.25 });
    const clouds = await createClouds(scene, water, sun), breeze = createBreeze(scene);
    const haze = await createHaze(scene, { density: 0.0016, height: 3.6, water: [water] });
    const day = createDay(scene, { sun, ground: [0.09, 0.1, 0.06], haze, clouds, sunWay: SUN, moonWay: MOON });
    const weather = await createWeather(scene, { day, breeze, groundAt });

    const textures = { field: clouds.field, ...rock }, footing = createFooting(land), things = createThings(scene, { textures, size: scans.rock.size, footing, land });

    await loading.step('deer');
    const herd = await createHerd(scene, footing, host.world.herd);

    // (`feet` is how high what one stands on is, and `up` one's eye over that.)
    const cam = { eye: [0, 2, 0], yaw: 0, pitch: 0, fov: 46, feet: 0, up: 1.6 }, tread = (x, z) => treadAt(land.landAt, x, z);
    const place = { scene, canvas, fit, host, country, land, terrain, water, day, weather, clouds, herd, things, textures, scan: scans.rock.size, cam, grass, about, changed: 0, posed: null, hurry: 0, resting: false };
    /** Stand at (x, z), `up` m over the ground, and look at (tx, ty, tz). */
    place.look = ([x, up, z], [tx, ty, tz], fov = 46) => {
        const y = Math.max(0, groundAt(x, z)) + up, d = [tx - x, ty - y, tz - z];
        Object.assign(cam, { feet: y - up, up, eye: [x, y, z], yaw: Math.atan2(d[0], -d[2]), pitch: Math.atan2(d[1], Math.hypot(d[0], d[2])), fov });
        place.push();
    };
    place.push = () => {
        const c = Math.cos(cam.pitch), d = [Math.sin(cam.yaw) * c, Math.sin(cam.pitch), -Math.cos(cam.yaw) * c];
        terrain.update(cam.eye);
        for (const lay of about) lay(cam.eye);
        const eye = cam.eye.map((v, i) => v + (place.spells?.shake[i] ?? 0));
        scene.setCamera({ eye, target: eye.map((v, i) => v + d[i]), fov: cam.fov, near: 0.04, far: 3000 });
    };
    /** Where the deer are, from farther off than they mind. */
    place.findDeer = () => {
        const { each } = host.world.herd, mid = ['x', 'z'].map((k) => each.reduce((s, d) => s + d[k], 0) / each.length);
        // (From down the valley, a little toward the stream.)
        const first = Math.atan2(Math.sign(land.middle(mid[1]) - mid[0]) * 0.45, 0.89), built = Object.values(host.world.things ?? {});
        // (And where nothing that has been put there is close by or in between, if there is such a place.)
        const from = (turn) => {
            const way = [Math.sin(first + turn), Math.cos(first + turn)];
            let off = 20;
            while (each.some((d) => Math.hypot(mid[0] + off * way[0] - d.x, mid[1] + off * way[1] - d.z) < 29)) off++;
            const past = Math.min(99, ...built.map((b) => { const x = b.x - mid[0], z = b.z - mid[1], t = Math.max(0, Math.min(off, x * way[0] + z * way[1])); return Math.hypot(x - t * way[0], z - t * way[1]) - 6 * t / off; }));
            return { eye: [mid[0] + off * way[0], 1.6, mid[1] + off * way[1]], past };
        };
        const all = [0, 0.4, -0.4, 0.8, -0.8, 1.3, -1.3, 2, -2, 3].map(from), { eye } = all.find((a) => a.past > 5) ?? all.sort((a, b) => b.past - a.past)[0];
        place.look(eye, [mid[0], groundAt(...mid) + 0.8, mid[1]], 26);
    };

    // The land or the meadow is another: what is drawn of it is made again.
    let drawn = host.world.grown;
    const regrow = () => {
        drawn = host.world.grown;
        if (!country.grow(host.world.grass)) return false;
        terrain.node.setShaderBuffer('meadow', country.grown);
        relay(about, cam.eye);
        return true;
    };
    // What stands in it is what the world says stands in it, and what is being made. (A painter paints what is, and what would be.)
    const sketches = place.sketches = createSketches(scene, things, host, !paints);
    let showing = Promise.resolve();
    const showThings = () => {
        for (const id of [...things.shown.keys()]) if (!host.things[id] && !sketches.has(id)) things.hide(id);
        const all = Object.entries(host.things).map(([id, t]) => things.show({ id, recipe: host.recipes[id], made: t.made, x: t.x, y: t.y ?? host.world.things[id]?.y ?? groundAt(t.x, t.z), z: t.z, yaw: t.yaw }));
        showing = Promise.all(all).catch((e) => console.error('valley:', e));
        // (What was being made is there now, in its sketch's place.)
        const { come } = sketches;
        if (come.length) showing = showing.then(() => come.forEach(sketches.drop));
        // (No grass grows through what lies on the ground.)
        showing = showing.then(() => { if (country.cover(things.solids)) relay(about, cam.eye); });
    };
    /** Resolves when all that stands in it can be seen. */
    place.shown = () => showing;
    const lies = JSON.stringify;
    let course0 = lies(host.course);
    host.onChange = ({ course }) => {
        place.changed++;
        showThings();
        place.hands?.hand.renew();
        if (!course || lies(course) === course0) return;
        course0 = lies(course);
        country.turn(course);
        terrain.refresh();
        water.updateMesh(waterMesh(land));
        footing.renew();
        herd.renew();
        things.renew();
        if (!regrow()) relay(about, cam.eye);
    };
    showThings();

    // (A painter paints what is there, and no spells.)
    place.spells = paints ? null : await createSpells(scene, { host, things, field: clouds.field, land });
    const hands = createHands(place, canvas);
    place.hands = hands;
    // (A world of the page's own is changed where it is; a server's, there.)
    if (!host.act) { const act = createActs(host); host.act = (a) => act(a, hands.where); }
    /** Take its scene off its canvas, where it costs nothing, or put it back. */
    place.park = (away) => { if (away) scene.detach(); else { canvas.style.display = 'block'; scene.attachTo(canvas); } };

    const pace = createPace(scene);
    let last = performance.now(), told = host.world, age = 0, hour = -1, white = '';
    place.update = (dt) => {
        const { eye } = cam;
        if (host.go(cam.up < 6 ? hands.self.at : null, hands.self.driven)) hands.self.told();
        const world = place.posed ?? host.world;
        // (A world that is posed, and just now, is all there at once: nothing eases into its place.)
        if (place.hurry > 0) { place.hurry--; dt = 2; }
        age = world === told ? age + dt : 0;
        told = world;
        const h = world.time / 3600 % 24;
        if (Math.abs(h - hour) > 0.004) day.apply(hour = h);
        // (The showers are the world's: what weather.js has of its own is set by them, and what falls is snow in the cold.)
        const { grey, rain, snow = 0, wet, pour, cold = 0, lying = 0 } = world.sky, now = `${cold > 0.5}|${lying.toFixed(2)}`;
        if (now !== white) {
            white = now;
            // (On the tops all the year, and down to the stream when it has snowed.)
            scene.setSnow(-0.9 + 1.62 * lying ** 0.6, 0.012);
            day.setYear({ sun: 1, warm: 0.5 * (1 - cold), cold: cold > 0.5 ? 1 : 0, snow: 0.72 * lying });
        }
        weather.set({ grey, rain: rain + snow, wet, pour });
        weather.update(dt, eye);
        breeze.update(dt);
        clouds.update(dt, breeze.way, eye);
        herd.follow(world.herd, age, Math.min(dt, 0.1));
        sketches.update(dt, darkAt(h));
        place.spells?.update(Math.min(dt, 0.1), world, age, darkAt(h), eye);
        const seen = place.posed || !place.spells ? world.things : sketches.among(place.spells.among(hands.hand.among(hands.self.among(world.things))));
        things.update(seen, dt, wet, age, breeze, grey, darkAt(h));
        footing.tidy();
        if (world.grown !== drawn) regrow();
        place.sound?.update(Math.min(dt, 0.1), { ...world, things: seen }, breeze.strength);
    };
    const frame = (now) => {
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        // (While one is elsewhere, a valley of the page's own goes on all the same.)
        if (place.resting) { host.go(null, {}); requestAnimationFrame(frame); return; }
        if (!paints) hands.walk(dt, tread);
        place.push();
        place.update(dt);
        if (!paints) { hands.update(); pace(dt); }
        requestAnimationFrame(frame);
    };
    place.findDeer();
    place.update(0);
    requestAnimationFrame(frame);
    addEventListener('pagehide', () => host.close());
    await loading.step('light');
    await loading.lift();
    if (!paints) hands.begin();
    return place;
}
