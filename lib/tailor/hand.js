// lib/tailor/hand.js — a pattern changed by hand: a seam, a corner, the point of a dart or a pocket is moved, and
// what is sewn to it follows: the other side of the same seam, facings and linings drafted over it, and
// bands and sleeves by as much as the edge they go to got longer.
//
// A move is plain data, so that it can be kept and made again on the next draft: { piece, edge, by },
// { piece, corner, by } with the edge that begins at the corner, { piece, dart, by } with the dart's number, or
// { piece, pocket: true, by }. `by` is [x, y] in cm of the piece.

import { add, along, area, cm, dist, dot, left, lengthOf, mul, nearest, sub, unit } from './curve.js';
import { sleeveLength } from './tops.js';

const list = (q) => [...q.edges.values()], smooth = (t) => t * t * (3 - 2 * t);
const outward = (q, d) => mul(left(d), -q.sign);
const indexOf = (q, name) => { q.edge(name); return list(q).findIndex((e) => e.name === name); };

// ---- One piece drawn anew ----

/** Every point of the edges goes where `to(point, edge number, share along it)` says; darts and notches go along. */
function reshape(q, to) {
    const edges = list(q);
    edges.forEach((e, i) => {
        const old = e.line, l = lengthOf(old) || 1;
        let s = 0;
        const line = old.map((v, k) => { if (k) s += dist(old[k - 1], v); return to(v, i, s / l); }), move = (at) => { const { p } = along(old, at); return { p, to: to(p, i, at / l) }; };
        for (const n of q.notches) if (n.edge === e.name) n.s = nearest(line, move(n.s).to).s;
        for (const t of q.takesOf(e.name)) {
            const m = move((t.from + t.to) / 2), at = Math.max(t.width / 2, Math.min(lengthOf(line) - t.width / 2, nearest(line, m.to).s));
            t.from = at - t.width / 2;
            t.to = at + t.width / 2;
            t.a = along(line, t.from).p;
            t.b = along(line, t.to).p;
            t.tip = add(t.tip, sub(m.to, m.p));
            if (t.kind === 'dart') { const mid = mul(add(t.a, t.b), 0.5), n = unit(sub(t.b, t.a)); t.tip = sub(t.tip, mul(n, dot(sub(t.tip, mid), n))); t.axis = unit(sub(t.tip, mid)); t.depth = dist(t.tip, mid); }
        }
        e.line = line;
    });
    // Neighbours share their corner.
    edges.forEach((e, i) => { e.line[0] = edges[(i + edges.length - 1) % edges.length].line.slice(-1)[0]; });
    q.start = edges[0].line[0];
}

/** Wider or narrower, so that an edge is `by` cm longer once sewn: evenly along that edge, and all beyond it goes along. */
function spread(q, name, by) {
    const line = q.edge(name).line, way = line.reduce((n, p) => n + p[0], 0) >= 0 ? 1 : -1, xs = line.map((p) => p[0] * way), lo = Math.min(...xs), hi = Math.max(...xs), all = lengthOf(line);
    if (hi - lo < 1 || Math.abs(by) > (hi - lo) * 0.7) return false;
    const to = (w) => ([x, y]) => [x + way * w * Math.max(0, Math.min(1, (x * way - lo) / (hi - lo))), y];
    let w = by;
    for (let i = 0; i < 30; i++) w += all + by - lengthOf(line.map(to(w)));
    if (!(Math.abs(lengthOf(line.map(to(w))) - all - by) < 0.02)) return false;
    reshape(q, to(w));
    for (const m of q.marks) m.line = m.line.map(to(w));
    q.buttons = q.buttons.map(to(w));
    if (q.clip) { const c = { ...q.clip }; for (const k of ['left', 'right']) if (c[k] !== undefined) c[k] = to(w)([c[k], 0])[0]; q.clip = c; }
    return true;
}

// ---- What belongs to what ----

// The way along a seam and out of the piece, on one of its sides.
const frame = (r) => { const l = r.of.edge(r.edge).line, d = unit(sub(l[l.length - 1], l[0])); return [r.back ? mul(d, -1) : d, outward(r.of, d)]; };
/** At a corner (the start of edge `i`), the same corner of pieces sewn on by an edge of the same name: [{ to, corner, beyond, same, turn }]. */
function partners(p, q, i) {
    const own = list(q), out = [];
    for (const s of p.seams) {
        if (s.mirror || s.paper || s.gather) continue;
        for (const [r, t] of [[s.a, s.b], [s.b, s.a]]) {
            if (r.of !== q || t.of === q || r.edge !== t.edge) continue;
            const j = own.findIndex((e) => e.name === r.edge), k = indexOf(t.of, t.edge), n = t.of.edges.size, [u, o] = frame(r), [v, a] = frame(t);
            for (const end of [false, true]) {
                if ((end ? (j + 1) % own.length : j) !== i) continue;
                const last = (end !== r.back) !== t.back;
                out.push({ to: t.of, corner: last ? (k + 1) % n : k, beyond: last ? (k + 1) % n : (k + n - 1) % n, same: k, turn: (d) => add(mul(v, dot(d, u)), mul(a, dot(d, o))) });
            }
        }
    }
    return out;
}
/** Pieces that were drafted over another, line on line: facings, linings, the bags of slanted pockets. */
function copiesOf(p, q) {
    const lines = list(q).filter((e) => !e.fold).map((e) => e.line), on = (v) => lines.some((l) => nearest(l, v).off < 1e-3);
    return [...p.pieces.values()].filter((o) => o !== q && !o.drape && o !== p.pieces.get('pocket') && (o.name === `${q.name} lining` || new Set(o.ring().filter(on).map((v) => v.map((x) => x.toFixed(2)).join())).size >= 3));
}
// How wide it is where girths are asked for; a move changes them by the difference.
function sizes(p) {
    const b = p.body, f = p.pieces.get('front'), k = p.pieces.get('back'), s = p.pieces.get('sleeve'), out = {};
    if (!b || !f || !k) return out;
    const legs = p.block === 'trousers', low = legs || p.block === 'skirt', at = (y) => f.widthAt(y) + k.widthAt(y), y0 = low ? 0 : -b.back, both = (n) => 2 * (f.sewn(n) + k.sewn(n));
    if (!low) out.chest = 2 * at(-b.scye - 4);
    out.hip = 2 * at(y0 - b.hipDepth);
    out.waist = f.edges.has('waist') ? (p.options.shape === 'gathered' ? 0 : both('waist')) : 2 * at(y0);
    if (legs) { out.thigh = at(-b.rise - 2); out.knee = at(b.kneeHeight - b.outseam); }
    if (f.edges.has('neck') && k.edges.has('neck')) out.neck = both('neck');
    if (s) out.upperArm = s.widthAt(-1);
    return out;
}

// ---- A move ----

function apply(p, m) {
    const q = p.pieces.get(m.piece);
    if (!q) return false;
    if (m.pocket) {
        if (!p.pockets || p.pockets.on !== m.piece) return false;
        const { ring } = p.pockets, tied = ring.some((v) => Math.abs(v[0]) < 1e-6) && q.folded;
        for (const v of ring) { v[0] += tied ? 0 : m.by[0]; v[1] += m.by[1]; }
        return true;
    }
    if (m.dart !== undefined) {
        const t = q.takes[m.dart];
        if (!t || t.kind !== 'dart') return false;
        t.depth = Math.max(2, t.depth + dot(m.by, t.axis));
        t.tip = add(mul(add(t.a, t.b), 0.5), mul(t.axis, t.depth));
        return true;
    }
    const name = m.edge ?? m.corner;
    if (!q.edges.has(name)) return false;

    const plan = new Map(), of = (z) => plan.get(z) || plan.set(z, { corners: new Map(), whole: new Map() }).get(z);
    const put = (z, i, d) => {
        const edges = list(z), n = edges.length, own = of(z);
        if (own.corners.has(i)) return;
        // What lies on the fold stays on it.
        const v = edges[i].fold || edges[(i + n - 1) % n].fold ? [0, d[1]] : d;
        own.corners.set(i, v);
        for (const o of partners(p, z, i)) if (o.to.drape || !z.drape) put(o.to, o.corner, o.turn(v));
    };
    const slide = (z, i, d) => {
        const n = z.edges.size, own = of(z), e = list(z)[i];
        if (own.whole.has(i)) return;
        own.whole.set(i, d);
        for (const c of [i, (i + 1) % n]) for (const o of partners(p, z, c)) {
            if (!o.to.drape && z.drape) continue;
            if (o.same === indexOf(o.to, e.name)) slide(o.to, o.same, o.turn(d));
            else if (list(o.to)[o.beyond].name === e.name) slide(o.to, o.beyond, o.turn(d));
        }
        for (const c of [i, (i + 1) % n]) put(z, c, d);
    };
    const i = indexOf(q, name), edges = list(q), n = edges.length;
    if (m.edge === 'neck' && edges[(i + n - 1) % n].name === 'shoulder') {
        // A neckline is pulled in the middle; at the shoulder it stays.
        const d = [0, m.by[1]];
        put(q, (i + 1) % n, d);
        if (edges[(i + 1) % n].name === 'neck lap') put(q, (i + 2) % n, d);
    } else if (m.edge) slide(q, i, m.by); else put(q, i, m.by);

    const before = new Map(p.seams.map((s) => [s, p.lengths(s)])), was = sizes(p), base = new Set(), copies = [];
    for (const [z, { corners, whole }] of plan) {
        const old = list(z).map((e) => ({ line: e.line, l: lengthOf(e.line) || 1 })), k = old.length, zero = [0, 0];
        const by = (j, t) => {
            const a = corners.get(j) || zero, b = corners.get((j + 1) % k) || zero, d = whole.get(j), w = smooth(t);
            if (!d) return add(mul(a, 1 - w), mul(b, w));
            // A corner that is held by a fold goes less far than its edge: the edge bends to it.
            const u = smooth(Math.min(1, t * 4)), v = smooth(Math.min(1, (1 - t) * 4));
            return add(d, add(mul(sub(a, d), 1 - u), mul(sub(b, d), 1 - v)));
        };
        const near = (v) => { let best = null; old.forEach((o, j) => { const r = nearest(o.line, v); if (!best || r.off < best.off) best = { ...r, j }; }); return by(best.j, best.s / old[best.j].l); };
        const carried = (v) => { const d = near(v); return [Math.abs(v[0]) < 1e-6 ? v[0] : v[0] + d[0], v[1] + d[1]]; };
        for (const o of copiesOf(p, z)) if (!plan.has(o) && !copies.some((c) => c.o === o)) copies.push({ o, carried });
        if (z.away) { const { line, corner } = z.away; line.forEach((v, j) => { line[j] = carried(v); }); z.away.corner = carried(corner); }
        // The corners of a whole edge go with it, but for those on a fold.
        reshape(z, (v, j, t) => { const d = t < 1e-9 && corners.has(j) ? corners.get(j) : t > 1 - 1e-9 && corners.has((j + 1) % k) ? corners.get((j + 1) % k) : by(j, t); return add(v, d); });
        base.add(z.name);
    }
    for (const { o, carried } of copies) { reshape(o, carried); base.add(o.name); }

    // Bands, collars, cuffs and sleeves get as much longer as what they are sewn to.
    const queue = [...base], done = new Set();
    while (queue.length) {
        const from = queue.shift();
        for (const s of p.seams) {
            if (done.has(s) || s.mirror || s.gather || s.paper || s.a.of === s.b.of || (s.a.piece !== from && s.b.piece !== from)) continue;
            const k = s.a.piece === from ? 0 : 1, o = k ? s.a : s.b;
            if (base.has(o.piece)) continue;
            done.add(s);
            const now = p.lengths(s), old = before.get(s), want = s.stretch ? old[1 - k] * now[k] / old[k] : old[1 - k] + now[k] - old[k], change = want - now[1 - k];
            if (Math.abs(change) > 0.02 && spread(o.of, o.edge, change)) queue.push(o.piece);
        }
    }
    const is = sizes(p), more = (w) => (is[w] || 0) - (was[w] || 0);
    for (const g of p.girths) g.garment += more(g.where);
    for (const o of p.openings) if (/^the waist (?:with|,)|^the waist, its/.test(o.name)) o.size += more('waist'); else if (/^the neckline/.test(o.name)) o.size += more('neck') * (1 + 0.8 * p.fabric.stretch / 100);
    return true;
}
/** Makes moves on a pattern just drafted. Those whose piece or edge it no longer has are given back. */
export const moved = (p, moves) => moves.filter((m) => !apply(p, m));

// ---- What can be taken hold of, and what comes of it ----

/** Everything on a pattern that can be moved, where it is: [{ piece, edge, line } | { piece, corner, at } | { piece, dart, at } | { piece, pocket, line }]. */
export function grips(p) {
    const out = [];
    for (const q of p.real) {
        if (!q.drape || !q.place) continue;
        const edges = list(q), n = edges.length, free = (e) => !e.fold && !e.centre;
        edges.forEach((e, i) => {
            const before = edges[(i + n - 1) % n];
            if (free(e)) out.push({ piece: q.name, edge: e.name, line: e.line });
            if (free(e) || free(before)) out.push({ piece: q.name, corner: e.name, beside: before.name, at: e.line[0] });
        });
        q.takes.forEach((t, i) => { if (t.kind === 'dart') out.push({ piece: q.name, dart: i, at: t.tip }); });
        if (p.pockets && p.pockets.on === q.name) out.push({ piece: q.name, pocket: true, line: p.pockets.ring });
    }
    return out;
}

/** The way out of a piece in the middle of one of its edges: along it the edge is let out. */
export const outOf = (q, edge) => { const { line } = q.edge(edge); return outward(q, along(line, lengthOf(line) / 2).d); };

const round = (v) => Math.round(v * 10) / 10, same = (a, b) => ['piece', 'edge', 'corner', 'dart', 'pocket'].every((k) => a[k] === b[k]);
/**
 * What pulling a grip by [x, y] cm asks of the plan of a garment: { options, moves, said }. What the draft has a number
 * for (length, sleeves, flare, the depth of a neckline, the size of a bag) changes that number, and all pieces are drafted anew.
 */
export function pulled(g, grip, by) {
    const p = g.pattern, o = p.options, q = p.get(grip.piece), edges = list(q), n = edges.length, set = {}, said = [], [x, y] = by;
    let free = by.slice();
    if (grip.dart === undefined && !grip.pocket) {
        const i = indexOf(q, grip.edge ?? grip.corner), e = edges[i], beside = edges[(i + n - 1) % n], near = grip.edge ? [e] : [beside, e], hem = near.find((k) => k.name === 'hem' && k.hem);
        if (e.fold && (grip.edge || beside.fold)) throw new RangeError('tailor: the fold is the middle of the piece, and stays');
        if (grip.edge) { const N = outward(q, along(e.line, lengthOf(e.line) / 2).d); free = mul(N, dot(by, N)); }
        const has = (k) => typeof o[k] === 'number';
        if (hem && (has('length') || o.sleeves !== undefined)) {
            const at = grip.edge ? lengthOf(hem.line) / 2 : hem === e ? 0 : lengthOf(hem.line), N = outward(q, along(hem.line, at).d), down = dot(by, N), rest = sub(by, mul(N, down)), aline = 'flare' in o && (o.shape || o.skirt) === 'a-line' && /^(?:front|back)$/.test(q.name);
            if (q.name === 'sleeve') { set.sleeves = round(sleeveLength(o, p.body) + down); said.push(`the sleeves are ${cm(set.sleeves)} cm long`); } else { set.length = round(o.length + down); said.push(`the length is ${cm(set.length)} cm`); }
            free = grip.edge || (o.shape || '').includes('circle') ? [0, 0] : rest;
            if (aline && Math.abs(rest[0]) > 0.04) { set.flare = round(Math.max(0, o.flare + rest[0])); said.push(`the flare is ${cm(set.flare)} cm at each side`); free = [0, 0]; }
        } else if (q.name === 'front' && 'depth' in o && near.some((k) => k.name === 'neck') && !near.some((k) => k.name === 'shoulder')) {
            set.depth = round(o.depth - y);
            said.push(`the neckline is ${cm(Math.abs(y))} cm ${y < 0 ? 'deeper' : 'higher'}`);
            free = [0, 0];
        } else if (p.block === 'tote bag' || p.block === 'cushion') {
            const names = near.map((k) => k.name), flat = names.some((k) => /side|corner up/.test(k)), up = names.includes('top'), low = names.some((k) => /bottom|corner out/.test(k)), twice = p.block === 'cushion' ? 2 : 1, high = o.height || o.width;
            if (q.name === 'handle' || (p.block === 'cushion' && q.name !== 'front')) throw new RangeError(`tailor: the ${q.name} follows from the front: pull that`);
            if (flat) { set.width = round(o.width + 2 * x); if (o.height === null) set.height = o.width; said.push(`it is ${cm(set.width)} cm wide`); }
            if (up || low) { set.height = round(high + (up ? y : -y) * twice); said.push(`it is ${cm(set.height)} cm high`); }
            free = [0, 0];
        } else if (p.block === 'curtain') throw new RangeError('tailor: the width of a curtain comes from its rail and its fullness: say \'140 cm wide\' or \'fuller\'');
    }
    const moves = (g.plan.moves || []).map((m) => ({ ...m, by: m.by.slice() }));
    if (Math.hypot(...free) > 0.02) {
        const { piece, edge, corner, dart, pocket } = grip, m = Object.fromEntries(Object.entries({ piece, edge, corner, dart, pocket }).filter(([, v]) => v !== undefined)), old = moves.find((k) => same(k, m)), far = cm(Math.hypot(...free));
        if (old) old.by = add(old.by, free); else moves.push({ ...m, by: free });
        if (pocket) said.push(`the pocket is moved ${far} cm`);
        else if (dart !== undefined) { const deeper = dot(free, q.takes[dart].axis); said.push(`the dart of the ${piece} is ${cm(Math.abs(deeper))} cm ${deeper > 0 ? 'longer' : 'shorter'}`); } else if (edge) {
            const N = outward(q, along(q.edge(edge).line, lengthOf(q.edge(edge).line) / 2).d);
            said.push(`the ${edge} of the ${piece} is ${dot(free, N) > 0 ? 'let out' : 'taken in'} by ${far} cm`);
        } else said.push(`the corner of ${edges[(indexOf(q, corner) + n - 1) % n].name} and ${corner} on the ${piece} is moved ${far} cm`);
    }
    return { options: set, moves, said: said.join(', ') || 'nothing is changed' };
}
/** Whether every piece can still be cut out; throws what cannot. */
export function sound(p) {
    for (const q of p.real) {
        const ring = q.cut(p.allow), a = area(q.ring()) * q.sign;
        if (!(a > 4) || !ring.every((v) => v.every(Number.isFinite))) throw new RangeError(`tailor: '${q.name}' would have no cloth left there`);
        for (const e of q.edges.values()) if (lengthOf(e.line) < 0.05) throw new RangeError(`tailor: the edge '${e.name}' of '${q.name}' would be gone`);
    }
    return p;
}
