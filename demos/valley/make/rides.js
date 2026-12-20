// rides.js — small things to ride: a witch's broom, a flying saucer whose rim
// goes round (the role turns), and a go-kart on its bare frame.
import { known } from "/app/make/parts.js";

const SIDE = Math.PI / 2, TURN = 2 * Math.PI;

/** Make the broom `o` with `kit`, its handle going before, +z. Returns how high one sits on it. */
export function broom(kit, o, want, say) {
    known(o, 'broom', ['long', 'tint', 'ribbon', 'lamp'], say);
    const L = want.number(o.long ?? 2.2, "broom's long", 1, 8), u = L / 2.2, y0 = Math.max(0, kit.ground(0, 0)) + 0.46, p = (x, y, z) => [x * u, y0 + y * u, z * u], { chance } = kit;
    const stick = { of: 'bark', tint: o.tint ? want.tint(o.tint, "broom's tint") : [0.26, 0.16, 0.09] }, band = { of: 'cloth', tint: o.ribbon ? want.tint(o.ribbon, "broom's ribbon") : [0.3, 0.05, 0.4] };
    // A crooked stick, with a knot or two.
    const line = [[0, 0.015, -0.55], [0.012, 0, -0.2], [-0.014, 0.012, 0.15], [0.016, 0.03, 0.5], [-0.004, 0.085, 0.85], [0.01, 0.16, 1.1]];
    kit.tube(line.map((v) => p(...v)), [0.024, 0.026, 0.023, 0.022, 0.019, 0.015].map((v) => v * u), stick);
    for (const [x, y, z, s] of [[0.02, 0.025, 0.3, 0.02], [-0.016, 0.055, 0.68, 0.016]]) kit.ball(s * u, { at: p(x, y, z), ...stick });
    // Its twigs, bound twice, spread and blown a little upward at their ends.
    for (let i = 0; i < 130; i++) {
        const a = TURN * chance(), q = Math.sqrt(chance()), out = 0.2 * q, long = 0.5 + 0.16 * chance() - 0.1 * q, k = 0.7 + 0.6 * chance(), s = Math.sin(a), c = Math.cos(a);
        kit.tube([p(0.026 * q * s, 0.012 + 0.026 * q * c, -0.42), p(0.045 * q * s, 0.012 + 0.045 * q * c, -0.52), p(0.8 * out * s, 0.01 + 0.8 * out * c, -0.52 - 0.5 * long), p(0.72 * out * s + 0.02 * (chance() - 0.5), 0.03 + 0.72 * out * c, -0.52 - long)], [0.0055, 0.006, 0.005, 0.0025].map((v) => v * u), { of: 'thatch', tint: [0.5 * k, 0.33 * k, 0.14 * k] });
    }
    for (const z of [-0.45, -0.5]) kit.tube(Array.from({ length: 16 }, (_, i) => p(0.044 * Math.sin(TURN * i / 16), 0.012 + 0.044 * Math.cos(TURN * i / 16), z)), 0.011 * u, { closed: true, ...band });
    kit.sheet(Array.from({ length: 10 }, (_, i) => { const t = i / 9; return [-0.022, 0.022].map((e) => p(0.05 + 0.1 * t + 0.02 * Math.sin(7 * t), -0.02 - 0.05 * t + e + 0.02 * Math.sin(9 * t), -0.48 - 0.42 * t)); }), { thick: 0.004, ...band });
    // A cushion to sit on, and a small lamp before.
    kit.box([0.17 * u, 0.045 * u, 0.36 * u], { at: p(0, 0.04, -0.05), ease: 0.02 * u, ...band });
    if (o.lamp !== false) {
        kit.beam(p(0, 0.12, 0.98), p(0, -0.02, 0.98), { wide: 0.007 * u, round: true, of: 'iron' });
        kit.turned([[0, -0.16], [0.045, -0.16], [0.05, -0.145], [0.012, -0.03], [0.012, -0.01], [0, -0.01]].map(([a, y]) => [a * u, y * u]), { at: p(0, 0, 0.98), of: 'iron' });
        kit.ball([0.036 * u, 0.045 * u, 0.036 * u], { at: p(0, -0.19, 0.98), of: 'glow', tint: [1, 0.72, 0.3] });
        kit.light({ at: p(0, -0.19, 1.08), color: [1, 0.72, 0.38], bright: 0.4, reach: 6 });
    }
    kit.spot('rider', p(0, 0.055 - 0.4 / u, -0.05), { seat: 0.4 });
    return 0.055 * u + y0;
}

/** Make the flying saucer `o` with `kit`. Returns how high it is. */
export function saucer(kit, o, want, say) {
    known(o, 'saucer', ['wide', 'tint', 'glow', 'lights', 'alien'], say);
    const W = want.number(o.wide ?? 5, "saucer's wide", 2, 24), u = W / 5, p = (x, y, z) => [x * u, y * u, z * u], r = (line) => line.map(([a, y]) => [a * u, y * u]), n = Math.round(want.number(o.lights ?? 16, "saucer's lights", 0, 48));
    const skin = { of: 'steel', tint: o.tint ? want.tint(o.tint, "saucer's tint") : [0.66, 0.69, 0.72] }, dark = { of: 'enamel', tint: [0.05, 0.055, 0.065] }, glow = o.glow ?? [0.3, 1, 0.55];
    // Its hull, above and below, with seams; its rim goes round, and the lamps on it.
    kit.turned(r([[0, 0.72], [0.9, 0.74], [1.7, 0.94], [2.26, 1.14], [2.26, 1.24], [1.7, 1.42], [1.2, 1.56], [1.12, 1.6], [1.05, 1.56], [0.9, 1.22], [0, 1.2]]), skin);
    for (const [a, y] of [[1.72, 1.418], [1.72, 0.944]]) kit.tube(Array.from({ length: 48 }, (_, i) => p(a * Math.sin(TURN * i / 48), y, a * Math.cos(TURN * i / 48))), 0.012 * u, { closed: true, ...dark });
    for (let i = 0; i < 12; i++) { const a = TURN * (i + 0.5) / 12, q = (d, y) => p(d * Math.sin(a), y, d * Math.cos(a)); kit.tube([q(1.2, 1.565), q(1.7, 1.425), q(2.24, 1.25)], 0.007 * u, dark); }
    kit.part('rim', { at: p(0, 1.19, 0) }, (k) => {
        k.turned(r([[2.24, -0.07], [2.44, -0.05], [2.5, 0], [2.44, 0.05], [2.24, 0.07], [2.24, -0.07]]), skin);
        for (let i = 0; i < n; i++) { const a = TURN * i / n; k.ball([0.075 * u, 0.055 * u, 0.04 * u], { at: p(2.47 * Math.sin(a), 0, 2.47 * Math.cos(a)), yaw: a, of: 'glow', tint: [glow, [1, 0.75, 0.2], [1, 0.12, 0.1]][i % (n % 3 ? 2 : 3)] }); }
    });
    // Its engine under it, three rings of light in each other; and the legs it stands on.
    for (const [a, y, t] of [[0.75, 0.73, 0.045], [0.5, 0.715, 0.035], [0.25, 0.71, 0.03]]) kit.tube(Array.from({ length: 36 }, (_, i) => p(a * Math.sin(TURN * i / 36), y, a * Math.cos(TURN * i / 36))), t * u, { closed: true, of: 'glow', tint: glow });
    kit.light({ at: p(0, 0.35, 0), color: glow, bright: 1.6, reach: 7 * Math.sqrt(u) });
    for (let i = 0; i < 3; i++) { const a = TURN * (i + 0.5) / 3, q = (d, y) => p(d * Math.sin(a), y, d * Math.cos(a)); kit.tube([q(1.25, 0.86), q(1.62, 0.1)], [0.05 * u, 0.035 * u], skin); kit.turned(r([[0, 0], [0.2, 0], [0.17, 0.05], [0.06, 0.08], [0, 0.08]]), { at: q(1.62, 0.02), ...dark }); }
    // The cabin: a seat at its panel, under a bubble of glass.
    kit.turned(r([[1.02, 1.55], [1.13, 1.57], [1.14, 1.63], [1.02, 1.64], [1.02, 1.55]]), dark);
    kit.turned(r(Array.from({ length: 13 }, (_, i) => { const t = SIDE * i / 12; return [1.05 * Math.cos(t), 1.6 + 0.98 * Math.sin(t)]; })), { of: 'pane', tint: [0.8, 0.95, 1] });
    kit.seat({ at: p(0, 1.2, -0.22), wide: 0.5 * u, high: 0.3 * u, back: 0.5 * u, tint: [0.12, 0.13, 0.16], name: 'driver' });
    kit.box(p(0.9, 0.06, 0.34), { at: p(0, 1.72, 0.56), tilt: -0.45, ease: 0.02 * u, ...dark });
    kit.box(p(0.3, 0.42, 0.14), { at: p(0, 1.44, 0.62), ease: 0.02 * u, ...dark });
    for (let i = 0; i < 14; i++) kit.ball(0.016 * u, { at: p(-0.36 + 0.12 * (i % 7), 1.745 + (i > 6 ? 0.05 : 0), 0.53 - (i > 6 ? -0.1 : 0)), of: 'glow', tint: [[1, 0.2, 0.1], [0.2, 1, 0.4], [1, 0.8, 0.2], [0.3, 0.6, 1]][(i * 3) % 4] });
    kit.turned(r([[0, 0], [0.05, 0], [0.04, 0.02], [0.012, 0.04], [0.012, 0.2], [0, 0.2]]), { at: p(0.36, 1.69, 0.46), ...skin });
    kit.ball(0.03 * u, { at: p(0.36, 1.9, 0.46), of: 'glow', tint: [1, 0.15, 0.1] });
    kit.light({ at: p(0, 2.2, 0.3), color: [0.8, 0.95, 1], bright: 0.35, reach: 3 * u });
    kit.tube([p(0, 2.56, 0), p(0, 2.95, 0)], 0.012 * u, skin);
    kit.ball(0.045 * u, { at: p(0, 2.97, 0), of: 'glow', tint: glow });
    kit.hum({ pitch: 0.9, loud: 1.2 });
    return 3 * u;
}

/** Make the go-kart `o` with `kit`, its front +z. Returns how long it is. */
export function kart(kit, o, want, say) {
    known(o, 'kart', ['long', 'tint', 'number', 'engine'], say);
    const L = want.number(o.long ?? 1.9, "kart's long", 1.2, 6), u = L / 1.9, p = (x, y, z) => [x * u, y * u, z * u], paint = { of: 'enamel', tint: o.tint ? want.tint(o.tint, "kart's tint") : [0.04, 0.16, 0.62] }, steel = { of: 'steel' }, black = { of: 'enamel', tint: [0.025, 0.025, 0.03] }, white = { of: 'enamel', tint: [0.88, 0.87, 0.82] };
    const tube = (line, r, look = paint) => kit.tube(line.map((v) => p(...v)), r * u, look), zf = 0.6, zr = -0.5, wf = 0.56, wr = 0.62;
    // The frame, bent of tube, and its floor.
    for (const s of [-1, 1]) {
        tube([[s * 0.2, 0.1, 0.82], [s * 0.21, 0.1, 0.5], [s * 0.33, 0.1, 0.1], [s * 0.34, 0.1, -0.35], [s * 0.3, 0.13, -0.66]], 0.016);
        // (Its side pods, and the bars they are on.)
        tube([[s * 0.33, 0.1, 0.22], [s * 0.6, 0.12, 0.2], [s * 0.62, 0.12, -0.14], [s * 0.34, 0.1, -0.2]], 0.012, steel);
        kit.loft([[-0.2, 0.14, 0.15, 0.17], [0, 0.17, 0.17, 0.175], [0.2, 0.15, 0.13, 0.16], [0.3, 0.07, 0.06, 0.14]].map((q) => q.map((v) => v * u)), { at: p(s * 0.54, 0, 0), square: 0.5, ...paint });
        kit.box(p(0.012, 0.035, 0.34), { at: p(s * 0.625, 0.18, 0), ease: 0.004 * u, ...white });
        tube([[s * 0.2, 0.1, zf], [s * (wf - 0.06), 0.13, zf]], 0.014, steel);
        tube([[s * 0.08, 0.15, zf - 0.1], [s * (wf - 0.07), 0.14, zf - 0.07]], 0.007, steel);
        // (And its pedals.)
        kit.box(p(0.07, 0.12, 0.012), { at: p(s * 0.13, 0.2, 0.7), tilt: -0.5, ease: 0.004 * u, ...steel });
    }
    for (const z of [0.82, 0.35, -0.2, -0.6]) { const x = z > 0.6 ? 0.2 : z > 0.2 ? 0.25 : 0.335; tube([[-x, 0.1, z], [x, 0.1, z]], 0.014); }
    kit.box(p(0.46, 0.008, 0.98), { at: p(0, 0.088, 0.32), ...steel });
    // Its nose with its number, the bumpers.
    kit.loft([[0.78, 0.86, 0.09, 0.125], [0.88, 0.82, 0.1, 0.125], [0.97, 0.6, 0.07, 0.115], [1.0, 0.4, 0.03, 0.11]].map((q) => q.map((v) => v * u)), { square: 0.4, ...paint });
    kit.loft([[0.46, 0.12, 0.03, 0.47], [0.58, 0.21, 0.035, 0.42], [0.74, 0.22, 0.045, 0.29], [0.86, 0.2, 0.04, 0.18]].map((q) => q.map((v) => v * u)), { square: 0.4, ...paint });
    kit.box(p(0.17, 0.15, 0.008), { at: p(0, 0.4, 0.685), tilt: -0.85, ease: 0.003 * u, ...white });
    const digits = String(Math.round(want.number(o.number ?? 7, "kart's number", 0, 9))), bars = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' }[digits], place = { a: [0, 1, 1], b: [-1, 0.5, 0], c: [-1, -0.5, 0], d: [0, -1, 1], e: [1, -0.5, 0], f: [1, 0.5, 0], g: [0, 0, 1] };
    for (const b of bars) { const [x, y, flat] = place[b], t = 0.048 * y; kit.box(flat ? p(0.062, 0.014, 0.006) : p(0.014, 0.05, 0.006), { at: p(-0.024 * x, 0.404 + t * Math.cos(0.85), 0.691 - t * Math.sin(0.85)), tilt: -0.85, ...black }); }
    tube([[-0.5, 0.13, zr - 0.2], [-0.45, 0.2, zr - 0.3], [0.45, 0.2, zr - 0.3], [0.5, 0.13, zr - 0.2]], 0.016, steel);
    // The seat, a shell; the wheel to steer by.
    kit.sheet([[0.2, 0.1], [0.06, 0.1], [-0.1, 0.11], [-0.2, 0.2], [-0.27, 0.38], [-0.32, 0.56]].map(([z, y], i) => Array.from({ length: 9 }, (_, j) => { const a = (j / 8 - 0.5) * 2; return p(0.2 * a, y + [0.02, 0.07, 0.12, 0.08, 0.03, 0][i] * a * a, z + [0, 0, 0.02, 0.12, 0.14, 0.08][i] * a * a); })), { thick: 0.016 * u, ...black });
    kit.spot('driver', p(0, 0.02, 0.0), { seat: 0.11 * u });
    tube([[0, 0.12, 0.62], [0, 0.46, 0.34]], 0.011, steel);
    kit.part('steering', { at: p(0, 0.47, 0.33), tilt: -0.75 }, (k) => { k.tube(Array.from({ length: 22 }, (_, i) => p(0.145 * Math.cos(TURN * i / 22), 0.145 * Math.sin(TURN * i / 22), 0)), 0.013 * u, { closed: true, ...black }); for (const a of [SIDE + Math.PI, 0.4, Math.PI - 0.4]) k.beam([0, 0, 0], p(0.14 * Math.cos(a), 0.14 * Math.sin(a), 0), { wide: 0.025 * u, thick: 0.006 * u, ...steel }); });
    // Its small engine beside the driver, the pipe from it, the tank, the axle it turns.
    kit.engine({ fuel: 'petrol', cylinders: 1, litres: 0.2, gears: 1, muffled: 0.15, pipe: 0.8, ...o.engine, at: p(0.44, 0.12, -0.36), hidden: false, size: 1.25 * u, mass: Math.max(90, Math.round(170 * u ** 3)) });
    kit.tube([p(0.44, 0.3, -0.28), p(0.5, 0.24, -0.5), p(0.36, 0.22, -0.72), p(0.05, 0.22, -0.74)], [0.018, 0.028, 0.045, 0.02].map((v) => v * u), steel);
    kit.box(p(0.13, 0.13, 0.17), { at: p(0, 0.165, 0.36), ease: 0.04 * u, ...white });
    kit.turned([[0, 0], [0.028, 0], [0.028, 0.025], [0, 0.028]].map(([a, y]) => [a * u, y * u]), { at: p(0, 0.23, 0.32), ...black });
    tube([[-wr, 0.14, zr], [wr, 0.14, zr]], 0.018, steel);
    kit.turned([[0, -0.006], [0.085, -0.006], [0.085, 0.006], [0, 0.006]].map(([a, y]) => [a * u, y * u]), { at: p(-0.28, 0.14, zr), roll: SIDE, ...steel });
    for (const s of [-1, 1]) {
        kit.wheel({ at: p(s * wf, 0.125, zf), r: 0.125 * u, broad: 0.13 * u, spokes: 3 });
        kit.wheel({ at: p(s * wr, 0.14, zr), r: 0.14 * u, broad: 0.2 * u, spokes: 3 });
    }
    return L;
}
