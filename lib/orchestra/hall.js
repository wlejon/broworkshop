// hall.js — one concert hall, and everybody in it: each from their own chair, all in the same air.
//
//   import { hall } from '/lib/orchestra/hall.js';
//   const h = hall({ seconds: 2.1 });
//   h.play(oboe, { x: -1.2, z: 6 });                 // mono samples at 48 kHz, 1.2 m left, 6 m in front
//   h.play(violins, { x: -4, z: 3.5, width: 3 });    // spread over 3 m
//   const [left, right] = h.sound();                 // to the end of the last echo
//
// The listener stands behind the conductor, 2.8 m up, as the microphones of a recording do. What is heard
// of a sound: itself, late and weaker by its way; its first echoes off walls, floor and ceiling, each from
// where it would seem to come and duller for each wall; and after a tenth of a second the hall's own
// long breath, dense, darker as it goes, alike for all. How near someone is comes out of that by itself.
import { fft } from './fft.js';

export const RATE = 48000;
const N = 1 << 18, EAR = 0.11, SOUND = 343;
const dice = (seed) => { let s = (seed * 69621 + 11) | 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s / 2147483648; }; };

/** `seconds` to die by 60 dB in the middle of the spectrum; `size` [wide, long, high] m; `wet` how much of the hall, 1 as it is. */
export function hall({ seconds = 2.1, size = [25, 44, 17], wet = 0.7, seed = 1 } = {}) {
    const tail = Math.min(Math.round((seconds * 1.15 + 0.2) * RATE), N - 32768), step = N - tail, F = fft(N), late = breath(tail, seconds, dice(seed * 77)), volume = size[0] * size[1] * size[2], level = wet * Math.sqrt(16 * Math.PI * seconds / 0.161 / volume);
    const sums = [], spectra = new Map(); let longest = 0;
    const spectrum = (x, y) => { const re = new Float32Array(N), im = new Float32Array(N); re.set(x); im.set(y); F(re, im); return [re, im]; };
    return {
        /**
         * Somebody's sound. `x` m to the right, `z` m in front, `y` m up (1.2); `width` m the sound is spread
         * over; `front` how much of it is thrown forward (a horn's bell looks back: 0.4), `at` s when it begins.
         * `through` something it passes on its way, once for this chair (named by `wood`): given samples, it changes them in place.
         */
        play(sound, { x = 0, z = 6, y = 1.2, width = 0, front = 1, at = 0, gain = 1, through = null, wood = '' } = {}) {
            const key = [x, z, y, width, front, wood].join(), start = Math.round(at * RATE); if (through && !wood) throw new Error('hall: `through` needs a name for it, `wood`'); if (!spectra.has(key)) { const ears = echoes({ x, y, z, width, front }, size, tail, late, level); if (through) ears.forEach(through); spectra.set(key, spectrum(...ears)); }
            const [hr, hi] = spectra.get(key); longest = Math.max(longest, start + sound.length + tail);
            // Two stretches at a time, one in each half of a complex number.
            for (let a = 0; a < sound.length; a += 2 * step) {
                const p = spectrum(sound.subarray(a, a + step), sound.subarray(a + step, a + 2 * step)), one = into(start + a), two = into(start + a + step);
                multiply(p[0], p[1], hr, hi, one, two, gain);
            }
        },
        /** [left, right] of all that was played. */
        sound() {
            const L = new Float32Array(longest), R = new Float32Array(longest);
            for (const { at, re, im } of sums) { F(im, re); add(L, re, at); add(R, im, at); }
            sums.length = 0; return [L, R];
        },
    };
    function into(at) { let s = sums.find((q) => q.at === at); if (!s) sums.push(s = { at, re: new Float32Array(N), im: new Float32Array(N) }); return s; }
    function add(out, x, at) { const n = Math.min(N, out.length - at); for (let i = 0; i < n; i++) out[at + i] += x[i] / N; }
}
// Of a + ib, both real, times l + ir, both real: a's two ears into `one`, b's into `two`.
function multiply(pr, pi, hr, hi, one, two, g) {
    const { re: ar, im: ai } = one, { re: br, im: bi } = two;
    for (let k = 0; k < N; k++) {
        const m = (N - k) & (N - 1), xr = (pr[k] + pr[m]) / 2, xi = (pi[k] - pi[m]) / 2, yr = (pi[k] + pi[m]) / 2, yi = (pr[m] - pr[k]) / 2, r = hr[k] * g, i = hi[k] * g;
        ar[k] += xr * r - xi * i; ai[k] += xr * i + xi * r; br[k] += yr * r - yi * i; bi[k] += yr * i + yi * r;
    }
}

// The way from a chair to both ears, and by every wall up to three times over: [left, right].
function echoes({ x, y, z, width, front }, [wide, long, high], n, late, level) {
    const L = new Float32Array(n), R = new Float32Array(n), up = Math.min(2.8, high * 0.4), back = Math.min(12, long * 0.4), rnd = dice(Math.round((x * 13 + z * 101 + 500) * 10) | 1), heads = width > 0 ? 5 : 1;
    // The stage's back wall is `back` m in front of the listener, the hall behind him; in a small room nearer, and he sits lower.
    for (let h = 0; h < heads; h++) {
        const sx = x + (heads > 1 ? width * (h / (heads - 1) - 0.5) : 0), sz = z + (heads > 1 ? rnd() * 0.8 : 0), share = 1 / Math.sqrt(heads);
        for (let i = -3; i <= 3; i++) for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) {
            const walls = Math.abs(i) + Math.abs(j) + Math.abs(k); if (walls > 3) continue;
            const px = i % 2 ? i * wide - sx : i * wide + sx, floor = k < 0 ? Math.abs(k + 1) : 0, py = (k % 2 ? 2 * high * Math.ceil(k / 2) - y : k * high + y) - up, pz = j % 2 ? 2 * (j > 0 ? back * j : (back - long) * -j) - sz + (Math.abs(j) > 1 ? long : 0) : j * long + sz;
            const rough = walls ? 0.35 * walls : 0, d = Math.hypot(px, py, pz), g = share * 0.82 ** walls * (floor ? 0.8 : 1) / Math.max(1, d) * (walls === 0 ? front : 1 + (1 - front) * 0.4), dull = Math.max(0.12, 0.9 * 0.68 ** walls * Math.exp(-d / 160)), side = px / Math.max(0.5, d);
            // The nearer ear is sooner, and a head keeps the top from the other.
            for (const [out, s] of [[L, -1], [R, 1]]) tap(out, (d - s * side * EAR) / SOUND * RATE, g * (1 + 0.34 * s * side), dull * (s * side < 0 ? 1 - 0.45 * Math.abs(side) : 1), rough * 60, rnd);
        }
    }
    for (let i = 0; i < n; i++) { L[i] += late[0][i] * level; R[i] += late[1][i] * level; }
    return [L, R];
}
// One arrival, between two samples, duller the smaller `open`; off a wall that is not flat, a handful close together.
function tap(out, at, g, open, rough, rnd) {
    const some = rough ? 6 : 1; for (let q = 0; q < some; q++) {
        const t = at + (q ? Math.abs(rnd()) * rough : 0), i0 = Math.floor(t), f = t - i0, a = g * (some > 1 ? (q ? 0.42 * (rnd() > 0 ? 1 : -1) : 0.62) : 1); let y = 0;
        for (let i = 0; i < 90 && i0 + i < out.length; i++) { const x = i === 0 ? 1 - f : i === 1 ? f : 0; y += (x - y) * open; out[i0 + i] += y * a; }
    }
}
// The hall after its first echoes: noise that dies, each band at its own pace, low ones longest; each ear its own, but alike when low.
function breath(n, seconds, rnd) {
    const L = new Float32Array(n), R = new Float32Array(n), from = Math.round(0.018 * RATE), full = Math.round(0.09 * RATE), noise = () => { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = rnd(); return x; };
    const a = noise(), b = noise(), c = noise();
    for (const [hz, slow, same, much] of [[63, 1.22, 0.95, 0.9], [125, 1.18, 0.85, 1], [250, 1.08, 0.5, 1], [500, 1, 0.15, 1], [1000, 0.96, 0, 0.95], [2000, 0.84, 0, 0.8], [4000, 0.62, 0, 0.6], [8000, 0.38, 0, 0.38]]) {
        const w = 2 * Math.PI * hz / RATE, al = Math.sin(w) / 2 / 1.41, a0 = 1 + al, keep = 0.001 ** (1 / (seconds * slow * RATE)), own = Math.sqrt(1 - same), both = Math.sqrt(same);
        // As strong in each band: a band is as wide as it is high.
        const g = much / Math.sqrt(hz * seconds * slow); for (const [out, mine] of [[L, a], [R, b]]) band(out, mine, c, own * g, both * g, al / a0, -2 * Math.cos(w) / a0, (1 - al) / a0, keep, from, full);
    }
    // All of it together as strong as one arrival of 1.
    let sum = 0; for (let i = 0; i < n; i++) sum += (L[i] ** 2 + R[i] ** 2) / 2; const g = 1 / Math.sqrt(sum); for (let i = 0; i < n; i++) { L[i] *= g; R[i] *= g; }
    return [L, R];
}
function band(out, x, z, own, both, b0, a1, a2, keep, from, full) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, e = 1;
    for (let i = from; i < out.length; i++) { const v = x[i] * own + z[i] * both, y = b0 * (v - x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; e *= keep; out[i] += y * e * (i < full ? (i - from) / (full - from) : 1); }
}
