// airship.js — a small airship: a gasbag of sewn gores with its ribs and fins,
// and slung under it a gondola of wood and glass with benches for who comes
// along, and at its back an engine that drives a propeller. It floats, so that
// it goes up and stands in the air whether its engine runs or not (flight.js).
import { numbersOf } from "/app/make/engine.js";
import { known, seat } from "/app/make/parts.js";

const TAU = 2 * Math.PI, GORES = 20;
const on = (from, to, n) => Array.from({ length: n + 1 }, (_, i) => from + (to - from) * i / n);

/**
 * Make the airship `o` with `kit`, its nose at +z. One steers it at 'pilot', and sits at 'seat 1'
 * to 'seat 4'. Returns { top, floor: of its gondola }.
 */
export function airship(kit, o, want, say) {
    known(o, 'airship', ['long', 'wide', 'tints', 'tint', 'trim', 'blades', 'engine'], say);
    const L = want.number(o.long ?? 18, "airship's long", 9, 40), k = L / 18, R = want.number(o.wide ?? 0.3 * L, "airship's wide", 0.16 * L, 0.5 * L) / 2;
    const tint = o.tint ?? [0.86, 0.8, 0.66], trim = o.trim ?? [0.62, 0.13, 0.09], tints = o.tints ?? [tint, tint, trim, tint];
    if (!Array.isArray(tints) || !tints.length || tints.length > 12) throw new TypeError(`airship's tints must be a list of 1 to 12 colours, [[r, g, b], ...], not ${say(tints)}`);
    tints.forEach((t, i) => want.light(t, `airship's tint ${i}`));
    const wood = { of: 'oak', tint: [0.36, 0.2, 0.1] }, brass = { of: 'gold' }, steel = { of: 'steel' }, rope = { of: 'cloth', tint: [0.3, 0.24, 0.16] }, red = { of: 'cloth', tint: trim };
    // (The gondola is for people, and grows less than the bag does.)
    const g = Math.sqrt(k), floor = 0.42, W = 0.82 * g, F = 2.5 * g, B = -2.1 * g, roof = floor + 2.05, mid = roof + 0.4 * g + R;
    const P = (r, a, z) => [r * Math.sin(a), mid + r * Math.cos(a), z], nose = 0.5 * L, tail = -0.5 * L;
    /** How far out the bag is at t, 0 its nose to 1 its tail. */
    const out = (t) => R * (t < 0.38 ? Math.sqrt(Math.max(0, 1 - (1 - t / 0.38) ** 2)) : Math.cos(Math.PI / 2 * (t - 0.38) / 0.62) ** 0.78), along = (t) => nose + (tail - nose) * t;

    // The bag, each gore of it swelling a little between its seams, and the hoops and cords about it.
    const rows = [0.0006, 0.004, 0.012, 0.027, 0.05, 0.085, 0.13, 0.19, 0.27, 0.38, 0.48, 0.58, 0.67, 0.75, 0.82, 0.88, 0.93, 0.965, 0.985, 0.998];
    for (let i = 0; i < GORES; i++) kit.sheet(rows.map((t) => on(0, 1, 4).map((u) => P(Math.max(0.004, out(t)) * (1 + 0.016 * Math.sin(Math.PI * u)), (i + u) * TAU / GORES, along(t)))), { of: 'silk', tint: tints[i % tints.length], thick: 0.014, smooth: false });
    const hoop = (t, r, look) => kit.tube(on(0, TAU * 39 / 40, 39).map((a) => P(out(t) * 1.018 + r * 0.4, a, along(t))), r, { closed: true, ...look });
    for (const t of [0.05, 0.16, 0.3, 0.46, 0.62, 0.77]) hoop(t, 0.022 * g, rope);
    kit.turned([[0, 0.14], [0.05, 0.13], [0.09, 0.06], [0.13, 0], [0.34, -0.08], [0.6, -0.26], [0.57, -0.28], [0, -0.05]].map(([r, y]) => [r * R * 0.8, y * R * 0.8]), { at: [0, mid, nose], tilt: Math.PI / 2, ...brass });

    // Its fins, four across, each with the board behind it that steers.
    const root = (t) => out(t) * 0.97, fin = (a, t0, t1, reach, look, from = 0) => {
        const at = (f, d) => { const t = t0 + (t1 - t0) * f, r0 = root(t), r1 = out(0.72) * reach; return P(r0 + (r1 - r0) * (from + (1 - from) * d) * (1 - 0.16 * (1 - f) * d), a, along(t) - 0.35 * R * d * (1 - f)); };
        kit.sheet(on(0, 1, 5).map((d) => on(0, 1, 3).map((f) => at(f, d))), { ...look, thick: 0.05 * g, smooth: false });
        kit.tube(on(0, 1, 4).map((d) => at(0, d)), 0.035 * g, wood);
    };
    for (const a of [0, TAU / 4, TAU / 2, 3 * TAU / 4]) { const reach = a === TAU / 2 ? 1.25 : 1.6; fin(a, 0.78, 0.925, reach, { of: 'cloth', tint: tints[0] }); fin(a, 0.932, 0.985, reach, red); }

    // The gondola: a keel, a floor, sides of boards to one's elbows with a rail on them, posts and a roof.
    const plan = [[-W, B], [W, B], [W, F - 1.1 * g], [0.72 * W, F - 0.35 * g], [0.3 * W, F], [-0.3 * W, F], [-0.72 * W, F - 0.35 * g], [-W, F - 1.1 * g]], slab = (y, thick, grow, look) => kit.plate(plan.map(([x, z]) => [x * grow, -z * grow]), { thick, at: [0, y, 0], tilt: -Math.PI / 2, ...look });
    slab(floor - 0.05, 0.1, 1, { of: 'pine', tint: [0.5, 0.34, 0.19] });
    slab(roof + 0.04, 0.09, 1.07, wood);
    slab(roof + 0.1, 0.05, 1.0, { of: 'cloth', tint: trim });
    const sides = plan.map((p, i) => [p, plan[(i + 1) % plan.length]]), rail = floor + 0.9;
    for (const [i, [[x0, z0], [x1, z1]]] of sides.entries()) {
        const far = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(-(z1 - z0), x1 - x0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
        // (One gets in over the side where a board is left out.)
        for (let b = 0; b < 4; b++) kit.box([far + 0.02, 0.19, 0.045], { at: [mx, floor + 0.1 + 0.205 * b, mz], yaw, ...(b === 3 ? red : wood), of: b === 3 ? 'enamel' : 'oak' });
        kit.beam([x0, rail, z0], [x1, rail, z1], { wide: 0.085, thick: 0.05, ...wood });
        kit.beam([x0, floor, z0], [x0, roof, z0], { wide: i === 4 || i === 5 ? 0.032 : 0.075, round: true, ...brass });   // (those before who steers are thin)
        if (i === 1 || i === 7) for (const f of [1 / 3, 2 / 3]) kit.beam([x0 + (x1 - x0) * f, rail, z0 + (z1 - z0) * f], [x0 + (x1 - x0) * f, roof, z0 + (z1 - z0) * f], { wide: 0.05, round: true, ...brass });
    }
    // (Its glass is before only: one leans out at the sides.)
    kit.part('glass', {}, (p) => p.sheet([rail + 0.02, roof - 0.02].map((y) => plan.slice(2).concat([]).map(([x, z]) => [x * 0.985, y, z * 0.985])), { of: 'pane', thick: 0.008, smooth: false }));

    // What it lands on, and what it hangs by.
    for (const s of [-1, 1]) {
        kit.tube([[s * 0.8 * W, 0.28, B - 0.15], [s * 0.8 * W, 0.06, B + 0.25], [s * 0.8 * W, 0.05, 0], [s * 0.8 * W, 0.06, F - 1.5 * g], [s * 0.74 * W, 0.3, F - 0.75 * g]], 0.05, wood);
        for (const z of [B + 0.4, 0.1, F - 1.5 * g]) kit.beam([s * 0.8 * W, 0.05, z], [s * 0.8 * W, floor - 0.04, z], { wide: 0.06, ...steel });
        for (const [z, to] of [[B, -0.3], [B, -0.16], [0.2, -0.04], [0.2, 0.05], [F - 1.1 * g, 0.14], [F - 1.1 * g, 0.26]]) {
            const t = 0.5 - to, r = out(t) * 1.02, a = Math.PI - s * 0.72;
            kit.tube([[s * 1.0 * W, roof + 0.06, z], P(r, a, along(t))], 0.014, rope);
        }
    }
    const belly = (t) => mid - out(t) * 1.01;
    for (const z of [B + 0.2, 0.1, F - 1.0 * g]) for (const s of [-1, 1]) kit.beam([s * 0.5 * W, roof + 0.08, z], [s * 0.16 * W, belly((nose - z) / L), z], { wide: 0.06, round: true, ...steel });
    kit.tube(on(0.2, 0.78, 14).map((t) => [0, belly(t) - 0.03, along(t)]), 0.05 * g, wood);

    // Inside: who steers it stands to a ship's wheel, or sits behind it; and two benches with a locker between.
    const helm = F - 1.15 * g;
    seat(kit, { at: [0, floor, helm - 0.5], high: 0.5, wide: 0.5, back: 0.45, tint: [0.3, 0.14, 0.07], name: 'pilot' }, want, say);
    kit.beam([0, floor, helm + 0.16], [0, floor + 0.92, helm + 0.1], { wide: 0.12, ...wood });
    kit.tube(on(0, TAU * 19 / 20, 19).map((a) => [0.25 * Math.sin(a), floor + 0.92 + 0.25 * Math.cos(a), helm + 0.02]), 0.02, { closed: true, ...wood });
    for (let i = 0; i < 6; i++) { const a = i * TAU / 6; kit.beam([0, floor + 0.92, helm + 0.02], [0.35 * Math.sin(a), floor + 0.92 + 0.35 * Math.cos(a), helm + 0.02], { wide: 0.022, round: true, ...wood }); }
    kit.turned([[0, -0.03], [0.05, -0.03], [0.045, 0.02], [0, 0.04]], { at: [0, floor + 0.92, helm + 0.02], tilt: -Math.PI / 2, ...brass });
    for (const [i, x] of [-0.3, 0, 0.3].entries()) kit.turned([[0, 0], [0.085, 0], [0.085, 0.03], [0.07, 0.035], [0, 0.03]], { at: [x * g, floor + 0.98 + (i === 1 ? 0.06 : 0), F - 0.42 * g], tilt: -Math.PI / 2, of: 'bone' });
    kit.beam([-0.42 * g, floor + 0.98, F - 0.39 * g], [0.42 * g, floor + 0.98, F - 0.39 * g], { wide: 0.2, thick: 0.03, ...wood });
    let n = 0;
    for (const z of [B + 0.45, B + 1.35 * g]) for (const s of [1, -1]) seat(kit, { at: [s * 0.46 * W, floor, z], high: 0.45, wide: 0.62 * W, back: 0.4, tint: trim, name: `seat ${++n}` }, want, say);
    for (const s of [-1, 1]) kit.ball([0.15, 0.24, 0.15], { at: [s * (W + 0.14), floor + 0.5, B + 0.75 * g], of: 'cloth', tint: [0.6, 0.52, 0.36] });

    // A lamp at its nose and one under its roof.
    const lamp = (at, r) => { kit.turned([[0, 0], [r, 0], [r, 1.5 * r], [0.4 * r, 2.2 * r], [0, 2.3 * r]], { at, of: 'glow', tint: [1, 0.8, 0.45] }); kit.turned([[1.1 * r, -0.2 * r], [1.15 * r, 0], [0, 0.02], [0, -0.2 * r]], { at, ...brass }); };
    lamp([0, floor + 0.56, F + 0.1], 0.085);
    kit.beam([0, floor + 0.5, F - 0.02], [0, floor + 0.5, F + 0.16], { wide: 0.05, ...brass });
    kit.beam([0, roof, -0.2], [0, roof - 0.3, -0.2], { wide: 0.014, round: true, ...brass });
    lamp([0, roof - 0.42, -0.2], 0.06);
    kit.light({ at: [0, roof - 0.45, -0.2], color: [1, 0.78, 0.46], bright: 0.6, reach: 6 });
    kit.light({ at: [0, floor + 0.6, F + 0.35], color: [1, 0.85, 0.6], bright: 0.8, reach: 9 });

    // Its engine on a frame behind, and the propeller that pushes, with a hoop about it.
    const motor = { fuel: 'petrol', layout: 'line', cylinders: 4, litres: Math.min(40, 3.2 * g ** 3), idle: 420, redline: 2100, power: 60 * k ** 2, muffled: 0.45, pipe: 0.9, size: g, ...o.engine }, hub = floor + 0.98 * g, push = B - 1.95 * g, r = Math.min(1.02 * g, hub - 0.16);
    const { size, ...numbers } = motor;
    numbersOf(numbers, want, say);
    const got = kit.engine({ ...motor, at: [0, floor + 0.14, B - 0.75 * g], gears: 1, mass: Math.round(700 * k ** 2) }), shaft = floor + 0.14 + got.shaft;
    for (const s of [-1, 1]) {
        kit.beam([s * 0.34 * g, floor, B + 0.1], [s * 0.34 * g, floor, push + 0.3 * g], { wide: 0.1, ...wood });
        kit.beam([s * 0.34 * g, floor, push + 0.36 * g], [s * 0.05, hub, push + 0.26 * g], { wide: 0.05, round: true, ...steel });
        kit.tube([[s * 0.6 * W, roof, B + 0.04], [s * 0.3 * g, hub + 0.4 * g, push + 0.5 * g], [s * 0.05, hub, push + 0.26 * g]], 0.026, steel);
    }
    for (const z of [B - 0.3 * g, B - 1.25 * g]) kit.beam([-0.36 * g, floor + 0.05, z], [0.36 * g, floor + 0.05, z], { wide: 0.09, ...wood });
    kit.beam([0, hub, push], [0, hub, push + 0.42 * g], { wide: 0.07 * g, round: true, ...steel });
    // (A belt takes the engine's turning up to the propeller's axle.)
    for (const s of [-1, 1]) kit.beam([s * 0.06, shaft, push + 0.4 * g], [s * 0.06, hub, push + 0.4 * g], { wide: 0.012, thick: 0.06, of: 'leather' });
    for (const [y, q] of [[shaft, 0.07], [hub, 0.075]]) kit.turned([[0, -0.04], [q, -0.04], [q, 0.04], [0, 0.04]], { at: [0, y, push + 0.4 * g], tilt: Math.PI / 2, ...steel });
    kit.beam([0, shaft, push + 0.4 * g], [0, shaft, B - 0.8 * g], { wide: 0.04, round: true, ...steel });
    kit.propeller({ at: [0, hub, push], r, blades: o.blades ?? 2 });
    return { top: mid + R, floor };
}
