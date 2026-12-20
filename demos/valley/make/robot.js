// robot.js — what goes on legs of iron: a robot of tin, and a walking machine
// on four legs that one drives. Their legs and arms are parts that step and
// swing as they go, and to a dance (world/limbs.js).
import { known } from "/app/make/parts.js";

const TURN = 2 * Math.PI;

/** Make the robot `o` with `kit`, its face +z. Returns how high it is. */
export function robot(kit, o, want, say) {
    known(o, 'robot', ['high', 'tint', 'trim', 'eyes', 'stout', 'head', 'key'], say);
    const H = want.number(o.high ?? 1.6, "robot's high", 0.25, 14), u = H / 1.74, w = want.number(o.stout ?? 1, "robot's stout", 0.7, 1.6), shape = o.head ?? 'box';
    if (!['box', 'dome'].includes(shape)) throw new TypeError(`robot: its head is 'box' or 'dome', not ${say(shape)}`);
    const p = (x, y, z) => [x * u, y * u, z * u], q = (k) => (line) => line.map(([a, y]) => [a * u * k, y * u]), r = q(1);
    const skin = { of: 'enamel', tint: o.tint ? want.tint(o.tint, "robot's tint") : [0.36, 0.52, 0.55] }, trim = { of: 'enamel', tint: o.trim ? want.tint(o.trim, "robot's trim") : [0.78, 0.24, 0.07] }, iron = { of: 'iron', tint: [0.13, 0.135, 0.15] }, steel = { of: 'steel', tint: [0.62, 0.64, 0.66] }, dark = { of: 'enamel', tint: [0.03, 0.035, 0.045] }, eyes = o.eyes ? want.light(o.eyes, "robot's eyes") : [0.35, 0.9, 1];
    const bolt = (k, at, way = 'z') => k.ball(way === 'z' ? p(0.013, 0.013, 0.008) : p(0.008, 0.013, 0.013), { at, ...steel });
    // Its body: a box with a belly plate, a dial, two rows of lamps and a grille.
    const W = 0.56 * w, D = 0.36;
    kit.box(p(W, 0.56, D), { at: p(0, 0.94, 0), ease: 0.05 * u, ...skin });
    kit.box(p(W * 0.8, 0.1, D * 0.86), { at: p(0, 0.63, 0), ease: 0.03 * u, ...iron });
    kit.box(p(W + 0.015, 0.035, D + 0.015), { at: p(0, 0.72, 0), ease: 0.01 * u, ...trim });
    kit.box(p(W * 0.74, 0.33, 0.02), { at: p(0, 0.99, D / 2 + 0.002), ease: 0.012 * u, ...steel });
    for (const x of [-1, 1]) for (const y of [0.85, 1.13]) bolt(kit, p(x * W * 0.34, y, D / 2 + 0.014));
    kit.turned(r([[0, 0], [0.072, 0], [0.072, 0.022], [0.06, 0.022], [0.06, 0.012], [0, 0.012]]), { at: p(-0.095 * w, 1.045, D / 2 + 0.01), tilt: TURN / 4, ...trim });
    kit.ball(p(0.058, 0.058, 0.004), { at: p(-0.095 * w, 1.045, D / 2 + 0.022), of: 'plaster', tint: [0.9, 0.88, 0.8] });
    kit.tube([p(-0.095 * w, 1.045, D / 2 + 0.03), p(-0.065 * w, 1.08, D / 2 + 0.03)], 0.004 * u, dark);
    for (let i = 0; i < 6; i++) kit.ball(p(0.016, 0.016, 0.012), { at: p((0.04 + 0.052 * (i % 3)) * w, i < 3 ? 1.075 : 1.015, D / 2 + 0.014), of: 'glow', tint: [[1, 0.25, 0.12], [1, 0.7, 0.2], [0.3, 1, 0.45]][(i * 2 + (i > 2 ? 1 : 0)) % 3] });
    for (let i = 0; i < 5; i++) kit.box(p(W * 0.6, 0.011, 0.012), { at: p(0, 0.865 + 0.022 * i, D / 2 + 0.013), ...dark });
    // Its neck, of rings, and its shoulders.
    for (let i = 0; i < 3; i++) kit.turned(r([[0, 0], [0.085, 0], [0.095, 0.012], [0.085, 0.024], [0, 0.024]]), { at: p(0, 1.215 + 0.025 * i, 0), ...iron });
    for (const s of [-1, 1]) kit.turned(r([[0, 0], [0.085, 0], [0.075, 0.035], [0, 0.04]]), { at: p(s * W / 2, 1.1, 0), roll: -s * TURN / 4, ...trim });
    if (o.key !== false) {
        // The key it is wound up with, going round at its back.
        kit.tube([p(0, 0.98, -D / 2 + 0.01), p(0, 0.98, -D / 2 - 0.09)], 0.016 * u, { of: 'bronze' });
        kit.part('key', { at: p(0, 0.98, -D / 2 - 0.11) }, (k) => { for (const s of [-1, 1]) k.tube(Array.from({ length: 14 }, (_, i) => { const a = TURN * i / 14; return p(s * (0.062 + 0.05 * Math.cos(a)), 0.042 * Math.sin(a), 0); }), 0.012 * u, { closed: true, of: 'bronze' }); k.ball(0.024 * u, { at: [0, 0, 0], of: 'bronze' }); });
    }
    // Its head, with ears, an aerial, round eyes and a mouth of teeth.
    kit.part('head', { at: p(0, 1.285, 0) }, (k) => {
        if (shape === 'dome') k.turned(q(Math.min(1.15, w))([[0, 0], [0.19, 0], [0.2, 0.02], [0.2, 0.15], [0.185, 0.24], [0.14, 0.31], [0.07, 0.35], [0, 0.36]]), { at: p(0, 0, 0), ...skin });
        else k.box(p(0.38 * w, 0.32, 0.31), { at: p(0, 0.17, 0), ease: 0.045 * u, ...skin });
        const front = shape === 'dome' ? 0.188 : 0.156, ear = shape === 'dome' ? 0.2 * Math.min(1.15, w) : 0.19 * w;
        for (const s of [-1, 1]) {
            k.turned(r([[0, 0], [0.066, 0], [0.066, 0.03], [0.05, 0.034], [0.05, 0.02], [0, 0.02]]), { at: p(s * 0.085, 0.205, front - 0.012), tilt: TURN / 4, ...steel });
            k.ball(p(0.047, 0.047, 0.018), { at: p(s * 0.085, 0.205, front + 0.012), of: 'glow', tint: eyes });
            k.turned(r([[0, 0], [0.055, 0], [0.05, 0.03], [0.022, 0.04], [0.018, 0.075], [0, 0.08]]), { at: p(s * (ear - 0.005), 0.17, 0), roll: -s * TURN / 4, ...trim });
        }
        k.box(p(0.2, 0.06, 0.016), { at: p(0, 0.075, front), ease: 0.006 * u, ...dark });
        for (let i = 0; i < 6; i++) k.box(p(0.022, 0.042, 0.012), { at: p(-0.0775 + 0.031 * i, 0.075, front + 0.007), ...steel });
        k.tube([p(0.06, 0.32, 0), p(0.06, 0.47, -0.02)], 0.008 * u, steel);
        k.ball(0.024 * u, { at: p(0.06, 0.485, -0.02), of: 'glow', tint: [1, 0.2, 0.1] });
    });
    // Arms of rings, ending in claws; and legs on great feet.
    for (const s of [-1, 1]) {
        const side = s > 0 ? 'left' : 'right';
        kit.part(`${side} arm`, { at: p(s * (W / 2 + 0.075), 1.1, 0) }, (k) => {
            k.ball(0.07 * u, { at: [0, 0, 0], ...skin });
            for (let i = 0; i < 7; i++) k.turned(r([[0, 0], [0.036, 0], [0.046, 0.015], [0.036, 0.03], [0, 0.03]]), { at: p(0, -0.1 - 0.031 * i, 0), ...iron });
            k.turned(r([[0, 0], [0.052, 0], [0.06, 0.02], [0.05, 0.15], [0, 0.15]]), { at: p(0, -0.43, 0), ...skin });
            for (const a of [0.3, 2.4, 4.5]) k.tube([[0, -0.43, 0], [0.04, -0.465, 0], [0.045, -0.5, 0], [0.018, -0.535, 0]].map(([x, y]) => p(x * Math.cos(a), y, x * Math.sin(a))), 0.013 * u, steel);
        });
        kit.part(`${side} leg`, { at: p(s * 0.135 * w, 0.6, 0) }, (k) => {
            k.ball(0.066 * u, { at: [0, 0, 0], ...iron });
            k.turned(r([[0, 0], [0.062, 0], [0.055, 0.22], [0, 0.22]]), { at: p(0, -0.26, 0), ...skin });
            k.ball(0.056 * u, { at: p(0, -0.28, 0), ...iron });
            k.turned(r([[0, 0], [0.08, 0], [0.062, 0.2], [0, 0.2]]), { at: p(0, -0.5, 0), ...skin });
            k.box(p(0.17, 0.11, 0.31), { at: p(0, -0.545, 0.045), ease: 0.04 * u, ...trim });
            k.box(p(0.18, 0.025, 0.325), { at: p(0, -0.5875, 0.045), ease: 0.008 * u, ...iron });
        });
    }
    kit.light({ at: p(0, 1.5, 0.35), color: eyes, bright: 0.25 * Math.sqrt(u), reach: 3 * Math.sqrt(u) });
    return H;
}

/** Make the walking machine `o` with `kit`, going toward +z. Returns how high its seat is. */
export function walker(kit, o, want, say) {
    known(o, 'walker', ['high', 'tint', 'trim', 'lamps'], say);
    const H = want.number(o.high ?? 3.2, "walker's high", 1.6, 14), u = H / 3.2, p = (x, y, z) => [x * u, y * u, z * u], r = (line) => line.map(([a, y]) => [a * u, y * u]);
    const skin = { of: 'enamel', tint: o.tint ? want.tint(o.tint, "walker's tint") : [0.2, 0.27, 0.16] }, trim = { of: 'enamel', tint: o.trim ? want.tint(o.trim, "walker's trim") : [0.75, 0.5, 0.1] }, iron = { of: 'iron', tint: [0.12, 0.125, 0.14] }, steel = { of: 'steel', tint: [0.6, 0.62, 0.64] };
    // Its hull, open on top where one sits, with a belt of bolts, a screen and two lamps.
    const hull = [[-1.35, 0.7, 0.6, 2.3], [-1.1, 1.05, 0.85, 2.3], [-0.3, 1.3, 1.0, 2.3], [0.5, 1.3, 0.95, 2.28], [1.15, 1.0, 0.7, 2.2], [1.5, 0.55, 0.4, 2.14]].map((s) => s.map((v) => v * u));
    kit.loft(hull, { square: 0.62, open: [-0.45 * u, 0.75 * u], gap: 0.72, ...skin });
    kit.box(p(1.0, 0.06, 2.0), { at: p(0, 1.83, 0), ease: 0.02 * u, ...iron });
    for (const s of [-1, 1]) {
        kit.box(p(0.06, 0.09, 1.9), { at: p(s * 0.655, 2.24, 0), ease: 0.02 * u, ...trim });
        for (let i = 0; i < 9; i++) kit.ball(0.022 * u, { at: p(s * 0.685, 2.24, -0.8 + 0.2 * i), ...steel });
        kit.turned(r([[0, 0], [0.1, 0.02], [0.13, 0.1], [0.13, 0.13], [0.11, 0.13], [0.1, 0.1], [0, 0.07]]), { at: p(s * 0.3, 2.5, 1.22), tilt: TURN / 4, ...steel });
        kit.ball(p(0.1, 0.1, 0.03), { at: p(s * 0.3, 2.5, 1.335), of: 'glow', tint: [1, 0.86, 0.6] });
        kit.tube([p(s * 0.3, 2.49, 1.22), p(s * 0.28, 2.36, 1.1)], 0.02 * u, iron);
    }
    if (o.lamps !== false) kit.light({ at: p(0, 2.45, 1.9), color: [1, 0.86, 0.62], bright: 1.6, reach: 14 * Math.sqrt(u) });
    kit.seat({ at: p(0, 2.0, -0.12), wide: 0.5 * u, high: 0.26 * u, back: 0.55 * u, tint: [0.25, 0.1, 0.05], name: 'driver' });
    for (const s of [-1, 1]) { kit.tube([p(s * 0.24, 1.8, 0.45),p(s * 0.22, 2.48, 0.34)], 0.018 * u, steel); kit.ball(0.04 * u, { at: p(s * 0.22, 2.5, 0.335), of: 'enamel', tint: [0.6, 0.05, 0.04] }); }
    // Its boiler at its back, whose funnel smokes.
    kit.turned(r([[0, 0], [0.26, 0], [0.29, 0.04], [0.29, 0.62], [0.2, 0.74], [0, 0.78]]), { at: p(0, 2.42, -0.92), of: 'bronze' });
    for (const y of [0.1, 0.34, 0.56]) kit.turned(r([[0.28, 0], [0.305, 0], [0.305, 0.04], [0.28, 0.04]]), { at: p(0, 2.42 + y, -0.92), ...iron });
    kit.turned(r([[0.09, 0], [0.085, 0.5], [0.13, 0.62], [0.11, 0.62], [0.07, 0.5], [0.07, 0]]), { at: p(0, 3.14, -0.92), ...iron });
    kit.smoke({ at: p(0, 3.78, -0.92), wide: 0.2 * u });
    kit.engine({ at: p(0, 1.86, -0.6), fuel: 'steam', cylinders: 2, litres: 12, mass: 400, hidden: true });
    // Four legs: each a hip, a thigh out and up to the knee, a shin down, and a foot.
    for (const [z, row] of [[0.95, 'front'], [-0.95, 'back']]) for (const s of [-1, 1]) {
        kit.turned(r([[0, 0], [0.2, 0], [0.2, 0.12], [0, 0.14]]), { at: p(s * 0.52, 2.0, z * 0.82), roll: -s * TURN / 4, ...iron });
        kit.part(`${row} ${s > 0 ? 'left' : 'right'} leg`, { at: p(s * 0.74, 2.0, z * 0.82) }, (k) => {
            const knee = [s * 0.42, 0.3, Math.sign(z) * 0.2], ankle = [s * 0.46, -1.8, Math.sign(z) * 0.12];
            k.ball(0.17 * u, { at: [0, 0, 0], ...trim });
            k.beam(p(0, 0, 0), p(...knee), { wide: 0.2 * u, thick: 0.15 * u, ...skin });
            k.ball(0.15 * u, { at: p(...knee), ...iron });
            k.tube([p(...knee), p(...ankle.map((v, i) => knee[i] + (v - knee[i]) * 0.5)), p(...ankle)], [0.12 * u, 0.095 * u, 0.07 * u], skin);
            // (A ram from its thigh to its shin.)
            k.tube([p(s * 0.12, -0.12, 0), p(s * 0.42, -0.6, Math.sign(z) * 0.15)], 0.035 * u, steel);
            k.tube([p(s * 0.12, -0.12, 0), p(s * 0.27, -0.36, Math.sign(z) * 0.075)], 0.055 * u, iron);
            k.turned(r([[0, 0], [0.3, 0], [0.3, 0.05], [0.16, 0.13], [0.1, 0.22], [0, 0.22]]), { at: p(ankle[0], -2.0, ankle[2]), ...iron });
            for (let i = 0; i < 3; i++) { const a = TURN * i / 3 + (z > 0 ? 0 : Math.PI); k.box(p(0.1, 0.07, 0.2), { at: p(ankle[0] + 0.3 * Math.sin(a), -1.965, ankle[2] + 0.3 * Math.cos(a)), yaw: a, ease: 0.02 * u, ...steel }); }
        });
    }
    return 2.3 * u;
}
