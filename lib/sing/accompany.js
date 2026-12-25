// accompany.js — something to sing to, and somewhere to sing it.
//
//   import { pluck, room, addTo } from '/lib/sing/accompany.js';
//   addTo(left, pluck('G3', { loud: 0.6 }), at * RATE, 0.5);   // a string of a guitar, mono
//   addTo(left, blow('D4', { seconds: 1.2 }), ...);             // a reed held, as a clarinet is; strike() a small bell
//   const [l, r] = room(send, { seconds: 1.8 });                // only the room, of a mono send
//
// All at 48 kHz, as sing() gives.
import { hz, RATE } from '/lib/sing/voice.js';

/** Samples added into others from a place on, `level` times; between two samples too. */
export function addTo(into, from, at, level = 1) {
    const i0 = Math.floor(at), f = at - i0;
    let last = 0;
    for (let i = Math.max(0, -i0); i < from.length && i0 + i < into.length; i++) { into[i0 + i] += (from[i] * (1 - f) + last * f) * level; last = from[i]; }
}

/**
 * A nylon string plucked: a loop as long as its note, that loses its top as it goes
 * round. `loud` 0 to 1 (harder is brighter), `where` along the string (0.5 the middle,
 * hollow; 0.1 by the bridge, thin), `ring` s to die away.
 */
export function pluck(note, { loud = 0.6, seconds = 3, where = 0.22, ring = 3.2, seed = 1 } = {}) {
    const f = hz(note), n = Math.round(seconds * RATE), out = new Float32Array(n), loss = 0.14 + 0.1 * (1 - loud), period = RATE / f - loss, len = Math.floor(period), frac = period - len;
    let s = (seed * 48271 + Math.round(f * 7)) | 1;
    const white = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s / 2147483648; };
    // The finger: a soft burst, duller the gentler it is, and hollow where the string was taken.
    const line = new Float32Array(len + 2), from = new Float32Array(len + 2), dull = 0.22 + 0.7 * loud, gap = Math.max(1, Math.round(len * where));
    let y = 0, z = 0;
    for (let i = 0; i < from.length; i++) { y += (white() - y) * dull; z += (y - z) * dull; from[i] = z; }
    let mean = 0;
    for (let i = 0; i < line.length; i++) { line[i] = from[i] - from[(i + gap) % from.length]; mean += line[i] / line.length; }
    let peak = 1e-6; for (let i = 0; i < line.length; i++) { line[i] -= mean; peak = Math.max(peak, Math.abs(line[i])); }
    const keep = 0.001 ** (1 / (f * ring)), g = loud / peak;
    // Its box: the air in it and the top board, low down: at [Hz], so wide, so many times the string itself.
    const box = [[104, 26, 1.1], [205, 32, 1], [390, 50, 0.6]].map(([h, w, a]) => { const r = Math.exp(-Math.PI * w / RATE), at = 2 * Math.PI * h / RATE; return { b: 2 * r * Math.cos(at), c: -r * r, a: a * (1 - r) * 2 * Math.sin(at), y1: 0, y2: 0 }; });
    // Too small to send out what is lower than its air: under that, a string is heard by its overtones.
    const under = 1 - Math.exp(-2 * Math.PI * 110 / RATE);
    let at = 0, low = 0, u1 = 0, u2 = 0;
    const L = line.length;
    // The loop's length is not a whole number of samples: read between two of them.
    for (let i = 0; i < n; i++) {
        const r0 = (at - len + 2 * L) % L, r1 = (r0 - 1 + L) % L, v = line[r0] * (1 - frac) + line[r1] * frac;
        low = low * loss / (1 + loss) + v / (1 + loss);
        const w = line[at] * g;
        line[at] = low * keep;
        if (++at === L) at = 0;
        let o = (i < L ? w : low * g);
        const dry = o;
        for (const q of box) { const b = q.b * q.y1 + q.c * q.y2 + q.a * dry; q.y2 = q.y1; q.y1 = b; o += b; }
        u1 += (o - u1) * under; o -= u1; u2 += (o - u2) * under; o -= u2;
        out[i] = o * Math.min(1, i / 40) * Math.min(1, (n - i) / 2400);
    }
    return out;
}

/**
 * A reed on a wooden pipe, as a clarinet's: shut at one end, so its odd harmonics lead in the low
 * notes, and it brightens as it is blown harder. `from` a note to slide in from, a tongue's soft start otherwise.
 */
export function blow(note, { loud = 0.5, seconds = 1, from = null, vibrato = 0.25, seed = 1 } = {}) {
    const f0 = hz(note), f1 = from ? hz(from) : f0 * 0.994, tail = 0.09, n = Math.round((seconds + tail) * RATE), out = new Float32Array(n), most = Math.min(18, Math.floor(9000 / f0)), P = new Float64Array(most + 1);
    let s = (seed * 69621 + 7) | 1, air = 0, was = 0, drift = 0;
    const white = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s / 2147483648; };
    const low = Math.min(1, Math.max(0, (560 - f0) / 380)), g = new Float64Array(most + 1);
    for (let i = 0; i < n; i++) {
        const t = i / RATE, up = Math.min(1, t / 0.055), end = Math.min(1, Math.max(0, (seconds + tail - t) / tail)), swell = 0.82 + 0.18 * Math.sin(Math.PI * Math.min(1, t / seconds)), e = up * up * (3 - 2 * up) * end * swell;
        if (i % 48 === 0) {
            drift += (white() * 0.0016 - drift) * 0.02;
            const hard = loud * e; let sum = 0;
            for (let k = 1; k <= most; k++) { const even = k % 2 ? 1 : 0.10 + 0.55 * (1 - low) + 0.02 * k; g[k] = even * k ** -(2.1 - 1.15 * hard) * Math.exp(-Math.max(0, k * f0 - 1700) / 2300); sum += g[k]; }
            for (let k = 1; k <= most; k++) g[k] /= sum;
        }
        const wob = vibrato * 0.0045 * Math.sin(2 * Math.PI * 5.1 * t) * Math.min(1, Math.max(0, (t - 0.35) / 0.5)), hzNow = (f1 + (f0 - f1) * Math.min(1, t / (from ? 0.09 : 0.04))) * (1 + drift + wob);
        let v = 0; for (let k = 1; k <= most; k++) { P[k] += k * hzNow / RATE; P[k] -= Math.floor(P[k]); v += g[k] * Math.sin(2 * Math.PI * P[k]); }
        air += (white() - air) * 0.35; const breath = (air - was) * 0.02; was = air;
        out[i] = (v + breath * (1.6 - e)) * e * (0.35 + 0.65 * loud);
    }
    return out;
}

/** A small steel bar struck, with a pipe under it, as a celesta's. */
export function strike(note, { loud = 0.5, ring = 1.6, seed = 1 } = {}) {
    const f = hz(note), n = Math.round(ring * 1.6 * RATE), out = new Float32Array(n);
    for (const [k, a, l] of [[1, 1, 1], [2.0, 0.10, 0.5], [2.756, 0.22 * loud, 0.22], [5.404, 0.16 * loud * loud, 0.09]]) { if (k * f > 15000) continue; const long = ring * l / 3.2, w = 2 * Math.PI * k * f * (1 + 0.0004 * ((seed * 7 + k * 3) % 3 - 1)) / RATE; for (let i = 0; i < n; i++) out[i] += a * Math.sin(w * i) * Math.exp(-i / RATE / long); }
    for (let i = 0; i < n; i++) out[i] *= loud * 0.8 * Math.min(1, i / 60) * Math.min(1, (n - i) / 4800);
    return out;
}

/** The sound of a room round a mono send: [left, right], wet alone. `seconds` to die by 60 dB, `size` 1 a chapel, `dark` 0 to 1. */
export function room(send, { tail, ...how } = {}) {
    const long = new Float32Array(send.length + Math.round((tail ?? how.seconds ?? 1.8) * RATE)); long.set(send); return rooms(how)(long);
}

/** room() for a sound that comes a piece at a time: a function that, given each in turn, gives [left, right] as long. */
export function rooms({ seconds = 1.8, size = 1, dark = 0.45, before = 0.018 } = {}) {
    const lens = [1433, 1601, 1867, 2053, 2251, 2399, 2617, 2797].map((l) => Math.round(l * size));
    const lines = lens.map((k) => new Float32Array(k)), at = new Int32Array(8), low = new Float64Array(8), keep = lens.map((k) => 0.001 ** (k / RATE / seconds)), wait = Math.round(before * RATE), got = new Float64Array(8), late = new Float32Array(Math.max(1, wait));
    // Smeared first, so that a clap does not come back as eight.
    const smear = [142, 379, 107, 277].map((k) => ({ d: new Float32Array(Math.round(k * size)), i: 0 }));
    let w = 0;
    return (send) => {
        const n = send.length, l = new Float32Array(n), r = new Float32Array(n);
        for (let i = 0; i < n; i++) { w = turn(send, l, r, i, w); }
        return [l, r];
    };
    function turn(send, l, r, i, w) {
        let x = send[i], sum = 0; if (wait) { const y = late[w]; late[w] = x; x = y; if (++w === wait) w = 0; }
        for (const q of smear) { const b = q.d[q.i], v = x + b * 0.62; q.d[q.i] = v; x = b - v * 0.62; if (++q.i === q.d.length) q.i = 0; }
        for (let k = 0; k < 8; k++) { low[k] += (lines[k][at[k]] - low[k]) * (1 - dark * 0.8); got[k] = low[k] * keep[k]; sum += got[k]; }
        for (let k = 0; k < 8; k++) { lines[k][at[k]] = x + got[k] - sum * 0.25; if (++at[k] === lens[k]) at[k] = 0; }
        l[i] = (got[0] - got[2] + got[4] - got[6]) * 0.35; r[i] = (got[1] - got[3] + got[5] - got[7]) * 0.35;
        return w;
    }
}
