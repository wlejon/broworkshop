// corals.js — the shapes of what grows on the reef, each made a few times
// over by chance and in three or four levels of detail. A vertex's colour is
// coral.bk's: x how near a growing tip it is, y how open it lies among the
// rest of its own colony, z how far it gives to the water, w what part it is
// of (0 the flesh, 1 inside or under). Metres, the foot at the origin, +Y out
// from the rock.
import { Soup, cross, grid, unit } from "/lib/nature/build.js";
import { noise, random, smooth } from "/lib/nature/noise.js";

const TAU = 2 * Math.PI, GOLDEN = 2.399963;
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
/** A way within `spread` radians or so of d. */
const about = (rnd, d, spread) => unit(add(d, unit([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), Math.tan(spread) * (0.4 + 0.6 * rnd())));

/** A finger along `line`, its end rounded; told(t) is its record t of the way out. */
function finger(soup, line, radius, sides, told) {
    const n = line.length - 1, cap = sides > 4 ? [[0.55, 0.84], [0.9, 0.45]] : [], d = unit(add(line[n], line[n - 1], -1));
    const path = [...line], radii = line.map((_, i) => radius(i / n)), r = radii[n];
    for (const [on, wide] of cap) { path.push(add(line[n], d, on * r)); radii.push(wide * r); }
    const last = path.length - 1;
    let before = -1, e = null;
    for (let k = 0; k <= last; k++) {
        const a = path[Math.max(0, k - 1)], b = path[Math.min(last, k + 1)], way = unit(add(b, a, -1)), c = told(Math.min(1, k / n));
        const e1 = unit(cross(e ?? (Math.abs(way[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]), way)), e2 = cross(way, e1), tilt = k > n ? (k - n) / (last - n + 0.4) : 0;
        e = e2;
        let ring = -1;
        for (let s = 0; s <= sides; s++) {
            const t = s / sides * TAU, out = e1.map((x, j) => x * Math.cos(t) + e2[j] * Math.sin(t));
            const v = soup.vertex(add(path[k], out, radii[k]), unit(add(out.map((x) => x * (1 - tilt)), way, tilt)), c, s / sides, k / last);
            if (s === 0) ring = v;
        }
        if (k) for (let s = 0; s < sides; s++) soup.i.push(before + s, before + s + 1, ring + s, before + s + 1, ring + s + 1, ring + s);
        before = ring;
    }
    const tip = soup.vertex(add(path[last], d, 0.35 * radii[last] + (cap.length ? 0 : 0.9 * r)), d, told(1), 0.5, 1);
    for (let s = 0; s < sides; s++) soup.i.push(before + s, before + s + 1, tip);
}

/** Staghorn: long branches that fork and fork again, up to the light. */
export function staghorn(seed, level) {
    const rnd = random(seed * 977 + 5), soup = new Soup(), sides = [7, 5, 3][level], cuts = [3, 2, 1][level], wide = [1, 1.1, 1.5][level];
    const grow = (p, d, len, r, left) => {
        const line = [p];
        let way = d;
        for (let k = 1; k <= cuts; k++) { way = unit(add(about(rnd, way, 0.16), [0, 1, 0], 0.1)); line.push(add(line[k - 1], way, len / cuts)); }
        const high = (q) => Math.min(1, 0.25 + 1.1 * Math.hypot(q[0], q[1] - 0.02, q[2]) / 0.5), end = line[cuts], a = high(p), b = high(end);
        finger(soup, line, (t) => r * wide * (1 - 0.3 * t), sides, (t) => [left ? 0.12 * t : smooth(0.35, 1, t), a + (b - a) * t, 0, 0]);
        // Side shoots, short, all the way along.
        if (level < 2) for (let k = 0; k < (level ? 1 : 3); k++) {
            const t = 0.25 + 0.65 * rnd(), q = line[Math.min(cuts - 1, Math.floor(t * cuts))], o = about(rnd, way, 1.1), s = 0.018 + 0.03 * rnd();
            finger(soup, [q, add(q, o, s)], (u) => r * 0.62 * wide * (1 - 0.35 * u), Math.max(3, sides - 2), (u) => [0.15 + 0.85 * u, a + (b - a) * t, 0, 0]);
        }
        if (!left) return;
        for (let k = 0; k < 2 + (rnd() < 0.3); k++) grow(end, about(rnd, way, 0.62), len * (0.72 + 0.3 * rnd()), r * 0.84, left - 1);
    };
    const n = 6 + Math.floor(3 * rnd());
    for (let i = 0; i < n; i++) {
        const a = i * GOLDEN + rnd(), out = 0.35 + 0.75 * rnd();
        grow([0.07 * Math.cos(a), -0.04, 0.07 * Math.sin(a)], unit([out * Math.cos(a), 1, out * Math.sin(a)]), 0.13 + 0.06 * rnd(), 0.0135, 3);
    }
    return soup.mesh();
}

/** A bush of stubby lobes, close set, round as a cushion. */
export function bush(seed, level) {
    const rnd = random(seed * 1291 + 3), soup = new Soup(), n = [120, 80, 44][level], sides = [7, 5, 4][level], wide = [1, 1.2, 1.6][level];
    for (let i = 0; i < n; i++) {
        const up = 1 - 1.12 * (i + 0.5) / n, r = Math.sqrt(Math.max(0, 1 - up * up)), a = i * GOLDEN + 0.4 * rnd(), d = unit([r * Math.cos(a), up + 0.1, r * Math.sin(a)]);
        const far = 0.125 + 0.035 * noise(d[0] * 2 + seed, d[1] * 2, d[2] * 2) + 0.012 * rnd(), mid = add([0, 0.05, 0], about(rnd, d, 0.12), far * 0.66), end = add([0, 0.05, 0], d, far);
        finger(soup, [add([0, 0.03, 0], d, 0.03), mid, end], (t) => wide * (0.011 + 0.007 * t), sides, (t) => [smooth(0.6, 1, t), 0.15 + 0.85 * t * t, 0, 0]);
    }
    return soup.mesh();
}

/** Fat fingers standing close, blunt at their ends. */
export function fingers(seed, level) {
    const rnd = random(seed * 733 + 9), soup = new Soup(), n = [46, 30, 18][level], sides = [9, 6, 4][level], wide = [1, 1.15, 1.5][level];
    for (let i = 0; i < n; i++) {
        const r = 0.24 * Math.sqrt((i + 0.5) / n), a = i * GOLDEN, p = [r * Math.cos(a), -0.03, r * Math.sin(a)], d = unit([1.5 * p[0] + 0.2 * (rnd() - 0.5), 0.55, 1.5 * p[2] + 0.2 * (rnd() - 0.5)]);
        const tall = (0.2 + 0.12 * rnd()) * (1 - 0.9 * r), mid = add(p, about(rnd, d, 0.12), tall * 0.55), end = add(mid, about(rnd, d, 0.25), tall * 0.45);
        finger(soup, [p, mid, end], (t) => wide * (0.017 + 0.008 * t * (1 + 0.4 * Math.sin(9 * t + i))), sides, (t) => [0.6 * smooth(0.7, 1, t), 0.12 + 0.88 * t, 0, 0]);
    }
    return soup.mesh();
}

/** A table: a broad plate on a short foot, ragged at its rim, all its upper side set with nubs. */
export function table(seed, level) {
    const rnd = random(seed * 389 + 1), soup = new Soup(), round = [64, 40, 20][level], rings = [14, 8, 3][level], tall = 0.16 + 0.08 * rnd();
    const rim = (a) => 0.94 + 0.2 * noise(1.9 * Math.cos(a) + seed, 1.9 * Math.sin(a), 0.5) + 0.13 * noise(6 * Math.cos(a) + seed, 6 * Math.sin(a), 1.5) + 0.06 * noise(17 * Math.cos(a) + seed, 17 * Math.sin(a), 1.5);
    const high = (x, z) => tall + 0.16 * (x * x + z * z) + 0.05 * noise(x * 4 + seed, 0.5, z * 4);
    // Two skins, the upper and the under, and the foot between.
    const skin = (under) => {
        const first = soup.p.length / 3;
        for (let j = 0; j <= rings; j++) for (let i = 0; i <= round; i++) {
            const t = j / rings, a = i / round * TAU, r = 0.62 * t * rim(a), x = r * Math.cos(a), z = r * Math.sin(a), thick = 0.03 * (1 - t) + 0.005;
            const foot = under ? Math.max(0, 1 - r / 0.2) ** 1.6 : 0, y = high(x, z) - (under ? thick + foot * (tall + 0.05) : 0);
            soup.vertex([x, y, z], under ? unit([Math.cos(a) * foot, -1 + foot, Math.sin(a) * foot]) : unit([-0.1 * x, 1, -0.1 * z]), under ? [0.1 * t, 0.1 + 0.4 * t, 0, 1] : [smooth(0.86, 1, t), level === 2 ? 0.75 + 0.25 * t : 0.4 + 0.45 * t * t, 0, 0], x, z);
        }
        for (let j = 0; j < rings; j++) for (let i = 0; i < round; i++) {
            const a = first + j * (round + 1) + i, c = a + round + 1;
            soup.i.push(...(under ? [a, c, a + 1, a + 1, c, c + 1] : [a, a + 1, c, a + 1, c + 1, c]));
        }
    };
    skin(false);
    skin(true);
    if (level < 2) for (let i = 0, n = level ? 420 : 2200; i < n; i++) {
        const t = Math.sqrt((i + 0.5) / n), a = i * GOLDEN, r = 0.62 * t * rim(a) * 0.985, x = r * Math.cos(a), z = r * Math.sin(a), out = t ** 3;
        const d = unit([out * Math.cos(a) * 1.3 + 0.3 * (rnd() - 0.5), 1, out * Math.sin(a) * 1.3 + 0.3 * (rnd() - 0.5)]), p = [x, high(x, z) - 0.004, z], s = (level ? 0.036 : 0.026) * (0.6 + 0.8 * rnd()) * (1 + 0.9 * out);
        finger(soup, [p, add(p, d, s)], (u) => (level ? 0.0115 : 0.0062) * (1 - 0.35 * u), level ? 3 : 4, (u) => [0.15 + 0.85 * u, 0.35 + 0.65 * u, 0, 0]);
    }
    return soup.mesh();
}

/** A round head, lumpy where `lumpy` is 1. */
export function boulder(seed, level, lumpy = 0) {
    const n = [56, 28, 14][level], flat = 0.78 + 0.1 * Math.sin(seed * 3.1);
    return grid(2 * n, n, (u, v, o) => {
        const a = -u * TAU, b = v * 0.66 * Math.PI, x = Math.sin(b) * Math.cos(a), y = Math.cos(b), z = Math.sin(b) * Math.sin(a), s = seed * 7.1;
        let r = 1 + 0.16 * noise(x * 1.4 + s, y * 1.4, z * 1.4);
        if (lumpy) {
            // Round knobs, each a part of the head that grew ahead of the rest.
            let near = 9;
            for (let i = 0; i < 34; i++) {
                const up = 1 - 1.5 * (i + 0.5) / 34, w = Math.sqrt(Math.max(0, 1 - up * up)), t = i * GOLDEN + s, d = (x - w * Math.cos(t)) ** 2 + (y - up) ** 2 + (z - w * Math.sin(t)) ** 2;
                near = Math.min(near, d);
            }
            r += lumpy * (0.16 - 0.95 * Math.min(near, 0.17));
        }
        o.p[0] = 0.3 * r * x; o.p[1] = 0.3 * r * y * flat + 0.02; o.p[2] = 0.3 * r * z;
        o.uv[0] = u; o.uv[1] = v;
        o.c[0] = lumpy ? smooth(0.95, 1.2, r) * 0.6 : 0; o.c[1] = (lumpy ? smooth(0.82, 1.12, r) * 0.6 + 0.4 : 1) * smooth(1, 0.72, v); o.c[2] = 0; o.c[3] = 0;
    });
}

/** Thin plates, one over another, each a part of a whorl. */
export function plates(seed, level) {
    const rnd = random(seed * 611 + 7), soup = new Soup(), n = 8, round = [30, 16, 8][level], rings = [7, 4, 2][level];
    for (let k = 0; k < n; k++) {
        const t = k / (n - 1), mid = k * 1.9 + 0.8 * rnd(), wide = 1.5 + 1.1 * rnd(), far = 0.4 - 0.2 * t + 0.06 * rnd(), y0 = 0.03 + 0.21 * t, lift = 0.28 + 0.4 * t, s = seed + 5 * k;
        const at = (u, v) => {
            const a = mid + (u - 0.5) * 2 * wide, r = 0.04 + v * far * (1 + 0.17 * noise(a * 2.3, s, 0.5)) * Math.sqrt(Math.max(0.02, 1 - (2 * u - 1) ** 4));
            return [r * Math.cos(a), y0 + lift * r + 0.03 * Math.sin(a * 5 + s) * v + 0.05 * v * noise(a * 1.7, s + 2, v), r * Math.sin(a)];
        };
        for (const under of [0, 1]) {
            const first = soup.p.length / 3;
            for (let j = 0; j <= rings; j++) for (let i = 0; i <= round; i++) {
                const u = i / round, v = j / rings, p = at(u, v), du = add(at(Math.min(1, u + 0.02), v), at(Math.max(0, u - 0.02), v), -1), dv = add(at(u, Math.min(1, v + 0.05)), at(u, Math.max(0, v - 0.05)), -1);
                let m = unit(cross(du, dv));
                if ((m[1] < 0) !== Boolean(under)) m = m.map((q) => -q);
                soup.vertex(add(p, [0, under ? -0.007 * (1 - 0.8 * v) : 0, 0]), m, [under ? 0 : smooth(0.82, 1, v), under ? 0.15 + 0.4 * v : 0.2 + 0.8 * v, 0, under], u * 0.6, v * far);
            }
            for (let j = 0; j < rings; j++) for (let i = 0; i < round; i++) {
                const a = first + j * (round + 1) + i, c = a + round + 1;
                soup.i.push(...(under ? [a, c, a + 1, a + 1, c, c + 1] : [a, a + 1, c, a + 1, c + 1, c]));
            }
        }
    }
    return soup.mesh();
}

/** A sea fan: one flat net of branches across the current, in the plane z = 0. */
export function fan(seed, level) {
    const rnd = random(seed * 271 + 13), soup = new Soup(), STEP = 0.028, taken = new Set(), tips = [], cell = (x, y) => Math.round(x / (STEP * 0.72)) * 1000 + Math.round(y / (STEP * 0.72));
    const join = (a, b, ra, rb, t) => {
        const told = (u) => [0.6 * smooth(0.5, 1, t + 0.03 * u), 0.6 + 0.4 * t, 0.25 + 0.75 * t, 0];
        if (level === 2) {
            // (Far off, a ribbon.)
            const d = unit(add(b, a, -1)), side = [-d[1], d[0], 0], v = [[a, -1.6 * ra], [a, 1.6 * ra], [b, -1.6 * rb], [b, 1.6 * rb]].map(([p, w]) => soup.vertex(add(p, side, w), [0, 0, 1], told(0), 0, 0));
            soup.i.push(v[0], v[1], v[2], v[1], v[3], v[2]);
        } else soup.tube([a, b], [ra, rb], level ? 3 : 5, 0.1, told);
    };
    const high = 0.75;
    for (let k = 0; k < 4; k++) tips.push({ p: [0, 0, 0], a: Math.PI / 2 + (k - 1.5) * 0.42, r: 0.011, age: 0 });
    for (let turn = 0; turn < 1400 && tips.length; turn++) {
        const tip = tips.splice(Math.floor(rnd() * Math.min(tips.length, 9)), 1)[0], a = tip.a + 0.3 * (rnd() - 0.5), x = tip.p[0] + STEP * Math.cos(a), y = tip.p[1] + STEP * Math.sin(a), k = cell(x, y);
        const within = (x / 0.5) ** 2 + ((y - 0.4) / 0.42) ** 2 < 1 + 0.2 * noise(x * 6 + seed, y * 6, 0.5);
        if (taken.has(k) || y < 0.005 || (tip.age > 3 && !within)) continue;
        taken.add(k);
        const r = Math.max(0.0021, tip.r * 0.93), p = [x, y, 0.02 * noise(x * 5 + seed, y * 5, 2.5)];
        join(tip.p, p, tip.r, r, Math.min(1, y / high));
        tips.push({ p, a: a + 0.06 * (Math.PI / 2 - a), r, age: tip.age + 1 });
        if (rnd() < 0.62) tips.push({ p, a: a + (rnd() < 0.5 ? -1 : 1) * (0.55 + 0.4 * rnd()), r: r * 0.8, age: tip.age + 1 });
    }
    return soup.mesh();
}

/** Soft fingers on a fleshy foot, that bend with the water: an anemone's, if `bulbs`. */
export function tentacles(seed, level, { count = 210, long = 0.17, thick = 0.0046, spread = 1.25, broad = 0.1, bulbs = 1, dome = 1 } = {}) {
    const rnd = random(seed * 541 + 2), soup = new Soup(), n = Math.round(count * [1, 0.7, 0.4][level]), sides = [8, 5, 3][level], cuts = [6, 3, 2][level], wide = [1, 1.2, 1.7][level];
    for (let i = 0; i < n; i++) {
        const t = Math.sqrt((i + 0.5) / n), a = i * GOLDEN, r = broad * t, lean = spread * t, d = unit([Math.sin(lean) * Math.cos(a), Math.cos(lean) + 0.06, Math.sin(lean) * Math.sin(a)]);
        const len = long * (0.75 + 0.5 * rnd()), bow = about(rnd, [0, 1, 0], 0.5), line = [[r * Math.cos(a), dome * (0.03 + 0.02 * (1 - t)) - (1 - dome) * 0.008, r * Math.sin(a)]];
        for (let k = 1; k <= cuts; k++) line.push(add(line[k - 1], unit(add(d, bow, 0.8 * k / cuts)), len / cuts));
        finger(soup, line, (u) => wide * thick * (1 - 0.25 * u + bulbs * 0.75 * Math.exp(-(((u - 0.9) / 0.1) ** 2))), sides, (u) => [smooth(0.72, 1, u), 0.2 + 0.8 * u, u * u, 0]);
    }
    const foot = grid(level ? 12 : 24, 5, (u, v, o) => {
        const a = -u * TAU, r = broad * (1.06 - 0.1 * Math.sin(v * 3)) * (v < 0.4 ? v / 0.4 : 1);
        o.p[0] = r * Math.cos(a); o.p[1] = dome * (v < 0.4 ? 0.045 - 0.01 * v : 0.04 - 0.12 * (v - 0.4)) - (1 - dome) * 0.01; o.p[2] = r * Math.sin(a);
        o.c[0] = 0; o.c[1] = 0.35; o.c[2] = 0; o.c[3] = 1;
    });
    return joined([soup.mesh(), foot]);
}

/** What is turned about an upright: `line` its half section, [r, y] from inside out. */
function turned(line, sides, told, ridge = () => 1) {
    return grid(sides, line.length - 1, (u, v, o) => {
        const a = u * TAU, k = Math.round(v * (line.length - 1)), [r, y] = line[k], w = r * ridge(a, k);
        o.p[0] = w * Math.cos(a); o.p[1] = y; o.p[2] = w * Math.sin(a);
        o.uv[0] = u; o.uv[1] = v;
        [o.c[0], o.c[1], o.c[2], o.c[3]] = told(k / (line.length - 1));
    });
}

/** Tube sponges, a few from one foot, open at their tops. */
export function tubes(seed, level) {
    const rnd = random(seed * 167 + 4), parts = [], n = 3 + Math.floor(4 * rnd()), sides = [18, 10, 6][level];
    for (let i = 0; i < n; i++) {
        const tall = 0.2 + 0.28 * rnd(), r = 0.026 + 0.016 * rnd(), a = i * GOLDEN, out = i ? 0.06 + 0.02 * rnd() : 0, lean = 0.18 * rnd();
        const line = [[r * 0.6, tall * 0.35], [r * 0.7, tall * 0.8], [r * 0.82, tall], [r * 1.02, tall * 1.01], [r * 1.12, tall * 0.96], [r * 1.0, tall * 0.7], [r * 0.95, tall * 0.4], [r * 0.8, -0.02], [r * 0.3, -0.12]];
        const mesh = turned(line, sides, (t) => [t > 0.35 && t < 0.6 ? 1 : 0, t < 0.35 ? 0.12 : 1 - 0.5 * smooth(0.6, 1, t), 0, t < 0.3 ? 1 : 0], (q, k) => 1 + 0.07 * noise(2 * Math.cos(q) + i, 2 * Math.sin(q), k * 0.7 + seed));
        parts.push(moved(mesh, ([x, y, z]) => { const s = y * lean; return [x + out * Math.cos(a) + s * Math.cos(a), y, z + out * Math.sin(a) + s * Math.sin(a)]; }));
    }
    return joined(parts);
}

/** A barrel sponge, ribbed, as tall as it is broad. */
export function barrel(seed, level) {
    const line = [[0.1, 0.18], [0.17, 0.32], [0.215, 0.47], [0.25, 0.52], [0.275, 0.5], [0.29, 0.4], [0.28, 0.25], [0.24, 0.1], [0.19, -0.05]];
    return turned(line, [72, 36, 16][level], (t) => [t > 0.3 && t < 0.5 ? 1 : 0, t < 0.3 ? 0.1 + 0.6 * t : 1 - 0.4 * smooth(0.6, 1, t), 0, t < 0.28 ? 1 : 0],
        (a, k) => 1 + (level < 2 ? 0.055 * Math.sin(17 * a + 1.2 * noise(a, seed, 0.5) + 0.3 * k) + 0.03 * noise(5 * Math.cos(a), 5 * Math.sin(a), k + seed) : 0));
}

/** An urchin: a black ball all spines. */
export function urchin(seed, level) {
    const rnd = random(seed * 91 + 8), soup = new Soup(), n = [150, 90, 40][level];
    for (let i = 0; i < n; i++) {
        const up = 1 - 1.45 * (i + 0.5) / n, r = Math.sqrt(Math.max(0, 1 - up * up)), a = i * GOLDEN, d = about(rnd, [r * Math.cos(a), up, r * Math.sin(a)], 0.1), p = [0, 0.035, 0];
        soup.tube([add(p, d, 0.03), add(p, d, 0.13 + 0.08 * rnd())], [0.0021 * [1, 1.3, 2][level], 0.0004], 3, 1, (t) => [0, 0.4 + 0.6 * t, 0.15 * t, 0]);
    }
    return joined([soup.mesh(), grid(14, 8, (u, v, o) => { const a = -u * TAU, b = v * Math.PI; o.p[0] = 0.042 * Math.sin(b) * Math.cos(a); o.p[1] = 0.035 + 0.034 * Math.cos(b); o.p[2] = 0.042 * Math.sin(b) * Math.sin(a); o.c[0] = 0; o.c[1] = 0.3; o.c[2] = 0; o.c[3] = 0; })]);
}

/** `mesh` with each vertex put where to(p) says. */
function moved(mesh, to) {
    const p = new Float32Array(mesh.positions);
    for (let i = 0; i < p.length; i += 3) p.set(to([p[i], p[i + 1], p[i + 2]]), i);
    const out = new Mesh({ positions: p, uvs: mesh.uvs, colors: mesh.colors, indices: mesh.indices });
    out.computeNormals();
    return out;
}

/** Several meshes as one. */
export function joined(meshes) {
    const all = { positions: [], normals: [], uvs: [], colors: [] }, indices = [];
    let at = 0;
    for (const m of meshes) {
        for (const k of Object.keys(all)) all[k].push(m[k]);
        indices.push(m.indices.map((i) => i + at));
        at += m.positions.length / 3;
    }
    const whole = (list, Kind) => { const out = new Kind(list.reduce((n, a) => n + a.length, 0)); let o = 0; for (const a of list) { out.set(a, o); o += a.length; } return out; };
    return new Mesh({ ...Object.fromEntries(Object.entries(all).map(([k, v]) => [k, whole(v, Float32Array)])), indices: whole(indices, Uint32Array) });
}
