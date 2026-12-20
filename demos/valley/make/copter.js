// copter.js — a helicopter of the open kind: a bubble of glass for two, its
// engine bare behind them under the mast, a boom of tubes with the tail's rotor
// at its end, and skids to stand on. Its blades are parts that turn: 'rotor'
// and 'tail rotor'. It goes straight up, and stands in the air (world/flight.js).
import { numbersOf } from "/app/make/engine.js";
import { known, seat } from "/app/make/parts.js";

const TAU = 2 * Math.PI;
const between = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** One blade of a rotor whose hub is at 0, out along `a` (radians about y), `r` m long and `c` m broad. */
function blade(p, { r, c, a, droop, look }) {
    const [s, o] = [Math.sin(a), Math.cos(a)];
    // (A section: its round nose, its back, its sharp end, and its flat belly.)
    const round = [[0.5, 0], [0.4, 0.055], [0.15, 0.075], [-0.2, 0.05], [-0.5, 0], [-0.1, -0.03], [0.3, -0.035], [0.5, 0]];
    p.sheet([0.09, 0.13, 0.18, 0.4, 0.7, 0.97, 1].map((t) => { const w = c * (t < 0.12 ? 0.35 : t > 0.98 ? 0.75 : 1), q = r * t, y = -droop * t * t; return round.map(([u, v]) => [q * s + u * w * o, y + v * w + 0.1 * u * w, q * o - u * w * s]); }), { ...look, thick: 0.004, smooth: false });
}

/**
 * Make the helicopter `o` with `kit`, its nose at +z; one sits in it at 'pilot' and at 'seat 1'.
 * Returns { hub: how high its rotor turns, r: how long its blades are }.
 */
export function helicopter(kit, o, want, say) {
    known(o, 'helicopter', ['long', 'rotor', 'blades', 'tint', 'trim', 'glass', 'engine'], say);
    const L = want.number(o.long ?? 9, "helicopter's long", 4, 18), k = L / 9, R = want.number(o.rotor ?? 0.55 * L, "helicopter's rotor", 1.5, 10), blades = Math.round(want.number(o.blades ?? 2, "helicopter's blades", 2, 6));
    const paint = { of: 'enamel', tint: o.tint ?? [0.75, 0.2, 0.03] }, trim = { of: 'enamel', tint: o.trim ?? [0.82, 0.8, 0.74] }, steel = { of: 'steel' }, dark = { of: 'enamel', tint: [0.02, 0.021, 0.023] }, at = (x, y, z) => [x * k, y * k, z * k];
    const tube = (points, r, look = paint) => kit.tube(points.map((p) => at(...p)), r * k, look), box = (size, p, look = {}) => kit.box(size.map((v) => v * k), { at: at(...p), ...look });

    // What it stands on.
    for (const s of [-1, 1]) tube([[s * 1.12, 0.05, -1.35], [s * 1.12, 0.045, 0], [s * 1.12, 0.045, 1.3], [s * 1.12, 0.12, 1.65], [s * 1.12, 0.33, 1.95]], 0.045, steel);
    for (const z of [-0.62, 0.82]) tube([[-1.12, 0.06, z], [-0.95, 0.4, z], [-0.55, 0.62, z], [0, 0.66, z], [0.55, 0.62, z], [0.95, 0.4, z], [1.12, 0.06, z]], 0.036, steel);

    // Where one sits: a floor rounded off before, a wall behind, the bench, and what it is flown with.
    const cabin = [0, 1.42, 0.78], r = 0.98;
    kit.plate([[-0.72, 0.1], [0.72, 0.1], [0.72, 0.9], [0.58, 1.32], [0.3, 1.58], [-0.3, 1.58], [-0.58, 1.32], [-0.72, 0.9]].map(([x, z]) => [x * k, -z * k]), { thick: 0.06 * k, at: at(0, 0.72, 0), tilt: -Math.PI / 2, ...paint });
    kit.plate([[-0.74, 0.72], [0.74, 0.72], [0.78, 1.4], [0.6, 1.95], [0.3, 2.2], [-0.3, 2.2], [-0.6, 1.95], [-0.78, 1.4]].map(([x, y]) => [x * k, y * k]), { thick: 0.05 * k, at: at(0, 0, 0.1), ...paint });
    for (const [s, name] of [[1, 'pilot'], [-1, 'seat 1']]) {
        seat(kit, { at: at(s * 0.34, 0.75, 0.5), high: 0.36 * k, wide: 0.56 * k, back: 0.6 * k, tint: [0.09, 0.08, 0.075], name }, want, say);
        tube([[s * 0.34, 0.78, 1.0], [s * 0.34, 1.0, 1.02], [s * 0.34, 1.28, 0.93]], 0.014, dark);
        kit.turned([[0, 0], [0.022 * k, 0], [0.024 * k, 0.1 * k], [0, 0.11 * k]], { at: at(s * 0.34, 1.27, 0.935), tilt: -0.3, of: 'rubber' });
        for (const q of [-0.1, 0.1]) box([0.09, 0.14, 0.02], [s * 0.34 + q, 0.86, 1.36], { tilt: -0.5, ...dark });
    }
    box([0.3, 0.5, 0.2], [0, 0.97, 1.3], { tilt: -0.15, ease: 0.03 * k, ...dark });
    for (const [x, y] of [[-0.07, 1.14], [0.07, 1.14], [-0.07, 1.0], [0.07, 1.0]]) kit.turned([[0, 0], [0.05 * k, 0], [0.05 * k, 0.012 * k], [0, 0.012 * k]], { at: at(x, y, 1.215 + (1.14 - y) * 0.15), tilt: -Math.PI / 2 - 0.15, of: 'bone' });

    // The bubble, all but its back, and the hoops that hold it.
    const ball = (u, v, q = r) => { const a = Math.PI * (u - 0.5), b = 2.18 * (v - 0.5) * 1.06; return at(cabin[0] + 0.86 * q * Math.cos(a) * Math.sin(b), cabin[1] + 0.87 * q * Math.sin(a), cabin[2] + q * Math.cos(a) * Math.cos(b)); };
    kit.part('glass', {}, (p) => p.sheet(Array.from({ length: 17 }, (_, i) => Array.from({ length: 25 }, (_, j) => ball(0.1 + 0.86 * i / 16, j / 24))), { of: 'pane', thick: 0.006 * k, ...(o.glass ? { tint: o.glass } : {}) }));
    for (const v of [0, 1]) kit.tube(Array.from({ length: 13 }, (_, i) => ball(0.1 + 0.86 * i / 12, v)), 0.02 * k, trim);
    kit.tube(Array.from({ length: 25 }, (_, j) => ball(0.1, j / 24)), 0.02 * k, trim);
    kit.tube(Array.from({ length: 13 }, (_, i) => ball(0.1 + 0.86 * i / 12, 0.5)), 0.012 * k, trim);
    for (const s of [-1, 1]) kit.turned([[0, -0.06], [0.07, -0.06], [0.085, 0.03], [0, 0.05]].map(([q, y]) => [q * k, y * k]), { at: at(s * 0.3, 0.64, 1.42), tilt: Math.PI / 2, of: 'glow', tint: [1, 0.95, 0.8] });

    // Its engine, bare, and the frame that carries it and the mast.
    const motor = { fuel: 'petrol', layout: 'flat', cylinders: 6, litres: Math.min(60, 6 * k ** 3), idle: 900, redline: 3200, power: 190 * k ** 2, muffled: 0.35, pipe: 0.5, ...o.engine };
    numbersOf(motor, want, say);
    kit.engine({ ...motor, at: at(0, 0.86, -0.5), gears: 1, mass: Math.round(1100 * k ** 3) });
    const mast = -0.36, hub = 2.95, corner = (s, z) => [s * 0.44, 0.74, z];
    for (const s of [-1, 1]) {
        tube([corner(s, 0.08), corner(s, -0.98)], 0.024);
        for (const z of [0.08, -0.98]) tube([corner(s, z), [s * 0.16, 1.86, mast + (z > 0 ? 0.14 : -0.14)]], 0.022);
        tube([[s * 0.16, 1.86, mast - 0.14], [s * 0.16, 1.86, mast + 0.14]], 0.022);
        // A tank each side of it.
        kit.turned([[0, -0.52], [0.14, -0.5], [0.23, -0.4], [0.25, -0.2], [0.25, 0.2], [0.23, 0.4], [0.14, 0.5], [0, 0.52]].map(([q, y]) => [q * k, y * k]), { at: at(s * 0.47, 1.98, mast - 0.1), tilt: Math.PI / 2, ...trim });
        tube([[s * 0.47, 1.75, mast - 0.1], [s * 0.3, 1.45, mast - 0.1], [s * 0.2, 1.2, mast - 0.14]], 0.014, dark);
        tube([[s * 0.16, 1.86, mast], [s * 0.4, 1.96, mast]], 0.02);
        tube([[s * 0.42, 0.98, -0.62], [s * 0.6, 0.78, -0.75], [s * 0.6, 0.66, -1.05]], 0.04, dark);
    }
    for (const z of [0.08, -0.98]) tube([corner(-1, z), corner(1, z)], 0.022);
    kit.turned([[0.2, 0], [0.22, 0.05], [0.22, 0.3], [0.13, 0.42], [0.08, 0.5], [0.06, 0.6], [0, 0.6]].map(([q, y]) => [q * k, y * k]), { at: at(0, 1.5, mast), of: 'steel' });
    tube([[0, 1.1, mast], [0, 1.55, mast]], 0.09, dark);
    tube([[0, 2.0, mast], [0, hub, mast]], 0.045, steel);
    for (const a of [0.5, 2.6, 4.7]) tube([[0.16 * Math.sin(a), 2.2, mast + 0.16 * Math.cos(a)], [0.1 * Math.sin(a), hub - 0.12, mast + 0.1 * Math.cos(a)]], 0.011, steel);
    kit.turned([[0.06, 0], [0.19, 0.01], [0.19, 0.04], [0.06, 0.05]].map(([q, y]) => [q * k, y * k]), { at: at(0, 2.18, mast), of: 'steel' });

    // The boom: three long tubes that draw together, with others across from each to the next.
    const ends = [[[0.42, 0.95, -0.98], [0.1, 1.72, -5.35]], [[-0.42, 0.95, -0.98], [-0.1, 1.72, -5.35]], [[0, 1.7, -0.98], [0, 1.95, -5.35]]], bays = 8, node = (i, j) => between(...ends[i], 1 - (1 - j / bays) ** 1.12);
    for (const [a, b] of ends) tube([a, between(a, b, 0.5), b], 0.026);
    for (let j = 0; j <= bays; j++) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { tube([node(a, j), node(b, j)], 0.012); if (j < bays) tube(j % 2 ? [node(a, j), node(b, j + 1)] : [node(b, j), node(a, j + 1)], 0.011); }
    for (const s of [-1, 1]) { tube([corner(s, -0.98), ends[s > 0 ? 0 : 1][0]], 0.022); tube([[s * 0.16, 1.86, mast - 0.14], ends[2][0]], 0.018); }
    tube([[0, 1.62, mast], [0, 1.78, -1.2], [0, 2.0, -5.3]], 0.018, steel);
    // Its tail: a little wing, what guards the rotor there, and that itself.
    kit.sheet([-1, -0.5, 0, 0.5, 1].map((s) => [[0.22, 0], [0.1, 0.025], [-0.22, 0], [0.1, -0.02], [0.22, 0]].map(([z, y]) => at(s * 0.62, 1.86 + y, -4.5 + z))), { ...trim, thick: 0.006 * k, smooth: false });
    tube([[0, 1.75, -5.3], [0, 1.25, -5.6], [0, 0.98, -6.05], [0, 1.15, -6.45]], 0.024, trim);
    box([0.14, 0.2, 0.3], [0.02, 1.95, -5.42], { ease: 0.03 * k, ...dark });
    const tail = 0.17 * R / k;
    tube([[0.05, 1.98, -5.5], [0.24, 1.98, -5.5]], 0.03, steel);
    kit.part('tail rotor', { at: at(0.24, 1.98, -5.5) }, (p) => {
        for (const a of [0, Math.PI]) { const c = Math.cos(a), s = Math.sin(a); p.sheet([0.08, 0.2, 0.6, 1].map((t) => [[0.06, 0], [0.01, 0.012], [-0.06, 0], [0.01, -0.008], [0.06, 0]].map(([u, v]) => [(v + 0.25 * u) * k, (t * tail * c - u * s) * k, (t * tail * s + u * c) * k])), { ...trim, thick: 0.004, smooth: false }); }
        p.turned([[0, -0.05 * k], [0.05 * k, -0.05 * k], [0.05 * k, 0.05 * k], [0, 0.05 * k]], { roll: Math.PI / 2, ...steel });
    });

    // Its rotor, and across it the bar that steadies it.
    kit.part('rotor', { at: at(0, hub, mast) }, (p) => {
        for (let i = 0; i < blades; i++) blade(p, { r: R, c: 0.062 * R, a: TAU * i / blades, droop: 0.035 * R, look: { of: 'enamel', tint: [0.16, 0.16, 0.17] } });
        for (let i = 0; i < blades; i++) { const a = TAU * i / blades; p.tube([[0, 0, 0], [0.13 * R * Math.sin(a), 0, 0.13 * R * Math.cos(a)]], 0.035 * k, steel); }
        p.turned([[0, -0.09], [0.09, -0.09], [0.11, -0.02], [0.11, 0.05], [0.05, 0.11], [0, 0.12]].map(([q, y]) => [q * k, y * k]), steel);
        if (blades === 2) { p.tube([[-1.15 * k, 0.1 * k, 0], [1.15 * k, 0.1 * k, 0]], 0.013 * k, steel); for (const s of [-1, 1]) p.ball([0.1 * k, 0.045 * k, 0.045 * k], { at: [s * 1.15 * k, 0.1 * k, 0], ...dark }); }
    });
    return { hub: hub * k, r: R, blades };
}
