// lib/assembly/bolts.js — parts screwed together: the holes made in them, the screw as long as
// it has to be, washers, nut, thread or insert, and what the joint then holds.

import { add, between, mul, place, turn } from '../mechanism/pose.js';
import { SCREWS, screwLoad } from '../mechanism/standard.js';
import { headOf, insert, INSERTS, LENGTHS, lockNut, material, nut, screw, washer } from './bought.js';
import { through } from './touch.js';

const mm = (v) => String(+v.toFixed(1));
/** Clearance holes, medium (ISO 273). */
const CLEAR = { M3: 3.4, M4: 4.5, M5: 5.5, M6: 6.6, M8: 9, M10: 11, M12: 13.5, M16: 17.5, M20: 22 };

// The stretch of a part that a screw goes through next, after `from`, and whether its hole is there already.
function wall(part, at, way, size, from) {
    for (const r of [CLEAR[size] / 2 + 0.25, CLEAR[size] / 2 + 1.5, SCREWS[size].cap[0] / 2]) {
        const all = through(part.solid, part.pose, at, way, r), i = all.findIndex((s) => s.to > from + 0.05);
        if (i >= 0) return { ...all[i], drilled: all[i].full < 0.6, room: i + 1 < all.length ? all[i + 1].from - all[i].to : Infinity };
    }
    return null;
}
// A hole down into a part from where the screw comes to it.
function drill(part, at, way, wallAt, options) {
    const inv = (v) => turn([-part.pose.q[0], -part.pose.q[1], -part.pose.q[2], part.pose.q[3]], v), p = add(at, way, wallAt.from);
    part.solid = part.solid.hole({ on: { origin: inv(add(p, part.pose.p, -1)), normal: inv(mul(way, -1)) }, ...options });
    delete part.weight;
}

/** See Assembly.bolt. */
export function bolt(asm, name, spec) {
    const o = { head: 'cap', hold: true, sunk: false, insert: false, ...spec }, { size, head, into = 'nut' } = o, s = SCREWS[size], faults = [];
    if (!s) throw new RangeError(`assembly.bolt: '${size}' is not one of ${Object.keys(SCREWS).join(', ')}`);
    if (asm.bolts.some((b) => b.name === name)) throw new RangeError(`assembly.bolt: there is a bolt '${name}' already`);
    if (!Array.isArray(o.on)) throw new TypeError("assembly.bolt: 'on' is [part, face], where the head lies");
    if (o.sunk && head === 'hex') throw new RangeError('assembly.bolt: a hexagon head that is sunk leaves no room for a spanner; take a cap head');
    asm.stand();
    const h = headOf(size, head), [top, pick] = o.on, first = asm.get(top), names = o.through || [top], tapped = into !== 'nut' && into !== 'lock nut' ? asm.get(into) : null;
    if (names[0] !== top) throw new RangeError(`assembly.bolt: '${name}' lies on '${top}', so that is the first it goes through`);
    if (names.includes(into)) throw new RangeError(`assembly.bolt: '${name}' goes through '${into}' or into it, not both`);
    const face = pick && typeof pick === 'object' && pick.origin && pick.normal && !pick.tags ? pick : first.solid.face(pick), p = bro.cad.plane(face);
    const at = !o.at ? [[0, 0]] : Array.isArray(o.at[0]) ? o.at : [o.at], out = turn(first.pose.q, p.normal), way = mul(out, -1);
    const flat = head === 'countersunk', washers = o.washer !== undefined ? !!o.washer : !flat && !o.sunk && head !== 'set', hw = washers ? s.washer[2] : 0;
    const bore = { diameter: CLEAR[size], flat: true }, record = { name, size, head, grade: null, into, parts: [...names, ...(tapped ? [into] : [])], places: at.length, sets: [], length: 0, grip: 0, engaged: 0, faults };
    const label = (what, i) => (at.length > 1 ? `${name} ${what} ${i + 1}` : `${name} ${what}`);
    const put = (part, what, origin, zAxis, host, more) => {
        asm.part(part, what, { at: origin, rotate: turnOf(between([0, 0, 1], zAxis)), group: name, ...more }).lock(host, part, { name: `lock ${part}` });
        Object.assign(asm.get(part), { rides: host, bolt: name });
    };

    at.forEach(([u, v], i) => {
        const O = place(first.pose, add(add(p.origin, p.x, u), p.y, v)), where = at.length > 1 ? `, screw ${i + 1}` : '';
        // Through all that is clamped, one after another.
        let cursor = 0;
        const holes = names.map((n, k) => {
            const w = wall(asm.get(n), O, way, size, k ? cursor : -0.5);
            if (!w) throw new RangeError(`assembly.bolt: '${name}'${where} does not go through '${n}'`);
            if (Math.abs(w.from - cursor) > 0.15 && !(k === 0 && w.drilled)) faults.push(`'${name}'${where}: ${mm(w.from - cursor)} mm of air before '${n}', which the screw would bend together`);
            cursor = w.to;
            return w;
        });
        const grip = cursor, sink = o.sunk ? h.height + 0.4 : 0, seat = sink - hw;
        if (o.sunk && holes[0].to - sink < 0.35 * s.d) faults.push(`'${name}'${where}: ${mm(holes[0].to - sink)} mm of '${top}' are left under the sunk head; ${mm(0.35 * s.d)} are wanted`);
        if (flat && holes[0].to < h.sharp / 2 - s.d / 2) faults.push(`'${name}'${where}: '${top}' is thinner than the countersunk head is deep`);
        holes.forEach((w, k) => {
            if (w.drilled) return;
            const shape = k ? {} : o.sunk ? { counterbore: { diameter: h.diameter + 1, depth: sink } } : flat ? { countersink: { diameter: h.sharp + 0.3, angle: 90 } } : {};
            drill(asm.get(names[k]), O, way, w, { ...bore, ...shape, depth: w.to - w.from + Math.min(0.5, w.room / 2), name });
        });

        // How far its end has to go, and how far it may.
        let least, most = Infinity, want = 0, brass = null, hollow = null;
        if (tapped) {
            const w = wall(tapped, O, way, size, grip);
            if (!w) throw new RangeError(`assembly.bolt: '${name}'${where} does not reach '${into}'`);
            if (Math.abs(w.from - grip) > 0.15) faults.push(`'${name}'${where}: ${mm(w.from - grip)} mm of air before '${into}'`);
            const depth = w.to - w.from;
            hollow = w;
            if (o.insert) {
                brass = insert(size);
                want = brass.length;
                if (depth < brass.length + 0.8) faults.push(`'${name}'${where}: '${into}' is ${mm(depth)} mm deep, and an insert for ${size} needs ${mm(brass.length + 0.8)}`);
                most = w.from + Math.max(brass.length, depth - 1);
                least = w.from + Math.min(want, 0.9 * brass.length);
            } else {
                want = (o.engage || material(tapped.material || 'steel').deep) * s.d;
                // Through where little would be left of it, else blind with room for the tap's end.
                const open = depth - (want + 4 * s.pitch) < 0.5 * s.d;
                most = w.from + (open ? depth + 2 * s.d : depth - 0.8);
                least = w.from + Math.min(want, depth);
                hollow = { ...w, open };
                if (depth < 0.99 * want && !w.drilled) faults.push(`'${name}'${where}: ${mm(depth)} mm of thread in '${into}', which is ${tapped.material || 'steel'}; ${mm(want)} are wanted: a thicker place, a nut${tapped.material && material(tapped.material).soft ? ', or insert: true' : ''}`);
            }
        } else {
            want = into === 'nut' ? s.hex[2] : lockNut(size).height;
            least = grip + (o.washer === false ? 0 : s.washer[2]) + want + s.pitch;
        }
        const length = o.length || LENGTHS.find((l) => l + seat >= least - 1e-6);
        if (!length) throw new RangeError(`assembly.bolt: '${name}'${where} would be over ${LENGTHS[LENGTHS.length - 1]} mm long; a threaded rod does that`);
        const fits = LENGTHS.filter((l) => l + seat <= most + 1e-6).pop(), long = !o.length && length + seat > most + 1e-6 && fits ? fits : length, end = long + seat;
        if (end > most + 1e-6) faults.push(`'${name}'${where}: a ${size}x${long} meets the ground of '${into}' before it holds; ${mm(end - most)} mm less`);
        const engaged = tapped ? Math.max(0, Math.min(end, brass ? hollow.from + brass.length : hollow.to) - hollow.from) : Math.min(want, Math.max(0, end - (least - want - s.pitch)));
        if (engaged < 0.8 * Math.min(want, tapped && !brass ? hollow.to - hollow.from : want)) faults.push(`'${name}'${where}: a ${size}x${long} has ${mm(engaged)} mm in the thread, and ${mm(want)} are wanted`);

        const bolted = screw(size, long, { head, ...(o.grade ? { grade: o.grade } : {}) }), mine = label('screw', i);
        if (washers) put(label('washer', i), washer(size), add(O, way, sink), out, top);
        put(mine, bolted, add(O, way, seat), out, top);
        const set = { screw: mine, ...(washers ? { washer: label('washer', i) } : {}) };
        record.sets.push(set);
        record.grade = bolted.grade;
        if (tapped) {
            const depth = hollow.to - hollow.from;
            if (brass) {
                if (!hollow.drilled) drill(tapped, O, way, hollow, { diameter: brass.hole, depth: Math.min(depth - 0.6, Math.max(brass.length + 1, end - hollow.from + 1)), flat: true, name });
                put(set.insert = label('insert', i), brass, add(O, way, hollow.from), out, into);
                asm.shares(label('insert', i), into).shares(label('insert', i), mine);
            } else {
                if (!hollow.drilled) drill(tapped, O, way, hollow, { thread: size, depth: hollow.open ? depth + Math.min(0.5, hollow.room / 2) : Math.min(depth - 0.4, Math.max(want, engaged) + 4 * s.pitch), flat: hollow.open, name });
                asm.shares(mine, into);
            }
        } else {
            const last = names[names.length - 1], under = o.washer === false ? 0 : s.washer[2];
            if (under) put(set.under = label('nut washer', i), washer(size), add(O, way, grip), way, last);
            put(set.nut = label('nut', i), into === 'nut' ? nut(size) : lockNut(size), add(O, way, grip + under), way, last);
            asm.shares(label('nut', i), mine);
        }
        Object.assign(record, { length: Math.max(record.length, long), grip: Math.max(record.grip, grip - sink), engaged: i ? Math.min(record.engaged, engaged) : engaged });
    });

    // What it can be tightened to: the screw's own strength, or the thread's it is in.
    const load = screwLoad(size, { grade: record.grade }), soft = tapped ? material(tapped.material || 'steel').shear : Infinity;
    const thread = !tapped ? Infinity : o.insert ? soft * Math.PI * INSERTS[size][0] * INSERTS[size][1] * 0.5 : Math.min(soft, 240) * Math.PI * s.d * record.engaged * 0.6;
    // A countersunk or a button head bears less, as its socket is smaller.
    const own = load.preload * (head === 'button' || flat ? 0.6 : head === 'set' ? 0.4 : 1), preload = o.hold === false ? 0 : Math.min(own, 0.6 * thread);
    record.clamp = preload;
    record.torque = 0.2 * preload * s.d;
    record.drive = h.drive;
    record.axis = way;
    record.hold = o.hold;
    record.limit = o.hold === false ? 'left so that the parts turn' : 0.6 * thread < own ? `what the thread in '${into}' bears` : 'what the screw bears';
    asm.bolts.push(record);
    if (o.hold) asm.tied(record.parts);
    return record;
}

// [axis, degrees] of a turn, as Machine.part takes it.
function turnOf(q) {
    const l = Math.hypot(q[0], q[1], q[2]);
    return l < 1e-12 ? undefined : [[q[0] / l, q[1] / l, q[2] / l], 2 * Math.atan2(l, q[3]) * 180 / Math.PI];
}
