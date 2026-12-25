// dims.js — the dimensions of a part: for each number that a call was given, the two
// places it is between, and the number in the program's text that it comes from.
//
// A dimension: { key, call, kind, value, a, b, side, per, lever }. `b` is the end
// that moves, by `per` millimetres when the value grows by one; `side` is a point off
// `a` on the side where there is room for the line, or null for one drawn in place;
// `lever` is null where the number cannot be changed in the text.

import { inside, lever } from './source.js';
import { add, dot, len, sub, unit, ways } from './trace.js';

const { cad } = bro;
const Solid = cad.CadSolid, Outline = cad.CadOutline;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const on = (p, u, v, w = 0) => add(add(add(p.origin, p.x, u), p.y, v), p.normal, w);
const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

class Maker {
    constructor(run) {
        this.run = run;
        this.out = [];
        this.keys = new Set();
        this.seen = new Set();
    }

    // A dimension of a call, `path` being the way to its number through the arguments.
    dim(rec, path, a, b, { per = 1, kind = '', side = null, to }) {
        let v = rec.args, range = null;
        for (const k of path) v = v === null || v === undefined ? undefined : v[k];
        const key = `${rec.call}:${path.join('.')}`;
        if (!isNum(v) || this.keys.has(key)) return;
        const l = len(sub(b, a));
        if (!(l > 1e-9)) return;
        const { run } = this, call = run.calls[rec.call];
        let from = null;
        if (call) {
            range = call.args[path[0]];
            for (const k of path.slice(1)) range = inside(run.tokens, range, k);
            from = lever(run.code, run.tokens, range);
            // Only a number that gives the value the call had: names may mean something else there.
            if (from) { from.at = Number(run.code.slice(from.from, from.to).replace(/_/g, '')); if (!(Math.abs(from.k * from.at + from.c - v) <= 1e-9 * Math.max(1, Math.abs(v)))) from = null; }
        }
        const A = to(a), B = to(b);
        this.keys.add(key);
        // Four holes on one `x` have one dimension for it: the others would say the same and change the same number, or none.
        const way = unit(sub(B, A));
        if (this.out.some((d) => d.call === rec.call && d.kind === kind && d.value === v && d.lever?.from === from?.from && d.lever?.k === from?.k && dot(way, sub(d.b, d.a)) > (1 - 1e-9) * len(sub(d.b, d.a)))) return;
        this.out.push({ key, call: rec.call, kind, value: v, a: A, b: B, side: side && to(add(a, side)), per: per * len(sub(B, A)) / l, lever: from });
    }

    // From a place by steps along the axes, one number each.
    steps(rec, path, start, v, dirs, to) {
        let at = start;
        for (let k = 0; k < dirs.length; k++) {
            if (!isNum(v[k])) continue;
            const next = add(at, dirs[k], v[k]);
            this.dim(rec, [...path, k], at, next, { to });
            at = next;
        }
    }

    solid(s, to = (p) => p) {
        const rec = this.run.recordOf(s);
        if (!rec || this.seen.has(rec)) return;
        this.seen.add(rec);
        if (rec.call >= 0 && OWN[rec.name]) try { OWN[rec.name].call(this, rec, to); } catch { /* a dimension that has no place is not shown */ }
        for (const input of rec.inputs) {
            const [w] = ways(rec, input);
            this.solid(input, (p) => to(w.to(p)));
        }
    }

    // A step of a part folded from sheet: a flange's height and width, and the outlines where they are.
    fold({ call, name, args, part, panel }) {
        const p = part.plan.panels.get(panel), f = part.places().get(panel), t = part.thickness, same = { to: (q) => q };
        if (call < 0 || !p) return;
        const at = (u, v, w) => add(add(add(f.o, f.u, u), f.v, v), f.w, w), seen = ([x, y]) => (p.bend ? at(p.right - x, y - p.back, 0) : at(x, y, t));
        const rec = { call, args };
        if (name === 'base' || name === 'cut') {
            const from = (args[1] && args[1].at) || [0, 0];
            if (args[0] instanceof Outline) this.outline(args[0], ([x, y]) => seen([x + from[0], y + from[1]]));
            if (name === 'cut' && args[1] && args[1].at) this.steps(rec, [1, 'at'], [0, 0, 0], args[1].at, [AXES[0], AXES[1]], ([x, y]) => seen([x, y]));
            return;
        }
        const o = args[1] || {}, { bend } = p, mid = bend.width / 2, w = bend.down ? t : 0, out = f.w.map((k) => (bend.down ? k : -k));
        if (o.outline instanceof Outline) { this.outline(o.outline, seen); return; }
        this.dim(rec, [1, name === 'hem' ? 'length' : 'height'], at(mid, -bend.setback, w), at(mid, bend.leg, w), { side: out, ...same });
        this.dim(rec, [1, 'width'], at(bend.width, bend.leg, w), at(0, bend.leg, w), { per: 0.5, side: f.v, ...same });
    }

    // The dimensions of an outline, `to` taking [u, v] into space.
    outline(o, to) {
        const rec = this.run.made.get(o);
        if (!rec || !(rec.out instanceof Outline)) return;
        const { name, args, self } = rec, O = args[args.length - 1] || {}, at = (O && O.at) || [0, 0];
        const flat = { to: (p) => to([p[0], p[1]]) }, P = (u, v) => [u, v, 0];
        const X = AXES[0], Y = AXES[1], back = [0, -1, 0];
        const place = () => { if (O.at) this.steps(rec, [args.length - 1, 'at'], P(0, 0), O.at, [X, Y], flat.to); };
        if (name === 'rect') {
            const [w, h] = args, x = O.corner ? at[0] : at[0] - w / 2, y = O.corner ? at[1] : at[1] - h / 2, per = O.corner ? 1 : 0.5, r = O.radius || 0;
            this.dim(rec, [0], P(x, y), P(x + w, y), { per, side: back, ...flat });
            this.dim(rec, [1], P(x + w, y), P(x + w, y + h), { per, side: X, ...flat });
            if (r) this.dim(rec, [2, 'radius'], P(x + w - r, y + h - r), P(x + w - r + r * Math.SQRT1_2, y + h - r + r * Math.SQRT1_2), { kind: 'R', ...flat });
            place();
        } else if (name === 'circle') {
            this.dim(rec, [0], P(...at), P(at[0] + args[0], at[1]), { kind: 'R', ...flat });
            place();
        } else if (name === 'regular') {
            const a = ((O.angle || 0) + (O.corners ? 180 / args[0] : 0)) * Math.PI / 180, r = args[1] / 2, d = [Math.cos(a) * r, Math.sin(a) * r];
            this.dim(rec, [1], P(at[0] - d[0], at[1] - d[1]), P(at[0] + d[0], at[1] + d[1]), { per: 0.5, ...flat });
            place();
        } else if (name === 'slot') {
            const a = (O.angle || 0) * Math.PI / 180, d = [Math.cos(a), Math.sin(a), 0], n = [-d[1], d[0], 0], c = P(...at), end = add(c, d, args[0] / 2);
            this.dim(rec, [0], add(c, d, -args[0] / 2), end, { per: 0.5, ...flat });
            this.dim(rec, [1], end, add(end, n, args[1]), { kind: 'R', ...flat });
            place();
        }
        if (!self) return;
        if (name === 'move') {
            const [x0, y0, x1, y1] = extent(self), c = P((x0 + x1) / 2, (y0 + y1) / 2);
            this.steps(rec, [], c, args, [X, Y], flat.to);
            this.outline(self, ([u, v]) => to([u + args[0], v + args[1]]));
        } else if (name === 'rotate') {
            const a = args[0] * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), [ox, oy] = args[1] || [0, 0];
            this.outline(self, ([u, v]) => to([ox + (u - ox) * c - (v - oy) * s, oy + (u - ox) * s + (v - oy) * c]));
        } else if (name === 'scale') this.outline(self, ([u, v]) => to([u * args[0], v * args[0]]));
        else if (name === 'mirror') this.outline(self, ([u, v]) => to(args[0] === 'x' ? [u, -v] : [-u, v]));
        else {
            this.outline(self, to);
            if (name === 'with') for (const o2 of args) if (o2 instanceof Outline) this.outline(o2, to);
        }
    }
}

// The box round an outline, an arc taken as all of its circle.
function extent(o) {
    const pts = o.rings.flat().flatMap((s) => (s.k === 2 ? s.p : s.k === 0 ? [s.a, s.b] : ((r) => [[s.c[0] - r, s.c[1] - r], [s.c[0] + r, s.c[1] + r]])(Math.hypot(s.a[0] - s.c[0], s.a[1] - s.c[1]))));
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
function flatOf(shape) {
    if (shape instanceof Outline) return shape;
    if (shape && typeof shape.outline === 'function') return shape.outline();
    return cad.polygon(shape);
}

// The way out of a face near a place on it.
function outAt(f, p) {
    if (f.type === 'plane' || !f.origin) return f.normal;
    let v = sub(p, f.origin);
    if (f.axis) v = add(v, f.axis, -dot(v, f.axis));
    if (len(v) < 1e-9) return f.normal;
    return unit(f.inward ? v.map((k) => -k) : v);
}
// The one in front, as a part is first seen.
const inFront = (list, at) => list.reduce((b, e) => (dot(at(e), [0.5, -0.7, 0.6]) > dot(at(b), [0.5, -0.7, 0.6]) + 1e-9 ? e : b));

function blend(kind) {
    return function (rec, to) {
        const { self, args } = rec, e = inFront(self.edges(args[0]), (k) => k.mid), faces = self.faces();
        const n = add(outAt(faces[e.faces[0]], e.mid), outAt(faces[e.faces[1]], e.mid));
        if (len(n) < 1e-6) return;
        const d = unit(n).map((v) => (e.convex ? -v : v));
        const one = isNum(args[1]);
        this.dim(rec, one ? [1] : [1, 0], e.mid, add(e.mid, d, one ? args[1] : args[1][0]), { kind, to });
    };
}
const standing = (o) => cad.plane({ origin: o.at || [0, 0, 0], normal: o.axis || 'z' });

const OWN = {
    box(rec, to) {
        const [w, d, h, options] = rec.args, o = options || {}, at = o.at || [0, 0, 0], loose = o.centered === false;
        const lo = loose ? at : [at[0] - w / 2, at[1] - d / 2, o.centered === true ? at[2] - h / 2 : at[2]], per = loose ? 1 : 0.5;
        const right = add(lo, AXES[0], w);
        this.dim(rec, [0], lo, right, { per, side: [0, -1, 0], to });
        this.dim(rec, [1], right, add(right, AXES[1], d), { per, side: AXES[0], to });
        this.dim(rec, [2], right, add(right, AXES[2], h), { per: o.centered === true ? 0.5 : 1, side: [Math.SQRT1_2, -Math.SQRT1_2, 0], to });
        if (o.at) this.steps(rec, [3, 'at'], [0, 0, 0], o.at, AXES, to);
    },
    cylinder(rec, to) {
        const [r, h, options] = rec.args, o = options || {}, p = standing(o), low = o.centered ? -h / 2 : 0;
        this.dim(rec, [0], on(p, 0, 0, low + h), on(p, r, 0, low + h), { kind: 'R', to });
        this.dim(rec, [1], on(p, r, 0, low), on(p, r, 0, low + h), { per: o.centered ? 0.5 : 1, side: p.x, to });
        if (o.at) this.steps(rec, [2, 'at'], [0, 0, 0], o.at, AXES, to);
    },
    cone(rec, to) {
        const [r0, r1, h, options] = rec.args, o = options || {}, p = standing(o), wide = Math.max(r0, r1);
        this.dim(rec, [0], on(p, 0, 0), on(p, r0, 0), { kind: 'R', to });
        this.dim(rec, [1], on(p, 0, 0, h), on(p, r1, 0, h), { kind: 'R', to });
        this.dim(rec, [2], on(p, wide, 0), on(p, wide, 0, h), { side: p.x, to });
        if (o.at) this.steps(rec, [3, 'at'], [0, 0, 0], o.at, AXES, to);
    },
    sphere(rec, to) {
        const [r, options] = rec.args, at = (options && options.at) || [0, 0, 0];
        this.dim(rec, [0], at, add(at, AXES[0], r), { kind: 'R', to });
        if (options && options.at) this.steps(rec, [1, 'at'], [0, 0, 0], at, AXES, to);
    },
    torus(rec, to) {
        const [r, t, options] = rec.args, p = standing(options || {});
        this.dim(rec, [0], on(p, 0, 0), on(p, r, 0), { kind: 'R', to });
        this.dim(rec, [1], on(p, r, 0), on(p, r + t, 0), { kind: 'R', to });
    },
    extrude(rec, to) {
        const [shape, depth, options] = rec.args, o = { ...(depth && typeof depth === 'object' ? depth : { depth }), ...(options || {}) };
        const p = cad.plane(o.plane || shape.plane, o.offset), flat = flatOf(shape), [, y0, x1] = extent(flat);
        let low = isNum(o.from) ? o.from : 0, high = isNum(o.to) ? o.to : o.depth;
        if (o.both) low = -high / 2, high /= 2;
        const side = add(p.x, p.y, -1), from = on(p, x1, y0, low), end = on(p, x1, y0, high), where = depth && typeof depth === 'object' ? 1 : 2;
        this.dim(rec, isNum(depth) ? [1] : isNum(o.to) ? [where, 'to'] : [where, 'depth'], from, end, { per: o.both ? 0.5 : 1, side: unit(side), to });
        this.outline(shape, ([u, v]) => to(on(p, u, v, Math.max(low, high))));
    },
    revolve(rec, to) {
        const [shape, options] = rec.args, o = options || {}, p = cad.plane(o.plane || shape.plane, o.offset);
        this.outline(shape, ([u, v]) => to(on(p, u, v)));
    },
    fillet: blend('R'),
    chamfer: blend('C'),
    shell(rec, to) {
        const { self, args } = rec, o = args[1] || {}, open = new Set(o.open === undefined ? [] : self.faces(o.open).map((f) => f.id));
        const walls = self.faces((f) => f.type === 'plane' && !open.has(f.id));
        if (!walls.length) return;
        const f = inFront(walls, (k) => k.normal);
        this.dim(rec, [0], f.center, add(f.center, f.normal, o.outward ? args[0] : -args[0]), { to });
    },
    offsetFaces(rec, to) {
        const f = rec.self.faces(rec.args[0])[0], n = outAt(f, f.center);
        this.dim(rec, [1], f.center, add(f.center, n, rec.args[1]), { to });
    },
    move(rec, to) {
        const { args, self } = rec, list = Array.isArray(args[0]), t = list ? args[0] : args;
        // `to` takes what the call gave; the way there starts where the solid was.
        this.steps(rec, list ? [0] : [], self.center, t, AXES, to);
    },
    linearPattern(rec, to) {
        const o = rec.args[0], tool = o.cut || o.of || rec.self, c = tool.solid instanceof Solid ? tool.solid.center : tool.center;
        this.steps(rec, [0, 'step'], c, o.step, AXES, to);
        if (o.step2) this.steps(rec, [0, 'step2'], c, o.step2, AXES, to);
    },
    hole(rec, to) {
        const o = rec.args[0] || {}, plain = o.on && typeof o.on === 'object' && o.on.origin && !o.on.tags;
        const p = cad.plane(plain ? o.on : rec.self.face(o.on === undefined ? { normal: '+z', max: 'z' } : o.on));
        const several = o.at && Array.isArray(o.at[0]), places = !o.at ? [[0, 0]] : several ? o.at : [o.at];
        const [u, v] = places[0], r = (o.diameter || 0) / 2, X = p.x, Y = p.y;
        if (o.diameter) this.dim(rec, [0, 'diameter'], on(p, u - r, v), on(p, u + r, v), { per: 0.5, kind: '⌀', to });
        if (o.depth) this.dim(rec, [0, 'depth'], on(p, u + r, v), on(p, u + r, v, -o.depth), { side: X, to });
        for (const [name, bore] of [['counterbore', o.counterbore], ['countersink', o.countersink]]) {
            if (!bore || typeof bore !== 'object') continue;
            const R = bore.diameter / 2;
            this.dim(rec, [0, name, 'diameter'], on(p, u, v - R), on(p, u, v + R), { per: 0.5, kind: '⌀', to });
            if (bore.depth) this.dim(rec, [0, name, 'depth'], on(p, u, v - R), on(p, u, v - R, -bore.depth), { side: Y.map((k) => -k), to });
        }
        if (o.at) places.slice(0, 12).forEach((q, i) => this.steps(rec, several ? [0, 'at', i] : [0, 'at'], p.origin, q, [X, Y], to));
    },
};

/** All dimensions of what a run made. */
export function dimsOf(run) {
    const m = new Maker(run);
    for (const { solid } of run.parts) m.solid(solid);
    for (const f of run.folds) if (f.part.made && run.parts.some((p) => p.solid === f.part.made.solid)) m.fold(f);
    return m.out;
}

/** How much `b` of a dimension moves when its value grows by one. */
export const pull = (d) => unit(sub(d.b, d.a)).map((v) => v * d.per * (d.value < 0 ? -1 : 1));
