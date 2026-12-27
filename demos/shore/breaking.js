// breaking.js — a sea's own voices, sample by sample, beside those of voices.js: a wave that falls, once; the
// foam it leaves on the sand; and the open space of a cove.
import { random } from "/lib/nature/noise.js";
import { drift, filtered, level, white } from "/lib/nature/voices.js";

/**
 * A length of a wave falling, once: a front-loaded plunge and wet slap along
 * `spread` s, chunky gliding liquid sloshes in the midrange, a rising
 * micro-bubble boil that blooms after the hit, and an incoherent rolling bore.
 * `big` 0..1 is how heavy it is.
 */
export function fall(sr, seed, { big = 0.6, spread = 0.35, seconds = 4.5 } = {}) {
    const rnd = random(seed), n = Math.round(sr * seconds), out = new Float32Array(n);
    const rmsOf = (a) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * a[i]; return Math.sqrt(s / a.length) || 1; };

    // One noise-excited, time-varying TPT 2-pole SVF burst added into `dst`:
    // moderate Q (2..5.5) with a frequency glide sounds liquid rather than windy (Q<1) or drain-like (Q>8).
    const grain = (dst, from, len, f0, f1, q, amp, skew = 0.22) => {
        const end = Math.min(n, from + len);
        if (from >= n || end <= from) return;
        let ic1 = 0, ic2 = 0, a1 = 0, a2 = 0, a3 = 0, norm = 0;
        const rise = Math.max(4, Math.floor(len * skew)), fallLen = Math.max(4, len - rise);
        for (let i = from, m = 0; i < end; i++, m++) {
            if ((m & 15) === 0) {
                const u = m / len, hz = Math.min(0.42 * sr, Math.max(32, f0 * (f1 / f0) ** u));
                const g = Math.tan(Math.PI * hz / sr), k = 1 / q;
                a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2;
                norm = 1 / Math.sqrt(Math.max(1e-5, g * q)); // unit RMS across hz and q
            }
            const env = m < rise ? Math.sin(0.5 * Math.PI * m / rise) : (1 - (m - rise) / fallLen) ** 1.8;
            const x = rnd() * 2 - 1, v3 = x - ic2, v1 = a1 * ic1 + a2 * v3, v2 = ic2 + a2 * ic1 + a3 * v3;
            ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2;
            dst[i] += amp * env * v1 * norm;
        }
    };

    // Front-loaded peeling collapses: one hard primary plunge right near the start,
    // plus 3..6 irregular secondary collapses as adjacent lengths of lip slam down.
    const t0 = 0.03 + 0.04 * rnd();
    const hits = [[t0, 1.0]];
    const extra = 3 + Math.floor(4 * rnd());
    for (let h = 0; h < extra; h++) {
        const at = t0 + spread * (0.12 + 1.5 * rnd() ** 1.35);
        const hard = (h === 0 && rnd() < 0.45 ? 0.65 : 0.22) + 0.55 * rnd() ** 1.7;
        if (at < seconds - 0.7) hits.push([at, hard]);
    }
    hits.sort((a, b) => a[0] - b[0]);

    // 1. Plunge thud (trapped air compression, 42..140 Hz sagging downward) + wet lip slap (250..2600 Hz).
    const impact = new Float32Array(n);
    for (const [at, hard] of hits) {
        const from = Math.floor(at * sr);
        // Heavy low thump: fast asymmetric attack, downward pitch sag, damped (Q ~ 1.6..2.2).
        const fLow = (105 - 42 * big) * (0.82 + 0.36 * rnd());
        grain(impact, from, Math.floor(sr * (0.24 + 0.32 * big) * (0.8 + 0.4 * rnd())), fLow, fLow * 0.58, 1.6 + 0.6 * rnd(), hard * (0.9 + 0.9 * big), 0.08);
        // Wet slap on water: 3..4 tightly clustered mid-Q downward-gliding splash sheets.
        for (let s = 0; s < 4; s++) {
            const delay = Math.floor(sr * (0.004 + 0.045 * rnd() ** 1.4));
            const fSlap = 280 * (9 ** rnd());
            grain(impact, from + delay, Math.floor(sr * (0.03 + 0.065 * rnd())), fSlap, fSlap * (0.62 + 0.25 * rnd()), 2.2 + 1.3 * rnd(), hard * (0.35 + 0.45 * rnd()), 0.14);
        }
    }

    // 2. Chunky liquid sloshes & curtains (160..2800 Hz, 20..85 ms, Q 2.0..4.2, gliding +/- 35%).
    // Dense enough to stay Gaussian in waveform (kurtosis ~ 3) while churning wetly in narrow bands.
    const slosh = new Float32Array(n);
    const nSlosh = Math.round((420 + 260 * big) * (seconds / 4.5));
    const totalHard = hits.reduce((s, [, h]) => s + h, 0);
    const pickHit = () => { let p = rnd() * totalHard; for (const h of hits) if ((p -= h[1]) <= 0) return h; return hits[0]; };
    for (let k = 0; k < nSlosh; k++) {
        const [at, hard] = pickHit();
        const age = -Math.log(1 - rnd() * 0.98) * (0.45 + 0.55 * big);
        const t = at + 0.015 + age;
        if (t >= seconds - 0.15) continue;
        const f0 = (160 + 40 * (1 - big)) * ((2600 / 180) ** (rnd() ** 1.15));
        const glide = rnd() < 0.55 ? 0.65 + 0.25 * rnd() : 1.12 + 0.32 * rnd(); // falling curtains & rising plumes
        const len = Math.floor(sr * (0.02 + 0.065 * rnd() ** 1.4));
        const decay = Math.exp(-age / (0.85 + 0.9 * big));
        grain(slosh, Math.floor(t * sr), len, f0, f0 * glide, 2.0 + 2.2 * rnd(), hard * decay * (0.4 + 0.8 * rnd() ** 1.5), 0.2);
    }

    // 3. Entrained micro-bubble boil & frothy bloom (750..6500 Hz, 5..18 ms, Q 3.2..5.2, gliding UP).
    // Peaks AFTER the plunge as plunged air rises and breaks into surface froth.
    const boil = new Float32Array(n);
    const nBoil = Math.round((1500 + 900 * big) * (seconds / 4.5));
    for (let k = 0; k < nBoil; k++) {
        const [at, hard] = pickHit();
        // Gamma-like delay (sum of two exponentials): sparse at t=0, blooms 0.2..1.0 s after impact.
        const age = (-Math.log(1 - rnd() * 0.98) - Math.log(1 - rnd() * 0.98)) * (0.38 + 0.28 * big);
        const t = at + 0.06 + age;
        if (t >= seconds - 0.1) continue;
        const f0 = 750 * ((6200 / 750) ** (rnd() ** 1.05));
        const len = Math.floor(sr * (0.005 + 0.013 * rnd() ** 1.4));
        const decay = Math.exp(-age / (1.1 + 1.1 * big));
        grain(boil, Math.floor(t * sr), len, f0, f0 * (1.08 + 0.24 * rnd()), 3.2 + 2.0 * rnd(), hard * decay * (0.3 + 0.7 * rnd() ** 1.3), 0.18);
    }

    // 4. Soft incoherent rolling bore bed (6 bands, NO shared 9/28 Hz wind-flutter AM).
    // Low bands track the plunge; mid-high bands add a delayed frothy bloom so highs do not die first.
    const bore = new Float32Array(n), BANDS = 6, low = 55 - 15 * big, high = 7200;
    for (let b = 0; b < BANDS; b++) {
        const u = b / (BANDS - 1), hz = low * (high / low) ** u * (0.92 + 0.16 * rnd());
        const band = level(filtered(white(n, rnd), sr, 'band', hz, 0.9), 1);
        const move = drift(n, sr, rnd, 1.4 + 3.2 * u); // independent slow motion per band
        const tilt = 10 ** ((-(11 - 3 * big) * u * 1.9 + (u < 0.25 ? 2.5 * big - 3 : 0)) / 20);
        const dies = (0.75 + 1.15 * big) * (0.85 + 0.35 * u);
        const comes = 0.012 + 0.045 * (1 - u);
        const env = new Float32Array(n);
        for (const [at, hard] of hits) {
            const from = Math.floor(at * sr), mine = dies * (0.75 + 0.5 * rnd());
            const bloomLag = u > 0.35 ? 0.35 + 0.65 * u : 0; // delayed frothy bore in mids/highs
            for (let i = from; i < n; i++) {
                const t = (i - from) / sr;
                let e = (1 - Math.exp(-t / comes)) * Math.exp(-t / mine);
                if (bloomLag > 0) {
                    const tb = t / bloomLag;
                    e += 0.55 * u * tb * Math.exp(1 - tb); // rises after plunge, then rolls on
                }
                env[i] += hard * e;
            }
        }
        for (let i = 0; i < n; i++) bore[i] += tilt * band[i] * env[i] * (0.65 + 0.7 * move(i));
    }

    // Mix layers by RMS so balance stays steady across seeds and `big`.
    const rImp = rmsOf(impact), rSlosh = rmsOf(slosh), rBoil = rmsOf(boil), rBore = rmsOf(bore);
    const wImp = (0.55 + 0.55 * big) / rImp;
    const wSlosh = (0.85 + 0.15 * big) / rSlosh;
    const wBoil = (0.52 + 0.22 * (1 - big)) / rBoil;
    const wBore = (0.62 + 0.18 * big) / rBore;
    for (let i = 0; i < n; i++) out[i] = wImp * impact[i] + wSlosh * slosh[i] + wBoil * boil[i] + wBore * bore[i];

    // Click-free edges and peak scaling (matches original fall()).
    const lead = Math.round(0.004 * sr), ends = Math.round(0.75 * sr);
    for (let i = 0; i < lead; i++) out[i] *= i / lead;
    for (let i = 0; i < ends; i++) out[n - 1 - i] *= (i / ends) ** 2;
    let most = 0;
    for (const v of out) most = Math.max(most, Math.abs(v));
    for (let i = 0; i < n; i++) out[i] *= 0.7 / (most || 1);
    return out;
}

/** Foam left on wet sand: single bubbles bursting, each a tick of its own height, here a patch of them and there hardly any. */
export function seethe(sr, seed, { seconds = 17, ticks = 900 } = {}) {
    const rnd = random(seed), n = Math.round(sr * seconds), out = new Float32Array(n), PATCHES = 5;
    for (let p = 0; p < PATCHES; p++) {
        const thick = drift(n, sr, rnd, 1.1 + 1.5 * rnd()), near = 0.3 + 0.7 * rnd();
        for (let t = 0; t < seconds; t -= Math.log(1 - rnd()) / (ticks / PATCHES)) {
            const at = Math.floor(t * sr);
            if (rnd() > thick(at % n) ** 1.6) continue;
            // (A breath of noise and no note: one that rings is heard as a drain.)
            const dies = (0.1 + 0.5 * rnd() ** 2) / 1000 * sr, loud = near * Math.min(5, (1 - rnd()) ** -0.4), len = Math.ceil(dies * 5), dull = 0.35 + 0.6 * rnd();
            let a = 0, was = 0;
            for (let i = 0; i < len; i++) { a += dull * ((rnd() * 2 - 1) - a); out[(at + i) % n] += loud * (a - was) * Math.exp(-i / dies); was = a; }
        }
    }
    return level(out, 0.1);
}

/** The space of a cove (an echo to convolve with, two channels): no wall sends anything back at once; sand, water and far rock do, dark and from all about. */
export function cove(sr, seed, { seconds = 1.9 } = {}) {
    const n = Math.round(sr * seconds), out = new Float32Array(2 * n);
    for (const ear of [0, 1]) {
        const rnd = random(seed + 11 * ear);
        let a = 0, b = 0;
        for (let i = Math.round(0.018 * sr); i < n; i++) {
            const t = i / sr, k = 0.07 + 0.4 * Math.exp(-t * 4);
            a += k * ((rnd() * 2 - 1) - a); b += k * (a - b);
            out[2 * i + ear] = b * (1 - Math.exp(-(t - 0.018) / 0.06)) * Math.exp(-t * 3.4) / Math.sqrt(k);
        }
    }
    let sum = 0; for (const v of out) sum += v * v;
    for (let i = 0; i < 2 * n; i++) out[i] /= Math.sqrt(sum / 2);
    return out;
}
