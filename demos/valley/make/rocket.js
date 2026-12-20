// rocket.js — a rocket on its pad, which flies off on its fire when its button is
// touched and comes back down (the role answers, how: 'launches'); and a jukebox,
// which plays to who comes near it (the role plays).
import { known } from "/app/make/parts.js";

const SIDE = Math.PI / 2, TURN = 2 * Math.PI;

/** Make the rocket `o` with `kit`, its button before it at +z. Returns how high its nose is. */
export function rocket(kit, o, want, say) {
    known(o, 'rocket', ['high', 'tint', 'trim', 'fins', 'tower', 'glow'], say);
    const H = want.number(o.high ?? 8, "rocket's high", 2, 30), u = H / 8, p = (x, y, z) => [x * u, y * u, z * u], r = (line) => line.map(([a, y]) => [a * u, y * u]), n = Math.round(want.number(o.fins ?? 4, "rocket's fins", 2, 8));
    const body = { of: 'enamel', tint: o.tint ? want.tint(o.tint, "rocket's tint") : [0.55, 0.53, 0.48] }, trim = { of: 'enamel', tint: o.trim ? want.tint(o.trim, "rocket's trim") : [0.5, 0.035, 0.02] }, iron = { of: 'iron' }, steel = { of: 'steel' }, pad = { of: 'plaster', tint: [0.2, 0.2, 0.19] };
    // Its pad, with the pit its fire goes down, striped at its edge; level, whatever the slope.
    const R = 2.1, low = Math.min(0, ...Array.from({ length: 8 }, (_, i) => kit.ground(R * u * Math.sin(TURN * i / 8), R * u * Math.cos(TURN * i / 8)))) / u - 0.3, deck = 0.3 + Math.max(0, ...Array.from({ length: 8 }, (_, i) => kit.ground(R * u * Math.sin(TURN * i / 8), R * u * Math.cos(TURN * i / 8)))) / u;
    kit.turned(r([[0, low], [R, low], [R, deck - 0.04], [R - 0.05, deck], [0.75, deck], [0.6, deck - 0.2], [0, deck - 0.22]]), pad);
    for (let i = 0; i < 24; i++) { const a = TURN * i / 24; kit.box(p(0.3, 0.012, 0.2), { at: p((R - 0.2) * Math.sin(a), deck + 0.004, (R - 0.2) * Math.cos(a)), yaw: a, of: 'paint', tint: i % 2 ? [0.6, 0.42, 0.02] : [0.04, 0.04, 0.04] }); }
    const foot = deck + 0.62;
    for (let i = 0; i < n; i++) { const a = TURN * (i + 0.5) / n, c = Math.sin(a), s = Math.cos(a); kit.beam(p(0.95 * c, deck - 0.02, 0.95 * s), p(0.52 * c, foot + 0.1, 0.52 * s), { wide: 0.12 * u, ...iron }); kit.box(p(0.2, 0.05, 0.16), { at: p(0.5 * c, foot + 0.06, 0.5 * s), yaw: a, ...iron }); }
    // A tower beside it, with its braces and an arm or two.
    if (o.tower !== false) {
        const X = -1.55, w = 0.32, top = 6.6;
        for (const x of [-w, w]) for (const z of [-w, w]) kit.beam(p(X + x, deck, z), p(X + x, deck + top, z), { wide: 0.07 * u, ...trim });
        for (let i = 0; i <= 8; i++) { const y = deck + 0.1 + i * (top - 0.15) / 8; for (const s of [-w, w]) { kit.beam(p(X - w, y, s), p(X + w, y, s), { wide: 0.04 * u, ...trim }); kit.beam(p(X + s, y, -w), p(X + s, y, w), { wide: 0.04 * u, ...trim }); if (i < 8) kit.beam(p(X - w, y, s), p(X + w, y + (top - 0.15) / 8, s), { wide: 0.028 * u, ...trim }); } }
        for (const y of [3.325, 5.74]) kit.box(p(0.72, 0.06, 0.26), { at: p(X + w + 0.32, deck + y, 0), ...iron });
        kit.beam(p(X, deck + top - 0.05, -w), p(X, deck + top - 0.05, w), { wide: 0.05 * u, ...trim });
        kit.ball(0.09 * u, { at: p(X, deck + top + 0.04, 0), of: 'glow', tint: [1, 0.12, 0.06] });
    }
    // Itself: drawn out of one line from its tail to its nose, banded, with a window, fins, and the bell it burns from.
    const tall = 8 - foot, at = (f) => foot + f * tall, girth = (f) => 0.2 + 0.36 * Math.sin(Math.PI * Math.min(1, 0.2 + 0.8 * f)) ** 0.75 * (f > 0.55 ? Math.sqrt(Math.max(0, 1 - ((f - 0.55) / 0.45) ** 2)) : 1) - (f > 0.55 ? 0.2 * ((f - 0.55) / 0.45) : 0);
    kit.part('rocket', { at: [0, 0, 0] }, (k) => {
        const line = (from, to, out = 0) => Array.from({ length: 25 }, (_, i) => { const f = from + (to - from) * i / 24; return [Math.max(0, girth(f) + out), at(f)]; });
        k.turned(r([[0, at(0)], ...line(0, 0.78)]), body);
        k.turned(r(line(0.78, 1)), trim);
        for (const f of [0.12, 0.6]) k.turned(r([[girth(f) - 0.02, at(f)], [girth(f) + 0.012, at(f)], [girth(f + 0.025) + 0.012, at(f + 0.025)], [girth(f + 0.025) - 0.02, at(f + 0.025)]]), trim);
        for (const f of [0.3, 0.45, 0.77]) k.turned(r([[girth(f) - 0.01, at(f)], [girth(f) + 0.006, at(f) + 0.008], [girth(f) - 0.01, at(f) + 0.016]]), steel);
        const g = girth(0.68);
        k.turned(r([[0, 0], [0.15, 0], [0.16, 0.02], [0.2, 0.03], [0.2, 0.07], [0.15, 0.08], [0.14, 0.05], [0, 0.05]]), { at: p(0, at(0.68), g - 0.05), tilt: SIDE, ...steel });
        k.ball(p(0.145, 0.145, 0.05), { at: p(0, at(0.68), g), of: 'glow', tint: o.glow ?? [1, 0.82, 0.5] });
        // (A door, with its rivets.)
        k.sheet([0, 1].map((e) => Array.from({ length: 5 }, (_, j) => { const a = -0.42 + 0.21 * j, f = 0.36 + 0.14 * e; return p((girth(f) + 0.012) * Math.sin(a), at(f), (girth(f) + 0.012) * Math.cos(a)); })), { of: 'enamel', tint: body.tint.map((v) => 0.8 * v), thick: 0.012 * u });
        for (let i = 0; i < n; i++) {
            const a = TURN * i / n, fin = [[0.3, at(0.3)], [0.58, at(0.2)], [1.0, at(-0.02)], [1.08, at(-0.085)], [0.92, at(-0.06)], [0.28, at(0.02)]];
            k.plate(r(fin), { thick: 0.05 * u, yaw: a, ...trim });
        }
        k.turned(r([[0.14, at(0) + 0.02], [0.17, at(0) - 0.06], [0.3, at(0) - 0.4], [0.32, at(0) - 0.42], [0.28, at(0) - 0.4], [0.12, at(0)]]), iron);
        k.fire({ at: p(0, at(0) - 0.3, 0), way: [0, -1, 0], wide: 0.4 * u, tall: Math.min(12, 3.4 * u) });
        k.light({ at: p(0, at(0.68), g + 0.35), color: [1, 0.8, 0.5], bright: 0.4, reach: 5 });
    });
    kit.smoke({ at: p(0, deck, 0), wide: Math.min(3, 2.2 * u), tall: Math.min(14, 6 * u), thick: 1.4, dark: 0.05, steam: 0.5 });
    // Its button, on a desk before the pad.
    const z = R + 0.55 / u, g = kit.ground(0, z * u);
    kit.beam([0, g - 0.2, z * u], [0, g + 0.86, z * u], { wide: 0.09, ...iron });
    kit.box([0.36, 0.06, 0.28], { at: [0, g + 0.9, z * u], tilt: 0.4, of: 'enamel', tint: [0.5, 0.36, 0.02] });
    kit.turned([[0, 0], [0.1, 0], [0.1, 0.02], [0.075, 0.02], [0.075, 0.05], [0.06, 0.065], [0, 0.068]], { at: [0, g + 0.925, z * u + 0.01], tilt: 0.4, of: 'glow', tint: [1, 0.08, 0.04] });
    kit.spot('button', [0, g, z * u + 0.4], {});
    return H;
}

/** Make the jukebox `o` with `kit`, its face +z. Returns how high it is. */
export function jukebox(kit, o, want, say) {
    known(o, 'jukebox', ['high', 'tint', 'trim', 'glow'], say);
    const H = want.number(o.high ?? 1.55, "jukebox's high", 0.5, 6), u = H / 1.55, p = (x, y, z) => [x * u, y * u, z * u], r = (line) => line.map(([a, y]) => [a * u, y * u]);
    const wood = { of: 'paint', tint: o.tint ? want.tint(o.tint, "jukebox's tint") : [0.22, 0.075, 0.03] }, chrome = { of: 'steel', tint: o.trim ? want.tint(o.trim, "jukebox's trim") : [0.75, 0.75, 0.74] }, glows = o.glow ? [o.glow, o.glow.map((v) => Math.min(1, 0.4 + v))] : [[1, 0.42, 0.06], [0.25, 0.9, 0.45]];
    const W = 0.46, up = 1.55 - W, arch = (w, from, n = 20) => [[-w, from], ...Array.from({ length: n + 1 }, (_, i) => { const a = Math.PI * (1 - i / n); return [w * Math.cos(a), up + w * Math.sin(a)]; }), [w, from]], pane = { of: 'pane' };
    kit.plate(r(arch(W, 0.08)), { thick: 0.5 * u, at: p(0, 0, -0.05), ...wood });
    kit.box(p(0.98, 0.1, 0.6), { at: p(0, 0.05, -0.02), ease: 0.02 * u, ...chrome });
    // Bowed tubes of light that go up its sides and over its top, held by bands.
    const tube = (w, z, rr, look) => kit.tube(arch(w, 0.14, 24).map(([x, y]) => p(x, y, z)), rr * u, look);
    tube(W - 0.035, 0.215, 0.034, { of: 'glow', tint: glows[0] });
    tube(W - 0.115, 0.215, 0.026, { of: 'glow', tint: glows[1] });
    tube(W - 0.076, 0.225, 0.011, chrome);
    tube(W + 0.004, 0.2, 0.011, chrome);
    for (const s of [-1, 1]) for (const y of [0.2, 0.6, 1.0]) kit.box(p(0.2, 0.035, 0.1), { at: p(s * (W - 0.075), y, 0.22), ease: 0.01 * u, ...chrome });
    // Its window, records behind it on their spindle, and the one that is played.
    const inner = W - 0.16;
    kit.plate(r(arch(inner, 0.86)), { thick: 0.02 * u, at: p(0, 0, 0.205), of: 'paint', tint: [0.04, 0.03, 0.05] });
    kit.plate(r(arch(inner - 0.02, 0.88)), { thick: 0.006 * u, at: p(0, 0, 0.33), ...pane });
    kit.tube([p(-inner, 0.86, 0.26), p(inner, 0.86, 0.26)], 0.02 * u, chrome);
    for (let i = 0; i < 9; i++) kit.turned(r([[0, 0], [0.09, 0], [0.09, 0.004], [0, 0.004]]), { at: p(-0.16 + 0.04 * i, 1.28, 0.25), roll: SIDE, of: 'rubber', tint: [0.02, 0.02, 0.022] });
    kit.part('record', { at: p(0, 0.95, 0.27) }, (k) => {
        k.turned(r([[0, 0], [0.16, 0], [0.16, 0.005], [0.06, 0.005], [0.06, 0.007], [0, 0.007]]), { of: 'rubber', tint: [0.02, 0.02, 0.022] });
        k.turned(r([[0, 0.007], [0.055, 0.007], [0.055, 0.009], [0, 0.009]]), { of: 'paint', tint: [0.6, 0.08, 0.04] });
        k.box(p(0.05, 0.003, 0.012), { at: p(0.03, 0.011, 0), of: 'paint', tint: [0.8, 0.75, 0.6] });
    });
    kit.tube([p(0.2, 0.96, 0.22), p(0.19, 1.0, 0.24), p(0.08, 0.972, 0.28)], 0.007 * u, chrome);
    // Its titles, keys, the slot for a coin, and the grille its music comes through.
    kit.box(p(2 * inner, 0.12, 0.05), { at: p(0, 0.765, 0.22), tilt: -0.35, ...chrome });
    for (let i = 0; i < 4; i++) kit.box(p(0.12, 0.07, 0.01), { at: p(-0.21 + 0.14 * i, 0.775, 0.25), tilt: -0.35, of: 'glow', tint: [0.95, 0.88, 0.65] });
    for (let i = 0; i < 10; i++) kit.box(p(0.035, 0.03, 0.03), { at: p(-0.225 + 0.05 * i, 0.685, 0.235), ease: 0.004 * u, of: 'enamel', tint: i % 2 ? [0.75, 0.72, 0.62] : [0.6, 0.06, 0.03] });
    kit.box(p(0.05, 0.08, 0.02), { at: p(0.28, 0.6, 0.215), ...chrome });
    kit.plate(r([[-0.27, 0.16], [-0.27, 0.5], [-0.16, 0.6], [0.16, 0.6], [0.27, 0.5], [0.27, 0.16]]), { thick: 0.02 * u, at: p(0, 0, 0.205), of: 'cloth', tint: [0.34, 0.24, 0.1] });
    for (let i = 0; i < 7; i++) { const x = -0.24 + 0.08 * i; kit.tube([p(x, 0.16, 0.222), p(0.75 * x, 0.6 - 0.1 * Math.abs(x) / 0.24, 0.222)], 0.008 * u, chrome); }
    for (const y of [0.28, 0.42]) kit.tube([p(-0.27, y, 0.228), p(0.27, y, 0.228)], 0.007 * u, chrome);
    kit.light({ at: p(0, 1.15, 0.6), color: glows[0], bright: 0.6, reach: 5 * Math.sqrt(u) });
    kit.light({ at: p(0, 0.5, 0.55), color: glows[1], bright: 0.25, reach: 3 * Math.sqrt(u) });
    return H;
}
