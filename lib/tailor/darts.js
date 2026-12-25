// lib/tailor/darts.js — a dart moved: closed where it is and opened somewhere else, by turning the paper
// between the two places about the point it aims at. The shape of the bodice stays the same.

import { add, along, angle, cross, curve, dist, dot, lengthOf, mul, part, sub, turned, unit } from './curve.js';

/** Where a bust dart can go, in words. 'hem': it is let out below as width. */
export const DARTS = { side: 'at the sides', shoulder: 'at the shoulders', armhole: 'at the armholes', waist: 'at the waist', hem: 'let out into the hem' };

/**
 * The dart `width` wide with its middle `at` cm along the edge `from` of a closed piece, aimed at `apex`, goes to
 * `place` cm along the edge `to`. It ends `short` cm before the apex. With `flare` it is no dart any more: the edge gets wider.
 */
export function moveDart(q, { from, at, width, apex, to, place, short = 3, flare = false }) {
    const names = [...q.edges.keys()], i = names.indexOf(from), j = names.indexOf(to), S = q.edge(from), T = q.edge(to), all = lengthOf(S.line), a = along(S.line, at - width / 2).p, b = along(S.line, at + width / 2).p;
    if (i === j) throw new RangeError(`tailor: the dart is on '${from}' already`);
    // Both legs are as long as each other when the point lies on the line between them.
    const n = unit(sub(b, a)), P = sub(apex, mul(n, dot(sub(apex, mul(add(a, b), 0.5)), n))), wide = angle(sub(a, P), sub(b, P)), sense = Math.sign(cross(sub(b, P), sub(a, P))) || 1;
    // What lies between the old place and the new one is turned: onwards from the dart, or back from it.
    const onwards = j > i, turn = (p) => turned(p, onwards ? sense * wide : -sense * wide, P), first = part(T.line, 0, place), rest = part(T.line, place, lengthOf(T.line)), lower = part(S.line, 0, at - width / 2), upper = part(S.line, at + width / 2, all);
    for (let k = Math.min(i, j) + 1; k < Math.max(i, j); k++) { const e = q.edge(names[k]); if (e.fold) throw new RangeError(`tailor: a dart cannot go past the fold '${names[k]}'`); e.line = e.line.map(turn); }
    S.line = onwards ? [...lower, ...upper.map(turn).slice(1)] : [...lower.map(turn), ...upper.slice(1)];
    const one = onwards ? first.map(turn) : first, two = onwards ? rest : rest.map(turn);
    T.line = [...one, ...two];
    q.start = [...q.edges.values()][0].line[0];
    if (flare) {
        // The gap becomes width: one smooth line that meets the side at a right angle again.
        const end = T.line[T.line.length - 1], d = sub(S.line[1], S.line[0]);
        T.line = curve(T.line[0], [1, 0], end, [d[1], -d[0]], 0.33);
        S.line[0] = end;
        return q;
    }
    const s = lengthOf(one), open = dist(one[one.length - 1], two[0]);
    return q.take(to, { at: s + open / 2, width: open, depth: Math.max(3, dist(mul(add(one[one.length - 1], two[0]), 0.5), P) - short) });
}
