// voices.js — the clockroom's own sounds but its clocks' works (lib/clockwork/sounds.js),
// made sample by sample (choir.js): a bell, a cuckoo's two pipes, the room's
// wood giving, the stove, the cat, the rain on the glass, the lane, and how the
// room answers.
import { random, smooth } from "/lib/nature/noise.js";
import { filtered, level, peaked } from "/lib/nature/voices.js";

const TAU = 2 * Math.PI;

/** A hammer on something that rings: its partials [ratio, how loud, how long (s)] over `hz`, each beating with its twin. */
function struck(sr, seed, hz, partials, seconds, knock) {
    const rnd = random(seed), n = Math.round(sr * seconds), out = new Float32Array(n);
    for (const [ratio, g, long] of partials) {
        const f = hz * ratio;
        if (f > sr * 0.45) continue;
        for (const s of [-1, 1]) {
            const w = TAU * (f + s * (0.25 + 0.5 * rnd())) / sr, ph = rnd() * TAU, a = g * (s > 0 ? 0.6 : 0.4);
            for (let i = 0; i < n; i++) out[i] += a * Math.sin(w * i + ph) * Math.exp(-i / (long * sr)) * Math.min(1, i / (0.0012 * sr));
        }
    }
    for (let i = 0; i < 0.012 * sr; i++) out[i] += knock * (rnd() * 2 - 1) * Math.exp(-i / (0.0018 * sr));
    const fade = Math.floor(0.2 * sr);
    for (let i = 0; i < fade; i++) out[n - 1 - i] *= i / fade;
    return peaked(out, 0.7);
}

/**
 * The long case clock's bell: a small cast dome on a stalk, its partials a
 * dome's and not a church bell's (whose hum and tierce made it a gong), a
 * light hammer on it.
 */
export const bell = (sr, seed) => struck(sr, seed, 900, [[1, 1, 1.8], [2.76, 0.5, 1.0], [5.4, 0.3, 0.5], [8.93, 0.2, 0.3]], 4, 0.15);

/** Cuckoo: two wooden pipes, a third apart, each blown by a small bellows that falls shut. */
export function cuckoo(sr, seed) {
    const rnd = random(seed), n = Math.round(sr * 1.05), out = new Float32Array(n), breath = new Float32Array(n);
    for (const [at, long, hz] of [[0.02, 0.24, 665], [0.40, 0.36, 528]]) {
        let ph = 0;
        for (let i = 0, m = Math.floor(long * sr), from = Math.floor(at * sr); i < m; i++) {
            const u = i / m, env = smooth(0, 0.12, u) * smooth(1, 0.72, u);
            ph += TAU * hz * (1 - 0.018 * u + 0.012 * (1 - smooth(0, 0.1, u))) / sr;
            out[from + i] += env * (Math.sin(ph) + 0.10 * Math.sin(2 * ph + 0.4) + 0.16 * Math.sin(3 * ph + 1) + 0.04 * Math.sin(5 * ph));
            breath[from + i] += (rnd() * 2 - 1) * env * (0.5 + Math.exp(-u * 25));
        }
        // (The bellows' lid lands.)
        const shut = Math.floor((at + long + 0.015) * sr);
        for (let i = 0; i < 0.04 * sr && shut + i < n; i++) out[shut + i] += 0.12 * Math.sin(TAU * 240 * i / sr) * Math.exp(-i / (0.007 * sr));
    }
    const air = filtered(breath, sr, 'band', 1500, 0.8);
    for (let i = 0; i < n; i++) out[i] += 0.14 * air[i];
    return peaked(out, 0.6);
}

/**
 * A small stir of the room's own: wood that gives as the air cools, by stick
 * and slip, grain catching and letting go some 40 times a second and quicker
 * to 120 as it goes, a little slower again at its end, each slip ringing the
 * board's low modes. (Slips 30 a second and fewer were heard as a helicopter's
 * beat; a short one, ringing higher, as a cat purring.)
 */
export function creak(sr, seed, { long = 1.5 } = {}) {
    const rnd = random(seed), n = Math.round(sr * (long + 0.2)), slips = new Float32Array(n), out = new Float32Array(n);
    for (let t = 0.01; t < long;) {
        const u = t / long, rate = (40 + 80 * Math.sin(0.5 * Math.PI * Math.min(1, u / 0.7))) * (1 - Math.max(0, u - 0.7));
        slips[Math.floor(t * sr)] += Math.sin(Math.PI * u) ** 0.5 * (0.6 + 0.8 * rnd());
        t += (1 / rate) * (1 + 0.25 * (rnd() - 0.5));
    }
    for (const [hz, tau, g] of [[260, 0.006, 1], [640, 0.003, 0.5], [1400, 0.0015, 0.2]]) {
        const r = Math.exp(-1 / (tau * sr)), c = 2 * r * Math.cos(TAU * hz / sr);
        let y1 = 0, y2 = 0;
        for (let i = 0; i < n; i++) { const y = slips[i] + c * y1 - r * r * y2; y2 = y1; y1 = y; out[i] += g * y; }
    }
    return peaked(filtered(out, sr, 'low', 3500), 0.5);
}

/**
 * The stovepipe giving as it warms or cools: its sheet steel slips at a seam
 * and the pipe rings. A pipe of 0.6 mm steel 11 cm across rings round its
 * girth, its n-th way at n(n^2 - 1)/sqrt(n^2 + 1) times 47 Hz (354, 678, 1100,
 * 1600 Hz and on), each a little higher again for the ways it bends along
 * it; its seams and collars stop it in some tens of cycles. (Let ring a few
 * hundred it was a doorbell.)
 */
export function ping(sr, seed) {
    const rnd = random(seed), n = Math.round(sr * 0.7), out = new Float32Array(n), slip = 0.4 + 0.6 * rnd();
    for (let k = 3; k <= 14; k++) {
        for (const along of [1, 1.08 + 0.05 * rnd(), 1.3 + 0.1 * rnd()]) {
            const hz = 47 * k * (k * k - 1) / Math.sqrt(k * k + 1) * along * (0.97 + 0.06 * rnd());
            if (hz > 0.42 * sr) continue;
            const g = (0.3 + rnd()) / along ** 2 / (1 + (hz * 0.0001 / slip) ** 2) * (rnd() < 0.5 ? -1 : 1), long = (20 + 30 * rnd()) / (Math.PI * hz), w = TAU * hz / sr;
            for (let i = 0, m = Math.min(n, Math.floor(6 * long * sr)); i < m; i++) out[i] += g * Math.sin(w * i) * Math.exp(-i / (long * sr));
        }
    }
    let low = 0;
    for (let i = 0, m = Math.floor(0.002 * sr); i < m; i++) { low += 0.5 * ((rnd() * 2 - 1) - low); out[i] += 0.4 * low * Math.exp(-i / (0.0003 * sr)); }
    // (Its lowest ways, heard, a lone falling tone, made it a drop of water.)
    return peaked(filtered(filtered(out, sr, 'high', 900), sr, 'high', 900), 0.8);
}

/**
 * The room's answer, to each ear (left and right, interleaved): walls a step
 * or two away, much wood and cloth, gone in a third of a second. Each wall's
 * first answer comes from one side, to the nearer ear first and louder; what
 * follows comes from everywhere, so the two ears hear it each their own.
 */
export function chamber(sr, seed) {
    const n = Math.round(sr * 0.7), out = new Float32Array(2 * n);
    // [ms, how loud, from which side (-1 left, 1 right)].
    for (const [ms, g, side] of [[4.1, 0.6, 0], [6.7, -0.5, -1], [9.8, 0.42, 1], [12.9, 0.36, 0], [15.2, -0.32, 1], [19.7, 0.26, -1], [24.3, 0.2, 0.5]]) {
        for (const [ear, to] of [[0, -1], [1, 1]]) {
            const near = side * to, at = Math.floor((ms + (near < 0 ? 0.3 * -near : 0)) / 1000 * sr);
            out[2 * at + ear] += g * (1 + 0.35 * near);
        }
    }
    for (const ear of [0, 1]) {
        const rnd = random(seed + 7 * ear);
        let dull = 0;
        for (let i = Math.floor(0.008 * sr); i < n; i++) {
            const t = i / sr, k = 0.12 + 0.6 * Math.exp(-t * 9);
            dull += k * ((rnd() * 2 - 1) - dull);
            out[2 * i + ear] += 0.16 * dull * Math.exp(-t / 0.075);
        }
    }
    let sum = 0;
    for (const v of out) sum += v * v;
    for (let i = 0; i < 2 * n; i++) out[i] /= Math.sqrt(sum / 2);
    return out;
}

/**
 * Rain on the window, heard from within: `drops` a second, each a soft tap on
 * a small pane held in putty, which answers low and shortly with a few notes
 * of its own; the most of them faint.
 */
export function taps(sr, seed, { seconds = 13, drops = 34 } = {}) {
    const rnd = random(seed), n = Math.round(sr * seconds), out = new Float32Array(n);
    const panes = Array.from({ length: 9 }, () => { const hz = 210 + 170 * rnd(); return [1, 1.83, 2.61, 3.9, 5.7].map((r, i) => [hz * r * (0.97 + 0.06 * rnd()), 1 / (1 + 0.4 * i), 0.0065 / (1 + 0.45 * i)]); });
    for (let k = 0; k < drops * seconds; k++) {
        const from = Math.floor(rnd() * n), loud = 0.12 + rnd() ** 5, soft = 0.0005 + 0.0007 * rnd();
        for (const [hz, g, long] of panes[Math.floor(rnd() * panes.length)]) {
            const w = TAU * hz / sr, gain = loud * g * (0.5 + rnd()), m = Math.floor(5 * long * sr);
            for (let i = 0; i < m; i++) out[(from + i) % n] += gain * Math.sin(w * i) * Math.exp(-i / (long * sr)) * Math.min(1, i / (soft * sr));
        }
        // (And the little splash of it.)
        let low = 0;
        for (let i = 0, m = Math.floor(0.006 * sr); i < m; i++) { low += 0.35 * ((rnd() * 2 - 1) - low); out[(from + i) % n] += 1.3 * loud * low * Math.exp(-4 * i / m); }
    }
    return level(filtered(out, sr, 'low', 5200), 0.08);
}

/**
 * A cat's purr, heard close: its larynx shuts some 23 times a second, and
 * each time air is forced rough through it for most of the beat, which rings
 * its throat (120 Hz) and chest (400 Hz). A little quicker breathing in, and
 * swelling from nothing and back with each breath. (Clean thuds were heard
 * as a motorcycle; a rush of breath between the beats as static.)
 */
export function purr(sr, seed, { breaths = 5, seconds = 2.4, rate = 23 } = {}) {
    const rnd = random(seed), n = Math.round(sr * breaths * seconds), push = new Float32Array(n), out = new Float32Array(n);
    const swell = (t) => { const k = (t / seconds) % 1, inward = 0.45, s = k < inward ? k / inward : (k - inward) / (1 - inward); return Math.sin(Math.PI * s) ** 0.7; };
    for (let at = 0; at < n;) {
        const t = at / sr, going = ((t / seconds) % 1) < 0.45;
        const beat = Math.round(sr / (rate * (going ? 1.05 : 0.95) * (1 + 0.08 * (rnd() - 0.5)))), loud = swell(t) * (0.8 + 0.4 * rnd()), w = Math.round(0.6 * beat);
        for (let j = 0; j < w && at + j < n; j++) push[at + j] = loud * (rnd() * 2 - 1) * Math.sin(Math.PI * j / w);
        at += beat;
    }
    // Each ring a two-pole resonator on the push.
    for (const [hz, tau, gain] of [[120, 0.02, 1], [400, 0.008, 0.6]]) {
        const r = Math.exp(-1 / (tau * sr)), c = 2 * r * Math.cos(TAU * hz / sr);
        let y1 = 0, y2 = 0;
        for (let i = 0; i < n; i++) { const y = push[i] + c * y1 - r * r * y2; y2 = y1; y1 = y; out[i] += gain * y; }
    }
    return level(out, 0.1);
}

/** A kettle kept just off the boil: small bubbles that shut again before they are up, close on each other's heels, and its lid's faint tremble. */
export function simmer(sr, seed, { seconds = 14, bubbles = 420 } = {}) {
    const rnd = random(seed), n = Math.round(sr * seconds), out = new Float32Array(n), hiss = new Float32Array(n);
    for (let k = 0; k < bubbles * seconds; k++) {
        const from = Math.floor(rnd() * n), hz = 900 + 3200 * rnd() ** 2, w = TAU * hz / sr, tail = 1.4 / hz, loud = 0.15 + rnd() ** 4;
        for (let i = 0, m = Math.floor(5 * tail * sr); i < m; i++) out[(from + i) % n] += loud * Math.sin(w * i * (1 + 0.15 * i / m)) * Math.exp(-i / (tail * sr));
    }
    for (let i = 0; i < n; i++) hiss[i] = (rnd() * 2 - 1) * (1 + 0.4 * Math.sin(TAU * 3 * i / n) + 0.25 * Math.sin(TAU * 7 * i / n + 2));
    const body = level(filtered(filtered(hiss, sr, 'high', 300), sr, 'low', 1500), 1), top = level(out, 1);
    return level(top.map((v, i) => v + 0.8 * body[i]), 0.08);
}

/** The lane through the glass: a low breath of air and town, nothing in it one could name. */
export function lane(sr, seed, { seconds = 21 } = {}) {
    const rnd = random(seed), n = Math.round(sr * seconds), out = new Float32Array(n);
    let a = 0, b = 0;
    for (let i = 0; i < n; i++) { a += 0.03 * ((rnd() * 2 - 1) - a); b += 0.02 * (a - b); out[i] = b; }
    const swell = (i) => 1 + 0.35 * Math.sin(TAU * 2 * i / n + 1) + 0.25 * Math.sin(TAU * 5 * i / n);
    for (let i = 0; i < n; i++) out[i] *= swell(i);
    // (Joined end to end over its first second.)
    const m = Math.floor(sr);
    for (let i = 0; i < m; i++) { const t = i / m; out[i] = out[i] * Math.sqrt(t) + out[n - m + i] * Math.sqrt(1 - t); }
    return level(filtered(out.slice(0, n - m), sr, 'high', 110), 0.1);
}
