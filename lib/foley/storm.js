// storm.js — thunder and rain, from what makes them.
//
//   import { bolt, thunder, rain } from '/lib/foley/storm.js';
//   const b = bolt({ away: 3200, turn: -10, seed: 4 });
//   const { left, right, after } = await thunder(b);     // `after` s from the flash to its first sound
//   const [l, r] = await rain({ seconds: 20, hard: (t) => t / 20 });
//
// Thunder is the whole channel heard at once from places kilometres apart: each few metres of it
// give one short push of air, and each comes in its own time, from its own side, dulled by its own
// way through the air. So a near bolt cracks and a far one rolls, and nothing here is told to.
import { RATE } from '/lib/sing/voice.js';
import { place, air } from '/lib/foley/place.js';
import { band } from '/lib/foley/foley.js';

const C = 341, TAU = 2 * Math.PI, RAD = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const dice = (seed) => { let s = (Math.imul(Math.round(seed * 1000) ^ 0x2f6e2b1, 48271) >>> 0) || 1; const r = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; for (let i = 0; i < 8; i++) r(); return r; };

/** A crooked way from a to b, every length of it as crooked as the whole. */
function crooked(a, b, rnd, bend = 0.17, least = 9) {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (long < least) return [a, b];
    const m = [0, 1, 2].map((k) => (a[k] + b[k]) / 2 + (rnd() + rnd() - 1) * long * bend * 1.6); m[1] = Math.max(m[1], Math.min(a[1], b[1]));
    return [...crooked(a, m, rnd, bend, least), ...crooked(m, b, rnd, bend, least).slice(1)];
}

/**
 * A stroke of lightning: where it is, in metres about the listener (x right, y up, z behind).
 * It comes down `away` m off, `turn` degrees round, from a cloud whose base is at `base`, inside
 * which it runs on for `reach` m. Gives `paths` ([points], the first the way to the ground, then
 * what runs in the cloud, then branches, each with its `strength`) and `strokes` ([s, strength]):
 * draw it by these and hear it by `thunder`.
 */
export function bolt({ away = 3000, turn = 0, base = 1500, reach = 5000, strokes = 0, seed = 1 } = {}) {
    const rnd = dice(seed), foot = [away * Math.sin(turn * RAD), 0, -away * Math.cos(turn * RAD)], lean = rnd() * TAU, top = [foot[0] + 500 * Math.cos(lean), base + 300 * rnd(), foot[2] + 500 * Math.sin(lean)];
    // A near one is seen and heard in finer pieces.
    const least = clamp(away / 60, 2.2, 9), down = crooked(top, foot, rnd, 0.17, least), paths = [{ points: down, strength: 1 }], way = rnd() * TAU;
    for (const [side, part] of [[0, 0.6], [Math.PI + 0.8 * (rnd() - 0.5), 0.4]]) {
        let at = top, dir = way + side, left = reach * part;
        while (left > 100) { const step = Math.min(left, 700 + 900 * rnd()), to = [at[0] + step * Math.cos(dir), clamp(at[1] + step * (0.5 * rnd() - 0.05), base, base + 3800), at[2] + step * Math.sin(dir)]; paths.push({ points: crooked(at, to, rnd), strength: 0.75, inside: true }); if (rnd() < 0.5) { const d = dir + (rnd() < 0.5 ? 1 : -1) * (0.6 + 0.6 * rnd()), l = step * (0.4 + 0.5 * rnd()); paths.push({ points: crooked(to, [to[0] + l * Math.cos(d), clamp(to[1] + l * 0.3 * (rnd() - 0.4), base, base + 3800), to[2] + l * Math.sin(d)], rnd), strength: 0.4, inside: true }); } at = to; dir += 0.9 * (rnd() - 0.5); left -= step; }
    }
    for (let k = 0, m = 3 + Math.floor(5 * rnd()); k < m; k++) { const i = Math.floor((0.08 + 0.7 * rnd()) * down.length), a = down[i], l = a[1] * (0.25 + 0.4 * rnd()), d = rnd() * TAU; paths.push({ points: crooked(a, [a[0] + 0.7 * l * Math.cos(d), a[1] - 0.7 * l, a[2] + 0.7 * l * Math.sin(d)], rnd, 0.2, least), strength: 0.3, branch: true }); }
    const times = [[0, 1]]; for (let k = 1, m = strokes || 1 + Math.floor(1 + 3.5 * rnd()), t = 0; k < m; k++) { t += 0.035 + 0.07 * rnd(); times.push([t, 0.35 + 0.45 * rnd()]); }
    return { paths, strokes: times, away, turn, seed };
}

// The push from a few metres of channel after so many metres of air: up, down through nothing, up
// again, longer the farther it has come, and only as sharp as the air has left it. By distance.
const pushes = new Map();
function push(metres) {
    const k = Math.round(Math.log2(Math.max(30, metres) / 30) * 3); if (pushes.has(k)) return pushes.get(k);
    const r = 30 * 2 ** (k / 3), T = 0.0042 * (1 + 0.16 * Math.log(r / 30)), n = r < 700 ? 1024 : r < 3000 ? 2048 : 4096, x = new Float32Array(n), top = Math.min(n / 2 - 1, Math.ceil(20000 * n / RATE));
    for (let h = 1; h <= top; h++) {
        const hz = h * RATE / n, left = 10 ** (-air(hz) * r / 20); if (left < 1e-5) break;
        const w = Math.PI * hz * T, g = 2 / n * RATE * T * left * (Math.sin(w) / w - Math.cos(w)) / w, turn = TAU * h / n; // the N wave's own spectrum: all sines
        let c = Math.cos(-turn * n / 2), s = Math.sin(-turn * n / 2); const dc = Math.cos(turn), ds = Math.sin(turn);
        for (let i = 0; i < n; i++) { x[i] -= g * s; const t = c * dc - s * ds; s = s * dc + c * ds; c = t; }
    }
    // Only as much of it as there is.
    let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v)); let a = 0, b = n - 1; while (Math.abs(x[a]) < peak * 2e-3) a++; while (Math.abs(x[b]) < peak * 2e-3) b--;
    const y = x.slice(a, b + 1), fade = Math.min(24, y.length >> 2); for (let i = 0; i < fade; i++) { y[i] *= i / fade; y[y.length - 1 - i] *= i / fade; }
    const p = { x: y, middle: n / 2 - a }; pushes.set(k, p); return p;
}

/** Hills, woods and walls about the listener that send thunder back: [x, y, z, how much]. */
export function country({ seed = 5, count = 40, from = 350, to = 4500 } = {}) { const rnd = dice(seed); return Array.from({ length: count }, () => { const d = from * (to / from) ** rnd(), a = rnd() * TAU; return [d * Math.cos(a), 10 + 150 * rnd(), d * Math.sin(a), (0.4 + rnd()) * d ** 0.5]; }); }

/**
 * The sound of a bolt at the listener. `after` is the wait from the flash to `left` and `right`
 * beginning. Levels are true to one another: a peak of about 1 for a bolt 300 m off, and about a
 * twelfth of that at 8 km: `press` and `ceiling` in master.js make a mix of them. `echo` 0 to 1, how much the `hills` (a `country()`) give back.
 */
export async function thunder(b, { hills = country(), echo = 1, seconds = 45 } = {}) {
    const sources = [];
    for (const { points, strength, inside, branch } of b.paths) for (let i = 1; i < points.length; i++) {
        const p = points[i - 1], q = points[i], m = [0, 1, 2].map((k) => (p[k] + q[k]) / 2), d = [0, 1, 2].map((k) => q[k] - p[k]), long = Math.hypot(...d); if (long > 0) sources.push({ m, d: d.map((v) => v / long), long, strength, first: !!branch || !!inside });
    }
    const heard = (s, to, back) => {   // what of a source goes to a place, and how far it is
        const v = [0, 1, 2].map((k) => to[k] - s.m[k]), r = Math.max(15, Math.hypot(...v)), along = (v[0] * s.d[0] + v[1] * s.d[1] + v[2] * s.d[2]) / r;
        // Pushed out sideways. And warm ground bends sound up and away: from low down it goes only so far.
        const flat = Math.hypot(v[0], v[2]), far = 2 * Math.sqrt(290 * Math.max(8, s.m[1]) / 0.0065), bent = back ? 1 : 1 / Math.sqrt(1 + (flat / far) ** 8);
        return [r, s.long * s.strength * (0.12 + 0.88 * (1 - along * along) ** 1.5) * bent];
    };
    const EAR = [0, 1.6, 0]; let first = Infinity; for (const s of sources) first = Math.min(first, Math.hypot(s.m[0], s.m[1] - 1.6, s.m[2]));
    const start = first / C - 0.05, N = Math.round(seconds * RATE), places = new Map();
    const add = (metres, g, dir, first) => {
        const up = Math.round(Math.asin(clamp(dir[1], -1, 1)) / RAD / 15) * 15, w = 10 / Math.max(0.2, Math.cos(up * RAD)), turn = Math.round(Math.atan2(dir[0], -dir[2]) / RAD / w) * w, key = `${turn},${up}`; if (!places.has(key)) places.set(key, { x: new Float32Array(N), turn, up, end: 0, begin: N });
        const pl = places.get(key), { x, middle } = push(metres), out = pl.x;
        for (const [t, strong] of b.strokes) {
            const at = (metres / C - start + t) * RATE - middle, i0 = Math.floor(at), f = at - i0, a = g * strong * (1 - f), c = g * strong * f, end = Math.min(N - 1, i0 + x.length); if (i0 < 0 || end <= i0) continue;
            for (let i = i0, j = 0; i < end; i++, j++) { out[i] += a * x[j]; out[i + 1] += c * x[j]; } pl.end = Math.max(pl.end, end + 1); pl.begin = Math.min(pl.begin, i0);
            if (first && t === 0) break;                   // branches and the cloud take only the first stroke
        }
    };
    // Over kilometres of uneven air a sound comes by more ways than one, each a little later.
    const rnd = dice(b.seed + 0.5);
    for (const s of sources) { const [r, g] = heard(s, EAR), dir = [0, 1, 2].map((k) => (s.m[k] - EAR[k]) / Math.max(15, r)), ways = r < 1500 ? 1 : 3; for (let k = 0; k < ways; k++) add(r - C * 0.03 * r / 1000 * Math.log(1 - (k ? rnd() : 0)), g / r / Math.sqrt(ways), dir, s.first); }
    if (echo > 0) for (const h of hills) { const back = Math.hypot(h[0], h[1], h[2]), dir = [h[0] / back, h[1] / back, h[2] / back]; for (let i = 0; i < sources.length; i += 5) { const [r, g] = heard(sources[i], h, true); add(r + back, 7 * echo * h[3] * g / (r * back), dir, sources[i].first); } }
    const parts = [...places.values()].filter((p) => p.end > p.begin).map((p) => ({ clip: p.x.subarray(p.begin, p.end), at: p.begin / RATE, turn: p.turn, up: p.up, level: 30 }));
    const end = parts.reduce((m, p) => Math.max(m, p.at + p.clip.length / RATE), 0) + 0.02, [left, right] = await place(parts, { seconds: end });
    for (const c of [left, right]) for (let i = 0, n = Math.min(c.length, RATE); i < n; i++) c[c.length - 1 - i] *= i / n;
    return { left, right, after: start };
}

/** One drop near by, landing `on` 'leaf', 'wood', 'puddle' or 'stone'; `mm` across, 1 to 6. */
export function drop({ on = 'leaf', mm = 3, seed = 1 } = {}) {
    const rnd = dice(seed), n = Math.round({ leaf: 0.03, wood: 0.07, puddle: 0.09, stone: 0.02 }[on] * RATE), out = new Float32Array(n), ring = (hz, long, g, t0 = 0, up = 0) => { let p = rnd() * TAU; for (let i = Math.round(t0 * RATE), j = 0; i < n; i++, j++) { const t = j / RATE; p += TAU * hz * (1 + up * t / long) / RATE; out[i] += g * Math.sin(p) * Math.exp(-t / long) * Math.min(1, j / 14); } };
    const pat = (low, high, long, g) => { let a = 0, b = 0; const ka = 1 - Math.exp(-TAU * high / RATE), kb = 1 - Math.exp(-TAU * low / RATE); for (let i = 0; i < n; i++) { const w = rnd() * 2 - 1; a += (w - a) * ka; b += (a - b) * kb; out[i] += g * (a - b) * Math.exp(-i / RATE / long) * Math.min(1, i / 10); } };
    const s = mm / 3;
    if (on === 'leaf') { pat(500, 4200 / s ** 0.5, 0.0022 * s, 1.6); ring(480 + 700 * rnd(), 0.005, 0.35 * s); }
    else if (on === 'wood') { pat(300, 3000, 0.0015, 0.9); ring(260 + 240 * rnd(), 0.011, 0.55 * s); ring(700 + 700 * rnd(), 0.006, 0.35); }
    else if (on === 'stone') pat(1500, 9000, 0.0012, 1.2);
    else { pat(1200, 8000, 0.002, 0.7); if (rnd() < 0.6) ring(1500 + 4200 * rnd() ** 1.5, 0.008 + 0.012 * rnd(), 0.4 * s, 0.006 + 0.01 * rnd(), 0.12); }
    for (let i = 0; i < n; i++) out[i] *= s * Math.min(1, (n - i) / 200);
    return out;
}

/**
 * Rain round about: far off a hiss from every side, each side its own; near by, drops one at a time where
 * they fall. `hard` 0 to 1, a number or a function of the seconds. `near`, what the near ones land on:
 * [on, how many a second at the hardest, [lowest, highest] degrees up, [from, to] degrees round].
 */
export async function rain({ seconds = 10, hard = 0.6, seed = 1, near = [['leaf', 45, [-35, 5], [-180, 180]], ['puddle', 22, [-65, -30], [-180, 180]], ['stone', 25, [-70, -35], [-180, 180]]] } = {}) {
    const rnd = dice(seed), at = typeof hard === 'function' ? hard : () => hard, n = Math.round(seconds * RATE), parts = [], sides = 10;
    for (let k = 0; k < sides; k++) {
        const x = new Float32Array(n), body = band(900 + 300 * rnd(), 1500), hiss = band(3600 + 900 * rnd(), 5200), swell = rnd() * TAU; let h = 0, many = 0, top = 0, soft = 0;
        for (let i = 0; i < n; i++) {
            if (i % 480 === 0) { const t = i / RATE; h = clamp(at(t) * (1 + 0.25 * Math.sin(t * 0.7 + swell) + 0.15 * Math.sin(t * 1.9 + 2 * swell)), 0, 1.4); many = 0.12 * h ** 1.7; top = 0.35 + 0.5 * h; soft = Math.min(1, 2.2 * h); }
            // Many small knocks rather than a noise: thin rain is grains, thick rain runs together.
            const w = rnd() < many ? (rnd() * 2 - 1) * (0.4 + 1.5 * rnd() ** 4) : 0; x[i] = soft * (0.55 * body(w) + top * hiss(w));
        }
        parts.push({ clip: x, turn: (k + 0.5 * rnd()) * 360 / sides - 180, up: -10 + 25 * rnd(), level: 0.6 });
    }
    for (const [on, many, [lo, hi], [a, b]] of near) for (let t = 0; ; ) {
        t += -Math.log(1 - rnd()) / many; if (t >= seconds - 0.1) break;
        const h = at(t); if (rnd() > h ** 1.3) continue;
        const off = 0.7 + 6 * rnd() ** 0.8, mm = 1.2 + 3.6 * rnd() ** 2 * (0.5 + 0.5 * h); parts.push({ clip: drop({ on, mm, seed: seed + 1 + Math.floor(rnd() * 400) }), at: t, turn: a + (b - a) * rnd(), up: lo + (hi - lo) * rnd(), level: 0.16 / off });
    }
    return place(parts, { seconds, near: 12 });
}
