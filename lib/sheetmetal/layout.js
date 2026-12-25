// lib/sheetmetal/layout.js — what bends do to the flat parts beside them: an outline whose
// edges give way to bends, with reliefs where a bend ends within an edge, the outline of a
// flange, and the outline of the whole sheet laid flat.

import { less } from './difference.js';
import { areaOf, crossing, joined, lengthOf, mapped, meet, pointsOf, snapped, startOf, turned } from './rings.js';

const RAD = Math.PI / 180;
const two = (v) => (Array.isArray(v) ? v : [v, v]);
const mm = (v) => String(+v.toFixed(2));

// Where along an edge a bend begins and ends: from `a` to `b` there is edge, `l` is all of it.
function spanOf(s, a, b, l) {
    if (s.wide) return [l / 2 + s.at + s.wide[0], l / 2 + s.at + s.wide[1]];
    return [a + s.inset[0], b - s.inset[1]];
}

/**
 * A ring whose edges are bent: `bends` have { name, edge, back (how far the bend line is
 * behind the edge), inset or wide and at, relief: { kind, width, depth } }. The pieces that
 * are bend lines have `bend`.
 */
export function settle(ring, bends, where) {
    if (!bends.length) return ring;
    const n = ring.length, of = ring.map(() => []), start = ring.map(() => 0), end = ring.map(() => 0);
    const line = ring.map((q) => {
        if (q.k !== 0) return null;
        const l = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]), d = [(q.b[0] - q.a[0]) / l, (q.b[1] - q.a[1]) / l].map((v) => (Math.abs(v) < 1e-12 ? 0 : Math.abs(Math.abs(v) - 1) < 1e-12 ? Math.sign(v) : v));
        return { l, d, n: [d[1], -d[0]] };
    });
    for (const s of bends) of[ring.findIndex((q) => q.k === 0 && q.name === s.edge)].push(s);
    const ends = new Map();     // whether a bend goes to the start and to the end of its edge
    of.forEach((list, i) => {
        if (!list.length) return;
        const { l } = line[i], span = (s) => spanOf(s, 0, l, l), near = (s) => (s.relief.kind === 'none' ? 1e-6 : s.relief.width + 1e-6);
        list.sort((a, b) => span(a)[0] - span(b)[0]);
        for (const s of list) ends.set(s, [false, false]);
        const first = list[0], last = list[list.length - 1];
        if (span(first)[0] <= near(first)) { ends.get(first)[0] = true; start[i] = first.back; }
        if (l - span(last)[1] <= near(last)) { ends.get(last)[1] = true; end[i] = last.back; }
    });
    const nameOf = (i) => (of[i].length ? `'${of[i][0].name}'` : `the edge '${ring[i].name || i + 1}'`);
    const corner = ring.map((q, i) => {
        const j = (i + n - 1) % n;
        if (!end[j] && !start[i]) return startOf(q);
        const back = (k, by) => [ring[k].a[0] - line[k].n[0] * by, ring[k].a[1] - line[k].n[1] * by];
        const p = line[i] && line[j] && meet(back(j, end[j]), line[j].d, back(i, start[i]), line[i].d);
        if (!p) throw new RangeError(`sheetmetal: ${nameOf(end[j] ? j : i)} on ${where} goes to a corner that is round or straight; give it an inset, so that it ends with a relief`);
        return snapped(p);
    });
    const out = [];
    ring.forEach((q, i) => {
        const A = corner[i], B = corner[(i + 1) % n];
        if (!line[i]) { out.push(q); return; }
        const { l, d, n: o } = line[i], along = (p) => (p[0] - q.a[0]) * d[0] + (p[1] - q.a[1]) * d[1], tA = along(A), tB = along(B);
        if (q.slack && Math.abs(tB - tA) < 1e-6) return;
        if (!(tB - tA > 1e-3)) throw new RangeError(`sheetmetal: the bends beside the edge '${q.name || i + 1}' on ${where} leave nothing of it`);
        if (!of[i].length) { out.push({ ...q, a: A, b: B }); return; }
        const at = (t, deep) => snapped([q.a[0] + d[0] * t - o[0] * deep, q.a[1] + d[1] * t - o[1] * deep]);
        let cur = A, from = tA;
        const go = (p, name) => { if (Math.hypot(p[0] - cur[0], p[1] - cur[1]) > 1e-6) { out.push({ k: 0, a: cur, b: p, name }); cur = p; } };
        for (const s of of[i]) {
            const [lo, hi] = spanOf(s, tA, tB, l), [first, last] = ends.get(s), { kind, width, depth } = s.relief, wide = kind === 'none' ? 0 : width;
            if (!(hi - lo > 1e-3)) throw new RangeError(`sheetmetal: nothing is left of '${s.name}' on ${where}: its insets take all of the edge`);
            if (lo - (first ? 0 : wide) < from - 1e-6 || hi + (last ? 0 : wide) > tB + 1e-6) throw new RangeError(`sheetmetal: '${s.name}' on ${where} has no room: it needs the edge from ${mm(lo - (first ? 0 : wide))} to ${mm(hi + (last ? 0 : wide))} mm, and has ${mm(from)} to ${mm(tB)}`);
            // Down one side of the slot beside the bend, and up the other.
            const slot = (t, up) => {
                if (wide && kind === 'round') {
                    const low = Math.max(s.back + depth - wide / 2, 0);
                    go(at(t, low), 'relief');
                    const b = at(t + wide, low);
                    out.push({ k: 1, a: cur, b, c: at(t + wide / 2, low), sweep: -Math.PI, name: 'relief' });
                    cur = b;
                } else if (wide) { go(at(t, s.back + depth), 'relief'); go(at(t + wide, s.back + depth), 'relief'); }
                go(at(t + wide, up), 'relief');
            };
            if (!first) { go(at(lo - wide, 0), q.name); slot(lo - wide, s.back); }
            go(at(lo, s.back), q.name);
            const b = at(hi, s.back);
            out.push({ k: 0, a: cur, b, name: 'bend', bend: s });
            cur = b;
            if (!last) slot(hi, 0);
            from = last ? hi : hi + wide;
        }
        go(B, q.name);
    });
    const pts = pointsOf(out), bad = crossing(pts, pts);
    if (bad) throw new RangeError(`sheetmetal: the bends on ${where} run into each other at ${bad.map(mm).join(', ')}`);
    return out;
}

/** A flange with straight sides, `w` wide at its bend, in its own [u, v]: u along the bend from the right, v away from it. */
export function plainFlange(w, high, { reach, taper, name }) {
    const [left, right] = reach, [tl, tr] = two(taper).map((a) => high * Math.tan(a * RAD)), wide = w + left + right - tl - tr;
    if (!(high > 1e-3)) throw new RangeError(`sheetmetal: '${name}' is not as high as its bend: ${mm(high)} mm would be left of it`);
    if (!(wide > 1e-3)) throw new RangeError(`sheetmetal: '${name}' comes to a point before its end: less taper, or less height`);
    const pts = [[0, 0], [w, 0], [w + left, 0], [w + left - tl, high], [tr - right, high], [-right, 0]].map(snapped), names = ['bend', 'ear', 'left', 'end', 'right', 'ear'];
    return pts.map((a, i) => ({ k: 0, a, b: pts[(i + 1) % 6], name: names[i], root: i === 0 })).filter((s) => Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) > 1e-9);
}

/**
 * A flange of a shape of its own, seen from outside: x to the right, y away from the bend,
 * from where the outer faces meet. Its lowest line is where it is bent, `back` higher.
 * { ring in [u, v], wide: [left, right] of the bend in x }.
 */
export function shapedFlange(ring, back, name) {
    ring = turned(ring);
    const low = Math.min(...pointsOf(ring).map((p) => p[1])), n = ring.length;
    const i = ring.findIndex((s) => s.k === 0 && Math.abs(s.a[1] - low) < 1e-6 && Math.abs(s.b[1] - low) < 1e-6);
    if (i < 0) throw new RangeError(`sheetmetal: the outline of '${name}' needs a straight lowest edge, where it is bent`);
    const before = ring[(i + n - 1) % n], after = ring[(i + 1) % n];
    const up = (s) => { const p = s.k === 0 && meet(s.a, [s.b[0] - s.a[0], s.b[1] - s.a[1]], [0, low + back], [1, 0]); if (!p || (s.a[1] - p[1]) * (s.b[1] - p[1]) > 1e-9) throw new RangeError(`sheetmetal: the sides of '${name}' beside its bend have to be straight for ${mm(back)} mm`); return snapped(p); };
    const l = up(before), r = up(after);
    const out = ring.map((s, k) => (k === i ? { ...s, a: l, b: r, name: 'bend', root: true } : s === before && s === after ? { ...s, a: r, b: l } : s === before ? { ...s, b: l } : s === after ? { ...s, a: r } : s));
    return { ring: out, wide: [l[0], r[0]] };
}

/** A panel's ring on the sheet laid flat, with what is bent from it in the place of each bend line. `panels` by name. */
export function laidOut(panel, ring, panels) {
    const { o, u, v } = panel.flat, to = (p) => [o[0] + u[0] * p[0] + v[0] * p[1], o[1] + u[1] * p[0] + v[1] * p[1]], out = [];
    for (const s of ring) {
        if (!s.bend) { out.push(...mapped([s], to)); continue; }
        // Over the bend, round the flange, and back over the bend.
        const child = panels.get(s.bend.name), own = child.rings[0], i = own.findIndex((q) => q.root), round = laidOut(child, [...own.slice(i + 1), ...own.slice(0, i)], panels);
        const a = to(s.a), b = to(s.b);
        out.push({ k: 0, a, b: startOf(round[0]), name: 'bend' }, ...round, { k: 0, a: lastOf(round), b, name: 'bend' });
    }
    return out;
}
const lastOf = (ring) => { const s = ring[ring.length - 1]; return s.k === 2 ? s.p[s.p.length - 1] : s.b; };

/**
 * The rings of a whole sheet: { outer, holes }, and how long the cut is. `across`: rings that
 * are cut from all of it; `whole` is the outer ring before that.
 */
export function blank(base, panels, across = []) {
    const whole = joined(laidOut(base, base.rings[0], panels)), own = [...panels.values()].flatMap((p) => p.rings.slice(1).map((r) => joined(laidOut(p, r, panels))));
    const all = across.reduce((rings, c) => less(rings, c.ring), [whole, ...own]), outers = all.filter((r) => areaOf(r) > 0), holes = all.filter((r) => areaOf(r) < 0);
    if (outers.length !== 1) throw new RangeError(`sheetmetal: what is cut from the sheet leaves ${outers.length || 'nothing'}${outers.length ? ' pieces' : ''} of it`);
    return { whole, outer: outers[0], holes, cut: all.reduce((n, r) => n + lengthOf(r), 0) };
}

/**
 * The outline of a flange, some of whose sides are bent too, made ready for that beside its
 * own bend: three bends meet there, and between the two on the flange a stretch is left free.
 * An ear that reaches over the corner goes; where there is none, the bend begins with a
 * relief. { ring, bends } for `settle`.
 */
export function clearOfRoot(ring, bends, least, where) {
    if (!bends.length) return { ring, bends };
    const i = ring.findIndex((s) => s.root);
    ring = [...ring.slice(i), ...ring.slice(0, i)];
    bends = [...bends];
    for (const after of [true, false]) {
        const n = ring.length, k = (j) => (after ? j : n - j), ear = ring[k(1)].name === 'ear' ? ring[k(1)] : null, e = ring[k(ear ? 2 : 1)];
        const mine = bends.map((s, j) => ({ s, j })).filter(({ s }) => e.k === 0 && s.edge === e.name);
        if (!mine.length) continue;
        const l = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]), up = [(e.b[0] - e.a[0]) / l, (e.b[1] - e.a[1]) / l], free = (s) => { const [lo, hi] = spanOf(s, 0, l, l); return after ? lo : l - hi; };
        const { s, j } = mine.reduce((m, q) => (free(q.s) < free(m.s) ? q : m)), gap = Math.max(s.relief.width, least), wide = s.relief.kind === 'none' ? 0 : s.relief.width;
        if (free(s) > gap + wide + 1e-6) continue;
        const reach = ear ? Math.hypot(ear.b[0] - ear.a[0], ear.b[1] - ear.a[1]) : 0;
        if (ear && reach >= s.back - 1e-6) {
            // From the end of its own bend straight up, and out to the side.
            const by = (gap / Math.abs(up[1])) * (after ? 1 : -1), root = after ? ear.a : ear.b, corner = after ? e.a : e.b, on = snapped([corner[0] + up[0] * by, corner[1] + up[1] * by]), turn = snapped([root[0], root[1] + gap]);
            const line = (a, b, more) => ({ k: 0, a, b, name: 'relief', ...more });
            if (after) ring.splice(1, 2, line(root, turn), line(turn, on, { slack: true }), { ...e, a: on });
            else ring.splice(n - 2, 2, { ...e, b: on }, line(on, turn, { slack: true }), line(turn, root));
            continue;
        }
        if (s.wide) throw new RangeError(`sheetmetal: '${s.name}' on ${where} comes too close to the bend that ${where} hangs on: ${mm(gap + wide)} mm have to be between them`);
        bends[j] = { ...s, inset: after ? [Math.max(s.inset[0], gap + wide + 2e-6), s.inset[1]] : [s.inset[0], Math.max(s.inset[1], gap + wide + 2e-6)] };
    }
    return { ring, bends };
}
