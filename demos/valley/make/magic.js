// magic.js — what magic is done with and done to: a staff, a wand, crystals
// that grow out of the ground, a cauldron on its fire, a seer's orb, a circle
// of runes, a gong, a target. Each shines in its `glow`, by which its spells
// may go too.
import { random } from "/lib/nature/noise.js";

const KNOWN = ['kind', 'at', 'yaw', 'high', 'of', 'tint', 'glow', 'name'];
const TAU = 2 * Math.PI;

/** One crystal, `wide` across and `high`, its foot at 0: six flat sides that draw in a little, and a point not quite over its middle. */
export function crystalOf({ wide, high, seed }) {
    const rnd = random(seed * 13 + 5), s = { p: [], n: [], q: [], i: [] }, r = wide / 2, neck = high - Math.min(0.45 * high, wide * (0.8 + 0.5 * rnd())), tip = [0.3 * r * (rnd() - 0.5), high, 0.3 * r * (rnd() - 0.5)];
    const out = Array.from({ length: 6 }, () => 0.86 + 0.28 * rnd()), turn = rnd() * TAU;
    const ring = (y, k) => out.map((o, i) => [k * r * o * Math.cos(turn + TAU * i / 6), y, k * r * o * Math.sin(turn + TAU * i / 6)]);
    const low = ring(0, 1), top = ring(neck, 0.8).map(([x, y, z]) => [x, y - 0.18 * wide * rnd(), z]);
    const face = (...at) => {
        const [a, b, c] = at, u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1, from = s.p.length / 3;
        for (const p of at) { s.p.push(...p); s.n.push(...n.map((v) => v / l)); s.q.push(...p); }
        for (let i = 2; i < at.length; i++) s.i.push(from, from + i - 1, from + i);
    };
    for (let i = 0; i < 6; i++) { const j = (i + 1) % 6; face(low[i], top[i], top[j], low[j]); face(top[i], tip, top[j]); }
    return s;
}

/** Each kind: how high it is if nothing is said, m, the least and the most of that; its glow; and how it is made, H high with its foot at F(x, y, z). */
const KINDS = {
    staff: {
        high: [1.75, 0.8, 4], glow: [0.4, 0.7, 1],
        make({ kit, F, H, wood, glow, rnd }) {
            const s = H / 1.75, r = 0.017 * s, wave = (t) => 0.016 * s * Math.sin(5 * t + 6 * rnd), n = 9, head = 0.89 * H;
            kit.tube(Array.from({ length: n }, (_, i) => { const t = i / (n - 1); return F(wave(t), t * head, 0.7 * wave(t + 1.3)); }), Array.from({ length: n }, (_, i) => r * (0.82 + 0.5 * i / (n - 1))), wood);
            kit.turned([[0.4 * r, 0], [0.95 * r, 0.02 * s], [1.05 * r, 0.1 * s], [0, 0.1 * s]], { at: F(wave(0), 0, 0.7 * wave(1.3)), of: 'iron' });
            kit.tube([0.5, 0.53, 0.56, 0.59, 0.62].map((t) => F(wave(t * H / head), t * H, 0.7 * wave(t * H / head + 1.3))), 1.32 * r, { of: 'leather' });
            // (Its head: roots of the wood that close about the stone.)
            const gem = 0.044 * s, mid = head + 0.055 * s + gem;
            for (let k = 0; k < 4; k++) { const a = TAU * k / 4 + 0.4, at = (o, y) => F(wave(1) + o * s * Math.cos(a + 5 * (y - head)), y, 0.7 * wave(2.3) + o * s * Math.sin(a + 5 * (y - head))); kit.tube([at(0.008, head - 0.05 * s), at(0.036, head + 0.02 * s), at(0.061, mid - 0.01 * s), at(0.05, mid + 0.05 * s), at(0.02, mid + 0.1 * s)], [0.8, 0.75, 0.6, 0.42, 0.16].map((w) => w * r), wood); }
            kit.ball(gem, { at: F(wave(1), mid, 0.7 * wave(2.3)), of: 'glow', tint: glow });
            kit.light({ at: F(wave(1), mid + 0.16 * s, 0.7 * wave(2.3) + 0.02), color: glow, bright: 0.35, reach: 5 });
            return F(wave(1), mid, 0.7 * wave(2.3));
        },
    },
    wand: {
        high: [0.36, 0.15, 1.2], glow: [1, 0.85, 0.5],
        make({ kit, F, H, wood, glow }) {
            const s = H / 0.36;
            kit.turned([[0, 0], [0.011, 0.002], [0.013, 0.012], [0.008, 0.022], [0.0105, 0.04], [0.0115, 0.07], [0.0098, 0.1], [0.0125, 0.108], [0.0125, 0.114], [0.0075, 0.122], [0.0062, 0.22], [0.0036, 0.345], [0, 0.35]].map(([r, y]) => [r * s, y * s]), { at: F(0, 0, 0), ...wood });
            for (const y of [0.016, 0.111]) kit.turned([[0.0134 * s, 0], [0.0142 * s, 0.002 * s], [0.0134 * s, 0.004 * s]], { at: F(0, (y - 0.002) * s, 0), of: 'gold' });
            kit.ball(0.0062 * s, { at: F(0, 0.353 * s, 0), of: 'glow', tint: glow });
            return F(0, 0.356 * s, 0);
        },
    },
    sword: {
        high: [1.1, 0.3, 6], glow: [0.55, 0.75, 1],
        make({ kit, F, H, wood, glow, yaw }) {
            // It stands with its point in the ground; in a hand it is the other way up (self.js: its 'tip' is under its 'grip').
            const s = H / 1.1, c = Math.cos(yaw), n = Math.sin(yaw), P = (x, y, z = 0) => F((x * c + z * n) * s, y * s, (z * c - x * n) * s), low = -0.2, guard = 0.66, steel = { of: 'steel', tint: [0.72, 0.75, 0.8] }, gold = { of: 'gold' };
            const blade = (w, thick, from) => kit.plate([[-w, guard], [-0.86 * w, from + 0.11], [0, from], [0.86 * w, from + 0.11], [w, guard]].map(([x, y]) => [x * s, y * s]), { at: F(0, 0, 0), yaw, thick: Math.max(0.0012, thick * s), ...steel });
            blade(0.029, 0.0035, low);
            blade(0.017, 0.0085, low + 0.03);
            // Its runes, down the middle of it on both sides.
            for (const z of [-1, 1]) for (let k = 0; k < 7; k++) { const y = guard - 0.07 - 0.075 * k, w = 0.0085; for (const [a, b] of [[[-w, 0.02], [w, 0.006 * (k % 3)]], [[w, 0.006 * (k % 3)], [-w, -0.016]]]) kit.tube([P(a[0], y + a[1], z * 0.0046), P(b[0], y + b[1], z * 0.0046)], 0.0016 * s, { of: 'glow', tint: glow }); }
            kit.tube([-1, -0.6, -0.2, 0.2, 0.6, 1].map((x) => P(0.115 * x, guard + 0.012 - 0.03 * x * x)), [0.0075, 0.009, 0.012, 0.012, 0.009, 0.0075].map((r) => r * s), gold);
            for (const x of [-1, 1]) kit.ball(0.0125 * s, { at: P(0.117 * x, guard - 0.02), ...gold });
            kit.turned([[0, 0], [0.0135, 0], [0.0155, 0.06], [0.0135, 0.125], [0, 0.125]].map(([r, y]) => [r * s, y * s]), { at: P(0, guard + 0.015), of: 'leather' });
            for (let k = 0; k < 9; k++) kit.turned([[0.0135, 0], [0.0168, 0.002], [0.0135, 0.004]].map(([r, y]) => [r * s, y * s]), { at: P(0, guard + 0.022 + 0.0128 * k), ...gold });
            kit.turned([[0, 0], [0.014, 0], [0.024, 0.012], [0.024, 0.024], [0.012, 0.036], [0, 0.036]].map(([r, y]) => [r * s, y * s]), { at: P(0, guard + 0.138), ...gold });
            kit.ball(0.0135 * s, { at: P(0, guard + 0.178), of: 'glow', tint: glow });
            kit.light({ at: P(0, guard - 0.2, 0.05), color: glow, bright: 0.2, reach: 4 });
            kit.spot('grip', P(0, guard + 0.08));
            return P(0, low);
        },
    },
    crystals: {
        high: [1.3, 0.2, 12], glow: [0.55, 0.4, 1],
        make({ kit, F, H, glow, rnd, crystal }) {
            const all = random(Math.floor(rnd * 1e6)), many = 9;
            for (let k = 0; k < many; k++) {
                const t = k / (many - 1), a = 2.399963 * k + all(), off = 0.34 * H * Math.sqrt(t), high = H * (1 - 0.68 * t) * (0.88 + 0.24 * all()), lean = 0.14 + 0.5 * t * (0.7 + 0.6 * all());
                crystal({ wide: (0.24 - 0.1 * t) * H * (0.85 + 0.3 * all()), high, seed: k + Math.floor(rnd * 1e5) }, { at: F(off * Math.cos(a), -0.1 * H, off * Math.sin(a)), tilt: k ? lean * Math.sin(a) : 0.04, roll: k ? -lean * Math.cos(a) : 0.03, tint: glow });
            }
            for (let k = 0; k < 6; k++) { const a = TAU * k / 6 + all(); kit.rock(0.3 * H * (0.7 + 0.5 * all()), { at: F(0.42 * H * Math.cos(a), -0.02 * H, 0.42 * H * Math.sin(a)), worn: 0.3 }); }
            for (const a of [1.2, 4.3]) kit.light({ at: F(0.75 * H * Math.cos(a), 0.5 * H, 0.75 * H * Math.sin(a)), color: glow, bright: 0.6 * Math.min(2, H), reach: Math.min(40, 4 + 4 * H) });
            return F(0, 0.95 * H, 0);
        },
    },
    cauldron: {
        high: [0.85, 0.3, 4], glow: [0.35, 1, 0.3],
        make({ kit, F, H, glow }) {
            const s = H / 0.85, y = 0.2 * s, pot = [[0, 0], [0.2, 0.02], [0.33, 0.12], [0.39, 0.28], [0.37, 0.44], [0.315, 0.55], [0.35, 0.59], [0.375, 0.62], [0.365, 0.645], [0.325, 0.64], [0.295, 0.585], [0.3, 0.53], [0, 0.53]];
            kit.turned(pot.slice(0, 12).map(([r, h]) => [r * s, h * s]), { at: F(0, y, 0), of: 'iron' });
            kit.turned([[0, 0], [0.31, 0], [0.31, 0.012], [0, 0.016]].map(([r, h]) => [r * s, h * s]), { at: F(0, y + 0.5 * s, 0), of: 'glow', tint: glow });
            for (const [x, z, r] of [[0.1, 0.05, 0.05], [-0.12, 0.09, 0.034], [0.02, -0.14, 0.042], [0.17, -0.08, 0.026], [-0.07, -0.05, 0.028]]) kit.ball([r * s, 0.6 * r * s, r * s], { at: F(x * s, y + 0.515 * s, z * s), of: 'glow', tint: glow });
            for (let k = 0; k < 3; k++) { const a = TAU * k / 3 + 0.5, at = (r, h) => F(r * s * Math.cos(a), h * s, r * s * Math.sin(a)); kit.tube([at(0.27, 0.31), at(0.35, 0.17), at(0.36, -0.02)], [0.036 * s, 0.03 * s, 0.024 * s], { of: 'iron' }); }
            for (const side of [-1, 1]) kit.tube(Array.from({ length: 7 }, (_, i) => { const a = Math.PI * i / 6; return F(side * (0.36 + 0.085 * Math.sin(a)) * s, y + (0.46 + 0.075 * Math.cos(a)) * s, 0); }), 0.012 * s, { of: 'iron' });
            for (let k = 0; k < 5; k++) { const a = TAU * k / 5 + 0.2; kit.beam(F(0.3 * s * Math.cos(a), 0.03 * s, 0.3 * s * Math.sin(a)), F(-0.05 * s * Math.cos(a + 0.4), 0.1 * s, -0.05 * s * Math.sin(a + 0.4)), { wide: 0.06 * s, round: true, of: 'bark' }); }
            kit.fire({ at: F(0, 0.06 * s, 0), wide: 0.42 * s, tall: 0.3 * s });
            kit.smoke({ at: F(0, y + 0.62 * s, 0), wide: 0.4 * s, tall: 2.6 * s, thick: 0.35, steam: 1 });
            kit.light({ at: F(0, y + 0.95 * s, 0), color: glow, bright: 0.7, reach: 6 * Math.sqrt(s) });
            return F(0, y + 0.75 * s, 0);
        },
    },
    orb: {
        high: [1.15, 0.25, 4], glow: [0.5, 0.75, 1],
        make({ kit, F, H, wood, glow }) {
            const s = H / 1.15, R = 0.15 * s, mid = H - R;
            kit.turned([[0, 0], [0.22, 0], [0.23, 0.03], [0.19, 0.06], [0.07, 0.1], [0.045, 0.2], [0.06, 0.3], [0.04, 0.42], [0.05, 0.62], [0.1, 0.7], [0.13, 0.74], [0, 0.74]].map(([r, h]) => [r * s, h * s]), { at: F(0, 0, 0), ...wood });
            for (let k = 0; k < 3; k++) { const a = TAU * k / 3, at = (r, h) => F(r * s * Math.cos(a), h * s, r * s * Math.sin(a)); kit.tube([at(0.07, 0.73), at(0.15, 0.8), at(0.172, 0.94), at(0.155, 1.06), at(0.165, 1.085)], [0.02, 0.017, 0.014, 0.01, 0.005].map((r) => r * s), { of: 'gold' }); }
            kit.ball(R, { at: F(0, mid, 0), of: 'crystal', tint: glow });
            kit.light({ at: F(0, H + 0.15 * s, 0.1 * s), color: glow, bright: 0.6, reach: 6 });
            return F(0, mid, 0);
        },
    },
    circle: {
        high: [3, 1, 14], glow: [0.35, 0.8, 1],
        make({ kit, at: [x0, z0], H, glow, rnd }) {
            // (Its "height" is how far it is across: it lies over the ground as that goes.)
            const R = H / 2, up = (r, a, h = 0.015) => { const x = x0 + r * Math.cos(a), z = z0 + r * Math.sin(a); return [x, kit.ground(x, z) + h, z]; }, line = { of: 'glow', tint: glow }, w = 0.007 * Math.sqrt(H);
            const ring = (r) => kit.tube(Array.from({ length: 48 }, (_, i) => up(r, TAU * i / 48)), w, { closed: true, ...line });
            const star = (r, n, skip) => { for (let k = 0; k < n; k++) { const [a, b] = [TAU * k / n, TAU * (k + skip) / n], [p, q] = [[r * Math.cos(a), r * Math.sin(a)], [r * Math.cos(b), r * Math.sin(b)]]; kit.tube(Array.from({ length: 7 }, (_, i) => { const x = x0 + p[0] + (q[0] - p[0]) * i / 6, z = z0 + p[1] + (q[1] - p[1]) * i / 6; return [x, kit.ground(x, z) + 0.015, z]; }), w, line); } };
            for (const r of [0.97, 0.78, 0.3]) ring(r * R);
            star(0.78 * R, 7, 3);
            // (Runes between its two rings: each a few strokes of its own.)
            const all = random(Math.floor(rnd * 1e6)), many = 14, tall = 0.12 * R;
            for (let k = 0; k < many; k++) {
                const a = TAU * (k + 0.5) / many, on = (u, v) => up(0.875 * R + v * tall, a + u * tall / (0.875 * R)), strokes = [[[-0.35, -0.5], [-0.35, 0.5]], [[0.35, -0.5], [0.35, 0.5]], [[-0.35, 0.5], [0.35, 0]], [[-0.35, 0], [0.35, -0.5]], [[-0.35, 0], [0.35, 0.5]], [[0, -0.5], [0, 0.5]]];
                const first = Math.floor(all() * 6);
                for (const j of [first, (first + 1 + Math.floor(all() * 5)) % 6]) kit.tube(strokes[j].map(([u, v]) => on(u, v)), 0.8 * w, line);
            }
            for (let k = 0; k < 7; k++) { const a = TAU * k / 7, p = up(1.12 * R, a, 0); kit.rock(0.11 * H * (0.8 + 0.5 * all()), { at: [p[0], p[1] + 0.02 * H, p[2]], worn: 0.5 }); }
            const l = up(0, 0, 0.45);
            kit.light({ at: l, color: glow, bright: 0.8, reach: 3 + 1.2 * H });
            return up(0, 0, 0.3);
        },
    },
    portal: {
        high: [3, 1.4, 14], glow: [0.35, 0.55, 1],
        make({ kit, F, H, glow, rnd, yaw }) {
            // A ring of cut stones that stands a little way in the ground, runes on them that shine, and the veil in it.
            const c = Math.cos(yaw), n = Math.sin(yaw), P = (x, y, z) => F(x * c + z * n, y, z * c - x * n), all = random(Math.floor(rnd * 1e6)), many = 18, R = 0.47 * H, r = 0.37 * H, mid = H - R, stone = { of: 'stone', tint: [0.4, 0.4, 0.43] }, line = { of: 'glow', tint: glow };
            for (let k = 0; k < many; k++) {
                const a = TAU * (k + 0.5) / many, m = (R + r) / 2, big = k % 3 === 1 ? 1.12 : 0.94 + 0.08 * all(), x = m * Math.sin(a), y = mid + m * Math.cos(a), long = TAU * m / many - 0.012 * H, deep = 0.13 * H * big, high = (R - r) * big;
                kit.box([long, high, deep], { at: P(x, y, 0), yaw, roll: -a, ease: 0.012 * H, ...stone });
                if (y < 0.1 * H) continue;
                // (Each rune is a few strokes of its own, cut on both faces.)
                const strokes = [[[-0.3, -0.32], [-0.3, 0.32]], [[0.3, -0.32], [0.3, 0.32]], [[-0.3, 0.32], [0.3, 0]], [[-0.3, 0], [0.3, -0.32]], [[0, -0.32], [0, 0.32]]], first = Math.floor(all() * 5), other = (first + 1 + Math.floor(all() * 4)) % 5;
                for (const z of [-1, 1]) for (const j of [first, other]) kit.tube(strokes[j].map(([u, w]) => { const s = 0.62 * u * long, t = 0.8 * w * high; return P(x + s * Math.cos(a) + t * Math.sin(a), y - s * Math.sin(a) + t * Math.cos(a), z * deep / 2); }), 0.006 * H, line);
            }
            // (A slab before it and one behind, as deep as the ground there falls away.)
            const foot = F(0, 0, 0)[1];
            for (const z of [-1, 1]) { const low = Math.min(...[-0.5, 0, 0.5].map((x) => { const p = P(x * H, 0, z * 0.27 * H); return kit.ground(p[0], p[2]) - foot; }), 0) - 0.06 * H, top = 0.015 * H; kit.box([1.1 * H, top - low, 0.2 * H], { at: P(0, (top + low) / 2, z * 0.17 * H), yaw, ease: 0.01 * H, ...stone }); }
            for (const s of [-1, 1]) kit.rock(0.2 * H, { at: P(s * 0.5 * H, 0.03 * H, 0.12 * H * (all() - 0.5)), worn: 0.5 });
            kit.veil({ at: P(0, mid, 0), wide: 2.04 * r, tall: 2.04 * r, way: [n, 0, c], color: glow });
            kit.spot('gate', P(0, 0.03 * H, 0), { yaw });
            return P(0, mid, 0);
        },
    },
    gong: {
        high: [2.1, 0.8, 8], glow: null,
        make({ kit, F, H, wood, name, yaw }) {
            const s = H / 2.1, R = 0.56 * s, beam = 1.92 * s, c = Math.cos(yaw), n = Math.sin(yaw), P = (x, y, z) => F(x * c + z * n, y, z * c - x * n);
            for (const x of [-0.82 * s, 0.82 * s]) {
                kit.beam(P(x, -0.4, 0), P(0.97 * x, beam + 0.12 * s, 0), { wide: 0.11 * s, ...wood });
                kit.beam(P(1.02 * x, 0.06 * s, -0.42 * s), P(1.02 * x, 0.06 * s, 0.42 * s), { wide: 0.12 * s, ...wood });
                for (const z of [-1, 1]) kit.beam(P(1.02 * x, 0.1 * s, z * 0.36 * s), P(x, 0.55 * s, 0), { wide: 0.07 * s, ...wood });
            }
            kit.beam(P(-1.05 * s, beam, 0), P(1.05 * s, beam, 0), { wide: 0.13 * s, thick: 0.1 * s, ...wood });
            // (It hangs from the beam by two cords, and swings with them.)
            kit.part(name('gong'), { at: P(0, beam - 0.05 * s, 0) }, (k) => {
                const G = (x, y, z) => [x * c + z * n, y, z * c - x * n], mid = -0.2 * s - R;
                k.turned([[0, 0.05], [0.1, 0.045], [0.13, 0.02], [0.4, 0.006], [0.52, 0], [0.56, -0.02], [0.56, -0.075], [0.55, -0.075], [0.545, -0.025], [0.5, -0.012], [0, 0.012]].map(([r, y]) => [r * s, y * s]), { at: G(0, mid, 0), yaw, tilt: Math.PI / 2, of: 'bronze' });
                for (const x of [-0.3, 0.3]) k.tube([G(x * s, 0.02 * s, 0), G(0.98 * x * s, mid + 0.46 * s, -0.04 * s)], 0.011 * s, { of: 'leather' });
            });
            return P(0, beam - 0.25 * s - R, 0.1 * s);
        },
    },
    potion: {
        high: [0.24, 0.1, 3], glow: [0.45, 0.8, 1],
        make({ kit, F, H, glow, rnd }) {
            const s = H / 0.24, turned = (list, o, k = s) => kit.turned(list.map(([r, y]) => [r * k, y * k]), { at: F(0, 0, 0), ...o });
            // A round flask of clear glass; the draught in it, shining; a cork, with a cord about the neck and a label on that.
            turned([[0, 0], [0.04, 0], [0.066, 0.016], [0.079, 0.045], [0.078, 0.072], [0.064, 0.102], [0.036, 0.128], [0.0215, 0.148], [0.0195, 0.185], [0.0265, 0.191], [0.0265, 0.199], [0.0195, 0.201]], { of: 'pane' });
            turned([[0, 0.006], [0.037, 0.006], [0.061, 0.02], [0.073, 0.046], [0.072, 0.07], [0.063, 0.09], [0, 0.0905]], { of: 'crystal', tint: glow });
            for (let k = 0; k < 7; k++) { const a = 2.4 * k + 6 * rnd, r = 0.045 * Math.sqrt((k + 0.5) / 7); kit.ball((0.0035 + 0.003 * ((k * 0.618) % 1)) * s, { at: F(r * s * Math.cos(a), 0.0925 * s, r * s * Math.sin(a)), of: 'glow', tint: glow }); }
            turned([[0, 0.178], [0.0165, 0.178], [0.0185, 0.205], [0.021, 0.224], [0, 0.226]], { of: 'bark' });
            kit.tube(Array.from({ length: 12 }, (_, i) => F(0.0225 * s * Math.cos(TAU * i / 12), 0.163 * s, 0.0225 * s * Math.sin(TAU * i / 12))), 0.0026 * s, { closed: true, of: 'leather' });
            kit.sheet([0, 1].map((v) => [-0.017, 0, 0.017].map((x) => F(x * s, (0.158 - 0.05 * v) * s, (0.0245 + 0.034 * v) * s))), { of: 'bone', thick: Math.max(0.001, 0.001 * s) });
            kit.light({ at: F(0, 0.26 * s, 0), color: glow, bright: 0.18 * Math.min(4, s), reach: 2.5 * Math.sqrt(s) });
            return F(0, 0.2 * s, 0);
        },
    },
    target: {
        high: [1.7, 0.6, 6], glow: null,
        make({ kit, F, H, wood, name, yaw }) {
            const s = H / 1.7, c = Math.cos(yaw), n = Math.sin(yaw), P = (x, y, z) => [x * c + z * n, y, z * c - x * n], R = 0.48 * s, mid = H - R;
            kit.beam(F(...P(-0.4 * s, 0.03 * s, 0)), F(...P(0.4 * s, 0.03 * s, 0)), { wide: 0.12 * s, thick: 0.1 * s, ...wood });
            kit.beam(F(...P(0, 0.03 * s, -0.4 * s)), F(...P(0, 0.03 * s, 0.4 * s)), { wide: 0.12 * s, thick: 0.1 * s, ...wood });
            // (The rest of it goes over backward, about its foot.)
            kit.part(name('target'), { at: F(0, 0.06 * s, 0) }, (k) => {
                for (const x of [-0.17, 0.17]) k.beam(P(x * s, 0, -0.03 * s), P(x * s, mid + 0.2 * s, -0.03 * s), { wide: 0.06 * s, ...wood });
                const disc = (r, deep, o) => k.turned([[0, 0], [r * s, 0], [r * s, deep * s], [0, deep * s]], { at: P(0, mid, 0), yaw, tilt: Math.PI / 2, ...o });
                disc(0.48, 0.09, { of: 'thatch' });
                for (const [r, deep, tint] of [[0.44, 0.094, [0.9, 0.88, 0.8]], [0.35, 0.097, [0.1, 0.1, 0.12]], [0.26, 0.1, [0.12, 0.35, 0.62]], [0.17, 0.103, [0.75, 0.1, 0.08]], [0.08, 0.106, [0.92, 0.75, 0.15]]]) disc(r, deep, { of: 'cloth', tint });
            });
            return F(...P(0, mid, 0.1 * s));
        },
    },
};
export const MAGIC = Object.keys(KINDS);
/** How high each kind is: [as a rule, at least, at most], m. */
export const HIGHS = Object.fromEntries(MAGIC.map((k) => [k, KINDS[k].high]));
/** What has no wood to be of a tint: its light is. */
const ALL_LIGHT = ['sword','crystals', 'cauldron', 'circle', 'potion', 'portal'];

/**
 * Make the magic thing `o` with `kit`; crystal() is how a crystal is added to it, and taken(name) whether
 * there is a part of that name. Returns { tip: [x, y, z], part }: where its spells come from, and what of it moves.
 */
export function magic(kit, o, want, say, { inside, taken, chance, crystal }) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`magic: give its options in an object, not ${say(o)}`);
    for (const k of Object.keys(o)) if (!KNOWN.includes(k)) throw new TypeError(`magic has no option ${k}; it has ${KNOWN.join(', ')}`);
    const kind = o.kind ?? 'staff', K = Object.hasOwn(KINDS, kind) ? KINDS[kind] : null;
    if (!K) throw new TypeError(`magic's kind must be one of ${MAGIC.join(', ')}, not ${say(kind)}`);
    if (inside && kind !== 'staff' && kind !== 'wand' && kind !== 'sword' && kind !== 'orb' && kind !== 'potion') throw new Error(`a ${kind} is not made inside a part (${inside})`);
    const [usual, least, most] = K.high, H = want.number(o.high ?? usual, `magic's high`, least, most), yaw = want.number(o.yaw ?? 0, "magic's yaw", -100, 100);
    // (In a hand it is held by its middle: at is its foot all the same.)
    const a = o.at ?? (inside ? [0, 0, 0] : [0, 0]), x = want.number(a[0], "magic's at x"), z = want.number(a.at(-1), "magic's at z"), y = a.length === 3 ? want.number(a[1], "magic's at y") : kit.ground(x, z);
    const wood = { of: want.of(o.of, 'magic', 'oak'), ...(o.tint ? { tint: want.color(o.tint, "magic's tint") } : {}) }, glow = K.glow && want.light(o.glow ?? (ALL_LIGHT.includes(kind) ? o.tint : null) ?? K.glow, "magic's glow");
    let part = null;
    const name = (usually) => { part = o.name ?? usually; for (let k = 2; taken(part); k++) part = `${o.name ?? usually} ${k}`; return part; };
    const tip = K.make({ kit, at: [x, z], F: (dx, dy, dz) => [x + dx, y + dy, z + dz], H, yaw, wood, glow, name, rnd: chance(), crystal });
    return { tip: tip.map((v) => Math.round(v * 1e4) / 1e4), part };
}
