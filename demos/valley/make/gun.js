// gun.js — a cannon on its carriage and a catapult: laid by their levers
// (world/levers.js) and fired from their seat, each with the one place that
// something is shot from (gunnery.js).
import { known } from "/app/make/parts.js";

const SIDE = Math.PI / 2, TURN = 2 * Math.PI;
/** How far up the arm of a catapult goes, and how steeply what it throws goes off. */
const THROWN = 1.38, STEEP = 0.74;

/** Make the cannon `o` with `kit`, its muzzle over +z. Returns how long its barrel is. */
export function cannon(kit, o, want, say) {
    known(o, 'cannon', ['long', 'of', 'tint', 'trim', 'speed'], say);
    const L = want.number(o.long ?? 2.1, "cannon's long", 0.6, 5), u = L / 2.1, p = (x, y, z) => [x * u, y * u, z * u];
    const gun = { of: o.of ?? 'gold' }, wood = { of: 'oak', tint: o.tint ? want.color(o.tint, "cannon's tint") : [0.36, 0.2, 0.11] }, iron = { of: 'enamel', tint: o.trim ? want.color(o.trim, "cannon's trim") : [0.035, 0.035, 0.04] };
    const R = 0.72, axle = [0, R, 0], trunnion = [0, 1.02, 0.12];
    kit.part('carriage', { at: [0, 0, 0], by: 'turn', secs: 36, kicks: 0.4 * u }, (k) => {
        // Two cheeks that run back into its trail, held together by transoms and bolts.
        const cheek = [[0.5, 0.72], [0.48, 0.96], [0.24, 1.05], [0, 1.04], [-0.35, 0.9], [-1.2, 0.5], [-2.15, 0.12], [-2.3, 0.02], [-2.05, 0.0], [-1.1, 0.28], [-0.3, 0.6]].map(([z, y]) => [z * u, y * u]);
        for (const s of [-1, 1]) {
            k.plate(cheek, { thick: 0.08 * u, at: p(s * 0.24, 0, 0), yaw: -SIDE, ...wood });
            k.tube([p(s * 0.24, 1.07, 0.02), p(s * 0.24, 1.14, 0.12), p(s * 0.24, 1.07, 0.22)], 0.025 * u, iron);
            for (const [z, y] of [[0.36, 0.86], [-0.2, 0.82], [-0.9, 0.5]]) k.ball(0.03 * u, { at: p(s * 0.285, y, z), ...iron });
            k.beam(p(s * 0.29, 0.52, -1.15), p(s * 0.29, 0.1, -2.15), { wide: 0.02 * u, thick: 0.06 * u, ...iron });
        }
        for (const [z, y] of [[0.4, 0.82], [-0.75, 0.52], [-1.5, 0.28], [-2.1, 0.07]]) k.box(p(0.46, 0.12, 0.12), { at: p(0, y, z), ...wood });
        k.tube([p(0, 0.12, -2.22), p(0.07, 0.16, -2.34), p(0, 0.2, -2.42), p(-0.07, 0.16, -2.34), p(0, 0.12, -2.22)], 0.018 * u, iron);
        k.tube([p(-0.84, R, 0), p(0.84, R, 0)], 0.05 * u, iron);
        k.box(p(1.2, 0.13, 0.15), { at: p(0, R, 0), ...wood });
        // The screw under its breech, and a board to sit on.
        k.tube([p(0, 0.52, -0.62), p(0, 0.84, -0.6)], 0.035 * u, iron);
        for (let i = 0; i < 4; i++) { const a = TURN * i / 4; k.tube([p(0, 0.6, -0.62), p(0.13 * Math.cos(a), 0.6, -0.62 + 0.13 * Math.sin(a))], 0.012 * u, iron); }
        k.box(p(0.62, 0.05, 0.34), { at: p(0, 0.44, -1.72), ease: 0.01 * u, ...wood });
        // Its wheels: felloes with their tyre, spokes and a nave.
        for (const s of [-1, 1]) {
            const x = s * 0.7, ring = (r) => Array.from({ length: 28 }, (_, i) => p(x, axle[1] + r * Math.cos(TURN * i / 28), r * Math.sin(TURN * i / 28)));
            k.tube(ring(R - 0.075), 0.055 * u, { closed: true, ...wood });
            k.tube(ring(R - 0.025), 0.025 * u, { closed: true, ...iron });
            for (let i = 0; i < 12; i++) { const a = TURN * i / 12, at = (r) => p(x, R + r * Math.cos(a), r * Math.sin(a)); k.beam(at(0.08), at(R - 0.1), { wide: 0.05 * u, round: true, ...wood }); }
            k.tube([p(x - 0.11, R, 0), p(x + 0.11, R, 0)], 0.11 * u, wood);
            k.tube([p(x - 0.13, R, 0), p(x + 0.13, R, 0)], 0.06 * u, iron);
        }
    });
    kit.part('barrel', { at: p(...trunnion), on: 'carriage', by: 'raise', tilt: [0.06, -0.78], secs: 9 }, (k) => {
        // (Its bore is seen, and it is thicker where the powder is.)
        const line = [[0, -0.86], [0.04, -0.86], [0.065, -0.82], [0.04, -0.77], [0.05, -0.75], [0.17, -0.72], [0.2, -0.7], [0.2, -0.66], [0.185, -0.64], [0.175, -0.2], [0.19, -0.18], [0.19, -0.13], [0.165, -0.11], [0.15, 0.3], [0.163, 0.32], [0.163, 0.36], [0.14, 0.38], [0.115, 1.06], [0.135, 1.1], [0.155, 1.18], [0.14, 1.24], [0.075, 1.24], [0.07, 0.8], [0, 0.8]];
        k.turned(line.map(([r, y]) => [r * u, y * u]), { tilt: SIDE, ...gun });
        k.tube([p(-0.27, 0, 0), p(0.27, 0, 0)], 0.06 * u, gun);
        for (const z of [-0.02, 0.24]) k.tube([p(-0.06, 0.15, z - 0.06), p(-0.04, 0.22, z), p(0.04, 0.22, z), p(0.06, 0.15, z - 0.06)], 0.02 * u, gun);
        k.ball(0.022 * u, { at: p(0, 0.17, 1.17), ...gun });
    });
    // Its balls, in a heap beside it.
    const [X, Z] = [1.5 * u, 0.35 * u], r = 0.085 * u, low = kit.ground(X, Z);
    for (const [x, z, y] of [[-1, -0.58, 0], [1, -0.58, 0], [0, 1.15, 0], [0, 0, 1.63]]) kit.ball(r, { at: [X + x * r, low + r * (1 + y), Z + z * r], ...iron });
    kit.spot('muzzle', p(0, trunnion[1], trunnion[2] + 1.3), { part: 'barrel', shoots: 'shot', speed: o.speed ?? Math.min(90, 42 * Math.sqrt(u)) });
    kit.spot('driver', p(0, 0.47, -1.72), { seat: 0.42 * u, part: 'carriage' });
    return L;
}

/** What shoots a spear: a ballista, its bow on a trestle, or a harpoon gun on its post. */
export const SPEARS = ['ballista', 'harpoon'];
/** Make that `o` with `kit`, `o.kind` of SPEARS, shooting over +z. Returns how long it is. */
export function ballista(kit, o, want, say) {
    known(o, 'ballista', ['kind', 'long', 'tint', 'trim', 'shoots', 'speed'], say);
    const kind = o.kind ?? 'ballista';
    if (!SPEARS.includes(kind)) throw new TypeError(`ballista's kind must be one of ${SPEARS.join(', ')}, not ${say(kind)}`);
    const bow = kind === 'ballista', long = bow ? 2.6 : 2.2, L = want.number(o.long ?? long, "ballista's long", 0.8, 8), u = L / long, p = (x, y, z) => [x * u, y * u, z * u], r = (line) => line.map(([a, y]) => [a * u, y * u]);
    const wood = { of: 'oak', tint: o.tint ? want.color(o.tint, "ballista's tint") : [0.42, 0.31, 0.19] }, iron = o.trim ? { of: 'enamel', tint: want.color(o.trim, "ballista's trim") } : { of: 'iron' }, steel = { of: 'steel' }, rope = { of: 'cloth', tint: [0.62, 0.52, 0.34] }, dark = { of: 'enamel', tint: o.trim ? iron.tint : [0.07, 0.09, 0.1] };
    const beam = (k, a, b, wide, thick = wide, look = wood) => k.beam(p(...a), p(...b), { wide: wide * u, thick: thick * u, ...look }), H = bow ? 1.15 : 1.05;

    // What stands: a trestle with its post, or an iron foot bolted to the ground.
    if (bow) {
        for (let i = 0; i < 4; i++) { const a = SIDE * i + SIDE / 2, x = 0.72 * Math.sin(a), z = 0.72 * Math.cos(a), g = kit.ground(x * u, z * u) / u; beam(kit, [0.1 * Math.sign(x), 0.78, 0.1 * Math.sign(z)], [x, g, z], 0.11); }
        for (const s of [-1, 1]) beam(kit, [s * 0.36, 0.38, -0.36], [s * 0.36, 0.38, 0.36], 0.07);
        for (const s of [-1, 1]) beam(kit, [-0.36, 0.38, s * 0.36], [0.36, 0.38, s * 0.36], 0.07);
        kit.turned(r([[0, 0.5], [0.15, 0.5], [0.15, 0.98], [0.2, 1], [0.2, 1.04], [0, 1.04]]), wood);
        kit.turned(r([[0.15, 0.86], [0.165, 0.86], [0.165, 0.94], [0.15, 0.94]]), iron);
    } else {
        kit.turned(r([[0, 0], [0.5, 0], [0.5, 0.05], [0.24, 0.09], [0.15, 0.2], [0.12, 0.5], [0.12, 0.84], [0.19, 0.88], [0.19, 0.95], [0, 0.95]]), dark);
        for (let i = 0; i < 8; i++) kit.turned(r([[0, 0.04], [0.035, 0.04], [0.035, 0.08], [0, 0.08]]), { at: p(0.4 * Math.cos(TURN * i / 8), 0, 0.4 * Math.sin(TURN * i / 8)), ...steel });
    }
    // What goes round on it: a fork that bears the rest, and a seat out behind.
    kit.part('mount', { at: p(0, H - 0.1, 0), by: 'turn', secs: bow ? 22 : 16 }, (k) => {
        const m = bow ? wood : dark;
        k.turned(r([[0, -0.01], [0.2, -0.01], [0.2, 0.05], [0, 0.05]]), iron);
        k.box(p(0.46, 0.08, 0.2), { at: p(0, 0.08, 0), ...m });
        for (const s of [-1, 1]) { beam(k, [s * 0.2, 0.06, 0], [s * 0.2, 0.44, 0], 0.16, 0.055, m); k.turned(r([[0, 0], [0.05, 0], [0.04, 0.03], [0, 0.03]]), { at: p(s * 0.228, 0.36, 0), roll: -s * SIDE, ...iron }); }
        for (const s of [-1, 1]) beam(k, [s * 0.13, 0.06, 0], [s * 0.13, -0.32, -1.3], 0.07, 0.07, m);
        k.box(p(0.46, 0.05, 0.36), { at: p(0, -0.27, -1.34), ease: 0.015 * u, ...wood });
        beam(k, [0, -0.28, -1.5], [0, 0.12, -1.6], 0.3, 0.035);
        for (const s of [-1, 1]) k.tube([p(s * 0.13, -0.16, -0.86), p(s * 0.2, -0.42, -0.72), p(s * 0.34, -0.44, -0.72)], 0.018 * u, iron);
    });
    const pivot = [0, H + 0.26, 0], look = { at: p(...pivot), on: 'mount' };
    kit.part('stock', { ...look, by: 'raise', tilt: [0.16, -0.62], secs: 6, kicks: (bow ? 0.06 : 0.16) * u }, (k) => {
        k.tube([p(-0.22, 0, 0), p(0.22, 0, 0)], 0.032 * u, iron);
        for (const s of [-1, 1]) k.tube([p(s * 0.05, -0.02, -0.8), p(s * 0.16, 0.0, -1.0), p(s * 0.24, 0.05, -1.04)], 0.018 * u, iron);
        if (!bow) {
            k.turned(r([[0, -0.86], [0.07, -0.86], [0.1, -0.8], [0.1, -0.42], [0.13, -0.4], [0.13, 0.12], [0.09, 0.16], [0.075, 1.12], [0.1, 1.16], [0.1, 1.24], [0.045, 1.24], [0.045, 0.9], [0, 0.9]]), { tilt: SIDE, ...dark });
            for (const z of [-0.36, 0.06]) k.turned(r([[0.13, z - 0.02], [0.142, z - 0.02], [0.142, z + 0.02], [0.13, z + 0.02]]), { tilt: SIDE, of: 'gold' });
            k.tube([p(0, 0.13, -0.3), p(0, 0.2, -0.3), p(0, 0.2, -0.26)], 0.012 * u, steel);
            k.tube(Array.from({ length: 14 }, (_, i) => p(0.045 * Math.cos(TURN * i / 14), 0.18 + 0.045 * Math.sin(TURN * i / 14), 1.1)), 0.007 * u, { closed: true, ...steel });
            // (Its line, coiled in a tub under it.)
            k.turned(r([[0, -0.46], [0.15, -0.46], [0.17, -0.2], [0.155, -0.2], [0.14, -0.24], [0, -0.24]]), { at: p(0, 0, 0.5), ...wood });
            beam(k, [0, -0.2, 0.5], [0, -0.08, 0.5], 0.05, 0.05, dark);
            for (let j = 0; j < 3; j++) k.tube(Array.from({ length: 16 }, (_, i) => p((0.115 - 0.03 * j) * Math.cos(TURN * i / 16), -0.225 + 0.012 * j, 0.5 + (0.115 - 0.03 * j) * Math.sin(TURN * i / 16))), 0.018 * u, { closed: true, ...rope });
            return;
        }
        beam(k, [0, -0.04, -1.1], [0, -0.04, 1.3], 0.16, 0.14);
        for (const s of [-1, 1]) beam(k, [s * 0.055, 0.045, -0.95], [s * 0.055, 0.045, 1.3], 0.045, 0.04);
        // The two skeins its arms are thrown by, in their frame, and the arms.
        for (const y of [-0.24, 0.26]) k.box(p(1.0, 0.07, 0.2), { at: p(0, y, 1.0), ease: 0.01 * u, ...wood });
        for (const s of [-1, 1]) {
            for (const x of [0.17, 0.47]) beam(k, [s * x, -0.24, 1.0], [s * x, 0.26, 1.0], 0.06, 0.18);
            k.tube([p(s * 0.32, -0.27, 1.0), p(s * 0.32, 0.29, 1.0)], 0.075 * u, rope);
            for (const y of [-0.3, 0.3]) k.turned(r([[0, -0.025], [0.1, -0.025], [0.1, 0.025], [0, 0.025]]), { at: p(s * 0.32, y, 1.0), ...iron });
        }
        k.turned(r([[0, -0.3], [0.045, -0.3], [0.045, 0.3], [0, 0.3]]), { at: p(0, -0.1, -0.85), roll: SIDE, ...wood });
        for (const s of [-1, 1]) for (const a of [0.4, 1.97]) k.tube([p(s * 0.3, -0.1 - 0.19 * Math.cos(a), -0.85 - 0.19 * Math.sin(a)), p(s * 0.3, -0.1 + 0.19 * Math.cos(a), -0.85 + 0.19 * Math.sin(a))], 0.014 * u, wood);
    });
    // Its arms and its string, drawn and let go; and what it is loaded with.
    if (bow) for (const [name, full, out, back, nock] of [['drawn', 'load', 0.98, 0.5, -0.62], ['loosed', 'empty', 1.08, 1.12, 0.98]]) kit.part(name, { ...look, on: 'stock', at: p(...pivot), full }, (k) => {
        for (const s of [-1, 1]) {
            const tip = [s * out, 0.03, back];
            k.tube([p(s * 0.26, 0.02, 1.05), p(s * (0.3 + 0.5 * (out - 0.3)), 0.03, 1.0 + 0.5 * (back - 1.0) + 0.04), p(...tip)], [0.05 * u, 0.042 * u, 0.026 * u], wood);
            k.ball(0.032 * u, { at: p(...tip), ...iron });
            k.tube([p(...tip), p(0, 0.075, nock)], 0.009 * u, rope);
        }
    });
    kit.part('spear', { at: p(...pivot), on: 'stock', full: 'load' }, (k) => {
        const y = bow ? 0.085 : 0, z = bow ? 1.34 : 1.5;
        k.tube([p(0, y, z - (bow ? 1.95 : 1.2)), p(0, y, z - 0.2)], 0.02 * u, bow ? wood : steel);
        k.turned(r([[0, -0.24], [0.028, -0.24], [0.028, -0.18], [0.06, -0.16], [0.035, -0.04], [0, 0.1]]), { at: p(0, y, z), tilt: SIDE, ...steel });
        if (bow) for (const a of [0, SIDE, 2 * SIDE]) k.box([Math.max(0.003, 0.004 * u), 0.06 * u, 0.24 * u], { at: p(0.035 * Math.cos(a), y + 0.035 * Math.sin(a), -0.44), roll: a - SIDE, ...rope });
        else for (const s of [-1, 1]) k.beam(p(0, y, z - 0.06), p(s * 0.09, y, z - 0.28), { wide: 0.02 * u, thick: 0.012 * u, ...steel });
        k.spot('muzzle', p(0, y, bow ? 1.34 : 1.3), { shoots: o.shoots ?? 'spear', speed: o.speed ?? Math.min(90, (bow ? 34 : 40) * Math.sqrt(u)) });
    });
    kit.spot('driver', p(0, H - 0.37, -1.34), { seat: 0.03 * u, part: 'mount' });
    return L;
}

/** Make the catapult `o` with `kit`, that throws over +z. Returns how long its frame is. */
export function catapult(kit, o, want, say) {
    known(o, 'catapult', ['long', 'tint', 'trim', 'shoots', 'speed'], say);
    const L = want.number(o.long ?? 3.9, "catapult's long", 1.2, 10), u = L / 3.9, p = (x, y, z) => [x * u, y * u, z * u];
    const wood = { of: 'oak', tint: o.tint ? want.color(o.tint, "catapult's tint") : [0.42, 0.28, 0.16] }, iron = { of: 'iron', ...(o.trim ? { tint: want.color(o.trim, "catapult's trim") } : {}) }, rope = { of: 'cloth', tint: [0.56, 0.45, 0.28] };
    const deck = 0.52, side = 0.62, foot = [0, 0.66, 0.2], bar = [0, 2.02, 0.42], from = -2.45, to = 1.45;
    kit.part('frame', { at: [0, 0, 0], by: 'turn', secs: 30, kicks: 0.12 * u }, (k) => {
        const beam = (a, b, wide, thick = wide, look = wood) => k.beam(p(...a), p(...b), { wide: wide * u, thick: thick * u, ...look });
        for (const s of [-1, 1]) {
            const x = s * side;
            beam([x, deck, from], [x, deck, to], 0.16, 0.2);
            beam([x, deck, bar[2]], [x, bar[1] + 0.12, bar[2]], 0.15);
            beam([x, deck + 0.06, to - 0.12], [x, bar[1] - 0.25, bar[2] + 0.03], 0.11);
            beam([x, deck + 0.06, -0.75], [x, bar[1] - 0.6, bar[2] - 0.03], 0.1);
            // (The twisted rope that its arm is thrown by is held at each side by a ring.)
            k.turned([[0.1, -0.03], [0.2, -0.03], [0.2, 0.03], [0.1, 0.03]].map(([r, y]) => [r * u, y * u]), { at: p(x + s * 0.11, foot[1], foot[2]), roll: SIDE, ...iron });
            k.box(p(0.1, 0.42, 0.42), { at: p(x, foot[1], foot[2]), ease: 0.02 * u, ...wood });
            for (const z of [-1.55, 1.0]) {
                const w = x + s * 0.2;
                k.turned([[0, -0.055], [0.36, -0.055], [0.36, 0.055], [0, 0.055]].map(([r, y]) => [r * u, y * u]), { at: p(w, 0.38, z), roll: SIDE, ...wood });
                k.turned([[0.36, -0.05], [0.38, -0.05], [0.38, 0.05], [0.36, 0.05]].map(([r, y]) => [r * u, y * u]), { at: p(w, 0.38, z), roll: SIDE, ...iron });
                k.box(p(0.02, 0.6, 0.08), { at: p(w + s * 0.06, 0.38, z), ...wood });
                k.tube([p(w - 0.08, 0.38, z), p(w + s * 0.1, 0.38, z)], 0.06 * u, iron);
            }
        }
        for (const z of [-1.55, 1.0]) k.tube([p(-side - 0.28, 0.38, z), p(side + 0.28, 0.38, z)], 0.045 * u, iron);
        for (const z of [from + 0.12, -0.75, to - 0.1]) beam([-side, deck, z], [side, deck, z], 0.14, 0.16);
        beam([-side - 0.1, bar[1], bar[2]], [side + 0.1, bar[1], bar[2]], 0.17);
        k.tube([p(-0.26, bar[1], bar[2]), p(0.26, bar[1], bar[2])], 0.14 * u, rope);
        for (const a of [0, 1, 2, 3, 4]) { const t = TURN * a / 5; k.tube(Array.from({ length: 9 }, (_, i) => p(-side + 2 * side * i / 8, foot[1] + 0.07 * Math.cos(t + i), foot[2] + 0.07 * Math.sin(t + i))), 0.05 * u, rope); }
        for (const z of [0, 1, 2]) k.box(p(2 * side, 0.04, 0.15), { at: p(0, deck + 0.12, from + 0.1 + 0.16 * z), ...wood });
        for (const s of [-1, 1]) beam([s * (side - 0.02), deck, -1.78], [s * (side - 0.02), deck + 0.42, -1.78], 0.1, 0.16);
    });
    // The drum its rope is wound on: the farther round, the harder it throws.
    kit.part('drum', { at: p(0, deck + 0.34, -1.78), on: 'frame', by: 'reach', tilt: [3, -4], secs: 3.5 }, (k) => {
        k.tube([p(-side + 0.04, 0, 0), p(side - 0.04, 0, 0)], 0.075 * u, wood);
        k.tube([p(-0.13, 0, 0), p(0.13, 0, 0)], 0.1 * u, rope);
        for (const s of [-1, 1]) for (let i = 0; i < 2; i++) { const a = Math.PI * i / 2, x = s * (side + 0.1), at = (r) => p(x, r * Math.cos(a), r * Math.sin(a)); k.beam(at(-0.3), at(0.3), { wide: 0.035 * u, round: true, ...wood }); k.tube([p(s * side * 0.9, 0, 0), p(x, 0, 0)], 0.03 * u, iron); }
    });
    // Its arm, as it is made wound down, with a cup at its end.
    const tip = [0, 0.4, -1.72], c = Math.cos(THROWN), s = Math.sin(THROWN), up = [Math.sin(STEEP), Math.cos(STEEP)];
    kit.part('arm', { at: p(...foot), on: 'frame', by: 'grip', tilt: [0, THROWN], secs: 0.22, back: 2.6 }, (k) => {
        k.beam(p(0, -0.07, 0.3), p(...tip), { wide: 0.13 * u, thick: 0.15 * u, ...wood });
        for (const t of [0.3, 0.55, 0.8]) k.tube([p(-0.075, tip[1] * t, tip[2] * t), p(0.075, tip[1] * t, tip[2] * t)], 0.1 * u, rope);
        k.turned([[0, 0], [0.14, 0.02], [0.24, 0.1], [0.27, 0.2], [0.24, 0.2], [0.21, 0.12], [0.12, 0.06], [0, 0.05]].map(([r, y]) => [r * u, y * u]), { at: p(0, tip[1] + 0.04, tip[2] - 0.12), ...wood });
    });
    kit.part('stone', { at: p(...foot), on: 'arm', full: 'load' }, (k) => k.rock(0.36 * u, { at: p(0, tip[1] + 0.25, tip[2] - 0.12) }));
    kit.spot('cup', p(0, foot[1] + tip[1] + 0.25, foot[2] + tip[2] - 0.12), { part: 'arm', shoots: o.shoots ?? 'stone', speed: o.speed ?? [9, 26].map((v) => Math.min(90, v * Math.sqrt(u))), way: [0, up[0] * c + up[1] * s, up[1] * c - up[0] * s] });
    kit.spot('driver', p(0, deck + 0.14, from + 0.26), { seat: 0.4 * u, part: 'frame' });
    for (let i = 0; i < 7; i++) { const x = (1.45 + 0.3 * (i % 3) + 0.1 * kit.chance()) * u, z = (-1.2 + 0.33 * Math.floor(i / 3)) * u; kit.rock((0.3 + 0.08 * kit.chance()) * u, { at: [x, kit.ground(x, z) + 0.12 * u, z] }); }
    return L;
}
