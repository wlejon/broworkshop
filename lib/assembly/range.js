// lib/assembly/range.js — every joint taken through all of its range, alone and with the
// others: what runs into what and from where on, where the parts can go no further, and what
// each joint has to hold up.

import { dot, inverse, place, sub, within } from '../mechanism/pose.js';
import { Machine } from '../mechanism/machine.js';
import { freedom } from '../mechanism/solve.js';
import { wrenches } from '../mechanism/dynamics.js';
import { shared } from './touch.js';

const RAD = Math.PI / 180;
const mm = (v) => String(+v.toFixed(1));

/**
 * The assembly without its fasteners, which go along with what they are in: { core, riders:
 * [{ name, host, rel }] }. What is left to be solved is a tenth as large.
 */
export function coreOf(asm, ranged = new Map()) {
    const { poses } = asm.assemble().state, core = new Machine(asm.name), riders = [], rides = new Set();
    for (const p of asm.parts.values()) {
        if (!p.rides || rides.has(p.rides) || asm.loads.some((l) => l.part === p.name) || asm.springs.some((s) => s.a.part === p.name || s.b.part === p.name)) continue;
        if (asm.mates.filter((m) => m.a && (m.a.part === p.name || m.b.part === p.name)).length !== 1 || [...asm.coords.values()].some((c) => c.part === p.name || c.from === p.name)) continue;
        rides.add(p.name);
        riders.push({ name: p.name, host: p.rides, rel: within(inverse(poses[p.rides]), poses[p.name]) });
    }
    for (const p of asm.parts.values()) {
        if (rides.has(p.name)) continue;
        // It weighs what it has in it as well.
        const own = asm.massOf(p.name);
        let mass = own.mass, c = own.center.map((v) => v * own.mass);
        for (const r of riders) if (r.host === p.name) { const w = asm.massOf(r.name), at = place(r.rel, w.center); mass += w.mass; c = c.map((v, i) => v + at[i] * w.mass); }
        core.parts.set(p.name, { ...p, pose: poses[p.name], weight: { mass, center: mass ? c.map((v) => v / mass) : c, inertia: own.inertia } });
    }
    for (const m of asm.mates) {
        if (m.a) { if (!rides.has(m.a.part) && !rides.has(m.b.part)) core.mates.push({ ...m, a: { ...m.a }, b: { ...m.b } }); }
        // A drive of something that has no range stands still.
        else if (m.kind !== 'drive') core.mates.push(m);
        else if (!ranged.has(m.out.name)) core.mates.push({ ...m, law: () => 0, want: 0 });
    }
    core.coords = new Map(asm.coords);
    Object.assign(core, { springs: asm.springs, loads: asm.loads, gravity: asm.gravity });
    return { core, riders };
}

/** The joints with ranges, moved to where they are told to be. */
export class Walker {
    constructor(asm) {
        Object.assign(this, coreOf(asm, asm.ranges), { asm, joints: [], followers: [] });
        const { core } = this;
        core.assemble();
        let open = freedom(core, core.state);
        for (const [name, range] of asm.ranges) {
            const c = core.known(name), m = { kind: 'drive', name: `drive ${name}`, out: c, law: () => 0, want: 0 }, joint = { name, kind: c.kind, ...range, m, value: 0 };
            core.mates.push(m);
            const next = freedom(core, core.state);
            // One that others move already is looked at, and not moved.
            if (next.freedom < open.freedom) { open = next; this.joints.push(joint); } else { core.mates.pop(); this.followers.push(joint); }
        }
        if (open.freedom) throw new Error(`assembly '${asm.name}': ${open.free.join(', ')} can still move, in ${open.freedom} way${open.freedom > 1 ? 's' : ''} that ${open.freedom > 1 ? 'have' : 'has'} no range: hold ${open.free.length > 1 ? 'them' : 'it'}, or give turning or travel a min and a max`);
        this.reset();
    }
    reset() { this.state = this.core.start; for (const j of this.joints) j.value = 0; }
    get values() { return Object.fromEntries(this.joints.map((j) => [j.name, j.value])); }
    /** Goes straight to values of the joints, in degrees and mm. False when it is stopped on the way; then it is where it was stopped. */
    walk(to) {
        const from = this.joints.map((j) => j.value), aim = this.joints.map((j, i) => (to[j.name] === undefined ? from[i] : to[j.name]));
        this.joints.forEach((j, i) => { const k = j.kind === 'turn' ? RAD : 1; j.m.law = (t) => (t < -0.5 ? 0 : (from[i] + (aim[i] - from[i]) * t) * k); });
        this.core.began = -1;    // where all of them are at nothing
        const r = this.core.follow(this.state, 0, 1, 1e-5);
        this.state = r.state;
        this.joints.forEach((j, i) => { j.value = r.stuck ? from[i] + (aim[i] - from[i]) * r.at : aim[i]; });
        return !r.stuck;
    }
    /** Where every part is, the fasteners too. */
    get poses() { const out = { ...this.state.poses }; for (const r of this.riders) out[r.name] = within(out[r.host], r.rel); return out; }
    /** The value of a joint that follows others. */
    follow(j) { return this.state.values[j.name] / (j.kind === 'turn' ? RAD : 1); }

    /** The joints' values all over their ranges, each next to the one before, no more than `most`. */
    grid(most) {
        const n = this.joints.length, levels = Math.max(2, Math.min(7, Math.floor(most ** (1 / Math.max(1, n)) + 1e-9))), out = [];
        const at = new Array(n).fill(0), way = new Array(n).fill(1);
        for (let count = 0; count < Math.min(most, levels ** n); count++) {
            out.push(Object.fromEntries(this.joints.map((j, i) => [j.name, j.min + (j.max - j.min) * at[i] / (levels - 1)])));
            for (let i = 0; i < n; i++) { if (at[i] + way[i] >= 0 && at[i] + way[i] < levels) { at[i] += way[i]; break; } way[i] = -way[i]; }
        }
        return out;
    }
}

const unitOf = (j) => (j.kind === 'turn' ? '°' : ' mm');

/** See Assembly.sweep. */
export function sweep(asm, { steps = 24, most = 160, volume = 0.01, skip = [] } = {}) {
    const w = new Walker(asm), solids = [...asm.parts.values()].filter((p) => p.solid), left = (a, b) => asm.sharing(a.name, b.name) || skip.some((s) => (Array.isArray(s) ? s.includes(a.name) && s.includes(b.name) : s === a.name || s === b.name));
    const pairs = [];
    solids.forEach((a, i) => solids.slice(i + 1).forEach((b) => { if (!left(a, b)) pairs.push({ a, b, seen: new Map() }); }));
    // What two parts share depends on how they stand to each other alone.
    const look = (p, poses) => {
        const rel = within(inverse(poses[p.a.name]), poses[p.b.name]), s = rel.q[3] < 0 ? -1 : 1, key = rel.p.map((v) => Math.round(v * 1e4)).concat(rel.q.map((v) => Math.round(v * s * 1e6))).join();
        if (!p.seen.has(key)) p.seen.set(key, shared(p.a.solid, poses[p.a.name], p.b.solid, poses[p.b.name], { volume }));
        return p.seen.get(key);
    };
    const rest = [], clashes = [], stuck = [], past = [], found = new Map(), said = new Set();
    let states = 0;
    // Followers and pins in slots, which have ends of their own.
    const ends = () => {
        for (const j of w.followers) { const v = w.follow(j); if ((v < j.min - 1e-6 || v > j.max + 1e-6) && !said.has(j.name)) { said.add(j.name); past.push({ what: j.name, value: v, when: w.values, text: `'${j.name}' would go to ${mm(v)}${unitOf(j)}, and its range is ${mm(j.min)} to ${mm(j.max)}, ${whenOf(w)}` }); } }
        for (const s of asm.slots) {
            const A = w.state.poses[s.a], off = dot(sub(place(inverse(A), place(w.state.poses[s.b], s.pin)), s.middle), s.along);
            if (Math.abs(off) > s.half + 1e-6 && !said.has(s.name)) { said.add(s.name); past.push({ what: s.name, value: off, when: w.values, text: `the pin of '${s.b}' would leave its slot in '${s.a}' by ${mm(Math.abs(off) - s.half)} mm, ${whenOf(w)}` }); }
        }
    };
    const start = w.poses;
    for (const p of pairs) { const hit = look(p, start); if (hit) { p.dead = true; rest.push({ a: p.a.name, b: p.b.name, ...hit, text: `'${p.a.name}' and '${p.b.name}' are in one place where they stand: ${mm(hit.volume)} mm³, ${+hit.depth.toFixed(2)} mm thick, at ${hit.at.map(mm).join(', ')}` }); } }
    const alive = () => pairs.filter((p) => !p.dead);
    ends();
    for (const j of w.joints) for (const side of [j.min, j.max]) {
        if (Math.abs(side) < 1e-9) continue;
        const n = Math.max(2, Math.ceil(steps * Math.abs(side) / (j.max - j.min)));
        w.reset();
        for (let i = 1; i <= n; i++) {
            const before = j.value, there = side * i / n, ok = w.walk({ [j.name]: there }), poses = w.poses, here = j.value;
            states++;
            ends();
            for (const p of alive()) {
                const hit = look(p, poses), id = `${p.a.name}\n${p.b.name}\n${j.name}\n${side}`;
                if (!hit) continue;
                const old = found.get(id);
                if (old) { if (hit.volume > old.volume) Object.assign(old, hit); old.to = here; continue; }
                // Where between the last step and this one it begins.
                let a = before, b = here;
                const back = [w.state, here];
                for (let k = 0; k < 5; k++) { const mid = (a + b) / 2; if (w.walk({ [j.name]: mid }) && !look(p, w.poses)) a = mid; else b = mid; }
                [w.state, j.value] = back;
                const row = { a: p.a.name, b: p.b.name, joint: j.name, from: b, to: here, unit: unitOf(j), ...hit };
                found.set(id, row);
                clashes.push(row);
                p.alone = true;
            }
            if (!ok) { stuck.push({ joint: j.name, at: here, text: `'${j.name}' can go no further than ${mm(here)}${unitOf(j)}, and its range is to ${mm(side)}` }); break; }
        }
    }
    if (w.joints.length > 1) {
        w.reset();
        for (const to of w.grid(most)) {
            if (!w.walk(to)) { w.reset(); if (!w.walk(to)) { if (!said.has('stuck')) { said.add('stuck'); stuck.push({ when: to, text: `the joints cannot all go to ${whenOf(w, to)}` }); } w.reset(); continue; } }
            const poses = w.poses;
            states++;
            ends();
            for (const p of alive()) {
                if (p.alone) continue;
                const hit = look(p, poses);
                if (hit && (!p.both || hit.volume > p.both.volume)) { if (p.both) Object.assign(p.both, hit, { when: { ...w.values } }); else clashes.push(p.both = { a: p.a.name, b: p.b.name, ...hit, when: { ...w.values } }); }
            }
        }
    }
    for (const c of clashes) {
        const where = `${mm(c.volume)} mm³ at ${c.at.map(mm).join(', ')}`;
        c.text = c.joint ? `'${c.a}' runs into '${c.b}' when '${c.joint}' is past ${mm(c.from)}${c.unit}: ${where}` : `'${c.a}' runs into '${c.b}' ${whenOf(w, c.when)}: ${where}`;
    }
    const all = [rest, clashes, stuck, past].flat();
    return { ok: !all.length, rest, clashes, stuck, past, states, step: Object.fromEntries(w.joints.map((j) => [j.name, (j.max - j.min) / steps])), faults: all.map((r) => r.text) };
}
const whenOf = (w, values = w.values) => (w.joints.length ? `with ${w.joints.map((j) => `'${j.name}' at ${mm(values[j.name])}${unitOf(j)}`).join(', ')}` : 'as it stands');

/** See Assembly.holding. */
export function holding(asm, { steps = 12, most = 160 } = {}) {
    const w = new Walker(asm), out = {}, all = [];
    for (const j of w.joints) for (let i = 0; i <= steps; i++) all.push({ ...Object.fromEntries(w.joints.map((k) => [k.name, 0])), [j.name]: j.min + (j.max - j.min) * i / steps });
    if (w.joints.length > 1) all.push(...w.grid(most));
    const still = new Float64Array(w.core.columns);
    for (const to of all) {
        if (!w.walk(to)) { w.reset(); continue; }
        const { drives } = wrenches(w.core, { t: 0, state: w.state, x: still, rate: still });
        for (const j of w.joints) { const e = drives[j.name].effort, o = out[j.name]; if (!o || Math.abs(e) > Math.abs(o.effort)) out[j.name] = { effort: e, unit: j.kind === 'turn' ? 'N mm' : 'N', when: { ...w.values } }; }
    }
    return out;
}

/** The parts at values of the joints, as bro.cad and the CAD app take them. */
export function placedAt(asm, values = {}) {
    const w = new Walker(asm);
    if (!w.walk(values)) throw new RangeError(`assembly '${asm.name}': the parts stop ${whenOf(w)}`);
    return { poses: w.poses, values: w.values };
}
