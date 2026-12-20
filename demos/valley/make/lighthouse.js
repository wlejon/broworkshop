// lighthouse.js — a lighthouse: its banded tower, the gallery about its lamp, the
// lamp that turns (the role turns) and throws its light far out over the land by
// night, and the ladder up its back to the gallery; and a pair of wooden gates
// between posts, that open to a touch (the role answers).
import { known } from "/app/make/parts.js";

const SIDE = Math.PI / 2, TURN = 2 * Math.PI;

/** Make the lighthouse `o` with `kit`, its door at +z. Returns { gallery: how high one stands up there, top }. */
export function lighthouse(kit, o, want, say) {
    known(o, 'lighthouse', ['high', 'wide', 'tint', 'band', 'bands', 'glow', 'reach'], say);
    const H = want.number(o.high ?? 11, "lighthouse's high", 5, 30), W = want.number(o.wide ?? 4.2, "lighthouse's wide", 2.6, 9), R = W / 2, n = Math.round(want.number(o.bands ?? 2, "lighthouse's bands", 0, 6)), glow = o.glow ?? [1, 0.9, 0.62];
    const wall = { of: 'plaster', tint: o.tint ? want.tint(o.tint, "lighthouse's tint") : [0.88, 0.86, 0.8] }, red = { of: 'plaster', tint: o.band ? want.tint(o.band, "lighthouse's band") : [0.68, 0.07, 0.05] }, iron = { of: 'enamel', tint: [0.04, 0.045, 0.05] }, steel = { of: 'steel' };
    const under = Array.from({ length: 16 }, (_, i) => kit.ground((R + 0.3) * Math.sin(TURN * i / 16), (R + 0.3) * Math.cos(TURN * i / 16))), floor = Math.max(...under) + 0.15, low = Math.min(...under) - 0.4, deck = floor + H - 2.6, top = 0.66 * R;
    const girth = (y) => top + (R - top) * Math.max(0, 1 - (y - floor) / (deck - floor)) ** 1.35;
    // A foot of stone, the tower in bands, and slits of light up it.
    kit.turned([[0, low], [R + 0.35, low], [R + 0.3, floor], [R + 0.12, floor + 0.04], [0, floor + 0.05]], { of: 'stone' });
    const parts = 2 * n + 1, line = (a, b) => [[0, a], ...Array.from({ length: 9 }, (_, i) => { const y = a + (b - a) * i / 8; return [girth(y), y]; }), [0, b]];
    for (let i = 0; i < parts; i++) kit.turned(line(floor + (deck - floor) * i / parts, floor + (deck - floor) * (i + 1) / parts), i % 2 ? red : wall);
    for (let y = floor + 3, i = 0; y < deck - 1; y += 2.2, i++) { const a = 0.35 * (i % 2 ? 1 : -1), g = girth(y) - 0.04; for (const [size, look] of [[[0.42, 0.72, 0.12], { of: 'stone' }], [[0.26, 0.54, 0.16], { of: 'glow', tint: [1, 0.78, 0.45] }]]) kit.box(size, { at: [g * Math.sin(a), y, g * Math.cos(a)], yaw: a, ...look }); }
    // Its door, under a small arch, and steps to it.
    const g = girth(floor + 1);
    kit.box([1.3, 2.3, 0.5], { at: [0, floor + 1.15, g - 0.12], ease: 0.06, of: 'stone' });
    kit.box([0.95, 1.95, 0.12], { at: [0, floor + 0.98, g + 0.1], ...red });
    for (const y of [0.45, 1.5]) kit.box([0.8, 0.06, 0.03], { at: [0, floor + y, g + 0.17], of: 'iron' });
    kit.ball(0.04, { at: [0.34, floor + 1, g + 0.2], of: 'gold' });
    for (let y = floor, z = R + 0.45, i = 0; i < 12 && y - kit.ground(0, z) > 0.22; i++, z += 0.34) { y -= 0.19; const foot = kit.ground(0, z) - 0.3; kit.box([1.5, y - foot, 0.4], { at: [0, (y + foot) / 2, z], of: 'stone' }); }
    // The gallery on its corbels, with its rail, open where the ladder comes up.
    const out = R + 0.42, gap = 0.36 / out;
    kit.turned([[0, deck - 0.45], [top + 0.05, deck - 0.45], [out - 0.15, deck - 0.1], [out, deck - 0.08], [out, deck], [0, deck]], { of: 'stone', tint: [0.55, 0.54, 0.5] });
    const rail = (y) => kit.tube(Array.from({ length: 45 }, (_, i) => { const a = Math.PI + gap + (TURN - 2 * gap) * i / 44; return [(out - 0.1) * Math.sin(a), y, (out - 0.1) * Math.cos(a)]; }), 0.022, iron);
    rail(deck + 0.95); rail(deck + 0.5);
    const posts = Math.round(5 * out);
    for (let i = 0; i <= posts; i++) { const a = Math.PI + gap + (TURN - 2 * gap) * i / posts; kit.tube([[(out - 0.1) * Math.sin(a), deck - 0.02, (out - 0.1) * Math.cos(a)], [(out - 0.1) * Math.sin(a), deck + 0.96, (out - 0.1) * Math.cos(a)]], 0.018, iron); }
    kit.ladder({ from: [0, kit.ground(0, -out - 0.08), -out - 0.08], to: [0, deck, -out - 0.03], yaw: 0, wide: 0.5, of: 'steel', tint: [0.3, 0.31, 0.33] });
    for (let y = floor + 1.6; y < deck - 1; y += 2) { const q = girth(y); for (const s of [-0.25, 0.25]) kit.beam([s, y, -q + 0.05], [s, y, -out - 0.05], { wide: 0.04, ...iron }); }
    // The lamp's room: a low wall, glass between bars, a domed roof with its ball and vane.
    const q = 0.62 * top + 0.22, sill = deck + 0.55, eave = deck + 1.85;
    kit.turned([[0, deck - 0.02], [q, deck - 0.02], [q + 0.05, sill], [0, sill]], wall);
    kit.turned([[q, sill], [q, eave]], { of: 'pane', tint: [0.92, 0.97, 1] });
    for (let i = 0; i < 8; i++) { const a = TURN * (i + 0.5) / 8; kit.beam([q * Math.sin(a), sill - 0.03, q * Math.cos(a)], [q * Math.sin(a), eave + 0.03, q * Math.cos(a)], { wide: 0.04, ...iron }); }
    kit.turned([[0, eave], [q + 0.16, eave], [q + 0.18, eave + 0.07], [0.8 * q, eave + 0.36], [0.35 * q, eave + 0.56], [0, eave + 0.6]], red);
    kit.ball(0.1, { at: [0, eave + 0.68, 0], of: 'gold' });
    kit.beam([0, eave + 0.7, 0], [0, eave + 1.2, 0], { wide: 0.025, round: true, ...iron });
    kit.beam([-0.22, eave + 1, 0], [0.22, eave + 1, 0], { wide: 0.02, ...iron });
    kit.turned([[0, sill - 0.02], [0.14, sill], [0.1, sill + 0.28], [0, sill + 0.28]], iron);
    // The lamp: a great lens on either side, and by each the light it throws, far out and down on the land.
    const reach = want.number(o.reach ?? 34, "lighthouse's reach", 8, 40), far = 0.62 * reach;
    kit.part('lamp', { at: [0, sill + 0.62, 0] }, (k) => {
        k.turned([[0.06, -0.34], [0.2, -0.34], [0.2, -0.3], [0.06, -0.3]], { of: 'gold' });
        k.turned([[0.06, 0.3], [0.2, 0.3], [0.2, 0.34], [0.06, 0.34]], { of: 'gold' });
        k.ball(0.11, { of: 'glow', tint: glow });
        for (const s of [-1, 1]) {
            k.ball([0.27, 0.27, 0.07], { at: [0, 0, 0.2 * s], of: 'glow', tint: glow });
            for (const e of [0.14, 0.21, 0.28]) k.tube(Array.from({ length: 24 }, (_, i) => [e * Math.cos(TURN * i / 24), e * Math.sin(TURN * i / 24), s * (0.21 + 0.06 * Math.sqrt(1 - (e / 0.3) ** 2))]), 0.009, { closed: true, of: 'gold' });
            k.light({ at: [0, -Math.max(0, sill - 5), s * far], color: glow, bright: 20, reach });
            k.light({ at: [0, 0, 0.95 * s], color: glow, bright: 1, reach: 6 });
        }
    });
    kit.spot('gallery', [0, deck, 0.5 * (q + out)], {});
    return { gallery: deck, top: eave + 1.2 };
}

/** Make the gates `o` with `kit`, across x. Returns how high their posts are. */
export function gates(kit, o, want, say) {
    known(o, 'gates', ['wide', 'high', 'of', 'tint', 'arch'], say);
    const W = want.number(o.wide ?? 3.4, "gates' wide", 1.2, 10), H = want.number(o.high ?? 2.3, "gates' high", 0.8, 6), w = W / 2, wood = { of: o.of ?? 'oak', tint: o.tint ? want.tint(o.tint, "gates' tint") : [0.4, 0.27, 0.16] }, dark = { ...wood, tint: wood.tint.map((v) => 0.75 * v) }, iron = { of: 'iron' }, t = 0.09 * H + 0.06, P = t / 2 + 0.03;
    const sill = Math.max(...[-1, -0.5, 0, 0.5, 1].flatMap((x) => [-0.4, 0, 0.4].map((z) => kit.ground(x * w, z)))) + 0.06, post = sill + H + 0.35;
    for (const s of [-1, 1]) {
        const x = s * (w + P);
        kit.beam([x, kit.ground(x, 0) - 0.5, 0], [x, post, 0], { wide: t, ...dark });
        kit.turned([[0, 0], [0.8 * t, 0], [0.82 * t, 0.06], [0.5 * t, 0.12], [0.55 * t, 0.2], [0, 0.34]], { at: [x, post, 0], ...wood });
        kit.beam([x + s * 1.1 * t, kit.ground(x + s * (0.3 * H + t), 0) - 0.3, 0], [x, sill + 0.62 * H, 0], { wide: 0.5 * t, ...dark });
    }
    if (o.arch !== false) { const line = Array.from({ length: 13 }, (_, i) => { const a = Math.PI * i / 12; return [-(w + P) * Math.cos(a), post + 0.2 + 0.28 * w * Math.sin(a), 0]; }); kit.tube(line, 0.35 * t, dark); for (const s of [-1, 1]) kit.beam([s * (w + P), post - 0.02, 0], [s * (w + P), post + 0.24, 0], { wide: 0.6 * t, ...dark }); }
    for (const s of [-1, 1]) kit.part(s < 0 ? 'left gate' : 'right gate', { at: [s * w, sill, 0] }, (k) => {
        // (It hangs from its post by two straps: boards on two rails and a brace, higher toward the middle.)
        const long = w - 0.02, n = Math.max(3, Math.round(long / 0.2)), each = long / n, high = (u) => H * (0.84 + 0.16 * Math.sin(SIDE * u / long));
        for (let i = 0; i < n; i++) { const u = (i + 0.5) * each, h = high(u), shade = 0.88 + 0.22 * kit.chance(); k.box([each - 0.012, h, 0.045], { at: [-s * u, h / 2, 0], ease: 0.008, ...wood, tint: wood.tint.map((v) => Math.min(1, v * shade)) }); }
        for (const y of [0.16, 0.7]) { k.box([long, 0.14, 0.05], { at: [-s * long / 2, y * H, -0.045], ...dark }); k.box([0.62 * long, 0.07, 0.014], { at: [-s * 0.31 * long, y * H, 0.03], ...iron }); k.ball([0.05, 0.05, 0.02], { at: [-s * 0.62 * long, y * H, 0.03], ...iron }); for (let i = 1; i < 5; i++) k.ball(0.014, { at: [-s * 0.62 * long * i / 5, y * H, 0.04], ...iron }); }
        k.beam([-s * 0.08, 0.2 * H, -0.045], [-s * (long - 0.08), 0.68 * H, -0.045], { wide: 0.12, thick: 0.045, ...dark });
        k.tube(Array.from({ length: 16 }, (_, i) => [-s * (long - 0.16) + 0.075 * Math.sin(TURN * i / 16), 0.46 * H - 0.07 + 0.075 * Math.cos(TURN * i / 16), 0.045]), 0.011, { closed: true, ...iron });
    });
    return post;
}
