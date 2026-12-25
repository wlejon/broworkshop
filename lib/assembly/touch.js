// lib/assembly/touch.js — what two parts share where they are, and what a straight line goes
// through: the questions that bolts, ranges of motion and the order of assembly ask.

import { between, inverse, len, place, turn, within } from '../mechanism/pose.js';
import { solidAt } from '../mechanism/machine.js';

const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

/** How far apart the boxes of two parts are, the second's box seen from the first and boxed again. */
export function boxGap(p, rel, q) {
    const half = q.size.map((v) => v / 2), mid = place(rel, q.min.map((v, i) => v + half[i]));
    const wide = AXES.map((_, i) => AXES.reduce((s, e, k) => s + Math.abs(turn(rel.q, e)[i]) * half[k], 0));
    return len([0, 1, 2].map((i) => Math.max(0, p.min[i] - (mid[i] + wide[i]), mid[i] - wide[i] - p.max[i])));
}

/**
 * What two solids at their places share: null, or { volume, depth (mm, how thick it is), at (in
 * the world), size }. Two round faces of one size share a sliver, as facets do not lie on each
 * other: what is thinner than that is no clash.
 */
export function shared(P, poseP, Q, poseQ, { volume = 0.01 } = {}) {
    const rel = within(inverse(poseP), poseQ);
    if (boxGap(P.bounds, rel, Q.bounds) > 0) return null;
    const there = solidAt(Q, rel), r = P.interference(there);
    if (!(r.volume > volume)) return null;
    const size = r.bounds.size, sliver = Math.min(0.06, 0.02 + 0.0006 * Math.max(...size));
    let depth;
    // Twice the volume over the surface is how thick something thin is. Where it is too small to be made a solid of, its box says.
    try { const both = P.intersect(there); depth = 2 * both.volume / both.area; } catch { depth = r.volume / Math.max(1e-9, Math.max(size[0] * size[1], size[1] * size[2], size[0] * size[2])); }
    return depth > sliver ? { volume: r.volume, depth, at: place(poseP, r.center), size } : null;
}

/**
 * What a straight line goes through in a part, from a place in the world along a direction:
 * [{ from, to, full }] in mm from that place, on its way. It is asked with a rod of a radius, so a
 * slanted face counts from its first touch to its last; `full` is how much of the rod is
 * filled between: little where there is a hole.
 */
export function through(solid, pose, at, way, radius) {
    const from = { p: at, q: between([0, 0, 1], way) }, there = solidAt(solid, within(inverse(from), pose)), { min, max } = there.bounds;
    if (min[0] > radius || max[0] < -radius || min[1] > radius || max[1] < -radius) return [];
    let cut;
    try { cut = there.intersect(bro.cad.cylinder(radius, max[2] - min[2] + 2, { at: [0, 0, min[2] - 1] })); } catch { return []; }
    return cut.lumps().map((l) => { const b = l.bounds, long = b.max[2] - b.min[2]; return { from: b.min[2], to: b.max[2], full: l.volume / (Math.PI * radius * radius * long) }; })
        .filter((s) => s.to - s.from > 0.02).sort((a, b) => a.from - b.from);
}
