// apps/strength/work.js: everything that is worked out, by lib/strength alone; the page only shows it. It runs in the Worker
// (worker.js); what goes in and out is plain data.
//
// A part is { key, source }: sources.js says what a source is, and the Bench keeps the solids it has made by their keys.
// How it is held and loaded is { material, target, holds, loads }, faces as `faceOf` gives them:
//   holds: [{ faces, along?, slide? }]       loads: [{ faces, force | pressure | torque, axis? } or { gravity }]

import { features, strength, vibration } from '/lib/strength/index.js';
import { materialOf } from '/lib/strength/materials.js';
import { read } from '/lib/strength/words.js';
import { lighter } from '/lib/strength/advice/index.js';
import { made, partsIn } from './sources.js';
import { SHAPES, sourceOf, STRONGER } from './shapes.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], off = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), three = (v) => +v.toPrecision(3);
/** How many elements a part is given here unless `quick`, { elements }, says so: a person is waiting. Thin walls and small holes make them more. */
const ELEMENTS = 4000;
/** The size for that, and how far elements may be off round faces, as lib/strength takes them. */
export function sizedFor(f, quick = null) { return { size: Math.cbrt((8.5 * f.part.volume) / ((quick && quick.elements) || ELEMENTS)), error: Math.min(f.span / 300, ...f.list.filter((g) => g.kind === 'round' && g.inward).map((g) => g.radius / 12)) }; }
/** Refining stops short of more tetrahedra than this. */
const MANY = 16000;
/** Nor is a step begun that would take longer than this, in ms. */
const PATIENCE = 12000;
/** Meshes are in mm with z up here, as solids are. */
const HERE = { unit: 'mm', up: 'z' };

/** A face as plain data, by which it is found again in a part that was changed. */
export const faceOf = (g) => ({ id: g.id, kind: g.kind, label: g.label, area: g.area, center: g.center.slice(), normal: g.normal.slice(), tags: g.tags.slice(), ...(g.kind === 'round' ? { radius: g.radius, inward: g.inward, axis: g.axis.slice(), origin: g.origin.slice() } : {}) });

/** The number of a face in a part: the one it had, if that is still the same, or the one most like it. */
export function again(face, f) {
    const alike = (g) => g.kind === face.kind && (g.kind !== 'flat' || dot(g.normal, face.normal) > 0.99), near = (list) => list.reduce((a, g) => (!a || off(g.center, face.center) < off(a.center, face.center) ? g : a), null), same = f.list.find((g) => g.id === face.id);
    if (same && alike(same) && off(same.center, face.center) < 1e-3 * f.span && Math.abs(same.area / face.area - 1) < 0.01) return same.id;
    // Names given in bro.cad stay when measures change; without one, the place must be about the same.
    const tags = face.tags.join('|'), named = tags ? near(f.list.filter((g) => alike(g) && g.tags.join('|') === tags)) : null, found = named || near(f.list.filter(alike));
    if (!found || (!named && off(found.center, face.center) > 0.05 * f.span)) throw new Error(`${face.label[0].toUpperCase()}${face.label.slice(1)} is not found any more in the changed part; pick it again`);
    return found.id;
}

/** How a part is held and loaded as lib/strength takes it. */
export function howOf(how, f) {
    const on = (e) => [...new Set(e.faces.map((g) => again(g, f)))];
    if (!how.holds.length) throw new Error('Nothing holds it yet: click a face and say that it is held, or write "held at the bottom"');
    if (!how.loads.length) throw new Error('Nothing loads it yet: click a face and load it, or write "40 kg down on the top"');
    return {
        material: how.material, target: how.target,
        fix: how.holds.map((e) => ({ on: on(e), ...(e.along ? { along: e.along } : {}), ...(e.slide ? { slide: true } : {}) })),
        loads: how.loads.map((e) => {
            if (e.gravity) return { gravity: e.gravity };
            const l = { on: on(e) }, [g] = e.faces;
            if (e.pressure !== undefined) return { ...l, pressure: e.pressure };
            if (e.torque !== undefined) return { ...l, torque: e.torque, ...(e.axis ? { axis: e.axis } : {}) };
            // Across a hole a force is a pin's, which only pushes.
            const size = Math.hypot(...e.force), pin = g.kind === 'round' && g.inward && e.faces.every((k) => k.kind === 'round' && k.inward && Math.abs(k.radius - g.radius) < 1e-3 * g.radius && Math.abs(dot(k.axis, g.axis)) > 0.999) && Math.abs(dot(e.force, g.axis)) < 0.1 * size;
            const apart = pin && e.faces.some((k) => { const d = k.origin.map((v, i) => v - g.origin[i]), s = dot(d, g.axis); return Math.hypot(...d.map((v, i) => v - s * g.axis[i])) > 0.1 * g.radius; });
            return { ...l, force: e.force, ...(pin && !apart ? { bearing: true } : {}) };
        }),
    };
}

/** What a Study says, as plain data. `waits` true: buckling is not looked at yet. */
export function plainStudy(s, waits = false) {
    const { surface: q, features: f, material: m } = s, limit = m.yield || null, worst = s.spots[0], greatest = worst ? worst.stress : s.stress.max;
    return {
        waits, safety: s.safety, target: s.target, ok: waits ? null : s.ok, buckling: waits ? null : s.buckling, note: waits ? null : s.bent.note, first: waits ? null : s.first,
        spots: s.spots.slice(0, 4).map(({ point, where, stress, raw, sharp }) => ({ point, where, stress, raw, sharp })),
        displacement: s.displacement, stress: s.stress, settled: s.settled, thicken: waits ? [] : s.thicken, round: waits ? [] : s.round, text: waits ? s.describe() : s.text,
        size: s.size, elements: s.elements, nodes: s.nodes, solver: s.solver.kind, residual: s.residual, reactions: s.reactions, energy: s.energy, understood: s.understood,
        mass: f.part.volume * m.density * 1e-9, material: { name: m.name, yield: m.yield, brittle: !!m.brittle, density: m.density, E: m.E, creep: m.creep || 0 }, span: f.span,
        // The scale of colours: up to the strength where the part comes near it, else to the greatest that is told.
        top: limit && greatest <= limit && greatest > 0.5 * limit ? limit : greatest || 1,
        surface: { positions: Float32Array.from(q.positions), normals: Float32Array.from(q.normals), indices: Uint32Array.from(q.indices), faces: Uint32Array.from(q.faces), move: Float32Array.from(q.move), asked: Float32Array.from(s.walls.asked) },
    };
}
/** The figures a comparison is made of. */
const figures = (s) => ({ mass: s.features.part.volume * s.material.density * 1e-9, safety: s.safety, move: s.displacement.max, buckling: s.buckling, ok: s.ok });

/** The figures of the same part in another material that is just as stiff: the stress stays, only what it stands is otherwise. Null where that is not so. */
function madeOf(s, was, name) {
    const a = s.material, b = materialOf(name);
    if (a.E !== b.E || a.nu !== b.nu || a.brittle || b.brittle || !(a.yield > 0 && b.yield > 0) || s.loads.some((l) => l.kind === 'gravity')) return null;
    const safety = (was.safety * b.yield) / a.yield;
    return { ...was, mass: (was.mass * b.density) / a.density, safety, ok: safety >= s.target && !s.bent.note && (was.buckling === null || was.buckling >= s.target) };
}

/** A shape's moves at the corners of a surface. Corners on a round face lie just outside flat elements, so they are looked for a little further in. */
export function sampled(at, { positions: P, normals: N }, size) {
    const n = P.length / 3, out = new Float32Array(3 * n), known = new Map();
    let missed = 0;
    for (let i = 0; i < n; i++) {
        const p = [P[3 * i], P[3 * i + 1], P[3 * i + 2]], key = p.map((v) => Math.round(1e4 * v)).join();
        let u = known.get(key);
        for (const deep of u ? [] : [1e-4, 0.03, 0.12, 0.35]) { try { u = at(p.map((v, k) => v - deep * size * N[3 * i + k])); break; } catch (e) { if (!/outside the body/.test(e.message)) throw e; } }
        if (u) { known.set(key, u); out.set(u, 3 * i); } else missed++;
    }
    return { move: out, missed };
}

export class Bench {
    constructor() { this.parts = new Map(); this.last = null; this.quick = null; }

    /** The solid of a part, made when first asked for: { part, f, given }. */
    take({ key, source }) {
        let p = this.parts.get(key);
        if (!p) { const given = made(source); p = this.put(key, given.part, given); }
        return p;
    }
    put(key, part, given = {}) {
        const f = features(part, HERE), p = { part, f, given };
        this.parts.set(key, p);
        // A few are enough to go back and forth between.
        if (this.parts.size > 8) this.parts.delete(this.parts.keys().next().value);
        return p;
    }
    study({ part, f }, how, options = {}) { return strength(part, howOf(how, f), { ...HERE, ...this.sized(f), ...options }); }
    /** Keeps the last study, and gives it again for the same part held and loaded the same: { s, took }, or null. */
    keep(key, how, s, took) { this.last = { key, s, took, how: JSON.stringify([how, this.quick]) }; }
    kept(key, how) { const l = this.last; return l && l.key === key && l.how === JSON.stringify([how, this.quick]) ? l : null; }
    sized(f) { return sizedFor(f, this.quick); }

    /** The part as the page shows it. */
    view({ part, f }) {
        const m = f.part.mesh(), cad = typeof part.edgeMesh === 'function', edges = cad ? part.edgeMesh({ width: f.span / 700 }) : null, copy = (g) => ({ positions: Float32Array.from(g.positions), normals: Float32Array.from(g.normals), indices: Uint32Array.from(g.indices) });
        return { mesh: { ...copy(m), faces: Uint32Array.from(m.faces) }, edges: edges && edges.indices.length ? copy(edges) : null, faces: f.list.map(faceOf), bounds: { min: Array.from(f.part.bounds.min), max: Array.from(f.part.bounds.max) }, span: f.span, volume: f.part.volume, cuttable: cad, listing: f.listing };
    }
    /** How the source says that it is held and loaded, its picks as faces. */
    usual({ f, given }) {
        const faces = (pick) => { const ids = new Set(f.part.faces(pick).map((g) => g.id)); return f.list.filter((g) => ids.has(g.id)).map(faceOf); };
        return { material: given.material || null, name: given.name || null, holds: (given.fix || []).map((p) => (p.along ? { faces: faces(p.on), along: p.along } : { faces: faces(p) })).filter((h) => h.faces.length), loads: (given.loads || []).map(({ on, ...l }) => ({ ...l, faces: faces(on) })).filter((l) => l.faces.length) };
    }

    // ---- What the page asks for, by name ----

    open({ part }) { const p = this.take(part); return { view: this.view(p), ...this.usual(p) }; }
    file({ bytes, ending, name }) { return { parts: partsIn(bytes, ending, name) }; }

    /** The study, first without buckling through `tell`, then whole. */
    look({ part, how, size }, tell) {
        const begun = performance.now(), p = this.take(part), was = size ? null : this.kept(part.key, how), s = this.study(p, how, size ? { size } : was ? { known: was.s } : {}), took = Math.max(performance.now() - begun, was ? was.took : 0);
        tell({ study: plainStudy(s, true) });
        const study = plainStudy(s), { shape } = s.bent;
        /** How long the stress took, and buckling with it, in ms. */
        study.took = [took, performance.now() - begun].map(Math.round);
        this.keep(part.key, how, s, took);
        if (shape && Number.isFinite(s.buckling) && s.buckling < 100) study.buckle = sampled((q) => shape.at(...q), s.surface, s.size).move;
        return { study };
    }

    /** What a sentence says of holding, loading and material, as entries of how. */
    words({ part, text, loaded = false, held = false }) {
        const { f } = this.take(part), r = read(text, f, { loaded, held }), byId = new Map(f.list.map((g) => [g.id, g])), whole = (e) => { if (e.where) throw new Error(`Faces are held and loaded as a whole here, and "${e.name}" is only some of one`); return e.faces.map((id) => faceOf(byId.get(id))); };
        return {
            material: r.material, ignored: r.ignored,
            holds: r.fixes.map((e) => ({ faces: whole(e), ...(e.slide ? { slide: true } : {}) })),
            loads: r.loads.map((l) => (l.kind === 'gravity' ? { gravity: l.g } : { faces: whole(l), ...(l.kind === 'force' ? { force: l.force } : l.kind === 'pressure' ? { pressure: l.pressure } : { torque: l.torque, axis: { origin: l.axis.origin, axis: l.axis.dir } }) })),
        };
    }

    /**
     * The same with smaller and smaller elements, until neither the safety nor the movement changes much from one to the
     * next: { rows: [{ size, elements, safety, stress, move, change }], settled, why }. A row goes to `tell` when it is known.
     */
    settle({ part, how, within = 0.03, most = 5 }, tell) {
        const p = this.take(part), { size: base, error } = this.sized(p.f), was = this.kept(part.key, how), known = was && was.s, rows = [], ratio = 1.26;
        let last = null, why = null, took = 0;
        // From larger elements than those of the study to smaller ones; walls thinner than an element set the size themselves, so there it starts with the study.
        for (let k = base > 1.2 * p.f.thin ? 2 : 0; k < most && !why; k++) {
            const size = base * ratio ** (2 - k), begun = performance.now();
            let s;
            // Twice as many elements take some three times as long: nobody is kept waiting for more than a step can tell.
            if (last && k > 2 && (2 * last.elements > MANY || 3 * took > PATIENCE)) { why = rows.length > 1 ? null : `${three(last.elements)} elements are as many as are taken here, so how much their size matters was not found out.`; break; }
            try { s = k === 2 && known ? known : this.study(p, how, { check: false, buckling: false, solver: 'tetrahedra', size, error: (error * size) / base }); } catch (e) { if (!last) { tell({ note: `Elements of ${three(size)} mm do not do for it: ${e.message}` }); continue; } why = `It could not be refined further: ${e.message}`; break; }
            took = s === known ? Math.max(took, was.took) : performance.now() - begun;
            // The same elements again say nothing new.
            if (last && s.elements < 1.1 * last.elements) continue;
            const row = { size: s.size, elements: s.elements, safety: s.safety, stress: s.spots.length ? s.spots[0].stress : s.stress.max, move: s.displacement.max, change: null };
            if (last) { const by = (a, b) => (a > 0 ? Math.abs(a - b) / a : 0); row.change = { stress: by(row.stress, last.stress), move: by(row.move, last.move) }; }
            rows.push(row); last = row; tell({ row });
            if (row.change && row.change.stress < within && row.change.move < within && k > 1) return { rows, settled: true, why: `From ${three(rows[rows.length - 2].size)} to ${three(row.size)} mm the safety changes by ${(100 * row.change.stress).toFixed(1)} % and the movement by ${(100 * row.change.move).toFixed(1)} %: they have settled.` };
        }
        const c = last && last.change;
        return { rows, settled: false, why: why || (c ? `With elements of ${three(last.size)} mm the safety still changes by ${(100 * c.stress).toFixed(1)} % and the movement by ${(100 * c.move).toFixed(1)} %: they have not settled.` : 'There is nothing to hold it against.') };
    }

    /** The natural frequencies, each with how the surface moves in it, and how far larger elements put the first one off. */
    ring({ part, how, count = 6 }) {
        const p = this.take(part), held = howOf({ ...how, loads: [{ gravity: [0, 0, -9.80665] }] }, p.f), { material, fix } = held;
        const s = this.last && this.last.key === part.key ? this.last.s : strength(p.part, held, { ...HERE, ...this.sized(p.f), check: false, buckling: false }), r = vibration(p.part, { material, fix }, { ...HERE, ...this.sized(p.f), count }), first = (q) => q.frequencies.find((v, i) => !q.modes[i].rigid);
        let change = null;
        try { const rough = vibration(p.part, { material, fix }, { ...HERE, count: 1 + r.modes.filter((m) => m.rigid).length, size: 1.4 * r.trust.size, error: 1.4 * this.sized(p.f).error }), a = first(r), b = first(rough); if (a > 0) change = Math.abs(a - b) / a; } catch (e) { change = null; }
        const { positions, normals, indices } = s.surface, skin = { positions: Float32Array.from(positions), normals: Float32Array.from(normals), indices: Uint32Array.from(indices) };
        return { skin, mass: r.mass, elements: r.trust.elements, size: r.trust.size, change,
            // What only rests on its ends could slide along itself; that is no swinging.
            modes: r.modes.filter((m) => !m.rigid || !how.holds.some((e) => e.along)).map((m) => ({ frequency: m.frequency, rigid: !!m.rigid, share: m.share, move: sampled((q) => m.at(q), skin, r.trust.size).move })) };
    }

    /** A lighter part that still holds: cuts of lib/strength/advice. The new part is kept as `as`. */
    lighter({ part, how, as, tries = (this.quick && this.quick.tries) || 30 }, tell) {
        const p = this.take(part);
        if (typeof p.part.subtract !== 'function') throw new Error('A mesh cannot be cut into here; open the part as STEP');
        const asked = howOf(how, p.f), { target, ...rest } = asked, r = lighter(p.part, rest, { ...this.sized(p.f), safety: target, up: 'z', tries, progress: (line) => tell({ line }) });
        const out = { text: r.text, ok: r.ok, saved: r.saved, before: { ...figures(r.before.study) }, after: { ...figures(r.study) }, changes: r.changes.map((c) => ({ text: c.text, grams: c.grams, code: c.code, kind: c.kind, on: c.on, count: c.shapes.length, size: c.size, depth: c.depth })), tried: r.tried };
        if (!r.changes.length) return out;
        const q = this.put(as, r.part), byId = new Map(q.f.list.map((g) => [g.id, g])), faces = (e, was) => { const l = e.faces.map((id) => byId.get(id)); return l.every(Boolean) ? l.map(faceOf) : was.faces; };
        return { ...out, source: sourceOf(r.part), view: this.view(q), holds: how.holds.map((h, i) => ({ ...h, faces: faces(r.study.fixes[i], h) })), loads: how.loads.map((l, i) => (l.gravity ? l : { ...l, faces: faces(r.study.loads[i], l) })) };
    }

    /**
     * What makes it hold: each way is taken as far as it needs and no further, then they are held against each other. A part
     * in words grows by its measures; any other solid is thickened where it is weakest; a stronger material is a way for all.
     * Gives { now, ways: [{ name, say, ... figures, ok, tried }], best, ... the new part }.
     */
    hold({ part, how, as }, tell) {
        const p = this.take(part), { source } = part, was = this.kept(part.key, how), now = was ? was.s : this.study(p, how, { check: false }), ways = [], small = (s) => ({ ...figures(s), first: s.first && s.first.where });
        tell({ line: `as it is: ${now.ok ? 'it holds' : 'it does not hold'}, ${now.safety === null ? 'of unknown safety' : `${three(now.safety)} times over`}` });
        const out = { now: small(now), ways: [], best: -1 };
        if (now.ok) return out;
        // Buckling takes as long as the study, so it is only looked at where the material holds.
        const tried = (name, say, s) => tell({ line: `${name}, ${say}: ${s.safety === null ? '' : `${three(s.safety)} times over`}${s.ok ? ', it holds' : s.safety >= how.target && s.buckling !== null && s.buckling < how.target ? `, it buckles at ${three(s.buckling)} times the load` : ''}` });
        const attempt = (fn) => { try { return fn(); } catch (e) { if (!(e instanceof Error) || e instanceof ReferenceError) throw e; tell({ line: e.message }); return null; } };
        if (source.kind === 'shape') for (const g of SHAPES[source.shape].grow) {
            // The least that does, of what can be had: the last study says about how much it takes, the next one sees.
            const values = g.values(source.params), reach = (v, times) => { const i = times > 0 ? values.findIndex((q) => q >= 0.98 * v * (how.target / times) ** (1 / g.by)) : 0; return i < 0 ? values.length - 1 : i; }, within = (i) => Math.max(lo, Math.min(hi, i)), least = (s) => (s.safety >= how.target && s.buckling !== null ? Math.min(s.safety, s.buckling) : s.safety);
            let lo = 0, hi = values.length - 1, best = null, furthest = null, count = 0, k = within(reach(source.params[g.of], out.now.buckling === null ? now.safety : Math.min(now.safety ?? Infinity, out.now.buckling)));
            while (lo <= hi) {
                const v = values[k], next = { ...source, params: g.change(source.params, v) }, r = attempt(() => { const { part: solid } = made(next), q = { part: solid, f: features(solid, HERE) }, begun = performance.now(), s = this.study(q, how, { check: false }); return { s, q, took: performance.now() - begun }; });
                count++;
                if (r) { tried(g.name, g.say(v), r.s); const w = { name: g.name, say: g.say(v), source: next, solid: r.q.part, study: r.s, took: r.took }; if (r.s.ok) best = w; else furthest = w; }
                if (r && r.s.ok) hi = k - 1; else lo = k + 1;
                k = within(r ? reach(v, least(r.s)) : k + 1);
            }
            const w = best || furthest;
            if (w) ways.push({ ...w, ...small(w.study), tried: count });
        } else if (typeof p.part.offsetFaces === 'function' && p.part.exact) {
            const w = attempt(() => this.thicker(p, how, now, tell, tried));
            if (w) ways.push({ ...w, ...small(w.study) });
        }
        const other = typeof how.material === 'string' ? STRONGER[how.material] || [] : [];
        for (const material of other) { const s = attempt(() => madeOf(now, out.now, material) || small(this.study(p, { ...how, material }, { check: false }))); if (!s) continue; tried('stronger', material, s); ways.push({ name: 'a stronger material', say: material, material, tried: 1, ...s }); if (s.ok) break; }
        // The lightest that holds; another material only where no measure does it.
        const good = ways.filter((w) => w.ok), pool = good.filter((w) => !w.material).length ? good.filter((w) => !w.material) : good, best = pool.length ? ways.indexOf(pool.reduce((a, w) => (w.mass < a.mass ? w : a))) : -1;
        out.ways = ways.map(({ solid, source: s, study, took, ...w }) => ({ ...w, ...(s && s.kind === 'shape' ? { params: s.params } : {}) })); out.best = best;
        if (best < 0) return out;
        const w = ways[best];
        if (w.material) return { ...out, material: w.material };
        const q = this.put(as, w.solid), like = (e) => (e.faces ? { ...e, faces: [...new Set(e.faces.map((g) => again(g, q.f)))].map((id) => faceOf(q.f.list.find((k) => k.id === id))) } : e);
        const holds = how.holds.map(like), loads = how.loads.map(like);
        // The page asks for its study next.
        this.keep(as, { ...how, holds, loads }, w.study, w.took || 0);
        return { ...out, source: w.source || sourceOf(w.solid), view: this.view(q), holds, loads };
    }

    /** The wall where it gives first made thicker, on the side that nothing touches, until it holds. */
    thicker(p, how, now, tell, tried) {
        let solid = p.part, f = p.f, s = now, say = [], count = 0;
        for (let k = 0; k < 5 && !s.ok; k++) {
            const [t] = s.thicken;
            if (!t) break;
            const busy = new Set([...how.holds, ...how.loads].flatMap((e) => (e.faces || []).map((g) => again(g, f)))), i = s.walls.nearest(t.near), w = s.walls.wall(i), at = s.walls.touching(i).map((q) => q.face), sides = f.list.filter((g) => g.kind === 'flat' && !busy.has(g.id) && w && w.between.includes(g.label)).sort((a, b) => b.area - a.area), face = sides[0] || at.find((g) => g.kind === 'flat' && !busy.has(g.id));
            if (!face) break;
            // Half a millimetre at a time is as fine as it is told.
            const by = Math.max(0.5, Math.ceil(2 * 1.05 * (t.to - t.thickness)) / 2);
            solid = solid.offsetFaces(face.id, by);
            f = features(solid, HERE);
            const q = { part: solid, f };
            s = this.study(q, how, { check: false });
            say.push(`${face.label} moved out by ${by} mm`); count++;
            tried('thicker', say[say.length - 1], s);
        }
        return count ? { name: 'thicker', say: say.join('; '), solid, study: s, tried: count } : null;
    }

    /** The part as a file's contents: step, stl, 3mf or obj. */
    encode({ part, format }) { const { part: s } = this.take(part); if (typeof s.subtract !== 'function') throw new Error('A mesh is not written again; it is the file that was opened'); return { contents: bro.cad.encode(s, format) }; }
}
export const TASKS = ['open', 'file', 'look', 'words', 'settle', 'ring', 'lighter', 'hold', 'encode'];
