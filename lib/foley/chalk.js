// chalk.js — what a lesson on a blackboard sounds like, made from the way of the chalk (lib/hand).
//
//   import { chalking, rubbed, snap, slab } from '/lib/foley/chalk.js';
//   const w = his.draw([...]);
//   chalking(w, { hop: 28 });          // its knock each time it lands, and the slate's grain under it; a dotted line rattles
//   rubbed(fist);                      // the side of a hand over dry slate
//   snap();                            // { sound, lands }: it breaks, and the piece is on the floor at `lands` s
//
// Mono Float32Arrays at 48 kHz, in pascals at 1 m, like touch.js. `from` and `to` are seconds of the way.
import { RATE } from '/lib/sing/voice.js';
import { bar, blow, dice, drop, lay, panel, rings } from '/lib/foley/touch.js';

/** The board: a slab of slate glued to wood on a wall, which takes nearly all its ring from it. */
export const slab = ({ long = 1.6, wide = 0.9, thick = 0.009 } = {}) => panel({ of: 'stone', long, wide, thick, rests: 0.4 });
const SLATE = slab(), at = (a, f) => { const i = Math.floor(f), u = f - i; return i < 0 || i + 1 >= a.length ? 0 : a[i] * (1 - u) + a[i + 1] * u; };

/** Chalk going over slate. `hop` as in the board's lay(): mm from one jump to the next. */
export function chalking(w, { on = SLATE, from = 0, to = w.seconds, hop = 0, long = 0.07, seed = 1 } = {}) {
    const n = Math.max(1, Math.round((to - from) * RATE)), f = new Float32Array(n + RATE), rnd = dice(seed + 0.3), stick = bar({ of: 'chalk', long, wide: 0.01, thick: 0.009 }), bump = Float32Array.from({ length: 8192 }, () => rnd()), out = new Float32Array(n + RATE);
    // How well it bites, over mm of slate: in patches of a hand's breadth, of a thumb's, and of the chalk's own. (One size only would hum like a motor.)
    const slow = (x, q) => { const i = Math.floor(x), u = x - i, s = u * u * (3 - 2 * u); return bump[i + q & 8191] * (1 - s) + bump[i + 1 + q & 8191] * s; }, uneven = (mm) => 6 * (slow(mm / 97, 0) * slow(mm / 31, 900) * (0.35 + 0.65 * slow(mm / 11.3, 3000))) ** 1.2 + 0.1;
    let gone = 0, down = false, low = 0, nextGrain = 0, wasHop = 1;
    const land = (i, speed, mass) => { const b = blow(stick, on, { speed, mass, round: 0.0015 }); for (let k = 0; k < b.length && i + k < f.length; k++) f[i + k] += b[k]; };
    for (let i = 0; i < n; i++) {
        const j = (from + i / RATE) / w.step, a = Math.floor(j), p = at(w.press, j), speed = a + 1 < w.x.length ? Math.hypot(w.x[a + 1] - w.x[a], w.y[a + 1] - w.y[a]) / w.step : 0; // mm/s
        if (p > 0.02 && !down) { down = true; const k = Math.min(w.press.length - 1, a + 12); land(i, 0.16 + 0.55 * w.press[k] ** 2 * (0.8 + 0.4 * rnd()), 0.005); } else if (p <= 0) down = false;
        if (!down) continue;
        gone += speed / RATE; let bite = 1; if (hop) { const u = (gone / hop) % 1; if (u < wasHop && gone > 1) land(i, 0.12 + 0.14 * p, 0.002 + 0.002 * rnd()); wasHop = u; bite = u < 0.46 ? 1.3 - u : 0; }
        // One grain of slate after another, some two to the mm; the chalk gives way in crumbs, so that it is never even.
        if (gone >= nextGrain) { const c = uneven(gone); f[i] += bite * p * (speed / 400) ** 0.7 * c * (rnd() ** 3 * 2.2 + 0.1) * 3.4; nextGrain = gone + 0.2 + 0.7 * rnd(); }
    }
    // Chalk is soft: what is finer than its own crumbs it does not feel.
    for (let i = 0; i < f.length; i++) { low += (f[i] - low) * 0.6; f[i] = low; }
    lay(out, rings(on, f, { held: 0.02, seconds: 0.3, seed }), 0); lay(out, rings(stick, f, { held: 0.3, seconds: 0.1, seed: seed + 0.5 }), 0, 0.5);
    // So near the board all that is lower than the slab's own knock goes round it and is lost (measured on two real boards: 12 dB down at 500 Hz).
    const k = 1 - Math.exp(-2 * Math.PI * 900 / RATE); let a = 0; for (let i = 0; i < out.length; i++) { a += (out[i] - a) * k; out[i] = (out[i] - a) * 1.6; } return out;
}

/** The side of a fist, a thumb, a felt, rubbing: soft skin on slate, a breath that goes and comes with it. `size` 1 a fist, 0.35 a thumb. */
export function rubbed(w, { from = 0, to = w.seconds, size = 1, seed = 1 } = {}) {
    const n = Math.max(1, Math.round((to - from) * RATE)), out = new Float32Array(n), rnd = dice(seed + 0.7); let a = 0, b = 0, c = 0, soft = 0, wob = 0;
    for (let i = 0; i < n; i++) {
        const j = (from + i / RATE) / w.step, k = Math.floor(j), p = at(w.press, j), v = k + 1 < w.x.length ? Math.hypot(w.x[k + 1] - w.x[k], w.y[k + 1] - w.y[k]) / w.step / 1000 : 0; if (i % 6000 === 0) wob = 0.4 + 1.2 * rnd();
        soft += (p * Math.min(3, v) ** 1.2 * wob - soft) * 0.0012; const x = rnd() * 2 - 1, open = Math.min(0.4, 0.07 + 0.07 * v / Math.sqrt(size)); a += (x - a) * open; b += (a - b) * open; c += (b - c) * 0.018; out[i] = (b - c) * soft * 0.005 * size ** 0.6;
    }
    return out;
}

/** A stick that breaks under the hand, `high` m above a floor: the crack, then the piece that fell, which rolls. */
export function snap({ on = SLATE, high = 1.3, floor = panel({ of: 'wood', long: 3, wide: 2, thick: 0.022, rests: 0.1 }), seed = 1 } = {}) {
    const out = new Float32Array(3 * RATE), whole = bar({ of: 'chalk', long: 0.06, wide: 0.01, thick: 0.009 }), piece = bar({ of: 'chalk', long: 0.03, wide: 0.01, thick: 0.009 }), rnd = dice(seed + 0.9), lands = Math.sqrt(2 * high / 9.81);
    // What was bent lets go at once; then what is left in the hand strikes the board.
    lay(out, rings(whole, blow(whole, whole, { speed: 3.2, mass: 0.004, round: 0.0008 }), { held: 0.05, seconds: 0.2, seed }), 0, 1.6); lay(out, rings(on, blow(whole, on, { speed: 1.5, mass: 0.02, round: 0.002 }), { held: 0.03, seconds: 0.4, seed }), 0.012);
    lay(out, drop(piece, floor, { from: high * 0.8, lively: 0.42, held: [0.02, 0.05], round: 0.003, seconds: 0.4, seed: seed + 2 }), lands); let t = lands + 1.0, gap = 0.05; for (let i = 0; i < 9; i++) { lay(out, rings(floor, blow(piece, floor, { speed: 0.09 * (1 - i / 11), mass: 0.003, round: 0.002 }), { held: 0.06, seconds: 0.15, seed: seed + 3 + (i % 3) * 0.2 }), t); t += gap * (0.9 + 0.2 * rnd()); gap *= 1.17; }
    return { sound: out, lands };
}
