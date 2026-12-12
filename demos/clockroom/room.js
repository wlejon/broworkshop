// room.js — builds the clockmaker's room in a scene: the room, its bench, the
// clocks and what makes them go, and the light of the hour.
import { cloudField } from "/lib/nature/clouds.js";
import { random } from "/lib/nature/noise.js";
import { createStuff } from "/lib/nature/stuff.js";
import { createAir } from "/app/air.js";
import { BENCH, createBench } from "/app/bench.js";
import { furnish } from "/app/furnish.js";
import { SUNNY, createDaylight } from "/app/light.js";
import { createCat } from "/app/cat.js";
import { lived } from "/app/living.js";
import { createRain } from "/app/rain.js";
import { STOVE, createStove, kindle } from "/app/stove.js";
import { ROOM, createShell } from "/app/shell.js";
import { OF } from "/app/matters.js";
import { createWorks } from "/app/works.js";

/** How near a walker's eye goes to the walls and what stands by them (m), and how fast (m/s). */
const KEEPS = 0.22, WALKS = 0.9;
/** How long after the light changed what is mirrored is taken again (s). */
const SETTLED = [1.2, 4];
/** What one walks round:[x0, z0, x1, z1, how high it is]. */
const STANDS = [
    [BENCH.x - BENCH.w / 2, ROOM.front, BENCH.x + BENCH.w / 2, BENCH.z + BENCH.d / 2, 0.8], [-ROOM.x, 0.14, -ROOM.x + 0.28, 0.70, 2.2],
    [ROOM.x - 0.42, -0.23, ROOM.x, 0.95, 0.88], [0.35, ROOM.back - 0.46, 1.55, ROOM.back, 0.5],
    [STOVE.x - 0.28, STOVE.z - 0.30, ROOM.x, ROOM.back, 2.6],
];
/** Where the cat lies, and how it is turned. */
const BLANKETS = [[0.72, 0.556, ROOM.back - 0.235], Math.PI + 0.28];

/** `step(part)` is told each of loading.js's parts as it is begun, and waited for. */
export async function createRoom(scene, step) {
    const rnd = random(1907);
    await step('shell');
    const { texture: field } = await cloudField(), stuff = createStuff(scene, {
        of: OF, uniforms: { lamps: 0, dark: 0, wet: 0, shut: 0, round: [0, 0, 0], fire: 0, snow: 0 }, textures: { field },
        // (What stands on the bench or hangs over it mirrors another picture of the room than what is on the floor: the probes, below.)
        groupOf: ([, y]) => (y > 0.7 ? 'on the bench' : y < -1 ? 'lane' : 'room'),
        // (What gives light stands round a light, and must not shut it in.)
        unshadowing: ['light'],
    });
    const shell = createShell(stuff);
    await step('bench');
    const bench = createBench(stuff, rnd);
    await step('clocks');
    const works = createWorks(), clocks = furnish(stuff, works, rnd);
    await step('stove');
    const stove = createStove(stuff, rnd), { mug } = lived(stuff, rnd);
    await step('polish');
    const still = await stuff.done();

    scene.setTemporalAA({ sharpness: 0.45 });
    scene.setShadowQuality({ pcfTaps: 3 });
    scene.setSSAO({ radius: 0.16, intensity: 1.25, bias: 0.002 });
    scene.setBounce({ voxel: 0.06 });
    scene.setSSR({ enabled: true, maxDistance: 8, steps: 48, thickness: 0.15 });
    scene.setBloom({ threshold: 1.6, intensity: 0.28, radius: 1.2 });
    // What polished things mirror: the room from its middle; and for what is
    // over the bench, the room with the bench's top for a floor.
    const probes = [0, BENCH.y].map((floor) => {
        // (As far as the window's panes, which are let into the wall.)
        const high = ROOM.high - floor, front = shell.panes.z - 0.05, probe = scene.createReflectionProbe({ position: [0, floor + high / 2, (ROOM.back + front) / 2], size: [2 * ROOM.x + 0.1, high + 0.04, ROOM.back - front + 0.04], resolution: 256 });
        probe.updateMode = 'manual';
        return probe;
    });

    const day = createDaylight(scene, { panes: shell.panes, lane: shell.lamp, stuff, lamps: bench });
    const air = await createAir(scene, { sunny: SUNNY, lamp: bench.lights[0] }), weather = await createRain(scene, { day, stuff, lamp: shell.lamp, panes: shell.panes });
    const fire = await kindle(scene, stove, { stuff, day, mug, field }), cat = await createCat(scene, stuff.place(...BLANKETS), { field });

    let here = [0, 1.5, 0], seen = null, since = 0;
    const room = {
        scene, day, stuff, shell, bench, works, clocks, still, probes, air, weather, stove: fire, cat, far: 400,
        keys: {
            lamp: {
                icon: '<path d="M8 4.5 H16 L19.5 13 H4.5 Z"/><path d="M12 13 V19.5"/><path d="M8.5 19.5 H15.5"/>',
                act: () => day.asked(!day.lit), tip: () => (day.lit ? 'Put the lamps out' : 'Light the lamps'), on: () => day.lit,
            },
        },
        groundAt: () => 0,
        stand(eye) { here = [...eye]; },
        update(dt) {
            // (A clockmaker's room keeps time: the hour goes on by itself.)
            weather.update(dt);
            if (!day.gliding && dt > 0) day.apply(day.hour + dt / 3600 / day.pace);
            day.update(dt);
            works.update(dt, day.clock, day.gliding);
            for (const c of works.clocks) c.live?.(dt);
            air.update(here, day);
            fire.update(dt);
            cat.update(dt);
            // What the brass mirrors is taken again as the light changes, and
            // as it has gone round the walls a while after.
            const before = since;
            since += dt;
            const now = [day.elevation, 12 * day.lamps, 8 * day.grey], turned = since > 0.5 && (!seen || Math.hypot(...now.map((v, i) => v - seen[i])) > 1);
            if (turned || SETTLED.some((s) => before < s && since >= s)) for (const p of probes) p.capture({ spread: true });
            if (turned) { seen = now; since = 0; }
        },
        /** A walker goes about the floor, round what stands on it, and may lean up or down to look. */
        go(cam, on, aside, dt) {
            const ease = 1 - Math.exp(-dt / 0.18), v = cam.v ??= [0, 0, 0], c = Math.cos(cam.pitch);
            const to = [Math.sin(cam.yaw) * c * on + Math.cos(cam.yaw) * aside, Math.sin(cam.pitch) * on, -Math.cos(cam.yaw) * c * on + Math.sin(cam.yaw) * aside];
            for (let i = 0; i < 3; i++) v[i] += (WALKS * to[i] - v[i]) * ease;
            if (Math.hypot(...v) < 1e-3) return;
            cam.eye = clear(cam.eye, cam.eye.map((x, i) => x + v[i] * dt));
        },
    };
    day.settle();
    fire.settle();
    works.update(0, day.clock, true);
    return room;
}

/** Where an eye at `from` that would go `to` gets to. */
function clear(from, to) {
    const p = [...to];
    p[0] = Math.max(-ROOM.x + KEEPS, Math.min(ROOM.x - KEEPS, p[0]));
    p[1] = Math.max(0.35, Math.min(2.1, p[1]));
    p[2] = Math.max(ROOM.front + KEEPS, Math.min(ROOM.back - KEEPS, p[2]));
    for (const [x0, z0, x1, z1, high] of STANDS) {
        const near = p[1] > high ? -1 : 0.12;
        if (p[1] > high + 0.1 || p[0] < x0 - near || p[0] > x1 + near || p[2] < z0 - near || p[2] > z1 + near) continue;
        // (Out by the side it came in at; over the top, if that is where it was.)
        if (from[1] >= high + 0.1) { p[1] = high + 0.1; continue; }
        const out = [[p[0] - (x0 - near), () => { p[0] = x0 - near; }], [x1 + near - p[0], () => { p[0] = x1 + near; }], [p[2] - (z0 - near), () => { p[2] = z0 - near; }], [z1 + near - p[2], () => { p[2] = z1 + near; }]];
        out.sort((a, b) => a[0] - b[0])[0][1]();
    }
    return p;
}

/** Where the room is looked at from. */
export const VIEWS = {
    room: { eye: [1.75, 1.55, 1.75], at: [-0.75, 1.12, -1.5], fov: 62 },
    bench: { eye: [0.1, 1.36, -0.72], at: [-0.42, 0.86, -1.72], fov: 52 },
    movement: { eye: [-0.83, 1.01, -1.28], at: [-0.93, 0.975, -1.79], fov: 32 },
    work: { eye: [-0.16, 1.16, -1.16], at: [-0.40, 0.80, -1.56], fov: 40 },
    wall: { eye: [0.35, 1.5, 0.35], at: [2.4, 1.48, -0.1], fov: 55 },
    tall: { eye: [-1.05, 1.42, 0.25], at: [-2.3, 1.42, 0.36], fov: 48 },
    cuckoo: { eye: [-1.55, 1.68, -0.5], at: [-2.3, 1.66, -0.62], fov: 46 },
    watches: { eye: [1.28, 1.6, -1.35], at: [1.32, 1.61, -2], fov: 40 },
    door: { eye: [-0.9, 1.5, -1.0], at: [0.3, 1.15, 2.2], fov: 62 },
    stove: { eye: [0.05, 1.18, 0.35], at: [1.5, 0.74, 2.05], fov: 58 },
    cat: { eye: [0.62, 0.92, 1.18], at: [0.74, 0.60, 1.96], fov: 40 },
    pegs: { eye: [-1.25, 1.45, 0.45], at: [-1.95, 1.28, 2.2], fov: 52 },
    calendar: { eye: [-1.2, 1.52, 1.35], at: [-2.4, 1.45, 1.42], fov: 50 },
};
