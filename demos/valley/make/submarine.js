// submarine.js — a submarine as she lies on the water, y 0: her hull half under it,
// riveted in rings, with lit ports along her, the tower one steers her from, its
// periscope, planes, rudders, and the screw that turns as she goes.
import { known } from "/app/make/parts.js";

const SIDE = Math.PI / 2, TURN = 2 * Math.PI;

/** Make the submarine `o` with `kit`, her bow +z. Returns how high her tower is over the water. */
export function submarine(kit, o, want, say) {
    known(o, 'submarine', ['long', 'tint', 'trim', 'glow', 'engine'], say);
    const L = want.number(o.long ?? 7, "submarine's long", 2.5, 24), u = L / 7, p = (x, y, z) => [x * u, y * u, z * u], r = (line) => line.map(([a, y]) => [a * u, y * u]);
    const paint = { of: 'enamel', tint: o.tint ? want.tint(o.tint, "submarine's tint") : [0.62, 0.4, 0.02] }, trim = o.trim ? { of: 'enamel', tint: want.tint(o.trim, "submarine's trim") } : { of: 'gold', tint: [0.42, 0.25, 0.08] }, glow = o.glow ?? [1, 0.85, 0.55], iron = { of: 'iron' };
    const R = 0.8, sit = 0.12, hull = [[-3.4, 0.14], [-3.1, 0.42], [-2.5, 0.92], [-1.7, 1.36], [-0.6, 1.6], [0.9, 1.6], [2.0, 1.44], [2.8, 1.02], [3.25, 0.55], [3.4, 0.16]], wide = (z) => { const i = Math.max(1, hull.findIndex(([q]) => q >= z)), [a, b] = [hull[i - 1], hull[i]]; return (a[1] + (b[1] - a[1]) * (z - a[0]) / (b[0] - a[0])) / 2; };
    kit.engine({ fuel: 'electric', power: 60, ...o.engine, at: p(0, sit - 0.3, -1.6), hidden: true, mass: Math.max(200, Math.min(60000, Math.round(9000 * u ** 3))) });
    kit.loft(hull.map(([z, d]) => [z * u, d * u, d * u, sit * u]), { square: 0.02, ...paint, thick: 0.03 * u });
    // Rings of her plates with their rivets, and a keel.
    for (const z of [-2.2, -1.2, -0.2, 0.8, 1.8]) {
        const d = wide(z) + 0.004;
        kit.turned(r([[d - 0.02, -0.04], [d + 0.016, -0.03], [d + 0.016, 0.03], [d - 0.02, 0.04]]), { at: p(0, sit, z), tilt: SIDE, ...trim });
        for (let i = 0; i < 22; i++) { const a = TURN * i / 22; kit.ball(0.016 * u, { at: p((d + 0.018) * Math.sin(a), sit + (d + 0.018) * Math.cos(a), z), ...trim }); }
    }
    kit.box(p(0.16, 0.18, 3.8), { at: p(0, sit - R - 0.02, -0.2), ease: 0.04 * u, ...trim });
    // Her ports, three to a side and one great one at her bow.
    const port = (at, size, look) => { kit.turned(r([[0, -0.04], [1.3 * size, -0.04], [1.36 * size, 0.02], [1.2 * size, 0.06], [size, 0.04], [size, 0.01], [0, 0.01]]), { at: p(...at), ...look, ...trim }); kit.ball(p(size, size, size).map((v, i) => (i === 1 ? 0.35 * v : v)), { at: p(...at), ...look, of: 'glow', tint: glow }); };
    for (const s of [-1, 1]) for (const z of [-0.7, 0.3, 1.3]) port([s * (wide(z) * Math.cos(0.3) - 0.01), sit + wide(z) * Math.sin(0.3), z], 0.15, { roll: -s * (SIDE - 0.3) });
    port([0, sit + 0.14, 3.1], 0.2, { tilt: SIDE - 0.15 });
    for (const s of [-1, 1]) { kit.turned(r([[0, -0.12], [0.08, -0.1], [0.12, 0.02], [0.11, 0.04], [0, 0.04]]), { at: p(0.46 * s, sit + 0.5, 2.5), tilt: SIDE, ...trim }); kit.ball(p(0.1, 0.1, 0.03), { at: p(0.46 * s, sit + 0.5, 2.55), of: 'glow', tint: [1, 0.96, 0.85] }); kit.light({ at: p(0.46 * s, sit + 0.5, 2.9), color: [1, 0.95, 0.8], bright: 0.7, reach: 12 }); }
    // Her tower, with a place to stand in behind its screen, and what stands on it.
    const T = sit + R - 0.06, tower = [[-0.85, 0.12], [-0.6, 0.5], [0, 0.72], [0.45, 0.62], [0.72, 0.16]], outline = [...tower.map(([z, w]) => [w / 2, z]), ...tower.toReversed().map(([z, w]) => [-w / 2, z])];
    const ring = (y, k = 1) => [...outline, outline[0]].map(([x, z]) => p(k * x, y, k * z - 0.1));
    kit.sheet([0, 0.35, 0.75, 1.0].map((h) => ring(T - 0.12 + h, 1 - 0.06 * h)), { ...paint, thick: 0.03 * u });
    kit.tube(ring(T + 0.88, 0.94), 0.024 * u, { ...trim });
    kit.box(p(0.46, 0.04, 0.9), { at: p(0, T + 0.18, -0.1), ...iron });
    kit.spot('bridge', p(0, T + 0.2, -0.2), {});
    kit.tube([p(0.1, T + 0.2, 0.28), p(0.1, T + 1.55, 0.28), p(0.1, T + 1.64, 0.34), p(0.1, T + 1.64, 0.46)], 0.045 * u, trim);
    kit.ball(p(0.04, 0.04, 0.012), { at: p(0.1, T + 1.64, 0.47), of: 'glass' });
    kit.tube([p(-0.14, T + 0.2, -0.5), p(-0.14, T + 1.25, -0.52)], 0.02 * u, trim);
    kit.ball(0.045 * u, { at: p(-0.14, T + 1.28, -0.52), of: 'glow', tint: [1, 0.15, 0.08] });
    kit.turned(r([[0.03, 0], [0.035, 0.1], [0.09, 0.14], [0.095, 0.16], [0, 0.16]]), { at: p(0.12, T + 0.4, 0.36), ...trim });
    for (const s of [-1, 1]) {
        // Rails along her deck, planes before and behind.
        const rail = Array.from({ length: 9 }, (_, i) => { const z = -2.1 + 0.5 * i, d = wide(z); return [0.42 * d * s, sit + d * 0.9, z]; }), above = rail.map(([x, y, z]) => p(x, Math.max(y, sit + 0.5) + 0.34, z));
        kit.tube(above, 0.012 * u, trim);
        for (const [i, [x, y, z]] of rail.entries()) if (i % 2 === 0) kit.tube([p(x, y - 0.04, z), above[i]], 0.01 * u, trim);
        for (const [z, w] of [[1.9, 0.75], [-2.55, 0.8]]) { const d = wide(z) - 0.08; kit.plate(r([[0, -0.28], [w, -0.18], [w + 0.05, 0.06], [w - 0.06, 0.16], [0, 0.22]]), { at: p(s * d, sit - 0.05, z), tilt: -SIDE, roll: s < 0 ? Math.PI : 0, thick: 0.05 * u, ...trim }); }
    }
    for (const s of [-1, 1]) kit.plate(r([[-0.3, 0.1], [0.16, 0.2], [0.28, 0.78], [0.1, 0.84], [-0.2, 0.8]].map(([z, y]) => [z, s * y])), { at: p(0, sit, -2.95), yaw: -SIDE, thick: 0.05 * u, ...trim });
    kit.propeller({ at: p(0, sit, -3.52), r: 0.42 * u, blades: 3 });
    return (T + 1.7) * u;
}
