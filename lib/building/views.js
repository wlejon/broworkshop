// views.js: a building from outside and cut through: four elevations and sections, in the plane of the sheet.

import { materialOf } from './materials.js';
import { add, boxOf, chords, dot, edgesOf, left, mid, offRing, sub, unit, without } from './plane.js';
import { layersOf, solidOf } from './plans.js';
import { heightOn } from './roof.js';
import { GREY, INK, PAPER, PEN } from './sheet.js';
import { footprint } from './walls.js';

export const GROUND = -0.15;   // the land outside, under the ground floor
/** The way out to each side of the plan. */
export const SIDES = { south: [0, -1], east: [1, 0], north: [0, 1], west: [-1, 0] };

/** A height as levels are written. */
export const levelText = (z) => (Math.abs(z) < 0.005 ? '±0.00' : `${z > 0 ? '+' : '−'}${Math.abs(z).toFixed(2)}`);
function levelMark(view, x, z, text = levelText(z)) {
    const [px, py] = view.at([x, z]);
    view.sheet.line([px - 2, py], [px + 15, py], { width: PEN.fine, layer: 'DIMENSIONS' });
    view.sheet.path([[px + 1.2, py], [px - 0.1, py - 2], [px + 2.5, py - 2]], { close: true, fill: z ? PAPER : INK, width: PEN.fine, layer: 'DIMENSIONS' });
    view.sheet.text(text, [px + 3.4, py - 0.8], { layer: 'DIMENSIONS' });
}
// Lines across a ring of the drawing, `gap` metres apart.
function courses(view, ring, gap, pen) {
    const { lo, hi } = boxOf(ring), out = [];
    for (let k = Math.ceil(lo[1] / gap); k * gap < hi[1]; k++) for (const [a, b] of chords([ring], [0, k * gap], [1, 0])) out.push([[a, k * gap], [b, k * gap]]);
    view.rings(out, { close: false, width: PEN.hair, stroke: '#b9aca3', layer: 'ROOF', ...pen });
}

// ---- Elevations ----

/** The building seen from a way out of it ('south' of the plan, or [x, y]). Gives the box it takes, [across, up] in metres. */
export function drawElevation(view, building, from = 'south', { levels = true, figure = true } = {}) {
    const f = unit(Array.isArray(from) ? from : SIDES[from]), r = [-f[1], f[0]], items = [], top = building.storeys.length - 1, eaves = building.level(top) + building.storeys[top].height, across = (p) => dot(p, r), deep = (p) => dot(p, f);
    let lo = Infinity, hi = -Infinity, high = eaves;
    building.storeys.forEach((storey, n) => {
        const plan = building.plan(n), z = plan.z, runs = [];
        for (const e of plan.net.edges) {
            if (!e.exterior || dot(building.outward(e), f) < 0.05) continue;
            const at = (s) => add(add(e.wall.a, e.dir, s), e.normal, e.outside * e.half), crown = building.crown(n, e).map(([s, h]) => [across(at(s)), z + h]).sort((a, b) => a[0] - b[0]);
            const depth = Math.max(deep(at(e.s0)), deep(at(e.s1))), run = runs.find((o) => Math.abs(o.depth - depth) < 5e-3 && (Math.abs(o.crown[0][0] - crown[crown.length - 1][0]) < 5e-3 || Math.abs(o.crown[o.crown.length - 1][0] - crown[0][0]) < 5e-3));
            const holes = plan.openings.filter((o) => o.edge === e).map((o) => { const [a, b] = [across(at(o.s0)), across(at(o.s1))].sort((p, q) => p - q); return { ...o, a, b, z0: z + o.sill, z1: z + o.sill + o.height }; });
            if (run) { run.crown = [...run.crown, ...crown].sort((a, b) => a[0] - b[0]); run.holes.push(...holes); } else runs.push({ depth, crown, holes });
        }
        for (const o of runs) {
            const a = o.crown[0][0], b = o.crown[o.crown.length - 1][0], foot = n ? z : GROUND;
            lo = Math.min(lo, a);
            hi = Math.max(hi, b);
            high = Math.max(high, ...o.crown.map((p) => p[1]));
            items.push({ depth: o.depth + n * 1e-4, draw: () => {
                const pen = { width: PEN.seen, layer: 'WALLS' };
                view.ring([[a, foot], [b, foot], ...o.crown.slice().reverse()], { fill: '#f7f6f3', stroke: '#f7f6f3', width: 0.1, layer: 'WALLS' });
                // Under the eaves it is in the shade.
                if (n === top && building.roof.overhang !== 0) view.ring([...o.crown, ...o.crown.slice().reverse().map(([x, y]) => [x, y - 0.42])], { fill: '#8c939b', stroke: '', opacity: 0.22, layer: 'WALLS' });
                view.line([a, foot], o.crown[0], pen);
                view.line([b, foot], o.crown[o.crown.length - 1], pen);
                if (!n) view.line([a, 0.12], [b, 0.12], { width: PEN.hair, stroke: GREY, layer: 'WALLS' });
                for (const h of o.holes) drawFront(view, h);
            } });
        }
    });
    const cover = building.cover;
    if (cover) {
        const t = building.roofDepth, up = (facet, p, k) => [across(p), eaves + heightOn(facet.plane, p) + k];
        for (const facet of cover.facets) {
            if (-(facet.plane[0] * f[0] + facet.plane[1] * f[1]) < 1e-3) continue;
            items.push({ depth: Math.max(...facet.ring.map(deep)), draw: () => {
                const ring = facet.ring.map((p) => up(facet, p, t));
                view.ring(ring, { fill: '#e6dcd5', stroke: '#e6dcd5', width: 0.08, layer: 'ROOF' });
                courses(view, ring, 0.34 * Math.sin(cover.pitch * Math.PI / 180) + 0.02);
                for (const l of cover.lines) if (l.kind === 'ridge' && offRing(mid(l.a, l.b), facet.ring) < 0.01) view.line(up(l.facet, l.a, t), up(l.facet, l.b, t), { width: PEN.seen, layer: 'ROOF' });
            } });
        }
        for (const l of cover.lines) {
            const d = unit(sub(l.b, l.a)), out = dot([d[1], -d[0]], f), depth = Math.max(deep(l.a), deep(l.b));
            high = Math.max(high, up(l.facet, l.a, t)[1], up(l.facet, l.b, t)[1]);
            lo = Math.min(lo, across(l.a), across(l.b));
            hi = Math.max(hi, across(l.a), across(l.b));
            if (l.kind === 'edge' && out > 0.05) items.push({ depth: depth + 1e-3, draw: () => view.ring([up(l.facet, l.a, 0), up(l.facet, l.b, 0), up(l.facet, l.b, t), up(l.facet, l.a, t)], { fill: PAPER, width: PEN.seen, layer: 'ROOF' }) });
        }
    }
    items.sort((a, b) => a.depth - b.depth).forEach((i) => i.draw());
    view.line([lo - 1.6, GROUND], [hi + 1.6, GROUND], { width: 0.7, layer: 'SEEN' });
    if (figure) person(view, [hi + 0.9, GROUND]);
    if (levels) {
        const x = hi + 1.8;
        building.storeys.forEach((_, n) => levelMark(view, x, building.level(n)));
        if (cover) { levelMark(view, x, eaves); if (high > eaves + 0.6) levelMark(view, x, high); }
    }
    return { lo: [lo, GROUND], hi: [hi, high] };
}

function drawFront(view, h) {
    const { a, b, z0, z1 } = h, w = b - a, pen = { width: PEN.fine, layer: h.glass ? 'WINDOWS' : 'DOORS' }, box = (x0, y0, x1, y1, more) => view.ring([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], { ...pen, ...more });
    if (h.glass) {
        box(a, z0, b, z1, { fill: PAPER, width: PEN.thin });
        const n = Math.max(1, Math.round(w / 0.95)), sash = (w - 0.06) / n;
        for (let i = 0; i < n; i++) {
            const x0 = a + 0.03 + i * sash + 0.04, x1 = x0 + sash - 0.08;
            box(x0, z0 + 0.07, x1, z1 - 0.07, { fill: '#cfdbe1', width: PEN.fine });
            // The head's shadow on the glass, and what opens.
            view.ring([[x0, z1 - 0.07], [x1, z1 - 0.07], [x1, z1 - 0.2], [x0, z1 - 0.2]], { fill: '#7f9099', stroke: '', opacity: 0.45, layer: 'WINDOWS' });
        }
        if (h.sill > 0.2) box(a - 0.04, z0 - 0.05, b + 0.04, z0, { fill: PAPER });
    } else if (h.kind === 'garage door') {
        box(a, z0, b, z1, { fill: '#eceeee', width: PEN.thin });
        for (let z = z0 + 0.4; z < z1 - 0.1; z += 0.4) view.line([a, z], [b, z], pen);
    } else {
        box(a, z0, b, z1, { fill: PAPER, width: PEN.thin });
        box(a + 0.06, z0 + 0.02, b - 0.06, z1 - 0.06, { fill: '#dfe1e0' });
        box(a + w * 0.68, z0 + 0.5, a + w * 0.8, z1 - 0.35, { fill: '#cfdbe1' });
        view.sheet.circle(view.at([a + 0.17, z0 + 1.05]), 0.3, { ...pen, fill: INK });
        view.line([a - 0.25, z0 - 0.02], [b + 0.25, z0 - 0.02], { ...pen, width: PEN.seen });
    }
}

// Someone of 1.75 m, for the size of things.
function person(view, [x, z]) {
    const pen = { fill: '#9ba1a6', stroke: '', layer: 'SEEN' }, p = (list) => view.ring(list.map(([u, v]) => [x + u, z + v]), pen);
    p([[-0.11, 0], [-0.02, 0], [0, 0.78], [0.04, 0], [0.13, 0], [0.12, 0.86], [0.2, 1.02], [0.19, 1.36], [0.1, 1.47], [-0.1, 1.47], [-0.19, 1.36], [-0.2, 0.9], [-0.13, 0.9], [-0.12, 1.2]]);
    p(Array.from({ length: 16 }, (_, i) => [0.1 * Math.cos(i * Math.PI / 8), 1.63 + 0.12 * Math.sin(i * Math.PI / 8)]));
}

// ---- Sections ----

/** A good place to cut: along or across the house, through the stair if there is one, and in no wall. [a, b], looking left of the way from a to b. */
export function sectionLine(building, along = 'long') {
    const { outline, stairs, net } = building.plan(0), { lo, hi, size, middle } = boxOf(outline), flat = (size[0] >= size[1]) === (along === 'long'), k = flat ? 1 : 0;
    const stair = stairs.find((s) => Math.abs(s.out[1 - k]) > 0.9), want = stair ? (stair.foot[k] + stair.top[k]) / 2 : middle[k], edges = building.storeys.flatMap((_, n) => building.plan(n).net.edges).concat(net.edges);
    const clear = (v) => edges.every((e) => Math.abs(e.dir[1 - k]) < 0.5 || Math.abs(e.from.p[k] - v) > e.half + 0.12);
    let at = want;
    for (let i = 0; i < 60; i++) { const v = want + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.1; if (v > lo[k] + 0.6 && v < hi[k] - 0.6 && clear(v)) { at = v; break; } }
    return flat ? [[lo[0], at], [hi[0], at]] : [[at, lo[1]], [at, hi[1]]];
}

/** The building cut along a line from a to b, looking to its left. Gives the box it takes, metres from a and up. */
export function drawSection(view, building, a, b, { levels = true, names = true } = {}) {
    const d = unit(sub(b, a)), look = left(d), s = (p) => dot(sub(p, a), d), beyond = (p) => dot(sub(p, a), look), box = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    const top = building.storeys.length - 1, eaves = building.level(top) + building.storeys[top].height, cover = building.cover, depth = building.roofDepth;
    let lo = Infinity, hi = -Infinity, high = eaves;
    const layered = (layers, x0, x1, z) => {
        let at = z;
        for (const l of layers) {
            const m = materialOf(l.material), ring = box(x0, at - l.thickness, x1, at);
            view.ring(ring, { fill: m.paper, stroke: GREY, width: PEN.hair, layer: 'HATCH' });
            if (l.thickness * view.k > 0.5) view.hatch([ring], m.hatch, { along: [1, 0] });
            at -= l.thickness;
        }
        view.ring(box(x0, at, x1, z), { width: PEN.edge, layer: 'WALLS' });
    };
    // The land that is cut, under all of it.
    const whole = chords(building.plan(0).outlines, a, d);
    for (const [p, q] of whole) { lo = Math.min(lo, p); hi = Math.max(hi, q); }
    const soil = (x0, x1) => { view.line([x0, GROUND], [x1, GROUND], { width: 0.7, layer: 'SEEN' }); const strokes = []; for (let x = x0 + 0.15; x < x1 - 0.1; x += 0.3) strokes.push([[x, GROUND], [x - 0.16, GROUND - 0.2]]); view.rings(strokes, { close: false, width: PEN.hair, layer: 'SEEN' }); };
    soil(lo - 0.9, lo);
    soil(hi, hi + 0.9);

    building.storeys.forEach((storey, n) => {
        const plan = building.plan(n), { z } = plan;
        // What is seen behind the cut, room by room.
        for (const room of plan.rooms) for (const [p, q] of chords([room.ring, ...room.holes], a, d)) {
            view.ring(box(p, z, q, z + plan.clear), { fill: PAPER, stroke: '', layer: 'SEEN' });
            for (const [u, v] of edgesOf(room.ring)) if (beyond(u) > 0.05 && s(u) > p + 0.02 && s(u) < q - 0.02 && dot(left(unit(sub(v, u))), look) < 0.05) view.line([s(u), z], [s(u), z + plan.clear], { width: PEN.fine, layer: 'SEEN' });
            for (const o of room.openings) {
                const into = o.edge.left === room ? o.edge.normal : [-o.edge.normal[0], -o.edge.normal[1]];
                if (dot(into, look) > -0.5 || beyond(o.middle) < 0) continue;
                const ends = [s(add(o.edge.wall.a, o.edge.dir, o.s0)), s(add(o.edge.wall.a, o.edge.dir, o.s1))].sort((x, y) => x - y), x0 = Math.max(p, ends[0]), x1 = Math.min(q, ends[1]);
                if (x1 - x0 < 0.2) continue;
                if (o.glass) drawFront(view, { ...o, a: x0, b: x1, z0: z + o.sill, z1: z + o.sill + o.height }); else {
                    view.ring(box(x0, z + o.sill, x1, z + o.sill + o.height), { fill: o.leaf ? '#f3f3f1' : PAPER, width: PEN.thin, layer: 'DOORS' });
                    if (o.leaf) view.sheet.circle(view.at([x1 - 0.12, z + 1.05]), 0.25, { fill: INK, width: PEN.hair, layer: 'DOORS' });
                }
            }
        }
        for (const t of plan.stairs) for (const step of t.treads) {
            const cut = chords([step.ring], a, d)[0], xs = step.ring.map(s), x0 = Math.min(...xs), x1 = Math.max(...xs);
            if (!cut && !step.ring.some((p) => beyond(p) > 0)) continue;
            view.ring(box(x0, z + step.z - (cut ? 0.2 : t.rise), x1, z + step.z), { fill: cut ? '#d5d7d8' : PAPER, width: cut ? PEN.seen : PEN.fine, layer: 'STAIRS' });
        }
        // The slab under it, open over a stair; the ground floor's on its footing.
        const ring = n ? building.slabRing(n) : plan.outline;
        for (const [p, q] of chords([ring], a, d)) for (const [x0, x1] of without(p, q, plan.voids.flatMap((v) => chords([v.ring], a, d)))) layered(building.slabUnder(n).layers, x0, x1, z);
        if (n === top && plan.over) for (const [p, q] of chords([building.slabRing(n)], a, d)) layered(plan.over.layers, p, q, z + plan.height);
    });
    // The walls that are cut, over the slabs they stand on.
    building.storeys.forEach((storey, n) => {
        const plan = building.plan(n), { z } = plan;
        for (const e of plan.net.edges) {
            if (Math.abs(dot(e.dir, d)) > 0.995) continue;
            const pieces = [...solidOf(e, plan.openings).map(([x, y]) => ({ from: x, to: y, z0: 0, z1: null })), ...plan.openings.filter((o) => o.edge === e).flatMap((o) => [{ from: o.s0, to: o.s1, z0: 0, z1: o.sill, o }, { from: o.s0, to: o.s1, z0: o.sill + o.height, z1: null, o }])];
            for (const piece of pieces) {
                const [span] = chords([footprint(e, piece.from, piece.to)], a, d);
                if (!span) continue;
                const roofed = n === top && cover && e.exterior, up = (x) => (piece.z1 !== null ? piece.z1 : e.exterior ? plan.height + (roofed ? Math.max(0, cover.heightAt(add(a, d, x))) : 0) : building.topOf(plan, e));
                if (piece.o && piece.z1 !== null && piece.o.glass && !e.left !== !e.right) glassCut(view, piece.o, span, z);
                if (Math.max(up(span[0]), up(span[1])) - piece.z0 < 0.01) continue;
                const quad = ([x0, x1]) => [[x0, z + piece.z0], [x1, z + piece.z0], [x1, z + up(x1)], [x0, z + up(x0)]];
                for (const l of layersOf(building, e)) {
                    const m = materialOf(l.material), [strip] = chords([footprint(e, piece.from, piece.to, l.from, l.to)], a, d);
                    if (!strip) continue;
                    view.ring(quad(strip), { fill: m.paper, stroke: GREY, width: PEN.hair, layer: 'HATCH' });
                    if ((strip[1] - strip[0]) * view.k > 0.7) view.hatch([quad(strip)], m.hatch, { along: [0, 1] });
                }
                const q = quad(span);
                view.line(q[0], q[3], { width: PEN.cut, layer: 'WALLS' });
                view.line(q[1], q[2], { width: PEN.cut, layer: 'WALLS' });
                if (piece.o) view.line(piece.z1 === null ? q[0] : q[3], piece.z1 === null ? q[1] : q[2], { width: PEN.cut, layer: 'WALLS' });
                if (n && e.exterior && !piece.z0) {
                    // The floor's bearing layer lies in the wall.
                    const slab = chords([building.slabRing(n)], a, d).map(([p, t]) => [Math.max(p, span[0]), Math.min(t, span[1])]).find(([p, t]) => t - p > 0.02), bed = building.slabUnder(n).layers.find((l) => l.material === 'concrete');
                    if (slab && bed) { const down = building.slabUnder(n).layers.slice(0, building.slabUnder(n).layers.indexOf(bed)).reduce((t, l) => t + l.thickness, 0), r = box(slab[0], z - down - bed.thickness, slab[1], z - down); view.ring(r, { fill: materialOf('concrete').paper, stroke: GREY, width: PEN.hair, layer: 'HATCH' }); view.hatch([r], 'concrete'); }
                }
                if (!n && e.exterior && !piece.z0) { const mid_ = (span[0] + span[1]) / 2, under = building.slabUnder(0).layers.reduce((t, l) => t + l.thickness, 0), foot = box(mid_ - 0.3, -under - 0.6, mid_ + 0.3, -under); view.ring(foot, { fill: materialOf('concrete').paper, width: PEN.edge, layer: 'WALLS' }); view.hatch([foot], 'concrete'); }
            }
        }
    });
    if (cover) for (const f of cover.facets) for (const [p, q] of chords([f.ring], a, d)) {
        const z = (x, k) => [x, eaves + heightOn(f.plane, add(a, d, x)) + k], quad = [z(p, 0), z(q, 0), z(q, depth), z(p, depth)];
        lo = Math.min(lo, p); hi = Math.max(hi, q);
        high = Math.max(high, quad[2][1], quad[3][1]);
        view.ring(quad, { fill: '#e7d3ae', width: PEN.edge, layer: 'ROOF' });
        if (building.roof.kind !== 'flat') { view.ring([z(p, depth * 0.72), z(q, depth * 0.72), z(q, depth), z(p, depth)], { fill: '#c9a48d', width: PEN.thin, layer: 'ROOF' }); } else view.hatch([quad], 'insulation');
    }
    if (names) building.storeys.forEach((_, n) => { const plan = building.plan(n); for (const r of plan.rooms) for (const [p, q] of chords([r.ring, ...r.holes], a, d)) if (q - p > 1.4) view.text(r.name, [(p + q) / 2, plan.z + 1.35], { anchor: 'middle', halo: true }); });
    if (levels) {
        const x = hi + 1, stops = [];
        building.storeys.forEach((storey, n) => { const plan = building.plan(n); levelMark(view, x, plan.z); stops.push(plan.z, plan.z + plan.clear); });
        levelMark(view, x, eaves);
        if (high > eaves + 0.6) levelMark(view, x, high);
        stops.push(eaves, high);
        view.chain([lo - 0.4, high], [0, -1], stops.map((z) => high - z), 7, { from: 4 });
    }
    return { lo: [lo, GROUND - 0.9], hi: [hi, high] };
}

// A window that is cut: its frame above and below, and the glass between.
function glassCut(view, o, [x0, x1], z) {
    const m = (x0 + x1) / 2, a = z + o.sill, b = a + o.height, pen = { width: PEN.thin, layer: 'WINDOWS' };
    view.ring([[x0, a], [x1, a], [x1, b], [x0, b]], { fill: PAPER, width: PEN.fine, layer: 'WINDOWS' });
    for (const y of [a, b - 0.08]) view.ring([[m - 0.04, y], [m + 0.04, y], [m + 0.04, y + 0.08], [m - 0.04, y + 0.08]], { ...pen, fill: '#cbb78f' });
    view.line([m, a + 0.08], [m, b - 0.08], { ...pen, stroke: '#3d7ea6' });
}
