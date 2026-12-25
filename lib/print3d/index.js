// lib/print3d/index.js — a part on a 3D printer: whether it can be printed, which way up,
// and the G-code with its time, its plastic and a picture of the beads.

import { beadMesh, timeOf } from './beads.js';
import { BRIDGE_ROOM, orient, put } from './orient.js';
import { setup } from './setup.js';

export { PLASTICS, PRINTERS, QUALITIES, setup } from './setup.js';
export { orient, put } from './orient.js';
export { COLORS } from './beads.js';

const mm = (v) => String(+v.toFixed(2));
/** An estimate says no more than it knows. */
const about = (v) => String(v >= 10 ? Math.round(v) : +v.toFixed(1));
const solidOf = (v) => { const s = v && v.solid ? v.solid : v; if (!(s instanceof bro.cad.CadSolid)) throw new TypeError('print3d: a solid is needed'); return s; };
// What a face is called to a reader: the name it was given, or what it is.
const called = (f) => { const t = f.tags.find((k) => !k.startsWith(':')); return t ? `'${t}'` : `a ${f.type} face`; };

/** Seconds as '3 h 12 min'. */
export function duration(seconds) {
    if (seconds < 59.5) return `${Math.round(seconds)} s`;
    const m = Math.round(seconds / 60), h = Math.floor(m / 60);
    return h ? `${h} h ${m % 60} min` : `${m} min`;
}

/**
 * Whether a part can be printed as it stands: { ok, problems, notes, overhangs, thin, contact, supports, brim }.
 * `notes` say what is laid as a bridge of more than 10 mm, which is no fault but sags a little.
 * `overhangs` are those that a bridge does not span, `thin` the walls of less than two beads and floors of less than three layers,
 * `contact` the mm2 on the bed, and `supports` and `brim` whether it wants them.
 */
export function examine(what, options = {}) {
    const solid = solidOf(what), { printer, slice } = setup(options), { width, supportAngle } = slice, faces = solid.faces(), { min, size } = solid.bounds, problems = [];
    const c = solid.check();
    if (!c.closed || c.lumps > 1) problems.push(...c.problems);
    if (size[0] > slice.bedX || size[1] > slice.bedY || size[2] > slice.height) problems.push(`It is ${size.map(mm).join(' × ')} mm, and ${printer.name} prints ${slice.bedX} × ${slice.bedY} × ${slice.height}`);
    // The top of a round hole that lies is a strip with a side to rest on left and right: how wide
    // that is, and no single place of its facets, says whether it holds itself up. What reaches out by
    // little more than a bead, as the top of a letter cut into a wall, holds by the bead beside it.
    const strip = (f) => 2 * f.radius * Math.cos(supportAngle * Math.PI / 180), held = (h) => h.cantilever > 0 && h.cantilever <= 1.5 * width, arched = (h) => { const f = faces[h.face]; return held(h) || (f.type === 'cylinder' && f.inward && Math.abs(f.axis[2]) < 0.1 ? strip(f) <= 10 : h.cantilever === 0 && h.bridge > 0 && h.bridge <= 3 && !(f.radius > 8)); };
    const hanging = solid.overhangs({ angle: supportAngle, bridge: slice.bridge + BRIDGE_ROOM }), overhangs = hanging.filter((h) => !h.ok && !arched(h) && h.area > 4 * width * width);
    const notes = hanging.filter((h) => h.ok && h.bridge > 10).map((h) => `${called(faces[h.face])} is laid as a bridge of ${mm(h.bridge)} mm, held at both ends`);
    for (const h of overhangs.slice(0, 6)) problems.push(`${called(faces[h.face])} hangs over by ${mm(h.angle)}° at ${h.at.map(mm).join(', ')}${h.bridge > 0 ? `, ${mm(h.bridge)} mm wide` : h.cantilever > 0 ? `, ${mm(h.cantilever)} mm out` : ''}`);
    // What lies flat is laid in whole layers, and three of them hold; what stands is as thin as its beads.
    const laid = (t) => Math.abs(t.to[2] - t.at[2]) > 0.87 * t.thickness && t.thickness > 3 * slice.layer - 1e-6;
    // Two sides that run together at a slant are a corner, and no wall.
    const corner = ({ faces: [a, b] }) => { const p = faces[a].normal, q = faces[b].normal; return !!p && !!q && p[0] * q[0] + p[1] * q[1] + p[2] * q[2] > -0.87; };
    const thin = solid.thickness({ min: 2 * width }).thin.filter((t) => !laid(t) && !corner(t));
    const lost = thin.filter((t) => t.thickness < width - 1e-6);
    for (const t of (lost.length ? lost : thin).slice(0, 4)) problems.push(`Between ${called(faces[t.faces[0]])} and ${called(faces[t.faces[1]])} it is ${mm(t.thickness)} mm thick, ${t.thickness < width ? 'less than one bead' : 'less than two beads'} of ${mm(width)}`);
    // What lies on the bed.
    const { positions: P, indices: I } = solid.mesh();
    let contact = 0;
    const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity], near = min[2] + slice.layer / 2;
    for (let i = 0; i < I.length; i += 3) {
        const [a, b, d] = [3 * I[i], 3 * I[i + 1], 3 * I[i + 2]];
        if (P[a + 2] > near || P[b + 2] > near || P[d + 2] > near) continue;
        contact += Math.abs((P[b] - P[a]) * (P[d + 1] - P[a + 1]) - (P[d] - P[a]) * (P[b + 1] - P[a + 1])) / 2;
        for (const k of [a, b, d]) for (let j = 0; j < 2; j++) { lo[j] = Math.min(lo[j], P[k + j]); hi[j] = Math.max(hi[j], P[k + j]); }
    }
    const foot = contact > 0 ? Math.min(hi[0] - lo[0], hi[1] - lo[1]) : 0, { center } = solid;
    const brim = contact > 0 && (contact < 20 || size[2] > 6 * foot);
    if (contact < 20) problems.push(`Only ${mm(contact)} mm2 of it are on the bed`);
    else if (brim) problems.push(`It is ${mm(size[2])} mm tall on a foot of ${mm(foot)} mm and may come loose`);
    if (contact > 0 && [0, 1].some((k) => center[k] < lo[k] || center[k] > hi[k])) problems.push('Its weight is beside its foot: it falls over without supports');
    return { ok: !problems.length, problems, notes, overhangs, thin, contact, supports: overhangs.length > 0, brim };
}

/** A part made ready, from `print`. */
export class Print {
    constructor(solid, options) {
        const { supports, brim, ...rest } = options, { printer, plastic, slice } = setup(rest);
        this.solid = solid;
        this.printer = printer;
        this.plastic = plastic;
        this.examined = examine(solid, rest);
        const wide = brim === undefined ? this.examined.brim : brim;
        this.options = { retract: 0.8, retractSpeed: 35, ...slice, supports: supports === undefined ? this.examined.supports : !!supports, brim: wide === true ? 5 : +wide || 0 };
        this.sliced = bro.cad.slice(solid, this.options);
        const { layers } = this.sliced;
        this.paths = Array.from({ length: layers }, (_, i) => this.sliced.paths(i));
        this.time = timeOf(this.paths, this.options, printer);
    }

    get layers() { return this.sliced.layers; }
    /** With speeding up and slowing down; heating is left out. */
    get seconds() { return this.time.seconds; }
    /** Of plastic, with supports and the line round the part. */
    get grams() { return this.sliced.grams; }
    /** Of filament. */
    get metres() { return this.sliced.filament / 1000; }
    get cost() { return this.grams / 1000 * this.plastic.price; }
    /** mm of beads by kind, and how much of the time and plastic goes into supports: 0 to 1. */
    get share() {
        const by = {};
        let all = 0;
        for (const list of this.paths) for (const { kind, points: p } of list) for (let i = 2; i < p.length; i += 2) { const l = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); by[kind] = (by[kind] || 0) + l; all += l; }
        return { by, support: (by.support || 0) / (all || 1) };
    }
    get gcode() { return `;TIME:${Math.round(this.seconds)}\n; ${this.plastic.name}, ${mm(this.grams)} g, ${mm(this.metres)} m\n${this.sliced.gcode}`; }

    /** What to know before it is started, in sentences. */
    describe() {
        const { support } = this.share, out = [`${duration(this.seconds)}, ${about(this.grams)} g of ${this.plastic.name} (${about(this.metres)} m), ${this.layers} layers of ${mm(this.options.layer)} mm`];
        if (this.options.supports) out.push(support >= 0.005 ? `${Math.round(support * 100)} % of it is supports` : support > 0 ? 'Hardly any supports' : 'Nothing needed a support');
        if (this.options.brim) out.push(`A brim of ${mm(this.options.brim)} mm holds it to the bed; it is broken off afterwards`);
        const left = this.examined.problems.filter((p) => !(this.options.supports && /hangs over/.test(p)) && !(this.options.brim && /may come loose/.test(p)));
        return [...out, ...left, ...this.examined.notes, ...this.sliced.warnings].join('\n');
    }

    /** The beads up to a layer (all) as a coloured mesh, where the solid is, or on the bed with `at: 'bed'`: { positions, normals, colors, indices }. */
    mesh(layer = this.layers - 1, { at = 'part', all = false } = {}) {
        const { min, max } = this.solid.bounds, o = this.options, mid = [o.x === undefined ? o.bedX / 2 : o.x, o.y === undefined ? o.bedY / 2 : o.y];
        return beadMesh(this.paths, layer, { height: o.layer, width: o.width, all, shift: at === 'bed' ? [0, 0, 0] : [(min[0] + max[0]) / 2 - mid[0], (min[1] + max[1]) / 2 - mid[1], min[2]] });
    }

    /** Seconds from the start to the end of a layer. */
    until(layer) { return this.time.layers[Math.max(0, Math.min(layer, this.layers - 1))]; }

    /** The G-code, or with .stl or .3mf the solid as it stands on the bed. */
    write(path, { format = path.split('.').pop().toLowerCase() } = {}) {
        if (format === 'gcode' || format === 'gco' || format === 'g') require('fs').writeFileSync(path, this.gcode);
        else bro.cad.write(path, this.solid, { format });
        return path;
    }
}

/**
 * Makes a part ready to print. `printer`, `plastic` and `quality` by name or with numbers of
 * your own; any option of bro.cad.slice goes before them. `down` is the way that goes to the
 * bed: 'best' (looked for), a direction or a pick of a flat face; as it stands when left out.
 * `strong` and `clean` as for `orient`. Supports are laid where they are needed unless
 * `supports` says; so is a brim of 5 mm, unless `brim` says how wide, or false.
 */
export function print(what, { down, strong, clean, ...options } = {}) {
    let solid = solidOf(what);
    if (down === 'best') { const { slice } = setup(options); solid = orient(solid, { angle: slice.supportAngle, bridge: slice.bridge, layer: slice.layer, width: slice.width, speed: slice.speed, strong, clean })[0].solid; } else if (down !== undefined) {
        const way = Array.isArray(down) && down.length === 3 && down.every(Number.isFinite) ? down : /^[+-]?[xyz]$/i.test(down) ? bro.cad.direction(down) : solid.face(down).normal;
        solid = put(solid, way);
    }
    return new Print(solid, options);
}
