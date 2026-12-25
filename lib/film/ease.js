// ease.js — values that change over time.
//
// Any number, list of numbers or colour in a clip may instead be keyed:
//
//   scale: { keys: [{ t: 0, v: 1, e: 'inOut' }, { t: 48, v: 1.2 }] }
//
// `t` is in frames from the clip's first; `e` says how the value goes from this key to
// the next: a name of EASES, `hold`, or [x1, y1, x2, y2] as CSS's cubic-bezier. Before
// the first key and after the last the value stands still. Keys may lie outside the
// clip: a cut leaves them where they were, so that trimming back finds them again.

const BEZIERS = {
    in: [0.42, 0, 1, 1], out: [0, 0, 0.58, 1], inOut: [0.42, 0, 0.58, 1],
    inCubic: [0.32, 0, 0.67, 0], outCubic: [0.33, 1, 0.68, 1], inOutCubic: [0.65, 0, 0.35, 1],
    inExpo: [0.7, 0, 0.84, 0], outExpo: [0.16, 1, 0.3, 1], inOutExpo: [0.87, 0, 0.13, 1],
    inBack: [0.36, 0, 0.66, -0.56], outBack: [0.34, 1.56, 0.64, 1], inOutBack: [0.68, -0.6, 0.32, 1.6],
};

const SHAPES = {
    linear: (u) => u,
    hold: (u) => (u < 1 ? 0 : 1),
    bounce(u) {
        const n = 7.5625, d = 2.75;
        if (u < 1 / d) return n * u * u;
        if (u < 2 / d) return n * (u -= 1.5 / d) * u + 0.75;
        if (u < 2.5 / d) return n * (u -= 2.25 / d) * u + 0.9375;
        return n * (u -= 2.625 / d) * u + 0.984375;
    },
    elastic: (u) => (u <= 0 ? 0 : u >= 1 ? 1 : 1 + 2 ** (-10 * u) * Math.sin((u * 10 - 0.75) * (2 * Math.PI) / 3)),
    // A spring that goes a little past and settles: damping 0.55 of critical.
    spring(u) {
        if (u <= 0) return 0;
        if (u >= 1) return 1;
        const z = 0.55, w = 12, wd = w * Math.sqrt(1 - z * z);
        const at = (x) => 1 - Math.exp(-z * w * x) * (Math.cos(wd * x) + (z * w / wd) * Math.sin(wd * x));
        return at(u) + (1 - at(1)) * u;
    },
};

/** The names an ease may have. */
export const EASES = ['linear', 'hold', ...Object.keys(BEZIERS), 'bounce', 'elastic', 'spring'];

function bezier(x1, y1, x2, y2) {
    x1 = Math.min(1, Math.max(0, x1));
    x2 = Math.min(1, Math.max(0, x2));
    const at = (a, b, s) => ((1 - 3 * b + 3 * a) * s + (3 * b - 6 * a)) * s * s + 3 * a * s;
    const slope = (a, b, s) => 3 * (1 - 3 * b + 3 * a) * s * s + 2 * (3 * b - 6 * a) * s + 3 * a;
    return (x) => {
        if (x <= 0) return 0;
        if (x >= 1) return 1;
        let lo = 0, hi = 1, s = x;
        for (let i = 0; i < 40; i++) {
            const e = at(x1, x2, s) - x;
            if (Math.abs(e) < 1e-12) break;
            if (e > 0) hi = s; else lo = s;
            const d = slope(x1, x2, s), n = d > 1e-6 ? s - e / d : -1;
            s = n > lo && n < hi ? n : (lo + hi) / 2;
        }
        return at(y1, y2, s);
    };
}

const made = new Map();

// { at(u), area(u) }: the ease, and the area under it from 0 to u.
function shapeOf(e) {
    const key = e == null ? 'linear' : typeof e === 'string' ? e : e.join();
    let s = made.get(key);
    if (s) return s;
    const at = Array.isArray(e) ? bezier(...e) : BEZIERS[key] ? bezier(...BEZIERS[key]) : SHAPES[key] || SHAPES.linear;
    let area;
    if (at === SHAPES.linear) area = (u) => u * u / 2;
    else if (at === SHAPES.hold) area = () => 0;
    else {
        // Summed over cells, and between their ends by a cubic whose slope is the ease itself.
        const N = 256, sum = new Float64Array(N + 1), v = new Float64Array(N + 1);
        for (let i = 0; i <= N; i++) v[i] = at(i / N);
        for (let i = 0; i < N; i++) sum[i + 1] = sum[i] + (v[i] + 4 * at((i + 0.5) / N) + v[i + 1]) / (6 * N);
        area = (u) => {
            const x = u * N, i = Math.min(N - 1, Math.floor(x)), f = x - i, f2 = f * f, f3 = f2 * f;
            return (2 * f3 - 3 * f2 + 1) * sum[i] + (f3 - 2 * f2 + f) * v[i] / N + (3 * f2 - 2 * f3) * sum[i + 1] + (f3 - f2) * v[i + 1] / N;
        };
    }
    s = { at, area };
    if (made.size > 500) made.clear();
    made.set(key, s);
    return s;
}

/** How far along `u` (0..1) is under an ease. */
export const ease = (e, u) => shapeOf(e).at(u <= 0 ? 0 : u >= 1 ? 1 : u);

export const isKeyed = (p) => !!p && typeof p === 'object' && Array.isArray(p.keys);

const HEX = /^#[0-9a-f]{3,8}$/i;

/** A hex colour as [r, g, b, a], 0..255 and 0..1 for a. */
export function hex(c) {
    let s = c.slice(1);
    if (s.length < 6) s = [...s].map((x) => x + x).join('');
    return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)).concat(s.length >= 8 ? parseInt(s.slice(6, 8), 16) / 255 : 1);
}

const toLight = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toCode = (l) => (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055);

function mix(a, b, u) {
    if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * u;
    if (Array.isArray(a) && Array.isArray(b)) return a.map((x, i) => mix(x, b[i] === undefined ? x : b[i], u));
    if (typeof a === 'string' && typeof b === 'string' && HEX.test(a) && HEX.test(b)) {
        // Through light, as lamps would be: no dark band between two bright colours.
        const x = hex(a), y = hex(b), k = Math.min(1, Math.max(0, u));
        const rgb = [0, 1, 2].map((i) => Math.round(255 * toCode(toLight(x[i] / 255) * (1 - k) + toLight(y[i] / 255) * k)));
        return `rgba(${rgb.join(',')},${+(x[3] + (y[3] - x[3]) * k).toFixed(4)})`;
    }
    return u < 1 ? a : b;
}

// The last key at or before t; -1 before the first.
function keyBefore(keys, t) {
    let lo = 0, hi = keys.length;
    while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (keys[m].t <= t) lo = m + 1; else hi = m;
    }
    return lo - 1;
}

/** The value at `t` frames: of a plain value, itself. */
export function valueAt(p, t, otherwise) {
    if (p === undefined) return otherwise;
    if (!isKeyed(p)) return p;
    const { keys } = p;
    if (!keys.length) return otherwise;
    const i = keyBefore(keys, t);
    if (i < 0) return keys[0].v;
    if (i === keys.length - 1) return keys[i].v;
    const a = keys[i], b = keys[i + 1];
    return mix(a.v, b.v, ease(a.e, (t - a.t) / (b.t - a.t)));
}

/** An object with everything keyed in it, however deep, replaced by its value at `t`. */
export function resolve(p, t) {
    if (isKeyed(p)) return valueAt(p, t);
    if (Array.isArray(p)) return p.map((x) => resolve(x, t));
    if (p && typeof p === 'object') {
        const out = {};
        for (const k of Object.keys(p)) out[k] = resolve(p[k], t);
        return out;
    }
    return p;
}

/** Whether anything in it, however deep, is keyed. */
export function hasKeys(p) {
    if (!p || typeof p !== 'object') return false;
    return isKeyed(p) || Object.values(p).some(hasKeys);
}

// The area under a keyed number from its first key to t (negative before it).
function areaTo(keys, t) {
    if (t <= keys[0].t) return (t - keys[0].t) * keys[0].v;
    let sum = 0;
    for (let i = 0; i < keys.length; i++) {
        const a = keys[i], b = keys[i + 1];
        if (!b) return sum + (t - a.t) * a.v;
        const span = b.t - a.t, u = Math.min(1, (t - a.t) / span);
        sum += span * (a.v * u + (b.v - a.v) * shapeOf(a.e).area(u));
        if (t <= b.t) return sum;
    }
    return sum;
}

/** The area under a number, keyed or not, between two times: what a speed adds up to. */
export function integral(p, from, to) {
    if (!isKeyed(p) || !p.keys.length) return (isKeyed(p) || p === undefined ? 1 : p) * (to - from);
    return areaTo(p.keys, to) - areaTo(p.keys, from);
}

/** With a key at `t` (instead of one that is there); a plain value becomes the first key. */
export function withKey(p, t, v, e) {
    const keys = (isKeyed(p) ? p.keys : []).filter((k) => k.t !== t), old = isKeyed(p) && p.keys.find((k) => k.t === t);
    const how = e !== undefined ? e : old ? old.e : undefined;
    keys.push(how === undefined ? { t, v } : { t, v, e: how });
    keys.sort((a, b) => a.t - b.t);
    return { keys };
}

/** Without the key at `t`; the last one gone leaves its plain value. */
export function withoutKey(p, t) {
    if (!isKeyed(p)) return p;
    const keys = p.keys.filter((k) => k.t !== t);
    return keys.length ? { keys } : p.keys[0].v;
}

/** Everything keyed in it, moved in time. The same object when there is nothing. */
export function shiftKeys(p, by) {
    if (!by || !hasKeys(p)) return p;
    if (isKeyed(p)) return { keys: p.keys.map((k) => ({ ...k, t: k.t + by })) };
    if (Array.isArray(p)) return p.map((x) => shiftKeys(x, by));
    const out = {};
    for (const k of Object.keys(p)) out[k] = shiftKeys(p[k], by);
    return out;
}

/** The times of every key in it, in order. */
export function keyTimes(p, out = new Set()) {
    if (p && typeof p === 'object') {
        if (isKeyed(p)) for (const k of p.keys) out.add(k.t);
        else for (const v of Object.values(p)) keyTimes(v, out);
    }
    return [...out].sort((a, b) => a - b);
}
