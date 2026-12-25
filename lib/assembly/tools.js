// lib/assembly/tools.js — hex keys, drivers, spanners, sockets and fingers as the room they
// take while they turn, each standing on a fastener whose axis is z.

// Hex keys (ISO 2936): the short leg and the long one.
const KEYS = { 1.5: [14, 45], 2: [16, 50], 2.5: [18, 56], 3: [20, 63], 4: [25, 70], 5: [28, 80], 6: [32, 90], 8: [36, 100], 10: [40, 112], 12: [45, 125], 14: [56, 140], 17: [63, 160] };
const TURN = 60;    // degrees that a key or a spanner needs, to be set on anew six times a turn

// A piece of a disc from the axis out, `at` degrees round.
function sweepOf(radius, at, z, thick) {
    const a = (at - TURN / 2) * Math.PI / 180, b = (at + TURN / 2) * Math.PI / 180, p = (t) => [radius * Math.cos(t), radius * Math.sin(t)];
    return bro.cad.extrude(bro.cad.path([0, 0]).line(p(a)).arc(p(b), { center: [0, 0] }).close(), thick, { offset: z });
}
const made = new Map();
const once = (key, make) => { if (!made.has(key)) made.set(key, make()); return made.get(key); };

/**
 * What turns a fastener: [{ name, places: [() => [solid]] }], the simplest first. Any one of
 * the places will do. `top` is how high the fastener stands on z = 0.
 */
export function toolsFor(drive, top) {
    const { cad } = bro, round = Array.from({ length: 12 }, (_, i) => i * 30), key = `${JSON.stringify(drive)} ${top}`;
    const kept = (name, i, make) => () => once(`${name} ${key} ${i}`, make);
    if (drive.hex) {
        const k = drive.hex, [short, long] = KEYS[k] || [k * 4, k * 10 + 10], rod = (h) => cad.cylinder(k * 0.6, h, { at: [0, 0, top + 0.05] }), name = `${k} mm hex key`, driver = `${k} mm hex driver`;
        return [
            { name, places: round.map((a, i) => kept(name, i, () => [rod(short), sweepOf(long, a, top + short - k, k * 1.15)])) },
            // The long leg in the socket, and the short one turned by the fingers.
            { name, places: [kept(name, 'long', () => [rod(long), cad.cylinder(short, k * 1.15, { at: [0, 0, top + long - k] })])] },
            { name: driver, places: [kept(driver, 0, () => [rod(75), cad.cylinder(k > 4 ? 18 : 14, 110, { at: [0, 0, top + 75] })])] },
        ];
    }
    if (drive.across) {
        const a = drive.across, name = `${a} mm spanner`, socket = `${a} mm socket`, thick = Math.min(top, a * 0.45);
        return [
            { name, places: round.map((d, i) => kept(name, i, () => [cad.cylinder(a * 1.05, thick, { at: [0, 0, top - thick + 0.1] }), sweepOf(12 * a + 20, d, top - thick + 0.1, thick)])) },
            { name: socket, places: [kept(socket, 0, () => [cad.cylinder(a * 0.72, 25 + a, { at: [0, 0, 0.1] }), cad.cylinder(12, 75, { at: [0, 0, 25 + a] })])] },
        ];
    }
    return [{ name: 'hand', places: [kept('hand', 0, () => [cad.cylinder(drive.hand / 2 + 10, 45, { at: [0, 0, top * 0.35] })])] }];
}

/** Two fingers that hold something small from behind, along z from its end. */
export const fingers = () => once('fingers', () => bro.cad.cylinder(9, 60, { at: [0, 0, 0.2] }));
