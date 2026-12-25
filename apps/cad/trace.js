// trace.js — runs a program, and remembers which call made what: every followed
// call with its arguments and its outcome. From that a face finds the line that made
// it, and a call that is as it was the last time is not made again.

import * as mechanism from '/lib/mechanism/index.js';
import * as print3d from '/lib/print3d/index.js';
import * as sheetmetal from '/lib/sheetmetal/index.js';
import { calls, instrumented, tokens } from './source.js';

const { cad } = bro;
const Solid = cad.CadSolid, Outline = cad.CadOutline;
const MAKERS = ['box', 'cylinder', 'cone', 'sphere', 'torus', 'extrude', 'revolve', 'sweep', 'loft', 'union', 'rect', 'circle', 'regular', 'slot', 'polygon', 'read'];
const ON_SOLIDS = ['add', 'subtract', 'intersect', 'move', 'rotate', 'scale', 'mirror', 'fillet', 'chamfer', 'shell', 'offsetFaces', 'draft', 'hole', 'thread', 'linearPattern', 'circularPattern', 'tag', 'split', 'section', 'lumps'];
const ON_OUTLINES = ['with', 'move', 'rotate', 'scale', 'mirror', 'named'];
const ON_SHEETS = ['base', 'flange', 'hem', 'cut'];

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.sqrt(dot(a, a));
export const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** A point turned about an axis. */
export function turned(p, axis, degrees, about = [0, 0, 0]) {
    const a = degrees * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), v = sub(p, about);
    return add(add(add(about, v, c), cross(axis, v), s), axis, dot(axis, v) * (1 - c));
}

// ── Meshes, kept with their solids ──────────────────────────────────────────

const meshes = new WeakMap();
/** The triangles of a solid, how far they may be off it, and which are each face's. */
export function meshOf(solid) {
    let m = meshes.get(solid);
    if (m) return m;
    const { min, max, size } = solid.bounds, chord = len(size) / 2000;
    m = { ...solid.mesh({ chord }), min, max, chord, of: [] };
    for (let t = 0; t < m.faces.length; t++) (m.of[m.faces[t]] || (m.of[m.faces[t]] = [])).push(t);
    meshes.set(solid, m);
    return m;
}

const corner = (m, t, k) => { const i = 3 * m.indices[3 * t + k]; return [m.positions[i], m.positions[i + 1], m.positions[i + 2]]; };
const normalOf = (m, t) => {
    const n = [0, 0, 0];
    for (let k = 0; k < 3; k++) { const i = 3 * m.indices[3 * t + k]; n[0] += m.normals[i]; n[1] += m.normals[i + 1]; n[2] += m.normals[i + 2]; }
    return unit(n);
};

/** Some places on a face, each with the way out of the solid there. */
export function samples(solid, face, most = 7) {
    const m = meshOf(solid), list = m.of[face] || [], out = [];
    for (let i = 0; i < Math.min(most, list.length); i++) {
        const t = list[Math.floor((i + 0.5) * list.length / Math.min(most, list.length))], a = corner(m, t, 0), b = corner(m, t, 1), c = corner(m, t, 2);
        out.push({ p: [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3), n: normalOf(m, t) });
    }
    return out;
}

// Whether a place lies on the faces of a solid, which look the same way there or the opposite one.
function lies(m, { p, n }, far) {
    for (let k = 0; k < 3; k++) if (p[k] < m.min[k] - far || p[k] > m.max[k] + far) return false;
    const { positions: P, indices: I } = m;
    for (let i = 0; i < I.length; i += 3) {
        const a = 3 * I[i], b = 3 * I[i + 1], c = 3 * I[i + 2];
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (!(l > 0)) continue;
        nx /= l; ny /= l; nz /= l;
        const wx = p[0] - P[a], wy = p[1] - P[a + 1], wz = p[2] - P[a + 2];
        if (Math.abs(wx * nx + wy * ny + wz * nz) > far) continue;
        // Inside each side, or outside by no more than `far`.
        let inside = true;
        for (const [q, r] of [[a, b], [b, c], [c, a]]) {
            const ex = P[r] - P[q], ey = P[r + 1] - P[q + 1], ez = P[r + 2] - P[q + 2], e = Math.sqrt(ex * ex + ey * ey + ez * ez);
            const sx = p[0] - P[q], sy = p[1] - P[q + 1], sz = p[2] - P[q + 2];
            const side = (ny * ez - nz * ey) * sx + (nz * ex - nx * ez) * sy + (nx * ey - ny * ex) * sz;
            if (side < -far * e) { inside = false; break; }
        }
        if (inside && Math.abs(dot(normalOf(m, i / 3), n)) > 0.9) return true;
    }
    return false;
}

// ── The run ─────────────────────────────────────────────────────────────────

let kept = new Map();      // what the calls of the last run made, by their arguments
let count = 0;
const numbers = new WeakMap();
const numberOf = (o) => { if (!numbers.has(o)) numbers.set(o, ++count); return numbers.get(o); };

// What a call was given, as text; null where that cannot be said (a function, a sketch).
function said(v) {
    if (v === null || typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return typeof v === 'number' ? String(v) : JSON.stringify(v);
    if (v === undefined) return '_';
    if (v instanceof Solid) return '#' + numberOf(v);
    if (v instanceof Outline) { const p = said(v.plane); return p === null ? null : `o${JSON.stringify(v.rings)}${p}`; }
    if (typeof v !== 'object') return null;
    const list = Array.isArray(v), proto = Object.getPrototypeOf(v);
    if (!list && proto !== Object.prototype && proto !== null) return null;
    const out = [];
    for (const k of Object.keys(v)) { const s = said(v[k]); if (s === null) return null; out.push(list ? s : `${JSON.stringify(k)}:${s}`); }
    return list ? `[${out}]` : `{${out}}`;
}

const isPart = (v) => !!v && typeof v === 'object' && v.solid instanceof Solid;
const solidsIn = (v, deep = 0) => (v instanceof Solid ? [v] : !v || typeof v !== 'object' || v instanceof Outline || deep > 3 ? [] : Array.isArray(v) ? v.flatMap((k) => solidsIn(k, deep + 1)) : [v.solid, v.cut, v.of, v.parts].flatMap((k) => solidsIn(k, deep + 1)));
const same = [{ to: (p) => p, from: (p) => p }];

export class Run {
    constructor(code) {
        this.code = code;
        this.tokens = tokens(code);
        this.calls = calls(code, this.tokens);
        this.records = [];
        this.made = new Map();
        this.memo = new Map();
        this.lines = new Map();   // an assembly's part → the line that added it
        this.folds = [];          // what was done to parts of sheet: { call, name, args, part, panel }
        this.call = -1;
        this.deep = 0;
        this.failed = -1;
        this.parts = [];
        this.makers = new Map();
        this.go();
    }

    go() {
        const back = [];
        const put = (o, name, value) => { back.push([o, name, Object.getOwnPropertyDescriptor(o, name)]); Object.defineProperty(o, name, { value, writable: true, configurable: true }); };
        const own = { ...cad };
        for (const n of MAKERS) if (typeof cad[n] === 'function') own[n] = this.follow(n, cad[n]);
        own.assembly = (name) => this.assembly(cad.assembly(name));
        const world = new Proxy(bro, { get: (t, k) => (k === 'cad' ? own : Reflect.get(t, k)) });
        try {
            for (const n of ON_SOLIDS) put(Solid.prototype, n, this.follow(n, Solid.prototype[n]));
            for (const n of ON_OUTLINES) put(Outline.prototype, n, this.follow(n, Outline.prototype[n]));
            for (const n of ON_SHEETS) put(sheetmetal.SheetPart.prototype, n, this.bending(n, sheetmetal.SheetPart.prototype[n]));
            const body = instrumented(this.code, this.calls);
            this.value = new Function('cad', 'bro', 'mechanism', 'sheetmetal', 'print3d', '__in', `"use strict";${body}\n`)(own, world, mechanism, sheetmetal, print3d, (i, args) => { this.call = i; return args; });
            this.parts = partsOf(this.value);
            if (!this.parts.length) throw new Error('The program has to return a solid: end it with `return`.');
            kept = this.memo;
        } catch (e) {
            this.error = String((e && e.message) || e);
            this.errorLine = this.failed >= 0 ? this.calls[this.failed].line : -1;
            for (const [k, v] of this.memo) kept.set(k, v);
        } finally {
            for (const [o, name, d] of back.reverse()) if (d) Object.defineProperty(o, name, d); else delete o[name];
        }
    }

    assembly(a) {
        const plain = a.add;
        a.add = (name, ...rest) => { if (this.call >= 0) this.lines.set(name, this.calls[this.call].line); this.call = -1; plain.call(a, name, ...rest); return a; };
        return a;
    }

    // A step of a part of sheet. The part is made at the end, so what is remembered is which flange came of which call.
    bending(name, fn) {
        const run = this;
        return function (...args) {
            const { call } = run;
            run.call = -1;
            if (run.deep) return fn.apply(this, args);
            const had = new Set(this.panels.keys());
            run.deep++;
            try { fn.apply(this, args); } catch (e) { if (run.failed < 0) run.failed = call; throw e; } finally { run.deep--; }
            const panel = name === 'cut' ? (args[1] && args[1].on) || this.root : [...this.panels.keys()].find((k) => !had.has(k));
            run.folds.push({ call, name, args, part: this, panel });
            return this;
        };
    }

    // The call that a face of a part of sheet came from, by the names it has.
    bentBy(solid, face) {
        const mine = this.folds.filter((f) => f.part.made && f.part.made.solid === solid);
        if (!mine.length) return -1;
        const tags = solid.faces(face)[0].tags, cut = mine.find((f) => f.name === 'cut' && f.args[1] && f.args[1].name && tags.some((t) => t.includes(`:${f.args[1].name}:`)));
        const step = cut || mine.find((f) => f.name !== 'cut' && tags.some((t) => t.startsWith(`${f.panel}:`)));
        return step ? step.call : -1;
    }

    follow(name, fn) {
        const run = this;
        return function (...args) {
            const call = run.call;
            run.call = -1;
            const self = this instanceof Solid || this instanceof Outline ? this : null;
            if (run.deep) return fn.apply(self || cad, args);
            // A part's steps are to be seen too, so it is made before the call and not in it.
            args = args.map((a) => (isPart(a) ? a.solid : a));
            let key = said(args), out;
            if (key !== null) {
                key = `${name}|${self ? said(self) : ''}|${key}`;
                let n = 0;
                while (run.memo.has(`${key}|${n}`)) n++;
                key = `${key}|${n}`;
                out = kept.get(key);
            }
            if (out === undefined) {
                run.deep++;
                try { out = fn.apply(self || cad, args); } catch (e) { if (run.failed < 0) run.failed = call; throw e; } finally { run.deep--; }
            }
            if (key !== null) run.memo.set(key, out);
            run.note({ call, name, self, args, out });
            return out;
        };
    }

    note(rec) {
        const { out, self } = rec;
        if (out === self) return;
        rec.inputs = [...new Set([...(self instanceof Solid ? [self] : []), ...solidsIn(rec.args)])];
        this.records.push(rec);
        for (const o of out instanceof Outline ? [out] : solidsIn(out)) this.made.set(o, rec);
    }

    /** The call that a solid came from. One that was only given names since is found by its shape. */
    recordOf(solid) {
        if (this.made.has(solid)) return this.made.get(solid);
        const v = solid.volume, b = solid.bounds, alike = (o) => Math.abs(o.volume - v) <= 1e-9 * v && [0, 1, 2].every((k) => Math.abs(o.bounds.min[k] - b.min[k]) + Math.abs(o.bounds.max[k] - b.max[k]) < 1e-7);
        let found = null;
        for (let i = this.records.length - 1; i >= 0 && !found; i--) if (this.records[i].out instanceof Solid && alike(this.records[i].out)) found = this.records[i];
        this.made.set(solid, found);
        return found;
    }

    /** The call that made a face of a solid: the first one that has it. -1 when that is not known. */
    maker(solid, face) {
        const key = `${numberOf(solid)}:${face}`;
        if (!this.makers.has(key)) {
            const bent = this.bentBy(solid, face);
            this.makers.set(key, bent >= 0 ? bent : this.trace(solid, samples(solid, face), meshOf(solid).chord));
        }
        return this.makers.get(key);
    }

    trace(solid, places, chord) {
        let rec = this.recordOf(solid), call = -1;
        for (let left = 500; rec && left > 0; left--) {
            if (rec.call >= 0) call = rec.call;
            let next = null;
            search: for (const input of rec.inputs) {
                const m = meshOf(input), far = 2 * (m.chord + chord) + 1e-6;
                for (const w of ways(rec, input)) {
                    const there = places.map(({ p, n }) => { const q = w.from(p); return { p: q, n: unit(sub(w.from(add(p, n)), q)) }; });
                    if (there.filter((q) => lies(m, q, far)).length < 0.6 * there.length) continue;
                    next = { input, there };
                    break search;
                }
            }
            if (!next || !next.there.length) break;
            places = next.there;
            rec = this.recordOf(next.input);
        }
        return call;
    }
}

/** What a program gave, as [{ name, solid, color }]. */
export function partsOf(v, name = 'part') {
    if (v instanceof Solid) return [{ name, solid: v }];
    if (!v || typeof v !== 'object') return [];
    if (typeof v.placed === 'function') return v.placed();
    if (v.solid instanceof Solid) return [{ name: v.name || name, solid: v.solid, color: v.color }];
    if (Array.isArray(v)) return v.flatMap((k, i) => partsOf(k, `part ${i + 1}`));
    return Object.entries(v).flatMap(([k, s]) => partsOf(s, k));
}

/** Where a call puts what it is given: { to, from } for points, one for each copy. */
export function ways(rec, input) {
    const { name, args } = rec, o = args[0] || {};
    if (input === rec.self) {
        if (name === 'move') { const t = Array.isArray(o) ? o : [0, 1, 2].map((k) => args[k] || 0); return [{ to: (p) => add(p, t), from: (p) => add(p, t, -1) }]; }
        if (name === 'rotate') { const d = cad.direction(args[0]); return [{ to: (p) => turned(p, d, args[1], args[2]), from: (p) => turned(p, d, -args[1], args[2]) }]; }
        if (name === 'scale') return [{ to: (p) => p.map((v) => v * args[0]), from: (p) => p.map((v) => v / args[0]) }];
        if (name === 'mirror') {
            const p = typeof args[0] !== 'string' ? cad.plane(args[0]) : /^[+-]?[xyz]$/i.test(args[0]) ? { origin: [0, 0, 0], normal: cad.direction(args[0]) } : cad.plane(args[0]);
            const flip = (q) => add(q, p.normal, -2 * dot(sub(q, p.origin), p.normal));
            return args[1] && args[1].keep ? [...same, { to: flip, from: flip }] : [{ to: flip, from: flip }];
        }
    }
    if (/Pattern$/.test(name) && input === (o.cut || o.of || rec.self)) {
        const out = [], n = Math.min(o.count, 200);
        if (name === 'linearPattern') {
            for (let j = 0; j < (o.count2 || 1); j++) for (let i = 0; i < n; i++) {
                const t = add(o.step.map((v) => v * i), o.step2 || [0, 0, 0], j);
                out.push({ to: (p) => add(p, t), from: (p) => add(p, t, -1) });
            }
        } else {
            const full = o.angle === undefined ? 360 : o.angle, each = Math.abs(full) >= 360 ? full / o.count : full / Math.max(o.count - 1, 1), d = cad.direction(o.axis || 'z');
            for (let i = 0; i < n; i++) out.push({ to: (p) => turned(p, d, each * i, o.about), from: (p) => turned(p, d, -each * i, o.about) });
        }
        return out;
    }
    return same;
}
