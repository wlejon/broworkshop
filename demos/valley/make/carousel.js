// carousel.js — a merry-go-round: a round floor with painted horses on brass
// poles under a striped roof. All that goes round is the part 'round'; the
// horses, in three lots, are 'round up 1' to 'round up 3', which go round with
// it and up and down as they go (things.js). Each has a place to ride on it.
import { known } from "/app/make/parts.js";

const TAU = 2 * Math.PI, GOLD = [0.83, 0.6, 0.2], LOTS = 3;
const COATS = [[0.9, 0.88, 0.82], [0.16, 0.12, 0.1], [0.52, 0.27, 0.12], [0.62, 0.62, 0.64], [0.86, 0.72, 0.48]];

/** Make the carousel `o` with `kit`. Returns { floor, high, horses }. */
export function carousel(kit, o, want, say) {
    known(o, 'carousel', ['wide', 'horses', 'tints', 'coats'], say);
    const R = want.number(o.wide ?? 7.4, "carousel's wide", 4.5, 16) / 2, many = o.horses ?? Math.max(4, Math.min(16, Math.round(2.6 * R))), tints = o.tints ?? [[0.72, 0.07, 0.06], [0.95, 0.9, 0.78]], coats = o.coats ?? COATS;
    if (!Number.isInteger(many) || many < 2 || many > 20) throw new RangeError(`carousel's horses must be a whole number from 2 to 20, not ${say(many)}`);
    for (const [what, list] of [['tints', tints], ['coats', coats]]) { if (!Array.isArray(list) || !list.length || list.length > 12) throw new TypeError(`carousel's ${what} must be a list of 1 to 12 colours, [[r, g, b], ...], not ${say(list)}`); list.forEach((t, i) => want.color(t, `carousel's ${what} ${i}`)); }
    const tint = (i) => tints[((i % tints.length) + tints.length) % tints.length], paint = (t) => ({ of: 'enamel', tint: t }), brass = { of: 'gold' };
    const under = Array.from({ length: 16 }, (_, k) => kit.ground((R + 0.4) * Math.sin(k * TAU / 16), (R + 0.4) * Math.cos(k * TAU / 16))), base = Math.max(...under, kit.ground(0, 0)) + 0.16, foot = Math.min(...under) - 0.3, floor = base + 0.22, eaves = floor + 2.95, peak = eaves + 0.36 * R;
    const P = (r, a, y) => [r * Math.sin(a), y, r * Math.cos(a)], on = (from, to, n) => Array.from({ length: n + 1 }, (_, i) => from + (to - from) * i / n);

    // What it stands on, with a step all round it.
    // (Where the ground falls away under it, it stands on a wall.)
    const stands = base - foot > 0.9 ? base - 0.28 : foot, half = Math.PI * (R + 0.28);
    kit.turned([[0, stands], [R + 0.5, stands], [R + 0.5, base], [0, base]], { of: 'oak', tint: [0.33, 0.22, 0.13] });
    if (stands > foot) kit.wall([[-half, foot], [half, foot], [half, stands + 0.01], [-half, stands + 0.01]], { at: [0, 0, 0], round: R + 0.28, thick: 0.34, course: Math.max(0.4, 0.06 * R), of: 'stone' });
    kit.turned([[R + 0.46, base - 0.01], [R + 0.52, base - 0.01], [R + 0.52, base + 0.03], [R + 0.46, base + 0.03]], brass);
    kit.beam([0, base - 0.05, 0], [0, floor + 0.2, 0], { wide: 0.5, round: true, of: 'iron' });

    kit.part('round', { at: [0, floor, 0] }, (k) => {
        const up = (y) => y - floor;
        k.turned([[0, -0.16], [R, -0.16], [R, 0], [0, 0]], { of: 'pine', tint: [0.6, 0.42, 0.25] });
        // Its rim, gold and colour by turns, and its middle, with looking glasses round it.
        for (const y of [-0.15, -0.01]) k.tube(on(0, TAU * 31 / 32, 31).map((a) => P(R + 0.01, a, y)), 0.022, { closed: true, ...brass });
        const core = 0.2 * R, sides = 10, wide = 2 * core * Math.tan(Math.PI / sides);
        for (let i = 0; i < sides; i++) {
            const a = i * TAU / sides;
            k.box([wide, up(eaves), 0.06], { at: P(core, a, up(eaves) / 2), yaw: a, ...paint(tint(i)) });
            k.box([0.66 * wide, 1.3, 0.02], { at: P(core + 0.035, a, 1.45), yaw: a, of: 'steel', tint: [0.75, 0.8, 0.84] });
            k.tube([[-0.33, 0.8], [-0.33, 1.95], [0, 2.2], [0.33, 1.95], [0.33, 0.8]].map(([u, y]) => { const [x, , z] = P(core + 0.05, a, 0), d = u * 1.1 * wide; return [x + d * Math.cos(a), y, z - d * Math.sin(a)]; }), 0.018, { closed: true, ...brass });
        }
        // Its roof: gores of cloth in its colours, a hem cut in tongues, and lamps round it.
        const gores = Math.max(12, 2 * Math.round(3.4 * R)), out = R + 0.3, top = up(peak), low = up(eaves), slope = (t) => low + (top - low) * (t + 0.16 * Math.sin(Math.PI * t));
        for (let g = 0; g < gores; g++) {
            const a = (u) => (g + u) * TAU / gores;
            k.sheet(on(0, 1, 6).map((t) => on(0, 1, 2).map((u) => P(out * (1 - t) + 0.06, a(u), slope(t) - 0.03 * Math.sin(Math.PI * u) * (1 - t)))), { of: 'cloth', tint: tint(g), thick: 0.012, smooth: false });
            k.sheet(on(0, 1, 4).map((v) => on(0, 1, 6).map((u) => P(out + 0.07, a(u), low + 0.06 - v * (0.2 + 0.16 * Math.sin(Math.PI * u))))), { of: 'cloth', tint: tint(g + 1), thick: 0.012, smooth: false });
            k.ball(0.042, { at: P(out + 0.11, a(0), low + 0.02), of: 'glow', tint: [1, 0.78, 0.4] });
            if (g % 2 === 0) k.beam(P(core, a(0), low - 0.02), P(out, a(0), low - 0.02), { wide: 0.06, of: 'pine', tint: GOLD });
        }
        k.tube(on(0, TAU * 47 / 48, 47).map((a) => P(out + 0.07, a, low + 0.07)), 0.035, { closed: true, ...brass });
        k.turned([[0.2, 0], [0.12, 0.1], [0.05, 0.16], [0.11, 0.28], [0.09, 0.38], [0.02, 0.46], [0.012, 0.8], [0, 0.82]], { at: [0, top - 0.02, 0], ...brass });
        for (let i = 0; i < many; i++) { const [x, , z] = P(ring(i), i * TAU / many, 0); k.beam([x, 0, z], [x, low - 0.02, z], { wide: 0.042, round: true, ...brass }); }
    });
    for (let i = 0; i < 3; i++) kit.light({ at: P(0.62 * R, i * TAU / 3 + 0.5, floor + 2.75), color: [1, 0.78, 0.46], bright: 0.9, reach: 2.2 * R });

    for (let lot = 0; lot < LOTS; lot++) if (lot < many) kit.part(`round up ${lot + 1}`, { at: [0, floor, 0] }, (k) => { for (let i = lot; i < many; i += LOTS) horse(k, i); });
    for (let i = 0; i < many; i++) { const a = i * TAU / many; kit.spot(`horse ${i + 1}`, P(ring(i), a, floor + 0.3), { yaw: a + Math.PI / 2, seat: 1.02, part: `round up ${i % LOTS + 1}` }); }
    return { floor, high: peak + 0.8, horses: many };

    /** How far out the horse `i` is: in two rings if there are many. */
    function ring(i) { return many > 7 && R > 3.2 ? (i % 2 ? 0.58 : 0.84) * R : 0.78 * R; }

    /** The horse `i`, at a gallop about its pole, its way round as the floor goes. */
    function horse(k, i) {
        const a = i * TAU / many, [cx, , cz] = P(ring(i), a, 0), c = Math.cos(a + Math.PI / 2), s = Math.sin(a + Math.PI / 2), H = 1.15, coat = coats[i % coats.length], trim = tint(i % tints.length), dark = coat[0] + coat[1] + coat[2] > 1.2 ? [0.2, 0.13, 0.09] : GOLD;
        const at = ([x, y, z, ...r]) => [cx + x * c + z * s, H + y, cz + z * c - x * s, ...r], both = (limb) => [-1, 1].map((m) => limb.map(([x, y, z, r]) => [m * x, y, z, r]));
        const body = [[[0, 0.01, -0.4, 0.17], [0, -0.01, -0.05, 0.165], [0, 0.03, 0.34, 0.165]], [[0, 0.1, 0.38, 0.14], [0, 0.36, 0.58, 0.095], [0, 0.5, 0.64, 0.085]], [[0, 0.53, 0.63, 0.085], [0, 0.43, 0.8, 0.06], [0, 0.36, 0.9, 0.05]],
            ...both([[0.045, 0.58, 0.6, 0.024], [0.055, 0.69, 0.6, 0.008]]),
            [[0.09, -0.04, 0.36, 0.085], [0.1, -0.16, 0.6, 0.052], [0.1, -0.36, 0.55, 0.032], [0.1, -0.42, 0.45, 0.04]], [[-0.09, -0.04, 0.36, 0.085], [-0.1, -0.2, 0.55, 0.052], [-0.1, -0.4, 0.66, 0.032], [-0.1, -0.5, 0.68, 0.04]],
            ...both([[0.09, -0.02, -0.42, 0.11], [0.1, -0.22, -0.5, 0.06], [0.1, -0.34, -0.7, 0.036], [0.1, -0.48, -0.78, 0.04]])];
        const hair = [[[0, 0.63, 0.6, 0.03], [0, 0.5, 0.5, 0.045], [0, 0.32, 0.42, 0.045], [0, 0.2, 0.28, 0.03]], [[0, 0.12, -0.54, 0.035], [0, 0.1, -0.68, 0.055], [0, -0.12, -0.8, 0.05], [0, -0.3, -0.86, 0.012]]];
        k.flesh(body.map((l) => l.map(at)), { ...paint(coat), melt: 0.03, fine: 46 });
        k.flesh(hair.map((l) => l.map(at)), { ...paint(dark), melt: 0.015, fine: 44 });
        for (const m of [-1, 1]) k.ball(0.016, { at: at([m * 0.062, 0.52, 0.74]), ...paint([0.02, 0.02, 0.02]) });
        // Its saddle and its cloth, its reins and girth.
        const over = (r, z0, z1, from) => on(0, 1, 4).map((t) => on(-from, from, 10).map((b) => at([r * Math.sin(b), 0.01 + r * Math.cos(b), z0 + (z1 - z0) * t])));
        k.sheet(over(0.178, -0.26, 0.22, 1.75), { ...paint(trim), thick: 0.008 });
        k.sheet(over(0.196, -0.16, 0.14, 1.05), { of: 'leather', tint: [0.3, 0.13, 0.06], thick: 0.02 });
        for (const z of [-0.27, 0.23]) k.tube(on(-1.75, 1.75, 12).map((b) => at([0.183 * Math.sin(b), 0.01 + 0.183 * Math.cos(b), z])), 0.011, brass);
        k.tube([[0.07, 0.4, 0.84], [0.13, 0.3, 0.5], [0.1, 0.22, 0.2], [0, 0.24, 0.12], [-0.1, 0.22, 0.2], [-0.13, 0.3, 0.5], [-0.07, 0.4, 0.84]].map(at), 0.009, { of: 'leather', tint: trim });
    }
}
