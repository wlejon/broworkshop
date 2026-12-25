// turning.js — how far a body in the air turns by changing its shape. Nothing pushes it, so all its turning added up is nothing at every moment.
//
// Two ways, each a sum that can be done on paper.
//
// By its legs: a front and a hind half on one axis, twisted against each other. The half that is harder to turn turns less.
// By its back: two halves joined at an angle, each rolling about its own middle line, neither twisted against the other. The bend
// points at the belly, a side, the back, the other side; while the halves roll one way the whole body swings the other way, and less.

/** How hard a half is to turn: legs in, 1; legs out, this much. */
export const LEGS = 2.6;
/** How much harder a half is to turn end over end than to roll about its own middle line. */
export const LONG = 3;

const hard = (out) => 1 + (LEGS - 1) * out;

/** Twisting the front `by` radians further than the hind half: how far each turns, with their legs so far out (0 to 1). */
export function twist(by, frontOut, hindOut) { const f = hard(frontOut), h = hard(hindOut); return { front: by * h / (f + h), hind: -by * f / (f + h) }; }

/** With each half `b` radians out of line, how much of its rolling the whole body keeps: 1 less what it swings back by. */
export function kept(b) { const c = Math.cos(b), s = Math.sin(b); return 1 - c / (c * c + LONG * s * s); }

/**
 * Every bend of the back is a place on a round map: straight in the middle, bent further out, and which way is where the bend points, 0 to its
 * belly. How far out is chosen so that a line round any patch of it turns the body by twice the patch, wherever it lies and whatever its shape.
 */
export const outTo = (b) => Math.sqrt(kept(b));
/** The bend at a distance on the map, radians each half. */
export function bendAt(out) { let a = 0, b = 1.5; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (outTo(m) < out) a = m; else b = m; } return a; }

/** From one place on the map to another, straight: how far the body turns. */
export const step = ([ax, ay], [bx, by]) => ay * bx - ax * by;

/** The bend whose whole round is worth half a turn. */
export const HALF = bendAt(Math.SQRT1_2);

const ease = (t) => { const q = Math.min(1, Math.max(0, t)); return q * q * q * (q * (6 * q - 15) + 10); };
/** A fall: at `t`, 0 to 1, where on the map the cat is and how far it has turned. It bends to its belly, goes once round and comes straight. */
export const fall = (() => {
    const n = 600, at = (t) => { const o = ease(t / 0.24) * ease((1 - t) / 0.24), a = 2 * Math.PI * ease((t - 0.06) / 0.88); return [o * Math.cos(a), o * Math.sin(a)]; }, path = Array.from({ length: n + 1 }, (_, i) => at(i / n)), turns = [0];
    for (let i = 1; i <= n; i++) turns.push(turns[i - 1] + step(path[i - 1], path[i])); const k = Math.sqrt(Math.PI / -turns[n]);      // round just as much of the map as half a turn takes
    return Object.assign((t) => { const q = Math.min(1, Math.max(0, t)) * n, i = Math.min(n - 1, Math.floor(q)), f = q - i, mix = (a, b) => a + (b - a) * f; return { place: [0, 1].map((j) => mix(path[i][j], path[i + 1][j]) * k), turn: mix(turns[i], turns[i + 1]) * k * k }; }, { path: path.map((p) => p.map((q) => q * k)) });
})();
