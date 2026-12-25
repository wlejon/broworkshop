// solids.js: a building as triangles, a mesh for each material of each storey: whole, or cut open over a floor.
//
//     solids(building)                        // [{ name, storey, material, mesh: { positions, normals, indices, colors? } }]
//     solids(building, { upTo: 0, cut: 1.2 }) // the ground floor, its walls cut at 1.2 m
//
// The scene's axes: x as in the plan, y up, z toward the bottom of the sheet (the plan's -y).

import { dress, stuffsOf } from './dressing.js';
import { chairsOf, placeOf } from './furnish.js';
import { thicknessOf } from './materials.js';
import { add, areaOf, clip, dist, dot, edgesOf, forward, left, mid, minus, offRing, rectAt, sub, tidy, triangulate, turned, unit } from './plane.js';
import { layersOf, solidOf } from './plans.js';
import { heightOn } from './roof.js';
import { footprint } from './walls.js';

const linear = (hex) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
/** What things look like: the options of scene.createMesh. Change them here, or give your own to `Stage`. */
export const LOOKS = {
    facade: { color: '#e9e5dc', roughness: 0.92 },
    plaster: { color: '#efe8db', roughness: 0.95 },
    'wall tiles': { color: '#e4eae9', roughness: 0.3 },
    cut: { color: '#33373b', roughness: 0.9 },
    wood: { color: '#b07f4c', roughness: 0.5 },
    tile: { color: '#a9aeac', roughness: 0.35 },
    screed: { color: '#9d9c98', roughness: 0.9 },
    ceiling: { color: '#f4f3f0', roughness: 0.96 },
    stair: { color: '#a87c4f', roughness: 0.5 },
    rail: { color: '#3a3d40', roughness: 0.45, metallic: 0.6 },
    frame: { color: '#4a4f52', roughness: 0.5 },
    door: { color: '#ece9e3', roughness: 0.5 },
    'front door': { color: '#3f5a52', roughness: 0.45 },
    glass: { color: [0.75, 0.85, 0.87, 0.14], roughness: 0.03, metallic: 0, castsShadow: false },
    plinth: { color: '#8f8f8a', roughness: 0.95 },
    gutter: { color: '#8d9396', roughness: 0.45, metallic: 0.7 },
    'roof tiles': { color: '#8a5242', roughness: 0.85, vertexColorTint: true },
    'roof edge': { color: '#6c5a49', roughness: 0.8 },
    'flat roof': { color: '#a3a29d', roughness: 0.95 },
    furniture: { color: '#ffffff', roughness: 0.75, vertexColorTint: true },
};
const TINTED = ['furniture', 'roof tiles'];   // a colour at each corner, times the look's own

// Triangles gathered by storey and material.
class Bins {
    constructor() { this.bins = new Map(); }
    bin(storey, material) {
        const key = `${storey}|${material}`;
        if (!this.bins.has(key)) this.bins.set(key, { storey, material, positions: [], normals: [], indices: [], colors: TINTED.includes(material) ? [] : null });
        return this.bins.get(key);
    }
    /** A flat convex face, counter-clockwise as it is seen, its corners [x, y, z] with z up. */
    face(storey, material, points, colour) {
        const b = this.bin(storey, material), n = [0, 0, 0], first = b.positions.length / 3;
        points.forEach((p, i) => { const q = points[(i + 1) % points.length]; n[0] += (p[1] - q[1]) * (p[2] + q[2]); n[1] += (p[2] - q[2]) * (p[0] + q[0]); n[2] += (p[0] - q[0]) * (p[1] + q[1]); });
        const l = Math.hypot(...n);
        if (l < 1e-9) return;
        for (const p of points) { b.positions.push(p[0], p[2], -p[1]); b.normals.push(n[0] / l, n[2] / l, -n[1] / l); if (b.colors) b.colors.push(...(colour || [0.6, 0.6, 0.6]), 1); }
        for (let i = 1; i + 1 < points.length; i++) b.indices.push(first, first + i, first + i + 1);
    }
    /** A ring raised from z0 to a top (a number, or a function of the place); `side(a, b)` names a side's material, or null for none. */
    prism(storey, ring, z0, top, { side, cap, base = null, colour } = {}) {
        const up = typeof top === 'function' ? top : () => top, r = forward(ring);
        if (r.length < 3 || !(Math.max(...r.map(up)) > z0 + 1e-5)) return;
        for (const [a, b] of edgesOf(r)) { const m = typeof side === 'function' ? side(a, b) : side; if (m) this.face(storey, m, [[...a, z0], [...b, z0], [...b, up(b)], [...a, up(a)]], colour); }
        const { points, triangles } = r.length > 4 ? triangulate(r) : { points: r, triangles: [r.map((_, i) => i)] };
        for (const t of triangles) {
            if (cap) this.face(storey, cap, t.map((i) => [...points[i], up(points[i])]), colour);
            if (base) this.face(storey, base, t.slice().reverse().map((i) => [...points[i], z0]), colour);
        }
    }
    box(storey, material, ring, z0, z1, colour) { this.prism(storey, ring, z0, z1, { side: material, cap: material, base: material, colour }); }
    get list() {
        return [...this.bins.values()].filter((b) => b.indices.length).map((b) => ({ name: `${b.material}, storey ${b.storey}`, storey: b.storey, material: b.material, mesh: { positions: new Float32Array(b.positions), normals: new Float32Array(b.normals), indices: new Uint32Array(b.indices), ...(b.colors ? { colors: new Float32Array(b.colors) } : {}) } }));
    }
}

/** A ring with holes, and without other rings, as convex pieces. */
export function flat(ring, holes = [], without = []) {
    const { points, triangles } = triangulate(ring, holes);
    return triangles.flatMap((t) => without.reduce((list, w) => list.flatMap((p) => minus(p, forward(w))), [t.map((i) => points[i])]));
}
const WET = ['bath', 'wc', 'ensuite', 'utility', 'kitchen'];

/**
 * The building's meshes. `upTo` leaves away what is over that storey (and the roof), `cut` cuts that
 * storey's walls so many metres over its floor; `furniture`, `dressed` (curtains, rugs and pictures) and
 * `doors` (standing open) may be left out.
 */
export function solids(building, { upTo = null, cut = null, furniture = true, dressed = furniture, doors = true } = {}) {
    const bins = new Bins(), last = upTo === null ? building.storeys.length - 1 : Math.min(upTo, building.storeys.length - 1), open = upTo !== null, top = building.storeys.length - 1;
    for (let n = 0; n <= last; n++) {
        const plan = building.plan(n), high = open && n === last ? cut ?? plan.clear : Infinity, given = { bins, building, plan, n, z: plan.z, high };
        for (const e of plan.net.edges) wallOf(given, e, !open && n === top);
        for (const o of plan.openings) openingOf(given, o, doors);
        floorOf(given, open && n === last);
        for (const s of plan.stairs) stairOf(given, s);
        if (!furniture) continue;
        for (const f of plan.storey.furniture) pieceOf(given, f);
        if (dressed) dress(building, plan, (ring, z0, z1, colour) => { const b = Math.min(z1, high); if (b > z0 + 1e-4) bins.box(n, 'furniture', forward(ring), plan.z + z0, plan.z + b, colour); });
    }
    if (!open) roofOf(bins, building);
    return bins.list;
}

// ---- Walls ----

function wallOf({ bins, building, plan, n, z, high }, e, roofed) {
    const wall = e.wall, cover = roofed && e.exterior ? building.cover : null, full = building.topOf(plan, e), bends = cover ? building.crown(n, e).slice(1, -1).map(([s]) => s) : [];
    // Into the roof by a little: two faces in one place would flicker.
    const topAt = (p) => z + Math.min(high, full + (cover ? Math.max(0, cover.heightAt(p)) + 0.05 : 0));
    const ends = [e.start, e.end].filter((end) => !end.open).map((end) => [end.l, end.m, end.r]);
    const side = (a, b) => {
        const m = mid(a, b), off = dot(sub(m, wall.a), e.normal);
        if (Math.abs(Math.abs(off) - e.half) > 1e-3 || Math.abs(dot(unit(sub(b, a)), e.dir)) < 0.99) return ends.some((list) => [a, b].every((p) => list.some((q) => dist(p, q) < 1e-5))) ? null : 'plaster';
        const room = off > 0 ? e.left : e.right;
        return !room ? (e.exterior || !e.left ? 'facade' : 'plaster') : room.use === 'bath' || room.use === 'ensuite' ? 'wall tiles' : 'plaster';
    };
    const cap = high < full ? 'cut' : 'plaster';
    const raise = (from, to, z0, top) => {
        const stops = [from, ...bends.filter((s) => s > from + 1e-4 && s < to - 1e-4), to];
        for (let i = 0; i + 1 < stops.length; i++) bins.prism(n, footprint(e, stops[i], stops[i + 1]), z0, top, { side, cap, base: z0 > z + 0.01 ? 'plaster' : null });
    };
    for (const [from, to] of solidOf(e, plan.openings)) raise(from, to, n ? z : z - 0.15, topAt);
    if (!n && e.exterior) {
        // The plinth stands a centimetre out, but at doors.
        const [f0, f1] = building.faceOf(e), at = (s, off) => add(add(wall.a, e.dir, s), e.normal, off * e.outside);
        for (const [a, b] of solidOf(e, plan.openings, (o) => o.sill > 0.16)) {
            // (A short piece between two doors would look like something left lying there.)
            if (b - a < 1.6 && a > e.s0 + 1e-6 && b < e.s1 - 1e-6) continue;
            const p = a <= e.s0 + 1e-6 ? f0 - 0.012 : a, q = b >= e.s1 - 1e-6 ? f1 + 0.012 : b;
            bins.box(n, 'plinth', forward([at(p, e.half - 0.01), at(q, e.half - 0.01), at(q, e.half + 0.012), at(p, e.half + 0.012)]), z - 0.15, z + 0.15);
        }
    }
    for (const o of plan.openings) {
        if (o.edge !== e) continue;
        const foot = n ? z : z - 0.15, under = z + Math.min(o.sill, high), over = z + o.sill + o.height;
        if (under > foot + 1e-3) bins.prism(n, footprint(e, o.s0, o.s1), foot, under, { side, cap: o.sill > high ? 'cut' : o.way ? 'screed' : 'plaster' });
        if (o.sill + o.height < Math.min(high, full) - 1e-3) raise(o.s0, o.s1, over, topAt);
    }
}

function openingOf({ bins, building, plan, n, z, high }, o, doors) {
    const e = o.edge, at = (s, off) => add(add(e.wall.a, e.dir, s), e.normal, off);
    const bar = (material, s0, s1, off0, off1, z0, z1) => { const b = Math.min(z1, z + high); if (b - z0 > 1e-3 && s1 - s0 > 1e-3) bins.box(n, material, [at(s0, off0), at(s1, off0), at(s1, off1), at(s0, off1)], z0, b); };
    // Frames and linings go 2 mm into the wall about them, for no two faces to lie in one plane.
    const s0 = o.s0 - 0.002, s1 = o.s1 + 0.002, z0 = z + o.sill - (o.sill ? 0.002 : 0), z1 = z + o.sill + o.height + 0.002, w = s1 - s0;
    if (o.glass) {
        // The window stands in line with the wall's bearing layer's outer face, a sill before and behind it.
        const layers = layersOf(building, e), body = e.exterior ? layers.reduce((a, b) => (Math.abs(b.to - b.from) >= 0.1 && !['insulation'].includes(b.material) ? b : a), layers[0]) : null;
        const g = body ? (e.outside < 0 ? body.from + 0.05 : body.to - 0.05) : 0, f = 0.04, t = 0.055, count = Math.max(1, Math.round(w / 0.95));
        bar('frame', s0, s0 + t, g - f, g + f, z0, z1); bar('frame', s1 - t, s1, g - f, g + f, z0, z1);
        bar('frame', s0 + t, s1 - t, g - f, g + f, z0, z0 + t); bar('frame', s0 + t, s1 - t, g - f, g + f, z1 - t, z1);
        for (let i = 1; i < count; i++) { const s = s0 + w * i / count; bar('frame', s - t * 0.7, s + t * 0.7, g - f, g + f, z0 + t, z1 - t); }
        bar('glass', s0 + t, s1 - t, g - 0.006, g + 0.006, z0 + t, z1 - t);
        if (o.sill > 0.2 && e.exterior) {
            const out = e.outside * (e.half + 0.04), inn = -e.outside * (e.half + 0.03);
            bar('frame', s0, s1, Math.min(out, g), Math.max(out, g), z0 - 0.02, z0 + 0.012);
            bar('door', s0, s1, Math.min(inn, g), Math.max(inn, g), z0 - 0.02, z0 + 0.012);
        }
        return;
    }
    if (o.kind === 'opening') return;
    if (o.kind === 'garage door') { const g = -e.outside * (e.half - 0.06); bar('door', s0, s1, g - 0.025, g + 0.025, z0, z1); return; }
    // The lining, and the leaf standing open.
    const h = e.half + 0.006, look = o.exterior ? 'front door' : 'door', t = 0.03;
    bar('door', s0, s0 + t, -h, h, z0, z1); bar('door', s1 - t, s1, -h, h, z0, z1); bar('door', s0 + t, s1 - t, -h, h, z1 - t, z1);
    if (!doors) return;
    if (o.leaf) {
        const side = o.side === 'left' ? 1 : -1, first = o.hinge === 'a', a = first ? s0 + t : s1 - t - 0.04;
        bar(look, a, a + 0.04, side > 0 ? e.half : -e.half - w + 0.05, side > 0 ? e.half + w - 0.05 : -e.half, z0 + 0.01, z1 - t);
    } else bar(look, s0 - w * 0.9, s0 + 0.05, e.half + 0.015, e.half + 0.05, z0 + 0.01, z1);
}

// ---- Floors and stairs ----

function floorOf({ bins, building, plan, n, z }, open) {
    const under = building.slabUnder(n), t = thicknessOf(under), voids = plan.voids.map((v) => v.ring), over = !open && n + 1 < building.storeys.length ? building.plan(n + 1).voids.map((v) => v.ring) : [];
    const level = (material, pieces, h, down = false) => { for (const p of pieces) bins.face(n, material, (down ? p.slice().reverse() : p).map((q) => [...q, h])); };
    for (const r of plan.rooms) {
        const wet = WET.includes(r.use);
        level(wet ? 'tile' : r.use === 'garage' ? 'screed' : 'wood', flat(r.ring, r.holes, voids), z);
        if (!open) level('ceiling', flat(r.ring, r.holes, over), z + plan.clear, true);
    }
    for (const o of plan.openings) if (o.way) level('wood', [forward(footprint(o.edge, o.s0, o.s1))], z + 0.001);
    // The slab itself is seen from under and at the edge of a stairwell.
    const ring = n ? building.slabRing(n) : null;
    if (ring) level('screed', flat(ring, [], voids), z - 0.004);
    for (const v of plan.voids) {
        for (const [a, b] of edgesOf(forward(v.ring))) bins.face(n, 'plaster', [[...b, z - t], [...a, z - t], [...a, z], [...b, z]]);
        rail({ bins, plan, n, z }, v);
    }
}

// Round a stairwell, but at walls and where the stair arrives.
function rail({ bins, plan, n, z }, { ring, stair }) {
    for (const [a, b] of edgesOf(forward(ring))) {
        const m = mid(a, b), d = unit(sub(b, a)), l = dist(a, b);
        if (plan.rooms.some((r) => offRing(m, r.ring) < 0.1) || dist(m, stair.top) < Math.min(0.6, stair.width * 0.6)) continue;
        bins.box(n, 'rail', rectAt(m, d, l, 0.05), z + 0.88, z + 0.93);
        const count = Math.ceil(l / 0.12);
        for (let i = 0; i <= count; i++) bins.box(n, 'rail', rectAt(add(a, d, l * i / count), d, 0.016, 0.016), z, z + 0.88);
    }
}
function stairOf({ bins, n, z, high }, s) {
    for (const t of s.treads) if (t.z - s.rise < high) bins.box(n, 'stair', t.ring, z + Math.max(0, t.z - s.rise * 1.7), z + t.z);
}

// ---- Roof ----

function roofOf(bins, building) {
    const { cover } = building;
    if (!cover) return;
    const n = building.storeys.length, z = building.level(n), t = building.roofDepth, skin = building.roof.kind === 'flat' ? 'flat roof' : 'roof tiles', at = (f, p, k) => [...p, z + heightOn(f.plane, p) + k];
    const tiled = skin === 'roof tiles', rim = t + (tiled ? 0.042 : 0);
    for (const f of cover.facets) for (const p of f.ring.length > 4 ? flat(f.ring) : [f.ring]) {
        if (!tiled) bins.face(n, skin, p.map((q) => at(f, q, t)));
        bins.face(n, 'roof edge', p.slice().reverse().map((q) => at(f, q, 0)));
        if (tiled) tilesOf(bins, n, f, p, (q, k) => at(f, q, t + k));
    }
    for (const l of cover.lines) {
        const d = unit(sub(l.b, l.a)), m = mid(l.a, l.b), long = dist(l.a, l.b), za = heightOn(l.facet.plane, l.a), zb = heightOn(l.facet.plane, l.b);
        if (l.kind === 'edge') {
            bins.face(n, 'roof edge', [at(l.facet, l.a, 0), at(l.facet, l.b, 0), at(l.facet, l.b, rim), at(l.facet, l.a, rim)]);
            // Water runs to the level edges at the foot of a slope.
            if (tiled && Math.abs(za - zb) < 1e-3 && za < cover.low + 1e-3) {
                const out = [d[1], -d[0]], box = (off, w, z0, z1) => bins.box(n, 'gutter', rectAt(add(m, out, off), d, long, w), z + za + z0, z + za + z1);
                box(0.07, 0.12, rim - 0.12, rim - 0.105); box(0.015, 0.012, rim - 0.12, rim - 0.03); box(0.125, 0.012, rim - 0.12, rim - 0.03);
            }
        } else if (tiled) {
            // Over a ridge or a hip a row of caps; none in a valley.
            const s = left(d), high = (za + zb) / 2, sides = [1, -1].map((k) => cover.heightAt(add(m, s, k * 0.1)));
            if (sides.some((h) => h > high + 1e-3)) continue;
            const top = (p, k) => [...p, z + heightOn(l.facet.plane, p) + t + k], count = Math.max(1, Math.round(long / 0.36));
            for (let i = 0; i < count; i++) {
                const p = add(l.a, d, long * i / count), q = add(l.a, d, long * (i + 1) / count + 0.02), v = 0.8 + 0.25 * chance(i, 3), tone = [v, v, v];
                for (const [k, h] of [[1, sides[0]], [-1, sides[1]]]) {
                    const fall = (high - h) / 0.1 * 0.13, side = (r, lift) => { const o = top(r, 0.075 + lift - fall); const e = add(r, s, k * 0.13); return [...e, o[2]]; }, face = [top(p, 0.075), top(q, 0.09), side(q, 0.015), side(p, 0)];
                    bins.face(n, skin, k > 0 ? face.reverse() : face, tone);
                    const low = [side(p, 0), side(q, 0.015)].map((r) => [r[0], r[1], r[2] - 0.05]), skirt = [side(p, 0), side(q, 0.015), low[1], low[0]];
                    bins.face(n, skin, k > 0 ? skirt.reverse() : skirt, tone);
                }
                bins.face(n, skin, [side3(p, s, 0.13, (sides[0] - high) / 0.1 * 0.13), side3(p, s, -0.13, (sides[1] - high) / 0.1 * 0.13), side3(p, s, 0, 0)].map(([x, y, h]) => [x, y, top(p, 0.075)[2] + h]).reverse(), tone);
            }
        }
    }
}
const side3 = (p, s, off, h) => [...add(p, s, off), h];
const chance = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };

// Courses of tiles up a slope, each lying on the one below, its joints over the middle of theirs, no two of quite one colour.
function tilesOf(bins, n, { plane }, ring, at) {
    const slope = Math.hypot(plane[0], plane[1]), up = unit(plane), across = left(up), step = 0.34 / Math.hypot(1, slope), wide = 0.3, high = ring.map((p) => dot(p, up)), over = ring.map((p) => dot(p, across));
    for (let k = Math.floor(Math.min(...high) / step); k * step < Math.max(...high); k++) {
        const low = k * step, course = clip(clip(ring, [...up, -low]), [-up[0], -up[1], low + step]);
        if (course.length < 3) continue;
        for (let i = Math.floor(Math.min(...over) / wide) - 1; i * wide < Math.max(...over); i++) {
            const from = (i + (k % 2 ? 0.5 : 0)) * wide, tile = tidy(clip(clip(course, [...across, -from]), [-across[0], -across[1], from + wide]));
            if (tile.length < 3 || areaOf(tile) < 1e-4) continue;
            const v = 0.78 + 0.34 * chance(i, k), warm = 0.06 * (chance(k, i + 9) - 0.5), tone = [v + warm, v, v - warm], lift = (p) => 0.012 + 0.028 * (1 - (dot(p, up) - low) / step);
            bins.face(n, 'roof tiles', tile.map((p) => at(p, lift(p))), tone);
            for (const [a, b] of edgesOf(tile)) if (Math.abs(dot(a, up) - low) < 1e-5 && Math.abs(dot(b, up) - low) < 1e-5) bins.face(n, 'roof tiles', [at(a, 0), at(b, 0), at(b, lift(b)), at(a, lift(a))], tone);
        }
    }
}

// ---- Furniture ----

const TONE = Object.fromEntries(Object.entries({ linen: '#e8e4da', blanket: '#7d8f96', wood: '#b58a5c', dark: '#54443a', white: '#f2f2ef', sofa: '#8a8f86', steel: '#a5a9ab', black: '#26282a', ceramic: '#f6f7f6', books: '#8d5a44', car: '#4b5d6b', water: '#cfdadd' }).map(([k, v]) => [k, linear(v)]));

function pieceOf({ bins, building, n, z, high }, piece) {
    const soft = ['sofa', 'armchair', 'bed'].includes(piece.kind) ? stuffsOf(building, piece.room) : null, tones = soft ? { ...TONE, ...soft } : TONE;
    const [w, d] = piece.size, ex = turned(piece.angle), ey = left(ex), p = (x, y) => add(add(piece.at, ex, x), ey, y);
    const box = (tone, x0, y0, x1, y1, z0, z1) => { const b = Math.min(z1, high); if (b > z0 + 1e-3) bins.box(n, 'furniture', [p(x0, y0), p(x1, y0), p(x1, y1), p(x0, y1)], z + z0, z + b, tones[tone]); };
    const round = (tone, x, y, r, z0, z1) => { const b = Math.min(z1, high); if (b > z0) bins.box(n, 'furniture', Array.from({ length: 14 }, (_, i) => p(x + r * Math.cos(i * Math.PI / 7), y + r * Math.sin(i * Math.PI / 7))), z + z0, z + b, TONE[tone]); };
    const X = w / 2, Y = d / 2, legs = (tone, h, inset = 0.03) => { for (const i of [-1, 1]) for (const j of [-1, 1]) box(tone, i * (X - inset) - 0.025, j * (Y - inset) - 0.025, i * (X - inset) + 0.025, j * (Y - inset) + 0.025, 0, h); };
    const chair = (x, y, back) => { box('dark', x - 0.21, y - 0.2, x + 0.21, y + 0.2, 0.42, 0.46); box('dark', x - 0.21, y + back * 0.2 - 0.02, x + 0.21, y + back * 0.2 + 0.02, 0.42, 0.84); for (const i of [-1, 1]) for (const j of [-1, 1]) box('dark', x + i * 0.18 - 0.015, y + j * 0.17 - 0.015, x + i * 0.18 + 0.015, y + j * 0.17 + 0.015, 0, 0.42); };
    switch (piece.kind) {
        case 'bed': {
            box('wood', -X, -Y, X, Y, 0.1, 0.28); box('wood', -X, -Y, X, -Y + 0.05, 0.1, 0.95);
            box('linen', -X + 0.03, -Y + 0.05, X - 0.03, Y - 0.03, 0.28, 0.48);
            box('blanket', -X + 0.01, -Y + 0.75, X - 0.01, Y - 0.01, 0.3, 0.53);
            for (const x of w > 1.3 ? [-w / 4, w / 4] : [0]) box('white', x - Math.min(0.36, X - 0.08), -Y + 0.1, x + Math.min(0.36, X - 0.08), -Y + 0.5, 0.48, 0.6);
            break;
        }
        case 'sofa': case 'armchair': {
            // Three makes: broad and low, on legs with thin arms, and one with a long seat at its end.
            const make = soft.form, foot = [0.05, 0.16, 0.08][make], arm = [0.22, 0.08, 0.18][make], back = [0.74, 0.84, 0.7][make], rest = [0.56, 0.62, 0.5][make], seats = w > 1.2 ? Math.max(2, Math.round((w - 2 * arm) / [0.95, 0.68, 0.8][make])) : 1, sw = (w - 2 * arm) / seats;
            if (make === 1) legs('dark', foot, 0.07);
            box('sofa', -X, -Y, X, Y, foot, 0.3); box('sofa', -X, -Y, X, -Y + 0.18, 0.3, back);
            for (const i of [-1, 1]) if (make !== 2 || i < 0 || seats === 1) box('sofa', i > 0 ? X - arm : -X, -Y + 0.18, i > 0 ? X : -X + arm, Y, 0.3, rest);
            for (let i = 0; i < seats; i++) {
                const x = -X + arm + i * sw, end = make === 2 && seats > 1 && i === seats - 1;
                box('sofa', x + 0.006, -Y + 0.2, x + sw - 0.006 + (end ? arm : 0), Y - (end ? -0.02 : 0.01), 0.3, 0.45);
                box('sofa', x + 0.012, -Y + 0.17, x + sw - 0.012, -Y + 0.32, 0.45, back + 0.03);
            }
            if (w > 1.2) for (const i of [-1, 1]) box('cushion', i > 0 ? X - arm - 0.5 : -X + arm + 0.06, -Y + 0.32, i > 0 ? X - arm - 0.06 : -X + arm + 0.5, -Y + 0.43, 0.46, 0.86);
            if (w > 1.2) { box('wood', -0.55, Y + 0.38, 0.55, Y + 0.93, 0.32, 0.37); box('dark', -0.45, Y + 0.46, 0.45, Y + 0.85, 0, 0.32); }
            break;
        }
        case 'table': box('wood', -X, -Y, X, Y, 0.71, 0.75); legs('wood', 0.71, 0.06); for (const [x, y, a] of chairsOf(piece.size)) chair(x, y, a ? 1 : -1); break;
        case 'desk': box('wood', -X, -Y, X, Y, 0.7, 0.74); legs('black', 0.7); chair(0, Y + 0.2, 1); box('black', -0.3, -Y + 0.12, 0.3, -Y + 0.15, 0.86, 1.2); break;
        case 'wardrobe': box('white', -X, -Y, X, Y, 0, piece.height); for (let x = -X + 0.5; x < X - 0.2; x += 0.5) box('steel', x - 0.004, Y, x + 0.004, Y + 0.004, 0.05, piece.height - 0.05); break;
        case 'coats': box('wood', -X, -Y, X, Y, 0, 0.45); box('wood', -X, -Y, X, -Y + 0.03, 0.45, piece.height); box('wood', -X, -Y, X, Y, piece.height - 0.04, piece.height); break;
        case 'shelf': box('wood', -X, -Y, -X + 0.025, Y, 0, piece.height); box('wood', X - 0.025, -Y, X, Y, 0, piece.height); for (let h = 0.05; h < piece.height; h += 0.36) { box('wood', -X, -Y, X, Y, h, h + 0.025); if (h < piece.height - 0.4) box('books', -X + 0.04, -Y + 0.03, X * 0.4, Y - 0.06, h + 0.025, h + 0.26); } break;
        case 'kitchen': {
            box('black', -X, -Y, X, Y - 0.06, 0, 0.1); box('white', -X, -Y, X, Y - 0.02, 0.1, 0.88); box('dark', -X, -Y, X, Y, 0.88, 0.92);
            box('steel', -w / 4 - 0.38, -0.2, -w / 4 + 0.02, 0.18, 0.92, 0.925); box('black', w / 4 - 0.29, -0.23, w / 4 + 0.29, 0.23, 0.92, 0.928);
            for (let x = -X + 0.6; x < X - 0.1; x += 0.6) box('steel', x - 0.003, Y - 0.02, x + 0.003, Y - 0.017, 0.12, 0.86);
            break;
        }
        case 'sideboard': box('wood', -X, -Y, X, Y, 0.08, piece.height); legs('dark', 0.08); if (piece.height < 0.7) { box('black', -0.2, -0.08, 0.2, 0.08, piece.height, piece.height + 0.02); box('black', -0.03, -0.02, 0.03, 0.02, piece.height, piece.height + 0.1); box('black', -0.62, -0.025, 0.62, 0.02, piece.height + 0.08, piece.height + 0.8); } break;
        case 'fridge': box('steel', -X, -Y, X, Y, 0.03, piece.height); break;
        case 'toilet': box('ceramic', -X, -Y, X, -Y + 0.14, 0, 0.95); round('ceramic', 0, 0.06, X - 0.01, 0.1, 0.42); box('ceramic', -X + 0.03, -Y + 0.14, X - 0.03, 0.06, 0.15, 0.42); break;
        case 'basin': box('ceramic', -X, -Y, X, Y, 0.72, 0.86); box('wood', -X + 0.03, -Y, X - 0.03, Y - 0.04, 0.35, 0.72); box('steel', -0.015, -Y + 0.04, 0.015, -Y + 0.16, 0.86, 1); break;
        case 'tub': box('ceramic', -X, -Y, X, -Y + 0.06, 0, 0.56); box('ceramic', -X, Y - 0.06, X, Y, 0, 0.56); box('ceramic', -X, -Y, -X + 0.08, Y, 0, 0.56); box('ceramic', X - 0.08, -Y, X, Y, 0, 0.56); box('water', -X, -Y, X, Y, 0, 0.3); break;
        case 'shower': box('ceramic', -X, -Y, X, Y, 0, 0.04); box('steel', -0.012, -Y, 0.012, -Y + 0.03, 0.9, 2.1); break;
        case 'washer': case 'dryer': box('white', -X, -Y, X, Y, 0, 0.85); box('black', -0.17, Y, 0.17, Y + 0.01, 0.28, 0.62); break;
        case 'car': box('car', -X, -Y, X, Y, 0.3, 0.85); box('black', -X + 0.12, -Y + 0.7, X - 0.12, Y - 1.2, 0.85, 1.4); for (const i of [-1, 1]) for (const j of [-1, 1]) box('black', i > 0 ? X - 0.22 : -X, j * (Y - 0.8) - 0.32, i > 0 ? X : -X + 0.22, j * (Y - 0.8) + 0.32, 0, 0.64); break;
        default: { const r = placeOf(piece); bins.box(n, 'furniture', r, z, z + Math.min(piece.height, high), TONE.wood); }
    }
}
