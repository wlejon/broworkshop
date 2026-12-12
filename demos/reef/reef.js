// reef.js — builds the reef in a scene: its rock and sand, what grows on it
// and swims about it, under the sea's surface and the hour's light.
import { grid, hook } from "/lib/nature/build.js";
import { cloudField } from "/lib/nature/clouds.js";
import { layered, loadScan } from "/lib/nature/scans.js";
import { createShowers } from "/lib/nature/showers.js";
import { createGarden } from "/app/garden.js";
import { createEels } from "/app/eels.js";
import { createJellies } from "/app/jellies.js";
import { createManta } from "/app/manta.js";
import { createMorays } from "/app/moray.js";
import { createMotes } from "/app/motes.js";
import { createShape } from "/app/shape.js";
import { createShoals } from "/app/shoals.js";
import { createSunlight } from "/app/sunlight.js";
import { createSurface } from "/app/surface.js";
import { createTurtle } from "/app/turtle.js";

/** How near the rock (m) and the surface a swimmer's eye goes, how far out from the middle, and how fast (m/s). */
const KEEPS = 0.45, UNDER = -0.8, OUT = 25, SWIMS = 1.1;

/** `step(part)` is told each of loading.js's parts as it is begun, and waited for. */
export async function createReef(scene, step) {
    await step('water');
    const { texture: field } = await cloudField(), surface = await createSurface(scene, { field }), { net } = surface;
    await step('rock');
    const shape = await createShape(), scans = Object.fromEntries(['tide', 'moss', 'soft', 'ripple', 'gravel'].map((n) => [n, loadScan(n)]));
    const crusts = layered([scans.tide, scans.moss]), rocks = [];
    for (const [i, mesh] of shape.blocks.entries()) {
        const node = scene.createMesh({ name: `rock ${i}`, data: mesh, castsShadow: true });
        rocks.push(await hook(node, 'rock', net.uniforms, { ...net.textures, scans: crusts.matter, reliefs: crusts.relief, field }));
        node.hookStill = true;
    }
    await step('sand');
    const sand = await createSand(scene, shape, { ...net, scans, field });
    await step('garden');
    const garden = await createGarden(scene, shape, { net, field });

    const sun = scene.createLight({ type: 'directional', castsShadow: true });
    scene.setTemporalAA({ sharpness: 0.4 });
    sun.shadowNormalBias = 0.003;
    scene.setShadowQuality({ pcfTaps: 3 });
    scene.setSSAO({ radius: 0.35, intensity: 1.1, bias: 0.005 });
    scene.setBounce({ voxel: 0.1 });
    scene.setSSR({ enabled: true, maxDistance: 35, steps: 48, thickness: 0.35 });
    const day = createSunlight(scene, { sun, onTurn: (now) => surface.turn(now) });
    day.apply(day.hour);
    // (Under the sea nothing is wetted, and it does not snow.)
    const weather = createShowers({ cold: 0 }, 6161);

    await step('fish');
    const shoals = await createShoals(scene, { garden, shape, net });
    await shoals.settle(12, [0, 20, 0], day);
    VIEWS.anemone = byAnemone(shape, garden.colonies, shoals.kinds.clown.homes);
    const morays = await createMorays(scene, { shape, garden, net });
    const turtle = await createTurtle(scene, { shape, net }), manta = await createManta(scene, { shape, net }), motes = await createMotes(scene, { net }), eels = await createEels(scene, { shape, net }), jellies = await createJellies(scene, { shape, net });

    let here = [0, -5, 0];
    return {
        scene, day, sun, weather, shape, surface, rocks, sand, garden, shoals, morays, turtle, manta, motes, eels, jellies, far: 400,
        groundAt: () => 0,
        stand(eye) { here = [...eye]; },
        update(dt) {
            weather.update(dt);
            day.overcast(weather.grey);
            day.update(dt);
            day.see(-here[1]);
            eels.update(dt, day);
            jellies.update(dt, day);
            surface.update(dt, here, weather);
            turtle.update(dt);
            manta.update(dt);
            shoals.update(dt, here, day, [...manta.pose.p, 2.4]);
            motes.update(dt, here, day);
        },
        /** A swimmer goes the way they look, and drifts a little when they stop. */
        go(cam, on, aside, dt) {
            const c = Math.cos(cam.pitch), ahead = [Math.sin(cam.yaw) * c, Math.sin(cam.pitch), -Math.cos(cam.yaw) * c], right = [Math.cos(cam.yaw), 0, Math.sin(cam.yaw)];
            const ease = 1 - Math.exp(-dt / 0.6), v = cam.v ??= [0, 0, 0];
            for (let i = 0; i < 3; i++) v[i] += (SWIMS * (ahead[i] * on + right[i] * aside) - v[i]) * ease;
            if (Math.hypot(...v) < 1e-3) return;
            const to = shape.off(cam.eye.map((x, i) => x + v[i] * dt), KEEPS), r = Math.hypot(to[0], to[2]);
            if (r > OUT) { to[0] *= OUT / r; to[2] *= OUT / r; }
            to[1] = Math.min(UNDER, to[1]);
            cam.eye = to;
        },
    };
}

/** The sand, its cells finest in the middle. */
async function createSand(scene, shape, { uniforms, textures, scans, field }) {
    const n = 420, REACH = 170, at = (t) => Math.sign(t) * (28 * Math.abs(t) + (REACH - 28) * Math.abs(t) ** 5);
    const points = new Float32Array(2 * (n + 1) ** 2);
    for (let j = 0, q = 0; j <= n; j++) for (let i = 0; i <= n; i++) { points[q++] = at(2 * i / n - 1); points[q++] = at(2 * j / n - 1); }
    const high = shape.sandAt(points), where = new Float32Array(3 * high.length), up = new Float32Array(3 * high.length);
    high.forEach((y, i) => { where.set([points[2 * i], y + 0.01, points[2 * i + 1]], 3 * i); up[3 * i + 1] = 1; });
    const open = shape.openAt(where, up);
    let q = 0;
    const mesh = grid(n, n, (u, v, o) => {
        const [x, z] = [points[2 * q], points[2 * q + 1]], y = high[q], near = Math.max(Math.abs(x), Math.abs(z)) < 28;
        o.p[0] = x; o.p[1] = y; o.p[2] = z;
        // (How near the rock is, told a hand over the sand.)
        o.c[0] = near ? open[q] : 1;
        o.c[1] = near ? Math.max(0, 1 - Math.max(0, shape.clear(x, y + 0.55, z) - 0.0) / 0.56) : 0;
        q++;
    });
    const node = scene.createMesh({ name: 'sand', data: mesh, castsShadow: false }), maps = layered([scans.soft, scans.ripple, scans.gravel]);
    return hook(node, 'sand', uniforms, { ...textures, scans: maps.matter, reliefs: maps.relief, field });
}

/** An eye close by one of the anemones that clownfish live in (`homes`), the one lying most open, and from the side the sun comes over. */
function byAnemone(shape, colonies, homes) {
    let best = null, most = -1;
    for (const c of colonies) {
        if (c.kind !== 'anemone' || !homes.some((h) => Math.hypot(...h.map((v, i) => v - c.p[i])) < 0.5)) continue;
        for (let k = 0; k < 12; k++) {
            const a = k / 12 * 2 * Math.PI, at = c.p.map((v, i) => v + 0.2 * c.size * c.n[i]), eye = [at[0] + 1.05 * Math.sin(a), at[1] + 0.42, at[2] + 1.05 * Math.cos(a)];
            const clear = Math.min(...[0.3, 0.6, 1].map((t) => shape.clear(...at.map((v, i) => v + (eye[i] - v) * t)))), good = Math.min(clear, 0.6) + 0.12 * Math.sin(a) + 0.15 * c.size - 0.02 * Math.abs(c.p[1] + 4);
            if (good > most) { most = good; best = { eye, at, fov: 42 }; }
        }
    }
    return best;
}

/** Where the reef is looked at from: depths, not heights over the bed. */
export const VIEWS = {
    channel: { eye: [0.4, -6.2, 8], at: [0.6, -5.6, -12], fov: 62 },
    window: { eye: [-1.5, -6.4, 4], at: [1.5, -1.2, -7], fov: 72 },
    head: { eye: [-4.5, -5.4, -11.5], at: [2.6, -5, -19], fov: 58 },
    wall: { eye: [-2.6, -4.4, 8.5], at: [-7.4, -4.6, 2.5], fov: 55 },
    over: { eye: [-9, -1.9, 12], at: [-9.5, -4.2, 0], fov: 60 },
    blue: { eye: [13, -6.2, -14], at: [-2, -4.2, -27], fov: 62 },
    eels: { eye: [11.6, -7.9, -17.2], at: [16, -8.25, -19.4], fov: 45 },
    sun: { eye: [3, -6.5, 2], at: [4, 0, 0.5], fov: 75 },
};
