// living.js — what is in the room of whoever works in it: a coat and a hat on
// the pegs by the door and an umbrella under them, curtains at the window, a
// mug of tea by the work.
import { board, oblong, plate, put, ring, rod, skin, turned, wire } from "/lib/nature/made.js";
import { noise } from "/lib/nature/noise.js";
import { BENCH } from "/app/bench.js";
import { ROOM, WINDOW } from "/app/shell.js";

const TAU = 2 * Math.PI, ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Returns { mug } (where the tea is, for its steam). */
export function lived(stuff, rnd) {
    pegs(stuff.place([-1.98, 0, ROOM.back], Math.PI), rnd);
    curtains(stuff.place([0, 0, ROOM.front]));
    return { mug: tea(stuff.place([BENCH.x + 0.93, BENCH.y, BENCH.z + 0.12], 0.7)) };
}

/** A rail of pegs: what hangs on them hangs as its weight has it. */
function pegs(here, rnd) {
    const y = 1.74;
    here.add(board(0.74, 0.085, 0.020, { ease: 0.005, grain: 'x' }), 'paint', { at: [0, y, 0.010] });
    for (const x of [-0.27, -0.09, 0.09, 0.27]) here.add(turned([[0.012, 0], [0.0085, 0.006], [0.0075, 0.030], [0.0085, 0.048], [0.0150, 0.058], [0.0165, 0.068], [0.011, 0.076], [0, 0.077]], 20), 'bench', { at: [x, y, 0.018], tilt: Math.PI / 2 - 0.22 });
    coat(here, [0.09, y + 0.012, 0.062]);
    hat(here, [-0.27, y + 0.016, 0.075]);
    umbrella(here, [-0.30, 0, 0.16]);
    scarf(here, [-0.09, y + 0.013, 0.064], rnd);
}

/** A long coat by its loop: shoulders fallen in, its folds deeper the lower. */
function coat(here, [x, y, z]) {
    const L = 1.02;
    const at = (u, v) => {
        const a = u * TAU, c = Math.cos(a), s = Math.sin(a), low = v * L;
        // Half its breadth and its depth, down from the collar.
        const wide = 0.040 + 0.135 * ease(0, 0.10, v) +0.028 * ease(0.2, 1, v) - 0.022 * ease(0.22, 0.42, v) * ease(0.75, 0.42, v), deep = 0.022 + 0.030 * ease(0, 0.2, v) + 0.026 * ease(0.15, 1, v);
        const fold = (0.004 + 0.022 * ease(0.12, 1, v)) * (0.65 * Math.sin(9 * a + 1.2 + 1.4 * v) + 0.45 * Math.sin(16 * a + 3.1 - 2.0 * v)) * (1 - 0.65 * c * c);
        const r = 1 + 2.2 * noise(c * 2.2, low * 5, s * 2.2 + 4) * 0.045, k = 1 / Math.max(Math.abs(c) ** 3 + Math.abs(s) ** 3, 1e-3) ** (1 / 3);
        const back = s < 0 ? 0.55 : 1;
        // (It is held off the wall by the wainscot's rail, from above it down.)
        const off = 0.048 * ease(0.45, 0.72, v);
        return [x + (wide + fold) * c * r * (0.4 + 0.6 * k), y - 0.018 - low - 0.055 * ease(0, 0.16, v) * Math.abs(c) ** 1.5, Math.max(0.012 + 1.25 * off, z - 0.028 + off + (deep * back + fold * 0.8) * s * r * k)];
    };
    here.add(skin(96, 64, (u, v) => at(1 - u, v)), 'cloth', { own: 0.2 });
    // Its sleeves, hanging forward a little from the elbow.
    for (const s of [-1, 1]) {
        const line = [[s * 0.095, -0.078, -0.026], [s * 0.145, -0.118, -0.022], [s * 0.176, -0.180, -0.018], [s * 0.192, -0.27, -0.012], [s * 0.196, -0.39, 0.000], [s * 0.190, -0.52, 0.012], [s * 0.180, -0.665, 0.026]].map(([a, b, c]) => [x + a, y + b, z + c]);
        here.add(wire(line, (t) => (0.034 + 0.026 * ease(0, 0.26, t) - 0.010 * t) * (1 + 0.05 * Math.sin(38 * t) * ease(0.3, 0.6, t)), 26), 'cloth', { own: 0.2 });
        here.add(wire([[s * 0.1815, -0.615, 0.0222], [s * 0.1795, -0.672, 0.0265]].map(([a, b, c]) => [x + a, y + b, z + c]), 0.0525, 26), 'cloth', { own: 0.2 });
    }
    // Its collar, turned down, and one side of its front lying over the other, buttoned half way.
    for (const s of [-1, 1]) here.add(skin(14, 10, (a, v) => { const u = s > 0 ? 1 - a : a; return [x + s * (0.004 + 0.066 * u) + 0.010 * v, y - 0.010 - 0.040 * u - (0.150 - 0.075 * u) * v, z + 0.020 + 0.016 * v + 0.012 * Math.sin(Math.PI * Math.min(1, v * 1.1)) - 0.020 * u * u]; }), 'cloth', { own: 0.24 });
    for (let k = 0; k < 4; k++) here.add(turned([[0.0105, 0], [0.0112, 0.0018], [0.0095, 0.0034], [0.006, 0.0026], [0, 0.0026]], 18), 'black', { at: [x + 0.022, y - 0.27 - 0.135 * k, z + 0.033 + 0.008 * k], tilt: Math.PI / 2 });
}

/** A felt hat over its peg, its crown pinched, its brim down at the front. */
function hat(here, [x, y, z]) {
    const at = (u, v) => {
        const a = u * TAU, c = Math.cos(a), s = Math.sin(a);
        // v: from the middle of the crown out over it, down its side, and out to the rim.
        let r, h;
        if (v < 0.35) { const t = v / 0.35; r = 0.078 * t; h = 0.108 - 0.012 * t * t; h -= 0.030 * Math.exp(-((c * r / 0.016) ** 2)) * ease(0.085, 0.02, Math.abs(s * r + 0.01)); } else if (v < 0.68) { const t = (v - 0.35) / 0.33; r = 0.078 + 0.016 * t; h = 0.096 * (1 - t); } else { const t = (v - 0.68) / 0.32; r = 0.094 + 0.062 * t; h = 0.004 * Math.sin(Math.PI * t) + 0.016 * t * t * (s < 0 ? -0.2 : -1.5 * s * s) + 0.012 * t * t * Math.abs(c); }
        const oval = 1 + 0.10 * s * s;
        return [r * c, h, r * s * oval];
    };
    const o = { at: [x, y - 0.070, z - 0.002], tilt: 1.12, own: 0.62 };
    here.add(skin(64, 60, (u, v) => at(1 - u, v)), 'cloth', o);
    here.add(skin(64, 60, (u, v) => { const p = at(u, v); return [p[0] * 0.985, p[1] - 0.0022, p[2] * 0.985]; }), 'cloth', o);
    // Its ribbon.
    here.add(skin(64, 2, (u, v) => { const a = -u * TAU, r = 0.0945 - 0.0035 * v; return [r * Math.cos(a), 0.004 + 0.026 * v, r * Math.sin(a) * (1 + 0.10 * Math.sin(a) ** 2)]; }), 'black', o);
}

/** A scarf, doubled over its peg. */
function scarf(here, [x, y, z], rnd) {
    for (const [s, l, d] of [[-1, 0.62, 0.0], [1, 0.50, 0.016]]) here.add(skin(18, 40, (u, v) => {
        const w = 0.022 + 0.036 * ease(0, 0.35, v), q = (0.5 - u) * 2;
        return [x + s * 0.013 * ease(0, 0.2, v) + q * w, y + 0.006 - l * v, z - 0.014 + d + 0.011 * Math.sin(q * 5.2 + 2 * v + s) * ease(0.02, 0.3, v) + 0.014 * Math.cos(Math.PI * Math.min(1, v * 9) / 2)];
    }), 'cloth', { own: 0.86 });
    for (const [s, l, d] of [[-1, 0.62, 0.0], [1, 0.50, 0.016]]) for (let k = 0; k < 22; k++) { const q = (k / 21 - 0.5) * 2, a = [x + s * 0.013 + q * 0.057, y + 0.008 - l, z - 0.014 + d + 0.011 * Math.sin(q * 5.2 + 2 + s)]; here.add(wire([a, [a[0] + 0.003 * (rnd() - 0.5), a[1] - 0.018, a[2]], [a[0] + 0.006 * (rnd() - 0.5), a[1] - 0.036, a[2] + 0.002]], 0.0012, 5), 'cloth', { own: 0.86 }); }
}

/** A furled umbrella, its crook up, leant in the corner. */
function umbrella(here, at) {
    const o = { at, tilt: -0.115, roll: 0.05 };
    here.add(put(rod(0.0045, 0.12, 10), [0, 0, 0]), 'steel', o);
    here.add(skin(40, 40, (u, v) => { const a = -u * TAU, r = (0.010 + 0.022 * Math.sin(Math.PI * Math.min(1, v * 0.62 + 0.30)) ** 1.2) * (1 + 0.16 * Math.sin(8 * a + 9 * v)); return [r * Math.cos(a), 0.07 + 0.60 * v, r * Math.sin(a)]; }), 'black', { ...o, own: 0.4 });
    here.add(put(rod(0.0062, 0.12, 12), [0, 0.66, 0]), 'black', o);
    here.add(wire([[0, 0.77, 0], [0, 0.825, 0], [0, 0.862, 0.010], [0, 0.882, 0.036], [0, 0.872, 0.064], [0, 0.846, 0.078], [0, 0.820, 0.078]], 0.0095, 14), 'bench', { ...o, own: 0.7 });
}

/** Curtains, drawn back to each side on a pole. */
function curtains(here) {
    const y = 2.415, z = 0.075, from = WINDOW.x0 - 0.27, to = WINDOW.x1 + 0.23;
    here.add(put(rod(0.0105, to - from, 16), [0, 0, 0], { roll: -Math.PI / 2 }), 'oldBrass', { at: [from, y, z] });
    for (const [x, s] of [[from, 1], [to, -1]]) {
        here.add(turned([[0, 0], [0.013, 0.002], [0.015, 0.008], [0.011, 0.014], [0.020, 0.024], [0.023, 0.036], [0.017, 0.050], [0, 0.056]], 24), 'oldBrass', { at: [x, y, z], roll: s * Math.PI / 2 });
        here.add(wire([[x + s * 0.05, y - 0.035, 0.002], [x + s * 0.05, y - 0.020, 0.045], [x + s * 0.05, y - 0.011, z]], 0.005, 10), 'oldBrass');
    }
    for (const [x0, x1, own] of [[from + 0.035, WINDOW.x0 - 0.045, 0.1], [WINDOW.x1 + 0.045, to - 0.035, 0.3]]) {
        const w = x1 - x0, n = 5.5, top = y - 0.026, long = 1.50;
        const at = (u, v) => {
            // Pleated at the pole, and freer below; held in a little at the waist where a hand has drawn it.
            const a = u * n * TAU + own * 20, waist = 1 - 0.16 * Math.exp(-(((v - 0.62) / 0.2) ** 2)), q = u - 0.5;
            const f = 0.021 + 0.011 * ease(0, 0.6, v), run = Math.sin(a) + 0.28 * Math.sin(2 * a + 1 + 2.0 * v) + 0.35 * Math.sin(a * 0.5 + 3 * v + own * 9);
            return [x0 + w / 2 + q * w * waist + 0.006 * Math.cos(a) * (0.4 + v), top - long * v - 0.004 * Math.sin(a) * ease(0.9, 1, v), z + f * run * 0.8];
        };
        here.add(skin(132, 40, at), 'curtain', { own });
        here.add(skin(132, 40, (u, v) => { const p = at(1 - u, v); return [p[0], p[1], p[2] - 0.0016]; }), 'curtain', { own });
        for (let k = 0; k <= n; k++) { const u = (k + 0.25 - own * 20 / TAU % 1 + 1) / n; if (u < 1 && u > 0) here.add(wire(ring(0.0175, 22).map(([a, b]) => [0, a, b]), 0.0020, 8, true), 'brass', { at: [x0 + u * w, y - 0.005, z] }); }
    }
}

/** A mug of tea, half drunk, a spoon by it. Where its steam rises from. */
function tea(here) {
    const r = 0.041, h = 0.088;
    here.add(turned([[0, 0.004], [0, 0.002], [r * 0.80, 0.002], [r * 0.84, 0], [r * 0.90, 0.003], [r * 0.98, 0.016], [r, 0.036], [r, h - 0.002], [r * 0.985, h], [r * 0.94, h - 0.001], [r * 0.935, 0.030], [r * 0.80, 0.010], [0, 0.009]], 48), 'glaze');
    here.add(wire([[r * 0.97, h * 0.80, 0], [r * 1.30, h * 0.86, 0], [r * 1.66, h * 0.72, 0], [r * 1.72, h * 0.50, 0], [r * 1.50, h * 0.30, 0], [r * 0.97, h * 0.22, 0]], (t) => 0.0052 + 0.0012 * Math.cos(TAU * t), 14), 'glaze');
    here.add(turned([[r * 0.936, 0], [0, 0.0002]], 48), 'tea', { at: [0, h * 0.70, 0] });
    here.add(put(plate([oblong(0.105, 0.0056, 0.0024)], 0.0016, { ease: 0.0005 }), [0, 0, 0], { tilt: -Math.PI / 2 }), 'steel', { at: [0.085, 0.0020, 0.052], yaw: 0.5 });
    here.add(put(turned([[0, 0], [0.008, 0.0010], [0.0132, 0.0042], [0.0138, 0.0044], [0.0088, 0.0016], [0, 0.0008]].reverse(), 26), [0, 0, 0], { scale: 1 }), 'steel', { at: [0.085 - 0.062 * Math.cos(0.5), 0.0004, 0.052 + 0.062 * Math.sin(0.5)] });
    return here.world([0, h * 0.74, 0]);
}
