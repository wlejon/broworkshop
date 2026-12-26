// ring.js — a comb played: pins that press, slip off and are gone; teeth that ring, and shake all the others through the bed.
//
//   import { ring, sounded } from '/lib/musicbox/ring.js';
//   const f = ring(comb, r, { seconds });                      // force on the bed, N: [left screw, right screw]; `r` from run()
//   const [left, right] = sounded(f, board(...));              // Pa, 1 m off, from the two sides of the box
//
// All teeth are run together, sample by sample. A pin comes slowly up under its tooth; one that still rings beats on it for a moment, a buzz,
// and is still; it is bent, and let go when the pin's edge has passed. What the ringing teeth do to the bed moves the bed, and the bed
// all the other teeth: strike one, and those near it in pitch wake a little.
import { fft } from '/lib/orchestra/fft.js';
import { RATE } from '/lib/sing/voice.js';
import { dice } from './comb.js';

const TAU = 2 * Math.PI, FINE = 8;

/**
 * `bed` kg that shares in the shaking (not all of the bed: what is near the teeth). `slip` s the pin's edge takes to leave the tooth: rounder pins, duller sound. `press`
 * N/m and `drag` Ns/m of the touch of pin and tooth. `damper` m before the pin its damper is there, 0 for a box that has lost them, and buzzes. `twice`, `thrice`: how much of its octave and its twelfth a tooth gives when it swings as far as it was lifted.
 */
export function ring({ teeth }, r, { seconds = r.seconds + 4, bed = 0.1, slip = 0.00005, press = 1.5e5, drag = 1.6, damper = 0.00012, twice = 0.03, thrice = 0.05, seed = 1 } = {}) {
    const W = Math.max(...teeth.map((t) => t.modes.length)), T = teeth.length, M = T * W, n = Math.round(seconds * RATE), left = new Float32Array(n), right = new Float32Array(n), dt = 1 / RATE, df = dt / FINE;
    const q = new Float64Array(M), v = new Float64Array(M), root = new Float64Array(M), tip = new Float64Array(M), w2 = new Float64Array(M), c = new Float64Array(M), s = new Float64Array(M), sw = new Float64Array(M), cf = new Float64Array(M), sf = new Float64Array(M), swf = new Float64Array(M), l2 = new Float64Array(M), wi = new Float64Array(M);
    const rnd = dice(seed), many = Int32Array.from(teeth, (t) => t.modes.filter((m) => m.hz < RATE * 0.45).length);
    teeth.forEach((t, i) => t.modes.forEach((m, k) => {
        const j = i * W + k, w = TAU * m.hz; if (k >= many[i]) return;
        const a = m.loss * w / 2 * (0.8 + 0.5 * rnd()); root[j] = m.root; tip[j] = m.tip; w2[j] = w * w; wi[j] = 1 / w; l2[j] = 2 * a;
        c[j] = Math.cos(w * dt) * Math.exp(-a * dt); s[j] = Math.sin(w * dt) * Math.exp(-a * dt) / w; sw[j] = s[j] * w * w; cf[j] = Math.cos(w * df) * Math.exp(-a * df); sf[j] = Math.sin(w * df) * Math.exp(-a * df) / w; swf[j] = sf[j] * w * w;
    }));
    // Each pin's time under its tooth, in the order in which they come.
    const all = [...r.notes, ...r.held.map((h) => ({ ...h, at: Infinity }))].map((x) => ({ i: x.tooth, a: Math.floor(x.touch * RATE), end: x.at * RATE, stop: Number.isFinite(x.at) ? Math.ceil((x.at + slip) * RATE) + 1 : Infinity, touch: x.touch, at: x.at })).sort((x, y) => x.a - y.a);
    // Just before it a damper, a hair of spring under the tooth, that the pin pushes up first.
    for (const e of all) { const v = Math.max(1e-6, (r.place(e.touch) - r.place(e.touch - 0.01)) * TAU * r.radius / 0.01), long = Math.min(0.4, damper / v); e.soft = Math.max(0, Math.floor((e.touch - long) * RATE)); e.keep = Math.exp(-3.2 / (long * RATE)); }
    const soft = all.map((e) => e).sort((x, y) => x.soft - y.soft); let nextSoft = 0, damped = [];
    const share = teeth.map((t) => t.place), lift = teeth.map((t) => t.lift), busy = new Uint8Array(T); let next = 0, on = [], move = 0;
    for (let x = 0; x < n; x++) {
        while (next < all.length && all[next].a <= x) { const e = all[next++]; if (busy[e.i]) on = on.filter((o) => o.i !== e.i); busy[e.i] = 1; e.from = r.place(e.touch); e.f0 = 0; on.push(e); }
        while (nextSoft < soft.length && soft[nextSoft].soft <= x) damped.push(soft[nextSoft++]);
        if (damped.length) { damped = damped.filter((e) => e.a > x); for (const e of damped) for (let j = e.i * W, k = 0; k < W; k++, j++) { q[j] *= e.keep; v[j] *= e.keep; } }
        // Under a pin: small steps, and the pin where the cylinder has it.
        const from = on.length ? r.place(x * dt) : 0, to = on.length ? r.place((x + 1) * dt) : 0;
        for (const e of on) {
            const j0 = e.i * W, y0 = (from - e.from) * TAU * r.radius, y1 = (to - e.from) * TAU * r.radius;
            let was = 0; for (let k = 0; k < W; k++) was += v[j0 + k] * root[j0 + k];
            for (let h = 0; h < FINE; h++) {
                const t = (x + h / FINE) * dt, y = Math.min(y0 + (y1 - y0) * h / FINE, lift[e.i]); let tipAt = 0, tipV = 0; for (let k = 0; k < W; k++) { const j = j0 + k; tipAt += tip[j] * q[j]; tipV += tip[j] * v[j]; }
                let F = 0; if (t < e.at) { const d = y - tipAt; if (d > 0) F = Math.max(0, press * d - drag * tipV); e.f0 = F; } else if (t < e.at + slip) F = e.f0 * (0.5 + 0.5 * Math.cos(Math.PI * (t - e.at) / slip));
                for (let k = 0; k < W; k++) { const j = j0 + k, p = v[j] + F * tip[j] * df, a = q[j]; q[j] = a * cf[j] + p * sf[j]; v[j] = p * cf[j] - a * swf[j]; }
            }
            // What it did to the bed in that time.
            let is = 0; for (let k = 0; k < W; k++) is += v[j0 + k] * root[j0 + k]; const f = -(is - was) * RATE; left[x] += f * (1 - share[e.i]); right[x] += f * share[e.i]; e.f = f;
        }
        let sum = 0; for (const e of on) sum += e.f;
        let L = 0, R = 0;
        for (let i = 0; i < T; i++) {
            if (busy[i]) continue; const j0 = i * W; let f = 0;
            for (let j = j0, to = j0 + many[i]; j < to; j++) { const p = v[j] - root[j] * move * dt, a = q[j], b = a * c[j] + p * s[j], g = p * c[j] - a * sw[j]; q[j] = b; v[j] = g; f += root[j] * (w2[j] * b + l2[j] * g); }
            // Swinging wide, the tip goes round a bow and not along a line: that is its octave.
            const u = tip[j0] * q[j0] / lift[i]; f += root[j0] * w2[j0] * q[j0] * u * (twice + thrice * u);
            L += f * (1 - share[i]); R += f * share[i];
        }
        left[x] += L; right[x] += R; move = (sum + L + R) / bed;
        if (on.length && on.some((e) => x >= e.stop)) on = on.filter((e) => { if (x < e.stop) return true; busy[e.i] = 0; return false; });
    }
    return [left, right];
}

/** Samples through an answer (both mono), `gain` times. As long as the sound and what follows it. */
export function heardThrough(x, answer, gain = 1) {
    const m = answer.length, N = 2 ** Math.ceil(Math.log2(m * 4)), F = fft(N), step = N - m, hr = new Float32Array(N), hi = new Float32Array(N), out = new Float32Array(x.length + m); hr.set(answer); F(hr, hi);
    for (let i0 = 0; i0 < x.length; i0 += step) { const re = new Float32Array(N), im = new Float32Array(N); re.set(x.subarray(i0, i0 + step)); F(re, im); for (let k = 0; k < N; k++) { const a = re[k] * hr[k] - im[k] * hi[k]; im[k] = re[k] * hi[k] + im[k] * hr[k]; re[k] = a; } F(im, re); const n = Math.min(N, out.length - i0); for (let i = 0; i < n; i++) out[i0 + i] += re[i] / N * gain; }
    return out;
}
/** Two forces, at the two screws of a comb `apart` m along the middle of a board: what each makes the box give off, Pa 1 m away. `leaves`: shutIn, for a box with its lid down. */
export function sounded([a, b], box, { apart = 0.14, back = 0.55, leaves = null } = {}) { const y = box.deep * back, m = box.wide * 0.47; return [heardThrough(a, box.answer([m - apart / 2, y], { leaves })), heardThrough(b, box.answer([m + apart / 2, y], { leaves }))]; }
