// motor.js — an engine by its firings, the gears it goes through, its tyres, and what a bus does when it stops.
//
//   import { drive, motor, tyres, squeal, air } from '/lib/foley/motor.js';
//   const speed = (t) => ...;                                             // m/s, along the road
//   const d = drive({ speed, seconds: 30, ...BUS });                      // { turns(t), load(t), gears: [{ at, gear }] }
//   field.move({ sound: motor({ seconds: 30, ...d, ...BUS }), path: (t) => [x(t), 1, -4] });
//   field.move({ sound: tyres({ seconds: 30, speed, wet: 0.7 }), path: ... });
//   field.knock([0, 1, -4], [air({ seconds: 0.9 })], [{ at: 12 }]);
//
// Each cylinder fires every second turn, and none quite as the next: that is the lope of an engine that stands, and why one knows it from a
// hum. A firing is a thump down the exhaust, that is all the stronger the harder it pulls, and a knock on the block, that is loudest in a
// diesel with nothing to do. The panels round it answer. 48 kHz, as train.js; 1 is a bus pulling away, 1 m from it; the same `seed` is
// the same sound.
import { RATE } from '/lib/sing/voice.js';
import { band } from './foley.js';
import { dice } from './touch.js';

const TAU = 2 * Math.PI, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, k) => a + (b - a) * k, ease = (u) => { const t = clamp(u); return t * t * (3 - 2 * t); };

/** Two to begin with. `ratios`: turns a minute for each m/s in each gear. */
export const BUS = { cylinders: 6, diesel: 0.85, idle: 560, most: 1750, ratios: [560, 290, 175, 118], pipe: 46, notes: [37, 59, 83, 121, 176] }, CAR = { cylinders: 4, diesel: 0.1, idle: 800, most: 3000, ratios: [480, 270, 180, 135, 108], pipe: 92, notes: [74, 118, 190] };

/** How fast it turns and how hard it pulls, from how it goes: gears are changed up when it is turning quickly, and down when it labours. */
export function drive({ speed, seconds, idle = 560, most = 1750, ratios = BUS.ratios, shift = 0.55 }) {
    const hz = 50, n = Math.ceil(seconds * hz) + 2, turns = new Float32Array(n), load = new Float32Array(n), gears = [];
    let gear = 0, since = -9, was = idle; { const v = speed(0); while (gear < ratios.length - 1 && v * ratios[gear] > most * 0.8) gear++; was = Math.max(idle, v * ratios[gear]); }
    for (let i = 0; i < n; i++) {
        const t = i / hz, v = Math.max(0, speed(t)), a = (speed(t + 0.15) - speed(t - 0.15)) / 0.3;
        if (t - since > 0.9) { if (gear < ratios.length - 1 && a > 0.05 && v * ratios[gear] > most) { gear++; since = t; gears.push({ at: t, gear }); } else if (gear > 0 && v * ratios[gear] < most * 0.36) { gear--; since = t; gears.push({ at: t, gear }); } }
        // (It slips a little as it sets off, so that it turns before it goes.)
        const between = clamp((t - since) / shift), wants = Math.max(idle + (a > 0.1 && v < 3 ? 420 * Math.min(1, a) : 0), v * ratios[gear]); was += (wants - was) * (1 / hz) / (between < 1 ? 0.22 : 0.12);
        turns[i] = was; load[i] = between < 0.6 ? 0.05 : clamp(0.1 + 0.018 * v + 0.75 * Math.max(0, a) - 0.4 * Math.max(0, -a), 0.02, 1);
    }
    for (let k = 0; k < 3; k++) for (let i = 1; i < n; i++) load[i] = mix(load[i - 1], load[i], 0.4);
    const read = (list) => (t) => { const x = clamp(t * hz, 0, n - 1.001), i = Math.floor(x); return mix(list[i], list[i + 1], x - i); };
    return { turns: read(turns), load: read(load), gears };
}

/** The engine. `turns(t)` a minute and `load(t)` 0 to 1, or numbers. */
export function motor({ seconds, turns = 600, load = 0.1, cylinders = 6, diesel = 0.85, pipe = 46, notes = BUS.notes, seed = 1 }) {
    const at = (f) => (typeof f === 'function' ? f : () => f), rpm = at(turns), pull = at(load), r = dice(seed), n = Math.round(seconds * RATE), out = new Float32Array(n), kick = new Float32Array(n), own = Array.from({ length: cylinders }, () => ({ much: 0.8 + 0.4 * r(), late: (r() - 0.5) * 0.09, hz: 0.9 + 0.2 * r() }));
    const damped = (i0, hz, dies, g, down = 0) => { const w = TAU * hz / RATE, d = Math.exp(-1 / (dies * RATE)), last = Math.min(n, i0 + Math.round(dies * 6 * RATE)); let e = g, p = 0; for (let i = Math.max(0, i0); i < last; i++) { out[i] += e * Math.sin(p); p += w * (1 - down * (1 - e / g)); e *= d; } };
    // One firing after another; the crank says when.
    let turn = r(), k = 0; const each = 2 / cylinders;
    for (let t = 0; t < seconds;) {
        const v = rpm(t), l = pull(t), c = own[k % cylinders], wait = each * 60 / Math.max(120, v), when = Math.round((t + (c.late + 0.03 * (r() - 0.5)) * wait) * RATE), strong = c.much * (0.94 + 0.12 * r());
        const thump = strong * (0.13 + 0.5 * l), dies = Math.min(0.03, wait * 0.8); if (when > 0 && when < n - 400) { for (let i = 0; i < 160; i++) kick[when + i] += thump * Math.sin(Math.PI * i / 160); damped(when, pipe * c.hz * 1.9, dies, 0.17 * thump, 0.25); }
        const clatter = (0.12 + diesel) * strong * (0.2 + 0.12 * l) * (0.45 + 1.1 * r()); for (const [hz, long, g] of [[410, 0.011, 0.7], [640, 0.009, 0.9], [1130, 0.006, 1], [1870, 0.004, 0.7], [2950, 0.0025, 0.35]]) damped(when + Math.round(0.0006 * RATE * r()), hz * c.hz * (0.97 + 0.06 * r()), long, clatter * g * 0.42);
        // (And the bang itself is no note: a few thousandths of a second of noise.)
        if (when > 0) { let s = 0; for (let i = 0, m = Math.min(900, n - when); i < m; i++) { s += (r() * 2 - 1 - s) * 0.3; out[when + i] += clatter * 0.8 * s * Math.exp(-i / 190) * Math.min(1, i / 12); } }
        t += wait; turn += each; k++;
    }
    // The pipe and the panels ring to the thumps, each at its note.
    for (const [hz, wide, g] of [[pipe, 30, 1.1], [pipe * 2.4, 60, 0.8], [pipe * 5.1, 130, 0.5], ...notes.map((h, i) => [h, 8 + h * 0.09, 0.4 / (1 + i * 0.25)])]) { const f = band(hz, wide); for (let i = 0; i < n; i++) out[i] += g * f(kick[i]); }
    // What goes in hisses, and a fan and the wheels in the gearbox sing along with it.
    const low = band(420, 700), high = band(2100, 2400); let p = 0, q = 0, v = 0, l = 0;
    for (let i = 0; i < n; i++) { if (i % 64 === 0) { v = rpm(i / RATE); l = pull(i / RATE); } p += TAU * v / 60 * 8.7 / RATE; q += TAU * v / 60 * 21.3 / RATE; const w = r() * 2 - 1, much = (0.006 + 0.03 * l) * (v / 1000); out[i] += much * (1.6 * low(w) + 0.8 * high(w)) + 0.004 * (v / 1000) ** 2 * (0.3 + l) * (Math.sin(p) + 0.6 * Math.sin(q + 0.4 * Math.sin(p))); }
    return out;
}

/** Rubber on a road, `speed(t)` m/s; a `wet` one tears at it, and hisses. */
export function tyres({ seconds, speed, wet = 0, heavy = 1, seed = 1 }) {
    const r = dice(seed + 0.7), n = Math.round(seconds * RATE), out = new Float32Array(n), body = band(310, 420), mid = band(880, 700), hiss = band(4300, 5200); let a = 0, b = 0;
    for (let i = 0; i < n; i++) { if (i % 64 === 0) { const v = Math.abs(speed(i / RATE)); a = 0.12 * heavy * (v / 14) ** 1.7; b = 0.3 * wet * (v / 14) ** 1.4; } const w = r() * 2 - 1; out[i] = a * (1.4 * body(w) + 1.6 * mid(w)) + b * (hiss(w) * (0.6 + 0.8 * r() ** 3) + 0.4 * mid(w)); }
    return out;
}

/** Brakes that sing: a note or two that slide down as the wheel slows, and catch once for every turn of it. */
export function squeal({ seconds = 1.6, hz = 1850, catches = 2.2, seed = 1 } = {}) {
    const r = dice(seed), n = Math.round(seconds * RATE), out = new Float32Array(n), rub = band(hz, 900); let p = 0, q = 0, s = 0, round = 0;
    for (let i = 0; i < n; i++) { const u = i / n, slow = 1 - 0.75 * u; s += ((r() * 2 - 1) - s) * 0.004; round += catches * slow / RATE; const f = hz * (1 - 0.1 * u + 0.15 * s), much = Math.sin(Math.PI * u ** 0.7) ** 1.2 * (0.45 + 0.55 * Math.max(0, Math.sin(TAU * round)) ** 0.6); p += TAU * f / RATE; q += TAU * f * 1.507 / RATE; out[i] = much * (0.09 * Math.sin(p + 0.7 * Math.sin(p)) + 0.03 * Math.sin(q) + 0.006 * rub(r() * 2 - 1)); }
    return out;
}

/** Air let out of brakes or doors: a crack, a rush that falls, and the end of it. */
export function air({ seconds = 0.9, hard = 1, seed = 1 } = {}) {
    const r = dice(seed), n = Math.round(seconds * RATE), out = new Float32Array(n), a = band(5200, 5600), b = band(1500, 1500), c = band(380, 420);
    for (let i = 0; i < n; i++) { const t = i / RATE, u = t / seconds, e = Math.min(1, t / 0.004) * Math.exp(-4.2 * u) * ease((1 - u) * 6), w = r() * 2 - 1; out[i] = 0.42 * hard * e * (a(w) * (1 - 0.5 * u) + 0.8 * b(w) * (1 - u) + 1.6 * c(w) * Math.exp(-t / 0.03)); }
    return out;
}
