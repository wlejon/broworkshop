// lib/assembly/bought.js — what is bought beside lib/mechanism's screws, nuts, washers and
// bearings: other heads, lock nuts, heat-set inserts, pins, rings, rod, bushes and knobs, and
// what materials weigh and hold. Each goes into Assembly.part as it is.

import { bearing as ballBearing, nut as hexNut, screw as plainScrew, SCREWS, screwLoad, washer as flatWasher } from '../mechanism/standard.js';

const need = (table, size, what) => { const r = table[size]; if (!r) throw new RangeError(`assembly.${what}: '${size}' is not one of ${Object.keys(table).join(', ')}`); return r; };
// A solid of one size is made once: a list counts it, and a STEP file has it, once.
const made = new Map();
const once = (key, make) => { if (!made.has(key)) made.set(key, make()); return made.get(key); };
// Outlines of [distance from the axis, height], turned about z.
const turned = (path, name) => bro.cad.revolve(path, { axis: 'y', plane: { origin: [0, 0, 0], normal: [0, -1, 0], x: [1, 0, 0] }, name });

/**
 * Materials: kg/m3; what they bear in shear before they give, in N/mm2, roughly; and how many
 * diameters deep a thread in them is to go.
 */
export const MATERIALS = {
    steel: { density: 7850, shear: 240, deep: 1 }, stainless: { density: 7900, shear: 300, deep: 1 }, 'cast iron': { density: 7200, shear: 160, deep: 1.25 },
    aluminium: { density: 2700, shear: 130, deep: 1.5 }, brass: { density: 8500, shear: 180, deep: 1.25 }, bronze: { density: 8800, shear: 180, deep: 1.25 },
    PLA: { density: 1240, shear: 30, deep: 2.5, soft: true }, PETG: { density: 1270, shear: 26, deep: 2.5, soft: true }, ABS: { density: 1040, shear: 24, deep: 2.5, soft: true },
    nylon: { density: 1140, shear: 35, deep: 2.5, soft: true }, POM: { density: 1410, shear: 40, deep: 2, soft: true },
    oak: { density: 700, shear: 9, deep: 3, soft: true }, pine: { density: 510, shear: 6, deep: 3, soft: true }, 'birch plywood': { density: 680, shear: 9, deep: 3, soft: true },
    rubber: { density: 1200, shear: 5, deep: 3, soft: true },
};
export const material = (name) => need(MATERIALS, name, 'material');

// ── Screws and nuts ─────────────────────────────────────────────────────────

/** Heads beside cap and hexagon: button (ISO 7380) [diameter, height, key]; countersunk (ISO 10642) [diameter, to a sharp edge, key]; set screws (ISO 4026) their key. */
export const HEADS = {
    button: { M3: [5.7, 1.65, 2], M4: [7.6, 2.2, 2.5], M5: [9.5, 2.75, 3], M6: [10.5, 3.3, 4], M8: [14, 4.4, 5], M10: [17.5, 5.5, 6], M12: [21, 6.6, 8] },
    countersunk: { M3: [5.54, 6.72, 2], M4: [7.53, 8.96, 2.5], M5: [9.43, 11.2, 3], M6: [11.34, 13.44, 4], M8: [15.24, 17.92, 5], M10: [19.22, 22.4, 6], M12: [23.12, 26.88, 8] },
    set: { M3: 1.5, M4: 2, M5: 2.5, M6: 3, M8: 4, M10: 5, M12: 6 },
};
/** The lengths screws are sold in. */
export const LENGTHS = [4, 5, 6, 8, 10, 12, 16, 20, 25, 30, 35, 40, 45, 50, 55, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 180, 200];

/**
 * A head's numbers: { diameter, height (above what it lies on; 0 countersunk), drive: { hex } for a
 * key or { across } for a spanner }.
 */
export function headOf(size, head) {
    const s = need(SCREWS, size, 'headOf');
    if (head === 'cap') return { diameter: s.cap[0], height: s.cap[1], drive: { hex: s.cap[2] } };
    if (head === 'hex') return { diameter: s.hex[0] / Math.cos(Math.PI / 6), height: s.hex[1], drive: { across: s.hex[0] } };
    const h = need(need(HEADS, head, 'headOf'), size, 'headOf');
    if (head === 'set') return { diameter: s.d, height: 0, drive: { hex: h } };
    return { diameter: h[0], height: head === 'button' ? h[1] : 0, sharp: head === 'countersunk' ? h[1] : undefined, drive: { hex: h[2] } };
}

/**
 * A screw, its shank below z = 0 and its head above, `length` as it is sold: a countersunk
 * head and a set screw are below z = 0 and within the length. `head`: 'cap', 'hex',
 * 'button', 'countersunk' or 'set'.
 */
export function screw(size, length, { head = 'cap', grade = head === 'cap' || head === 'hex' ? '8.8' : '10.9' } = {}) {
    const h = headOf(size, head), s = SCREWS[size], r = s.d / 2, { cad } = bro, extra = { bought: true, what: 'screw', drive: h.drive, headHeight: h.height };
    if (head === 'cap' || head === 'hex') return { ...once(`${head} ${size} ${length} ${grade}`, () => plainScrew(size, length, { head, grade })), ...extra };
    const key = h.drive.hex, low = head === 'countersunk' ? (h.sharp - s.d) / 2 : 0;
    if (!(length > low + s.pitch)) throw new RangeError(`assembly.screw: ${size}x${length} is all head`);
    const solid = once(`${head} ${size} ${length}`, () => {
        let body;
        if (head === 'button') {
            // The dome as a rim and a cone, level in the middle.
            const k = h.height;
            const p = cad.path([0, -length]).line([r, -length], 'end').line([r, 0], 'shank').line([h.diameter / 2, 0], 'under').line([h.diameter / 2, k * 0.35], 'rim').line([key * 0.8, k], 'head').line([0, k], 'top').close();
            body = turned(p, 'screw').subtract(cad.extrude(cad.regular(6, key), k, { offset: k * 0.35, name: 'socket' }));
        } else if (head === 'countersunk') {
            const rim = (h.sharp - h.diameter) / 2;
            const p = cad.path([0, -length]).line([r, -length], 'end').line([r, -low], 'shank').line([h.diameter / 2, -rim], 'cone').line([h.diameter / 2, 0], 'rim').line([0, 0], 'top').close();
            body = turned(p, 'screw').subtract(cad.extrude(cad.regular(6, key), low + 1, { offset: -low * 0.6, name: 'socket' }));
        } else body = cad.cylinder(r, length, { at: [0, 0, -length], name: 'shank' }).subtract(cad.extrude(cad.regular(6, key), length, { offset: -Math.min(length * 0.5, s.d * 0.6), name: 'socket' }));
        return body.thread({ type: 'cylinder', radius: r }, { size, from: '-z', length: Math.min(length - low, 2 * s.d + 12), name: size });
    });
    const norm = { button: 'ISO 7380', countersunk: 'ISO 10642', set: 'ISO 4026' }[head];
    return { solid, size, length, head, grade, ...screwLoad(size, { grade }), note: `${size}x${length} ${norm} ${grade}`, options: { density: 7850 }, ...extra };
}

export const nut = (size) => ({ ...once(`nut ${size}`, () => hexNut(size)), bought: true, what: 'nut', drive: { across: need(SCREWS, size, 'nut').hex[0] } });
export const washer = (size) => ({ ...once(`washer ${size}`, () => flatWasher(size)), bought: true, what: 'washer' });
export const bearing = (size) => ({ ...once(`bearing ${size}`, () => ballBearing(size)), bought: true, what: 'bearing' });

const LOCK = { M3: 4, M4: 5, M5: 5, M6: 6, M8: 8, M10: 10, M12: 12, M16: 16, M20: 20 };
/** A nut with a nylon ring that does not shake loose, on z = 0: what a joint that is to turn is held by. */
export function lockNut(size) {
    const height = need(LOCK, size, 'lockNut'), across = SCREWS[size].hex[0], { cad } = bro;
    return { solid: once(`lock nut ${size}`, () => cad.extrude(cad.regular(6, across), height * 0.7, { name: 'nut' }).add(cad.cylinder(across * 0.45, height, { name: 'ring' })).hole({ on: { origin: [0, 0, height], normal: '+z' }, thread: size, name: 'thread' })), size, height, note: `${size} ISO 10511`, options: { density: 7850 }, bought: true, what: 'lock nut', drive: { across } };
}

/** Brass inserts melted into printed parts: [outside, length, the hole, the least wall round it], as the usual makers have them. */
export const INSERTS = { M3: [4.6, 5.7, 4, 1.6], M4: [6.3, 8.1, 5.6, 2.1], M5: [7.1, 9.5, 6.4, 2.6], M6: [8.7, 12.7, 8, 3.3], M8: [10.1, 12.7, 9.6, 4.5] };
/** One with its upper end at z = 0 and the rest below. */
export function insert(size) {
    const [outside, length, hole, wall] = need(INSERTS, size, 'insert'), { cad } = bro;
    return { solid: once(`insert ${size}`, () => cad.cylinder(outside / 2, length, { at: [0, 0, -length], name: 'insert' }).hole({ on: 'insert:top', thread: size, name: 'thread' })), size, length, hole, wall, outside, note: `heat-set insert ${size}x${length}`, options: { density: 8500 }, bought: true, what: 'insert', material: 'brass' };
}

/** Threaded rod (DIN 976) up from z = 0. */
export function rod(size, length, { left = false } = {}) {
    const { cad } = bro, s = need(SCREWS, size, 'rod');
    return { solid: once(`rod ${size} ${length} ${left}`, () => cad.cylinder(s.d / 2, length, { name: 'rod' }).thread('rod:side', { size, left, name: size })), size, length, note: `threaded rod ${size}, ${length} long${left ? ', left-handed' : ''}`, options: { density: 7850 }, bought: true, what: 'rod', stock: { name: `threaded rod ${size} DIN 976`, length, bar: 1000 } };
}

// ── Pins, rings, bushes, knobs ──────────────────────────────────────────────

/** A hardened dowel pin (ISO 8734) up from z = 0, its ends broken. */
export function pin(diameter, length) {
    const { cad } = bro, c = Math.min(0.8, diameter * 0.12), r = diameter / 2;
    return { solid: once(`pin ${diameter} ${length}`, () => turned(cad.path([0, 0]).line([r - c, 0], 'bottom').line([r, c], 'chamfer').line([r, length - c], 'round').line([r - c, length], 'chamfer').line([0, length], 'top').close(), 'pin')), diameter, length, note: `pin ${diameter}x${length} ISO 8734`, options: { density: 7850 }, bought: true, what: 'pin' };
}

/** Rings for shafts (DIN 471): the groove's diameter and width, the ring's thickness and how wide it is. */
export const RINGS = { 6: [5.7, 0.8, 0.7, 1.3], 8: [7.6, 0.9, 0.8, 1.5], 10: [9.6, 1.1, 1, 1.8], 12: [11.5, 1.1, 1, 1.8], 15: [14.3, 1.1, 1, 2.2], 17: [16.2, 1.1, 1, 2.3], 20: [19, 1.3, 1.2, 2.6], 25: [23.9, 1.3, 1.2, 3], 30: [28.6, 1.6, 1.5, 3.5], 35: [33, 1.6, 1.5, 3.9], 40: [37.5, 1.85, 1.75, 4.4] };
/** A retaining ring for a shaft, on z = 0; `groove` is what to cut for it: { diameter, width }. */
export function ring(shaft) {
    const [d, width, thick, wide] = need(RINGS, shaft, 'ring'), { cad } = bro, a = d / 2, b = a + wide;
    const solid = once(`ring ${shaft}`, () => cad.extrude(cad.circle(b).with(cad.circle(a)), thick, { name: 'ring' }).subtract(cad.box(b * 2, a * 0.9, thick + 2, { at: [b, 0, -1], name: 'gap' })));
    return { solid, groove: { diameter: d, width }, thick, outside: 2 * b, note: `retaining ring ${shaft} DIN 471`, options: { density: 7850 }, bought: true, what: 'ring' };
}

/** A plain bush up from z = 0, of 'bronze' or 'POM'; with `flange` [diameter, thickness] that lies on z = 0 and the bush goes on down. */
export function bush(bore, outside, length, { flange = null, of = 'bronze' } = {}) {
    const { cad } = bro, r = bore / 2, R = outside / 2, words = `bush ${bore}x${outside}x${length}${flange ? `, flange ${flange[0]}x${flange[1]}` : ''}`;
    if (!(R > r)) throw new RangeError(`assembly.bush: ${bore} inside and ${outside} outside`);
    const tube = (a, b, z, h, name) => cad.extrude(cad.circle(b).with(cad.circle(a).named('bore')), h, { offset: z, name });
    return { solid: once(`${words} ${of}`, () => (flange ? turned(cad.path([r, -length]).line([R, -length], 'end').line([R, 0], 'side').line([flange[0] / 2, 0], 'under').line([flange[0] / 2, flange[1]], 'rim').line([r, flange[1]], 'top').line([r, -length], 'bore').close(), 'bush') : tube(r, R, 0, length, 'bush'))), bore, outside, length, note: `${words} ${of}`, options: { density: material(of).density }, bought: true, what: 'bush', material: of };
}

/** A tube cut to a length, up from z = 0, to keep two things apart. */
export function spacer(inside, outside, length, { of = 'aluminium' } = {}) {
    const { cad } = bro;
    return { solid: once(`spacer ${inside} ${outside} ${length}`, () => cad.extrude(cad.circle(outside / 2).with(cad.circle(inside / 2).named('bore')), length, { name: 'spacer' })), inside, outside, length, note: `spacer ${inside}x${outside}x${length} ${of}`, options: { density: material(of).density }, bought: true, what: 'spacer', material: of };
}

/** A knob turned by hand on a screw's end or a rod, on z = 0, its thread right through. */
export function knob(size, diameter = 25, height = Math.round(diameter * 0.55)) {
    const { cad } = bro, R = diameter / 2, s = need(SCREWS, size, 'knob');
    if (!(R > s.d * 1.2)) throw new RangeError(`assembly.knob: ${diameter} mm is too small for ${size}`);
    const solid = once(`knob ${size} ${diameter} ${height}`, () => {
        const grip = cad.cylinder(R, height, { name: 'knob' }), bite = Array.from({ length: 6 }, (_, i) => { const a = Math.PI * i / 3; return cad.cylinder(R * 0.32, height + 2, { at: [R * 1.18 * Math.cos(a), R * 1.18 * Math.sin(a), -1], name: 'grip' }); });
        return grip.subtract(...bite).hole({ on: 'knob:top', thread: size, name: 'thread' });
    });
    return { solid, size, height, diameter, note: `knob ${diameter} ${size}`, options: { density: 1300 }, bought: true, what: 'knob', drive: { hand: diameter } };
}
