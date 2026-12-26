// someone.js — a person handling things: how they are taken up and set down, how the feet go, the sleeve, the breath.
//
//   import { createFloor, someone } from '/lib/foley/someone.js';
//   const her = someone({ kg: 58, coat: 0.5, seed: 3 }), table = panel({ long: 1, wide: 0.4 }), glass = cup();
//   her.put(glass, table, { care: 0.95 });        // an edge first, let down on a finger, held until it is still
//   her.put(glass, table, { care: 0 });           // there
//   her.letGo([shoe, shoe], floor.boards, { from: 0.4 });
//   her.foot(floor, { x: 1.2, care: 0.9 });       // the ball of the foot, and the weight let onto it slowly
//   her.sleeve((t) => handSpeed(t), { seconds: 2 });
//
// The same thing done by the same hand is another sound when it is done with care: `care` 0 is not thinking of it, 1 is not wanting to be
// heard. Care is not less of the sound. It is slower, so each touch is dull; it is in more parts, for a thing is let down edge by edge; and
// what was touched is held until it has stopped. Every one gives { sound, at, touches }: `at` s in, it lands; `touches` is
// [{ at, what, speed }]. Pascals at 1 m, 48 kHz, as touch.js; the same `seed` is the same sound.
import { bar, dice, drop, knock, lay, panel, rings, scrape } from '/lib/foley/touch.js';
import { RATE } from '/lib/sing/voice.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, k) => a + (b - a) * k, blank = (s) => new Float32Array(Math.max(1, Math.round(s * RATE)));
const ease = (u) => { const t = clamp(u); return t * t * (3 - 2 * t); };
/** What a hand comes down with, m/s: 0.5 thrown down, 0.02 let down. */
export const speedOf = (care) => 0.5 * (0.04 / 0.5) ** clamp(care) * (1 - 0.5 * clamp(care));

/**
 * A floor of boards over `long` m, each `wide` m and going away from us, a few of which have worked loose from their nails: `loose` is [{ x, much }] or how many.
 * `under({ x, load, seconds })` is what one says when a weight comes onto it, `load(t)` 0 to 1. A nail lets go in small slips, one for each bit of
 * weight more: come onto it slowly and they are heard one by one, quickly and they are lost in the step.
 */
export function createFloor({ long = 5, wide = 0.14, loose = 2, seed = 1 } = {}) {
    const rnd = dice(seed), many = Math.ceil(long / wide), list = typeof loose === 'number' ? Array.from({ length: loose }, () => ({ x: (rnd() - 0.5) * long, much: 0.5 + 0.5 * rnd() })) : loose;
    // (It lies on its joists: they stop the slow swings, and take most of the rest.)
    const free = panel({ of: 'pine', long: 3, wide: 0.9, thick: 0.024, rests: 0.22 }), boards = { ...free, ways: free.ways.map((w) => ({ ...w, gain: w.gain * 0.35 * Math.min(1, (w.hz / 110) ** 2) })) }, plank = panel({ of: 'pine', long: 2.4, wide, thick: 0.024, rests: 0.05 }), nail = bar({ of: 'iron', long: 0.06, wide: 0.004, thick: 0.004 });
    const which = (x) => Math.floor(x / wide + many / 2), much = (x) => list.reduce((m, l) => (which(l.x) === which(x) ? Math.max(m, l.much ?? 1) : m), 0);
    function under({ x = 0, load, seconds = 1, kg = 65, seed: s = 1 }) {
        const m = much(x), out = blank(seconds + 0.5), slips = []; if (!m) return { sound: out, slips };
        const r = dice(s + which(x) * 0.73), force = blank(seconds + 0.02), n = Math.round(26 + 60 * m); let next = 0.1 + 0.1 * r(), high = 0, was = 0, stuck = 1;
        for (let i = 0; i < force.length; i++) {
            const l = load(i / RATE), up = l > was; was = l; if (up && l > high) high = l; if (!up && l < high - next / 6) { high = l; }
            if (l < next && !(l < 1 - next && !up)) continue;
            // It holds a while, and then gives a little: as strong as it has held long.
            const held = 0.35 + 0.65 * r() ** 2; force[i] += m * kg / 60 * 11 * held * (0.5 + 0.5 * stuck); slips.push({ at: i / RATE, hard: held }); next += (0.6 + 0.8 * r()) / n; stuck = held; if (next > 0.96) break;
        }
        // Wood rubbing on iron: the board sings a little of each slip, the nail less.
        for (let i = force.length - 1; i > 1; i--) force[i] = force[i] * 0.4 + force[i - 1] * 0.4 + force[i - 2] * 0.2;
        const a = rings(plank, force, { held: 0.03, seconds: 0.4, seed: 2 + which(x) * 0.31 }), b = rings(nail, force, { held: 0.12, seconds: 0.2, seed: 5 + which(x) * 0.31 });
        lay(out, a, 0, 2.4); lay(out, b, 0, 1.2); return { sound: out, slips };
    }
    return { boards, plank, loose: list, much, under };
}

/** Noise in a band that goes where it is told: `hz(t)`, `g(t)`. */
function hush(seconds, rnd, { hz, g, width = 1.1 }) {
    const out = blank(seconds); let lo = 0, bd = 0, f = 0, a = 0, k = 1, m = 0, q = 0;
    for (let i = 0; i < out.length; i++) { if (i % 32 === 0) { const t = i / RATE, h = hz(t); f = 2 * Math.sin(Math.PI * Math.min(0.2, h / RATE)); k = 1 - Math.exp(-2 * Math.PI * 1.7 * h / RATE); a = g(t); } lo += f * bd; const hi = rnd() * 2 - 1 - lo - width * bd; bd += f * hi; m += (bd - m) * k; q += (m - q) * k; out[i] = q * a; }
    return out;
}

/**
 * Somebody. `kg` how heavy; `coat` 0 a silk shirt to 1 a duffel coat; `shoes` null in stockings, or what the heel is of ('leather', 'wood').
 */
export function someone({ kg = 65, coat = 0.4, shoes = null, seed = 1 } = {}) {
    const finger = { ...bar({ of: 'hand', long: 0.07, wide: 0.016, thick: 0.015 }), skin: 2.5e6 }, sole = { ...bar({ of: 'hand', long: 0.24, wide: 0.08, thick: 0.03 }), skin: 1.6e6 }, heel = shoes ? bar({ of: shoes, long: 0.07, wide: 0.06, thick: 0.03 }) : null;
    let turn = 0; const own = (s) => s ?? seed * 7.1 + ++turn * 0.61;

    /** Set down. `slide` m it is pushed right after; `lean` 0 to 1 how much of the arm is behind it when it is not thought of. */
    function put(thing, on, { care = 0.3, slide = 0, lean = 0.5, seed: s } = {}) {
        const q = own(s), r = dice(q), c = clamp(care), v = speedOf(c), out = blank(3 + slide * 8), touches = [], at = 0.02, weight = Math.min(on.mass, thing.mass + Math.min(0.35, thing.mass * 4) * lean * (1 - c) ** 2), touch = (t, what, speed, clip, g = 1) => { touches.push({ at: t, what, speed }); lay(out, clip, t, g); };
        // It is still in the hand when it touches. How soon the hand is off it is care too.
        const grip = 0.01 + 0.13 * c, held = [grip, 0.012 + 0.04 * c];
        // (With care there is a fingertip under the edge, and it takes the blow.)
        const pad = { ...on, skin: on.skin ** (1 - 0.8 * c) * finger.skin ** (0.8 * c) };
        touch(at, 'edge', v, knock(thing, pad, { speed: v, mass: weight * (0.5 + 0.2 * r()), round: 0.003 + 0.012 * c, held, seconds: mix(1.2, 0.5, c), seed: q }));
        let t = at;
        if (c < 0.35) { let u = v; for (let k = 0; k < 4 && u > 0.03; k++) { u *= 0.36 * (0.7 + 0.6 * r()) * (1 - c); t += 2 * u / 9.81 + 0.012; touch(t, 'again', u, knock(thing, on, { speed: u, mass: weight * 0.4, held, seconds: 0.9, seed: q + k * 0.4 })); } }
        else {
            // Round its rim until all of it stands: the more care, the more places and the longer between them.
            const many = 1 + Math.round(3 * c); for (let k = 0; k < many; k++) { t += mix(0.03, 0.13, c) * (0.6 + 0.9 * r()); touch(t, 'rim', v * 0.7, knock(thing, k < many - 1 ? pad : on, { speed: v * (0.75 - 0.14 * k) * (0.7 + 0.6 * r()), mass: weight * (0.18 + 0.2 * r()), round: 0.004 + 0.01 * c, held, seconds: 0.4, seed: q + 0.2 + k * 0.3 })); }
        }
        if (slide > 0) { const long = slide / mix(0.35, 0.05, c); t += 0.03; touches.push({ at: t, what: 'slide', speed: slide / long }); lay(out, scrape(on, { by: thing, seconds: long, speed: slide / long * 1.5, press: thing.mass * 9.8, grain: 0.0009, held: [0.008, Math.min(grip, 0.02)], seed: q + 3 }), t, 0.6);
            // (Two smooth things rubbed together hiss more than they knock, and the hand on the one stills it.)
            lay(out, hush(long, r, { hz: (u) => 900 + 5200 * slide / long * Math.sin(Math.PI * clamp(u / long)), g: (u) => 0.03 * Math.sqrt(thing.mass * 9.8 * slide / long) * Math.sin(Math.PI * clamp(u / long)) ** 0.7 * (0.75 + 0.25 * Math.sin(u * 61 + q)), width: 1.2 }), t); t += long; }
        // The fingers leave it, one after another.
        t += mix(0.02, 0.35, c); for (let k = 0, n = c > 0.35 ? 3 : 1; k < n; k++) { touch(t, 'finger', 0.03, knock(thing, finger, { speed: mix(0.08, 0.03, c), mass: 0.004, round: 0.006, held: [0.02, 0.4], seconds: 0.4, seed: q + 5 + k })); t += 0.03 + 0.06 * r(); }
        return { sound: out.subarray(0, Math.min(out.length, Math.round((t + 0.9) * RATE))), at, touches };
    }

    /** Taken up: fingers come to it, and it leaves its place, last where it stood last. */
    function take(thing, off, { care = 0.3, seed: s } = {}) {
        const q = own(s), r = dice(q), c = clamp(care), v = speedOf(c), out = blank(2.2), touches = []; let t = 0.02;
        for (let k = 0; k < 3; k++) { touches.push({ at: t, what: 'finger', speed: v * 0.4 }); lay(out, knock(thing, finger, { speed: 0.03 + v * 0.35, mass: 0.005 + 0.012 * (1 - c), round: 0.006, held: [0.02 + 0.05 * k, 0.4], seconds: 0.5, seed: q + k * 0.3 }), t); t += mix(0.015, 0.08, c) * (0.5 + r()); }
        t += mix(0.03, 0.22, c); touches.push({ at: t, what: 'leaves', speed: v * 0.5 }); lay(out, knock(thing, off, { speed: v * 0.45, mass: thing.mass * 0.2, round: 0.004 + 0.01 * c, held: [0.06 + 0.08 * c, 0.03], seconds: 0.4, seed: q + 2 }), t);
        return { sound: out, at: t, touches };
    }

    /** Let go from `from` m, one or several, `apart` s: what a hand does that has stopped minding. The last may fall `over`. */
    function letGo(things, on, { from = 0.4, apart = 0.3, over = true, seed: s } = {}) {
        const q = own(s), r = dice(q), list = [things].flat(), out = blank(2.2 + apart * list.length), touches = []; let t = 0;
        list.forEach((thing, i) => { const lands = t + Math.sqrt(2 * from / 9.81), v = Math.sqrt(2 * 9.81 * from); touches.push({ at: lands, what: 'lands', speed: v }); lay(out, drop(thing, on, { from, lively: 0.24, round: 0.008, held: [0.03, 0.02], seconds: 0.7, seed: q + i }), lands); if (over && i === list.length - 1) { touches.push({ at: lands + 0.34, what: 'over', speed: 0.5 }); lay(out, knock(thing, on, { speed: 0.55, mass: thing.mass * 0.5, round: 0.02, held: [0.04, 0.02], seconds: 0.6, seed: q + 9 }), lands + 0.34); } t += apart * (0.8 + 0.4 * r()); });
        return { sound: out, at: touches[0].at, touches };
    }

    /**
     * A foot put down on a floor of createFloor, at `x`. Without care the heel comes first and the weight falls on it; with it the ball of the
     * foot feels its way and the weight is let onto it over most of a second, which is just what a loose board waits for.
     */
    function foot(floor, { x = 0, care = 0, hurry = 0.3, seed: s } = {}) {
        const q = own(s), r = dice(q), c = clamp(care), v = mix(0.55 + 0.5 * hurry, 0.05, c ** 0.6), out = blank(2), at = 0.03, on = mix(0.09, 0.75, c), touches = [{ at, what: c > 0.5 ? 'ball' : 'heel', speed: v }], body = heel && c < 0.5 ? heel : sole;
        lay(out, knock(body, floor.boards, { speed: v, mass: kg * mix(0.055, 0.007, c), round: body === heel ? 0.02 : 0.06, held: [0.4, 0.06], seconds: 0.5, seed: q }), at, 1);
        const roll = at + mix(0.12 - 0.05 * hurry, 0.3, c); touches.push({ at: roll, what: c > 0.5 ? 'heel' : 'ball', speed: v * 0.5 }); lay(out, knock(sole, floor.boards, { speed: v * 0.5, mass: kg * mix(0.02, 0.006, c), round: 0.08, held: [0.5, 0.06], seconds: 0.4, seed: q + 0.4 }), roll);
        // Wool on wood, or leather: it is never put down quite straight.
        lay(out, hush(0.16, r, { hz: () => (heel ? 1500 : 2300), g: (t) => 0.0035 * v ** 0.5 * Math.sin(Math.PI * clamp(t / 0.16)) ** 2 }), at + 0.005);
        const board = floor.under({ x, load: (t) => ease(t / on), seconds: on + 0.1, kg, seed: q }); lay(out, board.sound, at + 0.03); for (const k of board.slips) touches.push({ at: at + 0.03 + k.at, what: 'board', speed: 0 });
        return { sound: out, at, touches };
    }

    /**
     * What the clothes say of an arm: `speed(t)` m/s of the hand, over `seconds`. Cloth is heard before the hand is there, for the arm goes quickest half way;
     * twice as quick is four times as strong, and higher.
     */
    function sleeve(speed, { seconds = 1, near = 1, seed: s } = {}) {
        const q = own(s), r = dice(q), low = mix(3400, 1100, coat); let slow = 0; const fold = Array.from({ length: Math.ceil(seconds * 11) + 2 }, () => 0.35 + 1.3 * r() ** 1.6), g = (t) => { const v = Math.max(0, speed(t)), k = t * 11, i = Math.floor(k); slow += (v - slow) * 0.2; return near * mix(0.0035, 0.011, coat) * slow * slow / (0.35 + slow) * mix(fold[i] ?? 1, fold[i + 1] ?? 1, k - i); };
        const sound = hush(seconds, r, { hz: (t) => low * (0.75 + 0.5 * Math.min(1.5, speed(t))), g, width: 1.3 });
        // Folds give, one here and one there.
        for (let t = 0; t < seconds; t += 0.004) { const v = Math.max(0, speed(t)); if (r() < v * mix(0.05, 0.16, coat)) { const a = 0.006 * near * coat * Math.min(1, v) * r() ** 2, hz = low * (1 + 1.4 * r()); for (let i = Math.round(t * RATE), j = 0; j < 160 && i < sound.length; i++, j++) sound[i] += a * Math.sin(2 * Math.PI * hz * j / RATE) * Math.exp(-j / 38) * Math.min(1, j / 8); } }
        return { sound, at: 0, touches: [] };
    }

    /** Breath: `inward`, or out; through the `mouth` 0 to 1, or the nose; `strong` as a sigh is, which over 0.7 has a little of the voice in it. */
    function breath({ seconds = 1.2, inward = false, mouth = 0.3, strong = 0.5, seed: s } = {}) {
        const q = own(s), r = dice(q), shape = (u) => (inward ? Math.sin(Math.PI * clamp(u) ** 1.5) ** 1.4 : Math.min(1, clamp(u) / 0.09) ** 1.5 * (1 - clamp(u)) ** mix(1.2, 2.2, strong)), size = 0.0045 * strong * (0.6 + 0.4 * mouth), out = blank(seconds + 0.02);
        const part = (hz, g, width) => lay(out, hush(seconds, r, { hz: (t) => hz * (inward ? 1 + 0.12 * t / seconds : 1.08 - 0.2 * t / seconds), g: (t) => size * g * shape(t / seconds), width }), 0);
        // A throat and a mouth have their notes, which wind has not: they are why it is somebody.
        const notes = [[mix(420, 760, mouth), mix(0.5, 1, mouth), 0.2], [mix(1500, 1240, mouth), 0.8, 0.16], [2650, 0.55, 0.14], [inward ? 4300 : 3700, inward ? 0.6 : 0.4, 0.3]]; for (const [hz, g, width] of notes) part(hz, g, width);
        // Let go of at last, it has a little voice at its beginning, which falls and gives out.
        if (!inward && strong > 0.7) { const f0 = mix(225, 105, clamp((kg - 50) / 45)), much = (strong - 0.7) * 1.6; let ph = 0; for (let i = 0; i < seconds * 0.6 * RATE; i++) { const u = i / RATE / seconds, hz = f0 * (1.12 - 0.6 * u) * (1 + 0.012 * Math.sin(i / RATE * 29)); ph += 2 * Math.PI * hz / RATE; let y = 0; for (let k = 1; k <= 14; k++) { let a = 0; for (const [n, g, w] of notes) a += g / (1 + ((k * hz - n) / (n * w * 0.6)) ** 2); y += (a + 0.12) / k ** 0.8 * Math.sin(k * ph + k * k * 0.7); } out[i] += size * much * shape(u) * Math.max(0, 1 - u / 0.6) ** 1.5 * y; } }
        return { sound: out, at: 0, touches: [] };
    }
    return { put, take, letGo, foot, sleeve, breath, finger, sole };
}
