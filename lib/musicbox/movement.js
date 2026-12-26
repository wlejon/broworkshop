// movement.js — what turns the cylinder: a spring that gives less as it runs down, teeth that must be lifted, a fly that beats the air.
//
//   import { run } from '/lib/musicbox/movement.js';
//   const r = run(comb(notes), { turn: 48, wound: 2.6 });
//   r.notes          // [{ at (s), key, tooth, pin, turn }]: each when its tooth was let go
//   r.stopped        // { at, under: the pins it stopped under, lifted: 0 to 1 each }
//   r.place(t)       // where the cylinder is, in turns
//
// Nobody says how it slows. The fly turns as fast as what is left over drives it, so it hardly slows at first; a chord is harder to lift
// than a note, so late in the day it hangs back before each chord; and it stops where there is more to lift than the spring has, with
// the pins under the teeth. A knock on the box shakes the wheels loose: it may go on a little.
import { bell, dice } from './comb.js';

const TAU = 2 * Math.PI;
/** What a mainspring still gives, 1 fully wound, at `left` of its turns (0 to 1): nearly straight, and gone quickly at the end. */
export const spring = (left) => { const u = Math.max(0, Math.min(1, left)); return (0.5 + 0.5 * u) * (1 - (1 - u) ** 9); };

/**
 * `comb`: comb()'s. `turn` s one turn takes at the pace the tune was written for (fully wound), of which the notes' `at` are a part. `wound` turns
 * of the cylinder the spring is wound for, of the `full` it can hold. `torque` Nm when full; `rub` Nm of rubbing when it turns, `stick` that times as much when
 * it stands; `heavy` kg m2: the fly, seen from the cylinder. `radius` m of the cylinder; `unsure` m each pin is out of its place.
 * `starts` s the lever lets it go; `caught` s the fly is held (a lid that shuts does it, by a wire); `knocks`: [{ at, long }] s, when the wheels are shaken and nothing rubs.
 */
export function run({ teeth, notes }, { turn = 48, wound = 3, full = 6, torque = 0.34, rub = 0.045, stick = 1.35, heavy = 0.05, radius = 0.026, unsure = 0.00002, starts = 0, caught = Infinity, seconds = 600, knocks = [], after = 4, seed = 1, step = 0.0005 } = {}) {
    const rnd = dice(seed), pace = TAU / turn, pins = notes.map((n) => { const t = teeth[n.tooth], end = n.at / turn * TAU + bell(rnd) * unsure / radius; return { n, end, from: end - t.lift / radius, load: t.stiff * radius, tooth: n.tooth }; }).sort((a, b) => a.from - b.from);
    if (pins.some((p) => p.n.at >= turn)) throw new Error(`run: a note at ${Math.max(...notes.map((n) => n.at)).toFixed(1)} s is past the ${turn} s of a turn`);
    // The fly's drag, for the pace asked for with the spring as it is at the start and an average of notes under way.
    const work = pins.reduce((s, p) => s + p.load * radius * (p.end - p.from) ** 2 / 2, 0) / TAU, over = torque * spring(wound / full) - rub - work; if (over <= 0) throw new Error(`run: ${torque} Nm cannot turn this: the teeth take ${work.toFixed(3)} and the wheels ${rub}`);
    const air = over / pace ** 2, went = [], out = [], n = Math.ceil(seconds / step); let a = 0, w = 0, next = 0, lap = 0, up = [], still = 0, stopped = null, i = 0;
    for (; i < n; i++) {
        const t = i * step; if (i % 2 === 0) went.push(a);
        if (t < starts) continue; if (t >= caught) { if (t > caught + after) break; continue; }
        while (next < pins.length && pins[next].from + lap * TAU <= a) { up.push({ p: pins[next], lap, touch: t }); if (++next === pins.length) { next = 0; lap++; } }
        let lifts = 0; for (const u of up) lifts += u.p.load * radius * Math.max(0, a - u.p.from - u.lap * TAU);
        const shaken = knocks.some((k) => t >= k.at && t < k.at + (k.long ?? 0.05)), drive = torque * spring((wound - a / TAU) / full) - lifts, hold = shaken ? 0 : rub;
        if (w <= 0 && drive <= hold * stick) { w = 0; if (still === 0) still = t; if (!stopped && t - still > 0.5) stopped = { at: still, under: up.map((u) => u.p.n), lifted: up.map((u) => (a - u.p.from - u.lap * TAU) / (u.p.end - u.p.from)) }; if (stopped && t - still > after && !knocks.some((k) => k.at >= t)) break; continue; }
        still = 0;
        // (The drag is taken at the end of the step, so that a light fly does not shake.)
        w = (w + (drive - hold) * step / heavy) / (1 + air * Math.max(0, w) * step / heavy); if (w < 0) w = 0; a += w * step;
        up = up.filter((u) => { const end = u.p.end + u.lap * TAU; if (a < end) return true; const late = w > 0 ? (a - end) / w : 0; out.push({ at: t + step - late, key: u.p.n.key, tooth: u.p.tooth, pin: u.p.n, turn: u.lap, touch: u.touch }); return false; });
    }
    const place = (t) => { const x = Math.max(0, t / (2 * step)), k = Math.floor(x); if (k >= went.length - 1) return went[went.length - 1] / TAU; return (went[k] + (went[k + 1] - went[k]) * (x - k)) / TAU; };
    return { notes: out.sort((p, q) => p.at - q.at), held: up.map((u) => ({ tooth: u.p.tooth, pin: u.p.n, touch: u.touch, lifted: (a - u.p.from - u.lap * TAU) / (u.p.end - u.p.from) })), stopped, seconds: i * step, place, radius };
}

/** Force on the bed (N, at `rate`) from the wheels while it runs: the last wheel's teeth on the fly's screw, read as fast as they go by, so it sinks as it slows. `screw`: turns of the fly to one of the cylinder. */
export function whir(r, { seconds = r.seconds, rate = 48000, screw = 2300, loud = 1, wheel = 23, seed = 1 } = {}) {
    const rnd = dice(seed), n = Math.round(seconds * rate), out = new Float32Array(n), L = 1024, once = new Float32Array(L), wheelBy = Float32Array.from({ length: wheel }, () => 0.75 + 0.5 * rnd());
    // One turn of the screw, felt: out of round, a few burrs, and the tooth handed on to the next.
    for (let h = 1; h <= 60; h++) { const g = (h < 3 ? 0.3 : 0.8 / h ** 0.75) * (0.4 + rnd()), p = TAU * rnd(); for (let i = 0; i < L; i++) once[i] += g * Math.cos(TAU * h * i / L + p); }
    for (let b = 0; b < 3; b++) { const c = rnd() * L, g = 3 + 4 * rnd(); for (let i = 0; i < L; i++) { const d = ((i - c + 1.5 * L) % L) - L / 2; once[i] += g * Math.exp(-((d / 5) ** 2)) * (d < 0 ? 1 : -0.7); } }
    let air = 0, was = r.place(0);
    for (let i = 0; i < n; i += 48) {
        const now = r.place((i + 48) / rate), v = (now - was) * screw * rate / 48; // turns of the fly a second
        for (let k = 0; k < 48 && i + k < n; k++) {
            const u = (was + (now - was) * k / 48) * screw, f = Math.floor(u), x = (u - f) * L, j = x | 0, q = once[j] + (once[(j + 1) % L] - once[j]) * (x - j), beat = 0.6 + 0.4 * Math.cos(2 * TAU * u);
            air += ((rnd() * 2 - 1) - air) * 0.35; out[i + k] = loud * ((v / 48) ** 1.6 * 0.0022 * q * wheelBy[f % wheel] + (v / 48) ** 2.5 * 0.006 * air * beat);
        }
        was = now;
    }
    return out;
}

// A small thing of steel struck on the bed: its own few tones, for a moment.
function click(out, at, rate, push, tones, rnd) { const i0 = Math.round(at * rate); for (const [hz, long, g] of tones) { const p = rnd() * 0.6, d = Math.exp(-6.9 / (long * rate)), f = hz * (1 + 0.02 * bell(rnd)); let e = push * g; for (let k = 0; k < long * rate && i0 + k < out.length; k++, e *= d) if (i0 + k >= 0) out[i0 + k] += e * Math.sin(TAU * f * k / rate + p); } }

/** Winding by hand, as a force on the bed: `turns` of the key, half a turn at a time, the pawl dropping off each of `teeth`; harder and slower as the spring fills. Gives { force, seconds, hands: [{ at, long }], each a half turn }. */
export function winding({ turns = 5, teeth = 14, rate = 48000, loud = 1, seed = 1 } = {}) {
    const rnd = dice(seed), at = [], hands = []; let t = 0.1; const halves = Math.round(turns * 2);
    for (let h = 0; h < halves; h++) { const full = h / halves, long = 0.42 + 0.3 * full + 0.08 * bell(rnd), n = Math.round(teeth / 2); hands.push({ at: t, long }); for (let k = 0; k < n; k++) { const u = (k + 0.5 + 0.12 * bell(rnd)) / n; at.push([t + long * (0.5 - Math.cos(Math.PI * Math.max(0, Math.min(1, u))) / 2) , 0.6 + 0.4 * full]); } t += long + 0.3 + 0.1 * full + 0.1 * bell(rnd); }
    const force = new Float32Array(Math.round((t + 0.3) * rate));
    for (const [s, hard] of at) { const g = loud * hard * (0.8 + 0.4 * rnd()); click(force, s, rate, g, [[2650, 0.03, 0.5], [4300, 0.022, 0.6], [6900, 0.014, 0.5], [900, 0.012, 0.35]], rnd); click(force, s + 0.004 + 0.003 * rnd(), rate, g * 0.35, [[3400, 0.02, 0.6], [7800, 0.01, 0.5]], rnd); }
    return { force, seconds: t + 0.3, hands };
}
/** The lever that lets the fly go, or a catch: one small dry click. */
export function catches({ rate = 48000, loud = 1, seed = 1 } = {}) { const rnd = dice(seed), force = new Float32Array(Math.round(0.12 * rate)); click(force, 0.002, rate, loud * 0.5, [[1900, 0.03, 0.6], [3700, 0.02, 0.5], [620, 0.02, 0.8]], rnd); click(force, 0.028, rate, loud * 0.25, [[2500, 0.02, 0.6], [5100, 0.012, 0.4]], rnd); return force; }
/** A lid of wood coming down on its rim: `weight` kg at `speed` m/s, on felt or wood (`soft` s it presses), and once more, less. */
export function lid({ weight = 0.35, speed = 0.12, soft = 0.0035, rate = 48000 } = {}) {
    const out = new Float32Array(Math.round(0.3 * rate)), blow = (at, v, long) => { const n = Math.round(long * rate), i0 = Math.round(at * rate), F = weight * v * 1.4 * Math.PI / 2 / long; for (let i = 0; i < n; i++) out[i0 + i] += F * Math.sin(Math.PI * i / n) ** 1.5; };
    blow(0.001, speed, soft); blow(0.075, speed * 0.3, soft * 1.2); blow(0.118, speed * 0.1, soft * 1.3); return out;
}
