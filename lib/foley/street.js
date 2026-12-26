// street.js — a street with houses on both sides, heard from it or from a bed behind an open window.
//
//   import { createStreet } from '/lib/foley/street.js';
//   const street = createStreet({ seconds: 60, wide: 13, high: 11, ends: [-85, 120], bed: { up: 4, back: 0.9, window: { left: -0.7, right: 0.6, sill: 4, top: 5.4 } } });
//   street.move({ sound: engine, path: (t) => [60 - 8 * t, 0.8, -8], level: 1 });          // x along it, z from our house front (0) to theirs (-wide)
//   street.knock([-20, 0, -2], [step], [{ at: 3.2 }]);
//   const [l, r] = await street.hear();
//
// What tells one how long a street is, and where in it somebody walks, is not loudness. It is how much of the sound has been to the houses first:
// one step under the window is dry, the same step fifty metres on is mostly street. So every sound comes by its own way, by the fronts across the
// road and ours (each a mirror that has lost something), and out of the noise the whole street makes of it, which dies slower along it than anything straight.
// Through a window all of it bends in at the sill or a post, dull, unless the way is clear; the front across the road is then what one hears the street by.
// Beyond an end it is round the corner: `ends` are the x of the crossings, and a path that leaves the street there (z over 0 or under -wide) goes on being heard.
// Metres, seconds and levels as passing.js; the listener looks at the window, or along -z.
import { RATE } from '/lib/sing/voice.js';
import { fft } from '/lib/orchestra/fft.js';
import { createField, leftAt } from './passing.js';
import { place } from './place.js';
import { response, room, through } from './space.js';

const C = 343, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), dice = (seed) => { let s = (Math.imul(Math.round(seed * 1000) ^ 0x4c1f7a3b, 48271) >>> 0) || 1; const r = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; for (let i = 0; i < 5; i++) r(); return r; };

/** How a sound comes from `s`, outside, to `ear` behind a wall at z = 0 with an opening in it: { long, d, more } as createField's `via` gives them. */
export function throughWindow(s, ear, { left, right, sill, top }) {
    // Straight if it can; else round the edge that makes the way shortest: the wall unfolded about it.
    const hs = Math.max(0.01, -s[2]), he = Math.max(0.05, ear[2]), k = he / (hs + he), x0 = ear[0] + (s[0] - ear[0]) * k, y0 = ear[1] + (s[1] - ear[1]) * k; let x = clamp(x0, left, right), y = clamp(y0, sill, top);
    const clear = x === x0 && y === y0; if (!clear) for (let i = 0; i < 3; i++) { const a = Math.hypot(he, ear[0] - x), b = Math.hypot(hs, s[0] - x); y = clamp(ear[1] + (s[1] - ear[1]) * a / (a + b), sill, top); const c = Math.hypot(he, ear[1] - y), e = Math.hypot(hs, s[1] - y); x = clamp(ear[0] + (s[0] - ear[0]) * c / (c + e), left, right); }
    const over = (p, q) => Math.hypot(s[0] - p, s[1] - q, hs) + Math.hypot(ear[0] - p, ear[1] - q, he), straight = Math.hypot(s[0] - ear[0], s[1] - ear[1], s[2] - ear[2]), long = over(x, y);
    const more = clear ? straight - Math.min(over(left, y), over(right, y), over(x, sill), over(x, top)) : long - straight; return { long, d: [x - ear[0], y - ear[1], -he], more };
}

/**
 * `wide` between the fronts, `high` to the eaves; `ends` the x of the crossings at either end (null for none); `back` what a front gives back; `rings` how long the street
 * sounds after a clap, s; `loud` how much of it there is; `seen` how many times between the fronts it is followed. `bed`: { x, up, back, window: { left, right, sill, top }, size, echo } is a room
 * behind our front, `up` the ear's height, `back` how far from the window; without it one stands at `ear`.
 */
export function createStreet({ seconds, wide = 12, high = 10, ends = [null, null], ear = [0, 1.6, -1.5], bed = null, back = 0.72, rings = 1.3, loud = 0.16, seen = 3, ground = 'stone', celsius = 9, humid = 80, seed = 1 }) {
    const at = bed ? [bed.x ?? 0, bed.up ?? 4, bed.back ?? 0.9] : ear, inside = (p) => p[2] <= 0 && p[2] >= -wide;
    /** Where round the corner it is seen from: null in the street itself. */
    const corner = (p) => { if (inside(p)) return null; const e = p[0] - at[0] < 0 ? 0 : 1; if (ends[e] === null) throw new Error(`createStreet: [${p.map((v) => v.toFixed(1))}] is behind a front; the street has no crossing at that end`); return [ends[e], p[1], p[2] > 0 ? 0 : -wide]; };
    const straight = (s) => { if (bed) return throughWindow(s, at, bed.window); const d = s.map((v, i) => v - at[i]); return { long: Math.hypot(...d), d, more: 0 }; };
    const via = (p) => {
        const k = p.corner; if (!k) return straight(p); const w = straight(k), first = Math.hypot(p[0] - k[0], p[2] - k[2]), whole = Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]);
        return { long: first + w.long, d: w.d, more: Math.max(0, first + Math.hypot(...k.map((v, i) => v - at[i])) - whole) + Math.max(0, w.more) };
    };
    // Mirrored in their front, then in ours, and so on: the last is always theirs, for ours has its back to the bed.
    const mirror = (z, n) => (n === 0 ? z : n % 2 ? -(n + 1) * wide - z : -n * wide + z), image = (p, n) => { const k = corner(p), q = [p[0], p[1], mirror(p[2], n)]; if (k) q.corner = [k[0], k[1], mirror(k[2], n)]; return q; };
    const field = createField({ seconds, ear: at, ground, celsius, humid, via }), ways = Array.from({ length: seen + 1 }, (_, n) => n), long = Math.ceil(seconds * RATE), sides = [null, null, null], rnd = dice(seed);
    // All that the street has taken in, by which side of us it was taken in on: loud near by, and going down slowly along it.
    const far = (p) => { const k = corner(p); return k ? Math.abs(k[0] - at[0]) + 1.5 * Math.hypot(p[0] - k[0], p[2] - k[2]) + 6 : Math.abs(p[0] - at[0]); }, much = (p) => { const x = far(p), k = corner(p), r = k ? Math.hypot(p[0] - k[0], p[2] - k[2]) : 0; return loud * Math.sqrt(120 / (wide * high)) * Math.exp(-0.021 * x) / (1 + r / 7); };
    const give = (i, v, x) => { const u = clamp(x / 32, -1, 1), n = u < 0 ? 0 : 2, a = Math.sqrt(Math.abs(u)); for (const [e, g] of [[1, 0.5 * Math.sqrt(1 - a)],[n, Math.sqrt(a)]]) if (g > 0.01) (sides[e] ??= new Float32Array(long))[i] += v * g; };
    // A front is sills, reveals and pipes: what it gives back is a dozen echoes within some thousandths of a second, the more the oftener it has been thrown.
    const worn = new WeakMap(), rough = (x, n) => { if (!n) return x; if (!worn.has(x)) worn.set(x, []); const l = worn.get(x); if (l[n]) return l[n]; const r = dice(seed + n * 7.3), taps = Array.from({ length: 12 }, (_, k) => [Math.round((k ? 0.0004 + (0.005 + 0.004 * n) * r() ** 1.4 : 0) * RATE), (k ? 0.36 : 0.5) * (r() < 0.5 && k ? -1 : 1) * (0.5 + r())]), size = 1 / Math.sqrt(taps.reduce((s, t) => s + t[1] ** 2, 0)), out = new Float32Array(x.length + Math.round(0.03 * RATE)); for (const [d, g] of taps) for (let i = 0; i < x.length; i++) out[i + d] += x[i] * g * size; return (l[n] = out); };
    const delay = (p) => Math.max(4, far(p)) + 5;
    return {
        ear: at, seconds, via: (p, n = 0) => via(image(p, n)), much,
        /** Something that goes; as createField's. */
        move({ sound, path, at: from = 0, level = 1, faces = null, least = 1e-6 }) {
            for (const n of ways) field.move({ sound: rough(sound, n), path: (t) => image(path(t), n), at: from, level: level * back ** n, faces: faces && n === 0 ? faces : null, least });
            let u = from; const a = Math.floor((from + delay(path(from)) / C) * RATE), S = 256;
            for (let i = Math.max(0, a); i < long; i += S) {
                const v = leftAt(i / RATE, path, delay, u), w = leftAt((i + S) / RATE, path, delay, v + S / RATE); u = v; let x = (v - from) * RATE; if (x > sound.length) break; const step = (w - v) * RATE / S, p = path(v), q = path(w), g = much(p) * level, h = much(q) * level, side = p[0] - at[0];
                for (let k = 0; k < S && i + k < long; k++, x += step) { const e = Math.floor(x); if (e < 0 || e + 1 >= sound.length) continue; give(i + k, (sound[e] + (sound[e + 1] - sound[e]) * (x - e)) * (g + (h - g) * k / S), side); }
            }
        },
        /** Blows at a place that stays; as createField's. */
        knock(from, clips, hits) {
            for (const n of ways) field.knock(image(from, n), clips.map((c) => rough(c, n)), hits.map((h) => ({ ...h, level: (h.level ?? 1) * back ** n })));
            const g = much(from), side = from[0] - at[0]; for (const h of hits) { const a = Math.round((h.at + delay(from) / C) * RATE), x = clips[h.which ?? 0], l = g * (h.level ?? 1); for (let i = Math.max(0, -a); i < x.length && a + i < long; i++) give(a + i, x[i] * l, side); }
        },
        /** All of it: [left, right]. `dry` leaves the street's own sound out, for a look at it. */
        async hear({ dry = false } = {}) {
            const out = [new Float32Array(long), new Float32Array(long)], add = (ears, g = 1) => ears.forEach((x, c) => { const o = out[c]; for (let i = 0; i < long && i < x.length; i++) o[i] += x[i] * g; });
            add(await field.hear());
            if (!dry) for (const [e, sent] of sides.entries()) if (sent) {
                // From where in the window it comes in: nearly all of it on its own side. What is near is over soon, for one hears it before the street does; from far off
                // it comes by so many ways that it has no front, only a swelling and a long end. That, more than its being weak, is far.
                const turns = (bed ? [[-72, -50, -30], [-32, 0, 32], [30, 50, 72]] : [[-90, -65, -115, -40], [-120, -40, 40, 120], [90, 65, 115, 40]])[e], parts = turns.map((turn) => ({ clip: ringing(e === 1 ? rings * 0.5 : rings, rnd() * 900 + 1, bed, e === 1 ? 0.008 : 0.06), turn, up: bed ? 12 : 8, level: 1 / Math.sqrt(turns.length) }));
                add(through(sent, await place(parts, { seconds: rings * 1.2, near: 3 })));
            }
            if (bed) { const { size = [3.4, 2.5, 3.6], echo = 0.32 } = bed, w = bed.window, both = new Float32Array(long); for (let i = 0; i < long; i++) both[i] = (out[0][i] + out[1][i]) * 0.5;
                // The room takes it up from the window: a small one, with a bed in it. (Of its walls only what they make together: they would give all that ever comes in the same few notes.)
                const y = at[1] - 0.75, z = size[2] / 2, { tail } = room({ size, from:[clamp((w.left + w.right) / 2, -size[0] / 2 + 0.2, size[0] / 2 - 0.2), clamp((w.sill + w.top) / 2 - y, 0.3, size[1] - 0.2), -z + 0.1], ear: [clamp(at[0], -size[0] / 2 + 0.2, size[0] / 2 - 0.2), 0.75, clamp(-z + at[2], -z + 0.2, z - 0.2)], seconds: echo, dull: 0.4, mirrored: 1 }); add(through(both, await response({ taps: [], tail: { ...tail, from: 0.006, start: 0.001 } })), 0.4); }
            return out;
        },
    };
}

/** What a street makes of a clap: noise that comes up quickly, and dies, the treble first. In at a window it is duller by what the sill takes. */
function ringing(seconds, seed, inside, swells) {
    // Bands that add up to all of it: half a cosine each, an octave to either side, so that none is missing between two.
    const r = dice(seed), n = Math.round(seconds * 1.15 * RATE), out = new Float32Array(n), BANDS = [[62.5, 1.3], [125, 1.2], [250, 1.05], [500, 1], [1000, 0.92], [2000, 0.75], [4000, 0.5], [8000, 0.28], [16000, 0.16]], N = 2 ** Math.ceil(Math.log2(n)), F = fft(N), a = Float32Array.from({ length: N }, () => (r() * 2 - 1) * 1.732), b = new Float32Array(N); F(a, b);
    for (const [q, [mid, lasts]] of BANDS.entries()) {
        const re = new Float32Array(N), im = new Float32Array(N), dies = 6.91 / (seconds * lasts * RATE), g = (inside ? 1 / Math.sqrt(1 + (mid / 1500) ** 1.2) : 1) * Math.sqrt(2 * dies) / N;
        for (let k = 1; k < N; k++) { const u = Math.log2(Math.min(k, N - k) * RATE / N / mid), h = Math.abs(u) < 1 ? Math.cos(u * Math.PI / 2) : (q === 0 && u < 0) || (q === BANDS.length - 1 && u > 0) ? 1 : 0; re[k] = a[k] * h; im[k] = b[k] * h; }
        F(im, re); for (let i = 0; i < n; i++) out[i] += g * re[i] * Math.exp(-dies * i) * (1 - Math.exp(-i / RATE / swells));
    }
    for (let i = 0; i < n; i++) out[i] *= Math.min(1, (n - i) / 3000); return out;
}
