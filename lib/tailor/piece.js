// lib/tailor/piece.js — a piece of a pattern: named edges round a ring, what is taken in by darts and
// pleats, seam allowances with their corners, notches; and the pattern, which says what is sewn to what.
//
// A piece is drafted as one half where it is cut on the fold: the fold lies on x = 0. y goes up, and
// is the way of the grain unless `grain` says otherwise.

import { add, along, angle, area, beside, box, cm, cross, dist, dot, inside, left, lengthOf, meet, mul, part, sub, unit } from './curve.js';

const NEAR = 1e-6;
const flip = ([x, y]) => [-x, y];
/** A point on the other side of a line. */
export const mirrored = (p, at, d) => { const n = left(unit(d)); return sub(p, mul(n, 2 * dot(sub(p, at), n))); };

// Where two lines cross, looked for from the end of the first and the start of the second: [index, index, place].
function crossing(a, b) {
    for (let i = a.length - 1; i > 0; i--) for (let j = 1; j < b.length; j++) {
        const p = a[i - 1], r = sub(a[i], p), q = b[j - 1], s = sub(b[j], q), k = cross(r, s);
        if (Math.abs(k) < 1e-12) continue;
        const t = cross(sub(q, p), s) / k, u = cross(sub(q, p), r) / k;
        if (t > -1e-9 && t < 1 + 1e-9 && u > -1e-9 && u < 1 + 1e-9) return [i, j, add(p, mul(r, t))];
    }
    return null;
}

/** A ring less one of its corners: cut along a line that has the corner to its left, `allow` cm towards the corner. */
function without(ring, { line, corner }, allow) {
    const l = beside(line, -allow), n = l.length, way = [add(l[0], mul(unit(sub(l[0], l[1])), 5)), ...l, add(l[n - 1], mul(unit(sub(l[n - 1], l[n - 2])), 5))], hits = [];
    ring.forEach((p, i) => { const x = crossing([p, ring[(i + 1) % ring.length]], way); if (x) hits.push({ i, j: x[1], p: x[2] }); });
    if (hits.length !== 2) throw new RangeError(`tailor: a line that cuts a corner off crosses its piece ${hits.length} times instead of twice`);
    const [a, b] = hits, near = ring.reduce((k, p, i) => (dist(p, corner) < dist(ring[k], corner) ? i : k), 0), between = near > a.i && near <= b.i;
    // The part that stays, from one crossing to the other, and back along the line.
    const [from, to] = between ? [b, a] : [a, b], stay = between ? [...ring.slice(b.i + 1), ...ring.slice(0, a.i + 1)] : ring.slice(a.i + 1, b.i + 1), back = to.j < from.j ? way.slice(to.j, from.j) : way.slice(from.j, to.j).reverse();
    return [from.p, ...stay, to.p, ...back].filter((p, i, all) => dist(p, all[(i + all.length - 1) % all.length]) > 1e-4);
}

export class Piece {
    /**
     * `cuts`: how many of each cloth, { main: 2 }. `place(p, figure)` is where a point of it begins on the
     * figure, `layer` how many layers are under it, `drape: false` leaves it out of the picture in the round.
     * `away`, set later, is a corner that is cut off, { line, corner }: another piece lies under it and fills it before any seam is sewn.
     */
    constructor(name, { cuts = { main: 2 }, grain = 0, note = '', place = null, layer = 0, drape = true, only = false, clip = null, match = null, color = null, stiff = false, bias = false } = {}) {
        Object.assign(this, { name, cuts, grain, note, place, layer, drape, only, clip, match, color, stiff, bias, away: null, edges: new Map(), takes: [], marks: [], notches: [], buttons: [], prints: [] });
    }
    // ---- Drafting ----
    from(x, y) { this.start = this.pen = [x, y]; return this; }
    /** An edge from where the pen is: to a point, or along a line of points that begins there. `allow`: the seam allowance. `hem`: that allowance is turned up. */
    to(name, line, { allow = null, hem = 0, fold = false, centre = false, bare = false } = {}) {
        if (this.edges.has(name)) throw new RangeError(`tailor: '${this.name}' has an edge '${name}' already`);
        const points = Array.isArray(line[0]) ? line.slice() : [this.pen, line];
        if (dist(points[0], this.pen) > 1e-4) throw new RangeError(`tailor: the edge '${name}' of '${this.name}' does not begin where the one before it ends (${points[0].map(cm)} and ${this.pen.map(cm)})`);
        points[0] = this.pen;
        this.pen = points[points.length - 1];
        if (fold && points.some((p) => Math.abs(p[0]) > NEAR)) throw new RangeError(`tailor: the fold of '${this.name}' is to lie on x = 0`);
        this.edges.set(name, { name, line: points, allow: fold || bare ? 0 : hem || allow, hem: !!hem, fold, centre });
        return this;
    }
    /** The last edge ends where the first began; now it is a ring. */
    close() {
        if (dist(this.pen, this.start) > 1e-4) throw new RangeError(`tailor: '${this.name}' is not closed: it ends at ${this.pen.map(cm)} and began at ${this.start.map(cm)}`);
        const last = [...this.edges.values()].pop();
        last.line[last.line.length - 1] = this.start;
        this.sign = Math.sign(area(this.ring())) || 1;
        return this;
    }
    edge(name) { const e = this.edges.get(name); if (!e) throw new RangeError(`tailor: '${this.name}' has no edge '${name}'; it has ${[...this.edges.keys()].join(', ')}`); return e; }
    get folded() { return [...this.edges.values()].some((e) => e.fold); }
    get count() { return Object.values(this.cuts).reduce((a, b) => a + b, 0); }

    /** Cloth taken in at an edge: a dart that ends at `depth`, or a pleat. `at` is where its middle is along the edge, in cm. */
    take(edge, { at, width, depth = 0, kind = 'dart', lean = null }) {
        const e = this.edge(edge), from = at - width / 2, to = at + width / 2, all = lengthOf(e.line);
        if (!(width > 0) || from < -NEAR || to > all + NEAR) throw new RangeError(`tailor: a ${kind} of ${cm(width)} cm at ${cm(at)} is not on the edge '${edge}' of '${this.name}' (${cm(all)} cm)`);
        if (this.takes.some((t) => t.edge === edge && t.from < to && from < t.to)) throw new RangeError(`tailor: two darts lie over each other on '${this.name}.${edge}'`);
        const a = along(e.line, from).p, b = along(e.line, to).p, mid = mul(add(a, b), 0.5), axis = lean ? unit(lean) : mul(left(unit(sub(b, a))), this.inward), t = { edge, from, to, width: to - from, depth, kind, a, b, axis, tip: add(mid, mul(axis, depth)) };
        // Both legs of a dart are as long as each other, or it cannot be sewn flat.
        if (kind === 'dart') { const n = unit(sub(b, a)); t.tip = sub(t.tip, mul(n, dot(sub(t.tip, mid), n))); }
        this.takes.push(t);
        this.takes.sort((p, q) => p.from - q.from);
        return this;
    }
    // While it is drafted its way round may not be known yet: inward is to the left when it goes against the clock.
    get inward() { return this.sign || 1; }
    ring() { return [...this.edges.values()].flatMap((e) => e.line.slice(0, -1)); }
    takesOf(edge) { return this.takes.filter((t) => t.edge === edge); }

    // ---- Lengths ----
    /** How long an edge is once its darts and pleats are sewn. */
    sewn(edge) { return lengthOf(this.edge(edge).line) - this.takesOf(edge).reduce((n, t) => n + t.width, 0); }
    /** From cm along the sewn edge to cm along the cloth; at a dart, its `side` 0 or 1. */
    laid(edge, s, side = 0) { for (const t of this.takesOf(edge)) if (s > t.from + NEAR || (side && s > t.from - NEAR)) s += t.width; return s; }
    /** Notches at `s` cm along the sewn edge. `count` 2 marks a back. */
    notch(edge, s, count = 1) { this.notches.push({ edge, s: this.laid(edge, s), count }); return this; }
    /** From where to where it reaches on a level. */
    span(y) {
        const ring = this.ring();
        let x0 = Infinity, x1 = -Infinity;
        ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; if ((p[1] > y) !== (q[1] > y)) { const x = p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); } });
        return x0 < x1 ? [x0, x1] : [0, 0];
    }
    /** How wide it is on a level, less what its darts take in there. */
    widthAt(y) {
        const [x0, x1] = this.span(y);
        // A dart takes in less the deeper it goes.
        return x1 - x0 - this.takes.filter((t) => t.kind === 'dart' && Math.abs(t.axis[1]) > 0.7).reduce((n, t) => { const far = Math.abs(y - (t.a[1] + t.b[1]) / 2) / t.depth; return n + (far < 1 ? t.width * (1 - far) : 0); }, 0);
    }

    // ---- Paper ----
    /** An edge as it is cut round: at a dart it goes out to where the folded dart needs cloth to reach the seam. */
    line(e) {
        const takes = this.takesOf(e.name);
        if (!takes.length) return e.line;
        const out = [];
        let s = 0;
        for (const t of takes) {
            out.push(...part(e.line, s, t.from));
            const before = along(e.line, Math.max(0, t.from - 0.3)).d, leg = unit(sub(t.kind === 'dart' ? t.tip : add(t.a, t.axis), t.a)), way = mirrored(mul(before, -1), [0, 0], leg), peak = t.kind === 'dart' ? meet(t.a, way, t.tip, t.axis) : null;
            if (peak && dist(peak, t.a) < t.width * 2) out.push(peak);
            s = t.to;
        }
        out.push(...part(e.line, s, lengthOf(e.line)));
        return out.filter((p, i) => i === 0 || dist(p, out[i - 1]) > NEAR);
    }
    /** The line to cut along: each edge out by its allowance. At a hem the corner is cut so that, turned up, it lies on the seam beside it. */
    cut(allow = 1) {
        const list = [...this.edges.values()], n = list.length, sign = this.sign, of = (e) => (e.allow === null ? allow : e.allow), base = list.map((e) => this.line(e)), lines = list.map((e, i) => beside(base[i], of(e) * sign)), corners = list.map(() => []);
        for (let i = 0; i < n; i++) {
            const j = (i + 1) % n, a = lines[i], b = lines[j], p = base[j][0];
            const da = unit(sub(a[a.length - 1], a[a.length - 2])), db = unit(sub(b[1], b[0]));
            // On the fold there is no seam to lie on: the hem goes straight down along it.
            const hem = list[i].hem !== list[j].hem && !list[i].fold && !list[j].fold && of(list[i].hem ? list[j] : list[i]) >= 0 && angle(da, db) > 25;
            if (hem) {
                // `h` the hem's sewing line and depth, `s` the seam beside it. Both told as they come to the corner.
                const first = list[i].hem, h = first ? { d: da, depth: of(list[i]) } : { d: db, depth: of(list[j]) }, side = first ? b : a, q = first ? side[0] : side[side.length - 1], ds = first ? db : mul(da, -1);
                const at = meet(q, ds, p, h.d);
                if (at) {
                    // The seam's own cut line, as far up as the hem is deep, mirrored on the fold.
                    const up = [], out = mul(left(h.d), -sign);
                    for (const v of first ? side : side.slice().reverse()) { const deep = -dot(sub(v, p), out); if (deep > 0.05 && deep < h.depth) up.push(mirrored(v, p, h.d)); }
                    const steep = Math.abs(dot(ds, out)), end = add(at, mul(mirrored(ds, [0, 0], h.d), h.depth / Math.max(0.2, steep)));
                    const way = [at, ...up, end];
                    // The seam's line ends on the fold line, the hem's line between the two corners.
                    if (first) {
                        while (a.length > 2 && dot(sub(a[a.length - 2], end), da) > 0) a.pop();
                        b[0] = at;
                        a[a.length - 1] = end;
                        corners[i] = way.reverse().slice(1, -1);
                    } else {
                        while (b.length > 2 && dot(sub(end, b[1]), db) > 0) b.shift();
                        a[a.length - 1] = at;
                        b[0] = end;
                        corners[i] = way.slice(1, -1);
                    }
                    continue;
                }
            }
            const reach = Math.max(of(list[i]), of(list[j]), 0.1);
            // A fold goes on past its end, for the seam's line to stop at it.
            if (list[i].fold) a.push(add(a[a.length - 1], mul(da, 4 * reach)));
            if (list[j].fold) b.unshift(sub(b[0], mul(db, 4 * reach)));
            const x = crossing(a, b);
            if (x) { a.splice(x[0], a.length, x[2]); b.splice(0, x[1], x[2]); continue; }
            if (list[i].fold) a.pop();
            if (list[j].fold) b.shift();
            const m = meet(a[a.length - 1], da, b[0], db);
            // A sharp corner is cut off square, not drawn out into a point.
            if (m && dist(m, p) < 2.2 * reach && dot(sub(m, a[a.length - 1]), da) > -NEAR) corners[i] = [m];
        }
        const out = lines.flatMap((l, i) => [...l, ...corners[i]]), ring = out.filter((p, i) => dist(p, out[(i + out.length - 1) % out.length]) > 1e-4);
        return this.away ? without(ring, this.away, allow) : ring;
    }
    /** The ring to cut, both halves of it where it is on the fold. */
    whole(allow = 1) {
        const ring = this.cut(allow);
        if (!this.folded) return ring;
        // Turned so that it starts where the fold ends and stops where the fold begins.
        const on = ring.map((p) => Math.abs(p[0]) < 1e-3), k = ring.findIndex((_, i) => on[i] && !on[(i + 1) % ring.length]), half = ring.slice(k).concat(ring.slice(0, k)), end = half.findIndex((p, i) => i > 0 && Math.abs(p[0]) < 1e-3), one = half.slice(0, end + 1);
        return [...one, ...one.slice(1, -1).reverse().map(flip)];
    }
    /** Grain line, from one end to the other. */
    arrow() {
        const b = box(this.ring()), mid = [(b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2], a = (90 + this.grain) * Math.PI / 180, d = [Math.cos(a), Math.sin(a)], ring = this.ring();
        const at = inside(ring, mid) ? mid : ring.reduce((s, p) => add(s, mul(p, 1 / ring.length)), [0, 0]), reach = (s) => { let l = 0; while (l < 28 && inside(ring, add(at, mul(d, s * (l + 1.5))))) l += 0.5; return l; };
        return [sub(at, mul(d, Math.max(1, reach(-1)))), add(at, mul(d, Math.max(1, reach(1))))];
    }

    /** A strip along some of its edges, `width` deep, to line them: a facing. The edges follow each other. */
    facing(name, edges, width, options = {}) {
        const all = [...this.edges.values()], first = all.findIndex((e) => e.name === edges[0]), before = all[(first + all.length - 1) % all.length], last = all[(first + edges.length - 1) % all.length], after = all[(first + edges.length) % all.length];
        const outer = edges.flatMap((n, i) => this.edge(n).line.slice(i ? 1 : 0)), s = lengthOf(before.line), start = along(before.line, Math.max(0, s - width)).p, end = along(after.line, Math.min(width, lengthOf(after.line))).p;
        let inner = beside(outer, -width * this.sign);
        // Between the seams beside it: what comes out past them is left out.
        const da = unit(sub(outer[0], start)), db = unit(sub(outer[outer.length - 1], end));
        inner = inner.slice(1, -1).filter((p) => inside(this.ring(), p) && Math.abs(cross(sub(p, start), da)) > 0.2 && Math.abs(cross(sub(p, end), db)) > 0.2);
        const f = new Piece(name, { cuts: { main: before.fold || after.fold ? 1 : 2, interfacing: before.fold || after.fold ? 1 : 2 }, drape: false, ...options }).from(...start);
        f.to(before.name, part(before.line, Math.max(0, s - width), s), { fold: before.fold, allow: before.allow });
        for (const n of edges) f.to(n, this.edge(n).line);
        f.to(after.name, part(after.line, 0, Math.min(width, lengthOf(after.line))), { fold: after.fold, allow: after.allow });
        f.to('inner', [end, ...inner.reverse(), start], { allow: 0.6 });
        if (last === before) throw new RangeError('tailor: a facing needs an edge that is not faced');
        return f.close();
    }
    /** A line drawn on it: where to fold, a pocket's place. */
    mark(label, line, { dash = true, print = false } = {}) { this.marks.push({ label, line, dash }); if (print) this.prints.push(line); return this; }
    /** Cut off at straight lines, for what is worn: laps lie over each other and count once. The new edges are called left, right, top, bottom. */
    clipped() {
        if (!this.clip) return this;
        const p = Object.assign(new Piece(this.name, this), { takes: this.takes, prints: this.prints, buttons: this.buttons, sign: this.sign, elastic: this.elastic }), { left: l, right: r, top: t, bottom: b } = this.clip;
        let runs = [...this.edges.values()].map((e) => ({ ...e, line: e.line }));
        for (const [name, k, v, s] of [['left', 0, l, 1], ['right', 0, r, -1], ['top', 1, t, -1], ['bottom', 1, b, 1]]) {
            if (v === undefined) continue;
            const over = (q) => (q[k] - v) * s, out = [];
            for (const e of runs) {
                const line = [];
                e.line.forEach((q, i) => {
                    if (i) { const o = e.line[i - 1], a = over(o), c = over(q); if ((a > NEAR && c < -NEAR) || (a < -NEAR && c > NEAR)) line.push(add(o, mul(sub(q, o), a / (a - c)))); }
                    if (over(q) >= -NEAR) line.push(q);
                });
                if (line.length > 1 && lengthOf(line) > NEAR) out.push({ ...e, line });
            }
            // Where one run ends away from the start of the next, the new edge lies between.
            runs = out.flatMap((e, i) => { const next = out[(i + 1) % out.length], a = e.line[e.line.length - 1], c = next.line[0]; return dist(a, c) > 1e-4 ? [e, { name, line: [a, c], allow: 0, hem: false, fold: name === 'left' && Math.abs(v) < NEAR && k === 0, centre: false }] : [e]; });
        }
        p.edges = new Map(runs.map((e) => [e.name, e]));
        return p;
    }
}

const ref = (s) => { const m = /^(-?)([^.]+)\.(.+)$/.exec(s); if (!m) throw new RangeError(`tailor: an edge is written 'piece.edge', or '-piece.edge' to go along it backwards, not '${s}'`); return { back: !!m[1], piece: m[2], edge: m[3] }; };

/** Pieces, what is sewn to what, and in which order. */
export class Pattern {
    constructor(name, { body, fabric, fit = 'easy', allow = 1 }) {
        Object.assign(this, { name, body, fabric, fit, allow, pieces: new Map(), seams: [], girths: [], openings: [], steps: [], notions: [], notes: [], faults: [], holds: [], clasps: [], fastened: [], hang: 'body' });
    }
    piece(name, options) { const p = new Piece(name, options); return this.put(p); }
    put(p) { if (this.pieces.has(p.name)) throw new RangeError(`tailor: there is a piece '${p.name}' already`); this.pieces.set(p.name, p); return p; }
    get(name) { const p = this.pieces.get(name); if (!p) throw new RangeError(`tailor: there is no piece '${name}'; there are ${[...this.pieces.keys()].join(', ')}`); return p; }
    /** What is cut out: all but what is there for the figure alone. */
    get real() { return [...this.pieces.values()].filter((p) => !p.only); }
    ref(s) { const r = ref(s); r.of = this.get(r.piece); r.of.edge(r.edge); return r; }

    /**
     * Two edges that are sewn together, each walked from its start, or from its end with a '-' before
     * it. `ease`: how much longer the second may be, in cm, as [least, most]; `gather`: it is drawn in;
     * `stretch`: it is shorter and pulled. `mirror`: an edge to the same edge of the other half.
     * `notches`: places as shares of the seam. `open`: so many cm of it are left for a zip. `paper`: it
     * is walked and drawn, but not sewn in the round, where one piece stands for several. `flat`: once it
     * is sewn the pieces can still be laid flat, as after a shoulder seam.
     */
    seam(name, a, b, { ease = [-0.15, 0.15], gather = false, stretch = false, mirror = false, notches = null, paper = false, flat = false, back = false, open = 0 } = {}) {
        if (this.seams.some((s) => s.name === name)) throw new RangeError(`tailor: there is a seam '${name}' already`);
        const s = { name, a: this.ref(a), b: this.ref(b), ease, gather, stretch, mirror, paper, flat, back, open };
        this.seams.push(s);
        const [la, lb] = this.lengths(s), at = notches || (Math.max(la, lb) < 12 ? [] : Math.max(la, lb) > 60 ? [1 / 3, 2 / 3] : [0.5]);
        for (const f of at) for (const [r, l] of mirror ? [[s.a, la]] : [[s.a, la], [s.b, lb]]) if (!r.of.only) r.of.notch(r.edge, r.back ? l * (1 - f) : l * f, back ? 2 : 1);
        s.notches = at;
        return this;
    }
    lengths(s) { return [s.a, s.b].map((r) => r.of.sewn(r.edge)); }
    /** How far round a garment is where a body is so far round; `least` room is asked of it. */
    girth(what, garment, { least, where = what, over = this.body[what] } = {}) { this.girths.push({ what, where, garment, body: over, least }); return this; }
    /** What has to go through an opening: `size` round, `through` a measure of the body or { what, need }; `how` it would go. */
    opening(name, size, through, how = '') { const t = typeof through === 'string' ? { what: `the ${through}`, need: this.body[through] } : through; this.openings.push({ name, size, ...t, how }); return this; }
    /** A step of the sewing. `sews`: the seams it closes; `flat`: pieces that must still lie flat for it; `after`: steps that come before. */
    step(id, text, { sews = [], takes = [], hems = [], flat = [], after = [], minutes = 10, shows = null, press = '' } = {}) { this.steps.push({ id, text, sews, takes, hems, flat, after, minutes, shows, press }); return this; }
    needs(count, what) { this.notions.push({ count, what }); return this; }
    /** Edges that meet the other half in the middle when it is worn, as where a waistband is buttoned: 'piece.edge', of the piece as it is clipped. */
    clasp(...edges) { this.clasps.push(...edges); return this; }
    /** Two edges that buttons or ties hold together when it is worn, as the ends of a cuff. */
    fasten(a, b) { this.fastened.push([a, b]); return this; }
    /** Points that are held where they are put, for what hangs: `test(p)` of a piece's points. */
    hold(piece, test) { this.holds.push({ piece, test }); return this; }
}
