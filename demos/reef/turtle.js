// turtle.js — a green turtle that goes the round of the reef, rowing with
// its long fore flippers and gliding between, up under the surface now and
// then for a breath. Its shape, and the way it goes; turtle.bk rows it.
import { grid, hook } from "/lib/nature/build.js";
import { smooth } from "/lib/nature/noise.js";
import { joined } from "/app/corals.js";
import { createRound } from "/app/round.js";

const TAU = 2 * Math.PI, SIZE = 0.95;
/** Its round: past the corals, through the channel, and up for a breath. */
const WAY = [[4, -5.2, 6], [1.2, -5.2, 2], [0.2, -3.1, -4], [-1, -3.2, -11], [-5, -2.2, -17], [-2, -0.75, -23], [5, -1.8, -22], [9, -3.4, -14], [7, -2.6, -6], [10, -1.6, 3], [10, -1.7, 8], [5.5, -3, 10.5]];

/**
 * A length of 1 for its shell, nose toward +z. A vertex's colour: x what it
 * is (0 shell, 0.25 the plates under it, 0.5 skin of the head, 0.75 a
 * flipper), y how far out on its flipper, z how it rows (0.5 not, 0 the hind
 * ones, 1 the fore), w how near the edge of the shell.
 */
function turtle() {
    const tell = (o, ...c) => { for (let i = 0; i < 4; i++) o.c[i] = c[i]; };
    const shell = (up) => grid(40, 14, (u, v, o) => {
        // (Broadest before its middle, and drawn in behind.)
        const a = u * TAU * (up ? 1 : -1), s = Math.sin(a), c = Math.cos(a), z = 0.02 + 0.52 * c * v, rim = v ** 2;
        o.p[0] = 0.41 * Math.sign(s) * Math.abs(s) ** 0.86 * (1 + 0.14 * c) * v; o.p[2] = z;
        o.p[1] = up ? 0.2 * Math.pow(Math.max(0, 1 - rim), 0.62) * (1 - 0.25 * z) + 0.01 * Math.cos(a * 12) * v ** 12 : -0.085 * Math.pow(Math.max(0, 1 - rim * rim), 0.8) - 0.004;
        tell(o, up ? 0 : 0.25, 0, 0.5, v);
    });
    // A lathe along a line, for the head and neck: [z, y, half width, half height].
    const head = grid(16, 12, (u, v, o) => {
        const line = [[0.42, -0.005, 0.085, 0.06], [0.52, 0.012, 0.075, 0.062], [0.60, 0.03, 0.078, 0.07], [0.66, 0.038, 0.082, 0.074], [0.72, 0.036, 0.07, 0.064], [0.78, 0.022, 0.045, 0.042], [0.81, 0.012, 0.004, 0.006]];
        const t = v * (line.length - 1), k = Math.min(line.length - 2, Math.floor(t)), f = smooth(0, 1, t - k), [z, y, w, h] = line[k].map((p, i) => p + (line[k + 1][i] - p) * (i === 0 ? t - k : f)), a = u * TAU;
        o.p[0] = w * Math.sin(a); o.p[1] = y + h * Math.cos(a); o.p[2] = z;
        tell(o, 0.5, 0, 0.5, v);
    });
    // A flipper: a thin blade whose middle line sweeps out and back from its root.
    const flipper = (side, root, long, wide, sweep, fore) => grid(20, 12, (u, v, o) => {
        const a = u * TAU, t = v, out = long * (t - 0.12 * t * t), back = sweep * t ** 1.7 * long;
        const chord = wide * (fore ? (0.62 + 0.9 * t * (1 - t) * 2 - 0.3 * t) * Math.sqrt(Math.max(0, 1 - t ** 5)) : (0.5 + 0.9 * smooth(0, 0.6, t)) * Math.sqrt(Math.max(0, 1 - t ** 4))) + 0.001;
        o.p[0] = side * (root[0] + out); o.p[2] = root[2] - back + chord * Math.cos(a) * side; o.p[1] = root[1] + (0.028 * (1 - 0.75 * t) * Math.sqrt(Math.max(0, 1 - t ** 4)) + 0.001) * Math.sin(a);
        tell(o, 0.75, t, fore ? 1 : 0, 0.5 - 0.5 * Math.cos(a) * side);
    });
    return joined([shell(true), shell(false), head, ...[-1, 1].flatMap((s) => [flipper(s, [0.24, -0.02, 0.33], 0.62, 0.1, 0.75, true), flipper(s, [0.2, -0.03, -0.36], 0.26, 0.085, 0.8, false)])]);
}

export async function createTurtle(scene, { shape, net }) {
    const node = scene.createMesh({ name: 'turtle', data: turtle(), castsShadow: true });
    await hook(node, 'turtle', { ...net.uniforms, beat: 0, works: 0.5, steers: 0 }, net.textures);
    node.scale = [SIZE, SIZE, SIZE];
    const round = createRound(WAY, { shape, pace: 0.42, keeps: 0.7 });
    let beat = 0, works = 0.5;
    return {
        node, pose: round.pose,
        update(dt) {
            round.update(dt);
            // It rows harder when it climbs or turns.
            const want = Math.max(0.3, Math.min(1, 0.55 + 1.4 * round.climbs + Math.abs(round.turns)));
            works += (want - works) * (1 - Math.exp(-dt / 2));
            beat += dt * (0.22 + 0.2 * works);
            node.position = round.pose.p;
            node.setRotation(...round.facing);
            node.setShaderUniform('beat', beat % 1);
            node.setShaderUniform('works', works);
            node.setShaderUniform('steers', round.pose.roll);
        },
    };
}
