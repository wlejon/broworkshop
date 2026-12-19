// plants.js — what grows: a tree with its boughs and every leaf, and flowers,
// each with its stalk and petals. tree() and flowers() say what is where, in
// the kit's own makers; limbsOf, leavesOf and bloomsOf are the shapes of those.
import { random } from "/lib/nature/noise.js";

const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const round = (v) => Math.round(v * 1e3) / 1e3, empty = (tint) => ({ ...(tint ? { tint } : {}), p: [], n: [], q: [], i: [] });

/** How each tree is: its leaves' colours, how long and wide one is (m), how wide its crown is and where that begins, in its heights, how thick its trunk; `bark`, where it is not brown. */
const TREES = {
    oak: { leaf: [0.27, 0.4, 0.13], size: [0.15, 0.1], wide: 1.05, bare: 0.28, thick: 0.05 },
    apple: { leaf: [0.34, 0.48, 0.17], size: [0.11, 0.07], wide: 1.15, bare: 0.3, thick: 0.045 },
    birch: { leaf: [0.46, 0.58, 0.2], size: [0.075, 0.055], wide: 0.46, bare: 0.3, thick: 0.02, bark: [0.82, 0.8, 0.75] },
    willow: { leaf: [0.5, 0.6, 0.28], size: [0.16, 0.036], wide: 0.95, bare: 0.3, thick: 0.05 },
    pine: { leaf: [0.14, 0.27, 0.14], size: [0.16, 0.022], wide: 0.46, bare: 0.1, thick: 0.028 },
    bush: { leaf: [0.26, 0.4, 0.14], size: [0.075, 0.05], wide: 1.25, bare: 0.02, thick: 0.03 },
    dead: { leaf: [0.3, 0.3, 0.3], size: [0.1, 0.05], wide: 0.95, bare: 0.3, thick: 0.045, bark: [0.5, 0.47, 0.43] },
};
const TREE = ['kind', 'at', 'high', 'wide', 'thick', 'lean', 'leaves', 'tint', 'bark', 'blossom', 'fruit', 'seed'];

/** Grow the tree `o` with `kit`: returns { top, bough: [x, y, z], a place under its strongest bough where something can hang }. */
export function tree(kit, o, want, say, add) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`tree: give its options in an object, not ${say(o)}`);
    for (const k of Object.keys(o)) if (!TREE.includes(k)) throw new TypeError(`tree has no option ${k}; it has ${TREE.join(', ')}`);
    const kind = o.kind ?? 'oak';
    if (!Object.hasOwn(TREES, kind)) throw new TypeError(`tree's kind must be one of ${Object.keys(TREES).join(', ')}, not ${say(kind)}`);
    const T = TREES[kind], at = o.at ?? [0, 0], x0 = want.number(at[0], "tree's at x"), z0 = want.number(at.at(-1), "tree's at z"), H = want.number(o.high ?? (kind === 'bush' ? 1.2 : 7), "tree's high", 0.3, 30), W = want.number(o.wide ?? T.wide * H, "tree's wide", 0.1, 40) / 2;
    const R = want.number(o.thick ?? 2 * T.thick * H, "tree's thick", 0.01, 6) / 2, lean = want.number(o.lean ?? 0.06, "tree's lean", -0.8, 0.8), many = kind === 'dead' ? 0 : want.number(o.leaves ?? 1, "tree's leaves", 0, 1.5);
    const rnd = random((o.seed === undefined ? Math.floor(kit.chance() * 1e6) : want.number(o.seed, "tree's seed", 0, 1e6)) + 11), g = kit.ground(x0, z0), limbs = [], ends = [];
    const turn = rnd() * 6.283, P = (d, y) => [x0 + d[0], g + y, z0 + d[1]], mid = [x0 + lean * H * 0.5, g + (0.5 + 0.5 * T.bare) * H, z0];
    /** A limb from `a` along `d`, `long`, `r` thick at its foot and `r1` at its end, bending by `up` as it goes; its points. */
    const limb = (a, d, long, r, r1, up, wild, n = 5) => {
        const pts = [[...a, r]];
        let p = a, way = unit(d);
        for (let k = 1; k <= n; k++) {
            way = unit([way[0] + wild * (rnd() - 0.5), way[1] + up / n + wild * 0.7 * (rnd() - 0.5), way[2] + wild * (rnd() - 0.5)]);
            p = p.map((v, i) => v + way[i] * long / n);
            pts.push([...p, r + (r1 - r) * (k / n) ** 0.8]);
        }
        limbs.push(pts);
        return { pts, end: p, way };
    };
    let bough = null;
    if (kind === 'pine') {
        const trunk = limb(P([0, 0], -0.3), [lean, 1, 0], H + 0.3, R, 0.012 * H / 7, 0, 0.03, 8).pts, rows = Math.max(6, Math.round(H * 2.6));
        for (let k = 0; k < rows; k++) for (let n = k > rows - 3 ? 4 : 7, i = 0; i < n; i++) {
            const t = (k + 0.4 * rnd()) / rows, y = T.bare + (1 - T.bare) * t, f = y * 8, a = trunk[Math.min(8, Math.floor(f))], b = trunk[Math.min(8, Math.floor(f) + 1)], c = a.map((v, j) => v + (b[j] - v) * (f % 1)), w = turn + k * 1.1 + (i + 0.4 * rnd()) * 6.283 / n;
            const long = Math.max(0.12 * W, W * (1 - t) ** 0.85 * (0.85 + 0.3 * rnd())), d = [Math.sin(w), 0.1 + 0.5 * t - 0.25 * (1 - t), Math.cos(w)], { pts } = limb(c.slice(0, 3), d, long, 0.35 * c[3] + 0.004, 0.004, 0.25, 0.1, 3);
            for (let j = 0; j < 3; j++) ends.push([...pts[j].slice(0, 3), ...pts[j + 1].slice(0, 3), (0.09 + 0.1 * long) * (1.1 - j * 0.25)]);
            if (!bough && long > 0.6 * W) bough = pts[2].slice(0, 3);
        }
    } else {
        const low = T.bare * H, foot = limb(P([0, 0], -0.4), [lean, 1, 0.3 * lean], low + 0.4, 1.12 * R, 0.8 * R, 0, kind === 'birch' ? 0.06 : 0.22, 4), top = foot.end;
        // (Its roots show where it goes into the ground.)
        if (kind !== 'bush') for (let i = 0; i < 5; i++) { const a = turn + i * 1.257 + 0.5 * rnd(), d = [Math.sin(a), Math.cos(a)], e = P([2.6 * R * d[0], 2.6 * R * d[1]], 0); e[1] = kit.ground(e[0], e[2]) - 0.06; limbs.push([[...P([0.35 * R * d[0], 0.35 * R * d[1]], 1.5 * R), 0.5 * R], [...P([1.1 * R * d[0], 1.1 * R * d[1]], 0.45 * R), 0.42 * R], [...e, 0.16 * R]]); }
        const grow = (a, d, long, r, left) => {
            const { pts, end, way } = limb(a, d, long, r, left ? 0.6 * r : 0.004, kind === 'willow' ? 0.1 : 0.35, 0.5, 4);
            if (!left) { ends.push([...pts[1].slice(0, 3), ...end, 0.5 * long]); return; }
            const n = left > 1 ? 3 : 4, s = unit(cross(way, [0.3, 1, 0.2])), t = cross(way, s), w0 = rnd() * 6.283;
            for (let i = 0; i < n; i++) {
                const w = w0 + i * 6.283 / n + 0.7 * (rnd() - 0.5), out = 0.75 + 0.3 * rnd(), from = i === 0 ? end : pts[3].slice(0, 3).map((v, j) => v + (end[j] - v) * rnd());
                grow(from, way.map((v, j) => v + out * (s[j] * Math.cos(w) + t[j] * Math.sin(w)) + (j === 1 ? 0.12 : 0)), long * (0.62 + 0.16 * rnd()), 0.62 * r, left - 1);
            }
        };
        const slim = kind === 'birch', n = slim ? 9 : kind === 'bush' ? 7 : 5, deep = slim || H < 2.5 ? 1 : 2, up = H - low;
        if (slim) {
            const stem = limb(top, [lean, 1, 0], up * 0.95, 0.8 * R, 0.006, 0, 0.1, 6).pts;
            for (let i = 0; i < 2 * n; i++) { const t = i / (2 * n), k = Math.min(5, Math.floor(t * 6)), c = stem[k].map((v, j) => v + (stem[k + 1][j] - v) * (t * 6 - k)), w = turn + i * 2.4; grow(c.slice(0, 3), [Math.sin(w), 0.9, Math.cos(w)], W * (1.0 - 0.6 * t) * 0.75, 0.45 * c[3], 1); }
        } else for (let i = 0; i < n; i++) {
            // (One bough, to its own right, is level and strong.)
            const w = i ? turn + i * 6.283 / (n - 1) : Math.PI / 2, rise = i ? 0.55 + 0.75 * rnd() : 0.16, share = 1 / Math.hypot(1, rise), long = (i ? 1 : 0.95) * Math.min(W * 0.5 / share, up * 0.55 / Math.max(0.3, rise * share));
            if (kind === 'bush') grow([top[0], g + 0.05, top[2]], [Math.sin(w), 0.5 + 1.2 * rnd(), Math.cos(w)], 0.5 * Math.min(W * 1.2, H), 0.4 * R, 1);
            else grow(top, [Math.sin(w), rise, Math.cos(w)], long, (i ? 0.5 : 0.56) * R, deep);
            if (!i) { const b = limbs.findLast((l) => l[0][0] === top[0] && l[0][1] === top[1]) ?? limbs[0], [p, q] = [b[3] ?? b.at(-1), b[4] ?? b.at(-1)]; bough = [0, 1, 2].map((j) => (p[j] + q[j]) / 2 - (j === 1 ? p[3] : 0)); }
        }
        if (!slim && kind !== 'bush') grow(top, [lean, 1, 0], up * 0.42, 0.6 * R, deep);
        // A willow's twigs hang down in long strands.
        if (kind === 'willow') for (const e of ends.splice(0)) for (let k = 0; k < 8; k++) { const a = [e[3] + 0.9 * e[6] * (rnd() - 0.5) * 2, e[4], e[5] + 0.9 * e[6] * (rnd() - 0.5) * 2], end = Math.max(kit.ground(a[0], a[2]) + 0.35 + 0.8 * rnd(), a[1] - (0.3 + 0.35 * rnd()) * H); ends.push([...a, a[0] + 0.1, Math.min(end, a[1] - 0.2), a[2], 0.09]); }
    }
    const bark = o.bark ?? T.bark;
    add('limbs', { of: 'bark', ...(bark ? { tint: want.color(bark, "tree's bark") } : {}) }, { limbs: limbs.map((l) => l.map((p) => p.map(round))) });
    const strands = ends.map((e) => e.map(round)), seed = Math.floor(rnd() * 1e6), tint = want.color(o.tint ?? T.leaf, "tree's tint"), around = mid.map(round);
    if (many && strands.length) {
        // (So many leaves as hide the sky where the crown is thick, each the larger where they would be too many.)
        const fine = ['pine', 'willow'].includes(kind), grown = Math.max(0.55, Math.min(1.7, (H / 6) ** 0.6)), size = T.size.map((v) => round(v * (kind === 'bush' ? Math.max(0.7, Math.min(1.3, H)) : grown))), area = strands.reduce((s, e) => s + (fine ? 12 * Math.hypot(e[3] - e[0], e[4] - e[1], e[5] - e[2]) * e[6] : 12 * e[6] ** 2), 0);
        const n = Math.round(Math.min(26000, many * (fine ? 3.4 : 1.7) * area / (size[0] * size[1]))), part = { strands, around, wide: round(W), lie: kind === 'pine' ? 0.75 : kind === 'willow' ? 0.85 : 0.15 };
        const blossom = o.blossom ? Math.round(0.5 * n) : 0;
        add('leaves', { of: 'foliage', tint }, { ...part, n: n - blossom, size, seed });
        if (blossom) add('leaves', { of: 'foliage', tint: want.color(o.blossom, "tree's blossom") }, { ...part, n: blossom, size: [0.055 * grown, 0.05 * grown].map(round), seed: seed + 1 });
    }
    if (o.fruit && many) {
        const c = want.color(o.fruit, "tree's fruit");
        for (let i = 0; i < 9; i++) { const a = rnd() * 6.283, r = R + (0.25 + 0.6 * rnd()) * W, x = x0 + r * Math.sin(a), z = z0 + r * Math.cos(a); add('ball', { of: 'leaf', tint: c, at: [x, kit.ground(x, z) + 0.015, z].map(round) }, { size: [0.045, 0.042, 0.045] }); }
        for (let i = 0; i < Math.min(60, strands.length); i++) { const e = strands[Math.floor(rnd() * strands.length)], hung = kind === 'pine' || kind === 'willow', t = hung ? 0.2 + 0.6 * rnd() : 1, off = hung ? 0 : 0.8 * e[6]; add('ball', { of: 'leaf', tint: c, at: [0, 1, 2].map((j) => round(e[j] + t * (e[j + 3] - e[j]) + off * (j === 1 ? -0.35 * rnd() : rnd() - 0.5) - (j === 1 ? 0.03 : 0))) }, { size: [0.045, 0.042, 0.045] }); }
    }
    return { top: round(g + H), bough: (bough ?? mid).map(round) };
}

/** The flowers: how high one is and how wide its bloom (m), how it is made, and the colours it comes in. */
const FLOWERS = {
    daisy: { high: 0.32, size: 0.065, form: 'rays', tints: [[0.97, 0.96, 0.92]] },
    poppy: { high: 0.45, size: 0.09, form: 'bowl', tints: [[0.88, 0.14, 0.08]] },
    tulip: { high: 0.38, size: 0.065, form: 'cup', tints: [[0.9, 0.2, 0.25], [0.97, 0.8, 0.25], [0.93, 0.55, 0.65], [0.55, 0.25, 0.6]] },
    rose: { high: 0.7, size: 0.085, form: 'rose', tints: [[0.82, 0.12, 0.2], [0.95, 0.7, 0.72], [0.96, 0.93, 0.85]] },
    lavender: { high: 0.5, size: 0.02, form: 'spike', tints: [[0.52, 0.42, 0.8]] },
    foxglove: { high: 1.0, size: 0.04, form: 'spike', tints: [[0.78, 0.35, 0.65], [0.93, 0.85, 0.9]] },
    hollyhock: { high: 1.6, size: 0.085, form: 'spike', tints: [[0.85, 0.3, 0.5], [0.95, 0.75, 0.8], [0.55, 0.1, 0.25]] },
    sunflower: { high: 1.7, size: 0.24, form: 'rays', tints: [[0.98, 0.75, 0.1]] },
    bluebell: { high: 0.3, size: 0.022, form: 'spike', tints: [[0.35, 0.4, 0.85]] },
    buttercup: { high: 0.3, size: 0.035, form: 'bowl', tints: [[0.98, 0.83, 0.12]] },
};
const BED = ['at', 'yaw', 'wide', 'deep', 'round', 'kinds', 'tints', 'thick', 'high', 'seed'];

/** Plant the flowers `o`: returns { spots: [[x, y, z], ...] }, where some of the blooms are. */
export function flowers(kit, o, want, say, add) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`flowers: give their options in an object, not ${say(o)}`);
    for (const k of Object.keys(o)) if (!BED.includes(k)) throw new TypeError(`flowers has no option ${k}; it has ${BED.join(', ')}`);
    const kinds = [o.kinds ?? ['daisy', 'poppy', 'tulip', 'lavender']].flat();
    for (const k of kinds) if (!Object.hasOwn(FLOWERS, k)) throw new TypeError(`flowers' kinds are of ${Object.keys(FLOWERS).join(', ')}, not ${say(k)}`);
    if (!kinds.length) throw new TypeError("flowers' kinds must name one at least");
    const at = o.at ?? [0, 0], x0 = want.number(at[0], "flowers' at x"), z0 = want.number(at.at(-1), "flowers' at z"), wide = want.number(o.wide ?? 3, "flowers' wide", 0.05, 40), deep = want.number(o.deep ?? (o.round ? wide : 1.2), "flowers' deep", 0.05, 40), yaw = want.number(o.yaw ?? 0, "flowers' yaw", -100, 100), tall = want.number(o.high ?? 1, "flowers' high (times the usual)", 0.2, 3);
    const tints = o.tints?.map((c, i) => want.color(c, `flowers' tint ${i}`)), rnd = random((o.seed === undefined ? Math.floor(kit.chance() * 1e6) : want.number(o.seed, "flowers' seed", 0, 1e6)) + 5), area = wide * deep * (o.round ? 0.785 : 1), mean = kinds.reduce((s, k) => s + FLOWERS[k].high, 0) / kinds.length;
    const n = Math.max(1, Math.round(Math.min(900, area * want.number(o.thick ?? Math.min(40, 9 / mean), "flowers' thick (how many to a square metre)", 0.1, 200)))), across = Math.max(1, Math.round(Math.sqrt(n * wide / deep))), rows = Math.ceil(n / across), c = Math.cos(yaw), s = Math.sin(yaw), beds = new Map(), spots = [];
    for (let i = 0; i < n; i++) {
        let u = ((i % across) + 0.5 + 0.9 * (rnd() - 0.5)) / across - 0.5, v = (Math.floor(i / across) + 0.5 + 0.9 * (rnd() - 0.5)) / rows - 0.5;
        if (o.round) { const r = Math.sqrt(rnd()) / 2, a = rnd() * 6.283; u = r * Math.cos(a); v = r * Math.sin(a); }
        // (Each kind in drifts of its own, the tall ones to the back.)
        const drift = Math.sin(u * wide * 1.7 + 1.3) + Math.cos(u * wide * 0.8 - v * deep * 2.1) + 1.2 * (rnd() - 0.5), order = kinds.length > 1 && !o.round ? [...kinds].sort((a, b) => FLOWERS[b].high - FLOWERS[a].high) : kinds;
        const kind = order[Math.max(0, Math.min(kinds.length - 1, Math.floor(((o.round ? 0.5 : v + 0.5) + 0.16 * drift) * kinds.length)))], F = FLOWERS[kind], all = tints ?? F.tints.map((t) => want.color(t, 'tint')), tint = all[Math.floor(rnd() * all.length) % all.length], key = `${kind}|${tint}`;
        const x = x0 + u * wide * c + v * deep * s, z = z0 + v * deep * c - u * wide * s, y = kit.ground(x, z), high = F.high * tall * (0.75 + 0.45 * rnd());
        if (!beds.has(key)) beds.set(key, { form: F.form, size: F.size * Math.max(0.6, Math.min(1.6, tall)), tint, spots: [] });
        beds.get(key).spots.push([x, y, z, high].map(round));
        if (spots.length < 40 && rnd() < 60 / n) spots.push([x, y + high, z].map(round));
    }
    for (const { form, size, tint, spots: own } of beds.values()) add('blooms', { of: 'foliage', tint }, { form, size: round(size), spots: own, seed: Math.floor(rnd() * 1e6) });
    return { spots };
}

/** Tapering limbs, each [x, y, z, radius] points: one shape, its bark drawn out along them. */
export function limbsOf({ limbs }) {
    const s = empty();
    for (const [own, l] of limbs.entries()) {
        const sides = l[0][3] > 0.12 ? 12 : l[0][3] > 0.03 ? 7 : 4;
        let run = own * 1.7, side = null;
        for (let k = 0; k < l.length; k++) {
            const [a, b] = [l[Math.max(0, k - 1)], l[Math.min(l.length - 1, k + 1)]], d = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
            side = unit(cross(d, cross(side ?? (Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]), d)));
            const up = cross(d, side), r = l[k][3], from = s.p.length / 3;
            if (k) run += Math.hypot(...[0, 1, 2].map((i) => l[k][i] - l[k - 1][i]));
            for (let j = 0; j <= sides; j++) {
                const t = j / sides * 6.2831853, n = side.map((v, i) => v * Math.cos(t) + up[i] * Math.sin(t));
                s.p.push(...n.map((v, i) => l[k][i] + v * r)); s.n.push(...n); s.q.push(run, r * Math.cos(t), r * Math.sin(t));
                if (k && j) s.i.push(from + j - 1, from + j, from + j - sides - 2, from + j, from + j - sides - 1, from + j - sides - 2);
            }
        }
    }
    return s;
}

/** Put on `s` a leaf from `a` along `d`, `long` and `wide`, lit as `n` faces; `own` is its number, `open` how much of the sky it sees. */
function leaf(s, a, d, side, n, long, wide, own, open) {
    const v = s.p.length / 3, up = cross(side, d), fold = 0.22 * wide;
    for (const [t, w, f, far] of [[0, 0, 0, 0], [0.45, 0.5, fold, 0.5], [1, 0, -0.06 * long, 1], [0.45, -0.5, fold, 0.5]]) {
        s.p.push(...a.map((c, i) => c + d[i] * t * long + side[i] * w * wide + up[i] * f)); s.n.push(...n); s.q.push(own, open, far);
    }
    s.i.push(v, v + 1, v + 2, v, v + 2, v + 3);
}

/** A petal like it, round at its end and hollow. */
function petalOn(s, a, d, side, n, long, wide, own) {
    const v = s.p.length / 3, up = cross(side, d);
    for (const [t, w, f] of [[0, 0, 0], [0.4, 0.4, 0.1], [0.8, 0.5, 0.16], [1, 0.2, 0.08], [1, -0.2, 0.08], [0.8, -0.5, 0.16], [0.4, -0.4, 0.1], [0.55, 0, -0.04]]) {
        s.p.push(...a.map((c, i) => c + d[i] * t * long + side[i] * w * wide + up[i] * f * wide)); s.n.push(...unit(n.map((c, i) => c - 0.5 * w * side[i]))); s.q.push(own + 0.1 * (t - 0.5), 0.55 + 0.45 * t, t);
    }
    for (let k = 0; k < 7; k++) s.i.push(v + 7, v + k, v + (k + 1) % 7);
}

/** Leaves about `strands`, [from, to, how far off]: so many, so large, lying along the strand as much as `lie` says. */
export function leavesOf({ strands, around, wide, lie, n, size: [long, broad], seed }) {
    const s = empty(), rnd = random(seed + 3), ball = () => unit([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]);
    const shares = [];
    let sum = 0;
    for (const e of strands) shares.push(sum += lie > 0.5 ? Math.hypot(e[3] - e[0], e[4] - e[1], e[5] - e[2]) * e[6] : e[6] ** 2);
    for (let i = 0, k = 0; i < n; i++) {
        while (k < strands.length - 1 && shares[k] < (i + 0.5) / n * sum) k++;
        const e = strands[k], t = rnd(), b = ball(), way = unit([e[3] - e[0], e[4] - e[1], e[5] - e[2]]), off = lie > 0.5 ? 0.12 * rnd() : rnd() ** 0.45;
        const a = [0, 1, 2].map((j) => e[j] + t * (e[j + 3] - e[j]) + b[j] * off * e[6] * (j === 1 && lie < 0.5 ? 0.75 : 1));
        const d = unit([0, 1, 2].map((j) => lie * way[j] + (1 - lie) * b[j] + 0.35 * (rnd() - 0.5) - (j === 1 && lie < 0.5 ? 0.25 : 0))), side = unit(cross(d, ball())), face = cross(side, d), out = unit(a.map((v, j) => v - around[j]));
        const on = face[0] * out[0] + face[1] * out[1] + face[2] * out[2] < 0 ? -1 : 1, far = Math.hypot(a[0] - around[0], a[2] - around[2]) / wide, k2 = 0.75 + 0.5 * rnd();
        leaf(s, a, d, side, unit(face.map((v, j) => 0.5 * on * v + 0.8 * out[j] + (j === 1 ? 0.25 : 0))), long * k2, broad * k2, rnd(), Math.min(1, 0.25 + 0.45 * off + 0.35 * far + 0.25 * Math.max(0, out[1])));
    }
    return s;
}

const GREEN = [0.085, 0.14, 0.03], HEART = [0.5, 0.28, 0.02];
/** Flowers of one form, each at [x, y, z, how high]: shapes for their stalks and leaves, their petals, and their hearts. */
export function bloomsOf({ form, size, spots, seed, tint }) {
    const green = empty(GREEN), petal = empty(tint), heart = empty(form === 'rays' && size > 0.15 ? [0.07, 0.035, 0.012] : HEART), rnd = random(seed + 9);
    const bloom = (c, up, r) => {
        const s0 = unit(cross(up, [0.31, 0.2, 0.93])), t0 = cross(up, s0), n = form === 'rays' ? (size > 0.15 ? 18 : 12) : form === 'rose' ? 14 : 5, own = rnd(), w0 = rnd() * 6.283;
        for (let i = 0; i < n; i++) {
            // (How far each petal lies open: 1 flat, 0 shut; a rose's all ways from its heart.)
            const lie = { rays: 0.95, bowl: 0.6, cup: 0.22, rose: 0.12 + 0.85 * i / n, spike: 0.7 }[form] + 0.12 * (rnd() - 0.5), w = w0 + i * (form === 'rose' ? 2.4 : 6.283 / n), out = s0.map((v, j) => v * Math.cos(w) + t0[j] * Math.sin(w)), d = unit(out.map((v, j) => v * lie + up[j] * (1 - lie)));
            const across = unit(cross(up, out)), wide = { rays: 5.6 / n, bowl: 1.25, cup: 1.0, rose: 0.95, spike: 1.1 }[form] * r, n0 = unit(up.map((v, j) => v + 0.35 * out[j]));
            (form === 'rays' ? leaf : petalOn)(petal, c.map((v, j) => v + out[j] * (form === 'cup' ? 0.3 : form === 'rays' ? 0.22 : 0.06) * r), d, across, n0, (form === 'cup' ? 1.5 : 1) * r, wide, own, 1);
        }
        if (form === 'rays' || form === 'bowl') {
            const v = heart.p.length / 3, hr = (form === 'rays' ? (size > 0.15 ? 0.45 : 0.3) : 0.2) * r;
            heart.p.push(...c.map((x, j) => x + up[j] * 0.22 * r)); heart.n.push(...up); heart.q.push(own, 1, 1);
            for (let i = 0; i < 7; i++) { const o2 = s0.map((x, j) => x * Math.cos(i * 0.8976) + t0[j] * Math.sin(i * 0.8976)); heart.p.push(...c.map((x, j) => x + o2[j] * hr + up[j] * 0.06 * r)); heart.n.push(...unit(up.map((x, j) => x + 0.7 * o2[j]))); heart.q.push(own, 1, 1); heart.i.push(v, v + 1 + i, v + 1 + (i + 1) % 7); }
        }
    };
    for (const [x, y, z, high] of spots) {
        const a = rnd() * 6.283, lean = 0.12 * high * rnd(), top = [x + lean * Math.sin(a), y + high, z + lean * Math.cos(a)], thin = 0.004 + 0.005 * high, v = green.p.length / 3, own = rnd();
        for (const [p, far] of [[[x, y - 0.05, z], 0], [[x + 0.3 * lean * Math.sin(a), y + 0.55 * high, z + 0.3 * lean * Math.cos(a)], 0.2], [top, 0.4]]) for (let i = 0; i < 3; i++) { const n = [Math.sin(i * 2.094), 0, Math.cos(i * 2.094)]; green.p.push(...p.map((c, j) => c + n[j] * thin)); green.n.push(...n); green.q.push(own, 0.3 + 0.6 * far, far); }
        for (const k of [0, 3]) for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; green.i.push(v + k + i, v + k + j, v + k + 3 + i, v + k + j, v + k + 3 + j, v + k + 3 + i); }
        // Leaves about its foot, and up its stalk if it is a tall one.
        const many = form === 'rose' ? 22 : 6 + Math.round(5 * high);
        for (let i = 0; i < many; i++) {
            const w = a + i * 2.4, t = i < 6 && form !== 'rose' ? 0.02 : 0.1 + 0.75 * i / many, d = unit([Math.sin(w), form === 'cup' ? 2.2 : 0.75 + 0.5 * rnd(), Math.cos(w)]), l = (form === 'cup' ? 0.55 * high : form === 'rose' ? 0.09 : Math.min(0.22, 0.3 * high) * (1 - 0.4 * t)) * (0.8 + 0.4 * rnd()), off = form === 'rose' ? 0.16 * high * rnd() : 0;
            leaf(green, [x + off * d[0] + lean * t * t * Math.sin(a), y + t * high, z + off * d[2] + lean * t * t * Math.cos(a)], d, unit([Math.cos(w), 0, -Math.sin(w)]), unit([0.4 * Math.sin(w), 1, 0.4 * Math.cos(w)]), l, l * (form === 'cup' ? 0.16 : 0.4), rnd(), 0.3 + 0.6 * t);
        }
        if (form === 'spike') for (let i = 0, n = 14; i < n; i++) { const t = 0.42 + 0.58 * i / n, w = i * 2.4, o2 = [Math.sin(w), 0.15, Math.cos(w)], r = size * (1.15 - 0.6 * i / n); bloom([x + lean * t * Math.sin(a) + o2[0] * 0.6 * r, y + t * high, z + lean * t * Math.cos(a) + o2[2] * 0.6 * r], unit(o2), r); }
        else if (form === 'rose') for (let i = 0; i < 4; i++) { const w = a + i * 1.7, r = 0.2 * high * (i ? 1 : 0); bloom([top[0] + r * Math.sin(w), y + high * (1 - 0.16 * i), top[2] + r * Math.cos(w)], unit([0.5 * Math.sin(w), 1, 0.5 * Math.cos(w)]), size * (0.75 + 0.3 * rnd())); }
        else bloom(top, unit([0.45 * Math.sin(a), form === 'rays' && size > 0.15 ? 0.35 : 1, 0.45 * Math.cos(a)]), size * (0.8 + 0.4 * rnd()));
    }
    return [green, petal, heart].filter((s) => s.i.length);
}
