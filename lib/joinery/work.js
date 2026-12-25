// lib/joinery/work.js — boards that stand where they go, and the joints between them. A joint
// makes one board longer by what goes into the other, and takes the same out of that one.

import { movement, woodOf } from './wood.js';

const AXES = ['x', 'y', 'z'], NEAR = 1e-6;
const axis = (v) => { const i = AXES.indexOf(v); if (i < 0) throw new RangeError(`joinery: an axis is x, y or z, not '${v}'`); return i; };
const mm = (v) => String(+v.toFixed(1)), unit = (i) => [0, 1, 2].map((k) => (k === i ? 1 : 0));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const block = ({ lo, hi }) => bro.cad.box(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], { at: lo, centered: false });

/** A board where it stands: a box, longer by its tenons, less what is cut out of it. */
export class Board {
    constructor(name, { at = [0, 0, 0], size, grain = 'x', face, wood, note = '', color }) {
        if (!Array.isArray(size) || size.length !== 3 || !size.every((v) => v > 0)) throw new TypeError(`joinery: '${name}' needs its size as [x, y, z] in mm`);
        this.name = name;
        this.wood = woodOf(wood);
        this.lo = at.slice();
        this.hi = at.map((v, i) => v + size[i]);
        this.grain = axis(grain);
        // It is as thick as it is thinnest, of the two ways across the grain.
        this.face = face === undefined ? [0, 1, 2].filter((i) => i !== this.grain).reduce((a, b) => (size[b] < size[a] ? b : a)) : axis(face);
        this.side = 3 - this.grain - this.face;
        this.note = note;
        this.color = color;
        this.adds = [];
        this.cuts = [];
        this.marks = [];
    }
    get thickness() { return this.hi[this.face] - this.lo[this.face]; }
    get width() { return this.hi[this.side] - this.lo[this.side]; }
    /** With all that it reaches into others. */
    get whole() { return { lo: this.lo.map((v, i) => Math.min(v, ...this.adds.map((a) => a.lo[i]))), hi: this.hi.map((v, i) => Math.max(v, ...this.adds.map((a) => a.hi[i]))) }; }
    /** What it is sawn to: { length (along the grain), width, thickness }. */
    get cut() { const { lo, hi } = this.whole, s = (i) => +(hi[i] - lo[i]).toFixed(3); return { length: s(this.grain), width: s(this.side), thickness: s(this.face) }; }
    get mass() { return this.solid.volume * 1e-9 * this.wood.density; }
    get solid() {
        if (this.made) return this.made;
        // What goes on over its full section is part of the box.
        const main = { lo: this.lo.slice(), hi: this.hi.slice() }, rest = [];
        for (const a of this.adds) {
            const k = [0, 1, 2].find((i) => [0, 1, 2].every((j) => j === i || (Math.abs(a.lo[j] - this.lo[j]) < NEAR && Math.abs(a.hi[j] - this.hi[j]) < NEAR)));
            if (k === undefined) rest.push(a); else { main.lo[k] = Math.min(main.lo[k], a.lo[k]); main.hi[k] = Math.max(main.hi[k], a.hi[k]); }
        }
        let s = block(main).tag(this.name);
        if (rest.length) s = s.add(...rest.map((a) => block(a).tag('tenon')));
        if (this.cuts.length) s = s.subtract(...this.cuts.map((c) => (c.lo ? block(c) : c()).tag('joint')));
        return (this.made = s);
    }
    /** Laid flat: its grain along x, its width along y, from [0, 0, 0]. */
    get flat() {
        const to = [unit(this.grain), unit(this.face)], turn = (v, a, n) => { for (let i = 0; i < n; i++) v = a === 0 ? [v[0], -v[2], v[1]] : a === 1 ? [v[2], v[1], -v[0]] : [-v[1], v[0], v[2]]; return v; };
        for (let n = 0; n < 64; n++) {
            const by = [n & 3, (n >> 2) & 3, n >> 4], [g, f] = to.map((v) => by.reduce((w, k, a) => turn(w, a, k), v));
            if (g[0] !== 1 || f[2] !== 1) continue;
            let s = this.solid;
            by.forEach((k, a) => { if (k) s = s.rotate(AXES[a], 90 * k); });
            const { min } = s.bounds;
            return s.move(-min[0], -min[1], -min[2]);
        }
        throw new Error(`joinery: '${this.name}' cannot be laid flat`);
    }
}

export class Work {
    constructor(name, { wood = 'pine', change = 4 } = {}) {
        this.name = name;
        this.wood = wood;
        /** The change of moisture over a year that is allowed for, in percent. */
        this.change = change;
        this.boards = new Map();
        this.joints = [];
        this.hardware = [];
        this.steps = [];
        this.shelves = [];
        this.faults = [];
    }

    /** `at` is its lowest corner, `size` [x, y, z], `grain` the axis that its grain goes along. */
    board(name, options) {
        if (this.boards.has(name)) throw new RangeError(`joinery: there is a board '${name}' already`);
        this.boards.set(name, new Board(name, { wood: this.wood, ...options }));
        return this;
    }
    get(name) { const b = this.boards.get(name); if (!b) throw new RangeError(`joinery: there is no board '${name}'; there are ${[...this.boards.keys()].join(', ')}`); return b; }

    // Where the end of `b` stands against `a`: the axis it goes in along, which way, and the place they share.
    meeting(a, b, what) {
        for (let k = 0; k < 3; k++) for (const s of [1, -1]) {
            if (Math.abs(s > 0 ? b.hi[k] - a.lo[k] : b.lo[k] - a.hi[k]) > NEAR) continue;
            const lo = [0, 1, 2].map((i) => (i === k ? (s > 0 ? b.hi[k] : b.lo[k]) : Math.max(a.lo[i], b.lo[i]))), hi = [0, 1, 2].map((i) => (i === k ? lo[k] : Math.min(a.hi[i], b.hi[i])));
            const [p, q] = [0, 1, 2].filter((i) => i !== k);
            if (hi[p] - lo[p] < NEAR || hi[q] - lo[q] < NEAR) continue;
            const long = hi[p] - lo[p] >= hi[q] - lo[q] ? p : q;
            return { k, s, lo, hi, long, short: p + q - long };
        }
        throw new RangeError(`joinery.${what}: '${b.name}' does not stand against '${a.name}'`);
    }
    // What is in the place that two share, deeper by `d` into the first.
    into(m, d) { const r = { lo: m.lo.slice(), hi: m.hi.slice() }; if (m.s > 0) r.hi[m.k] += d; else r.lo[m.k] -= d; return r; }
    tie(kind, a, b, m, words, more = {}) {
        this.joints.push({ kind, a: a.name, b: b.name, k: m.k, long: m.long, length: m.hi[m.long] - m.lo[m.long], way: unit(m.k).map((v) => -v * m.s), depth: 0, glued: true, words, ...more });
        a.made = b.made = null;
        return this;
    }
    /** How far a place of a board is from its lower or left end, for its drawing. */
    along(b, v) { return mm(v - b.whole.lo[b.grain]); }

    /**
     * The end of `b` goes into a groove across `a`; at the edge of `a` it is a rabbet. `stop`: the groove
     * ends so far before the edge that has the lower coordinate, and is not seen from there.
     */
    dado(an, bn, { depth, stop = 0 } = {}) {
        const a = this.get(an), b = this.get(bn), m = this.meeting(a, b, 'dado'), thick = a.hi[m.k] - a.lo[m.k], d = depth || Math.min(10, Math.round(thick / 3)), r = this.into(m, d);
        if (d > thick / 2 + NEAR) this.faults.push(`The groove for '${bn}' is ${mm(d)} mm deep and leaves only ${mm(thick - d)} mm of '${an}'`);
        r.lo[m.long] += stop;
        const kind = Math.abs(r.lo[m.short] - a.lo[m.short]) < NEAR || Math.abs(r.hi[m.short] - a.hi[m.short]) < NEAR ? 'rabbet' : 'dado', wide = r.hi[m.short] - r.lo[m.short];
        b.adds.push(r);
        a.cuts.push(r);
        a.marks.push(() => `${kind} for ${bn}: ${mm(wide)} wide, ${mm(d)} deep, from ${this.along(a, r.lo[a.grain])} to ${this.along(a, r.hi[a.grain])}${stop ? `, stopped ${mm(stop)} from the front` : ''}`);
        return this.tie(kind, a, b, m, `${kind}, ${mm(d)} mm deep`, { depth: d });
    }

    /** A tenon on the end of `b` in a mortise in `a`. A third of the thickness, 0.6 of the way into `a`, unless said; `through` shows its end. */
    tenon(an, bn, { depth, thickness, shoulder, through = false } = {}) {
        const a = this.get(an), b = this.get(bn), m = this.meeting(a, b, 'tenon'), deep = a.hi[m.k] - a.lo[m.k], w = b.hi[m.long] - b.lo[m.long], t0 = b.hi[m.short] - b.lo[m.short];
        const d = through ? deep : depth || Math.min(60, Math.round(deep * 0.6)), t = thickness || Math.max(6, Math.round(t0 / 3)), s = shoulder === undefined ? Math.max(5, Math.round(w * 0.1)) : shoulder, r = this.into(m, d), mid = (b.lo[m.short] + b.hi[m.short]) / 2;
        r.lo[m.long] = b.lo[m.long] + s;
        r.hi[m.long] = b.hi[m.long] - s;
        r.lo[m.short] = mid - t / 2;
        r.hi[m.short] = mid + t / 2;
        if (!(w - 2 * s > t / 2)) throw new RangeError(`joinery.tenon: the shoulders leave nothing of '${bn}'`);
        if (r.lo[m.short] - a.lo[m.short] < 5 || a.hi[m.short] - r.hi[m.short] < 5) this.faults.push(`The mortise for '${bn}' is less than 5 mm from a face of '${an}'`);
        b.adds.push(r);
        // Room for glue under the tenon.
        const hole = { lo: r.lo.slice(), hi: r.hi.slice() };
        if (!through) { if (m.s > 0) hole.hi[m.k] += 2; else hole.lo[m.k] -= 2; }
        if (!through && d + 2 > deep - 3) this.faults.push(`The mortise for '${bn}' comes within ${mm(deep - d - 2)} mm of the far side of '${an}'`);
        a.cuts.push(hole);
        const size = `${mm(w - 2 * s)} × ${mm(t)} mm, ${mm(d)} mm ${through ? 'through' : 'deep'}`;
        a.marks.push(() => `mortise for ${bn}: ${size}${through ? '' : ' and 2 mm for the glue'}, from ${this.along(a, r.lo[a.grain])} to ${this.along(a, r.hi[a.grain])}`);
        b.marks.push(() => `tenon into ${an}: ${size}`);
        return this.tie('mortise and tenon', a, b, m, `tenon ${size}`, { depth: d, length: w - 2 * s });
    }

    // Places along what two share, `edge` from both ends and no further apart than `apart`.
    spread(m, count, edge, apart) {
        const lo = m.lo[m.long], hi = m.hi[m.long], e = Math.min(edge, (hi - lo) / 4), n = count || Math.max(2, Math.ceil((hi - lo - 2 * e) / apart) + 1);
        return Array.from({ length: n }, (_, i) => { const p = m.lo.map((v, k) => (v + m.hi[k]) / 2); p[m.long] = n > 1 ? lo + e + (hi - lo - 2 * e) * i / (n - 1) : (lo + hi) / 2; return p; });
    }

    /** Dowels in the end of `b`, as thick as half the board at the most. */
    dowels(an, bn, { count, diameter, depth } = {}) {
        const a = this.get(an), b = this.get(bn), m = this.meeting(a, b, 'dowels'), t = m.hi[m.short] - m.lo[m.short], deep = a.hi[m.k] - a.lo[m.k], d = diameter || [6, 8, 10, 12].filter((v) => v <= t / 2).pop() || 6;
        const da = depth || Math.min(30, Math.round(deep * 0.65)), db = Math.min(40, Math.max(25, da)), at = this.spread(m, count, 30, 120), into = unit(m.k).map((v) => v * m.s);
        if (d > t / 2) this.faults.push(`Dowels of ${d} mm are thick for '${bn}', which is ${mm(t)} mm`);
        for (const p of at) {
            a.cuts.push(() => bro.cad.cylinder(d / 2, da + 1, { at: p, axis: into }));
            b.cuts.push(() => bro.cad.cylinder(d / 2, db + 1, { at: p, axis: into.map((v) => -v) }));
        }
        this.hardware.push({ count: at.length, what: `dowel ${d} × ${da + db}` });
        const where = at.map((p) => mm(p[m.long] - m.lo[m.long])).join(', ');
        a.marks.push(() => `${at.length} holes of ${d} mm, ${da + 1} deep, for ${bn}: ${where} from its edge`);
        b.marks.push(() => `${at.length} holes of ${d} mm, ${db + 1} deep, in the end at ${an}: ${where} from the edge`);
        return this.tie('dowels', a, b, m, `${at.length} dowels of ${d} mm`, { depth: 0 });
    }

    /** Screws through slanted pockets (15 degrees) in `b`, from its side that looks along `from`, as '-z'; no glue is needed. */
    pocketScrews(an, bn, { count, from, glue = false } = {}) {
        const a = this.get(an), b = this.get(bn), m = this.meeting(a, b, 'pocketScrews'), t = m.hi[m.short] - m.lo[m.short], at = this.spread(m, count, 40, 180), c = Math.cos(Math.PI / 12), s = Math.sin(Math.PI / 12);
        const way = from === undefined ? unit(m.short).map((v) => -v) : bro.cad.direction(from), out = unit(m.k).map((v, i) => -v * m.s * c + way[i] * s), run = t / 2 / s, seat = run * 0.62;
        if (Math.abs(way[m.short]) < 0.99) throw new RangeError(`joinery.pocketScrews: the pockets are in a face of '${bn}' that looks along ${AXES[m.short]}`);
        if (t < 12) this.faults.push(`'${bn}' is ${mm(t)} mm thick, too thin for pocket screws`);
        for (const p of at) b.cuts.push(() => bro.cad.cylinder(4.75, run + 30, { at: p.map((v, i) => v + out[i] * seat), axis: out }).add(bro.cad.cylinder(2, seat + 1 + t, { at: p.map((v, i) => v - out[i] * t), axis: out })));
        // As far into `a` as the thread is long, and not out of its other side.
        const long = [25, 32, 38, 50, 64].filter((l) => (l - seat) * c < a.hi[m.k] - a.lo[m.k] - 2).pop() || 25;
        this.hardware.push({ count: at.length, what: `pocket screw 4 × ${long}` });
        b.marks.push(() => `${at.length} pockets for screws into ${an}: ${at.map((p) => mm(p[m.long] - m.lo[m.long])).join(', ')} from the edge`);
        return this.tie('pocket screws', a, b, m, `${at.length} pocket screws`, { glued: glue });
    }

    // The corner where two boards are in one place, shared out between them: `rows` are the tails, as [middle, width at the end] up the corner.
    corner(tails, pins, rows, slope, what, words) {
        const t = this.get(tails), p = this.get(pins), lo = t.lo.map((v, i) => Math.max(v, p.lo[i])), hi = t.hi.map((v, i) => Math.min(v, p.hi[i])), g = t.grain, h = 3 - g - p.grain;
        if (lo.some((v, i) => hi[i] - v < NEAR) || g === p.grain) throw new RangeError(`joinery.${what}: '${tails}' and '${pins}' do not cross at a corner; both are to be as long as the outside`);
        const end = Math.abs(hi[g] - t.hi[g]) < NEAR ? 1 : -1, base = end > 0 ? lo[g] : hi[g], deep = hi[g] - lo[g], q = p.grain, x = unit(g), normal = cross(x, unit(h)), sign = normal[q];
        const prism = (points, from, to) => bro.cad.extrude(bro.cad.polygon(points.map(([u, v]) => [base + end * u, v])), { from: Math.min(from * sign, to * sign), to: Math.max(from * sign, to * sign), plane: { origin: [0, 0, 0], x, normal } });
        // Half a tail's width so far from its root; places are [from the root to the end, up].
        const half = (w, u) => w / 2 - slope * (deep - u), tail = ([c, w]) => [[-1, c - half(w, -1)], [deep + 1, c - half(w, deep + 1)], [deep + 1, c + half(w, deep + 1)], [-1, c + half(w, -1)]];
        const outside = Math.abs(lo[q] - p.lo[q]) < NEAR ? [lo[q] - 1, hi[q]] : [lo[q], hi[q] + 1];
        rows.forEach((r) => p.cuts.push(() => prism(tail(r), ...outside)));
        for (let i = 0; i <= rows.length; i++) {
            const a = rows[i - 1], b = rows[i], low = (u) => (a ? a[0] + half(a[1], u) : lo[h] - 1), high = (u) => (b ? b[0] - half(b[1], u) : hi[h] + 1);
            t.cuts.push(() => prism([[0, low(0)], [deep + 1, low(deep + 1)], [deep + 1, high(deep + 1)], [0, high(0)]], lo[q] - 1, hi[q] + 1));
        }
        const list = rows.map(([c, w]) => `${mm(c - lo[h] - w / 2)} to ${mm(c - lo[h] + w / 2)}`).join(', ');
        t.marks.push(() => `${words}, at the end toward ${pins}: ${list} from the lower edge, ${mm(deep)} long`);
        p.marks.push(() => `sockets for ${tails}: mark them from its ${what === 'dovetail' ? 'tails' : 'fingers'}, ${mm(hi[q] - lo[q])} deep`);
        this.joints.push({ kind: what === 'dovetail' ? 'dovetail' : 'box joint', a: pins, b: tails, k: q, long: h, length: hi[h] - lo[h], way: unit(q).map((v) => v * (outside[0] < lo[q] ? -1 : 1)), depth: hi[q] - lo[q], glued: true, words });
        t.made = p.made = null;
        return this;
    }
    /** Dovetails through a corner: `tails` and `pins` are both as long as the outside. `slope` 1 to 6 for soft wood, 1 to 8 for hard; `pin` is a pin's width where it is narrow. */
    dovetail(tails, pins, { count, slope, pin } = {}) {
        const t = this.get(tails), p = this.get(pins), h = 3 - t.grain - p.grain, lo = Math.max(t.lo[h], p.lo[h]), high = Math.min(t.hi[h], p.hi[h]) - lo, thick = p.thickness, k = slope || (t.wood.density > 550 ? 1 / 8 : 1 / 6);
        const n = count || Math.max(1, Math.round(high / (2.6 * thick))), narrow = pin || Math.max(4, Math.round(thick * 0.4)), each = high / n, wide = each - narrow;
        if (wide - 2 * k * thick < narrow) throw new RangeError(`joinery.dovetail: ${n} tails do not fit into ${mm(high)} mm; take fewer`);
        return this.corner(tails, pins, Array.from({ length: n }, (_, i) => [lo + each * (i + 0.5), wide]), k, 'dovetail', `${n} tail${n > 1 ? 's' : ''}, 1 in ${mm(1 / k)}`);
    }
    /** Straight fingers through a corner, some as wide as the boards are thick. */
    boxJoint(a, b, { finger } = {}) {
        const t = this.get(a), p = this.get(b), h = 3 - t.grain - p.grain, lo = Math.max(t.lo[h], p.lo[h]), high = Math.min(t.hi[h], p.hi[h]) - lo, n = Math.max(1, Math.round((high / (finger || p.thickness) - 1) / 2)), each = high / (2 * n + 1);
        return this.corner(a, b, Array.from({ length: n }, (_, i) => [lo + each * (2 * i + 1.5), each]), 0, 'boxJoint', `${n} finger${n > 1 ? 's' : ''} of ${mm(each)} mm`);
    }

    /**
     * A panel that lies in grooves in the boards round it, without glue: it goes `depth` into each,
     * and has room there to get wider across its grain. Its box is given as the opening it fills.
     */
    panel(name, round, { depth = 6 } = {}) {
        const p = this.get(name), slack = p.wood.sheet ? 0.5 : Math.max(1, Math.ceil(movement(p.wood, p.width, this.change) / 2 + 0.5));
        if (slack > depth - 3) this.faults.push(`The panel '${name}' needs ${slack} mm of room in its groove at each side; make the grooves ${slack + 4} mm deep or more`);
        const reach = { lo: p.lo.slice(), hi: p.hi.slice() }, own = { lo: p.lo.slice(), hi: p.hi.slice() }, met = round.map((n) => [this.get(n), this.meeting(this.get(n), p, 'panel')]);
        for (const [, m] of met) { const room = m.k === p.grain ? 0.5 : slack; if (m.s > 0) { reach.hi[m.k] += depth; own.hi[m.k] += depth - room; } else { reach.lo[m.k] -= depth; own.lo[m.k] -= depth - room; } }
        p.lo = own.lo;
        p.hi = own.hi;
        for (const [a, m] of met) {
            a.cuts.push(reach);
            a.marks.push(() => `groove for ${name}: ${mm(p.thickness)} wide, ${mm(depth)} deep`);
            this.tie('groove', a, p, m, `groove, ${mm(depth)} mm deep`, { glued: false, depth });
        }
        p.made = null;
        return this;
    }
    /** Lies on or against another and is glued to it, along the grain of both. */
    glue(an, bn) { const a = this.get(an), b = this.get(bn); return this.tie('glue', a, b, this.meeting(a, b, 'glue'), 'glued'); }
    /** Held so that it can move across its grain: buttons in a groove, slotted holes, a figure of eight. */
    loose(an, bn, words, hardware) { const a = this.get(an), b = this.get(bn); if (hardware) this.hardware.push(hardware); return this.tie('loose', a, b, this.meeting(a, b, 'loose'), words, { glued: false }); }
    /** Something cut out of a board: a solid where the board stands, and what its drawing says of it. */
    cut(name, solid, words) { const b = this.get(name); b.cuts.push(() => solid); if (words) b.marks.push(() => words); b.made = null; return this; }
    /** A board that carries `load` kg to the metre between two ends, looked at for sagging. */
    carries(name, options = {}) { this.shelves.push({ name, ...options }); return this; }

    /** By how much two glued boards want to move apart along the joint, over a year. */
    strainOf(j) {
        const of = (b) => (j.long === b.grain ? 0 : b.wood.swells * j.length * this.change);
        return Math.abs(of(this.get(j.a)) - of(this.get(j.b)));
    }
}
