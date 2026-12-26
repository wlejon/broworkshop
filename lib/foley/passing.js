// passing.js — things heard as they go by: each sound leaves where its source is just then, and takes its time to come.
//
//   import { createField } from '/lib/foley/passing.js';
//   const field = createField({ seconds: 40, ear: [0, 1.6, 0], ground: 'grass' });
//   field.move({ sound: engine, path: (t) => [-400 + 20 * t, 2, -6], level: 2 });           // the engine's own samples, from t = 0
//   field.knock([3, 0, -4], [clack], [{ at: 12.1 }, { at: 12.4, level: 0.7 }]);              // blows in a place that stays where it is
//   const [l, r] = await field.hear();
//
// Metres as in space.js: x right, y up, z behind, a listener who looks towards -z. The shift in pitch is not put on: what leaves a source that
// comes nearer arrives in less time than it took. The way it comes takes its due by tone, as open() has it: the distance, the air, the ground's
// echo that sweeps through the tones as it goes by. A sound is as loud as it is 1 m from its source.
import { RATE } from '/lib/sing/voice.js';
import { fft } from '/lib/orchestra/fft.js';
import { air, place } from './place.js';
import { behind, mouth, underfoot } from './space.js';

const C = 343, RAD = Math.PI / 180, N = 2048, H = N / 2, F = fft(N), CHUNK = 1 << 16, TURN = 9, UP = 20, TONES = Array.from({ length: 34 }, (_, i) => 25 * 2 ** (i / 3.4)), WIN = Float32Array.from({ length: N }, (_, i) => Math.sin(Math.PI * (i + 0.5) / N) ** 2);

/**
 * The time a sound left that is heard at `t`, from something on `path(t)`: found by asking how far off it was. `near` a guess at it; `ear` a place, or
 * what says how many metres it is from a place to it.
 */
export function leftAt(t, path, ear, near = t) { const far = typeof ear === 'function' ? ear : (p) => Math.hypot(p[0] - ear[0], p[1] - ear[1], p[2] - ear[2]); let u = near; for (let k = 0; k < 6; k++) { const v = t - far(path(u)) / C; if (Math.abs(v - u) < 1e-7) return v; u = v; } return u; }

// Read between the samples, by a curve through four of them.
function read(out, sound, n, from, step) { let x = from; const last = sound.length - 3; for (let i = 0; i < n; i++, x += step) { const k = Math.floor(x); if (k < 1 || k > last) { out[i] = 0; continue; } const f = x - k, a = sound[k - 1], b = sound[k], c = sound[k + 1], d = sound[k + 2]; out[i] = b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); } }

/**
 * A place in the open and all that goes through it. `ground` as in space.js, `celsius` and `humid` as air() has them. `via(place)` is for what does not
 * come straight, round a corner or in at a window: { long, d, more } are the metres it goes, where it arrives from ([x, y, z] from the ear) and how much longer than straight the way is.
 */
export function createField({ seconds, ear = [0, 1.6, 0], ground = 'grass', celsius = 9, humid = 85, via = null }) {
    const comes = via ?? ((p) => { const d = [p[0] - ear[0], p[1] - ear[1], p[2] - ear[2]]; return { long: Math.hypot(...d), d, more: 0 }; }), far = via ? (p) => via(p).long : ear;
    const long = Math.ceil(seconds * RATE), ways = new Map(), known = new Map(), loss = TONES.map((hz) => air(hz, { celsius, humid })), re = new Float32Array(N), im = new Float32Array(N);
    // What is left of each tone, for so far off and so high: asked for once in every 2% of the way.
    const left = (d, high, more = 0) => {
        const q = Math.round(Math.log(Math.max(0.5, d)) * 50), m = Math.sign(more) * Math.min(500, Math.ceil(Math.sqrt(Math.abs(more)) * 24)), key = (q * 64 + Math.min(63, Math.round(high * 4))) * 1024 + m + 512; let g = known.get(key); if (g) return g;
        const l = Math.exp(q / 50), h = Math.max(0.1, Math.min(63, Math.round(high * 4)) / 4), flat = Math.sqrt(Math.max(0.25, l * l - (h - ear[1]) ** 2)), at = TONES.map((hz, i) => underfoot(hz, h, Math.max(0.1, ear[1]), flat, ground) * 10 ** (-loss[i] * l / 20) / l * behind(hz, Math.sign(m) * (m / 24) ** 2));
        g = new Float32Array(H + 1); for (let k = 0; k <= H; k++) { const o = Math.max(0, Math.min(TONES.length - 1.001, Math.log2(Math.max(1, k * RATE / N) / 25) * 3.4)), i = Math.floor(o); g[k] = at[i] + (at[i + 1] - at[i]) * (o - i); } known.set(key, g); return g;
    };
    const chunk = (turn, up, c) => { const key = `${turn},${up}`; if (!ways.has(key)) ways.set(key, { turn: turn * TURN, up: up * UP, parts: new Map() }); const p = ways.get(key).parts; if (!p.has(c)) p.set(c, new Float32Array(CHUNK)); return p.get(c); };
    const put = (x, at, turn, up, g) => { for (let i = 0; i < x.length;) { const j = at + i; if (j < 0) { i = -at; continue; } if (j >= long) return; const c = Math.floor(j / CHUNK), k = j - c * CHUNK, n = Math.min(x.length - i, CHUNK - k), o = chunk(turn, up, c); for (let e = 0; e < n; e++) o[k + e] += x[i + e] * g; i += n; } };
    // Between two of the ways that are kept, as much to each as it lies near it.
    const aim = (x, at, d) => { const l = Math.hypot(...d) || 1e-6, a = Math.atan2(d[0], -d[2]) / RAD / TURN, i = Math.floor(a), f = a - i, up = Math.round(Math.asin(d[1] / l) / RAD / UP), wrap = (v) => ((v + 20) % 40 + 40) % 40 - 20; put(x, at, wrap(i), up, Math.cos(f * Math.PI / 2)); if (f > 0.01) put(x, at, wrap(i + 1), up, Math.sin(f * Math.PI / 2)); };
    return {
        ear, seconds,
        /**
         * Something that goes: `sound` its samples from `at` s on, `path(t)` where it is, `faces(t)` which way it is turned if it is a mouth (a
         * horn), `level`. What would be under `least` when it gets here is left out.
         */
        move({ sound, path, at = 0, level = 1, faces = null, least = 1e-6 }) {
            const off = (t) => comes(path(t)).long, end = at + sound.length / RATE, first = Math.max(0, Math.floor((at + off(at) / C) * RATE / H)), last = Math.min(Math.ceil(long / H), Math.ceil((end + off(end) / C) * RATE / H)), a = new Float32Array(H), b = new Float32Array(H), x = new Float32Array(N); let u = leftAt(first * H / RATE, path, far, at), quiet = false;
            const fetch = (o, f) => { for (let i = 0; i < H; i += 64) { const t = (f * H + i) / RATE, v = leftAt(t, path, far, u), w = leftAt(t + 64 / RATE, path, far, v + 64 / RATE); u = w; read(o.subarray(i, i + 64), sound, 64, (v - at) * RATE, (w - v) * RATE / 64); } };
            a.fill(0); for (let f = first - 1; f < last; f++) {
                // One half of the window was fetched with the last one.
                fetch(b, f + 1); const t = leftAt((f + 1) * H / RATE, path, far, u), p = path(t), { long: l, d, more } = comes(p); let most = 0; for (let i = 0; i < H; i++) { re[i] = a[i] * WIN[i] * level; re[i + H] = b[i] * WIN[i + H] * level; most = Math.max(most, Math.abs(re[i]), Math.abs(re[i + H])); } a.set(b); quiet = most / Math.max(1, l) < least; if (quiet) continue;
                im.fill(0); F(re, im); const g = left(l, p[1], more), w = faces?.(t), ahead = w ? -(d[0] * w[0] + d[1] * w[1] + d[2] * w[2]) / Math.hypot(...d) / Math.hypot(...w) : 1;
                for (let k = 0; k < N; k++) { const e = Math.min(k, N - k), m = g[e] * (w ? mouth(Math.max(60, e * RATE / N), ahead) : 1) / N; re[k] *= m; im[k] *= m; }
                F(im, re); x.set(re); aim(x, f * H, d);
            }
        },
        /** Blows at a place that stays: `clips` the sounds they may have, `hits` [{ at, which, level }]. */
        knock(from, clips, hits) {
            const { long: l, d, more } = comes(from), g = left(l, from[1], more), some = clips.map((c) => { let n = 2; while (n < c.length * 1.5) n *= 2; const G = fft(n), a = new Float32Array(n), b = new Float32Array(n); a.set(c); G(a, b); for (let k = 0; k < n; k++) { const e = Math.min(k, n - k) * N / n, i = Math.min(H - 1, Math.floor(e)), m = (g[i] + (g[i + 1] - g[i]) * (e - i)) / n; a[k] *= m; b[k] *= m; } G(b, a); return a.slice(0, Math.min(n, c.length + 1024)); });
            const spot = new Map(); for (const h of hits) { const at = (h.at + l / C) * RATE, c = Math.floor(at / CHUNK); if (at < 0 || at >= long) continue; if (!spot.has(c)) spot.set(c, new Float32Array(CHUNK * 2)); const o = spot.get(c), x = some[h.which ?? 0], g = h.level ?? 1, k = Math.floor(at - c * CHUNK), f = at - c * CHUNK - k; let last = 0; for (let i = 0; i < x.length && k + i < o.length; i++) { o[k + i] += (x[i] * (1 - f) + last * f) * g; last = x[i]; } }
            for (const [c, x] of spot) aim(x, c * CHUNK, d);
        },
        /** All of it at the two ears: [left, right]. */
        hear() { const parts = []; for (const w of ways.values()) for (const [c, clip] of w.parts) parts.push({ clip, at: c * CHUNK / RATE, turn: w.turn, up: w.up }); return place(parts, { seconds, near: 1 }); },
    };
}
