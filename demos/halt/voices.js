// voices.js — the halt's own sounds, made sample by sample (choir.js): the
// car's engine, its wheels on the rail and over its joints, its brakes, doors
// and horn; the crossing's bell; the wires; and rain on tin and slates.
import { random, smooth } from "/lib/nature/noise.js";
import { drift, filtered, level, peaked, white } from "/lib/nature/voices.js";

const TAU = 2 * Math.PI;

/**
 * A slow six-cylinder diesel, `turns` a second, three blows to each: every
 * cylinder its own strength and a little out of its time; the pipe's low notes
 * rung by each blow, the tappets' clatter over them; `load` (0..1) is how hard
 * it pulls, which is how sharp the blows are. (Rough: the pipe only briefly
 * rung, its roar and clatter loud, each blow a little out of its time. Its
 * pipe's notes held, and pulling, it was heard as a mains hum.)
 */
export function engine(sr, seed, { turns = 9, load = 0.1, seconds = 6 } = {}) {
    const rnd = random(seed), rounds = Math.round(seconds * turns / 2) * 2, n = Math.round(rounds / turns * sr), out = new Float32Array(n), hiss = new Float32Array(n);
    const cylinders = Array.from({ length: 6 }, () => [0.75 + 0.5 * rnd(), (rnd() - 0.5) * 0.10]), blows = rounds * 3, gap = n / blows;
    const pipe = [[43, 1, 0.021], [86, 0.8, 0.015], [131, 0.6, 0.0114], [204, 0.5, 0.0078], [318, 0.4, 0.0054], [507, 0.3, 0.0033], [790, 0.2, 0.0021], [1240, 0.12, 0.0012]];
    for (let k = 0; k < blows; k++) {
        const [g, off] = cylinders[k % 6], from = Math.floor((k + off + 0.2 * (rnd() - 0.5)) * gap), a = g * (0.8 + 0.4 * rnd());
        for (const [hz, loud, long] of pipe) {
            const by = hz > 180 ? 0.4 + 0.9 * load : 1, f = hz * (0.985 + 0.03 * rnd());
            for (let i = 0, m = Math.floor(5 * long * sr); i < m; i++) out[(from + i + n) % n] += a * loud * by * Math.sin(TAU * f * i / sr) * Math.exp(-i / (long * sr)) * Math.min(1, i / ((0.0012 + 0.003 * load) * sr));
        }
        // The knock of it burning, hard and dry; and, between, the tappets.
        for (const [at, g2, long] of [[k + off, 0.17 * a * (1 - 0.6 * load), 0.0016], [k + off + 0.06 + 0.04 * rnd(), 0.08 * a, 0.0012], [k + 0.45 + 0.15 * rnd(), 0.06, 0.0009]]) {
            const f = Math.floor(at * gap), hz = 1100 + 1900 * rnd();
            for (let i = 0; i < 6 * long * sr; i++) out[(f + i + n) % n] += 3 * g2 * (0.5 * Math.sin(TAU * hz * i / sr) + 0.5 * (rnd() * 2 - 1)) * Math.exp(-i / (long * sr));
        }
        for (let i = 0, m = Math.floor(gap); i < m; i++) hiss[(from + i + n) % n] += a * Math.exp(-i / (0.3 * gap)) * (rnd() * 2 - 1);
    }
    const breath = filtered(hiss, sr, 'band', 420 + 260 * load, 0.7);
    for (let i = 0; i < n; i++) out[i] += 5 * (0.16 + 0.12 * load) * breath[i];
    return level(filtered(filtered(out, sr, 'low', 5000), sr, 'high', 32), 0.12);
}

/**
 * Wheels rolling: the rail's rumble, pulsed by each wheel's turn, and over it
 * a thin steel hiss and the rail and wheels singing at a few sharp pitches
 * that come and go, at no one speed (it is played the faster the faster they
 * go). (The rumble and hiss alone were heard as wind.)
 */
export function rolling(sr, seed, { seconds = 9, turn = 6 } = {}) {
    const rnd = random(seed), n = Math.round(sr * seconds), low = filtered(filtered(white(n, rnd), sr, 'low', 190), sr, 'high', 40), mid = filtered(white(n, rnd), sr, 'band', 620, 1.1), high = filtered(white(n, rnd), sr, 'band', 2300, 1.4);
    const a = drift(n, sr, rnd, 7), b = drift(n, sr, rnd, 11), out = new Float32Array(n), ring = new Float32Array(n);
    for (const hz of [540, 860, 1310, 2050]) { const x = filtered(white(n, rnd), sr, 'band', hz * (0.97 + 0.06 * rnd()), 30), own = drift(n, sr, rnd, 0.6); for (let i = 0; i < n; i++) ring[i] += x[i] * own(i) ** 2; }
    const sings = level(ring, 1), turns = Math.round(turn * seconds) / seconds;
    for (let i = 0; i < n; i++) {
        const pulse = 0.5 + 0.5 * (0.5 + 0.5 * Math.cos(TAU * turns * i / sr)) ** 3;
        out[i] = 1.5 * low[i] * (0.6 + 0.8 * a(i)) * pulse + 0.34 * mid[i] * (0.5 + b(i)) + 0.10 * high[i] * (0.5 + a(i)) + 0.24 * sings[i];
    }
    return level(out, 0.12);
}

/** A pair of wheels over a joint: two dull blows of steel, each with the track's thud under it; `gap` s between them. */
export function joint(sr, seed, { gap = 0.13 } = {}) {
    const rnd = random(seed), n = Math.round(sr * (gap + 0.4)), out = new Float32Array(n);
    for (const [at, g] of [[0.005, 1], [0.005 + gap, 0.85]]) {
        // (Each is so much iron at once that no note of it is heard: bands of noise, the lower the longer.)
        const from = Math.floor(at * sr);
        for (const [hz, a, long, q] of [[75, 5, 0.050, 1.2], [190, 3.2, 0.030, 1], [460, 1.8, 0.020, 0.9], [1050, 0.8, 0.012, 0.9], [2300, 0.3, 0.008, 1.5]]) {
            const m = Math.floor(6 * long * sr), x = white(m, rnd), y = filtered(x, sr, 'band', hz * (0.92 + 0.16 * rnd()), q);
            for (let i = 0; i < m && from + i < n; i++) out[from + i] += g * a * y[i] * Math.exp(-i / (long * sr)) * Math.min(1, i / (0.001 * sr));
        }
    }
    return peaked(out, 0.7);
}

/** Blocks on the treads: a thin unsteady squeal of a few near notes, in a rub of iron. */
export function brakes(sr, seed, { seconds = 5 } = {}) {
    const rnd = random(seed), n = Math.round(sr * seconds), rub = filtered(white(n, rnd), sr, 'band', 800, 0.7), out = new Float32Array(n), m = drift(n, sr, rnd, 3), q = drift(n, sr, rnd, 14);
    for (const [hz, g] of [[1846, 1], [2310, 0.5], [3702, 0.4], [5120, 0.15]]) {
        const own = drift(n, sr, rnd, 5), w = Math.round(hz * seconds) / seconds;
        let ph = rnd() * TAU;
        // (Its pitch is never sure, but comes round whole with the loop.)
        for (let i = 0; i < n; i++) { ph += TAU * w / sr; out[i] += g * own(i) ** 2 * Math.sin(ph + 0.8 * q(i)) * (0.3 + m(i)); }
    }
    for (let i = 0; i < n; i++) out[i] = 0.7 * out[i] + 0.3 * rub[i] * (0.5 + 0.6 * m(i));
    return level(out, 0.1);
}

/** Air let go of: a broad burst that falls slowly away. (Narrow and quick, it was heard as rain on a tin roof.) */
export function air_out(sr, seed, { seconds = 2, hz = 3000 } = {}) {
    const rnd = random(seed), n = Math.round(sr * seconds), a = filtered(white(n, rnd), sr, 'band', hz, 0.25), out = new Float32Array(n);
    for (let i = 0; i < n; i++) { const t = i / sr; out[i] = a[i] * Math.min(1, t / 0.006) * (Math.exp(-t / (0.5 * seconds)) + 0.25 * Math.exp(-t / (0.06 * seconds))) * smooth(seconds, seconds * 0.8, t); }
    return peaked(out, 0.6);
}

/** A door of the car: the air that works it, the leaf running on its rail, and its stop. */
export function door(sr, seed, shut = false) {
    const rnd = random(seed), long = shut ? 1.9 : 1.5, n = Math.round(sr * (long + 0.5)), out = new Float32Array(n), a = filtered(white(n, rnd), sr, 'band', 3100, 0.5), r = filtered(white(n, rnd), sr, 'band', 420, 1.2);
    for (let i = 0; i < n; i++) {
        const t = i / sr, run = smooth(0.12, 0.4, t) * smooth(long, long - 0.25, t);
        out[i] = 0.30 * a[i] * (Math.exp(-t / 0.12) + 0.35 * run) * Math.min(1, t / 0.005) + 0.9 * r[i] * run;
    }
    const thump = (at, g) => { const from = Math.floor(at * sr); for (const [hz, b, l, q] of [[80, 4, 0.05, 1], [210, 2.4, 0.03, 1], [620, 1.1, 0.014, 1], [1700, 0.4, 0.007, 1]]) { const m = Math.floor(6 * l * sr), y = filtered(white(m, rnd), sr, 'band', hz, q); for (let i = 0; i < m && from + i < n; i++) out[from + i] += 0.5 * g * b * y[i] * Math.exp(-i / (l * sr)) * Math.min(1, i / (0.001 * sr)); } };
    thump(0.03, 0.35);
    thump(long, shut ? 1 : 0.55);
    if (shut) thump(long + 0.09, 0.4);
    return peaked(out, 0.6);
}

/** Its horn: two trumpets a third apart, the low one and then the high. */
export function horn(sr, seed) {
    const rnd = random(seed), n = Math.round(sr * 2.4), out = new Float32Array(n), breath = filtered(white(n, rnd), sr, 'band', 1900, 0.8);
    for (const [hz, from, to] of [[294, 0, 0.64], [349, 0.68, 1.6]]) {
        let ph = 0;
        for (let i = Math.floor(from * sr); i < to * sr + 0.2 * sr && i < n; i++) {
            const t = i / sr - from, long = to - from, env = Math.min(1, t / 0.035) * (t < long ? 1 : Math.exp(-(t - long) / 0.045));
            ph += TAU * hz * (1 - 0.03 * Math.exp(-t / 0.03)) / sr;
            let v = 0;
            for (let k = 1; k <= 14; k++) v += Math.sin(k * ph + 0.3 * k * k) * k ** -0.75 * Math.exp(-(((k * hz - 900) / 1900) ** 2) * 0.6);
            out[i] += env * (0.24 * v + 0.05 * breath[i]);
        }
    }
    return peaked(out, 0.7);
}

/** One stroke of the crossing's bell: a small hard gong under a hood. */
export function ding(sr, seed) {
    const rnd = random(seed), n = Math.round(sr * 0.9), out = new Float32Array(n);
    for (const [hz, g, long] of [[523, 0.25, 0.4], [1046, 0.8, 0.42], [1254, 0.35, 0.3], [1568, 0.4, 0.26], [2113, 0.9, 0.24], [2822, 0.4, 0.14], [3790, 0.4, 0.10], [5230, 0.25, 0.06], [6900, 0.15, 0.03]]) for (const s of [-1, 1]) {
        const f = hz + s * (1.5 + 2 * rnd()), ph = rnd() * TAU;
        for (let i = 0; i < n; i++) out[i] += 0.5 * g * Math.sin(TAU * f * i / sr + ph) * Math.exp(-i / (long * sr)) * Math.min(1, i / (0.0006 * sr));
    }
    for (let i = 0; i < 0.006 * sr; i++) out[i] += 0.5 * (rnd() * 2 - 1) * Math.exp(-i / (0.001 * sr));
    for (let i = 0, m = Math.floor(0.1 * sr); i < m; i++) out[n - 1 - i] *= i / m;
    return peaked(out, 0.6);
}

/** Rain on a roof of tin and slates, heard from beneath it: `drops` a second, each a small drum of its own, none of it bright. */
export function drumming(sr, seed, { seconds = 13, drops = 340, low = 240, high = 1500, long = 0.011 } = {}) {
    const rnd = random(seed), n = Math.round(sr * seconds), out = new Float32Array(n);
    for (let k = 0; k < drops * seconds; k++) {
        const from = Math.floor(rnd() * n), hz = low * (high / low) ** rnd(), g = 0.15 + rnd() ** 4, l = long * (0.5 + rnd()) * (low * 2 / hz) ** 0.35, ph = rnd() < 0.5 ? 0 : Math.PI;
        // (The sheet gives several notes at once that do not agree, the higher the sooner gone, and under them the drop's own slap: one note alone is a plip.)
        for (const [up, a] of [[1, 0.5], [1.51 + 0.2 * rnd(), 0.42], [2.37 + 0.3 * rnd(), 0.3], [3.9 + 0.5 * rnd(), 0.16]]) for (let i = 0, f = hz * up, d = l / up ** 0.7, m = Math.floor(5 * d * sr); i < m; i++) out[(from + i) % n] += g * a * Math.sin(TAU * f * i / sr + ph) * Math.exp(-i / (d * sr)) * Math.min(1, i / (0.0004 * sr));
        for (let i = 0, low_ = 0, m = Math.floor(0.004 * sr); i < m; i++) { low_ += 0.45 * (rnd() * 2 - 1 - low_); out[(from + i) % n] += 0.9 * g * low_ * Math.exp(-i / (0.0009 * sr)); }
    }
    const bed = filtered(white(n, rnd), sr, 'band', 700, 0.5), slow = drift(n, sr, rnd, 2);
    for (let i = 0; i < n; i++) out[i] += 0.16 * bed[i] * (0.7 + 0.6 * slow(i));
    return level(out, 0.1);
}

/** Wind in the wires, heard at the foot of a pole: a few thin notes that come and go. */
export function wires(sr, seed, { seconds = 19 } = {}) {
    const rnd = random(seed), n = Math.round(sr * seconds), out = new Float32Array(n), noise = white(n, rnd);
    for (const hz of [196, 262, 349, 415, 587]) { const a = filtered(noise, sr, 'band', hz * (0.98 + 0.04 * rnd()), 45), own = drift(n, sr, rnd, 0.45); for (let i = 0; i < n; i++) out[i] += 3 * a[i] * own(i) ** 2; }
    return level(out, 0.08);
}

/** The station clock: a soft dry step, and the works behind it. */
export function step(sr, seed) {
    const rnd = random(seed), n = Math.round(sr * 0.2), out = new Float32Array(n), pitch = 0.95 + 0.1 * rnd();
    for (const [at, g] of [[0.002, 0.5], [0.014, 1]]) for (const [hz, a, l] of [[410, 1, 0.006], [1130, 0.6, 0.004], [2300, 0.35, 0.002]]) for (let i = 0, from = Math.floor(at * sr); i < 6 * l * sr; i++) out[from + i] += g * a * Math.sin(TAU * hz * pitch * i / sr) * Math.exp(-i / (l * sr));
    return peaked(out, 0.5);
}

/** A lamp's hum at its post. */
export function lamp_hum(sr, seed, { seconds = 4 } = {}) {
    const rnd = random(seed), n = Math.round(sr * seconds), out = new Float32Array(n), own = drift(n, sr, rnd, 1.5);
    for (const [k, g] of [[2, 1], [4, 0.5], [6, 0.35], [8, 0.12], [12, 0.12]]) for (let i = 0; i < n; i++) out[i] += g * Math.sin(TAU * 50 * k * i / sr + k) * (0.85 + 0.2 * own(i));
    return level(out, 0.06);
}
