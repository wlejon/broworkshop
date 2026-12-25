// grounds.js: the ground round a building: its plot and how it falls, and what is put on it: terraces, paths, fences,
// hedges, trees, beds and a rain garden. All of it is plain JSON in `building.grounds`, in the axes of the plan.
//
//     const g = new Grounds(building);                  // a plot about the house, when it has none yet
//     g.slope(0.04, 'south');                           // 4 cm a metre, down to the south
//     g.terrace({ area: 20, side: 'south' });
//     g.path({ from: 'front door', to: 'street' });
//     g.hedge({ side: 'street', height: 1.2 });
//     g.tree({ plant: 'apple' }); g.bed({ along: 'terrace', area: 8 }); g.rainGarden();
//
// What gets no place of its own looks for one: clear of the house, of doors and of what is there already.

import { hash } from '../dressing.js';
import { LAND } from '../garden.js';
import { COMPASS } from '../model.js';
import { add, areaOf, boxOf, centroidOf, clamp, cross, dist, dot, edgesOf, inside, left, len, mid, offRing, overlap, RAD, rectAt, sub, triangulate, unit, without } from '../plane.js';
import { lightAt } from './light.js';
import { chooseFlowers, FLOWERS, HEDGES, plantOf, sizeAt, TREES } from './plants.js';
import { rainGardenFor } from './rain.js';

/** What terraces and paths are laid with, and fences built of. */
export const PAVINGS = ['slabs', 'brick', 'gravel', 'deck'], FENCES = ['boards', 'pickets', 'wire'];
const cm = (v) => Math.round(v * 100) / 100, point = (p) => p.map(cm), ease = (t) => t * t * (3 - 2 * t);
const right = (d) => [d[1], -d[0]];
// A rectangle with its first side at its back, `n` being the way it reaches out.
const based = (ring, n) => (dot(sub(ring[3], ring[0]), n) < 0 ? [ring[2], ring[3], ring[0], ring[1]] : ring);
/** The rectangles along a line of points. */
export const strips = (line, width) => line.slice(1).map((b, i) => rectAt(mid(line[i], b), unit(sub(b, line[i])), dist(line[i], b), width));

export class Grounds {
    constructor(building) {
        if (!building.storeys.length || !building.plan(0).outline) throw new Error('building: there is no house yet to lay a garden round');
        this.building = building;
        this.data = building.grounds ??= this.blank();
    }
    /** The grounds of a building that has some, or null. */
    static of(building) { return building && building.grounds && building.storeys.length && building.plan(0).outline ? new Grounds(building) : null; }
    // A plot with the garden behind the house and a strip to the street, which is up on the plan unless the front door is below.
    blank() {
        const { building } = this, { lo, hi } = boxOf(building.plan(0).outline), door = building.plan(0).openings.find((o) => o.kind === 'front door'), up = !door || building.outward(door.edge)[1] > -0.7, [below, above] = up ? [12, 5] : [5, 12];
        return { plot: [[lo[0] - 4, lo[1] - below], [hi[0] + 4, lo[1] - below], [hi[0] + 4, hi[1] + above], [lo[0] - 4, hi[1] + above]].map(point), street: up ? 2 : 0, soil: 'loam', fall: { by: 0, to: 180 }, count: 0, things: [] };
    }
    get things() { return this.data.things; }
    get plot() { return this.data.plot; }
    get houses() { return this.building.plan(0).outlines; }
    of(kind) { return this.things.filter((t) => t.kind === kind); }
    find(id) { return this.things.find((t) => t.id === id) || null; }
    need(id) { const t = this.find(id); if (!t) throw new RangeError(`building: there is no '${id}' in the garden`); return t; }
    changed() { this.levels = this.lie = null; return this; }
    put(thing) { const t = { id: `g${++this.data.count}`, ...thing }; this.things.push(t); this.changed(); return t; }
    remove(id) { this.things.splice(this.things.indexOf(this.need(id)), 1); return this.changed(); }
    set(id, change) { Object.assign(this.need(id), change); return this.changed(); }
    /** Moves a thing by [x, y]. */
    shift(id, d) {
        const t = this.need(id), to = (p) => point(add(p, d));
        for (const k of ['ring', 'line']) if (t[k]) t[k] = t[k].map(to);
        if (t.at) t.at = to(t.at);
        return this.changed();
    }

    // ---- Sides ----

    /** The way out of a side of the plot. */
    outward(i) { const [a, b] = edgesOf(this.plot)[i]; return right(unit(sub(b, a))); }
    /** The sides somebody means: 'street', 'garden', 'neighbours', 'around' or a point of the compass. */
    sides(which) {
        const all = this.plot.map((_, i) => i), away = (i, d) => dot(this.outward(i), d), { street } = this.data;
        if (which === 'around') return all;
        if (which === 'street') return [street];
        const back = all.reduce((a, b) => (away(b, this.outward(street)) < away(a, this.outward(street)) ? b : a));
        if (which === 'garden') return [back];
        if (which === 'neighbours') return all.filter((i) => i !== street && i !== back);
        if (COMPASS[which] === undefined) throw new RangeError(`building: '${which}' is no side: street, garden, neighbours, around, ${Object.keys(COMPASS).join(', ')}`);
        const d = this.towards(which);
        return [all.reduce((a, b) => (away(b, d) > away(a, d) + 1e-6 ? b : a))];
    }
    /** A side as a direction of the plan. */
    towards(which) { if (COMPASS[which] === undefined) return this.outward(this.sides(which)[0]); const a = (COMPASS[which] - this.building.site.north) * RAD; return [Math.sin(a), Math.cos(a)]; }

    // ---- Levels ----

    /** The land falls by so many metres to a metre, down to a side; nothing makes it level. */
    slope(by, to = 'garden') { const d = this.towards(to); this.data.fall = { by, to: Math.round(this.building.bearing(d)) }; return this.changed(); }
    /** The height of the land as it was before anything was built, over the ground floor. */
    natural(p) {
        const { by, to } = this.data.fall;
        if (!by) return LAND;
        this.lie ??= { middle: boxOf(this.houses[0]).middle, far: len(boxOf(this.plot).size) / 2 + 3 };
        const a = (to - this.building.site.north) * RAD;
        return LAND - by * clamp(dot(sub(p, this.lie.middle), [Math.sin(a), Math.cos(a)]), -this.lie.far, this.lie.far);
    }
    // What lies level: the house, terraces and the floor of a rain garden.
    get flats() { return this.levels ??= [...this.houses.map((ring) => ({ ring, level: LAND })), ...this.of('terrace').map((t) => ({ ring: t.ring, level: t.level - 0.1 })), ...this.of('rain').map((t) => ({ ring: t.ring, level: t.level }))]; }
    /** The height of the land now: level where it has to be, with banks of one in three about that. */
    heightAt(p) {
        let z = this.natural(p);
        for (const { ring, level } of this.flats) {
            const off = inside(p, ring) ? 0 : offRing(p, ring), bank = 0.6 + 3 * Math.abs(level - z);
            if (off < bank) z = level + (z - level) * ease(off / bank);
        }
        return z;
    }
    /** Earth that is moved: m3 taken away and m3 put. */
    get earth() {
        const { lo, hi } = boxOf(this.plot), step = 0.5;
        let cut = 0, fill = 0;
        for (let x = lo[0] + step / 2; x < hi[0]; x += step) for (let y = lo[1] + step / 2; y < hi[1]; y += step) { const d = this.heightAt([x, y]) - this.natural([x, y]); if (d > 0) fill += d; else cut -= d; }
        return { cut: cut * step * step, fill: fill * step * step };
    }

    // ---- Where things are ----

    /** The ground a thing takes, as convex rings. */
    ringsOf(t) {
        if (t.ring) return [t.ring];
        if (t.kind === 'path') return strips(t.line, t.width);
        if (t.kind === 'tree') return [rectAt(t.at, [1, 0], 0.6, 0.6)];
        return this.runs(t).map(([a, b]) => strips([a, b], t.kind === 'hedge' ? this.wide(t) : 0.08)[0]);
    }
    wide(hedge) { return hedge.height < 0.7 ? 0.45 : 0.6; }
    /** The stretches of a hedge or fence: paths go through it. */
    runs(t) {
        const [a, b] = t.line, d = unit(sub(b, a)), l = dist(a, b), gaps = [];
        for (const p of this.of('path')) for (let i = 1; i < p.line.length; i++) {
            const u = p.line[i - 1], v = p.line[i], s = cross(d, sub(u, a)), e = cross(d, sub(v, a));
            if ((s > 0.001 && e > 0.001) || (s < -0.001 && e < -0.001) || Math.abs(s - e) < 1e-6) continue;
            const at = dot(sub(add(u, sub(v, u), s / (s - e)), a), d);
            gaps.push([at - p.width / 2 - 0.12, at + p.width / 2 + 0.12]);
        }
        return without(0, l, gaps).filter(([s, e]) => e - s > 0.25).map(([s, e]) => [add(a, d, s), add(a, d, e)]);
    }
    // The house in convex pieces, and the ground before its doors.
    get walls() { return this.pieces ??= this.houses.flatMap((r) => { const { points, triangles } = triangulate(r); return triangles.map((t) => t.map((i) => points[i])); }); }
    get doors() { return this.ways ??= this.building.plan(0).openings.filter((o) => o.exterior && o.way).map((o) => { const out = this.building.outward(o.edge); return { ...o, out, face: add(o.middle, out, o.edge.half), ring: rectAt(add(o.middle, out, o.edge.half + 0.75), o.edge.dir, o.width, 1.5) }; }); }
    /** What stands in the way of a ring: a word for it, or ''. `but` is a thing's own id; things of `over` do not count. */
    blocked(ring, { but, over = [], doors = true, off = 0 } = {}) {
        if (!ring.every((p) => inside(p, this.plot) || offRing(p, this.plot) < 0.011)) return 'the edge of the plot';
        if (this.walls.some((w) => overlap(w, ring, 0.03)) || (off && (offRing(centroidOf(ring), this.houses[0]) < off || ring.some((p) => this.houses.some((h) => offRing(p, h) < off))))) return 'the house';
        if (doors && this.doors.some((d) => overlap(d.ring, ring, 0.02))) return 'a door';
        const t = this.things.find((o) => o.id !== but && !over.includes(o.kind) && this.ringsOf(o).some((r) => overlap(r, ring, 0.02)));
        return t ? `the ${nameOf(t)}` : '';
    }
    /** Whether a thing may lie where it does; what is in its way, or ''. */
    clash(id) {
        const t = this.need(id), over = { terrace: ['path', 'hedge', 'fence'], bed: [], rain: [], tree: ['hedge', 'fence', 'bed'] }[t.kind];
        if (!over) return '';
        for (const ring of this.ringsOf(t)) { const word = this.blocked(ring, { but: id, over, doors: t.kind !== 'terrace', off: t.kind === 'rain' ? 3 : 0 }); if (word) return word; }
        return '';
    }

    // ---- Putting things there ----

    /** A terrace against the house: of an area, to a side or before a room, by its garden door where there is one. */
    terrace({ area = 16, side, room, paving = 'slabs' } = {}) {
        if (!PAVINGS.includes(paving)) throw new RangeError(`building: '${paving}' is no paving: ${PAVINGS.join(', ')}`);
        const plan = this.building.plan(0), want = side && this.towards(side), found = [];
        for (const e of plan.net.edges) {
            if (!e.exterior || (room && ![e.left, e.right].some((r) => r && r.id === room))) continue;
            const out = this.building.outward(e), faces = want ? dot(out, want) : 1, [f0, f1] = this.building.faceOf(e), doors = this.doors.filter((d) => d.edge === e);
            if (faces < 0.7) continue;
            const door = doors.filter((d) => d.glass).sort((a, b) => b.width - a.width)[0] || doors.find((d) => d.kind !== 'front door' && d.kind !== 'garage door'), s = door ? door.at : (f0 + f1) / 2, inner = e.left || e.right;
            found.push({ e, out, s, door, worth: faces * 2 + (door ? (door.glass ? 6 : 3) : 0) + (inner && inner.use === 'living' ? 2 : 0) + Math.min(6, e.length) / 6 });
        }
        if (!found.length) throw new Error(`building: the house has no outer wall ${side ? `to the ${side}` : 'there'}`);
        for (const less of [1, 0.85, 0.7, 0.55]) for (const { e, out, s, door } of found.sort((a, b) => b.worth - a.worth)) for (const flat of [1.6, 1.25, 2.2, 0.9, 3]) {
            const size = area * less, deep = Math.max(1.8, Math.sqrt(size / flat)), wide = size / deep, reach = door ? Math.max(0, wide / 2 - door.width / 2 - 0.2) : e.length / 2;
            for (let k = 0; k <= reach + 0.01; k += 0.25) for (const by of k ? [k, -k] : [0]) {
                const ring = based(rectAt(add(add(add(e.wall.a, e.dir, s + by), out, e.half), out, deep / 2), e.dir, wide, deep), out).map(point);
                if (!this.blocked(ring, { over: ['path'], doors: false })) return this.put({ kind: 'terrace', ring, level: -0.03, paving, front: out.map(cm) });
            }
        }
        throw new Error(`building: there is no room for a terrace of ${area} m2 ${side ? `to the ${side}` : 'there'}`);
    }

    // The places a path may lead to.
    ends(name, from) {
        const door = (test) => { const d = this.doors.find(test); if (!d) throw new Error(`building: the house has no ${name}`); return add(d.face, d.out, 0.05); }, near = (ring) => edgesOf(ring).map(([a, b]) => { const d = sub(b, a); return add(a, d, clamp(dot(sub(from || centroidOf(this.plot), a), d) / dot(d, d), 0.15, 0.85)); }).sort((a, b) => dist(a, from || a) - dist(b, from || b))[0];
        if (Array.isArray(name)) return name;
        if (name === 'front door') return door((d) => d.kind === 'front door');
        if (name === 'garden door') return door((d) => d.glass);
        if (name === 'garage') return door((d) => d.kind === 'garage door');
        if (name === 'street' || name === 'garden') { const [a, b] = edgesOf(this.plot)[this.sides(name)[0]], d = sub(b, a), t = clamp(dot(sub(from || mid(a, b), a), d) / dot(d, d), 0.08, 0.92); return add(a, d, t); }
        const t = this.find(name) || this.of({ 'rain garden': 'rain' }[name] || name)[0];
        if (!t) throw new Error(`building: there is no ${name} for a path to lead to`);
        return t.at ? add(t.at, unit(sub(from || [0, 0], t.at)), 0.8) : near(t.ring || this.ringsOf(t)[0]);
    }
    /** A path from one place to another round what is between: 'front door', 'garden door', 'garage', 'street', 'garden', 'terrace', 'rain garden', a thing's id or a point. */
    path({ from = 'front door', to = 'street', width = 1.2, paving = 'slabs', line } = {}) {
        if (!PAVINGS.includes(paving)) throw new RangeError(`building: '${paving}' is no paving: ${PAVINGS.join(', ')}`);
        if (!line) {
            const first = ['street', 'garden'].includes(from) ? null : this.ends(from, null), b = this.ends(to, first), a = first || this.ends(from, b);
            line = this.way(['street', 'garden'].includes(from) || Array.isArray(from) ? a : this.ends(from, b), b, width / 2);
            if (!line) throw new Error(`building: there is no way from the ${from} to the ${to}: something is before it`);
        }
        return this.put({ kind: 'path', line: line.map(point), width, paving });
    }
    // The shortest way over a half-metre grid, pulled straight.
    way(a, b, half) {
        const { lo, size } = boxOf(this.plot), step = 0.5, nx = Math.ceil(size[0] / step) + 1, ny = Math.ceil(size[1] / step) + 1, at = (c) => [lo[0] + (c % nx) * step, lo[1] + Math.floor(c / nx) * step];
        const hard = this.things.filter((t) => ['bed', 'rain', 'tree'].includes(t.kind)), free = (p) => (Math.min(dist(p, a), dist(p, b)) < 1.1 && !this.houses.some((h) => inside(p, h))) || (inside(p, this.plot) && !this.houses.some((h) => inside(p, h) || offRing(p, h) < half + 0.25) && !hard.some((t) => (t.at ? dist(p, t.at) < half + 0.5 : inside(p, t.ring) || offRing(p, t.ring) < half)));
        const far = new Float64Array(nx * ny).fill(Infinity), from = new Int32Array(nx * ny).fill(-1), open = new Set(), start = (p) => Math.min(nx - 1, Math.max(0, Math.round((p[0] - lo[0]) / step))) + nx * Math.min(ny - 1, Math.max(0, Math.round((p[1] - lo[1]) / step))), s = start(a), e = start(b), ok = new Map(), may = (c) => { if (!ok.has(c)) ok.set(c, c === s || c === e || free(at(c))); return ok.get(c); };
        far[s] = 0;
        open.add(s);
        while (open.size) {
            let c = -1;
            for (const o of open) if (c < 0 || far[o] < far[c]) c = o;
            if (c === e) break;
            open.delete(c);
            const x = c % nx, y = (c - x) / nx;
            for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
                if ((!i && !j) || x + i < 0 || y + j < 0 || x + i >= nx || y + j >= ny) continue;
                const o = c + i + j * nx, l = far[c] + Math.hypot(i, j) * step;
                if (l < far[o] - 1e-9 && may(o)) { far[o] = l; from[o] = c; open.add(o); }
            }
        }
        if (far[e] === Infinity) return null;
        const points = [b];
        for (let c = from[e]; c >= 0 && c !== s; c = from[c]) points.push(at(c));
        points.push(a);
        points.reverse();
        const sees = (p, q) => { const l = dist(p, q), n = Math.ceil(l / 0.2); for (let i = 1; i < n; i++) if (!free(add(p, sub(q, p), i / n))) return false; return true; }, out = [points[0]];
        for (let i = 0; i < points.length - 1;) { let k = points.length - 1; while (k > i + 1 && !sees(points[i], points[k])) k--; out.push(points[k]); i = k; }
        return out;
    }

    // Along sides of the plot, `off` metres in from its edge.
    along(which, off, give) {
        return this.sides(which).map((i) => {
            const [a, b] = edgesOf(this.plot)[i], d = unit(sub(b, a)), n = left(d);
            for (const t of this.things.filter((o) => (o.kind === 'hedge' || o.kind === 'fence') && o.side === i && o.kind === give.kind)) this.remove(t.id);
            return this.put({ side: i, line: [add(add(a, d, off), n, off), add(add(b, d, -off), n, off)].map(point), ...give });
        });
    }
    /** Hedges along sides; paths go through them. */
    hedge({ side = 'around', plant = 'hornbeam hedge', height } = {}) {
        const p = plantOf(plant, 'hedge');
        if (!p) throw new RangeError(`building: '${plant}' is no hedge: ${Object.keys(HEDGES).map((k) => k.replace(' hedge', '')).join(', ')}`);
        const high = clamp(height || Math.min(p.heights[1], side === 'street' ? 1.2 : 1.8), ...p.heights);
        return this.along(side, 0.45, { kind: 'hedge', plant: p.name, height: high });
    }
    fence({ side = 'around', make = 'boards', height } = {}) {
        if (!FENCES.includes(make)) throw new RangeError(`building: '${make}' is no fence: ${FENCES.join(', ')}`);
        return this.along(side, 0.05, { kind: 'fence', make, height: height || (make === 'boards' ? 1.8 : 1) });
    }

    /** A tree, where it has room for what it is after 20 years: near a side, at a point, or in the back of the garden. */
    tree({ plant = 'serviceberry', side, at } = {}) {
        const p = plantOf(plant, 'tree');
        if (!p) throw new RangeError(`building: '${plant}' is no tree: ${Object.keys(TREES).join(', ')}`);
        if (at) return this.put({ kind: 'tree', plant: p.name, at: point(at) });
        const [high, wide] = p.sizes[2], [i] = this.sides(side || 'garden'), [a, b] = edgesOf(this.plot)[i], want = add(mid(a, b), left(unit(sub(b, a))), 2 + wide / 4), { lo, hi } = boxOf(this.plot), glass = this.doors.filter((d) => d.glass);
        let best = null;
        for (const near of [1, 0.7]) {
            for (let x = lo[0] + 1; x < hi[0]; x += 0.5) for (let y = lo[1] + 1; y < hi[1]; y += 0.5) {
                const q = [x, y], off = Math.min(...this.houses.map((h) => (inside(q, h) ? -1 : offRing(q, h))));
                if (off < (wide / 2 + 0.8) * near || !inside(q, this.plot) || offRing(q, this.plot) < Math.max(1.5, wide / 4) * near) continue;
                if (this.of('tree').some((t) => dist(t.at, q) < (wide + TREES[t.plant].sizes[2][1]) / 2 * 0.9 * near) || this.blocked(rectAt(q, [1, 0], 1, 1), { over: ['hedge', 'fence'] })) continue;
                // Not in the view and the light of a garden door.
                const before = glass.some((d) => { const v = sub(q, d.face), l = len(v); return l < high * 1.5 && dot(unit(v), d.out) > 0.8; }), cost = dist(q, want) + (before ? 5 : 0) + (hash(`${x},${y}`) % 10) / 50;
                if (!best || cost < best.cost) best = { cost, at: q };
            }
            if (best) return this.put({ kind: 'tree', plant: p.name, at: point(best.at) });
        }
        throw new Error(`building: there is no room for ${/^[aeiou]/i.test(p.name) ? 'an' : 'a'} ${p.name}: after 20 years it is ${wide} m broad`);
    }

    // Lines that a bed may lie along: from a along d for l metres, reaching out along n, seen from `front`.
    borders(along) {
        const out = [];
        if (along === 'house') { for (const e of this.building.plan(0).net.edges) if (e.exterior) { const [s, t] = this.building.faceOf(e), n = this.building.outward(e); out.push({ a: add(add(e.wall.a, e.dir, s), n, e.half + 0.2), d: e.dir, l: t - s, n, front: n }); } } else if (along === 'terrace' || along === 'rain garden') {
            for (const t of this.of(along === 'terrace' ? 'terrace' : 'rain')) for (const [a, b] of edgesOf(t.ring)) { const d = unit(sub(b, a)), n = right(d); out.push({ a: add(a, n, 0.03), d, l: dist(a, b), n, front: [-n[0], -n[1]] }); }
        } else if (along === 'path') { for (const t of this.of('path')) t.line.slice(1).forEach((b, i) => { const a = t.line[i], d = unit(sub(b, a)); for (const n of [left(d), right(d)]) out.push({ a: add(a, n, t.width / 2 + 0.05), d, l: dist(a, b), n, front: [-n[0], -n[1]] }); }); } else for (const i of this.sides(along)) { const [a, b] = edgesOf(this.plot)[i], d = unit(sub(b, a)), n = left(d); out.push({ a: add(a, n, this.of('hedge').some((h) => h.side === i) ? 0.95 : 0.25), d, l: dist(a, b), n, front: n }); }
        return out;
    }
    /** A bed along the house, a terrace, a path or a side of the plot, with plants for the light it has; or `plants` of your own. */
    bed({ along = 'terrace', area = 6, plants, include = [] } = {}) {
        let best = null;
        for (const { a, d, l, n, front } of this.borders(along)) for (const deep of [1.5, 1.1, 2, 0.8]) for (let long = Math.min(l, area / deep); long * deep >= 1; long *= 0.85) {
            const size = long * deep;
            if (best && size <= best.size + 0.05) break;
            let found = null;
            for (let k = 0; k <= (l - long) / 2 + 1e-6 && !found; k += 0.25) for (const by of k ? [k, -k] : [0]) { const ring = based(rectAt(add(add(a, d, l / 2 + by), n, deep / 2), d, long, deep), n).map(point); if (!found && !this.blocked(ring)) found = ring; }
            if (found) { best = { size, ring: found, front: front.map(cm) }; break; }
        }
        if (!best) throw new Error(`building: there is no room for a bed along the ${along}`);
        const t = this.put({ kind: 'bed', ring: best.ring, front: best.front, plants: plants || [] });
        if (!plants) this.replant(t.id, include);
        return t;
    }
    /** Chooses a bed's plants anew by its light. */
    replant(id, include = []) { const t = this.need(id), seed = hash(id) % 97; t.plants = chooseFlowers({ light: t.kind === 'rain' && lightAt(this, t.ring).light === 'shade' ? 'half' : lightAt(this, t.ring).light, area: areaOf(t.ring), wet: t.kind === 'rain', include, seed }); return this.changed(); }

    /** m2 of roof whose rain runs down, as it lies on the ground. */
    get roof() { return this.building.cover ? this.building.cover.covers : areaOf(this.houses[0]); }
    /** A rain garden for the roof (or of `area`), 3 m or more from the house, where the land is low. */
    rainGarden({ area, depth = 0.2 } = {}) {
        const need = area || Math.ceil(rainGardenFor(this.roof, { soil: this.data.soil, depth }).area * 2) / 2, { lo, hi } = boxOf(this.plot);
        let best = null;
        for (const flat of [1.6, 2.4, 1, 3.5]) for (const d of [[1, 0], [0, 1]]) {
            const wide = Math.sqrt(need * flat), deep = need / wide;
            for (let x = lo[0]; x < hi[0]; x += 0.5) for (let y = lo[1]; y < hi[1]; y += 0.5) {
                const ring = rectAt([x, y], d, wide, deep);
                if (offRing([x, y], this.plot) < deep / 2 + 0.6 || this.blocked(ring, { off: 3 })) continue;
                const cost = this.natural([x, y]) * 8 + offRing([x, y], this.houses[0]) * 0.15 + Math.abs(flat - 1.6);
                if (!best || cost < best.cost) best = { cost, ring: ring.map(point) };
            }
        }
        if (!best) throw new Error(`building: there is no room for a rain garden of ${need} m2, 3 m from the house`);
        const t = this.put({ kind: 'rain', ring: best.ring, depth, front: [0, 1], plants: [], level: cm(Math.min(...best.ring.map((p) => this.natural(p))) - depth) });
        this.replant(t.id);
        return t;
    }

    // ---- What there is ----

    /** Where each plant of a bed stands: [{ plant, at }], in drifts, the high ones behind. */
    spots(bed) {
        const { ring, front } = bed, kinds = bed.plants.map((n) => FLOWERS[n]).filter(Boolean).sort((a, b) => a.height - b.height), box = [front, left(front)].map((d) => ring.map((p) => dot(p, d))), [f1, f0] = [Math.max(...box[0]), Math.min(...box[0])], [s0, s1] = [Math.min(...box[1]), Math.max(...box[1])], out = [], step = 1 / 3, seed = hash(bed.id);
        if (!kinds.length) return out;
        const dice = (i, j, k) => (hash(`${seed},${i},${j},${k}`) % 1000) / 1000, nf = Math.max(1, Math.round((f1 - f0) / step)), ns = Math.max(1, Math.round((s1 - s0) / step));
        for (let i = 0; i < nf; i++) for (let j = 0; j < ns; j++) {
            // How far back it is, with waves along the bed.
            const back = (i + 0.5) / nf + 0.22 * Math.sin(j * 0.9 + seed) + 0.12 * Math.sin(j * 0.37 + i), plant = kinds[clamp(Math.floor(back * kinds.length), 0, kinds.length - 1)];
            if (dice(i, j, 0) > plant.perArea * step * step) continue;
            out.push({ plant: plant.name, at: add(add([0, 0], front, f1 - (i + 0.3 + 0.4 * dice(i, j, 1)) * (f1 - f0) / nf), left(front), s0 + (j + 0.3 + 0.4 * dice(i, j, 2)) * (s1 - s0) / ns) });
        }
        // Every kind is there at least once.
        for (const p of kinds) if (!out.some((s) => s.plant === p.name)) { const i = kinds.indexOf(p), at = add(add([0, 0], front, f1 - (i + 0.5) / kinds.length * (f1 - f0)), left(front), s0 + (0.2 + 0.6 * dice(i, 1, 3)) * (s1 - s0)); out.push({ plant: p.name, at }); }
        return out;
    }
    /** m2 of the plot by what is on it: { plot, house, terrace, path, bed, rain, lawn }. */
    get areas() {
        const { lo, hi } = boxOf(this.plot), step = 0.25, n = { plot: 0, house: 0, terrace: 0, path: 0, bed: 0, rain: 0, lawn: 0 }, list = ['terrace', 'bed', 'rain', 'path'].flatMap((k) => this.of(k).flatMap((t) => this.ringsOf(t).map((ring) => [k, ring])));
        for (let x = lo[0] + step / 2; x < hi[0]; x += step) for (let y = lo[1] + step / 2; y < hi[1]; y += step) { const p = [x, y]; if (!inside(p, this.plot)) continue; n.plot++; const on = list.find(([, r]) => inside(p, r)); n[this.houses.some((h) => inside(p, h)) ? 'house' : on ? on[0] : 'lawn']++; }
        for (const k in n) n[k] *= step * step;
        return n;
    }
    /** In words, a line for each thing. */
    describe() {
        const a = this.areas, { by, to } = this.data.fall, compass = Object.keys(COMPASS)[Math.round(to / 45) % 8];
        return [`A plot of ${a.plot.toFixed(0)} m2, ${a.lawn.toFixed(0)} of them lawn, ${by ? `falling by ${(by * 100).toFixed(0)} cm to a metre to the ${compass}` : 'level'}, of ${this.data.soil}.`, ...this.things.map((t) => `  ${t.id}: ${this.tell(t)}.`)].join('\n');
    }
    /** A thing in words. */
    tell(t) {
        const m2 = t.ring ? `${areaOf(t.ring).toFixed(1)} m2` : '', long = t.line ? `${(t.kind === 'path' ? t.line.slice(1).reduce((n, p, i) => n + dist(p, t.line[i]), 0) : this.runs(t).reduce((n, [p, q]) => n + dist(p, q), 0)).toFixed(1)} m` : '';
        switch (t.kind) {
            case 'terrace': return `a terrace of ${m2}, ${t.paving}`;
            case 'path': return `a path of ${long}, ${t.width.toFixed(2)} m wide, ${t.paving}`;
            case 'hedge': return `a ${t.plant} of ${long}, kept at ${t.height.toFixed(1)} m`;
            case 'fence': return `a fence of ${t.make}, ${long}, ${t.height.toFixed(1)} m high`;
            case 'tree': { const [h, w] = sizeAt(TREES[t.plant], 20); return `${/^[aeiou]/i.test(t.plant) ? 'an' : 'a'} ${t.plant}, after 20 years ${h.toFixed(1)} m high and ${w.toFixed(1)} m broad`; }
            case 'bed': return `a bed of ${m2} in ${{ sun: 'the sun', half: 'half shade', shade: 'shade' }[lightAt(this, t.ring).light]} with ${t.plants.join(', ')}`;
            default: return `a rain garden of ${m2}, ${Math.round(t.depth * 100)} cm deep, with ${t.plants.join(', ')}`;
        }
    }
}
/** What a thing is called. */
export const nameOf = (t) => ({ rain: 'rain garden', tree: t.plant, hedge: t.plant }[t.kind] || t.kind);

/** Lays a whole garden where there is none of a thing yet: what was put there and what found no room. */
export function layGarden(building) {
    const g = new Grounds(building), lost = [], had = (k) => g.of(k).length, garage = g.doors.some((d) => d.kind === 'garage door'), attempt = (what, make) => { try { make(); } catch (e) { lost.push(`${what}: ${e.message.replace(/^building: /, '')}`); } };
    const area = areaOf(g.plot), size = Math.min(1, area / 420);
    if (!had('terrace')) attempt('a terrace', () => g.terrace({ area: Math.round(12 + 10 * size) }));
    if (!had('path')) { if (g.doors.some((d) => d.kind === 'front door')) attempt('a path', () => g.path()); if (garage) attempt('a drive', () => g.path({ from: 'garage', width: 3 })); }
    if (!had('hedge') && !had('fence')) { attempt('hedges', () => { g.hedge({ side: 'neighbours', height: 1.8 }); g.hedge({ side: 'garden', height: 1.8 }); g.hedge({ side: 'street', plant: 'privet hedge', height: 1 }); }); }
    if (!had('rain')) attempt('a rain garden', () => g.rainGarden());
    if (!had('tree')) { attempt('a tree', () => g.tree({ plant: 'serviceberry' })); if (area > 380) attempt('a second tree', () => g.tree({ plant: 'apple', side: 'neighbours' })); }
    if (!had('bed')) { attempt('a bed by the terrace', () => g.bed({ along: 'terrace', area: 7 })); attempt('a bed in front', () => g.bed({ along: 'street', area: 6 })); attempt('a bed by the house', () => g.bed({ along: 'house', area: 4 })); }
    return { grounds: g, lost };
}
