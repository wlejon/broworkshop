// yard.js — what stands about out of doors: a campfire with logs to sit on, a
// wishing well, a snowman who waves (the role sways, near) and a great
// mushroom to leap on (the role bounces).
import { known } from "/app/make/parts.js";

const SIDE = Math.PI / 2, TURN = 2 * Math.PI;

/** Make the campfire `o` with `kit`. Returns how many can sit round it. */
export function campfire(kit, o, want, say) {
    known(o, 'campfire', ['wide', 'seats', 'pot'], say);
    const W = want.number(o.wide ?? 1.1, "campfire's wide", 0.4, 4), r = W / 2, n = Math.round(want.number(o.seats ?? 3, "campfire's seats", 0, 8)), { chance } = kit, g = kit.ground(0, 0), bark = { of: 'bark' };
    // A ring of stones, the ash in it, and wood leant together over the fire.
    const many = Math.max(7, Math.round(TURN * r / 0.27));
    for (let i = 0; i < many; i++) { const a = TURN * (i + 0.3 * chance()) / many, x = r * Math.sin(a), z = r * Math.cos(a), size = 0.2 + 0.09 * chance(); kit.rock(size, { at: [x, kit.ground(x, z) + 0.3 * size, z], worn: 0.6, tint: [0.4, 0.39, 0.37] }); }
    kit.turned([[0, -0.05], [0.95 * r, -0.05], [0.9 * r, 0.02], [0.5 * r, 0.05], [0, 0.07]], { at: [0, g, 0], of: 'earth', tint: [0.07, 0.065, 0.06] });
    for (let i = 0; i < 7; i++) { const a = TURN * (i + 0.25 * chance()) / 7, foot = 0.72 * r, up = (0.62 + 0.12 * chance()) * W; kit.beam([foot * Math.sin(a), g + 0.04, foot * Math.cos(a)], [-0.1 * r * Math.sin(a), g + up, -0.1 * r * Math.cos(a)], { wide: 0.085 * Math.min(1.6, W / 1.1), round: true, ...bark, tint: [0.16, 0.11, 0.08] }); }
    for (let i = 0; i < 9; i++) { const a = TURN * chance(), q = 0.45 * r * Math.sqrt(chance()); kit.ball([0.05, 0.035, 0.045], { at: [q * Math.sin(a), g + 0.06, q * Math.cos(a)], of: 'glow', tint: [1, 0.22, 0.03] }); }
    kit.fire({ at: [0, g + 0.06, 0], wide: 0.75 * W, tall: 1.05 * W });
    kit.smoke({ at: [0, g + 1.1 * W, 0], wide: 0.35 * W, tall: 5, thick: 0.3 });
    // Logs round it to sit on, held from rolling by a stone at each end.
    const out = r + 1.15, arc = Math.min(1.3, 0.72 * TURN * out / Math.max(n, 1));
    for (let i = 0; i < n; i++) {
        const a = TURN * (i + 0.5) / n, c = Math.cos(a), s = Math.sin(a), x = out * s, z = out * c, half = arc / 2, ends = [-1, 1].map((e) => [x + e * half * c, z - e * half * s]), R = 0.19, y = Math.max(...ends.map(([u, v]) => kit.ground(u, v)), kit.ground(x, z));
        kit.beam([ends[0][0], y + 0.9 * R, ends[0][1]], [ends[1][0], y + 0.9 * R, ends[1][1]], { wide: 2 * R, round: true, ...bark });
        for (const [e, [u, v]] of ends.entries()) { const k = e ? 1 : -1; kit.turned([[0, 0], [0.88 * R, 0], [0.84 * R, 0.012], [0, 0.014]], { at: [u, y + 0.9 * R, v], yaw: a + k * SIDE, tilt: SIDE, of: 'pine', tint: [0.6, 0.44, 0.26] }); kit.rock(0.16, { at: [u + 0.9 * R * s - 0.15 * k * c, y + 0.04, v + 0.9 * R * c + 0.15 * k * s], worn: 0.7 }); }
        kit.spot(`seat ${i + 1}`, [x, y, z], { seat: 1.85 * R, yaw: a + Math.PI });
    }
    // A pot hung over it, if one is wanted.
    if (o.pot) {
        const top = g + 1.5 * W + 0.3;
        for (let i = 0; i < 3; i++) { const a = TURN * (i + 0.2) / 3, x = 1.25 * r * Math.sin(a), z = 1.25 * r * Math.cos(a); kit.beam([x, kit.ground(x, z) - 0.05, z], [-0.08 * Math.sin(a), top + 0.12, -0.08 * Math.cos(a)], { wide: 0.04, round: true, of: 'iron' }); }
        kit.beam([0, top, 0], [0, g + 0.98 * W + 0.1, 0], { wide: 0.012, round: true, of: 'iron' });
        kit.turned([[0, 0], [0.14, 0.02], [0.2, 0.12], [0.18, 0.24], [0.2, 0.26], [0.17, 0.25], [0.15, 0.2], [0, 0.2]].map(([a, y]) => [0.9 * W * a, 0.9 * W * y]), { at: [0, g + 0.78 * W, 0], of: 'iron' });
    }
    return n;
}

/** Make the well `o` with `kit`. Returns how high its roof is. */
export function well(kit, o, want, say) {
    known(o, 'well', ['wide', 'roof', 'stone'], say);
    const W = want.number(o.wide ?? 1.5, "well's wide", 1, 5), u = W / 1.5, R = W / 2, oak = { of: 'oak', tint: [0.34, 0.23, 0.14] }, iron = { of: 'iron' }, stone = { of: o.stone ?? 'stone' };
    const edge = Array.from({ length: 12 }, (_, i) => kit.ground(R * Math.sin(TURN * i / 12), R * Math.cos(TURN * i / 12))), g = Math.max(...edge), low = Math.min(...edge) - 0.25, rim = g + 0.82 * u, round = TURN * (R - 0.12 * u);
    // Its round wall of laid stone with a coping, and the water down in it, dark.
    kit.wall([[-round / 2, low], [round / 2, low], [round / 2, rim], [-round / 2, rim]], { thick: 0.24 * u, course: 0.17 * u, round: R - 0.12 * u, ...stone });
    for (let i = 0; i < 14; i++) { const a = TURN * i / 14, q = R - 0.11 * u; kit.box([TURN * q / 14 + 0.015 * u, 0.1 * u, 0.36 * u], { at: [q * Math.sin(a), rim + 0.035 * u, q * Math.cos(a)], yaw: a, ease: 0.03 * u, of: 'sandstone', tint: [0.5, 0.47, 0.42] }); }
    kit.turned([[0, 0], [R - 0.22 * u, 0], [R - 0.22 * u, 0.02], [0, 0.02]], { at: [0, rim - 0.4 * u, 0], of: 'glass', tint: [0.05, 0.12, 0.14] });
    for (let i = 0; i < 9; i++) { const a = TURN * kit.chance(), q = (R - 0.3 * u) * Math.sqrt(kit.chance()); kit.turned([[0, 0], [0.028 * u, 0], [0.028 * u, 0.005 * u], [0, 0.005 * u]], { at: [q * Math.sin(a), rim - 0.378 * u, q * Math.cos(a)], of: 'gold' }); }
    // Two posts, a windlass between them with its handle and rope, and the bucket.
    const X = R - 0.08 * u, eave = rim + 1.35 * u, axle = rim + 0.8 * u;
    for (const s of [-1, 1]) { kit.beam([s * X, rim - 0.1 * u, 0], [s * X, o.roof === false ? eave : eave + 0.42 * u, 0], { wide: 0.12 * u, ...oak }); for (const t of [-1, 1]) kit.beam([s * X, eave - 0.36 * u, 0], [s * X, eave - 0.02 * u, t * 0.32 * u], { wide: 0.06 * u, ...oak }); }
    kit.beam([-X, axle, 0], [X, axle, 0], { wide: 0.15 * u, round: true, ...oak, tint: [0.45, 0.32, 0.2] });
    kit.tube([[X, axle, 0], [X + 0.14 * u, axle, 0], [X + 0.16 * u, axle - 0.24 * u, 0.05 * u], [X + 0.34 * u, axle - 0.25 * u, 0.05 * u]], 0.017 * u, iron);
    kit.tube(Array.from({ length: 81 }, (_, i) => { const a = TURN * i / 10; return [(i / 80 - 0.5) * 0.4 * u, axle + 0.088 * u * Math.cos(a), 0.088 * u * Math.sin(a)]; }), 0.014 * u, { of: 'rope' });
    const pail = rim + 0.16 * u;
    kit.tube([[0.1 * u, axle, 0.088 * u], [0.05 * u, axle - 0.2 * u, 0.08 * u], [0, pail + 0.4 * u, 0.06 * u]], 0.012 * u, { of: 'rope' });
    kit.tube(Array.from({ length: 13 }, (_, i) => { const a = Math.PI * i / 12; return [0.135 * u * Math.cos(a), pail + (0.22 + 0.18 * Math.sin(a)) * u, 0.06 * u]; }), 0.008 * u, iron);
    kit.turned([[0, 0], [0.11, 0], [0.145, 0.25], [0.125, 0.25], [0.1, 0.04], [0, 0.04]].map(([a, y]) => [a * u, y * u]), { at: [0, pail, 0.06 * u], ...oak });
    for (const y of [0.05, 0.19]) kit.turned([[0.112 + 0.14 * y, y - 0.012], [0.12 + 0.14 * y, y - 0.012], [0.12 + 0.14 * y, y + 0.012], [0.112 + 0.14 * y, y + 0.012]].map(([a, v]) => [a * u, v * u]), { at: [0, pail, 0.06 * u], ...iron });
    if (o.roof === false) return eave;
    // A small roof of shingles, row on row.
    const peak = eave + 0.5 * u, half = 0.62 * u, long = 2 * X + 0.5 * u, pitch = Math.atan2(peak - eave, half);
    kit.beam([-long / 2 + 0.06 * u, peak - 0.06 * u, 0], [long / 2 - 0.06 * u, peak - 0.06 * u, 0], { wide: 0.09 * u, ...oak });
    for (const s of [-1, 1]) {
        for (const x of [-X, X]) kit.beam([x, eave - 0.06 * u, s * (half - 0.04 * u)], [x, peak - 0.07 * u, 0], { wide: 0.07 * u, ...oak });
        for (let row = 0; row < 5; row++) {
            const t = (row + 0.5) / 5, n = 9;
            for (let i = 0; i < n; i++) { const k = 0.75 + 0.5 * kit.chance(); kit.box([long / n - 0.008 * u, 0.02 * u, 0.22 * u], { at: [(-0.5 + (i + (row % 2 ? 0.5 : 0.5)) / n) * long, peak - (peak - eave) * t + 0.02 * u + 0.004 * u * kit.chance(), s * half * t], tilt: s * (pitch - 0.07), ease: 0.004 * u, of: 'oak', tint: [0.36 * k, 0.27 * k, 0.19 * k] }); }
        }
    }
    kit.box([long, 0.05 * u, 0.12 * u], { at: [0, peak + 0.03 * u, 0], ease: 0.02 * u, ...oak });
    kit.spot('tip', [0, rim + 0.1 * u, 0], {});
    return peak;
}

/** Make the snowman `o` with `kit`, his face +z. Returns how high he is. */
export function snowman(kit, o, want, say) {
    known(o, 'snowman', ['high', 'tint', 'scarf', 'hat'], say);
    const H = want.number(o.high ?? 1.9, "snowman's high", 0.4, 10), u = H / 1.9, g = kit.ground(0, 0), p = (x, y, z) => [x * u, g + y * u, z * u], snow = { of: 'plaster', tint: o.tint ? want.tint(o.tint, "snowman's tint") : [0.93, 0.95, 0.99] }, coal = { of: 'rock', tint: [0.03, 0.03, 0.035] }, twig = { of: 'bark', tint: [0.2, 0.13, 0.08] };
    const wool = { of: 'wool', tint: o.scarf ? want.tint(o.scarf, "snowman's scarf") : [0.65, 0.04, 0.05] }, felt = { of: 'cloth', tint: o.hat ? want.tint(o.hat, "snowman's hat") : [0.035, 0.035, 0.045] };
    // Three balls rolled of snow, each a little flat where it sits, and lumps about his foot.
    kit.flesh([[[0, g + 0.36 * u, 0, 0.47 * u], [0, g + 0.44 * u, 0, 0.46 * u]], [[0, g + 1.0 * u, 0, 0.335 * u], [0, g + 1.04 * u, 0, 0.325 * u]], [[0, g + 1.48 * u, 0, 0.225 * u], [0, g + 1.5 * u, 0, 0.22 * u]]], { melt: 0.035 * u, ...snow });
    for (let i = 0; i < 9; i++) { const a = TURN * (i + kit.chance()) / 9, q = (0.42 + 0.14 * kit.chance()) * u, s = (0.07 + 0.09 * kit.chance()) * u; kit.ball([s, 0.6 * s, s], { at: [q * Math.sin(a), kit.ground(q * Math.sin(a), q * Math.cos(a)) + 0.2 * s, q * Math.cos(a)], ...snow }); }
    // His face: coal, and a carrot; and three buttons.
    for (const s of [-1, 1]) kit.ball([0.026 * u, 0.028 * u, 0.018 * u], { at: p(s * 0.075, 1.555, 0.205), ...coal });
    for (let i = 0; i < 6; i++) { const a = (i / 5 - 0.5) * 1.5, x = 0.125 * Math.sin(a), y = 0.02 - 0.085 * Math.cos(a); kit.ball(0.0155 * u, { at: p(x, 1.49 + y, Math.sqrt(0.226 ** 2 - x * x - y * y)), ...coal }); }
    for (const [y, z] of [[1.16, 0.3], [1.02, 0.335], [0.87, 0.32]]) kit.ball([0.03 * u, 0.03 * u, 0.02 * u], { at: p(0, y, z), ...coal });
    kit.tube([p(0, 1.5, 0.19), p(0.004, 1.497, 0.29), p(0, 1.485, 0.4)], [0.034, 0.023, 0.006].map((v) => v * u), { of: 'enamel', tint: [0.9, 0.3, 0.03] });
    // A scarf, its ends down his front.
    kit.tube(Array.from({ length: 28 }, (_, i) => { const a = TURN * i / 28; return p(0.2 * Math.sin(a), 1.305 + 0.014 * Math.cos(a), 0.2 * Math.cos(a)); }), 0.05 * u, { closed: true, ...wool });
    for (const [x, long] of [[0.09, 0.4], [0.15, 0.3]]) kit.sheet(Array.from({ length: 9 }, (_, i) => { const t = i / 8, y = 1.3 - long * t, q = Math.max(0, 0.335 ** 2 - (Math.min(0, y - 1.02) ** 2) - (y - 1.02) ** 2 * 0.9); return [-0.045, 0, 0.045].map((e) => p(x + e + 0.03 * t, y, Math.sqrt(Math.max(0.03, q - (x + e) ** 2)) + 0.035)); }), { thick: 0.02 * u, ...wool });
    // His hat.
    kit.turned([[0, 0], [0.27, 0], [0.275, 0.012], [0.165, 0.025], [0.155, 0.1], [0.165, 0.27], [0.155, 0.285], [0, 0.285]].map(([a, y]) => [a * u, y * u]), { at: p(0, 1.67, -0.02), tilt: -0.08, ...felt });
    kit.turned([[0.157, 0.03], [0.168, 0.03], [0.164, 0.085], [0.153, 0.085]].map(([a, y]) => [a * u, y * u]), { at: p(0, 1.67, -0.02), tilt: -0.08, ...wool });
    // Arms of sticks; he waves with one.
    const arm = (k, s, at) => {
        const q = (x, y, z) => [at[0] + s * x * u, at[1] + y * u, at[2] + z * u], up = s > 0 ? 1 : -0.35;
        k.tube([q(0, 0, 0), q(0.2, 0.1 * up, 0.02), q(0.42, 0.3 * up, 0.03)], [0.02, 0.016, 0.012].map((v) => v * u), twig);
        for (const [x, y] of [[0.56, 0.36], [0.5, 0.47], [0.4, 0.46]]) k.tube([q(0.42, 0.3 * up, 0.03), q(x, y * up + (up < 0 ? 0.02 : 0), 0.04)], [0.011 * u, 0.005 * u], twig);
    };
    arm(kit, -1, p(-0.29, 1.08, 0.04));
    kit.part('arm', { at: p(0.29, 1.08, 0.04) }, (k) => arm(k, 1, [0, 0, 0]));
    return H;
}

/** Make the mushroom `o` with `kit`. Returns how high its cap is. */
export function mushroom(kit, o, want, say) {
    known(o, 'mushroom', ['wide', 'tint', 'small'], say);
    const W = want.number(o.wide ?? 2.6, "mushroom's wide", 1.2, 9), u = W / 2.6, red = { of: 'hide', tint: o.tint ? want.tint(o.tint, "mushroom's tint") : [0.72, 0.035, 0.025] }, pale = { of: 'hide', tint: [0.86, 0.8, 0.68] }, spots = { of: 'plaster', tint: [0.93, 0.9, 0.82] }, { chance } = kit;
    /** One at x, z, so many times as large; the great one, sat low, is flat enough on top to be leapt on. */
    const one = (x, z, s, flat) => {
        const g = kit.ground(x, z) - 0.04 * s, r = 1.3 * s, stalk = (flat ? 0.1 : 1.1) * s, dome = (flat ? 0.4 : 0.75) * s, h = g + stalk, cap = (t) => [r * Math.sin(t), h + dome * (Math.cos(t) - 0.05)];
        kit.turned([[0, 0], [0.5 * s, 0], [0.42 * s, 0.12 * s], [0.36 * s, stalk], [0.4 * s, stalk + 0.2 * dome], [0, stalk + 0.2 * dome]], { at: [x, g, z], ...pale });
        kit.turned([[0.3 * s, h + 0.12 * dome], [0.97 * r, h - 0.1 * dome], [r, h - 0.04 * dome], ...Array.from({ length: 13 }, (_, i) => cap(SIDE * (1 - i / 12))).map(([a, y], i) => (i === 12 ? [0, y] : [a, y]))], { at: [x, 0, z], ...red });
        for (let i = 0; i < 40 * (flat ? 1 : 0.4); i++) { const a = TURN * i / 40; kit.sheet([[0.36, 0.12], [0.94, -0.1]].map(([q, y]) => [-0.004, 0.004].map((e) => [x + q * r * Math.sin(a + e), h + y * dome - 0.015 * s, z + q * r * Math.cos(a + e)])), { thick: 0.03 * s, ...pale }); }
        const many = flat ? 15 : 7;
        for (let i = 0; i < many; i++) { const t = SIDE * (0.2 + 0.68 * ((i * 0.618) % 1)), a = 2.4 * i + 0.3 * chance(), [q, y] = cap(t), size = (0.07 + 0.09 * chance()) * s * (flat ? 1 : 1.3); kit.ball([size, 0.3 * size, size], { at: [x + q * Math.sin(a), y, z + q * Math.cos(a)], yaw: a, tilt: Math.atan2(dome * Math.sin(t), r * Math.cos(t)), ...spots }); }
        return h + 0.95 * dome;
    };
    const top = one(0, 0, u, true), many = Math.round(want.number(o.small ?? 4, "mushroom's small", 0, 12));
    for (let i = 0; i < many; i++) { const a = TURN * (i + 0.5 * chance()) / Math.max(1, many), out = (1.65 + 0.35 * chance()) * u; one(out * Math.sin(a), out * Math.cos(a), (0.16 + 0.12 * chance()) * u, false); }
    return top;
}
