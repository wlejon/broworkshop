// hovercraft.js — a hovercraft: a deck on a fat skirt of rubber that air is blown
// under, two seats behind a screen, and at its back the fan in its hoop that
// drives it, with rudders in its wind. It goes over land and water alike
// (works.skims, self.js).
import { known } from "/app/make/parts.js";

const SIDE = Math.PI / 2, TURN = 2 * Math.PI;

/** Make the hovercraft `o` with `kit`, its front +z. Returns how high its hoop is. */
export function hovercraft(kit, o, want, say) {
    known(o, 'hovercraft', ['long', 'tint', 'trim', 'blades', 'engine'], say);
    const L = want.number(o.long ?? 4.4, "hovercraft's long", 2, 14), u = L / 4.4, p = (x, y, z) => [x * u, y * u, z * u], r = (line) => line.map(([a, y]) => [a * u, y * u]);
    const paint = { of: 'enamel', tint: o.tint ? want.tint(o.tint, "hovercraft's tint") : [0.85, 0.2, 0.05] }, trim = { of: 'enamel', tint: o.trim ? want.tint(o.trim, "hovercraft's trim") : [0.9, 0.88, 0.82] }, rubber = { of: 'rubber' }, steel = { of: 'steel' }, dark = { of: 'enamel', tint: [0.03, 0.03, 0.035] };
    /** Round it at `y`, `out` m outside its deck: longer than it is wide, its front rounder than its back. */
    const round = (y, out, n = 40) => Array.from({ length: n }, (_, i) => { const a = TURN * i / n, c = Math.cos(a), s = Math.sin(a), e = c > 0 ? 0.75 : 0.45, q = (v, k) => Math.sign(v) * Math.abs(v) ** k; return p((0.95 + out) * q(s, 0.6), y, (1.95 + out) * q(c, e)); });
    // Its skirt, in its folds, and the bag over them.
    const rows = [[0.02, 0.0], [0.1, 0.12], [0.26, 0.2], [0.42, 0.14], [0.5, -0.02]].map(([y, out]) => { const line = round(y, out, 72).map(([x, , z], i) => { const k = 1 + (i % 2 ? 0.018 : 0) * (1 - y * 2); return [x * k, y * u, z * k]; }); return [...line, line[0]]; });
    kit.sheet(rows, { thick: 0.02 * u, ...rubber });
    kit.tube(round(0.5, 0.02), 0.05 * u, { closed: true, ...trim });
    // The deck, and the body on it: a nose with its screen, sides, and the engine's cover behind.
    const deck = round(0, -0.02).map(([x, , z]) => [x, -z]);
    kit.plate(deck, { thick: 0.08 * u, at: p(0, 0.5, 0), tilt: -SIDE, ...paint });
    kit.loft([[0.7, 1.4, 0.34, 0.68], [1.0, 1.42, 0.4, 0.7], [1.4, 1.2, 0.3, 0.66], [1.82, 0.6, 0.12, 0.58]].map((q) => q.map((v) => v * u)), { square: 0.55, ...paint });
    for (const s of [-1, 1]) {
        kit.box(p(0.1, 0.3, 1.5), { at: p(s * 0.7, 0.68, 0.02), ease: 0.04 * u, ...paint });
        kit.box(p(0.02, 0.07, 1.5), { at: p(s * 0.756, 0.7, 0.02), ease: 0.005 * u, ...trim });
        kit.turned(r([[0, -0.05], [0.075, -0.05], [0.09, 0.04], [0, 0.04]]), { at: p(s * 0.42, 0.78, 1.5), tilt: 1.2, ...steel });
        kit.ball(p(0.072, 0.072, 0.02), { at: p(s * 0.42, 0.79, 1.535), of: 'glow', tint: [1, 0.94, 0.78] });
        kit.light({ at: p(s * 0.42, 0.8, 1.75), color: [1, 0.94, 0.8], bright: 0.5, reach: 9 });
        // (A rail to hold, and cleats.)
        kit.tube([p(s * 0.7, 0.82, -0.7), p(s * 0.7, 1.0, -0.6), p(s * 0.7, 1.0, 0.1), p(s * 0.7, 0.82, 0.2)], 0.018 * u, steel);
        for (const z of [-1.5, 1.1]) kit.box(p(0.05, 0.05, 0.18), { at: p(s * 0.86, 0.56, z), ease: 0.01 * u, ...steel });
    }
    kit.sheet([0, 0.5, 1].map((v) => Array.from({ length: 9 }, (_, i) => { const a = (i / 8 - 0.5) * 1.9; return p((0.68 - 0.06 * v) * Math.sin(a) / Math.sin(0.95), 0.84 + 0.4 * v, 0.5 + 0.42 * Math.cos(a) - 0.24 * v); })), { thick: 0.012 * u, of: 'pane', tint: [0.75, 0.88, 0.95] });
    kit.seat({ at: p(0.32, 0.54, -0.28), wide: 0.5 * u, high: 0.26 * u, back: 0.55 * u, tint: [0.08, 0.08, 0.09], name: 'driver' });
    kit.seat({ at: p(-0.32, 0.54, -0.28), wide: 0.5 * u, high: 0.26 * u, back: 0.55 * u, tint: [0.08, 0.08, 0.09], name: 'seat 1' });
    kit.part('steering', { at: p(0.32, 1.06, 0.36) }, (k) => { k.tube(Array.from({ length: 20 }, (_, i) => p(0.16 * Math.cos(TURN * i / 20), 0, 0.16 * Math.sin(TURN * i / 20))).map(([x, , z]) => [x, z, 0]), 0.014 * u, { closed: true, ...dark }); k.beam(p(-0.15, 0, 0), p(0.15, 0, 0), { wide: 0.025 * u, ...dark }); });
    kit.tube([p(0.32, 1.06, 0.37), p(0.32, 0.8, 0.66)], 0.018 * u, dark);
    // Its engine, and what that turns.
    kit.engine({ fuel: 'petrol', cylinders: 4, layout: 'flat', litres: 1.6, gears: 1, muffled: 0.35, ...o.engine, at: p(0, 0.56, -0.95), hidden: false, size: 0.9 * u, mass: Math.max(120, Math.round(600 * u ** 3)) });
    const F = [0, 1.38, -1.62], R = 0.74;
    kit.turned(r([[R + 0.02, -0.15], [R + 0.07, -0.13], [R + 0.08, 0.1], [R + 0.05, 0.16], [R + 0.02, 0.1], [R + 0.02, -0.15]]), { at: p(...F), tilt: SIDE, ...paint });
    for (const a of [SIDE, SIDE + TURN / 3, SIDE - TURN / 3]) kit.beam(p(F[0], F[1], F[2] + 0.1), p(F[0] + (R + 0.04) * Math.cos(a), F[1] + (R + 0.04) * Math.sin(a), F[2] + 0.1), { wide: 0.035 * u, round: true, ...steel });
    // (A wire guard before it.)
    for (const q of [0.25, 0.45, 0.65]) kit.tube(Array.from({ length: 32 }, (_, i) => p(F[0] + q * Math.cos(TURN * i / 32), F[1] + q * Math.sin(TURN * i / 32), F[2] + 0.14)), 0.006 * u, { closed: true, ...steel });
    for (const s of [-1, 1]) kit.beam(p(s * 0.5, 0.52, F[2]), p(s * 0.62, F[1] - 0.45, F[2]), { wide: 0.06 * u, ...steel });
    kit.propeller({ at: p(...F), r: 0.7 * u, blades: Math.round(want.number(o.blades ?? 4, "hovercraft's blades", 2, 6)), tint: [0.05, 0.05, 0.055] });
    for (const x of [-0.32, 0, 0.32]) kit.box([0.03 * u, 1.3 * u * Math.sqrt(1 - (x / R) ** 2), 0.3 * u], { at: p(x, F[1], F[2] - 0.34), ease: 0.01 * u, ...trim });
    for (const s of [-1, 1]) kit.beam(p(-0.5, F[1] + s * 0.5, F[2] - 0.2), p(0.5, F[1] + s * 0.5, F[2] - 0.2), { wide: 0.03 * u, round: true, ...steel });
    for (const s of [-1, 1]) kit.beam(p(s * 0.5, F[1] + 0.5, F[2] - 0.2), p(s * 0.5, F[1] + 0.5, F[2] + 0.02), { wide: 0.03 * u, round: true, ...steel });
    for (const s of [-1, 1]) kit.beam(p(s * 0.5, F[1] - 0.5, F[2] - 0.2), p(s * 0.5, F[1] - 0.5, F[2] + 0.02), { wide: 0.03 * u, round: true, ...steel });
    return (F[1] + R + 0.08) * u;
}
