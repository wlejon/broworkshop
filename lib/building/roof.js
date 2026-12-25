// roof.js: a roof over an outline: flat, a shed, gables or hips, with its valleys where wings meet.
//
//   roofOver({ kind, pitch, overhang, ridge, fall }, outline)
//
// `outline` is the outer face of the walls below. Heights are the underside of the roof over the top of
// those walls: nothing where a slope comes down on them, less under the eaves beyond. A right-angled outline
// of any shape is roofed by its greatest rectangles, each with its own ridge, the higher roof winning.

import { add, areaOf, boxOf, clip, clipTo, cross, dist, dot, edgesOf, left, minus, offsetRing, RAD, sub, tidy, unit, turned } from './plane.js';

export const ROOFS = ['flat', 'shed', 'gable', 'hip'];
const at = (plane, p) => plane[0] * p[0] + plane[1] * p[1] + plane[2];

export function roofOver({ kind = 'gable', pitch = 35, overhang = kind === 'flat' ? 0 : 0.4, ridge = 'long', fall } = {}, outline) {
    if (!ROOFS.includes(kind)) throw new RangeError(`building: '${kind}' is not a roof: ${ROOFS.join(', ')}`);
    if (kind !== 'flat' && !(pitch > 0 && pitch < 75)) throw new RangeError('building: a roof is pitched by 1 to 75 degrees');
    const eaves = overhang > 0 ? offsetRing(outline, overhang) : tidy(outline), rise = Math.tan(pitch * RAD);
    let facets;
    if (kind === 'flat') facets = [{ ring: eaves, plane: [0, 0, 0] }];
    else if (kind === 'shed') {
        const long = longest(eaves), down = fall === undefined ? [long.d[1], -long.d[0]] : turned(90 - fall), low = Math.max(...outline.map((p) => dot(p, down)));
        facets = [{ ring: eaves, plane: [-down[0] * rise, -down[1] * rise, low * rise] }];
    } else facets = sloped(kind, eaves, rise, overhang * rise, ridge);
    return new Roof({ kind, pitch: kind === 'flat' ? 0 : pitch, overhang, eaves, facets });
}

function longest(ring) {
    let best = null;
    for (const [a, b] of edgesOf(ring)) if (!best || dist(a, b) > best.l + 1e-6) best = { l: dist(a, b), d: unit(sub(b, a)) };
    return best;
}

function sloped(kind, eaves, rise, drop, ridge) {
    const { d } = longest(eaves), n = left(d), to = (p) => [dot(p, d), dot(p, n)], back = (p) => [p[0] * d[0] + p[1] * n[0], p[0] * d[1] + p[1] * n[1]];
    const own = eaves.map(to), square = edgesOf(own).every(([a, b]) => Math.abs(a[0] - b[0]) < 1e-3 || Math.abs(a[1] - b[1]) < 1e-3);
    // A plane over the turned axes, over the plan's.
    const level = ([a, b, c]) => [a * d[0] + b * n[0], a * d[1] + b * n[1], c - drop];
    const give = (list) => list.map((f) => ({ ring: tidy(f.ring.map(back)), plane: level(f.plane) })).filter((f) => f.ring.length > 2);
    if (square) return give(over(rectangles(own), kind, rise, ridge));
    const convex = edgesOf(own).every(([a, b], i) => cross(sub(b, a), sub(own[(i + 2) % own.length], b)) > -1e-9);
    if (kind === 'gable') {
        const { lo, hi } = boxOf(own);
        return give(slopes('gable', [...lo, ...hi], rise, ridge).map((f) => ({ ...f, ring: clipTo(own, f.ring) })));
    }
    if (!convex) throw new RangeError('building: a hipped roof goes over a right-angled or a convex outline; give this one a gable, a shed or a flat roof');
    // Each eave has the ground that is nearer to it than to the others.
    const planes = edgesOf(own).map(([a, b]) => { const m = left(unit(sub(b, a))); return [m[0] * rise, m[1] * rise, -dot(m, a) * rise]; });
    return give(planes.map((p, i) => ({ plane: p, ring: planes.reduce((r, q, j) => (j === i || r.length < 3 ? r : clip(r, [q[0] - p[0], q[1] - p[1], q[2] - p[2]])), own) })));
}

/** The greatest rectangles within a right-angled ring: [x0, y0, x1, y1]. */
export function rectangles(ring) {
    const pick = (k) => [...new Set(ring.map((p) => Math.round(p[k] * 1000) / 1000))].sort((a, b) => a - b).filter((v, i, l) => i === 0 || v - l[i - 1] > 2e-3);
    const xs = pick(0), ys = pick(1), full = (i, j) => { const p = [(xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2]; let odd = false; for (const [a, b] of edgesOf(ring)) if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (a[0] + b[0]) / 2) odd = !odd; return odd; };
    const cells = xs.slice(1).map((_, i) => ys.slice(1).map((__, j) => full(i, j)));
    const all = [];
    for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) {
        let top = ys.length - 1;
        for (let k = i; k + 1 < xs.length && cells[k][j]; k++) {
            let m = j;
            while (m < top && cells[k][m]) m++;
            top = m;
            all.push([i, j, k + 1, top]);
        }
    }
    const holds = (a, b) => a !== b && a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];
    return all.filter((r) => !all.some((o) => holds(o, r))).map(([a, b, c, e]) => [xs[a], ys[b], xs[c], ys[e]]);
}

// The slopes over one rectangle, as if it stood alone.
function slopes(kind, [x0, y0, x1, y1], rise, ridge) {
    const w = x1 - x0, h = y1 - y0, south = [0, rise, -y0 * rise], north = [0, -rise, y1 * rise], west = [rise, 0, -x0 * rise], east = [-rise, 0, x1 * rise];
    const c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    if (kind === 'gable') {
        const along = (w >= h - 1e-9) !== (ridge === 'short');   // the ridge runs along x
        if (along) { const y = (y0 + y1) / 2; return [{ plane: south, ring: [c[0], c[1], [x1, y], [x0, y]] }, { plane: north, ring: [[x0, y], [x1, y], c[2], c[3]] }]; }
        const x = (x0 + x1) / 2;
        return [{ plane: west, ring: [c[0], [x, y0], [x, y1], c[3]] }, { plane: east, ring: [[x, y0], c[1], c[2], [x, y1]] }];
    }
    const m = Math.min(w, h) / 2, i = [[x0 + m, y0 + m], [x1 - m, y0 + m], [x1 - m, y1 - m], [x0 + m, y1 - m]];
    return [south, east, north, west].map((plane, k) => ({ plane, ring: tidy([c[k], c[(k + 1) % 4], i[(k + 1) % 4], i[k]]) }));
}

// The roofs of all rectangles, each only where no other is higher.
function over(rects, kind, rise, ridge) {
    const list = kind === 'gable' ? shortened(rects, ridge) : rects;
    const all = list.flatMap((r, k) => slopes(kind, r, rise, ridge).map((f) => ({ ...f, k })));
    return all.flatMap((f, i) => {
        let pieces = [f.ring];
        all.forEach((g, j) => {
            if (g.k === f.k || !pieces.length) return;
            const more = g.plane.map((v, k) => v - f.plane[k]);
            let above = g.ring;
            if (more.every((v) => Math.abs(v) < 1e-7)) { if (j > i) return; } else if (Math.abs(more[0]) + Math.abs(more[1]) < 1e-9) { if (more[2] < 0) return; } else above = clip(g.ring, more);
            if (above.length < 3 || areaOf(above) < 1e-6) return;
            pieces = pieces.flatMap((p) => minus(p, above, 1e-5));
        });
        return pieces.map((ring) => ({ ring, plane: f.plane }));
    });
}

// A wing's ridge ends at the ridge it runs into, and does not come out as a gable on the far side.
function shortened(rects, ridge) {
    const along = (r) => ((r[2] - r[0] >= r[3] - r[1] - 1e-9) !== (ridge === 'short') ? 0 : 1);
    return rects.map((b, i) => {
        const u = along(b), v = 1 - u, out = b.slice(), wide = b[v + 2] - b[v];
        rects.forEach((a, j) => {
            if (i === j || along(a) === u || a[v] > b[v] + 1e-6 || a[v + 2] < b[v + 2] - 1e-6) return;
            const span = a[u + 2] - a[u], ridgeAt = (a[u] + a[u + 2]) / 2;
            if (span < wide - 1e-6 || (span < wide + 1e-6 && j > i)) return;
            if (Math.abs(a[u] - b[u]) < 1e-6) out[u] = Math.max(out[u], ridgeAt);
            if (Math.abs(a[u + 2] - b[u + 2]) < 1e-6) out[u + 2] = Math.min(out[u + 2], ridgeAt);
        });
        return out;
    });
}

export class Roof {
    constructor(given) {
        Object.assign(this, given);
        this.lines = linesOf(this.facets);
        this.top = Math.max(...this.facets.flatMap((f) => f.ring.map((p) => at(f.plane, p))));
        this.low = Math.min(...this.facets.flatMap((f) => f.ring.map((p) => at(f.plane, p))));
        /** m2 of roof as it slopes, and as it lies on the ground. */
        this.area = this.facets.reduce((n, f) => n + areaOf(f.ring) * Math.hypot(1, f.plane[0], f.plane[1]), 0);
        this.covers = areaOf(this.eaves);
    }
    /** The underside over a place, over the top of the walls; `edge` metres outside of the roof still count. */
    heightAt(p, edge = 0.02) {
        let best = null;
        for (const f of this.facets) if (edgesOf(f.ring).every(([a, b]) => cross(unit(sub(b, a)), sub(p, a)) > -edge)) { const z = at(f.plane, p); if (best === null || z > best) best = z; }
        return best === null ? 0 : best;
    }
    /** The underside along a line from a to b: [[metres from a, height], ...] with a point at each bend. */
    along(a, b) {
        const l = dist(a, b), d = unit(sub(b, a)), stops = new Set([0, l]);
        for (const f of this.facets) for (const [p, q] of edgesOf(f.ring)) {
            const s = cross(d, sub(p, a)), t = cross(d, sub(q, a));
            if ((s > 1e-6 && t > 1e-6) || (s < -1e-6 && t < -1e-6)) continue;
            if (Math.abs(s - t) < 1e-9) continue;
            const x = dot(sub(add(p, sub(q, p), s / (s - t)), a), d);
            if (x > 1e-4 && x < l - 1e-4) stops.add(Math.round(x * 1e6) / 1e6);
        }
        const list = [...stops].sort((x, y) => x - y).map((x) => [x, this.heightAt(add(a, d, x))]);
        return list.filter((p, i) => i === 0 || i === list.length - 1 || Math.abs((list[i + 1][1] - p[1]) * (p[0] - list[i - 1][0]) - (p[1] - list[i - 1][1]) * (list[i + 1][0] - p[0])) > 1e-6);
    }
}

/**
 * The lines of a roof: { a, b, kind, facet }, 'edge' where it ends and 'ridge' where two slopes meet
 * (hips and valleys too). Pieces of one slope have none between them.
 */
function linesOf(facets) {
    const out = [];
    facets.forEach((f, i) => {
        for (const [a, b] of edgesOf(f.ring)) {
            const d = unit(sub(b, a)), l = dist(a, b), taken = [];
            if (l < 1e-4) continue;
            facets.forEach((g, j) => {
                if (i === j) return;
                for (const [p, q] of edgesOf(g.ring)) {
                    if (Math.abs(cross(d, sub(p, a))) > 2e-3 || Math.abs(cross(d, sub(q, a))) > 2e-3) continue;
                    const s = dot(sub(q, a), d), t = dot(sub(p, a), d);   // it runs the other way
                    if (t - s < 1e-4 || t < 1e-4 || s > l - 1e-4) continue;
                    const same = f.plane.every((v, k) => Math.abs(v - g.plane[k]) < 1e-6);
                    taken.push([Math.max(0, s), Math.min(l, t), same, j]);
                }
            });
            taken.sort((x, y) => x[0] - y[0]);
            let from = 0;
            const line = (s, t, kind) => { if (t - s > 2e-3) out.push({ a: add(a, d, s), b: add(a, d, t), kind, facet: f }); };
            for (const [s, t, same, j] of taken) {
                line(from, s, 'edge');
                if (!same && i < j) line(Math.max(from, s), t, 'ridge');
                from = Math.max(from, t);
            }
            line(from, l, 'edge');
        }
    });
    return out;
}
export const heightOn = at;
