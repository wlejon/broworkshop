// teeth.js — wheels and pinions that roll on one another as a clock's do, and how they lie to each other.
//
//   import { wheelTeeth, leaves, meshed } from '/lib/clockwork/teeth.js';
//   const W = wheelTeeth(64, 0.12, 8), P = leaves(8, 0.12);     // { line, half, tip, root, pitch }
//   const at = meshed(W, angle, P, way, turning);                // how far the pinion is turned
//
// A wheel's tooth is straight below its pitch circle and above it is the curve a point of a circle half
// as big as its pinion draws rolling round it (an epicycloid): against a pinion's straight leaves that
// drives without a tremble, one turn of the wheel giving n1 / n2 of the pinion at every moment and not
// only from tooth to tooth. `line` is the outline, [x, y] anticlockwise, a tooth's middle on the x axis.
const TAU = 2 * Math.PI, turned = ([x, y], a) => { const c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c]; };

/** All `n` of a tooth whose one side is `side`: [radius, angle from its middle] from root to tip. */
function round(n, side) {
    const out = [], tooth = [...side.map(([r, a]) => [r, -a]), ...[...side].reverse().filter(([, a]) => a > 1e-6)];
    for (let k = 0; k < n; k++) for (const [r, a] of tooth) { const t = a + k * TAU / n; out.push([r * Math.cos(t), r * Math.sin(t)]); }
    return out;
}

/**
 * A wheel of `n` teeth, module `m` (its pitch circle is n * m across), cut to drive a pinion of `mate` leaves.
 * `broad` is how much of the pitch a tooth has, `fine` how many points a curve is drawn with.
 */
export function wheelTeeth(n, m, mate, { broad = 0.5, fine = 7 } = {}) {
    if (!(mate >= 5)) throw new Error('wheelTeeth: it is cut for the pinion it drives; how many leaves has that? (5 or more)');
    const pitch = n * m / 2, roll = mate * m / 4, half = broad * Math.PI / n, curve = [];
    // The curve leans over the tooth until it comes to its middle: there the two sides meet.
    const at = (t) => { const x = (pitch + roll) * Math.cos(t) - roll * Math.cos((pitch + roll) / roll * t), y = (pitch + roll) * Math.sin(t) - roll * Math.sin((pitch + roll) / roll * t); return [Math.hypot(x, y), half - Math.atan2(y, x)]; };
    let lo = 0, hi = Math.PI * roll / pitch; if (at(hi)[1] < 0) for (let i = 0; i < 50; i++) { const t = (lo + hi) / 2; if (at(t)[1] > 0) lo = t; else hi = t; } else lo = hi;
    // Its point is rounded off a little, as any that is polished.
    for (let i = 0; i <= fine; i++) curve.push(at(lo * 0.93 * (i / fine) ** 0.6)); const [r, a] = curve.at(-1); curve.push([r + a * r * 0.45, a * 0.55], [r + a * r * 0.62, 0]);
    const root = pitch - 1.35 * m; return { n, m, half, pitch, root, tip: curve.at(-1)[0], line: round(n, [[root, Math.PI / n * 0.99], [root, half * 1.02], ...curve]) };
}

/** A pinion of `n` leaves, straight-sided, their ends round. */
export function leaves(n, m, { broad = n > 10 ? 0.4 : 0.34, fine = 5 } = {}) {
    const pitch = n * m / 2, half = broad * Math.PI / n, wide = pitch * half, root = pitch - 1.75 * m, side = [];
    for (let i = 0; i <= fine; i++) { const a = i / fine * Math.PI / 2; side.push([pitch + wide * 0.85 * Math.sin(a), half * Math.cos(a)]); }
    return { n, m, half, pitch, root, tip: side.at(-1)[0], line: round(n, [[root, Math.min(half * 1.25, Math.PI / n * 0.9)], [root * 0.85 + pitch * 0.15, half], ...side]) };
}

/** How far apart the two lie. */
export const apart = (a, b) => a.pitch + b.pitch;

/**
 * How far `b` is turned when `a`, which drives it, is at `angle`: tooth touching leaf, not only between
 * two. `way` is the direction from a to b, `turning` +1 if a goes anticlockwise, -1 if clockwise.
 */
export const meshed = (a, angle, b, way, turning = 1) => way + Math.PI - turning * b.half - (angle + turning * a.half - way) * a.n / b.n;
export { turned };
