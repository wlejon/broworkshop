// space.js — how far apart letters stand, by the white between them.
//
//   import { space, kernPairs } from '/lib/type/space.js';
//   const { left, right } = space(glyph, { zone: [0, 490], white: 92, deep: 90 });
//
// Type is even when the white between any two letters looks as much as inside them,
// not when the gaps are equal: a round letter stands closer than a straight one, and
// an open one closer still. Each side's white is measured level by level over the
// height that counts, no deeper than an eye goes in, and made the same.

/** At each level, the furthest left and right a glyph reaches; null where there is nothing. */
export function edges({ contours }, levels) {
    return levels.map((y) => {
        let lo = Infinity, hi = -Infinity;
        for (const c of contours) for (let i = 0; i < c.length; i++) {
            const [ax, ay] = c[i], [bx, by] = c[(i + 1) % c.length];
            if ((ay > y) !== (by > y)) { const x = ax + (y - ay) / (by - ay) * (bx - ax); if (x < lo) lo = x; if (x > hi) hi = x; }
        }
        return hi < lo ? null : [lo, hi];
    });
}
export const levelsOf = ([from, to], n = 40) => Array.from({ length: n }, (_, i) => from + (to - from) * (i + 0.5) / n);

/** The room to leave at each side of a glyph. `zone` the heights that count, `white` the mean white a side has, `deep` how far in it is counted. */
export function space(glyph, { zone, white, deep }) {
    const e = edges(glyph, levelsOf(zone)), there = e.filter(Boolean);
    if (!there.length) return { left: white * 0.6, right: white * 0.6 };
    const lo = Math.min(...there.map((v) => v[0])), hi = Math.max(...there.map((v) => v[1]));
    const mean = (f) => e.reduce((s, v) => s + Math.min(deep, v ? f(v) : deep), 0) / e.length;
    // (lo, hi: the furthest within the zone. What hangs out above or below it may overhang.)
    return { left: white - mean((v) => v[0] - lo) - lo, right: white - mean((v) => hi - v[1]) + hi };
}

/**
 * What to take from (or give to) pairs of letters: [{ left, right, by }]. Glyphs are
 * { name, contours, advance } as they stand in the font (0 the pen's place); `zoneOf(a, b)`
 * the heights that count for two; `even` the mean white two straight letters have; `near`
 * the least gap at any level.
 */
export function kernPairs(lefts, rights, { zoneOf, even, deep, near, least = 6, most = 120, trust = 0.75 }) {
    const out = [], known = new Map();
    const at = (g, zone) => { const k = g.name + zone; if (!known.has(k)) known.set(k, edges(g, levelsOf(zone))); return known.get(k); };
    const all = (g) => { const k = g.name + '*'; if (!known.has(k)) known.set(k, edges(g, levelsOf([-260, 960], 122))); return known.get(k); };
    for (const a of lefts) for (const b of rights) {
        const zone = zoneOf(a, b), l = at(a, zone), r = at(b, zone);
        let sum = 0;
        for (let i = 0; i < l.length; i++) sum += Math.min(deep, l[i] ? a.advance - l[i][1] : deep) + Math.min(deep, r[i] ? r[i][0] : deep);
        let by = -(sum / l.length - even) * trust;
        // Never so near that they touch, looking a little up and down as well.
        let gap = Infinity; const A = all(a), B = all(b);
        for (let i = 0; i < A.length; i++) if (A[i]) for (let j = Math.max(0, i - 3); j <= Math.min(B.length - 1, i + 3); j++) if (B[j]) gap = Math.min(gap, a.advance - A[i][1] + B[j][0]);
        if (gap + by < near) by = near - gap;
        by = Math.round(Math.max(-most, Math.min(most * 0.5, by)));
        if (Math.abs(by) >= least) out.push({ left: a.name, right: b.name, by });
    }
    return out;
}
