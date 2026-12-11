// jellies.js — moon jellies, that come up over the reef as it gets dark and
// drift through it, each beating its bell to keep its height, and are gone
// by day. jelly.bk beats and lights them.
import { grid, hook } from "/lib/nature/build.js";
import { random, smooth } from "/lib/nature/noise.js";
import { joined } from "/app/corals.js";

const TAU = 2 * Math.PI, COUNT = 26, REACH = 17;

/**
 * A jelly 1 across, its bell's middle at the origin, up +Y. A vertex's
 * colour: x how far out from its middle (a bell) or down (an arm), y its own
 * number, z how thick it lies there, w what it is (0 the bell, 0.5 the
 * fringe, 1 the arms by its mouth).
 */
function jelly(level) {
    const round = [56, 28][level], rings = [14, 7][level], rnd = random(12);
    const bell = grid(round, rings, (u, v, o) => {
        const a = -u * TAU, b = v * 1.62, r = 0.5 * Math.sin(b) * (1 + 0.02 * smooth(0.8, 1, v) * Math.cos(16 * a));
        o.p[0] = r * Math.cos(a); o.p[1] = 0.27 * Math.cos(b); o.p[2] = r * Math.sin(a);
        o.uv[0] = u; o.uv[1] = v;
        o.c[0] = v; o.c[1] = 0; o.c[2] = 1; o.c[3] = 0;
    });
    const parts = [bell], hair = [110, 48][level];
    /** A ribbon from `p` down, `wide` at its top. */
    const ribbon = (cuts, at, kind, own) => grid(1, cuts, (u, v, o) => {
        const { p, side, wide } = at(v);
        for (let i = 0; i < 3; i++) o.p[i] = p[i] + side[i] * (u - 0.5) * wide;
        o.uv[0] = u; o.uv[1] = v;
        o.c[0] = v; o.c[1] = own; o.c[2] = 1 - v; o.c[3] = kind;
    });
    for (let i = 0; i < hair; i++) {
        const a = i / hair * TAU, long = 0.13 + 0.09 * rnd();
        parts.push(ribbon([4, 2][level], (v) => ({ p: [0.5 * Math.cos(a), -0.012 - long * v, 0.5 * Math.sin(a)], side: [-Math.sin(a), 0, Math.cos(a)], wide: [0.006, 0.012][level] * (1 - 0.7 * v) }), 0.5, rnd()));
    }
    for (let i = 0; i < 4; i++) {
        const a = (i + 0.5) / 4 * TAU;
        for (const turn of [0, 1.2]) parts.push(ribbon([14, 6][level], (v) => ({ p: [(0.05 + 0.17 * v ** 0.7) * Math.cos(a), 0.1 - 0.42 * v, (0.05 + 0.17 * v ** 0.7) * Math.sin(a)], side: [Math.cos(a + turn + 2 * v), 0.1 * Math.sin(9 * v), Math.sin(a + turn + 2 * v)], wide: 0.085 * (1 - 0.75 * v) * (0.8 + 0.3 * Math.sin(17 * v + i)) }), 1, i / 4));
    }
    return joined(parts);
}

export async function createJellies(scene, { shape, net }) {
    const rnd = random(2112), mesh = jelly(0), far = jelly(1), all = [], data = new Float32Array(16 * COUNT);
    for (let i = 0; i < COUNT; i++) {
        const a = rnd() * TAU, r = REACH * Math.sqrt(rnd());
        all.push({ p: shape.off([r * Math.cos(a), -1.6 - 3.6 * rnd(), -4 + r * Math.sin(a)], 1), v: [0, 0, 0], up: [0, 1, 0], size: 0.2 + 0.2 * rnd(), beat: rnd(), pace: 0.42 + 0.16 * rnd(), own: rnd(), keeps: -1.7 - 3 * rnd(), head: rnd() * TAU });
    }
    const lods = [{ mesh, minDistance: 0, maxDistance: 5, fade: 0.1, castsShadow: false }, { mesh: far, minDistance: 5, maxDistance: 45, fade: 0.1, castsShadow: false }];
    const node = scene.createInstancedMesh({ name: 'jellies', mesh, lods, capacity: COUNT, instances: data, followInstances: true, doubleSided: true, castsShadow: false, color: [0.6, 0.6, 0.6, 0.5] });
    node.cullMargin = 0.5;
    await hook(node, 'jelly', net.uniforms, net.textures);
    let out = 0;
    const lay = () => {
        all.forEach((j, i) => {
            const s = j.size * (out > 0 ? 1 : 0), y = j.up, l = Math.hypot(y[1], y[2]) || 1, x0 = [0, y[2] / l, -y[1] / l], z = [y[1] * x0[2] - y[2] * x0[1], y[2] * x0[0] - y[0] * x0[2], y[0] * x0[1] - y[1] * x0[0]];
            for (let k = 0; k < 3; k++) data.set([s * x0[k], s * y[k], s * -z[k], j.p[k]], 16 * i + 4 * k);
            // Its row's record: where it is in its beat, its own number, how far it has come out of the dark.
            data.set([j.beat % 1, j.own, smooth(0.6 * j.own, 0.6 * j.own + 0.4, out), 1], 16 * i + 12);
        });
        node.setInstances(data);
    };
    lay();
    return {
        node, all,
        get out() { return out; },
        update(dt, day) {
            if (dt <= 0) return;
            const want = day.elevation < -4 ? 1 : 0, was = out;
            out = want > out ? Math.min(1, out + dt / 14) : Math.max(0, out - dt / 10);
            node.visible = out > 0;
            if (!out && !was) return;
            for (const j of all) {
                // It pushes as its bell shuts, and sinks between; it turns where it pushes as it likes.
                j.beat += dt * j.pace * (j.p[1] < j.keeps ? 1.25 : 0.7);
                const push = Math.max(0, Math.sin(TAU * (j.beat % 1))) ** 2;
                j.head += dt * 0.25 * Math.sin(0.1 * j.beat * TAU + 9 * j.own);
                const lean = 0.35 + 0.15 * Math.sin(j.beat * 0.7 + 5 * j.own), up = [Math.sin(lean) * Math.cos(j.head), Math.cos(lean), Math.sin(lean) * Math.sin(j.head)];
                const ease = 1 - Math.exp(-dt * 0.8), slow = Math.exp(-dt * 1.1);
                j.up = j.up.map((u, k) => u + (up[k] - u) * ease);
                const l = Math.hypot(...j.up);
                j.up = j.up.map((u) => u / l);
                j.v = j.v.map((v, k) => v * slow + j.up[k] * push * 0.32 * dt - (k === 1 ? 0.085 * dt : 0));
                const p = j.p.map((x, k) => x + j.v[k] * dt), r = Math.hypot(p[0], p[2] + 4);
                if (r > REACH) j.head = Math.atan2(-(p[2] + 4), -p[0]);
                // (Off the rock, easily: it is all but water.)
                const off = shape.off(p, 0.35 + j.size);
                j.p = p.map((x, k) => x + (off[k] - x) * (1 - Math.exp(-dt * 1.2)));
                j.p[1] = Math.min(j.p[1], -0.9);
            }
            lay();
        },
    };
}
