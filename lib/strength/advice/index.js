// lib/strength/advice — what could be left out of a part that must still hold.
//
//   import { lighter } from '/lib/strength/advice/index.js';
//   const r = lighter(part, 'aluminium, held at the left end, 500 N down on the right end', { safety: 2 });
//   r.text;                       // what to cut, where, what each saves, and how the part holds then
//   r.part;                       // the lighter CadSolid; r.study is its Study, with its picture
//   r.changes;                    // [{ kind, name, on, at, size, depth, ribs, saves, grams, code }]
//   r.apply(cadPart);             // the same as steps of a bro.cad part
//
// It cuts holes and pockets into flat faces where the material is asked for little, some with
// ribs left standing in them. Each is made as a bro.cad solid and studied before it is kept;
// one that asks too much is tried shallower, ribbed or smaller, and then left. The outcome is
// studied once more with smaller elements, and the last cuts are taken back until that holds
// too. It is a good part, not the lightest there is: one cut is chosen after another.
//
// Faces that are held or loaded stay whole, as other things touch them; so what else must not
// be cut is said with `keep`. The words are read once, of the part as it was: a new hole is
// never taken for one that they name.

import { features } from '../features.js';
import { strength } from '../index.js';
import { Study } from '../study.js';
import { ladder, rounding, sites } from './sites.js';

const three = (v) => +v.toPrecision(3), mass = (g) => (g >= 1000 ? `${three(g / 1000)} kg` : `${three(g)} g`), tidy = (v) => +v.toFixed(4) || 0, list3 = (v) => `[${v.map(tidy).join(', ')}]`, fail = (m) => { throw new RangeError(`strength: ${m}`); };
const OWN = ['safety', 'move', 'wall', 'radius', 'least', 'tries', 'keep', 'progress'];

/** A face of the part before, found again in the part as cut; null where it is not as it was. */
function again(old, f) {
    const near = 1e-3 * f.span, same = f.list.filter((g) => g.kind === old.kind && Math.abs(g.area / old.area - 1) < 2e-3 && Math.hypot(...g.center.map((v, k) => v - old.center[k])) < near && g.normal.reduce((s, v, k) => s + v * old.normal[k], 0) > (old.kind === 'flat' ? 0.999 : -2));
    return same.length === 1 ? same[0].id : null;
}

/** A cut as bro.cad makes it. */
class Change {
    constructor(site, way, number, radius) {
        const { how, shapes, cuts, depth, ribs } = way, s = shapes[0];
        Object.assign(this, { kind: how === 'through' ? 'hole' : 'pocket', name: `lightening-${number}`, on: site.on.label, both: how === 'both', depth, ribs, plane: { origin: site.plane.origin.map(tidy), normal: site.plane.normal.map(tidy), x: site.plane.x.map(tidy) }, shapes, cuts, rounding: s.kind === 'circle' ? null : rounding(s, radius) });
        this.size = s.kind === 'circle' ? { diameter: s.w } : { width: s.w, height: s.h, radius: this.rounding };
        /** The middle of each opening, in mm. */
        this.at = shapes.map((q) => site.plane.origin.map((v, k) => tidy(v + q.x * site.plane.x[k] + q.y * site.plane.y[k])));
        this.saves = 0; this.grams = 0;
    }
    get tools() {
        const { cad } = bro, outline = (q) => (q.kind === 'circle' ? cad.circle(q.w / 2, { at: [q.x, q.y] }) : cad.rect(q.w, q.h, { at: [q.x, q.y], radius: this.rounding }));
        return this.cuts.flatMap(([from, to]) => this.shapes.map((q) => cad.extrude(outline(q), { plane: this.plane, from, to, name: this.name })));
    }
    make(solid) { return solid.subtract(...this.tools); }
    /** The call that cuts it from a solid `s`. */
    get code() {
        const plane = `{ origin: ${list3(this.plane.origin)}, normal: ${list3(this.plane.normal)}, x: ${list3(this.plane.x)} }`, outline = (q) => (q.kind === 'circle' ? `bro.cad.circle(${tidy(q.w / 2)}, { at: [${tidy(q.x)}, ${tidy(q.y)}] })` : `bro.cad.rect(${tidy(q.w)}, ${tidy(q.h)}, { at: [${tidy(q.x)}, ${tidy(q.y)}], radius: ${tidy(this.rounding)} })`);
        return `s = s.subtract(${this.cuts.flatMap(([from, to]) => this.shapes.map((q) => `bro.cad.extrude(${outline(q)}, { plane: ${plane}, from: ${tidy(from)}, to: ${tidy(to)}, name: '${this.name}' })`)).join(', ')});`;
    }
    get text() {
        const s = this.shapes[0], place = this.at[0].map((_, k) => +(this.at.reduce((a, p) => a + p[k], 0) / this.at.length).toFixed(1) || 0).join(', '), opening = s.kind === 'circle' ? `${three(s.w)} mm across` : `${three(s.w)} by ${three(s.h)} mm, corners of ${three(this.rounding)} mm`;
        return `${this.kind === 'hole' ? 'a hole through' : this.both ? 'pockets from both sides, one of them in' : 'a pocket in'} ${this.on} at (${place}) mm: ${this.shapes.length > 1 ? `${this.shapes.length} openings, each ` : ''}${opening}${this.kind === 'hole' ? '' : `, ${three(this.depth)} mm deep${this.both ? ' each' : ''}`}${this.ribs ? `, with ${this.ribs === 1 ? 'a rib' : `${this.ribs} ribs`} left between` : ''}`;
    }
}

/** What `lighter` gives. */
export class Lighter {
    constructor(o) { Object.assign(this, o); }
    /** The share of the part that is saved, 0 to 1. */
    get saved() { return 1 - this.part.volume / this.before.solid.volume; }
    /** Grams: { before, after }. */
    get mass() { const by = this.study.material.density * 1e-6; return { before: this.before.solid.volume * by, after: this.part.volume * by }; }
    /** It stands its load `safety` times over, as studied last. */
    get ok() { return !this.why(this.study); }
    /** The same cuts in another solid, or as steps of a bro.cad part. */
    apply(to) {
        if (to && typeof to.step === 'function') { for (const c of this.changes) to.step(c.name, (p, s) => c.make(s)); return to; }
        return this.changes.reduce((s, c) => c.make(s), to);
    }
    picture(options) { return this.study.picture(options); }
    get text() {
        const { changes, study: s, before: b, mass: m, safety } = this;
        if (!b.fits) return `Nothing can be left out: the part as it is does not do (${b.reason}).\n${b.text}`;
        const lines = [changes.length ? `${mass(m.after)} in place of ${mass(m.before)}: ${Math.round(100 * this.saved)} % less, and it holds ${three(s.safety)} times over, ${safety} wanted (${three(b.safety)} before).` : `Nothing was found to leave out: ${this.tried.length ? 'each cut that was tried asks too much of the rest' : 'no flat face that is neither held nor loaded has room for a cut where the material does little'}.`];
        changes.forEach((c, i) => lines.push(`${i + 1}. ${c.text}. It saves ${mass(c.grams)}.`));
        if (changes.length) lines.push(`It moves ${three(s.displacement.max)} mm at most, ${three(b.displacement.max)} before.`);
        if (changes.length && s.first) lines.push(`It now gives first ${s.first.where}.`);
        if (this.takenBack) lines.push(`${this.takenBack === 1 ? 'One cut was' : `${this.takenBack} cuts were`} taken back, as smaller elements showed too much stress.`);
        return lines.join('\n');
    }
    toString() { return this.text; }
}

/**
 * `part` is a bro.cad solid or part, `how` and the options as `strength` takes them, and:
 *
 *   safety    how many times over it must hold, by its material and against buckling; 2
 *   move      the furthest that any place may go, in mm; as far as it likes unless given
 *   wall      the thinnest wall, floor or rib that is left, in mm; from the part unless given
 *   radius    of the cutter, 3 mm: no corner is tighter
 *   keep      a pick of further faces to leave whole
 *   least     the smallest share of the part that a cut is worth, 0.01
 *   tries     how many cuts to study at most, 30
 *   progress  called with a line about each cut that was studied
 *
 * @returns {Lighter}
 */
export function lighter(part, how, options = {}) {
    const { safety = 2, move = Infinity, radius = 3, least = 0.01, tries = 30, keep, progress = () => {} } = options, solid = part && part.solid && typeof part.solid.faces === 'function' ? part.solid : part, rest = Object.fromEntries(Object.entries(options).filter(([k]) => !OWN.includes(k)));
    if (!solid || typeof solid.subtract !== 'function') throw new TypeError('strength: lighter cuts into a bro.cad solid or part');
    for (const [k, v] of Object.entries({ safety, move, radius, least, tries, ...(options.wall === undefined ? {} : { wall: options.wall }) })) if (!(v > 0)) fail(`lighter: ${k} is above nothing, not ${v}`);
    const words = typeof how === 'string' ? how : { ...how, target: safety }, whole = strength(solid, words, { ...rest, target: safety, check: false }), { features: f, material, fixes, loads, size } = whole;
    if (!material.yield) fail(`${material.name} has no yield stress given, so how far it holds is not known`);
    const why = (s) => (s.safety < safety ? `it holds ${three(s.safety)} times over` : s.displacement.max > move ? `it moves ${three(s.displacement.max)} mm` : s.wanted && s.bent.note ? s.bent.note : s.buckling !== null && s.buckling < safety ? `it buckles at ${three(s.buckling)} times the load` : null);
    const wall = options.wall || Math.ceil(2 * Math.max(2, 0.3 * f.thin, size)) / 2, touched = new Set([...fixes, ...loads].flatMap((l) => l.faces || [])), kept = new Set([...touched, ...(keep === undefined ? [] : solid.faces(keep).map((g) => g.id))]), old = new Map(f.list.map((g) => [g.id, g]));
    if (keep !== undefined && !solid.faces(keep).length) fail(`lighter: no face is picked by keep, ${JSON.stringify(keep)}`);

    /** A solid with the same loads and supports, studied: { study, keep } or { why }. */
    const look = (now, h, { buckles = true, last = false } = {}) => {
        const g = features(now, { up: rest.up, front: rest.front }), to = new Map(), back = new Map();
        for (const id of kept) { const n = again(old.get(id), g); if (n === null) return { why: `it cuts into ${old.get(id).label}` }; to.set(id, n); back.set(n, id); }
        const moved = (l) => (l.faces ? { ...l, faces: l.faces.map((id) => to.get(id)), where: l.where ? (p, id) => l.where(p, back.get(id)) : null } : l), what = { ...whole, features: g, material, fixes: fixes.map(moved), loads: loads.map(moved), understood: whole.understood, ignored: whole.ignored }, Solver = whole.solver.constructor;
        // How far elements may be off round faces was said of the part before; the corners cut since are tighter, and asked for more the rounder they are.
        const error = rest.error && last ? Math.min(rest.error, ...g.list.filter((q) => q.kind === 'round' && q.inward).map((q) => q.radius / 12)) : rest.error;
        const solver = new Solver(g.part, material, what.fixes, what.loads, { size: h, ...(rest.gpu !== undefined ? { gpu: rest.gpu } : {}), ...(rest.tolerance ? { tolerance: rest.tolerance } : {}), ...(error ? { error } : {}) }), study = new Study(what, solver, safety, buckles && rest.buckling !== false);
        return { study, keep: new Set(to.values()), why: why(study) };
    };
    const reason = why(whole), before = { solid, study: whole, safety: whole.safety, displacement: whole.displacement, fits: !reason, reason, text: whole.text }, tried = [], states = [{ solid, study: whole, keep: kept, change: null }], given = { safety, why, before, tried, wall };
    if (reason) return new Lighter({ ...given, part: solid, study: whole, changes: [], takenBack: 0 });

    const barred = [], worth = least * solid.volume, sound = solid.check();
    // Buckling takes longer than the rest. Far from it, only the outcome is studied for it.
    const near = !(whole.buckling > 4 * safety);
    let left = tries;
    // The same place under the same face, where as much was too much already.
    const known = (s) => barred.some((b) => { const w = (k, l) => Math.min(b.shape[k] + b.shape[l] / 2, s.shape[k] + s.shape[l] / 2) - Math.max(b.shape[k] - b.shape[l] / 2, s.shape[k] - s.shape[l] / 2), x = w('x', 'w'), y = w('y', 'h'); return b.on.normal.every((v, k) => Math.abs(v - s.on.normal[k]) < 1e-3) && Math.hypot(...b.plane.origin.map((v, k) => v - s.plane.origin[k])) < 1e-3 * f.span && x > 0 && y > 0 && x * y > 0.6 * Math.min(b.shape.w * b.shape.h, s.shape.w * s.shape.h); });
    while (left > 0) {
        const now = states[states.length - 1], site = sites(now.study, { keep: now.keep, limit: material.yield / safety, wall, radius }).find((s) => !known(s) && ladder(s, { wall, radius }).some((w) => w.volume >= worth));
        if (!site) break;
        let done = false;
        for (const way of ladder(site, { wall, radius }).filter((w) => w.volume >= worth)) {
            if (left-- <= 0) break;
            const change = new Change(site, way, states.length, radius);
            let next = null, r;
            try {
                next = change.make(now.solid);
                const c = next.check();
                r = !c.closed || c.lumps !== 1 ? { why: `it leaves ${c.lumps} pieces` } : sound.exact && !c.exact ? { why: `its edges cannot be made exactly: ${next.why}` } : look(next, size, { buckles: near });
            } catch (e) { if (!(e instanceof Error) || e instanceof TypeError || e instanceof ReferenceError) throw e; r = { why: e.message }; }
            tried.push({ text: change.text, kept: !r.why, why: r.why || null });
            progress(`${change.text}: ${r.why || `kept, it holds ${three(r.study.safety)} times over`}`);
            if (r.why) continue;
            change.saves = now.solid.volume - next.volume; change.grams = change.saves * material.density * 1e-6;
            states.push({ solid: next, study: r.study, keep: r.keep, change });
            done = true;
            break;
        }
        if (!done) barred.push(site);
    }
    // Smaller elements have the last word.
    let last = states[states.length - 1].study, takenBack = 0;
    while (states.length > 1) {
        const r = look(states[states.length - 1].solid, size / 1.4, { last: true });
        if (!r.why) { last = r.study; break; }
        tried.push({ text: states.pop().change.text, kept: false, why: `with smaller elements ${r.why}` });
        takenBack++;
        last = states[states.length - 1].study;
    }
    return new Lighter({ ...given, part: states[states.length - 1].solid, study: last, changes: states.slice(1).map((s) => s.change), takenBack });
}
