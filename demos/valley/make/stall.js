// stall.js — a stall to buy at, under its striped awning, by what it sells: hot
// dogs off the grill, ice cream, fruit, bread, flowers, lemonade or potions; on
// wheels or on its posts, a great one of its wares over it for a sign.
import { known } from "/app/make/parts.js";

const TURN = 2 * Math.PI, range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const GLASS = { of: 'pane', tint: [0.75, 0.86, 0.88] }, STEEL = { of: 'steel', tint: [0.66, 0.67, 0.69] }, PAPER = { of: 'cloth', tint: [0.92, 0.9, 0.84] };
const BUN = { of: 'plaster', tint: [0.62, 0.36, 0.13] }, SAUSAGE = { of: 'enamel', tint: [0.42, 0.1, 0.045] }, MUSTARD = { of: 'enamel', tint: [0.9, 0.6, 0.03] }, WAFER = { of: 'plaster', tint: [0.66, 0.42, 0.17] };
const SCOOPS = [[0.9, 0.84, 0.66], [0.9, 0.42, 0.5], [0.22, 0.1, 0.05], [0.5, 0.78, 0.52], [0.93, 0.66, 0.16], [0.55, 0.3, 0.66]];

/** `tint`, a little darker or lighter by chance. */
const shade = (kit, tint) => { const k = 0.82 + 0.25 * kit.chance(); return tint.map((v) => Math.min(1, v * k)); };
/** A hot dog, u times as large as life, along x about p(0, 0, 0). */
function dog(kit, p, u) {
    for (const s of [-1, 1]) kit.tube(range(7, (i) => p((-0.08 + 0.16 * i / 6) * u, 0.004 * u, s * 0.02 * u)), range(7, (i) => (i === 0 || i === 6 ? 0.016 : 0.024) * u), BUN);
    kit.tube(range(7, (i) => p((-0.098 + 0.196 * i / 6) * u, (0.024 - 0.006 * Math.cos(Math.PI * (i - 3) / 3)) * u, 0)), range(7, (i) => (i === 0 || i === 6 ? 0.009 : 0.015) * u), SAUSAGE);
    kit.tube(range(25, (i) => p((-0.075 + 0.15 * i / 24) * u, 0.044 * u, 0.008 * Math.sin(i * 1.3) * u)), 0.0035 * u, MUSTARD);
}
/** An ice cream cone, u times as large as life, its tip at p(0, 0, 0). */
function cone(kit, p, u, tints) {
    kit.turned([[0.004, 0], [0.032, 0.115], [0.034, 0.125], [0.028, 0.125], [0, 0.11]].map(([r, y]) => [r * u, y * u]), { at: p(0, 0, 0), ...WAFER });
    tints.forEach((tint, i) => kit.ball([0.034 * u, 0.031 * u, 0.034 * u], { at: p((i === 0 ? 0 : i % 2 ? 0.006 : -0.006) * u, (0.142 + 0.042 * i) * u, 0), of: 'plaster', tint }));
}
/** What each sells: what it puts on the counter (y 0 there, `w` from side to side of it, its front +z), and its sign, about p(0, 0, 0). */
const SELLS = {
    'hot dogs': {
        tints: [[0.75, 0.06, 0.04], [0.94, 0.9, 0.78]],
        lay(kit, p, w) {
            // The grill, its sausages on it, buns, and the two bottles.
            const x = -0.22 * w;
            kit.box([0.62, 0.09, 0.4], { at: p(x, 0.045, -0.02), ease: 0.012, ...STEEL });
            kit.box([0.54, 0.012, 0.32], { at: p(x, 0.094, -0.02), of: 'iron', tint: [0.05, 0.05, 0.055] });
            for (let i = 0; i < 9; i++) kit.tube([p(x - 0.25, 0.104, -0.15 + 0.032 * i), p(x + 0.25, 0.104, -0.15 + 0.032 * i)], 0.004, STEEL);
            for (let i = 0; i < 7; i++) kit.tube([[-0.08, 0], [0, 0.002], [0.08, 0]].map(([a, b]) => p(x - 0.12 * (i % 2 ? 1 : -1) + a, 0.123 + b, -0.14 + 0.04 * i)), [0.011, 0.015, 0.011], SAUSAGE);
            for (let i = 0; i < 3; i++) { const z = -0.1 + 0.11 * i; dog(kit, (a, y, b) => p(0.14 * w + a, 0.03 + y, z + b), 1); kit.box([0.22, 0.006, 0.085], { at: p(0.14 * w, 0.003, z), ...PAPER }); }
            for (const [i, tint] of [[0.6, 0.04, 0.03], MUSTARD.tint].entries()) kit.turned([[0, 0], [0.03, 0], [0.032, 0.01], [0.032, 0.12], [0.012, 0.145], [0.004, 0.185], [0, 0.185]], { at: p(0.33 * w + 0.085 * i, 0, 0.08), of: 'enamel', tint });
            kit.smoke({ at: p(x, 0.12, 0), wide: 0.16, tall: 1.4, thick: 0.14 });
        },
        sign: (kit, p) => dog(kit, p, 5.5),
    },
    'ice cream': {
        tints: [[0.9, 0.5, 0.6], [0.95, 0.93, 0.87]],
        lay(kit, p, w) {
            // Six tubs behind glass, and cones in their stand.
            for (let i = 0; i < 6; i++) {
                const at = p(-0.28 * w + 0.17 * (i % 3), 0.06, -0.12 + 0.18 * (i > 2 ? 1 : 0));
                kit.turned([[0, -0.06], [0.07, -0.06], [0.076, 0.03], [0.07, 0.03], [0.066, 0], [0, 0]], { at, ...STEEL });
                kit.ball([0.068, 0.045, 0.068], { at: [at[0], at[1] + 0.008, at[2]], of: 'plaster', tint: SCOOPS[i] });
            }
            kit.box([0.56, 0.24, 0.008], { at: p(-0.28 * w + 0.17, 0.12, 0.17), ...GLASS });
            kit.box([0.44, 0.02, 0.14], { at: p(0.25 * w, 0.12, 0), of: 'oak' });
            for (const s of [-1, 1]) kit.box([0.02, 0.12, 0.12], { at: p(0.25 * w + 0.2 * s, 0.06, 0), of: 'oak' });
            for (let i = 0; i < 4; i++) cone(kit, (x, y, z) => p(0.25 * w - 0.135 + 0.09 * i + x, 0.035 + y, z), 1, i % 2 ? [SCOOPS[i]] : [SCOOPS[i + 1], SCOOPS[i]]);
        },
        sign: (kit, p) => cone(kit, (x, y, z) => p(x, y - 0.35, z), 4.2, [SCOOPS[1], SCOOPS[0], SCOOPS[2]]),
    },
    fruit: {
        tints: [[0.12, 0.36, 0.1], [0.93, 0.9, 0.78]],
        lay(kit, p, w) {
            const all = [[[0.62, 0.05, 0.03], 0.036], [[0.9, 0.4, 0.03], 0.038], [[0.42, 0.6, 0.08], 0.036], [[0.88, 0.75, 0.12], 0.033]];
            all.forEach(([tint, r], i) => {
                const x = w * (-0.345 + 0.23 * i);
                kit.box([0.21 * w, 0.02, 0.4], { at: p(x, 0.06, 0), tilt: 0.14, of: 'pine' });
                for (const s of [-1, 1]) { kit.box([0.21 * w, 0.08, 0.014], { at: p(x, 0.09 - 0.03 * s, 0.2 * s), tilt: 0.14, of: 'pine' }); kit.box([0.014, 0.08, 0.4], { at: p(x + s * 0.1 * w, 0.09, 0), tilt: 0.14, of: 'pine' }); }
                const n = Math.max(2, Math.floor(0.185 * w / (2 * r)));
                for (let a = 0; a < n; a++) for (let b = 0; b < 5; b++) kit.ball(r * (0.94 + 0.1 * kit.chance()), { at: p(x + (a - (n - 1) / 2) * 2 * r, 0.1 - 0.14 * (b - 2) * 0.074 + 0.01 * kit.chance(), (b - 2) * 0.074), of: 'enamel', tint: shade(kit, tint) });
            });
        },
        sign(kit, p) { kit.ball([0.25, 0.23, 0.25], { at: p(0, 0.02, 0), of: 'enamel', tint: [0.62, 0.04, 0.03] }); kit.tube([p(0, 0.2, 0), p(0.02, 0.28, 0), p(0.06, 0.35, 0)], [0.018, 0.014, 0.018], { of: 'oak' }); kit.sheet(range(6, (i) => { const t = i / 5, h = 0.06 * Math.sin(Math.PI * t) + 0.002; return [p(0.05 + 0.2 * t, 0.3 + 0.05 * t, -h), p(0.05 + 0.2 * t, 0.28 + 0.05 * t, 0), p(0.05 + 0.2 * t, 0.3 + 0.05 * t, h)]; }), { of: 'enamel', tint: [0.15, 0.4, 0.06] }); },
    },
    bread: {
        tints: [[0.55, 0.28, 0.08], [0.94, 0.88, 0.72]],
        lay(kit, p, w) { for (const [kind, x, z] of [['bread', -0.36, -0.08], ['bread', -0.36, 0.12], ['pie', -0.13, 0], ['cheese', 0.1, 0], ['cake', 0.33, 0]]) kit.food(kind, { at: p(x * w, 0, z), yaw: 0.3 * x }); },
        sign(kit, p) { kit.ball([0.36, 0.17, 0.19], { at: p(0, 0.05, 0), ...BUN }); for (let i = 0; i < 4; i++) kit.tube(range(6, (k) => { const a = -0.8 + 1.6 * k / 5, x = -0.2 + 0.13 * i + 0.05 * Math.sin(a); return p(x, 0.05 + 0.172 * Math.sqrt(1 - (x / 0.36) ** 2) * Math.cos(a), 0.192 * Math.sqrt(1 - (x / 0.36) ** 2) * Math.sin(a)); }), 0.014, { of: 'plaster', tint: [0.86, 0.66, 0.38] }); },
    },
    flowers: {
        tints: [[0.5, 0.16, 0.4], [0.93, 0.9, 0.84]],
        lay(kit, p, w) {
            const tints = [[0.8, 0.06, 0.07], [0.95, 0.75, 0.1], [0.85, 0.35, 0.6], [0.4, 0.25, 0.75], [0.95, 0.92, 0.86]];
            tints.forEach((tint, i) => {
                const [x, , z] = [w * (-0.38 + 0.19 * i), 0, i % 2 ? 0.08 : -0.06], at = (a, y, b) => p(x + a, y, z + b);
                kit.turned([[0, 0], [0.055, 0], [0.075, 0.17], [0.08, 0.175], [0.07, 0.175], [0.052, 0.02], [0, 0.02]], { at: at(0, 0, 0), ...STEEL });
                // (A heart in each bloom, and petals about it; leaves between.)
                for (let k = 0; k < 13; k++) {
                    const a = 2.4 * k, r = 0.036 * Math.sqrt(k), h = 0.34 - 0.55 * r + 0.03 * kit.chance(), q = [r * Math.sin(a), h, r * Math.cos(a)], look = { of: 'cloth', tint: shade(kit, tint) };
                    kit.tube([at(0.3 * q[0], 0.05, 0.3 * q[2]), at(...q)], 0.004, { of: 'enamel', tint: [0.12, 0.3, 0.06] });
                    for (let j = 0; j < 5; j++) { const b = TURN * j / 5 + a; kit.ball([0.02, 0.011, 0.02], { at: at(q[0] + 0.021 * Math.sin(b), h, q[2] + 0.021 * Math.cos(b)), ...look }); }
                    kit.ball([0.014, 0.014, 0.014], { at: at(q[0], h + 0.006, q[2]), of: 'cloth', tint: i === 1 ? [0.3, 0.14, 0.04] : [0.95, 0.75, 0.2] });
                }
                for (let k = 0; k < 6; k++) { const b = TURN * k / 6 + i, f = (t, y, e) => at((0.05 + 0.13 * t) * Math.sin(b) + e * Math.cos(b), y, (0.05 + 0.13 * t) * Math.cos(b) - e * Math.sin(b)); kit.sheet([0, 0.35, 0.7, 1].map((t) => [-1, 0, 1].map((e) => f(t, 0.16 + 0.12 * Math.sin(2 * t), e * 0.026 * Math.sin(Math.PI * (0.12 + 0.86 * t))))), { thick: 0.003, of: 'leaf', tint: [0.14, 0.32, 0.08] }); }
            });
        },
        sign(kit, p) { for (let i = 0; i < 8; i++) { const a = TURN * i / 8; kit.ball([0.1, 0.1, 0.035], { at: p(0.17 * Math.cos(a), 0.06 + 0.17 * Math.sin(a), 0), of: 'cloth', tint: [0.9, 0.35, 0.55] }); } kit.ball([0.1, 0.1, 0.06], { at: p(0, 0.06, 0.01), of: 'cloth', tint: [0.95, 0.7, 0.1] }); },
    },
    lemonade: {
        tints: [[0.93, 0.74, 0.08], [0.95, 0.93, 0.85]],
        lay(kit, p, w) {
            const juice = { of: 'enamel', tint: [0.94, 0.8, 0.25] };
            for (const x of [-0.3, -0.12]) { kit.turned([[0, 0], [0.075, 0], [0.085, 0.08], [0.07, 0.2], [0.08, 0.26], [0.074, 0.26], [0.064, 0.2], [0.078, 0.08], [0.07, 0.012], [0, 0.012]], { at: p(x * w, 0, 0), ...GLASS }); kit.turned([[0, 0.013], [0.068, 0.013], [0.076, 0.08], [0.064, 0.19], [0, 0.19]], { at: p(x * w, 0, 0), ...juice }); }
            for (let i = 0; i < 5; i++) { const at = p((0.06 + 0.075 * i) * w, 0, i % 2 ? 0.06 : -0.04); kit.turned([[0, 0], [0.028, 0], [0.036, 0.11], [0.033, 0.11], [0.026, 0.008], [0, 0.008]], { at, ...GLASS }); kit.turned([[0, 0.009], [0.025, 0.009], [0.031, 0.085], [0, 0.085]], { at, ...juice }); }
            for (let i = 0; i < 6; i++) kit.ball([0.042, 0.032, 0.032], { at: p(0.4 * w + 0.04 * (i % 2), 0.03 + 0.045 * Math.floor(i / 3), -0.07 + 0.065 * (i % 3)), yaw: 1.3 * i, of: 'enamel', tint: [0.93, 0.76, 0.06] });
        },
        sign(kit, p) { kit.turned([[0, 0], [0.24, 0], [0.26, 0.02], [0.26, 0.05], [0.24, 0.07], [0, 0.07]], { at: p(0, 0.05, -0.035), tilt: TURN / 4, of: 'enamel', tint: [0.95, 0.8, 0.1] }); for (let i = 0; i < 8; i++) { const a = TURN * i / 8; kit.ball([0.085, 0.04, 0.012], { at: p(0.12 * Math.cos(a), 0.05 + 0.12 * Math.sin(a), 0.036), roll: a, of: 'enamel', tint: [0.97, 0.92, 0.55] }); } },
    },
    potions: {
        tints: [[0.24, 0.08, 0.36], [0.82, 0.66, 0.25]],
        lay(kit, p, w) {
            const glows = [[0.3, 1, 0.4], [1, 0.3, 0.2], [0.3, 0.6, 1], [0.9, 0.4, 1], [1, 0.8, 0.2]];
            for (let i = 0; i < 9; i++) { const at = p((-0.4 + 0.1 * i) * w, 0, i % 2 ? 0.09 : -0.07), k = 0.8 + 0.5 * kit.chance(), r = (line) => line.map(([a, y]) => [a * k, y * k]), tint = glows[i % 5]; kit.turned(r([[0, 0], [0.04, 0], [0.056, 0.03], [0.05, 0.075], [0.018, 0.105], [0.018, 0.15], [0.024, 0.155], [0, 0.155]]), { at, ...GLASS }); kit.turned(r([[0, 0.006], [0.036, 0.006], [0.051, 0.032], [0.047, 0.07], [0, 0.07]]), { at, of: 'glow', tint: tint.map((v) => 0.4 * v) }); kit.turned(r([[0, 0.145], [0.015, 0.145], [0.018, 0.18], [0, 0.18]]), { at, of: 'oak' }); }
            kit.light({ at: p(0, 0.25, 0.1), color: [0.7, 0.5, 1], bright: 0.5, reach: 4 });
        },
        sign(kit, p) { kit.ball([0.22, 0.22, 0.2], { at: p(0, 0, 0), of: 'glow', tint: [0.12, 0.45, 0.2] }); kit.turned([[0.07, 0], [0.07, 0.2], [0.1, 0.22], [0, 0.22]], { at: p(0, 0.18, 0), ...GLASS }); kit.turned([[0, 0], [0.065, 0], [0.075, 0.1], [0, 0.1]], { at: p(0, 0.38, 0), of: 'oak' }); },
    },
};
/** What a stall can sell. */
export const WARES = Object.keys(SELLS);

/** Make the stall `o` with `kit`, its front, where one buys, +z. Returns how high its counter is. */
export function stall(kit, o, want, say) {
    known(o, 'stall', ['sells', 'wide', 'tint', 'stripe', 'wheels', 'sign'], say);
    const sells = o.sells ?? 'hot dogs', it = Object.hasOwn(SELLS, sells) ? SELLS[sells] : null;
    if (!it) throw new TypeError(`stall: what it sells is one of ${WARES.join(', ')}, not ${say(sells)}`);
    const W = want.number(o.wide ?? 2, "stall's wide", 1.4, 5), D = 0.72, { ground } = kit, colour = o.tint ? want.tint(o.tint, "stall's tint") : it.tints[0], band = o.stripe ? want.tint(o.stripe, "stall's stripe") : it.tints[1];
    const under = [-1, 0, 1].flatMap((a) => [-1, 1].map((b) => ground(a * W / 2, b * D / 2))), g = Math.max(...under), low = Math.min(...under), top = g + 0.96, eave = g + 2.12;
    const paint = { of: 'enamel', tint: colour }, pale = { of: 'enamel', tint: band }, oak = { of: 'oak' };
    // Its counter, panelled before, open behind with a shelf.
    const foot = o.wheels ? g + 0.3 : low - 0.1;
    kit.box([W, top - 0.05 - foot, 0.04], { at: [0, (top - 0.05 + foot) / 2, D / 2 - 0.02], ease: 0.006, ...paint });
    for (const s of [-1, 1]) kit.box([0.04, top - 0.05 - foot, D - 0.04], { at: [s * (W / 2 - 0.02), (top - 0.05 + foot) / 2, -0.02], ease: 0.006, ...paint });
    const panels = Math.max(2, Math.round(W / 0.65)), each = (W - 0.12) / panels, y0 = Math.max(foot, g) + 0.1, y1 = top - 0.16;
    for (let i = 0; i < panels; i++) { const x = -W / 2 + 0.06 + each * (i + 0.5), h = each / 2 - 0.05; for (const s of [-1, 1]) { kit.box([0.022, y1 - y0, 0.016], { at: [x + s * h, (y0 + y1) / 2, D / 2 + 0.004], ease: 0.005, ...pale }); kit.box([2 * h + 0.022, 0.022, 0.016], { at: [x, s > 0 ? y1 : y0, D / 2 + 0.004], ease: 0.005, ...pale }); } }
    kit.box([W + 0.16, 0.05, D + 0.16], { at: [0, top - 0.025, 0.02], ease: 0.014, ...oak });
    kit.box([W - 0.08, 0.03, D - 0.1], { at: [0, g + 0.42, -0.02], ...oak });
    for (let i = 0; i < Math.round(W / 0.5); i++) kit.box([0.32, 0.22, 0.34], { at: [-W / 2 + 0.3 + 0.5 * i, g + 0.545, -0.05], yaw: 0.1 * (i % 3 - 1), ease: 0.01, of: 'pine' });
    if (o.wheels) {
        // Two wheels, and legs at its other end; and the bar one pushes it by.
        kit.tube([[-W / 2 - 0.05, g + 0.34, 0], [W / 2 + 0.05, g + 0.34, 0]], 0.025, { of: 'iron' });
        for (const s of [-1, 1]) {
            kit.part(`wheel ${s > 0 ? 1 : 2}`, { at: [s * (W / 2 + 0.08), g + 0.34, 0] }, (k) => {
                const ring = (r) => range(24, (i) => [0, r * Math.cos(TURN * i / 24), r * Math.sin(TURN * i / 24)]);
                k.tube(ring(0.31), 0.028, { closed: true, ...pale });
                for (let i = 0; i < 5; i++) { const a = TURN * i / 10; k.beam([0, 0.31 * Math.cos(a), 0.31 * Math.sin(a)], [0, -0.31 * Math.cos(a), -0.31 * Math.sin(a)], { wide: 0.024, round: true, ...pale }); }
                k.ball([0.04, 0.06, 0.06], { at: [0, 0, 0], of: 'bronze' });
            });
            for (const z of [-D / 2 + 0.05, D / 2 - 0.05]) { const x = s * (W / 2 - 0.06); kit.beam([x, foot + 0.02, z], [x, ground(x, z) - 0.02, z], { wide: 0.045, round: true, ...pale }); }
        }
    }
    // Four posts; the awning over them in stripes, with a scalloped edge before it.
    const X = W / 2 - 0.03, Z0 = -D / 2 + 0.03, Z1 = D / 2 - 0.02, back = eave + 0.3;
    for (const s of [-1, 1]) { kit.beam([s * X, top - 0.02, Z1], [s * X, eave + 0.02, Z1], { wide: 0.05, round: true, ...pale }); kit.beam([s * X, top - 0.02, Z0], [s * X, back, Z0], { wide: 0.05, round: true, ...pale }); kit.beam([s * X, eave - 0.02, Z1], [s * X, back - 0.03, Z0], { wide: 0.035, round: true, ...pale }); }
    for (const [y, z] of [[eave, Z1], [back - 0.02, Z0]]) kit.beam([-X, y, z], [X, y, z], { wide: 0.035, round: true, ...pale });
    const n = 2 * Math.max(3, Math.round(W / 0.42)) + 1, w = (W + 0.3) / n, slope = (t) => [back + 0.05 - (back - eave + 0.16) * t ** 1.25, Z0 - 0.14 + (Z1 - Z0 + 0.6) * t];
    for (let i = 0; i < n; i++) {
        const x0 = -(W + 0.3) / 2 + w * i, look = { of: 'cloth', tint: i % 2 ? band : colour }, rows = range(8, (k) => { const [y, z] = slope(k / 7); return [0, 0.5, 1].map((q) => [x0 + w * q, y, z]); }), [y, z] = slope(1);
        kit.sheet(rows, { thick: 0.01, ...look });
        kit.sheet(range(5, (k) => { const t = k / 4, half = 0.5 * Math.sqrt(Math.max(0.02, 1 - Math.max(0, 2 * t - 1) ** 2)); return [0, 0.5, 1].map((q) => [x0 + w * (0.5 + (q - 0.5) * 2 * half), y - 0.17 * t, z + 0.012]); }), { thick: 0.008, ...look });
    }
    // A string of lamps under its edge, and its sign over it.
    for (let i = 0; i < n; i++) { const [y, z] = slope(0.8); kit.ball(0.026, { at: [-(W + 0.3) / 2 + w * (i + 0.5), y - 0.035, z], of: 'glow', tint: [1, 0.72, 0.36] }); }
    kit.light({ at: [0, eave - 0.12, Z1 + 0.1], color: [1, 0.78, 0.48], bright: 0.8, reach: 5 });
    it.lay(kit, (x, y, z) => [x, top + y, z + 0.03], W);
    if (o.sign !== false) { const y = back + 0.5, z = Z0 + 0.06; it.sign(kit, (a, b, c) => [a, y + b, z + c]); for (const s of [-0.14, 0.14]) kit.beam([s, back - 0.02, Z0], [s, y, z], { wide: 0.03, round: true, ...pale }); }
    kit.spot('keeper', [0, g, -D / 2 - 0.4], { yaw: 0 });
    return 0.96;
}

// ---- chess ------------------------------------------------------------------------
/** The pieces turned on a lathe, [r, y], a square being 1; and what is put on top of each. */
const FOOT = [[0, 0], [0.34, 0], [0.35, 0.05], [0.3, 0.1], [0.31, 0.15], [0.2, 0.24]];
const PIECES = {
    pawn: { line: [...FOOT, [0.12, 0.42], [0.1, 0.58], [0.19, 0.63], [0.1, 0.67]], top: [[0.165, 0.79]] },
    rook: { line: [...FOOT, [0.17, 0.4], [0.16, 0.72], [0.25, 0.79], [0.27, 0.83], [0.27, 1.0], [0.19, 1.0], [0.19, 0.9], [0, 0.9]] },
    bishop: { line: [...FOOT, [0.13, 0.48], [0.1, 0.85], [0.21, 0.92], [0.11, 0.97], [0.17, 1.08], [0.15, 1.22], [0.05, 1.36], [0, 1.37]], top: [[0.05, 1.4]] },
    queen: { line: [...FOOT, [0.15, 0.5], [0.11, 1.05], [0.23, 1.12], [0.12, 1.18], [0.25, 1.48], [0.2, 1.47], [0, 1.43]], top: [[0.08, 1.53]], crown: true },
    king: { line: [...FOOT, [0.16, 0.5], [0.12, 1.12], [0.25, 1.19], [0.13, 1.25], [0.23, 1.5], [0.2, 1.57], [0, 1.62]], cross: true },
    knight: { line: [...FOOT, [0.22, 0.3], [0, 0.32]], horse: true },
};
const ROW = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'];

/** Make the chess set `o` with `kit`: on a table with two stools, or as large as a garden. Returns how high its board is. */
export function chess(kit, o, want, say) {
    known(o, 'chess', ['wide', 'tint', 'dark'], say);
    const W = want.number(o.wide ?? 0.8, "chess's wide", 0.6, 16), table = W < 1.4, q = W / 8.8, { ground } = kit;
    const light = { of: 'enamel', tint: o.tint ? want.tint(o.tint, "chess's tint") : [0.82, 0.72, 0.54] }, dark = { of: 'enamel', tint: o.dark ? want.tint(o.dark, "chess's dark") : [0.1, 0.055, 0.035] };
    const under = [-1, 1].flatMap((a) => [-1, 1].map((b) => ground(a * W / 2, b * W / 2))), g = Math.max(...under), low = Math.min(...under), y = g + (table ? 0.74 : 0.08), thick = table ? 0.045 : y - low + 0.15;
    kit.box([W, thick, W], { at: [0, y - 0.004 - thick / 2, 0], ease: 0.06 * q, ...dark });
    for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) if ((a + b) % 2) kit.box([q, 0.008, q], { at: [(a - 3.5) * q, y - 0.002, (b - 3.5) * q], ...light });
    const s = 0.94 * q, put = (kind, a, b, look, way) => {
        const it = PIECES[kind], at = [(a - 3.5) * q, y, (b - 3.5) * q], p = (x, h, z) => [at[0] + x * s, at[1] + h * s, at[2] + way * z * s];
        kit.turned(it.line.map(([r, h]) => [r * s, h * s]), { at, ...look });
        for (const [r, h] of it.top ?? []) kit.ball(r * s, { at: p(0, h, 0), ...look });
        if (it.crown) for (let i = 0; i < 8; i++) kit.ball(0.045 * s, { at: p(0.225 * Math.sin(TURN * i / 8), 1.49, 0.225 * Math.cos(TURN * i / 8)), ...look });
        if (it.cross) { kit.beam(p(0, 1.56, 0), p(0, 1.86, 0), { wide: 0.07 * s, ...look }); kit.beam(p(-0.1, 1.75, 0), p(0.1, 1.75, 0), { wide: 0.07 * s, ...look }); }
        // (A knight's neck, head, ears and mane.)
        if (it.horse) kit.flesh([[[...p(0, 0.3, -0.04), 0.21 * s], [...p(0, 0.6, -0.1), 0.17 * s], [...p(0, 0.9, -0.02), 0.135 * s]], [[...p(0, 0.93, 0.02), 0.135 * s], [...p(0, 0.86, 0.17), 0.1 * s], [...p(0, 0.76, 0.3), 0.075 * s]], ...[-1, 1].map((k) => [[...p(0.06 * k, 1.02, -0.02), 0.04 * s], [...p(0.07 * k, 1.13, -0.03), 0.03 * s]]), [[...p(0, 1.0, -0.12), 0.04 * s], [...p(0, 0.75, -0.25), 0.045 * s], [...p(0, 0.48, -0.24), 0.04 * s]]], { melt: 0.04 * s, ...look });
    };
    for (let a = 0; a < 8; a++) { put(ROW[a], a, 7, light, -1); put('pawn', a, 6, light, -1); put('pawn', a, 1, dark, 1); put(ROW[a], a, 0, dark, 1); }
    if (!table) return y - g;
    // The table's one leg on three feet, and the stools.
    kit.turned([[0.045, 0], [0.06, 0.1], [0.035, 0.2], [0.05, 0.42], [0.04, 0.52], [0.16, 0.6], [0, 0.6]].map(([r, h]) => [r, h * (y - 0.045 - g - 0.1) / 0.6]), { at: [0, g + 0.1, 0], ...dark });
    for (let i = 0; i < 3; i++) { const a = TURN * i / 3, f = (r) => [r * Math.sin(a), r * Math.cos(a)], [x, z] = f(0.34); kit.tube([[f(0.03)[0], g + 0.2, f(0.03)[1]], [f(0.18)[0], g + 0.15, f(0.18)[1]], [x, ground(x, z) + 0.02, z]], [0.028, 0.026, 0.022], dark); }
    for (const [i, side] of [1, -1].entries()) {
        const z = side * (W / 2 + 0.42), h = ground(0, z);
        kit.turned([[0, 0], [0.17, 0], [0.18, 0.02], [0.17, 0.04], [0, 0.045]], { at: [0, h + 0.42, z], ...light });
        for (let k = 0; k < 3; k++) { const a = TURN * (k + 0.5) / 3, x1 = 0.17 * Math.sin(a), z1 = z + 0.17 * Math.cos(a); kit.beam([0.09 * Math.sin(a), h + 0.43, z + 0.09 * Math.cos(a)], [x1, ground(x1, z1) - 0.02, z1], { wide: 0.03, round: true, ...dark }); }
        kit.spot(`seat ${i + 1}`, [0, h, z], { yaw: side > 0 ? Math.PI : 0, seat: 0.46 });
    }
    return y - g;
}
