// lib/sheetmetal/index.js — parts folded from one sheet: a flat outline, flanges and hems
// on its edges, the solid that comes of it, and the flat pattern to cut it from.

import { allowanceOf, dieFor, forceOf, fromTable, kFactor, materialOf, reachFor, setbackOf } from './bend.js';
import { less } from './difference.js';
import { meshOf, piecesOf, wholeOf } from './folded.js';
import { blank, clearOfRoot, plainFlange, settle, shapedFlange } from './layout.js';
import { areaOf, boxOf, crossing, mapped, offLine, pointsOf, snap, snapped, turned, within } from './rings.js';
import { patternSheet } from './sheets.js';

export { allowanceOf, kFactor, MATERIALS, setbackOf } from './bend.js';
export { patternSheet } from './sheets.js';

const RAD = Math.PI / 180;
const mm = (v) => String(+v.toFixed(2));
const two = (v, or) => (v === undefined ? [or, or] : Array.isArray(v) ? v : [v, v]);
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mix = (a, i, b, j) => [a[0] * i + b[0] * j, a[1] * i + b[1] * j, a[2] * i + b[2] * j];
const clean = (v) => v.map((c) => (Math.abs(c) < 1e-12 ? 0 : Math.abs(Math.abs(c) - 1) < 1e-12 ? Math.sign(c) : c));
// A place of the sheet laid flat, in [u, v] of what lies there at `f`.
const local = (f) => ([x, y]) => { const d = [x - f.o[0], y - f.o[1]]; return [d[0] * f.u[0] + d[1] * f.u[1], d[0] * f.v[0] + d[1] * f.v[1]]; };

const RELIEFS = ['rect', 'round', 'none'], CORNERS = ['round', 'square', 'none'];

// The rings of an outline: the outer one, and what is cut from it.
function ringsOf(outline, what) {
    const o = outline instanceof bro.cad.CadOutline ? outline : outline && typeof outline.outline === 'function' ? outline.outline() : bro.cad.polygon(outline);
    const all = o.rings.map((r) => mapped(r, snapped)).sort((a, b) => Math.abs(areaOf(b)) - Math.abs(areaOf(a))), outer = pointsOf(all[0]);
    if (all.slice(1).some((r) => !within(pointsOf(r)[0], outer))) throw new RangeError(`sheetmetal: ${what} is more than one piece`);
    return all;
}

/** A part folded from one sheet, from `sheet`. Make it with `base`, then `flange`, `hem` and `cut`. */
export class SheetPart {
    constructor(options = {}) {
        const { thickness, material = 'steel', radius = thickness, relief = {}, corners = 'none', k, table, name = 'sheet' } = options;
        if (!(thickness > 0)) throw new RangeError('sheetmetal: the sheet needs a thickness');
        if (!(radius > 0)) throw new RangeError('sheetmetal: the inner radius of a bend is above nothing');
        Object.assign(this, { thickness: snap(thickness), radius: snap(radius), material: materialOf(material), name, k, shop: table });
        this.relief = this.reliefOf(relief);
        this.corners = typeof corners === 'string' ? { kind: corners } : { kind: 'round', ...corners };
        if (!CORNERS.includes(this.corners.kind)) throw new RangeError(`sheetmetal: '${this.corners.kind}' is not a hole for a corner: ${CORNERS.join(', ')}`);
        this.panels = new Map();
        this.bends = [];
        this.made = null;
    }

    reliefOf(r) {
        const o = typeof r === 'string' ? { kind: r } : r || {}, last = this.relief || { kind: 'rect', width: Math.max(this.thickness, 1), depth: this.thickness }, kind = o.kind || last.kind;
        if (!RELIEFS.includes(kind)) throw new RangeError(`sheetmetal: '${kind}' is not a relief: ${RELIEFS.join(', ')}`);
        const width = o.width || last.width;
        return { kind, width, depth: Math.max(o.depth === undefined ? last.depth : o.depth, kind === 'round' ? width / 2 : 0) };
    }

    // ── What is asked for ───────────────────────────────────────────────────

    /** The flat outline it begins from, seen from above, the sheet on z = 0. Rings within it are holes. */
    base(outline, { name = 'base' } = {}) {
        if (this.panels.size) throw new Error('sheetmetal: the part has its base already');
        const [outer, ...holes] = ringsOf(outline, 'the base');
        this.root = name;
        this.panels.set(name, { name, outer: turned(outer).map((s, i) => ({ ...s, name: s.name || `edge ${i + 1}` })), cuts: holes.map((ring) => ({ name: '', ring })) });
        this.made = null;
        return this;
    }

    // 'front' of the base, 'lip:end' of the flange 'lip', 'window:left' of a cut.
    find(address) {
        const i = String(address).lastIndexOf(':'), edge = address.slice(i + 1), at = i < 0 ? this.root : address.slice(0, i);
        let panel = this.panels.get(at), cut = '';
        if (!panel) for (const p of this.panels.values()) if (p.cuts.some((c) => c.name === at)) { panel = p; cut = at; }
        if (!panel) throw new RangeError(`sheetmetal: there is no part '${at}' of the sheet: ${[...this.panels.keys()].join(', ')}`);
        const ring = cut ? panel.cuts.find((c) => c.name === cut).ring : panel.outer, names = ring ? ring.filter((s) => s.k === 0 && !s.root).map((s) => s.name) : ['left', 'end', 'right'];
        const n = names.filter((k) => k === edge).length;
        if (n !== 1) throw new RangeError(`sheetmetal: ${n ? `${n} edges of '${at}' are` : `no straight edge of '${at}' is`} called '${edge}': ${[...new Set(names)].join(', ')}`);
        return { panel, cut, edge };
    }

    /**
     * A flange on an edge, bent up, or with `down` down. `height` is over all, from the outer
     * face of what it stands on; `leg` instead is what is flat of it. The edge stays where the
     * outer face of the flange is, or with `outside` the bend begins there. By `inset` (one, or
     * [left, right] as seen from outside) it stops short of the edge's ends, or it is `width`
     * wide with its middle `at` from the edge's. `reach` makes it wider past the bend, as far as
     * the corner with 'lap', or just short of it with 'butt'; `taper` slants its sides, in
     * degrees. `outline` gives it a shape: x to the right, y up from where the outer faces meet.
     */
    flange(on, options = {}) {
        const { panel, cut, edge } = this.find(on), t = this.thickness, o = options;
        const { angle = 90, down = false, outside = false, taper = 0, at = 0 } = o, radius = snap(o.radius === undefined ? this.radius : o.radius);
        const name = o.name || this.free(panel.name === this.root && !cut ? edge : `${cut || panel.name}-${edge}`);
        if (this.panels.has(name)) throw new RangeError(`sheetmetal: there is a '${name}' already`);
        if (!(angle > 0 && angle <= 180)) throw new RangeError(`sheetmetal: '${name}' is bent by 0 to 180 degrees`);
        if (!(radius > 0)) throw new RangeError(`sheetmetal: '${name}' needs an inner radius above nothing`);
        const k = this.factor(o.k === undefined ? this.k : o.k, radius, angle), table = o.k === undefined ? fromTable(this.shop, angle, radius, t) : null, setback = setbackOf(angle, radius, t);
        const spec = {
            name, parent: panel.name, ring: cut, edge, angle, down, radius, setback, at: snap(at), back: outside ? 0 : snap(setback), relief: this.reliefOf(o.relief), hem: !!o.hem,
            allowance: table === null ? allowanceOf(angle, radius, t, k) : table,
            inset: two(o.inset, taper && o.width === undefined ? 0.3 : 0), taper, reach: two(o.reach, 0).map((r) => (r === 'lap' ? setback : r === 'butt' ? Math.max(0, setback - t - 0.2) : r)),
        };
        // What of the thickness keeps its length, whoever said how long the bend is.
        spec.k = (spec.allowance / (angle * RAD) - radius) / t;
        const child = { name, cuts: [], bend: spec };
        if (o.outline) {
            const [outer, ...holes] = ringsOf(o.outline, `the outline of '${name}'`), { ring, wide } = shapedFlange(outer, snap(setback), name);
            spec.wide = wide;
            // Seen from outside x runs to the right, and along the bend u to the left.
            child.outer = turned(mapped(ring, ([x, y]) => snapped([wide[1] - x, y - setback]), true)).map((s, i) => ({ ...s, name: s.name || `edge ${i + 1}` }));
            child.right = wide[1];
            child.cuts = holes.map((r) => ({ name: '', ring: r }));
        } else {
            if (o.width !== undefined) spec.wide = [-o.width / 2, o.width / 2];
            spec.leg = o.leg !== undefined ? o.leg : o.height - setback;
            if (!Number.isFinite(spec.leg)) throw new TypeError(`sheetmetal: '${name}' needs a height, a leg or an outline`);
            if (!(spec.leg > 1e-3)) throw new RangeError(`sheetmetal: '${name}' has to be higher than its bend, which takes ${mm(setback)} mm`);
        }
        this.panels.set(name, child);
        this.bends.push(spec);
        this.made = null;
        return this;
    }

    /** An edge folded back on itself, `length` over all, with `gap` between (0.2). */
    hem(on, { length = 4 * this.thickness + 2, gap = 0.2, ...rest } = {}) {
        return this.flange(on, { angle: 180, height: length, radius: gap / 2, k: 0.5, hem: true, ...rest });
    }

    /**
     * A hole, in the base or `on` a flange: there seen from outside, x from the middle of its
     * bend to the right and y up from where the outer faces meet. Its edges may be bent too, by its name.
     * It may go over bends, onto what is beyond them; there it is as it is drawn on the flat sheet.
     */
    cut(outline, { on = this.root, at = [0, 0], name = '' } = {}) {
        const panel = this.panels.get(on);
        if (!panel) throw new RangeError(`sheetmetal: there is no '${on}' to cut: ${[...this.panels.keys()].join(', ')}`);
        if (name && (this.panels.has(name) || [...this.panels.values()].some((p) => p.cuts.some((c) => c.name === name)))) throw new RangeError(`sheetmetal: there is a '${name}' already`);
        const all = ringsOf(outline, name ? `the cut '${name}'` : 'a cut');
        if (all.length > 1) throw new RangeError('sheetmetal: a cut is one ring');
        panel.cuts.push({ name, ring: mapped(all[0], ([x, y]) => snapped([x + at[0], y + at[1]])).map((s, i) => ({ ...s, name: s.name || `edge ${i + 1}` })) });
        this.made = null;
        return this;
    }

    free(name) { let n = name; for (let i = 2; this.panels.has(n); i++) n = `${name}-${i}`; return n; }
    factor(k, radius, angle) {
        const v = typeof k === 'function' ? k({ radius, thickness: this.thickness, angle, material: this.material.name }) : k === undefined ? kFactor(radius, this.thickness) : k;
        if (!(v >= 0 && v <= 1)) throw new RangeError(`sheetmetal: a k-factor is from 0 to 1, not ${v}`);
        return v;
    }

    // ── What comes of it ────────────────────────────────────────────────────

    // Every flat part with its rings settled, and where it is on the sheet laid flat.
    get plan() {
        if (this.made) return this.made;
        if (!this.root) throw new Error('sheetmetal: the part has no base');
        // `across`: what is cut from the flat sheet as a whole, over bends and in corners.
        const panels = new Map(), bends = [], across = [];
        const grow = (source, outer, right, back, flat, depth) => {
            const { name, bend } = source, spread = ([x, y]) => [flat.o[0] + flat.u[0] * x + flat.v[0] * y, flat.o[1] + flat.u[1] * x + flat.v[1] * y], where = `'${name}'`, side = (r, c) => (bend ? mapped(r, ([x, y]) => snapped([right - x, y - back]), true) : r).map((s) => ({ ...s, name: c ? `${c}:${s.name}` : s.name || '' }));
            const at = (cut) => this.bends.filter((b) => b.parent === name && b.ring === cut).map((b) => (cut ? { ...b, edge: `${cut}:${b.edge}` } : b));
            const clear = bend ? clearOfRoot(outer, at(''), this.thickness, where) : { ring: outer, bends: at('') };
            const rings = [settle(clear.ring, clear.bends, where)], edge = pointsOf(rings[0]);
            const p = { name, rings, flat, depth, right, back, bend: null };
            panels.set(name, p);
            for (const c of source.cuts) {
                const what = c.name ? `the cut '${c.name}'` : 'a cut', plain = turned(side(c.ring, c.name), true), bent = c.name ? at(c.name) : [], ring = settle(plain, bent, what), pts = pointsOf(ring);
                if (within(pts[0], edge) && !crossing(pts, edge)) { rings.push(ring); continue; }
                if (bent.length) throw new RangeError(`sheetmetal: ${what} is not all within ${where}, so its edges cannot be bent`);
                across.push({ name: c.name, what, ring: turned(mapped(plain, spread)) });
            }
            for (const ring of rings) for (const [i, s] of ring.entries()) {
                if (!s.bend) continue;
                const next = ring[(i + 1) % ring.length];
                if (next.bend && this.corners.kind !== 'none') across.push(this.cornerAt(spread(s.b), s.bend, next.bend, spread(s.a)));
                const b = { ...s.bend, a: s.a, b: s.b, depth: depth + 1 }, d = clean([(s.b[0] - s.a[0]), (s.b[1] - s.a[1])].map((v, _, l) => v / Math.hypot(...l)));
                const turn = (v) => [flat.u[0] * v[0] + flat.v[0] * v[1], flat.u[1] * v[0] + flat.v[1] * v[1]], here = (v) => { const q = turn(v); return [flat.o[0] + q[0], flat.o[1] + q[1]]; };
                b.width = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
                b.along = d;
                b.out = [d[1], -d[0]];
                const u = turn([-d[0], -d[1]]), v = turn(b.out), [A, B] = [here(s.a), here(s.b)], go = (p, k) => [p[0] + v[0] * k, p[1] + v[1] * k];
                b.flat = { o: B, u, v, line: [go(A, b.allowance / 2), go(B, b.allowance / 2)] };
                bends.push(b);
                const child = this.panels.get(b.name), own = child.outer || plainFlange(snap(b.width), snap(b.leg), b);
                grow(child, own, child.outer ? child.right : b.width / 2, b.setback, { o: go(B, b.allowance), u, v }, depth + 1);
                panels.get(b.name).bend = b;
            }
        };
        const base = this.panels.get(this.root);
        grow(base, base.outer, 0, 0, { o: [0, 0], u: [1, 0], v: [0, 1] }, 0);
        const all = blank(panels.get(this.root), panels, across), edge = pointsOf(all.whole);
        for (const c of across) {
            const pts = pointsOf(c.ring);
            if (!c.corner && (!within(pts[0], edge) || crossing(pts, edge))) throw new RangeError(`sheetmetal: ${c.what} is not all within the sheet: draw a notch in the outline instead`);
        }
        if (all.pieces !== 1) throw new RangeError(`sheetmetal: what is cut from the sheet leaves ${all.pieces || 'nothing'}${all.pieces ? ' pieces' : ''} of it`);
        return this.made = { panels, bends, across, all };
    }

    // The hole where the lines of two bends meet, at `p` of the flat sheet; `to` is along one of them.
    cornerAt(p, one, other, to) {
        const { kind, width = 2 * (this.thickness + Math.max(one.radius, other.radius)) } = this.corners, r = width / 2;
        if (!(r > 1e-3)) throw new RangeError('sheetmetal: the hole in a corner needs a width');
        if (kind === 'round') return { corner: true, name: 'relief', ring: [{ k: 1, a: [p[0] + r, p[1]], b: [p[0] + r, p[1]], c: p, sweep: 2 * Math.PI, name: 'relief' }] };
        const l = Math.hypot(to[0] - p[0], to[1] - p[1]), d = [(to[0] - p[0]) / l * r, (to[1] - p[1]) / l * r], pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [p[0] + d[0] * i - d[1] * j, p[1] + d[1] * i + d[0] * j]);
        return { corner: true, name: 'relief', ring: pts.map((a, i) => ({ k: 0, a, b: pts[(i + 1) % 4], name: 'relief' })) };
    }

    // The rings of every flat part and of every bend laid flat, x along it, with all that is cut from them.
    get regions() {
        const { plan } = this;
        if (plan.regions) return plan.regions;
        const cut = (rings, f) => plan.across.reduce((left, c) => less(left, mapped(c.ring, local(f))), rings), line = (a, b, more) => ({ k: 0, a, b, name: '', ...more });
        const flats = new Map([...plan.panels].map(([name, p]) => [name, cut(p.rings, p.flat)]));
        const bent = new Map(plan.bends.map((b) => {
            const w = snap(b.width), l = b.allowance;
            return [b.name, cut([[line([0, 0], [w, 0], { bend: b }), line([w, 0], [w, l]), line([w, l], [0, l], { bend: b }), line([0, l], [0, 0])]], b.flat)];
        }));
        return plan.regions = { flats, bent };
    }

    /** Where each flat part is, folded by a share of its bends: { o, u, v, w }, w out of the side that is up in the base. */
    places(share = 1) {
        const { panels, bends } = this.plan, t = this.thickness, out = new Map([[this.root, { o: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] }]]);
        for (const b of bends) {
            const f = out.get(b.parent), at = snapped(add(add(f.o, f.u, b.b[0]), f.v, b.b[1])), u = clean(mix(f.u, -b.along[0], f.v, -b.along[1])), v = clean(mix(f.u, b.out[0], f.v, b.out[1])), w = f.w;
            // Bent less it is as long in the middle, and so rounder.
            const a = b.angle * RAD * Math.max(share, 1e-4), r = share === 1 ? b.radius : b.allowance / a - b.k * t, R = r + t;
            const [s, c] = clean([Math.sin(a), Math.cos(a)]), rise = 2 * Math.sin(a / 2) ** 2;
            const bent = b.down ? { v: clean(mix(v, c, w, -s)), w: clean(mix(w, c, v, s)), o: snapped(add(add(at, v, r * s), w, -r * rise)) } : { v: clean(mix(v, c, w, s)), w: clean(mix(w, c, v, -s)), o: snapped(add(add(at, v, R * s), w, R * rise)) };
            out.set(b.name, { ...bent, u, bend: { at, u, v, w, a, r, from: f } });
        }
        for (const name of panels.keys()) if (!out.has(name)) throw new Error(`sheetmetal: '${name}' hangs on nothing`);
        return out;
    }

    // The solids of the flat parts and of the bends, each by itself.
    get pieces() {
        const { plan } = this;
        return plan.pieces || (plan.pieces = piecesOf(this));
    }

    /** The folded part, a CadSolid. Its faces are tagged by flange: 'lip:top', 'lip:side:end', 'lip:bend:side:outer'. */
    get solid() {
        const { plan } = this;
        return plan.solid || (plan.solid = wholeOf(this));
    }

    /** The sheet laid flat, seen from the side that is up in the base, before it is bent. */
    flat() {
        const { plan } = this;
        if (plan.blank) return plan.blank;
        const { cad } = bro, { outer, holes, cut } = plan.all, pts = pointsOf(outer), { lo, hi } = boxOf(pts);
        const outline = new cad.CadOutline([outer, ...holes]), area = [outer, ...holes].reduce((n, r) => n + areaOf(r), 0);
        const lines = (list) => new cad.CadOutline(list.map((b) => [{ k: 0, a: b.flat.line[0], b: b.flat.line[1], name: b.name }]));
        const layers = { CUT: outline }, up = plan.bends.filter((b) => !b.down), down = plan.bends.filter((b) => b.down);
        if (up.length) layers.BEND_UP = lines(up);
        if (down.length) layers.BEND_DOWN = lines(down);
        return plan.blank = {
            outline, holes: holes.length, points: pts, min: lo, max: hi, size: [hi[0] - lo[0], hi[1] - lo[1]], area, cut, layers,
            /** 'dxf' or 'svg', what is cut and each way of bending on a layer of its own. */
            encode: (format) => cad.encodeOutline(layers, format),
        };
    }

    /**
     * The bends in an order to make them, from the outside in:
     * [{ n, name, on, angle, way, radius, length, k, allowance, deduction, gauge, line, die, force }].
     * `gauge`: from the bend line to the far edge of what is bent, on the flat sheet; `force` in kN.
     */
    table() {
        const { bends, panels } = this.plan, die = dieFor(this.thickness);
        const under = (name) => [name, ...bends.filter((b) => b.parent === name).flatMap((b) => under(b.name))];
        return bends.map((b, i) => ({ b, i })).sort((x, y) => y.b.depth - x.b.depth || x.i - y.i).map(({ b }, i) => {
            const { v, line } = b.flat;
            const gauge = Math.max(...under(b.name).flatMap((n) => { const { flat: f, rings } = panels.get(n); return pointsOf(rings[0]).map(([x, y]) => (f.o[0] + f.u[0] * x + f.v[0] * y - line[0][0]) * v[0] + (f.o[1] + f.u[1] * x + f.v[1] * y - line[0][1]) * v[1]); }));
            return { n: i + 1, name: b.name, on: b.parent, angle: b.angle, way: b.down ? 'down' : 'up', radius: b.radius, length: b.width, k: b.k, allowance: b.allowance, deduction: 2 * b.setback - b.allowance, gauge, line, die: b.hem ? null : die, force: b.hem ? null : forceOf(this.material.tensile, this.thickness, b.width, die) };
        });
    }

    /** Mass in grams. */
    get mass() { return this.flat().area * this.thickness * this.material.density * 1e-6; }

    /** Whether it can be cut and bent, with sentences on what is in the way: { ok, problems }. */
    check() {
        const { bends, panels } = this.plan, t = this.thickness, problems = [], { points, size } = this.flat(), m = this.material;
        const bad = crossing(points, points);
        if (bad) problems.push(`Laid flat, the sheet lies over itself at ${bad.map(mm).join(', ')}`);
        for (const b of this.table()) {
            if (b.die === null) continue;
            if (b.radius < m.tightest * t - 1e-9) problems.push(`'${b.name}' is bent to a radius of ${mm(b.radius)}; ${m.name} of ${mm(t)} mm cracks below ${mm(m.tightest * t)}`);
            const need = reachFor(b.angle, b.die);
            if (b.gauge < need - 1e-6) problems.push(`'${b.name}' reaches ${mm(b.gauge)} mm past its bend line; a die of ${b.die} needs ${mm(need)}`);
        }
        for (const p of panels.values()) p.rings.slice(1).forEach((ring) => {
            const pts = pointsOf(ring), own = p.rings[0].filter((s) => s.bend || s.root);
            for (const s of own) {
                const off = Math.min(...pts.map((q) => offLine(q, s.a, s.b)));
                if (off < 2 * t - 1e-6) problems.push(`A hole in '${p.name}' is ${mm(off)} mm from the bend of '${s.bend ? s.bend.name : p.name}' and will be drawn out of shape; ${mm(2 * t)} is enough`);
            }
        });
        // A cut that goes over a bend does so with room on both sides of it.
        for (const c of this.plan.across) for (const b of c.corner ? [] : bends) {
            const pts = pointsOf(mapped(c.ring, local(b.flat))), v = pts.map((p) => p[1]), lo = Math.min(...v), hi = Math.max(...v), beside = pts.every((p) => p[0] < 0) || pts.every((p) => p[0] > b.width);
            const off = Math.max(0, lo - b.allowance, -hi);
            if (beside || (lo < -2 * t + 1e-6 && hi > b.allowance + 2 * t - 1e-6) || off > 2 * t - 1e-6) continue;
            const what = c.what[0].toUpperCase() + c.what.slice(1);
            problems.push(off > 0 ? `${what} is ${mm(off)} mm from the bend of '${b.name}' and will be drawn out of shape; ${mm(2 * t)} is enough` : `${what} ends in the bend of '${b.name}', or close to it, and will be drawn out of shape; let it go on ${mm(2 * t)} mm past both sides of it`);
        }
        // What is not joined is not to meet when folded.
        const { flats, bent } = this.pieces, list = [...flats].map(([name, solid]) => ({ name, solid, on: panels.get(name).bend && panels.get(name).bend.parent }));
        for (const [name, solid] of bent) list.push({ name, solid, on: panels.get(name).bend.parent, bend: true });
        for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
            const a = list[i], b = list[j];
            if (a.name === b.name || (a.bend ? a.on === b.name : false) || (b.bend ? b.on === a.name : false)) continue;
            const { min: p, max: q } = a.solid.bounds, { min: r, max: s } = b.solid.bounds;
            if ([0, 1, 2].some((k) => p[k] > s[k] - 1e-6 || r[k] > q[k] - 1e-6)) continue;
            const { volume } = a.solid.interference(b.solid);
            if (volume > 1e-3) problems.push(`Folded, '${a.name}' runs into '${b.name}' by ${mm(volume)} mm3`);
        }
        if (!problems.length) problems.push(...this.solid.check().problems);
        return { ok: !problems.length, problems, size };
    }

    /** The part folded by a share of its bends, 0 to 1, coloured for a scene's createMesh: { positions, normals, colors, indices }. */
    mesh(share = 1, { color = [0.6, 0.64, 0.68], bent: tint = [0.85, 0.55, 0.25] } = {}) {
        return meshOf(this, share, color, tint);
    }

    /** One sheet with the flat pattern, its bend lines, the table of bends and the folded part: a CadDrawing. */
    drawing(options) { return patternSheet(this, options); }

    /** By the name's ending or `format`: .dxf and .svg the flat pattern, .pdf the drawing, the others (.step, .stl, .3mf, .obj) the folded part. */
    write(path, { format = path.split('.').pop().toLowerCase(), ...rest } = {}) {
        if (format === 'dxf' || format === 'svg') return bro.cad.write(path, this.flat().layers, { ...rest, format });
        if (format === 'pdf') return this.drawing(rest).pdf(path);
        return bro.cad.write(path, { [this.name]: this.solid }, { ...rest, format });
    }
}

/**
 * A sheet to fold a part from: `thickness` in mm, the inner `radius` of its bends (the
 * thickness), `material` by name or { density, tensile, tightest }, `relief` where a bend ends
 * within an edge: { kind: 'rect' | 'round' | 'none', width, depth }, `corners` the hole where the
 * lines of two bends meet: 'round', 'square' or 'none' (as it is), or { kind, width }. How long a bend is comes from `k`,
 * a number or a function of { radius, thickness, angle, material }, or from a shop's `table`
 * of { radius, angle, allowance or deduction }; else from DIN 6935.
 */
export const sheet = (options) => new SheetPart(options);
