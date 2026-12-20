// music.js — what music comes out of, one touch starting it (the role plays): a
// music box, open, a dancer going round on it before a mirror; and an upright
// piano that plays by itself, with its stool.
import { known } from "/app/make/parts.js";

const SIDE = Math.PI / 2, TURN = 2 * Math.PI, GOLD = { of: 'gold' };

/** Make the music box `o` with `kit`, its front +z. Returns how high it is, its lid up. */
export function musicbox(kit, o, want, say) {
    known(o, 'musicbox', ['wide', 'tint', 'lining', 'dress'], say);
    const W = want.number(o.wide ?? 0.9, "musicbox's wide", 0.25, 6), u = W / 0.9, p = (x, y, z) => [x * u, y * u, z * u], r = (line) => line.map(([a, y]) => [a * u, y * u]);
    const wood = { of: 'enamel', tint: o.tint ? want.tint(o.tint, "musicbox's tint") : [0.2, 0.05, 0.035] }, plush = { of: 'cloth', tint: o.lining ? want.tint(o.lining, "musicbox's lining") : [0.42, 0.02, 0.06] }, dress = { of: 'cloth', tint: o.dress ? want.tint(o.dress, "musicbox's dress") : [0.92, 0.55, 0.66] }, skin = { of: 'enamel', tint: [0.86, 0.6, 0.47] };
    // The box on its four feet, with a band of gold about it, and its lining.
    for (const x of [-0.4, 0.4]) for (const z of [-0.27, 0.27]) kit.ball(p(0.045, 0.045, 0.045), { at: p(x, 0.04, z), ...GOLD });
    kit.box(p(0.9, 0.05, 0.64), { at: p(0, 0.09, 0), ease: 0.015 * u, ...wood });
    for (const s of [-1, 1]) {
        kit.box(p(0.9, 0.26, 0.035), { at: p(0, 0.235, s * 0.3), ease: 0.01 * u, ...wood });
        kit.box(p(0.035, 0.26, 0.6), { at: p(s * 0.432, 0.235, 0), ease: 0.01 * u, ...wood });
        kit.box(p(0.906, 0.018, 0.012), { at: p(0, 0.14, s * 0.317), ...GOLD });
        kit.box(p(0.906, 0.018, 0.012), { at: p(0, 0.34, s * 0.317), ...GOLD });
        for (const y of [0.14, 0.34]) kit.box(p(0.012, 0.018, 0.63), { at: p(s * 0.449, y, 0), ...GOLD });
    }
    kit.box(p(0.83, 0.02, 0.565), { at: p(0, 0.3, 0), ease: 0.006 * u, ...plush });
    kit.ball(p(0.035, 0.045, 0.012), { at: p(0, 0.27, 0.32), ...GOLD });
    // Its lid, open, with the mirror in it.
    const lean = -0.16, hinge = [0.375, -0.3], up = (h, out) => p(0, hinge[0] + h * Math.cos(lean) - out * Math.sin(lean), hinge[1] + h * Math.sin(lean) + out * Math.cos(lean));
    kit.box(p(0.9, 0.62, 0.05), { at: up(0.31, 0), tilt: lean, ease: 0.02 * u, ...wood });
    kit.box(p(0.8, 0.52, 0.01), { at: up(0.31, 0.027), tilt: lean, ...plush });
    kit.box(p(0.6, 0.42, 0.012), { at: up(0.32, 0.032), tilt: lean, ease: 0.004 * u, ...GOLD });
    kit.box(p(0.56, 0.38, 0.012), { at: up(0.32, 0.035), tilt: lean, of: 'steel', tint: [0.94, 0.95, 0.96] });
    for (const x of [-0.28, 0.28]) kit.tube([p(x, 0.36, -0.315), p(x + 0.06, 0.36, -0.315)], 0.012 * u, GOLD);
    // What plays, under glass beside her: the drum with its pins, and the comb they pluck; and the key that winds it.
    kit.box(p(0.24, 0.012, 0.42), { at: p(-0.27, 0.314, 0), ...GOLD });
    kit.tube([p(-0.3, 0.355, -0.17), p(-0.3, 0.355, 0.17)], 0.036 * u, GOLD);
    for (let i = 0; i < 46; i++) { const a = kit.chance() * Math.PI, z = -0.155 + 0.31 * kit.chance(); kit.ball(0.0045 * u, { at: p(-0.3 + 0.037 * Math.cos(a), 0.355 + 0.037 * Math.sin(a), z), of: 'steel' }); }
    for (let i = 0; i < 20; i++) { const long = 0.05 + 0.03 * i / 19; kit.box(p(long, 0.005, 0.0125), { at: p(-0.255 + long / 2, 0.357, -0.15 + 0.0158 * i), of: 'steel' }); }
    kit.tube([p(0.45, 0.22, 0), p(0.52, 0.22, 0)], 0.012 * u, GOLD);
    for (const s of [-1, 1]) kit.tube(Array.from({ length: 16 }, (_, i) => p(0.53, 0.22 + s * 0.035 + 0.032 * Math.sin(TURN * i / 16), 0.032 * Math.cos(TURN * i / 16))), 0.008 * u, { closed: true, ...GOLD });
    // The dancer on her stand, up on one toe.
    kit.turned(r([[0, 0], [0.13, 0], [0.13, 0.012], [0.1, 0.02], [0, 0.022]]), { at: p(0.13, 0.308, 0.02), ...GOLD });
    kit.part('dancer', { at: p(0.13, 0.33, 0.02) }, (k) => {
        k.turned(r([[0, 0], [0.05, 0], [0.045, 0.012], [0, 0.014]]), GOLD);
        k.tube([p(0, 0.012, 0), p(0, 0.05, 0), p(0.004, 0.115, 0.004), p(0.006, 0.2, 0)], [0.0055, 0.009, 0.0105, 0.016].map((v) => v * u), skin);
        k.tube([p(-0.006, 0.2, 0), p(-0.062, 0.15, 0.012), p(-0.012, 0.11, 0.014)], [0.016, 0.0115, 0.006].map((v) => v * u), skin);
        // (Her skirt stands out in folds, two of them.)
        for (const [y, w, drop] of [[0.218, 0.115, 0.016], [0.224, 0.098, 0.004]]) k.sheet([0.15, 0.55, 1].map((v) => Array.from({ length: 49 }, (_, i) => { const a = TURN * i / 48, e = w * v; return p(e * Math.sin(a), y - drop * v * v + 0.007 * v * Math.sin(12 * a), e * Math.cos(a)); })), { thick: 0.002 * u, ...dress });
        k.turned(r([[0, 0.205], [0.022, 0.21], [0.018, 0.24], [0.025, 0.272], [0.021, 0.288], [0.008, 0.294], [0, 0.295]]), dress);
        k.tube([p(0, 0.288, 0), p(0, 0.312, 0)], 0.0075 * u, skin);
        for (const s of [-1, 1]) k.tube([p(s * 0.021, 0.284, 0), p(s * 0.062, 0.325, 0.008), p(s * 0.045, 0.372, 0.012), p(s * 0.008, 0.395, 0.012)], [0.0075, 0.0065, 0.0055, 0.0045].map((v) => v * u), skin);
        k.ball(p(0.019, 0.023, 0.02), { at: p(0, 0.332, 0.001), ...skin });
        k.ball(p(0.0205, 0.02, 0.02), { at: p(0, 0.34, -0.005), of: 'enamel', tint: [0.1, 0.045, 0.02] });
        k.ball(p(0.011, 0.011, 0.011), { at: p(0, 0.362, -0.01), of: 'enamel', tint: [0.1, 0.045, 0.02] });
    });
    kit.spot('button', p(0, 0, 0.6), {});
    return (hinge[0] + 0.62) * u;
}

/** Make the piano `o` with `kit`, its keys to +z. Returns how high it is. */
export function piano(kit, o, want, say) {
    known(o, 'piano', ['high', 'tint', 'stool', 'candles'], say);
    const H = want.number(o.high ?? 1.3, "piano's high", 0.4, 6), u = H / 1.3, p = (x, y, z) => [x * u, y * u, z * u], r = (line) => line.map(([a, y]) => [a * u, y * u]);
    const wood = { of: 'enamel', tint: o.tint ? want.tint(o.tint, "piano's tint") : [0.045, 0.02, 0.012] }, ivory = { of: 'enamel', tint: [0.86, 0.83, 0.74] }, black = { of: 'enamel', tint: [0.012, 0.012, 0.014] };
    // The case: its back, ends, lid, the panels above the keys and below them, the bed they lie on.
    kit.box(p(1.42, 1.22, 0.34), { at: p(0, 0.65, -0.16), ease: 0.012 * u, ...wood });
    kit.box(p(1.52, 0.05, 0.42), { at: p(0, 1.275, -0.15), ease: 0.016 * u, ...wood });
    kit.box(p(1.5, 0.09, 0.4), { at: p(0, 0.045, -0.15), ease: 0.016 * u, ...wood });
    kit.box(p(1.46, 0.07, 0.36), { at: p(0, 0.66, 0.18), ease: 0.012 * u, ...wood });
    for (const s of [-1, 1]) {
        kit.box(p(0.07, 0.2, 0.36), { at: p(s * 0.7, 0.76, 0.18), ease: 0.025 * u, ...wood });
        kit.turned(r([[0, 0], [0.05, 0], [0.05, 0.05], [0.028, 0.09], [0.045, 0.2], [0.036, 0.42], [0.05, 0.5], [0.028, 0.54], [0.05, 0.6], [0.05, 0.63], [0, 0.63]]), { at: p(s * 0.66, 0, 0.31), ...wood });
        kit.box(p(0.1, 0.06, 0.5), { at: p(s * 0.66, 0.03, 0.12), ease: 0.015 * u, ...wood });
        kit.box(p(0.46, 0.28, 0.014), { at: p(s * 0.42, 1.08, 0.012), ease: 0.006 * u, of: 'enamel', tint: wood.tint.map((v) => Math.min(1, 1.7 * v + 0.01)) });
        kit.tube([p(s * 0.2, 0.96, 0.024), p(s * 0.64, 0.96, 0.024), p(s * 0.64, 1.2, 0.024), p(s * 0.2, 1.2, 0.024)], 0.005 * u, { closed: true, ...GOLD });
    }
    kit.box(p(1.2, 0.4, 0.014), { at: p(0, 0.36, 0.012), ease: 0.006 * u, of: 'enamel', tint: wood.tint.map((v) => Math.min(1, 1.7 * v + 0.01)) });
    for (const x of [-0.08, 0.08]) kit.box(p(0.05, 0.02, 0.13), { at: p(x, 0.12, 0.08), ease: 0.008 * u, ...GOLD });
    // Fifty-two white keys and thirty-six black, as they lie, and felt behind them.
    const each = 1.31 / 52;
    for (let i = 0; i < 52; i++) {
        const x = -0.655 + (i + 0.5) * each;
        kit.box(p(each - 0.0016, 0.022, 0.15), { at: p(x, 0.712, 0.265), ease: 0.002 * u, ...ivory });
        if (i < 51 && ![1, 4].includes(i % 7)) kit.box(p(0.012, 0.018, 0.095), { at: p(x + each / 2, 0.731, 0.238), ease: 0.003 * u, ...black });
    }
    kit.box(p(1.32, 0.012, 0.012), { at: p(0, 0.726, 0.186), of: 'cloth', tint: [0.4, 0.02, 0.03] });
    kit.box(p(1.34, 0.17, 0.02), { at: p(0, 0.82, 0.14), tilt: -0.3, ease: 0.006 * u, ...wood });
    // The music on its rest.
    kit.box(p(0.5, 0.025, 0.05), { at: p(0, 0.93, 0.05), ...wood });
    for (const s of [-1, 1]) { kit.box(p(0.19, 0.26, 0.003), { at: p(s * 0.097, 1.07, 0.05), tilt: -0.16, yaw: -s * 0.08, of: 'paper', tint: [0.88, 0.85, 0.76] }); for (let i = 0; i < 6; i++) kit.box(p(0.15, 0.008, 0.002), { at: p(s * 0.097, 0.975 + 0.036 * i, 0.07 - 0.0058 * i), tilt: -0.16, yaw: -s * 0.08, of: 'enamel', tint: [0.12, 0.11, 0.1] }); }
    if (o.candles !== false) for (const s of [-1, 1]) {
        kit.tube([p(s * 0.67, 1.02, 0.01), p(s * 0.68, 1.0, 0.09), p(s * 0.68, 1.05, 0.11)], 0.007 * u, GOLD);
        kit.turned(r([[0, 0], [0.035, 0.006], [0.035, 0.012], [0.013, 0.012], [0.013, 0.11], [0, 0.11]]), { at: p(s * 0.68, 1.05, 0.11), ...ivory });
        kit.ball(p(0.006, 0.016, 0.006), { at: p(s * 0.68, 1.178, 0.11), of: 'glow', tint: [1, 0.72, 0.3] });
        kit.light({ at: p(s * 0.68, 1.2, 0.2), color: [1, 0.72, 0.4], bright: 0.2, reach: 3 * Math.sqrt(u) });
    }
    // Its stool.
    if (o.stool !== false) {
        kit.turned(r([[0, 0.46], [0.19, 0.46], [0.2, 0.49], [0.17, 0.53], [0, 0.54]]), { at: p(0, 0, 0.78), of: 'leather', tint: [0.3, 0.03, 0.03] });
        kit.turned(r([[0, 0.16], [0.045, 0.16], [0.05, 0.22], [0.025, 0.28], [0.03, 0.46], [0, 0.46]]), { at: p(0, 0, 0.78), ...wood });
        for (let i = 0; i < 4; i++) { const a = TURN * (i + 0.5) / 4; kit.tube([p(0.03 * Math.sin(a), 0.2, 0.78 + 0.03 * Math.cos(a)), p(0.13 * Math.sin(a), 0.14, 0.78 + 0.13 * Math.cos(a)), p(0.2 * Math.sin(a), 0.015, 0.78 + 0.2 * Math.cos(a))], 0.016 * u, wood); }
        kit.spot('seat', p(0, 0.54, 0.78), { yaw: Math.PI });
    }
    kit.spot('button', p(0.5, 0, 0.75), {});
    return H;
}
