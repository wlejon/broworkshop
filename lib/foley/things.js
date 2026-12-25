// things.js — the sounds of things handled: a step on grass, a match, a page, a chair that gives, glass that breaks.
//
//   import { step, match, page, creak, shatter } from '/lib/foley/things.js';
//   addTo(track, step({ on: 'grass', heavy: 0.8, seed: s.to }), s.to * RATE - step.lands, 0.3);
//   addTo(track, match({ burns: 1.4 }), 12 * RATE, 0.4);
//
// As foley.js: mono Float32Arrays, 48 kHz, peak about 1 at their loudest, the same for the same `seed`. What is
// touched is made of what touches it: many small slips and knocks, each with its own time, and
// what rings of the thing itself. None is a noise turned up and down.
import { band } from '/lib/foley/foley.js';
import { RATE } from '/lib/sing/voice.js';

const TAU = 2 * Math.PI, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const dice = (seed) => { let s = (Math.imul(Math.round(seed * 1000) ^ 0x2f6b51c3, 48271) >>> 0) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; };
const blank = (seconds) => new Float32Array(Math.max(1, Math.round(seconds * RATE)));
const level = (out, to) => { let p = 1e-9; for (const v of out) p = Math.max(p, Math.abs(v)); for (let i = 0; i < out.length; i++) out[i] *= to / p; return out; };
const close = (out, ms = 8) => { const n = Math.round(ms * RATE / 1000); for (let i = 0; i < n && i < out.length; i++) out[out.length - 1 - i] *= i / n; return out; };
/** One tone that dies: `long` s to a third, `fall` how much it drops on its way. */
function ring(out, at, hz, long, g, { fall = 0, rise = 0.0004, phase = 0 } = {}) { const i0 = Math.round(at * RATE); let p = phase; for (let i = Math.max(0, i0), j = i - i0; i < out.length && j < long * 7 * RATE; i++, j++) { const t = j / RATE; p += TAU * hz * (1 - fall * (1 - Math.exp(-t / long))) / RATE; out[i] += g * Math.sin(p) * Math.exp(-t / long) * Math.min(1, t / rise); } }
/** Grains: `count` short bits of noise, each its own height, over `from` to `to` s, as thick as `thick(u)`. */
function grains(out, rnd, { count, from, to, low, high, long = 0.002, thick = () => 1, g = 1 }) {
    for (let k = 0; k < count; k++) {
        const u = rnd(); if (rnd() > thick(u)) continue; const hz = low * (high / low) ** rnd(), l = long * (0.5 + rnd()), a = g * (0.2 + 0.8 * rnd() ** 2.5), i0 = Math.round((from + (to - from) * u) * RATE), p = rnd() * TAU, w = 0.5 * rnd();
        for (let i = i0, j = 0; i < out.length && j < l * 5 * RATE; i++, j++) { const t = j / RATE; out[i] += a * Math.sin(TAU * hz * t * (1 + w * t / l * 0.1) + p) * Math.exp(-t / l) * Math.min(1, j / 6); }
    }
}
/** Air pushed: noise through a band that moves, `shape(u)` how much, `hz(u)` where. */
function air(out, rnd, { from = 0, to, hz, width = 1, shape, g = 1 }) {
    let lo = 0, bd = 0; const a = Math.round(from * RATE), n = Math.round((to - from) * RATE);
    for (let i = 0; i < n && a + i < out.length; i++) { const u = i / n, f = 2 * Math.sin(Math.PI * Math.min(0.24, hz(u) / RATE)); const x = rnd() * 2 - 1; lo += f * bd; const hi = x - lo - width * bd; bd += f * hi; out[a + i] += g * bd * shape(u); }
}

/** A foot put down. `on` 'grass', 'path' (earth and grit) or 'boards'; `heavy` 0 to 1; `soft` 1 a slipper, 0 a boot. It lands `step.lands` samples in. */
export function step({ on = 'grass', heavy = 0.5, soft = 0.5, hard = 0.7, seed = 1 } = {}) {
    const rnd = dice(seed), out = blank(0.42), roll = 0.05 + 0.05 * heavy, at = 0.03;
    // The weight of it: a dull drop, lower the heavier.
    ring(out, at, (92 - 34 * heavy) * (0.95 + 0.1 * rnd()), 0.028 + 0.02 * heavy, (0.35 + 0.5 * heavy) * (0.4 + 0.6 * hard), { fall: 0.35, rise: 0.004 + 0.004 * soft });
    const body = blank(0.42);
    if (on === 'grass') { grains(body, rnd, { count: 260, from: 0.008, to: at + roll + 0.13, low: 1500, high: 7800, long: 0.0016, thick: (u) => 0.15 + 0.85 * Math.exp(-(((u - 0.3) / 0.22) ** 2)) }); air(body, rnd, { from: 0.01, to: 0.24, hz: (u) => 2600 - 900 * u, shape: (u) => 0.05 * Math.sin(Math.PI * u) ** 2 }); }
    else if (on === 'path') { grains(body, rnd, { count: 190, from: at - 0.006, to: at + roll + 0.10, low: 700, high: 5200, long: 0.0024, thick: (u) => Math.exp(-u * 3.2) + 0.5 * Math.exp(-(((u - 0.5) / 0.12) ** 2)) }); }
    else if (on === 'boards') { for (const [hz, long, g] of [[176, 0.05, 1], [342, 0.03, 0.6], [611, 0.018, 0.35]]) { ring(body, at, hz * (0.94 + 0.12 * rnd()), long, g); ring(body, at + roll, hz * 1.06, long * 0.7, g * 0.45); } }
    else throw new Error(`no step on '${on}': grass, path, boards`);
    level(body, (on === 'boards' ? 0.7 : 0.34) * (0.35 + 0.65 * hard) * (1 - 0.45 * soft));
    // The sole itself, taken up again.
    for (let i = 0; i < out.length; i++) out[i] += body[i]; if (soft < 0.5) grains(out, rnd, { count: 14, from: at + roll, to: at + roll + 0.05, low: 300, high: 900, long: 0.004, g: 0.05 });
    return close(out, 30);
}
step.lands = Math.round(0.034 * RATE);

/** Cloth on cloth, or a paw in a pocket. `coarse` 0 silk to 1 a duffel coat. */
export function rustle({ seconds = 0.5, coarse = 0.6, seed = 1 } = {}) {
    const rnd = dice(seed), out = blank(seconds + 0.05), a = 0.25 + 0.2 * rnd(), b = 0.62 + 0.2 * rnd(), low = 2400 - 1500 * coarse;
    const push = (u) => Math.exp(-(((u - a) / 0.14) ** 2)) + 0.7 * Math.exp(-(((u - b) / 0.12) ** 2));
    air(out, rnd, { to: seconds, hz: (u) => low * (1 + 0.5 * push(u)), width: 1.3, shape: (u) => push(u) * 0.6 }); grains(out, rnd, { count: 240 * seconds * (0.6 + coarse), from: 0, to: seconds, low: low * 0.8, high: low * 3.2, long: 0.003, thick: push, g: 0.22 });
    return level(close(out, 30), 0.7);
}

/** A page turned: it is lifted, bends with a snap or two, goes over in the air and lies down. `big` 1 a book's, 3 a chart's. */
export function page({ big = 1, seconds = 0.5 + 0.12 * big, seed = 1 } = {}) {
    const rnd = dice(seed), out = blank(seconds + 0.12);
    grains(out, rnd, { count: 60 * big, from: 0, to: seconds * 0.35, low: 2200, high: 9000, long: 0.0011, g: 0.35 });
    air(out, rnd, { from: seconds * 0.12, to: seconds * 0.95, hz: (u) => 1100 + 2600 * Math.sin(Math.PI * u) ** 1.5, width: 0.9, shape: (u) => 0.5 * Math.sin(Math.PI * u) ** 1.6 });
    // Stiff paper gives in steps, each a small drum of its own.
    for (let k = 0, m = 2 + Math.round(3 * big * rnd() + big); k < m; k++) { const t = seconds * (0.1 + 0.6 * rnd()); for (let j = 0; j < 3; j++) ring(out, t + 0.001 * j, (900 + 2600 * rnd()) / big ** 0.4, 0.0032, 0.35 * rnd() + 0.1, { rise: 0.0002 }); }
    const lie = blank(0.1); air(lie, rnd, { to: 0.07, hz: () => 700 / big ** 0.3, width: 1.2, shape: (u) => Math.exp(-u * 5) * Math.min(1, u * 14) }); for (let i = 0, a = Math.round(seconds * 0.93 * RATE); i < lie.length && a + i < out.length; i++) out[a + i] += lie[i] * 0.7;
    return level(close(out, 12), 0.8);
}

/** A book shut: the pages' breath goes out, and the boards come together. */
export function shut({ hard = 0.6, seed = 1 } = {}) {
    const rnd = dice(seed), out = blank(0.42); air(out, rnd, { to: 0.075, hz: (u) => 900 + 1400 * u, width: 1.1, shape: (u) => 0.35 * u ** 2 });
    for (const [hz, long, g] of [[118, 0.035, 1], [236, 0.022, 0.6], [455, 0.012, 0.4], [1240, 0.005, 0.3]]) ring(out, 0.075, hz * (0.95 + 0.1 * rnd()), long, g * (hz > 300 ? hard : 1), { rise: 0.0012 }); air(out, rnd, { from: 0.075, to: 0.2, hz: () => 620, width: 1.2, shape: (u) => 0.5 * Math.exp(-u * 7) });
    return level(close(out, 30), 0.4 + 0.5 * hard);
}
shut.lands = Math.round(0.076 * RATE);

/**
 * A match drawn down its box, catching, and burning for `burns` s. The head's grains go off one after another as
 * it is drawn, then all together. It catches `match.lands` samples in.
 */
export function match({ burns = 1.2, loud = 0.8, seed = 1 } = {}) {
    const rnd = dice(seed), drag = 0.17, n = drag + burns, out = blank(n + 0.1);
    grains(out, rnd, { count: 520, from: 0.01, to: drag, low: 2600, high: 9500, long: 0.0009, thick: (u) => 0.35 + 0.65 * u, g: 0.5 });
    air(out, rnd, { from: drag - 0.02, to: drag + 0.55, hz: (u) => 5200 * Math.exp(-u * 2.2) + 700, width: 0.8, shape: (u) => Math.min(1, u * 26) * (0.95 * Math.exp(-u * 7) + 0.18 * Math.exp(-u * 2)) });
    air(out, rnd, { from: drag, to: drag + 0.35, hz: () => 210, width: 0.9, shape: (u) => 0.9 * Math.min(1, u * 14) * Math.exp(-u * 5.5) });
    grains(out, rnd, { count: 30 * burns, from: drag + 0.2, to: n, low: 900, high: 5200, long: 0.0016, g: 0.13 }); air(out, rnd, { from: drag + 0.1, to: n, hz: (u) => 420 + 90 * Math.sin(u * 41), width: 1.2, shape: (u) => 0.035 * (1 - u) });
    return level(close(out, 60), loud);
}
match.lands = Math.round(0.17 * RATE);

/** A lamp taking light: a soft push of air under glass, and the glass's note. `out` true, it goes out: the push the other way, shorter. */
export function flare({ out: dies = false, glass = 0.4, seed = 1 } = {}) {
    const rnd = dice(seed), x = blank(0.7);
    air(x, rnd, { to: dies ? 0.16 : 0.42, hz: dies ? (u) => 520 - 340 * u : (u) => 150 + 260 * Math.sin(Math.PI * u) ** 0.8, width: 0.8, shape: dies ? (u) => Math.min(1, u * 12) * (1 - u) ** 2 : (u) => Math.sin(Math.PI * u ** 0.6) ** 1.5 });
    level(x, 0.7); if (glass) for (const [hz, long, g] of [[2140, 0.09, 1], [3420, 0.05, 0.6], [5610, 0.03, 0.4]]) ring(x, dies ? 0.02 : 0.05, hz * (0.98 + 0.04 * rnd()), long, 0.12 * glass * g);
    return close(x, 40);
}

/** A breath blown at something: lips, not wind. */
export function puff({ seconds = 0.45, strong = 0.7, seed = 1 } = {}) { const rnd = dice(seed), out = blank(seconds + 0.05); air(out, rnd, { to: seconds, hz: (u) => 1250 + 500 * strong * Math.sin(Math.PI * u), width: 0.65, shape: (u) => Math.min(1, u * 9) * (1 - u) ** 0.8 * (0.85 + 0.15 * Math.sin(u * 60)) }); air(out, rnd, { to: seconds, hz: () => 300, width: 1, shape: (u) => 0.6 * Math.sin(Math.PI * u) }); return level(close(out, 30), 0.4 + 0.5 * strong); }

/** Something through the air, past the ear. `up` 1 it climbs, -1 it comes down. */
export function whoosh({ seconds = 0.8, up = 1, heavy = 0.5, seed = 1 } = {}) { const rnd = dice(seed), out = blank(seconds + 0.02), low = 520 - 300 * heavy; air(out, rnd, { to: seconds, hz: (u) => low * (1 + 2.4 * (up > 0 ? u : 1 - u)), width: 0.5, shape: (u) => Math.sin(Math.PI * (up > 0 ? u ** 0.8 : u ** 1.6)) ** 2 }); return level(close(out, 20), 0.7); }

/**
 * What sticks and slips: a bench that is sat on, a knob that wants oil, a gate. It holds, lets go, holds again, `rate`
 * times a second at its quickest, and each time what it is made of rings. `of` 'wood' or 'iron'.
 */
export function creak({ seconds = 0.5, of = 'wood', rate = of === 'iron' ? 420 : 62, loud = 0.7, seed = 1 } = {}) {
    const rnd = dice(seed), out = blank(seconds + 0.25), iron = of === 'iron'; if (!iron && of !== 'wood') throw new Error(`nothing creaks of '${of}': wood, iron`);
    const modes = iron ? [[1180, 0.018, 0.5], [2270, 0.014, 1], [3640, 0.008, 0.6], [5200, 0.005, 0.3]] : [[310, 0.011, 1], [690, 0.008, 0.8], [1240, 0.005, 0.5], [2150, 0.003, 0.3]], filters = modes.map(([hz, long, g]) => [band(hz * (0.94 + 0.12 * rnd()), 1 / (Math.PI * long)), g]), w = rnd() * TAU;
    let p = 0, x = 0, big = 1;
    for (let i = 0; i < out.length; i++) {
        const t = i / RATE, u = t / seconds, push = u < 1 ? Math.sin(Math.PI * u) ** 0.7 : 0; p += rate * (0.4 + 0.6 * push + 0.22 * Math.sin(u * 7 + w)) / RATE; x = 0; if (push > 0.02 && p >= 1) { p -= 1 + 0.18 * (rnd() - 0.5); big = 0.55 + 0.45 * rnd(); x = big * push; }
        let y = 0; for (const [f, g] of filters) y += g * f(x); out[i] = y;
    }
    return level(close(out, 40), loud);
}

/** Two small hard things that touch. `of` 'brass', 'glass' or 'wood'; `size` 1 a telescope's foot. */
export function clink({ of = 'brass', size = 1, loud = 0.7, seed = 1 } = {}) {
    const kinds = { brass: [[1640, 0.10, 1], [2890, 0.07, 0.7], [4710, 0.04, 0.5], [7330, 0.02, 0.3]], glass: [[2350, 0.16, 1], [4180, 0.1, 0.6], [6900, 0.05, 0.4]], wood: [[520, 0.016, 1], [1130, 0.011, 0.7], [1980, 0.006, 0.4]] }; if (!kinds[of]) throw new Error(`no clink of '${of}': ${Object.keys(kinds).join(', ')}`);
    const rnd = dice(seed), out = blank(0.6); for (const [hz, long, g] of kinds[of]) ring(out, 0.001, hz * (0.95 + 0.1 * rnd()) / size ** 0.6, long * size ** 0.4, g, { phase: rnd() * TAU, rise: 0.0002 }); grains(out, rnd, { count: 8, from: 0, to: 0.004, low: 1800, high: 7000, long: 0.0008, g: 0.5 }); return level(close(out, 40), loud);
}

/** Glass that breaks on something: the blow, the pane going, and the pieces, that fall, turn over and lie still. */
export function shatter({ size = 1, seconds = 1.9, on = 'grass', seed = 1 } = {}) {
    const rnd = dice(seed), out = blank(seconds), soft = on === 'grass';
    for (const [hz, long, g] of [[128, 0.05, 1], [231, 0.035, 0.7], [410, 0.03, 0.4]]) ring(out, 0.004, hz / size ** 0.3, long, 0.9 * g, { fall: 0.2 }); for (const hz of [980, 1730, 2610]) ring(out, 0.006, hz * (0.95 + 0.1 * rnd()), 0.11, 0.28, { phase: rnd() * TAU });
    grains(out, rnd, { count: 700, from: 0.004, to: 0.13, low: 2400, high: 13000, long: 0.0022, thick: (u) => Math.exp(-u * 3), g: 0.5 });
    // Each piece has its own note, and touches down more than once, sooner each time.
    for (let k = 0; k < 34 * size; k++) { const hz = 2300 + 7200 * rnd() ** 1.4, long = (soft ? 0.020 : 0.05) * (0.5 + rnd()), g0 = 0.05 + 0.26 * rnd() ** 2; let t = 0.05 + 0.5 * rnd() ** 1.5, gap = 0.05 + 0.13 * rnd(), g = g0; for (let j = 0; j < 5 && t < seconds - 0.1; j++) { ring(out, t, hz * (0.985 + 0.03 * rnd()), long, g, { phase: rnd() * TAU, rise: 0.0002 }); ring(out, t, hz * 1.62, long * 0.6, g * 0.5, { rise: 0.0002 }); t += gap; gap *= 0.55; g *= soft ? 0.45 : 0.62; } }
    for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * 1.4); return level(close(out, 60), 0.95);
}
