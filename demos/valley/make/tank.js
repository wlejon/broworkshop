// tank.js — a tank: its hull between its tracks, its turret that goes round on it
// and its gun that is raised in that (world/levers.js), laid to wherever its
// driver looks as it drives (self.js) and fired with F (gunnery.js).
import { known } from "/app/make/parts.js";
import { tracks } from "/app/make/tracks.js";

const SIDE = Math.PI / 2, TURN = 2 * Math.PI;

/** Make the tank `o` with `kit`, its front +z; `round(name, r)` tells how large a wheel is. Returns how high its turret's top is. */
export function tank(kit, o, want, say, { round }) {
    known(o, 'tank', ['long', 'tint', 'trim', 'mark', 'gun', 'speed', 'engine'], say);
    const L = want.number(o.long ?? 5.6, "tank's long", 1.5, 14), u = L / 5.6, G = want.number(o.gun ?? 3, "tank's gun", 0.8, 5), p = (x, y, z) => [x * u, y * u, z * u], r = (line) => line.map(([a, y]) => [a * u, y * u]);
    const paint = { of: 'paint', tint: o.tint ? want.tint(o.tint, "tank's tint") : [0.13, 0.15, 0.07] }, dark = { of: 'paint', tint: paint.tint.map((v) => 0.55 * v) }, trim = { of: 'enamel', tint: o.trim ? want.tint(o.trim, "tank's trim") : [0.05, 0.05, 0.045] }, iron = { of: 'iron' }, steel = { of: 'steel' };
    const box = (k, size, at, look = paint, more = {}) => k.box(p(...size), { at: p(...at), ease: 0.015 * u, ...look, ...more }), side = (k, line, x, thick, look = paint) => k.plate(r(line), { thick: thick * u, at: p(x, 0, 0), yaw: -SIDE, ...look });
    tracks(kit, u, { R: 0.42, far: 1.95, out: 1.24, wide: 0.5, bars: 50, mids: { r: 0.27, at: [-1.4, -0.82, -0.24, 0.34, 0.92, 1.5] }, hull: false }, { paint, trim, iron, steel }, round);
    kit.engine({ fuel: 'diesel', cylinders: 12, layout: 'vee', litres: 22, gears: 4, muffled: 0.35, ...o.engine, at: p(0, 0.8, -1.7), hidden: true, mass: Math.max(400, Math.min(60000, Math.round(30000 * u ** 3))) });

    // Its hull: the belly between the tracks, and over them the deck, its front laid back.
    side(kit, [[-2.2, 0.42], [1.95, 0.42], [2.55, 0.92], [-2.5, 0.92]], 0, 1.96, dark);
    side(kit, [[-2.62, 0.9], [2.5, 0.9], [2.7, 1.0], [1.75, 1.4], [-2.45, 1.4], [-2.68, 1.2]], 0, 1.98);
    for (const s of [-1, 1]) {
        side(kit, [[-2.55, 0.94], [2.3, 0.94], [1.62, 1.34], [-2.4, 1.34], [-2.58, 1.2]], s * 1.24, 0.52);
        // Its guards before and behind, skirts hung along it, and what is stowed on them.
        box(kit, [0.54, 0.025, 0.5], [s * 1.24, 0.93, 2.42], paint, { tilt: 0.28 });
        box(kit, [0.54, 0.025, 0.3], [s * 1.24, 0.9, -2.64], paint, { tilt: -0.35 });
        for (let i = 0; i < 5; i++) box(kit, [0.02, 0.3, 0.86], [s * 1.51, 0.86, -1.95 + 0.9 * i], paint);
        for (let i = 0; i < 5; i++) for (const z of [-0.33, 0.33]) kit.ball(0.018 * u, { at: p(s * 1.522, 0.97, -1.95 + 0.9 * i + z), ...iron });
        box(kit, [0.34, 0.2, 0.8], [s * 1.27, 1.44, -1.6], paint);
        for (const z of [-1.85, -1.35]) box(kit, [0.35, 0.21, 0.04], [s * 1.27, 1.44, z], trim);
        // Lamps under their guards, a hook each, its exhaust.
        kit.turned(r([[0, -0.05], [0.08, -0.05], [0.095, 0.04], [0.085, 0.05], [0, 0.05]]), { at: p(s * 0.86, 1.33, 2.0), tilt: SIDE, ...trim });
        kit.ball(p(0.075, 0.075, 0.02), { at: p(s * 0.86, 1.33, 2.05), of: 'glow', tint: [1, 0.92, 0.72] });
        kit.light({ at: p(s * 0.86, 1.3, 2.25), color: [1, 0.92, 0.75], bright: 0.5, reach: 9 });
        kit.tube([p(s * 0.7, 0.62, 2.22), p(s * 0.7, 0.6, 2.42), p(s * 0.7, 0.7, 2.5), p(s * 0.7, 0.76, 2.4)], 0.032 * u, iron);
        kit.tube([p(s * 0.62, 1.1, -2.5), p(s * 0.62, 1.12, -2.78), p(s * 0.62, 1.3, -2.86)], 0.06 * u, iron);
    }
    for (const s of [-1, 1]) kit.smoke({ at: p(s * 0.62, 1.36, -2.88), wide: 0.1 * u, tall: 1.4, thick: 0.25, dark: 0.7 });
    // Louvres over the engine, spare links on its front, a tow rope and a spade along its side.
    for (let i = 0; i < 9; i++) box(kit, [1.5, 0.03, 0.05], [0, 1.415, -2.25 + 0.11 * i], trim, { tilt: 0.4 });
    for (let i = 0; i < 5; i++) box(kit, [0.24, 0.05, 0.14], [-0.56 + 0.28 * i, 1.22, 2.21], iron, { tilt: 0.4 });
    kit.tube(Array.from({ length: 16 }, (_, i) => p(1.02 + 0.03 * Math.sin(i), 1.43, 1.4 - 0.16 * i)), 0.022 * u, iron);
    kit.beam(p(-1.1, 1.375, -0.9), p(-1.1, 1.375, 0.5), { wide: 0.035 * u, round: true, of: 'oak' });
    box(kit, [0.2, 0.015, 0.28], [-1.1, 1.375, 0.62], steel);
    box(kit, [0.34, 0.1, 0.02], [-0.45, 1.38, 1.78], { of: 'glass' });

    // Its turret, and on it the gun in its mantlet, the commander's cupola with the hatch open, boxes behind and an aerial.
    const Y = 1.4, top = 0.66;
    kit.turned(r([[0, 1.38], [0.98, 1.38], [0.98, 1.45], [0, 1.45]]), trim);
    kit.part('turret', { at: p(0, Y, -0.15), by: 'turn', secs: 9 }, (k) => {
        k.loft([[-1.2, 1.15, 0.36, 0.34], [-0.95, 1.7, 0.54, 0.35], [-0.3, 1.96, 0.6, 0.36], [0.45, 1.76, 0.58, 0.36], [0.95, 1.1, 0.48, 0.35], [1.06, 0.8, 0.4, 0.35]].map((q) => q.map((v) => v * u)), { square: 0.55, ...paint, thick: 0.03 * u });
        const [cx, cz] = [0.42, -0.32];
        k.turned(r([[0.3, 0], [0.36, 0], [0.36, 0.15], [0.33, 0.18], [0.27, 0.18], [0.27, 0]]), { at: p(cx, top - 0.03, cz), ...paint });
        for (let i = 0; i < 6; i++) { const a = TURN * (i + 0.5) / 6; box(k, [0.15, 0.06, 0.02], [cx + 0.355 * Math.sin(a), top + 0.06, cz + 0.355 * Math.cos(a)], { of: 'glass' }, { yaw: a }); }
        k.turned(r([[0, 0], [0.29, 0], [0.3, 0.02], [0.28, 0.045], [0, 0.06]]), { at: p(cx, top + 0.44, cz - 0.36), tilt: -1.35, ...paint });
        k.turned(r([[0, 0], [0.24, 0], [0.24, 0.035], [0, 0.045]]), { at: p(-0.42, top - 0.01, -0.2), ...paint });
        for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.turned(r([[0.04, 0], [0.045, 0.16], [0.03, 0.17], [0, 0.17]]), { at: p(s * (0.86 - 0.05 * i), 0.42, 0.5 + 0.12 * i), yaw: s * 0.5, tilt: 0.85, ...trim });
        box(k, [1.3, 0.3, 0.34], [0, 0.36, -1.36], paint);
        for (const x of [-0.4, 0.4]) box(k, [0.05, 0.32, 0.36], [x, 0.36, -1.36], trim);
        k.tube([p(-0.66, 0.5, -0.85), p(-0.67, 1.3, -0.9), p(-0.69, 2.1, -1.02)], [0.012 * u, 0.008 * u, 0.004 * u], steel);
        if (o.mark) for (const s of [-1, 1]) { const star = Array.from({ length: 10 }, (_, i) => { const a = TURN * i / 10, d = i % 2 ? 0.085 : 0.2; return [d * Math.sin(a), d * Math.cos(a)]; }); k.plate(r(star), { at: p(s * 0.965, 0.36, -0.2), yaw: s * SIDE, thick: 0.012 * u, of: 'paint', tint: want.tint(o.mark, "tank's mark") }); }
    });
    kit.part('gun', { at: p(0, Y + 0.36, 0.85), on: 'turret', by: 'raise', tilt: [0.12, -0.36], secs: 4.5, kicks: 0.42 * u }, (k) => {
        k.loft([[-0.05, 0.7, 0.36, 0], [0.14, 0.62, 0.34, 0], [0.26, 0.34, 0.27, 0]].map((q) => q.map((v) => v * u)), { square: 0.5, ...paint });
        const g = G, line = [[0, 0], [0.1, 0], [0.098, 0.3], [0.078, 0.34], [0.072, 0.52 * g], [0.102, 0.53 * g], [0.102, 0.62 * g], [0.07, 0.63 * g], [0.062, g - 0.2], [0.1, g - 0.19], [0.1, g - 0.12], [0.07, g - 0.11], [0.07, g - 0.08], [0.1, g - 0.07], [0.1, g], [0.045, g], [0.045, g - 0.5], [0, g - 0.5]];
        k.turned(r(line), { at: p(0, 0, 0.16), tilt: SIDE, ...paint });
        k.tube([p(0.2, 0.06, 0.2), p(0.2, 0.06, 0.5)], 0.022 * u, trim);
        k.spot('muzzle', p(0, 0, 0.2 + g), { shoots: 'shot', speed: want.number(o.speed ?? 62, "tank's speed", 10, 90) });
    });
    // (Its driver is seen out of the cupola, and sees from there.)
    kit.spot('driver', p(0.42, Y + 0.1, -0.47), { seat: 0.62 * u, part: 'turret' });
    return (Y + top + 0.15) * u;
}
