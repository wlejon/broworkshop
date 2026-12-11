// manta.js — a manta ray that comes in from the blue, over the corals and
// down the channel, and out again: its shape, and its round; manta.bk beats
// its wings.
import { grid, hook } from "/lib/nature/build.js";
import { smooth } from "/lib/nature/noise.js";
import { joined } from "/app/corals.js";
import { createRound } from "/app/round.js";

const TAU = 2 * Math.PI, HALF = 1.75;
const WAY = [[2, -3.6, -34], [12, -4, -30], [15, -4, -20], [9, -2.9, -13], [2, -2.5, -6], [0, -3.0, 3], [-1, -2.7, 12], [-6, -1.9, 20], [-13, -1.3, 20], [-17, -1.7, 13], [-17.5, -2, 4], [-15, -2.4, -6], [-14, -4, -18], [-8, -4, -29]];

/** Half its span is 1, its nose toward +z. A vertex's colour: x how far out on its wing, y how far back on it, z 1 above and 0 under, w what it is (0 itself, 1 the fins by its mouth, 0.5 its tail). */
function manta() {
    const front = (s) => 0.40 - 0.10 * s - 0.46 * s ** 2.4, back = (s) => -0.46 + 0.66 * s - 0.39 * s * s;
    const side = (up) => grid(56, 16, (u, v, o) => {
        const x = (2 * u - 1) * (up ? -1 : 1), s = Math.abs(x), c = v, z0 = front(s), z1 = Math.min(back(s), z0 - 0.004), z = z0 + (z1 - z0) * c;
        const body = 0.115 * Math.exp(-((s / 0.2) ** 2)) + 0.05 * (1 - s) ** 1.3 + 0.004, thick = body * 2.6 * Math.sqrt(c) * (1 - c) * (c < 0.02 ? 0.6 : 1);
        o.p[0] = x; o.p[1] = (up ? 1 : -0.62) * thick; o.p[2] = z;
        o.uv[0] = x; o.uv[1] = c;
        o.c[0] = s; o.c[1] = c; o.c[2] = up ? 1 : 0; o.c[3] = 0;
    });
    const scoop = (k) => grid(12, 8, (u, v, o) => {
        const a = u * TAU, r = 0.045 * (1 - 0.5 * v) * Math.sqrt(Math.max(0, 1 - v ** 6)) + 0.001;
        o.p[0] = k * (0.17 - 0.045 * v + 0.3 * r * Math.cos(a)); o.p[1] = -0.015 - 0.05 * v * v + r * Math.sin(a) * k; o.p[2] = 0.34 + 0.2 * v;
        o.c[0] = 0.15; o.c[1] = v; o.c[2] = 0.75; o.c[3] = 1;
    });
    const tail = grid(6, 10, (u, v, o) => {
        const a = u * TAU, r = 0.016 * (1 - v) ** 0.7 + 0.0015;
        o.p[0] = r * Math.cos(a); o.p[1] = 0.012 + r * Math.sin(a); o.p[2] = -0.43 - 0.62 * v;
        o.c[0] = 0; o.c[1] = v; o.c[2] = 0.5 + 0.5 * Math.sin(a); o.c[3] = 0.5;
    });
    return joined([side(true), side(false), scoop(1), scoop(-1), tail]);
}

export async function createManta(scene, { shape, net }) {
    const node = scene.createMesh({ name: 'manta', data: manta(), castsShadow: true }), round = createRound(WAY, { shape, pace: 1.05, keeps: 0.9, heavy: 2, banks: 1.5, from: 3 });
    await hook(node, 'manta', { ...net.uniforms, beat: 0, works: 0.5 }, net.textures);
    node.scale = [HALF, HALF, HALF];
    let beat = 0, works = 0.5, time = 0;
    return {
        node, pose: round.pose,
        update(dt) {
            round.update(dt);
            time += dt;
            // A few beats, and a glide.
            const want = Math.max(0.12, Math.min(1, 0.35 + 0.5 * smooth(-0.2, 0.5, Math.sin(0.37 * time)) + round.climbs));
            works += (want - works) * (1 - Math.exp(-dt / 1.5));
            beat += dt * (0.17 + 0.17 * works);
            node.position = round.pose.p;
            node.setRotation(...round.facing);
            node.setShaderUniform('beat', beat % 1);
            node.setShaderUniform('works', works);
        },
    };
}
