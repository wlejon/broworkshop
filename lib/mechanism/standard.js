// lib/mechanism/standard.js — what is bought and not made: screws, nuts, washers,
// bearings, keys and springs by their standard sizes, as solids with what they carry.
// Each gives { solid, note, options } and its numbers, and goes into Machine.part as it is.

const steel = { density: 7850 }, need = (table, size, what) => { const r = table[size]; if (!r) throw new RangeError(`mechanism.${what}: '${size}' is not one of ${Object.keys(table).join(', ')}`); return r; };

// ── Screws ──────────────────────────────────────────────────────────────────

/** Metric coarse sizes: pitch; cap screw head, its height, its key (ISO 4762); hexagon across flats, head height (ISO 4017), nut height (ISO 4032); washer inside, outside, thick (ISO 7089). */
export const SCREWS = {
    M3: { d: 3, pitch: 0.5, cap: [5.5, 3, 2.5], hex: [5.5, 2, 2.4], washer: [3.2, 7, 0.5] },
    M4: { d: 4, pitch: 0.7, cap: [7, 4, 3], hex: [7, 2.8, 3.2], washer: [4.3, 9, 0.8] },
    M5: { d: 5, pitch: 0.8, cap: [8.5, 5, 4], hex: [8, 3.5, 4.7], washer: [5.3, 10, 1] },
    M6: { d: 6, pitch: 1, cap: [10, 6, 5], hex: [10, 4, 5.2], washer: [6.4, 12, 1.6] },
    M8: { d: 8, pitch: 1.25, cap: [13, 8, 6], hex: [13, 5.3, 6.8], washer: [8.4, 16, 1.6] },
    M10: { d: 10, pitch: 1.5, cap: [16, 10, 8], hex: [16, 6.4, 8.4], washer: [10.5, 20, 2] },
    M12: { d: 12, pitch: 1.75, cap: [18, 12, 10], hex: [18, 7.5, 10.8], washer: [13, 24, 2.5] },
    M16: { d: 16, pitch: 2, cap: [24, 16, 14], hex: [24, 10, 14.8], washer: [17, 30, 3] },
    M20: { d: 20, pitch: 2.5, cap: [30, 20, 17], hex: [30, 12.5, 18], washer: [21, 37, 3] },
};
/** What a class of screw bears before it stretches for good, in N/mm2. */
export const CLASSES = { '4.6': 225, '5.8': 380, '8.8': 600, '10.9': 830, '12.9': 970 };

/**
 * What a screw takes: { area (mm2, where it is stressed), proof (N), preload (N, three
 * quarters of it), torque (N mm to reach the preload, with `friction` 0.2 for dry steel) }.
 */
export function screwLoad(size, { grade = '8.8', friction = 0.2 } = {}) {
    const s = need(SCREWS, size, 'screwLoad'), stress = need(CLASSES, grade, 'screwLoad'), area = Math.PI / 4 * (s.d - 0.9382 * s.pitch) ** 2, proof = area * stress;
    return { area, proof, preload: 0.75 * proof, torque: friction * 0.75 * proof * s.d };
}

/** A screw of a length, its head above z = 0 and its shank below; `head` 'cap' or 'hex'. The thread is said and not cut, unless `real`. */
export function screw(size, length, { head = 'cap', grade = '8.8', real = false, threaded } = {}) {
    const s = need(SCREWS, size, 'screw'), { cad } = bro, r = s.d / 2, run = Math.min(length, threaded || 2 * s.d + 12);
    if (!(length > 0)) throw new RangeError('mechanism.screw: a length above nothing');
    if (head !== 'cap' && head !== 'hex') throw new RangeError("mechanism.screw: the head is 'cap' or 'hex'");
    const shank = cad.cylinder(r, length + 0.5, { at: [0, 0, -length], name: 'shank' });
    let top;
    if (head === 'cap') {
        const [dk, k, key] = s.cap;
        top = cad.cylinder(dk / 2, k, { name: 'head' }).subtract(cad.extrude(cad.regular(6, key), k, { offset: k / 2, name: 'socket' }));
    } else top = cad.extrude(cad.regular(6, s.hex[0]), s.hex[1], { name: 'head' });
    const solid = top.add(shank).thread({ tag: 'shank:side' }, { size, from: '-z', length: run, real, name: size });
    return { solid, size, length, head, grade, ...screwLoad(size, { grade }), note: `${size}x${length} ${head === 'cap' ? 'ISO 4762' : 'ISO 4017'} ${grade}`, options: steel };
}
/** A hexagon nut on z = 0. */
export function nut(size, { real = false } = {}) {
    const s = need(SCREWS, size, 'nut'), { cad } = bro;
    return { solid: cad.extrude(cad.regular(6, s.hex[0]), s.hex[2], { name: 'nut' }).hole({ thread: size, real, name: 'thread' }), size, height: s.hex[2], note: `${size} ISO 4032`, options: steel };
}
/** A washer on z = 0. */
export function washer(size) {
    const [d1, d2, h] = need(SCREWS, size, 'washer').washer, { cad } = bro;
    return { solid: cad.extrude(cad.circle(d2 / 2).with(cad.circle(d1 / 2)), h, { name: 'washer' }), size, height: h, note: `${size} ISO 7089`, options: steel };
}

// ── Shafts and keys ─────────────────────────────────────────────────────────

// Shafts up to this take a key so wide and high, so deep in the shaft and in the hub (DIN 6885).
const KEYS = [[8, 2, 2, 1.2, 1], [10, 3, 3, 1.8, 1.4], [12, 4, 4, 2.5, 1.8], [17, 5, 5, 3, 2.3], [22, 6, 6, 3.5, 2.8], [30, 8, 7, 4, 3.3], [38, 10, 8, 5, 3.3], [44, 12, 8, 5, 3.3], [50, 14, 9, 5.5, 3.8], [58, 16, 10, 6, 4.3], [65, 18, 11, 7, 4.4]];
/** The key for a shaft: { width, height, shaft, hub }, the last two how deep it sits in each. */
export function keyFor(diameter) {
    const k = KEYS.find(([d]) => diameter <= d);
    if (!k || diameter < 6) throw new RangeError(`mechanism.keyFor: a shaft of 6 to 65 mm, and not ${diameter}`);
    return { width: k[1], height: k[2], shaft: k[3], hub: k[4] };
}
/** A parallel key along z from z = 0, in place in a shaft of a diameter whose keyway is on +y. */
export function key(diameter, length) {
    const k = keyFor(diameter), low = diameter / 2 - k.shaft;
    return { solid: bro.cad.box(k.width, k.height, length, { at: [0, low + k.height / 2, 0], name: 'key' }), ...k, length, note: `key ${k.width}x${k.height}x${length} DIN 6885`, options: steel };
}
/** The outline of a bore, with a keyway on +y when `keyed`. */
export function bored(diameter, keyed = false) {
    const r = diameter / 2, { cad } = bro;
    if (!keyed) return cad.circle(r).named('bore');
    const k = keyFor(diameter), b = k.width / 2, y = Math.sqrt(r * r - b * b), top = r + k.hub;
    return cad.path([b, y]).line([b, top], 'key').line([-b, top], 'key').line([-b, y], 'key').arc([b, y], { center: [0, 0], large: true }, 'bore').close();
}
/**
 * A shaft along z from z = 0 of steps [{ diameter, length, round, key: { length, from } }], its
 * ends chamfered; `round` is the radius in the corner of the shoulder to the next step. A keyway is on +y, `from` the step's beginning. The steps' round faces
 * are 'step1:side' and so on.
 */
export function shaft(steps, { chamfer = 0.5, name = 'shaft', density = 7850 } = {}) {
    const { cad } = bro, places = [];
    let z = 0;
    for (const s of steps) { places.push(z); z += s.length; }
    // As half its section, turned: the seat of each step has its own name.
    const p = cad.path([0, 0]), first = steps[0].diameter / 2, last = steps[steps.length - 1].diameter / 2;
    p.line([first - chamfer, 0], 'start');
    if (chamfer) p.line([first, chamfer], 'chamfer');
    steps.forEach((s, i) => {
        const end = places[i] + s.length, final = i === steps.length - 1, r = s.diameter / 2, next = final ? r : steps[i + 1].diameter / 2, o = final || r === next ? 0 : s.round || 0;
        if (o < 0 || (o && o >= Math.abs(next - r))) throw new RangeError(`mechanism.shaft: a round of ${o} mm is no lower than the shoulder between steps ${i + 1} and ${i + 2}`);
        p.line([r, final ? end - chamfer : next > r ? end - o : end], `step${i + 1}`);
        if (final) return;
        if (o && next > r) p.arc([r + o, end], { center: [r + o, end - o], clockwise: true }, `round${i + 1}`);
        if (next !== r) p.line([next < r ? next + o : next, end], `shoulder${i + 1}`);
        if (o && next < r) p.arc([next, end + o], { center: [next + o, end + o], clockwise: true }, `round${i + 1}`);
    });
    if (chamfer) p.line([last - chamfer, z], 'chamfer');
    p.line([0, z], 'end');
    // The outline's x is out from the axis and its y along it.
    let solid = cad.revolve(p.close(), { axis: 'y', plane: { origin: [0, 0, 0], normal: [0, -1, 0], x: [1, 0, 0] }, name });
    steps.forEach((s, i) => {
        if (!s.key) return;
        const k = keyFor(s.diameter), long = s.key.length || s.length * 0.7, from = places[i] + (s.key.from !== undefined ? s.key.from : (s.length - long) / 2);
        // Milled with round ends: seen from +y, z is up.
        solid = solid.subtract(cad.extrude(cad.slot(long - k.width, k.width / 2, { angle: 90 }), k.shaft + 1, { plane: { origin: [0, s.diameter / 2 - k.shaft, from + long / 2], normal: [0, 1, 0], x: [1, 0, 0] }, name: `key${i + 1}` }));
    });
    return { solid, length: z, places, note: `shaft ${z}`, options: { density } };
}

// ── Bearings ────────────────────────────────────────────────────────────────

/** Deep groove ball bearings (ISO 15): bore, outside, width in mm, what they carry turning and at rest in kN, as makers' lists have it. */
export const BEARINGS = {
    608: [8, 22, 7, 3.45, 1.37],
    6000: [10, 26, 8, 4.75, 1.96], 6001: [12, 28, 8, 5.4, 2.36], 6002: [15, 32, 9, 5.85, 2.85], 6003: [17, 35, 10, 6.37, 3.25], 6004: [20, 42, 12, 9.95, 5], 6005: [25, 47, 12, 11.9, 6.55], 6006: [30, 55, 13, 13.8, 8.3], 6007: [35, 62, 14, 16.8, 10.2], 6008: [40, 68, 15, 17.8, 11], 6010: [50, 80, 16, 22.9, 16],
    6200: [10, 30, 9, 5.4, 2.36], 6201: [12, 32, 10, 7.28, 3.1], 6202: [15, 35, 11, 8.06, 3.75], 6203: [17, 40, 12, 9.95, 4.75], 6204: [20, 47, 14, 13.5, 6.55], 6205: [25, 52, 15, 14.8, 7.8], 6206: [30, 62, 16, 20.3, 11.2], 6207: [35, 72, 17, 27, 15.3], 6208: [40, 80, 18, 32.5, 19], 6210: [50, 90, 20, 37.1, 23.2],
    6300: [10, 35, 11, 8.52, 3.4], 6301: [12, 37, 12, 10.1, 4.15], 6302: [15, 42, 13, 11.9, 5.4], 6303: [17, 47, 14, 14.3, 6.55], 6304: [20, 52, 15, 16.8, 7.8], 6305: [25, 62, 17, 23.4, 11.6], 6306: [30, 72, 19, 29.6, 16], 6307: [35, 80, 21, 35.1, 19], 6308: [40, 90, 23, 42.3, 24], 6310: [50, 110, 27, 65, 38],
};
// By the thrust over what it carries at rest: the thrust that begins to count, and how much.
const THRUST = [[0.014, 0.19, 2.3], [0.028, 0.22, 1.99], [0.056, 0.26, 1.71], [0.084, 0.28, 1.55], [0.11, 0.3, 1.45], [0.17, 0.34, 1.31], [0.28, 0.38, 1.15], [0.42, 0.42, 1.04], [0.56, 0.44, 1]];

/**
 * How long a bearing lasts under a load in N, `radial` and `axial`: { load (the one that
 * counts), turns, hours at `rpm`, still: how many times over it carries it at rest }. Nine of
 * ten last so long (ISO 281).
 */
export function bearingLife(size, { radial = 0, axial = 0, rpm = 1000 }) {
    const [, , , C, C0] = need(BEARINGS, size, 'bearingLife'), a = Math.abs(axial), r = Math.abs(radial), x = a / (C0 * 1000);
    let i = THRUST.findIndex((t) => t[0] >= x);
    if (i < 0) i = THRUST.length - 1;
    const p = THRUST[Math.max(0, i - 1)], q = THRUST[i], k = q === p ? 0 : Math.min(1, Math.max(0, (x - p[0]) / (q[0] - p[0]))), e = p[1] + (q[1] - p[1]) * k, y = p[2] + (q[2] - p[2]) * k;
    const load = a > e * r ? Math.max(r, 0.56 * r + y * a) : r, turns = load ? (C * 1000 / load) ** 3 * 1e6 : Infinity, still = Math.max(r, 0.6 * r + 0.5 * a);
    return { load, turns, hours: turns / (60 * Math.abs(rpm)), still: still ? C0 * 1000 / still : Infinity };
}
/** A bearing on z = 0 with its axis on z, shielded and in one piece, or with `open` its rings, and `balls` as solids of their own. */
export function bearing(size, { open = false } = {}) {
    const [d, D, B, C, C0] = need(BEARINGS, size, 'bearing'), { cad } = bro, a = d / 2, b = D / 2, mid = (a + b) / 2, ball = (b - a) * 0.3, land = (b - a) * 0.28, c = Math.min(0.5, B / 14);
    const turned = (pts, name) => cad.revolve(cad.polygon(pts), { axis: 'y', plane: { origin: [0, 0, 0], normal: [0, -1, 0], x: [1, 0, 0] }, name });
    const base = { size: String(size), bore: d, outside: D, width: B, dynamic: C * 1000, static: C0 * 1000, note: `bearing ${size}`, options: steel };
    if (!open) {
        const t = Math.min(0.6, B * 0.08), i = a + land, o = b - land;
        return { ...base, solid: turned([[a, c], [a + c, 0], [i, 0], [i, t], [o, t], [o, 0], [b - c, 0], [b, c], [b, B - c], [b - c, B], [o, B], [o, B - t], [i, B - t], [i, B], [a + c, B], [a, B - c]], 'bearing') };
    }
    const groove = cad.torus(mid, ball * 1.03, { at: [0, 0, B / 2], name: 'groove' });
    const ring = (r0, r1, name) => cad.extrude(cad.circle(r1).with(cad.circle(r0)), B, { name }).subtract(groove);
    const n = Math.max(6, Math.floor(Math.PI / Math.asin(Math.min(1, ball * 1.25 / mid))));
    const balls = Array.from({ length: n }, (_, k) => cad.sphere(ball, { at: [mid * Math.cos(2 * Math.PI * k / n), mid * Math.sin(2 * Math.PI * k / n), B / 2], name: `ball${k}` }));
    const inner = ring(a, a + land, 'inner'), outer = ring(b - land, b, 'outer');
    return { ...base, solid: inner, inner, outer, balls };
}

// ── Springs ─────────────────────────────────────────────────────────────────

/** Spring wire: how stiff to a twist, how stiff to a pull, in N/mm2. */
export const WIRES = { steel: [81500, 206000, 7850], stainless: [70000, 185000, 7900] };

/**
 * A round wire's spring that is pushed together: `wire` and `diameter` (to the wire's middle)
 * in mm, `coils` that work, `free` its length without load. It has one more coil closed at
 * each end, not ground. It stands on z = 0, drawn as long as `length` (free unless given).
 *
 *   rate (N/mm), solidLength, force(length) in N, stress(length) in N/mm2 with the wire's bend
 *   counted, slender: whether it needs a guide against buckling, between flat ends
 */
export function spring({ wire, diameter, coils, free, length = free, material = 'steel', left = false }) {
    const [G, , density] = need(WIRES, material, 'spring'), index = diameter / wire;
    if (!(index >= 3)) throw new RangeError('mechanism.spring: the coils are to be three wires wide or more');
    const rate = G * wire ** 4 / (8 * diameter ** 3 * coils), turns = coils + 2, solidLength = wire * (turns + 1);
    if (!(free > solidLength)) throw new RangeError(`mechanism.spring: at ${solidLength.toFixed(2)} mm its coils touch, and it is ${free} long`);
    if (length < solidLength - 1e-9 || length > free + 1e-9) throw new RangeError(`mechanism.spring: its length goes from ${solidLength.toFixed(2)} to ${free}`);
    const bend = (index + 0.5) / (index - 0.75), force = (l) => rate * (free - l), make = () => {
        const run = length - wire, closed = wire * 1.02, pitch = (run - 2 * closed) / coils, n = 18, pts = [];
        // The pitch grows over a quarter turn, so that the wire has no kink.
        const height = (t) => (t <= 1 ? closed * t : t >= turns - 1 ? closed + pitch * coils + closed * (t - turns + 1) : closed + pitch * (t - 1));
        const soft = (t) => { let s = 0; for (let k = -4; k <= 4; k++) s += height(Math.min(turns, Math.max(0, t + k / 32))); return s / 9; };
        for (let i = 0; i <= turns * n; i++) { const t = i / n, a = 2 * Math.PI * t * (left ? -1 : 1); pts.push([diameter / 2 * Math.cos(a), diameter / 2 * Math.sin(a), wire / 2 + soft(t)]); }
        return bro.cad.sweep(bro.cad.circle(wire / 2), pts, { spline: true, x: [1, 0, 0], name: 'spring' });
    };
    let solid = null;
    return {
        get solid() { return (solid ||= make()); },
        rate, wire, diameter, coils, free, solidLength, length, force,
        stress: (l) => bend * 8 * force(l) * diameter / (Math.PI * wire ** 3),
        slender: free / diameter > 5.26, note: `spring ${wire}x${diameter} ${rate.toFixed(2)} N/mm`, options: { density },
    };
}
