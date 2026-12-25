// lib/assembly/assembly.js — a whole machine: lib/mechanism's Machine with bolted joints, joints
// that have ranges, bought parts and materials, and the questions asked before it is built.

import { dot, len, mul, sub, unit } from '../mechanism/pose.js';
import { Machine, solidAt } from '../mechanism/machine.js';
import { freedom } from '../mechanism/solve.js';
import { bill } from './bill.js';
import { material } from './bought.js';
import { bolt } from './bolts.js';
import { exploded, overview, stepSheets } from './drawings.js';
import { order } from './order.js';
import { nearestStock } from './profiles.js';
import { coreOf, holding, placedAt, sweep } from './range.js';

const mm = (v) => String(+v.toFixed(1));

export class Assembly extends Machine {
    constructor(name = 'assembly') {
        super(name);
        this.ranges = new Map();
        this.slots = [];
        this.bolts = [];
        this.pressed = [];
    }

    // ── Parts ───────────────────────────────────────────────────────────────

    /**
     * As Machine.part, and `material` (a name of MATERIALS, 'steel') gives the density. What is
     * bought, a profile and lib/mechanism's standard parts go in as they are.
     */
    part(name, what, options = {}) {
        const has = what && what.solid ? what : {}, of = options.material || has.material, density = options.density || (of ? material(of).density : undefined);
        super.part(name, what, { ...options, ...(density ? { density } : {}) });
        const p = this.parts.get(name), note = p.note || '';
        Object.assign(p, {
            material: of || (options.density || has.options ? '' : 'steel'), bought: options.bought !== undefined ? options.bought : !!has.bought || /\b(ISO|DIN)\b|^(bearing|spring) /.test(note),
            what: has.what || '', stock: options.stock || has.stock || null, usual: has.usual, profile: has.kind ? { kind: has.kind, size: has.size } : null,
            drive: has.drive || null, top: has.what === 'screw' ? has.headHeight : has.height || 0, rides: null, bolt: null,
        });
        this.planned = null;
        return this;
    }
    /** Two parts that are pressed, screwed or glued into each other: what they share is no clash. */
    shares(a, b) { this.get(a); this.get(b); this.pressed.push([a, b]); this.planned = null; return this; }
    sharing(a, b) { return this.pressed.some((p) => p.includes(a) && p.includes(b)); }

    // The parts are put where the mates have them, and are drawn there from now on.
    stand() {
        const { poses } = this.assemble().state;
        for (const p of this.parts.values()) p.pose = poses[p.name];
        return this;
    }

    // ── What holds them, beside a Machine's mates ───────────────────────────

    /** Two flat faces that look the same way and lie in one plane, or the second `by` mm further out. */
    flush(a, b, by = 0, o = {}) { return this.distance(a, b, by, { ...o, flip: true }); }

    /**
     * A pin in a slot: it may turn, and go from one end to the other. `a` is [part, a pick of the
     * slot's two round ends] or [part, { origin, axis, along, length }], `origin` the slot's
     * middle and `length` from the middle of one end to the other's; `b` [part, the pin's
     * round face]. Along the pin's axis nothing is held: `coincident` or `distance` does that.
     */
    slot(a, b, { name = `slot ${a[0]}-${b[0]}` } = {}) {
        let [part, s] = a;
        if (!s || !s.along) {
            const ends = this.get(part).solid.faces(s).filter((f) => f.type === 'cylinder'), first = ends[0], other = first && ends.find((f) => { const g = sub(f.origin, first.origin); return len(sub(g, mul(first.axis, dot(g, first.axis)))) > 1e-4; });
            if (!other) throw new Error(`assembly.slot: '${part}' has no two round ends there; give { origin, axis, along, length }`);
            const g = sub(other.origin, first.origin), across = sub(g, mul(first.axis, dot(g, first.axis)));
            s = { origin: first.origin.map((v, i) => v + across[i] / 2), axis: first.axis, along: unit(across), length: len(across) };
        }
        const axis = bro.cad.direction(s.axis), along = bro.cad.direction(s.along), wide = [axis[1] * along[2] - axis[2] * along[1], axis[2] * along[0] - axis[0] * along[2], axis[0] * along[1] - axis[1] * along[0]];
        this.parallel([part, { origin: s.origin, axis }], b, { name: `${name}, its way` }).onPlane([part, { origin: s.origin, normal: wide }], b, { name });
        this.slots.push({ name, a: part, b: b[0], middle: s.origin.slice(), along, half: s.length / 2, pin: this.grip(b, 'slot').origin });
        return this;
    }

    // A coordinate with ends is a joint of the machine that `sweep` takes through all of its range.
    ranged(name, { min, max }) {
        if (min === undefined && max === undefined) return this;
        const r = { min: min || 0, max: max || 0 };
        if (!(r.min <= 0 && r.max >= 0 && r.max > r.min)) throw new RangeError(`assembly: '${name}' goes from ${r.min} to ${r.max}; its range is counted from where it stands, which is 0 and within it`);
        this.ranges.set(name, r);
        return this;
    }
    /** As Machine.turning, with `min` and `max` in degrees from where it stands. */
    turning(name, part, axis, o = {}) { super.turning(name, part, axis, o); return this.ranged(name, o); }
    /** As Machine.travel, with `min` and `max` in mm. */
    travel(name, part, direction, o = {}) { super.travel(name, part, direction, o); return this.ranged(name, o); }

    // Parts that are bolted to each other do not move against each other: a lock, where the mates leave something open.
    tied(parts) {
        if (parts.length < 2) return;
        const { core } = coreOf(this), open = freedom(core.assemble(), core.state).free;
        for (const p of parts.slice(1)) if (open.includes(p) || open.includes(parts[0])) this.lock(parts[0], p, { name: `bolted ${parts[0]}-${p}` });
    }

    /**
     * Screws parts together where they stand, so the mates come first:
     *
     *   on       [part, face]: where the heads lie
     *   at       [x, y] on that face from its middle, as `hole` has it, or several
     *   size     'M5'
     *   through  the parts that are clamped, from the head on: the first one alone
     *   into     'nut', 'lock nut', or the part whose thread it goes into; there with
     *            `insert: true` into a brass insert melted into it
     *   head     'cap', 'hex', 'button' or 'countersunk'; `sunk`: a cap head in a counterbore
     *   washer, grade, length, engage (mm of thread), hold (false: the parts turn on it)
     *
     * Makes the holes that are not there yet, takes the shortest screw that is sold and holds,
     * and adds all as parts of the group `name`. What it found is in `bolts`: { length, grip,
     * engaged, torque (N mm), clamp (N, each), limit, faults }.
     */
    bolt(name, options) { bolt(this, name, options); this.planned = null; return this; }

    // ── Asked before it is built ────────────────────────────────────────────

    /**
     * All joints with ranges taken from end to end, each alone in `steps` steps and all together at
     * up to `most` places: { ok, rest, clashes, stuck, past, faults, states, step }. A clash
     * alone has { a, b, joint, from }, the value where it begins, and one of several joints `when`,
     * the values where it is worst. What is shorter than a step (`step`, by joint) may be missed.
     */
    sweep(options) { return sweep(this, options); }
    /** What each joint has to hold against weight, loads and springs, at its worst: { joint: { effort (N mm or N), when } }. */
    holding(options) { return holding(this, options); }
    /** Every part with the joints at values, to be shown: [{ name, solid, color }]. */
    at(values) { const { poses } = placedAt(this, values); return [...this.parts.values()].filter((p) => p.solid).map((p) => ({ name: p.name, color: p.color, solid: solidAt(p.solid, poses[p.name]) })); }

    /**
     * An order to put it together in, found by taking it apart: { steps, faults, hints, ok }. Each
     * part goes in along a straight way past what is there, each screw with room for a key or a
     * spanner to turn. `ways`: { part: [x, y, z] } the way it comes out, where it is known;
     * `first`: what all is put on; `tools: false` leaves the tools out.
     */
    order(options) {
        if (options) return order(this, options);
        if (!this.planned || this.planned.mates !== this.mates.length) this.planned = { mates: this.mates.length, plan: order(this, {}) };
        return this.planned.plan;
    }

    /** What it is made of and weighs, and what to buy, saw and make: see Bill. */
    bill(options) { return bill(this, options); }

    /** The machine from the sides that say most, numbered as in the bill beside it: a CadDrawing. */
    drawing(options) { return overview(this, options); }
    /** Drawn apart, each part along its way out, numbered: a CadDrawing. */
    exploded(options) { return exploded(this, options); }
    /** A sheet for each step of `order`: CadDrawings. */
    sheets(options) { return stepSheets(this, options); }

    /** All of it looked at: { ok, faults: [sentence], hints, sweep, order }. */
    check(options = {}) {
        const faults = [], hints = [];
        for (const p of this.parts.values()) {
            if (!p.solid) continue;
            const c = p.bought ? null : p.solid.check();
            if (c && (!c.closed || c.lumps > 1)) faults.push(`'${p.name}': ${c.lumps > 1 ? `it is ${c.lumps} separate pieces` : c.problems.join(', ')}`);
            if (p.profile && !p.usual) hints.push(`'${p.name}': a ${p.profile.kind} of ${[].concat(p.profile.size).join(' x ')} is seldom on the shelf; ${nearestStock(p.profile.kind, p.profile.size).join(' x ')} is`);
        }
        for (const b of this.bolts) faults.push(...b.faults);
        const swept = this.sweep(options.sweep), plan = this.order(options.order);
        faults.push(...swept.faults, ...plan.faults);
        hints.push(...plan.hints);
        return { ok: !faults.length, faults, hints, sweep: swept, order: plan };
    }

    /** All of it for a person: size, weight, joints, screws, the bill, the steps, and what was found. */
    describe(options) {
        const c = this.check(options), b = this.bill(), solids = this.placed().map((p) => p.solid.bounds), size = [0, 1, 2].map((i) => Math.max(...solids.map((s) => s.max[i])) - Math.min(...solids.map((s) => s.min[i]))), out = [];
        out.push(`${this.name}: ${size.map(mm).join(' x ')} mm as it stands, ${b.mass.toFixed(2)} kg, ${b.count} parts, ${b.rows.length} different.`);
        const hold = this.ranges.size ? this.holding() : {};
        for (const [name, r] of this.ranges) { const h = hold[name]; out.push(`Joint '${name}': ${mm(r.min)} to ${mm(r.max)} ${this.coords.get(name).kind === 'turn' ? 'degrees' : 'mm'}${h ? `, holds up to ${h.unit === 'N' ? `${mm(Math.abs(h.effort))} N` : `${(Math.abs(h.effort) / 1000).toFixed(2)} N m`}` : ''}`); }
        for (const k of this.bolts) out.push(`${k.name}: ${k.places} x ${k.size}x${k.length} through ${k.parts.slice(0, k.parts.length - (k.into in { nut: 1, 'lock nut': 1 } ? 0 : 1)).join(', ')} ${k.into in { nut: 1, 'lock nut': 1 } ? `with a ${k.into}` : `into ${k.into}`}, ${k.hold ? `${(k.torque / 1000).toFixed(k.torque < 1000 ? 2 : 1)} N m, clamps with ${Math.round(k.clamp)} N each (${k.limit})` : k.limit}`);
        out.push('', b.text(), '', 'Steps:', ...c.order.steps.map((s) => `  ${s.number}. ${s.text}`));
        if (c.hints.length) out.push('', ...c.hints);
        out.push('', c.ok ? `Checked: nothing runs into anything at ${c.sweep.states + 1} places of its joints, the screws hold, and it goes together in this order.` : `To be put right:\n${c.faults.map((s) => `  - ${s}`).join('\n')}`);
        return out.join('\n');
    }

    /** Into a folder: the report, the bill as a table, the drawings, and all of it as STEP. The paths. */
    write(folder, { as = 'pdf', sheet = 'A3' } = {}) {
        const fs = require('fs'), base = `${folder}/${this.name.replace(/[^\w-]+/g, '-').toLowerCase()}`, out = [], text = (path, s) => { fs.writeFileSync(path, s); out.push(path); };
        fs.mkdirSync(folder, { recursive: true });
        text(`${base}.txt`, this.describe());
        text(`${base}-parts.csv`, this.bill().csv());
        out.push(this.drawing({ sheet }).write(`${base}.${as}`), this.exploded({ sheet }).write(`${base}-apart.${as}`));
        this.sheets({ sheet }).forEach((d, i) => out.push(d.write(`${base}-step-${String(i + 1).padStart(2, '0')}.${as}`)));
        if ([...this.parts.values()].every((p) => !p.solid || p.solid.exact)) out.push(bro.cad.write(`${base}.step`, this));
        return out;
    }
}

/** @param {string} [name] @returns {Assembly} */
export const assembly = (name) => new Assembly(name);
