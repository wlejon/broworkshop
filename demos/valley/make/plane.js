// plane.js — an aeroplane from its proportions: a hull with an open cockpit,
// one wing to three with their struts and wires, a tail, an engine with its
// propeller, and wheels it stands back on.
import { numbersOf } from "/app/make/engine.js";
import { known, loft, seat, wing } from "/app/make/parts.js";

const KNOWN = ['long', 'span', 'wings', 'tint', 'trim', 'blades', 'engine'];

/**
 * Make the plane `o` with `kit`, its nose at +z. Its place is 'pilot', its propeller the part
 * 'prop', its wheels 'wheel 1'...: on them it stands, its tail down. Returns { cockpit }: how high one looks out of it.
 */
export function plane(kit, o, want, say) {
    known(o, 'plane', KNOWN, say);
    const L = want.number(o.long ?? 6.5, "plane's long", 3, 20), span = want.number(o.span ?? 1.3 * L, "plane's span", 4, 30), wings = Math.round(want.number(o.wings ?? 2, "plane's wings", 1, 3)), k = L / 6.5, paint = { of: 'enamel', tint: o.tint ?? [0.7, 0.09, 0.07] }, trim = { of: 'enamel', tint: o.trim ?? [0.9, 0.87, 0.78] }, steel = { of: 'steel' }, wood = { of: 'oak', tint: [0.4, 0.26, 0.15] };
    const mid = 1.42 * k, z = (f) => f * L, seats = z(-0.1), hole = [z(-0.17), z(-0.03)];
    const hull = loft(kit, [[-0.5, 0.06, 0.3, 0.16], [-0.36, 0.34, 0.5, 0.08], [-0.17, 0.74, 0.88, 0.01], [-0.03, 0.88, 1.02, 0], [0.12, 0.94, 1.04, 0], [0.3, 0.96, 1.0, 0], [0.39, 0.92, 0.92, 0]].map(([f, w, h, y]) => [z(f), w * k, h * k, mid + y * k]), { square: 0.3, open: hole, gap: 0.62, ...paint }, want, say);

    // The engine: its cowl, the heads of its cylinders round the hub, and the propeller, clear of the ground.
    kit.turned([[0.3, 0], [0.5, 0], [0.52, 0.1], [0.51, 0.34], [0.46, 0.45], [0.4, 0.47], [0.37, 0.42], [0.36, 0.1]].map(([r, y]) => [r * k, y * k]), { at: [0, mid, z(0.385)], tilt: Math.PI / 2, ...trim });
    const runs = numbersOf({ cylinders: 7, layout: 'radial', litres: 9 * k ** 3, idle: 450, redline: 2200, muffled: 0.15, pipe: 0.6, ...o.engine }, want, say), heads = runs.cylinders || 7;
    kit.engine({ cylinders: 7, layout: 'radial', litres: 9 * k ** 3, idle: 450, redline: 2200, muffled: 0.15, pipe: 0.6, ...o.engine, hidden: true, gears: 1, mass: Math.round(420 * k ** 2) });
    for (let i = 0; i < heads; i++) { const a = 2 * Math.PI * i / heads; kit.tube([0.1, 0.34].map((r) => [r * k * Math.cos(a), mid + r * k * Math.sin(a), z(0.425)]), 0.065 * k, { of: 'iron' }); }
    kit.turned([[0, 0], [0.16 * k, 0], [0.13 * k, 0.3 * k], [0, 0.3 * k]], { at: [0, mid, z(0.4)], tilt: Math.PI / 2, ...steel });
    kit.propeller({ at: [0, mid, z(0.465)], r: Math.min(1.1 * k, mid - 0.3 * k), blades: o.blades ?? 2 });

    // Its wings, the upper a little before the lower, held to one another and to the hull.
    const chord = Math.min(1.35 * k, 0.24 * span), up = 1.18 * k, zw = z(0.13), levels = wings === 1 ? [-0.36 * k] : wings === 2 ? [-0.4 * k, up] : [-0.4 * k, 0.4 * k, up], rise = 0.018 * span, ahead = (i) => (wings > 1 ? (i / (levels.length - 1)) * 0.28 * k : 0);
    for (const [i, y] of levels.entries()) wing(kit, { at: [0, mid + y, zw + ahead(i)], span: span * (i || wings === 1 ? 1 : 0.94), chord, thick: 0.1, taper: wings === 1 ? 0.62 : 0.95, rise: wings === 1 ? 3 * rise : rise, ...paint }, want, say);
    if (wings > 1) for (const s of [-1, 1]) {
        for (const f of span > 11 ? [0.4, 0.75] : [0.68]) {
            const x = s * f * span / 2, h = f * rise, foot = (d) => [x, mid + levels[0] + h, zw + d * chord], head = (d) => [x, mid + up + h, zw + ahead(levels.length - 1) + d * chord];
            for (const d of [0.2, -0.28]) kit.beam(foot(d), head(d), { wide: 0.035 * k, thick: 0.075 * k, ...wood });
            for (const d of [0.1, -0.1]) { kit.tube([foot(d), [s * 0.3 * k, mid + up, zw + ahead(levels.length - 1) + d * chord]], 0.004, steel); kit.tube([head(d), [s * 0.4 * k, mid + levels[0], zw + d * chord]], 0.004, steel); }
        }
        for (const d of [0.22, -0.2]) kit.beam([s * 0.36 * k, mid + 0.38 * k, zw + d * chord + 0.1 * k], [s * 0.5 * k, mid + up, zw + ahead(levels.length - 1) + d * chord], { wide: 0.03 * k, thick: 0.06 * k, ...wood });
    }
    // A roundel on each of its sides, and a band before its tail.
    for (const s of [-1, 1]) for (const [r, tint] of [[0.21, trim.tint], [0.14, [0.1, 0.2, 0.5]], [0.07, trim.tint]]) { const [x, y] = hull.point(z(-0.25), 0.5, s); kit.turned([[0, 0], [r * k, 0], [r * k, 0.006 + (0.21 - r) * 0.05], [0, 0.006 + (0.21 - r) * 0.05]], { at: [x - s * 0.02 * k, y, z(-0.25)], roll: -s * Math.PI / 2, yaw: -s * 0.12, of: 'enamel', tint }); }

    // Its tail.
    wing(kit, { at: [0, mid + 0.2 * k, z(-0.44)], span: 0.34 * span, chord: 0.75 * k, thick: 0.07, taper: 0.7, sweep: 0.12 * k, ...paint }, want, say);
    wing(kit, { at: [0, mid + 0.2 * k, z(-0.445)], span: 0.92 * k, chord: 0.8 * k, thick: 0.07, taper: 0.6, sweep: 0.2 * k, up: true, ...trim }, want, say);

    // Where one sits: in it to one's shoulders, behind a little screen.
    const rim = hull.point(seats, 0.69)[1], sit = rim + 0.36 - 0.75;
    seat(kit, { at: [0, sit - 0.22, seats - 0.06], high: 0.22, wide: 0.46 * k, back: 0.5, tint: [0.34, 0.21, 0.12], name: 'pilot' }, want, say);
    const round = (u, t) => hull.point(hole[0] + (hole[1] - hole[0]) * t, u, 1), at = (t, s) => { const [x, y, c] = round(0.69, t); return [s * x, y, c]; };
    for (const s of [-1, 1]) kit.tube([0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => at(t, s)), 0.026 * k, { of: 'leather' });
    for (const t of [0, 1]) kit.tube([0.69, 0.78, 0.88, 1].map((u) => round(u, t)).concat([0.88, 0.78, 0.69].map((u) => { const [x, y, c] = round(u, t); return [-x, y, c]; })), 0.026 * k, { of: 'leather' });
    const fore = hull.point(hole[1], 1)[1];
    kit.box([0.6 * k, 0.26 * k, 0.04], { at: [0, fore - 0.22 * k, hole[1] - 0.04 * k], ...wood });
    for (const x of [-0.16, 0, 0.16]) kit.turned([[0, 0], [0.055 * k, 0], [0.055 * k, 0.012], [0, 0.012]], { at: [x * k, fore - 0.19 * k, hole[1] - 0.065 * k], tilt: -Math.PI / 2, of: 'bone' });
    kit.tube([[0, sit - 0.25, seats + 0.34], [0, sit + 0.2, seats + 0.28]], 0.016, { of: 'steel' });
    kit.part('glass', {}, (p) => p.sheet([0, 1].map((t) => [-1, -0.6, 0, 0.6, 1].map((u) => [u * (0.3 - 0.05 * t) * k, fore + (t ? 0.26 * (1 - 0.25 * u * u) : -0.02 - 0.1 * u * u) * k, hole[1] + (0.16 * (1 - u * u) - 0.12 * t) * k])), { of: 'glass', thick: 0.008 }));

    // What it stands on.
    const r = 0.3 * k, zg = z(0.19);
    for (const s of [-1, 1]) {
        for (const d of [0.34, -0.3]) kit.beam([s * 0.3 * k, mid - 0.42 * k, zg + d * k], [s * 0.66 * k, r, zg], { wide: 0.04 * k, thick: 0.07 * k, ...wood });
        kit.wheel({ at: [s * 0.74 * k, r, zg], r, broad: 0.13 * k, spokes: 0, tint: trim.tint, of: 'enamel' });
    }
    kit.tube([[-0.72 * k, r, zg], [0.72 * k, r, zg]], 0.022 * k, steel);
    const low = mid - 0.28 * k;
    kit.beam([0, mid + 0.02 * k, z(-0.42)], [0, low, z(-0.455)], { wide: 0.035 * k, ...steel });
    kit.wheel({ at: [0, low, z(-0.46)], r: 0.1 * k, broad: 0.06 * k, spokes: 0 });
    return { cockpit: Math.round((sit + 0.75) * 100) / 100 };
}
