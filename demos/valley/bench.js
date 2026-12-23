// bench.js — the chamber on the page: its world (world/chamber.js) as a room
// to go about in, a ruled floor under an open sky, with what is made there
// and what is being made. It is a place as the valley is (place.js), with a
// canvas and a scene of its own, made the first time one goes in.
import { createBreeze } from "/lib/nature/wind.js";
import { createDay } from "/lib/nature/day.js";
import { createWeather } from "/lib/nature/weather.js";
import { grid, hook } from "/lib/nature/build.js";
import { smooth } from "/lib/nature/noise.js";
import { createFooting } from "/app/herd.js";
import { createHands } from "/app/hands.js";
import { createPace } from "/app/pace.js";
import { createSketches } from "/app/sketches.js";
import { createSpells } from "/app/spells.js";
import { createThings } from "/app/things.js";
import { createActs } from "/app/world/acts.js";
import { darkAt } from "/app/world/hours.js";
import { createLand } from "/app/world/land.js";
import { BUMPS, CANAL, FLOOR, RAMP } from "/app/world/range.js";

/** How far out the floor is drawn, m, and how wide the ring about its middle is. */
const OUT = 900, BENCH = 4;
/** The sun's and the moon's ways over it (day.js), and how far its lines shine by themselves by day and by night. */
const SUN = [[6, 4, 62], [8, 30, 40], [13, 58, -20], [17, 32, -80], [19.5, 6, -108], [20.5, -2.2, -118], [21.2, -7, -125], [22.5, -16, -135], [25, -24, -170], [28, -12, -270], [30, 4, -298]];
const MOON = [[19.6, -0.5, 60], [20.2, 2.4, 56], [21, 13, 50], [22.4, 20, 40], [26, 42, 0], [28.4, 6, -60], [30, -8, -80]];
const SHINES = [7000, 90];

/** Where the floor's corners are along one way: every `step` m out to `far`, at each of `edges` and close to either side of it, and once far out. */
const corners = (far, step, edges) => {
    const all = [-OUT, OUT];
    for (let v = -far; v <= far + 1e-6; v += step) all.push(v);
    for (const e of edges) all.push(e - 0.01, e + 0.01);
    return all.sort((a, b) => a - b).filter((v, i) => !i || v - all[i - 1] > 1e-4);
};
const floorMesh = (land) => {
    const xs = corners(44, 0.5, [RAMP.x - RAMP.half, RAMP.x + RAMP.half, BUMPS.x - BUMPS.half, BUMPS.x + BUMPS.half]), zs = corners(60, 0.3, [RAMP.z - RAMP.long / 2, RAMP.z + RAMP.long / 2]);
    return grid(xs.length - 1, zs.length - 1, (u, v, o) => {
        const x = xs[Math.round(u * (xs.length - 1))], z = zs[Math.round(v * (zs.length - 1))], y = land.landAt(x, z);
        o.p[0] = x; o.p[1] = y; o.p[2] = z;
        o.uv[0] = x; o.uv[1] = z;
        o.c[0] = y > 0 ? smooth(0.02, 0.06, Math.abs(y - FLOOR)) : 0; o.c[1] = smooth(0, -0.3, y); o.c[2] = 0; o.c[3] = 1;
    });
};
const waterMesh = (land) => grid(8, 80, (u, v, o) => {
    const z = (2 * v - 1) * CANAL.long;
    o.p[0] = CANAL.x + (2 * u - 1) * land.halfWidth(z); o.p[1] = 0; o.p[2] = z;
    o.uv[0] = u; o.uv[1] = v;
    o.c[0] = 0.01; o.c[1] = 0.07; o.c[2] = 0.1; o.c[3] = 0.72;
});

/**
 * The chamber, whose world is `host`'s (world/chamber.js, or net/far.js's of that room), on
 * `canvas`; what its things are made of is the `valley`'s (place.js). It rests till it is entered. `paints`: it is a painter's (paint.js).
 */
export async function openBench({ canvas, host, valley, paints = false }) {
    const fit = () => { canvas.width = Math.max(320, canvas.clientWidth); canvas.height = Math.max(200, canvas.clientHeight); };
    fit();
    addEventListener('resize', fit);
    const scene = canvas.getContext('scene'), land = createLand(host.course), groundAt = (x, z) => land.landAt(x, z);
    const floor = scene.createMesh({ name: 'floor', castsShadow: true, data: floorMesh(land) });
    await hook(floor, 'range', { bench: BENCH, lit: 0 });
    floor.hookStill = true;
    scene.createMesh({ name: 'water', color: [0.01, 0.07, 0.1, 0.72], roughness: 0.22, castsShadow: false, data: waterMesh(land) });

    const sun = scene.createLight({ type: 'directional', castsShadow: true });
    sun.shadowNormalBias = 0.003;
    scene.setTemporalAA({ sharpness: 0.4 });
    scene.setShadowQuality({ pcfTaps: 3 });
    scene.setSSAO({ radius: 0.15, intensity: 1, bias: 0.005 });
    scene.setBounce({ voxel: 0.1 });
    // (It has a sky and weather, and neither clouds nor mist.)
    const none = { set() {} }, breeze = createBreeze(scene), day = createDay(scene, { sun, ground: [0.07, 0.085, 0.11], haze: none, clouds: none, sunWay: SUN, moonWay: MOON, rods: 0.3 });
    const weather = await createWeather(scene, { day, breeze, groundAt });
    const footing = createFooting(land), things = createThings(scene, { textures: valley.textures, size: valley.scan, footing, land });

    const cam = { eye: [0, FLOOR + 1.6, 9], yaw: 0, pitch: -0.06, fov: 50, feet: FLOOR, up: 1.6 };
    const place = { scene, canvas, host, land, day, weather, things, cam, changed: 0, posed: null, hurry: 0, resting: true, chamber: true };
    place.push = () => {
        const c = Math.cos(cam.pitch), d = [Math.sin(cam.yaw) * c, Math.sin(cam.pitch), -Math.cos(cam.yaw) * c];
        const eye = cam.eye.map((v, i) => v + (place.spells?.shake[i] ?? 0));
        scene.setCamera({ eye, target: eye.map((v, i) => v + d[i]), fov: cam.fov, near: 0.04, far: 3000 });
    };
    /** Stand at (x, z), `up` m over the floor, and look at (tx, ty, tz). */
    place.look = ([x, up, z], [tx, ty, tz], fov = 50) => {
        const y = Math.max(0, groundAt(x, z)) + up, d = [tx - x, ty - y, tz - z];
        Object.assign(cam, { feet: y - up, up, eye: [x, y, z], yaw: Math.atan2(d[0], -d[2]), pitch: Math.atan2(d[1], Math.hypot(d[0], d[2])), fov });
        place.push();
    };
    const sketches = place.sketches = createSketches(scene, things, host);
    let showing = Promise.resolve();
    const showThings = () => {
        for (const id of [...things.shown.keys()]) if (!host.things[id] && !sketches.has(id)) things.hide(id);
        const { come } = sketches;
        showing = Promise.all(Object.entries(host.things).map(([id, t]) => things.show({ id, recipe: host.recipes[id], made: t.made, x: t.x, y: t.y ?? host.world.things[id]?.y ?? groundAt(t.x, t.z), z: t.z, yaw: t.yaw }))).catch((e) => console.error('chamber:', e));
        if (come.length) showing = showing.then(() => come.forEach(sketches.drop));
    };
    /** Resolves when all that stands in it can be seen. */
    place.shown = () => showing;
    place.spells = paints ? null : await createSpells(scene, { host, things, field: valley.textures.field });
    // (A painter has no hands: it is posed.)
    const hands = place.hands = paints ? null : createHands(place, canvas);
    host.onChange = () => { place.changed++; showThings(); hands?.hand.renew(); };
    showThings();
    if (!paints && !host.act) { const act = createActs(host); host.act = (a) => act(a, hands.where); }
    /** Take its scene off its canvas, where it costs nothing, or put it back. */
    place.park = (away) => { if (away) scene.detach(); else { canvas.style.display = 'block'; scene.attachTo(canvas); } };

    const pace = createPace(scene);
    let last = performance.now(), told = host.world, age = 0, hour = -1, white = '';
    place.update = (dt) => {
        if (hands && host.go(hands.self.at, hands.self.driven)) hands.self.told();
        const world = place.posed ?? host.world;
        if (place.hurry > 0) { place.hurry--; dt = 2; }
        age = world === told ? age + dt : 0;
        told = world;
        const h = world.time / 3600 % 24, dark = darkAt(h);
        if (Math.abs(h - hour) > 0.004) { day.apply(hour = h); floor.setShaderUniform('lit', SHINES[0] * (SHINES[1] / SHINES[0]) ** dark); }
        const { grey, rain, snow, wet, pour, cold, lying } = world.sky, now = `${cold > 0.5}|${lying.toFixed(2)}`;
        if (now !== white) { white = now; scene.setSnow(-0.9 + 1.62 * lying ** 0.6, 0.012); day.setYear({ sun: 1, warm: 0.5 * (1 - cold), cold: cold > 0.5 ? 1 : 0, snow: 0.72 * lying }); }
        weather.set({ grey, rain: rain + snow, wet, pour });
        weather.update(dt, cam.eye);
        breeze.update(dt);
        sketches.update(dt, dark);
        place.spells?.update(Math.min(dt, 0.1), world, age, dark, cam.eye);
        const seen = hands ? sketches.among(place.spells.among(hands.hand.among(hands.self.among(world.things)))) : world.things;
        things.update(seen, dt, wet, age, breeze, grey, dark);
        footing.tidy();
        place.sound?.update(Math.min(dt, 0.1), { ...world, things: seen }, breeze.strength, place);
    };
    const frame = (now) => {
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        // (While nobody is in it, a chamber of the page's own goes on all the same.)
        if (place.resting) host.go(null, {});
        else {
            hands?.walk(dt, (x, z) => land.landAt(x, z));
            place.push();
            place.update(dt);
            if (hands) { hands.update(); pace(dt); }
        }
        requestAnimationFrame(frame);
    };
    place.push();
    scene.detach();
    requestAnimationFrame(frame);
    addEventListener('pagehide', () => host.close());
    return place;
}
