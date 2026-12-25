// lib/mechanism/sheets.js — a machine taken apart: how far each part is drawn from its
// place, and that as pictures to put it together by.

import { add, dot, len, mul, place, sub, turn } from './pose.js';
import { solidAt } from './machine.js';

// The box of a part where it is.
function boxOf(solid, pose, shift = [0, 0, 0]) {
    const { min, max } = solid.bounds, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let c = 0; c < 8; c++) {
        const p = add(place(pose, [c & 1 ? max[0] : min[0], c & 2 ? max[1] : min[1], c & 4 ? max[2] : min[2]]), shift);
        for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); }
    }
    return { lo, hi, mid: lo.map((v, i) => (v + hi[i]) / 2) };
}
const main = (v) => { const i = v.reduce((b, c, k) => (Math.abs(c) > Math.abs(v[b]) ? k : b), 0); return [0, 1, 2].map((k) => (k === i ? Math.sign(v[i]) || 1 : 0)); };

/**
 * How far each part goes from its place for a picture of the machine taken apart:
 * { part: [x, y, z] }. Parts go in the order they were added, each along the direction that
 * it is mated by, away from what is there, until it is clear by `gap` (10). `ways` gives a
 * part a direction of its own, or null to leave it where it is; `still` are left where they are.
 */
export function explode(machine, { gap = 10, ways = {}, still = [] } = {}) {
    const { poses } = machine.assemble().state, parts = [...machine.parts.values()].filter((p) => p.solid), out = {}, placed = [];
    for (const p of parts) {
        const own = boxOf(p.solid, poses[p.name]);
        let way = ways[p.name], shift = [0, 0, 0];
        const mates = machine.mates.filter((m) => m.a && m.a.dir && ((m.a.part === p.name && out[m.b.part]) || (m.b.part === p.name && out[m.a.part])));
        // A part goes along with what it sits on.
        const base = mates.length ? out[mates[0].a.part === p.name ? mates[0].b.part : mates[0].a.part] : [0, 0, 0];
        if (placed.length && way !== null && !still.includes(p.name)) {
            if (!way) {
                const other = mates.length ? placed.find((b) => b.name === (mates[0].a.part === p.name ? mates[0].b.part : mates[0].a.part)) : null, from = sub(own.mid, other ? other.home : placed[0].home);
                way = mates.length ? turn(poses[mates[0].a.part].q, mates[0].a.dir) : main(from);
                // To the side it is on already; in the middle, upward.
                const side = dot(from, way);
                // Of two faces that touch, the other part's looks to where this one came from, wherever its middle is: a screw's is below its head.
                const m = mates[0], touch = m && m.kind === 'coincident' && !m.flip;
                if (touch ? m.a.part === p.name : side < -1e-6 || (Math.abs(side) <= 1e-6 && way[2] < -0.5)) way = mul(way, -1);
            }
            way = bro.cad.direction(way);
            shift = base;
            // Past everything there that is in its way, one after another.
            for (let round = 0; round <= placed.length; round++) {
                let more = 0;
                const lo = add(own.lo, shift), hi = add(own.hi, shift);
                for (const b of placed) {
                    if ([0, 1, 2].some((i) => lo[i] >= b.hi[i] + gap * 0.99 || hi[i] <= b.lo[i] - gap * 0.99)) continue;
                    // How far along the way until one of the three directions is clear.
                    const clear = Math.min(...[0, 1, 2].map((i) => (way[i] > 1e-6 ? (b.hi[i] + gap - lo[i]) / way[i] : way[i] < -1e-6 ? (b.lo[i] - gap - hi[i]) / way[i] : Infinity)));
                    more = Math.max(more, clear);
                }
                if (!(more > 1e-9)) break;
                shift = add(shift, way, more);
            }
        }
        out[p.name] = shift;
        placed.push({ name: p.name, home: own.mid, lo: add(own.lo, shift), hi: add(own.hi, shift) });
    }
    return out;
}

/** The parts moved so: [{ name, solid, color }], `share` of the way (1). */
export function apart(machine, shifts = explode(machine), { share = 1, only = null } = {}) {
    const { poses } = machine.assemble().state;
    return [...machine.parts.values()].filter((p) => p.solid && (!only || only.includes(p.name))).map((p) => ({ name: p.name, color: p.color, solid: solidAt(p.solid, { q: poses[p.name].q, p: add(poses[p.name].p, shifts[p.name] || [0, 0, 0], share) }) }));
}

/** What a machine is made of: [{ item, count, names, note, mass (kg, of one) }], parts of one solid or one note counted together. */
export function partsList(machine) {
    const out = [];
    for (const p of machine.parts.values()) {
        if (!p.solid) continue;
        const old = out.find((r) => r.solid === p.solid || (p.note && r.note === p.note));
        if (old) { old.count++; old.names.push(p.name); } else out.push({ item: out.length + 1, count: 1, names: [p.name], note: p.note, solid: p.solid, mass: machine.massOf(p.name).mass });
    }
    return out.map(({ solid, ...r }) => r);
}

// One slanted view on a sheet, as large as there is room for, with numbers beside it and the list.
function sheet(machine, solids, shifts, numbered, { size = 'A3', name, view = 'iso', list, words = '' }) {
    const { cad } = bro, d = cad.drawing(solids.length > 1 ? cad.union(...solids.map((s) => s.solid)) : solids[0].solid, { sheet: size, title: { name }, scale: 1 });
    const v = d.view(view, { scale: 1, hidden: false }), [w, h] = d.size, room = [w - 190, h - 95];
    const fit = Math.min(room[0] / v.size[0], room[1] / v.size[1]), steps = [50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01];
    v.scale = d.scale = steps.find((s) => s <= fit) || fit;
    v.at = [25 + room[0] / 2, 25 + room[1] / 2];
    // Numbers stand in a column on the side that their part is nearer to, from the top down.
    const { poses } = machine.assemble().state, half = [v.size[0] / 2 + 14, v.size[1] / 2];
    const marks = numbered.map((n) => { const p = machine.get(n), at = add(boxOf(p.solid, poses[n]).mid, shifts[n] || [0, 0, 0]), row = list.find((r) => r.names.includes(n)); return { n, row, at: nearest(p.solid, poses[n], shifts[n] || [0, 0, 0], at), on: v.place(at) }; });
    for (const side of [-1, 1]) {
        const mine = marks.filter((m) => (m.on[0] < v.at[0] ? -1 : 1) === side).sort((a, b) => a.on[1] - b.on[1]), step = Math.max(8, Math.min(20, 2 * half[1] / Math.max(1, mine.length)));
        mine.forEach((m, i) => d.leader(v, m.at, String(m.row.item), { to: [v.at[0] + side * half[0], v.at[1] + (i - (mine.length - 1) / 2) * step] }));
    }
    const rows = list.filter((r) => r.names.some((n) => numbered.includes(n)));
    rows.forEach((r, i) => d.note(`${r.item}   ${r.count > 1 ? `${r.names.filter((n) => numbered.includes(n)).length}x ` : ''}${r.names[0]}${r.note && r.note !== r.names[0] ? `, ${r.note}` : ''}`, [w - 125, 25 + i * 6]));
    if (words) d.note(words, [25, h - 55]);
    return d;
}
// A place on the part near its middle, for the end of a line: the middle itself may be a hole.
function nearest(solid, pose, shift, middle) {
    let best = null, far = Infinity;
    for (const e of solid.edges()) { const at = add(place(pose, e.mid), shift), l = len(sub(at, middle)); if (l < far) { far = l; best = at; } }
    return best || middle;
}

/** The machine taken apart on one sheet, every part numbered as in the list beside it: a CadDrawing. */
export function explodedView(machine, { sheet: size = 'A3', view, shifts = explode(machine), title = machine.name } = {}) {
    const list = partsList(machine);
    return sheet(machine, apart(machine, shifts), shifts, list.map((r) => r.names[0]), { size, view, name: title, list });
}

/**
 * How it is put together: a sheet for each step, with what is there already in its place and
 * what comes now drawn off, on its way in. `steps` is a list of { parts, text }, or parts
 * that were given the same `group` come together, in the order they were added.
 */
export function assemblySteps(machine, { steps, sheet: size = 'A3', view, gap = 10, ways = {}, title = machine.name } = {}) {
    const list = partsList(machine), all = [...machine.parts.values()].filter((p) => p.solid);
    if (!steps) {
        steps = [];
        for (const p of all) { const last = p.group && steps.find((s) => s.group === p.group); if (last) last.parts.push(p.name); else steps.push({ group: p.group, parts: [p.name] }); }
        // The first part alone is no step.
        if (steps.length > 1) steps.splice(0, 2, { ...steps[1], parts: [...steps[0].parts, ...steps[1].parts] });
    }
    const named = new Set(steps.flatMap((s) => s.parts)), without = all.filter((p) => !named.has(p.name));
    if (without.length) throw new RangeError(`mechanism.assemblySteps: no step has ${without.map((p) => p.name).join(', ')}`);
    const there = [];
    return steps.map((s, i) => {
        const now = s.parts, only = [...there, ...now];
        const still = [...there, ...(i ? [] : now.slice(0, 1))], shifts = explode({ assemble: () => machine.assemble(), parts: new Map(only.map((n) => [n, machine.get(n)])), mates: machine.mates.filter((m) => m.a && only.includes(m.a.part) && only.includes(m.b.part)) }, { gap, ways, still });
        there.push(...now);
        return sheet(machine, apart(machine, shifts, { only }), shifts, now, { size, view, name: `${title}, step ${i + 1} of ${steps.length}`, list, words: s.text || s.group || '' });
    });
}
