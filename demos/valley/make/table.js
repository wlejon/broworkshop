// table.js — a table with its benches, and what is to eat and drink on it, all
// of the kit's own pieces (kit.js). Its seats are places to ride (kit.spot), so
// that whoever is sent to one sits on it as one does, facing the board.
const KNOWN = ['at', 'yaw', 'long', 'wide', 'high', 'benches', 'of', 'tint', 'laid'];
const bake = [0.66, 0.42, 0.2], crust = [0.74, 0.52, 0.28];

/**
 * What there is to eat and drink: each made with `kit` about p(x, y, z), which
 * is m from where it stands, `rnd()` 0 to 1; and how wide it is.
 */
const FOODS = {
    bread: [0.34, ({ kit, p, yaw, rnd }) => {
        kit.ball([0.17, 0.075, 0.095], { at: p(0, 0.065, 0), yaw, of: 'hide', tint: bake });
        for (const x of [-0.08, 0, 0.08]) kit.ball([0.018, 0.012, 0.06], { at: p(x, 0.134 - 4 * x * x, 0), yaw: yaw + 0.5, of: 'hide', tint: [0.9, 0.76, 0.52] });
        if (rnd() < 0.6) kit.ball([0.09, 0.055, 0.085], { at: p(0.06, 0.05, 0.16), of: 'hide', tint: crust });
    }],
    roast: [0.46, ({ kit, p, yaw }) => {
        plate(kit, p, 0.23, 'bronze');
        kit.ball([0.15, 0.1, 0.115], { at: p(0, 0.12, 0), yaw, of: 'hide', tint: [0.5, 0.24, 0.09] });
        kit.ball([0.08, 0.075, 0.095], { at: p(0.1, 0.12, 0), yaw, of: 'hide', tint: [0.54, 0.27, 0.1] });
        for (const g of [-1, 1]) {
            kit.tube([p(-0.06, 0.13, g * 0.085), p(-0.15, 0.12, g * 0.09), p(-0.2, 0.15, g * 0.07)], [0.048, 0.04, 0.018], { of: 'hide', tint: [0.52, 0.25, 0.09] });
            kit.tube([p(-0.19, 0.145, g * 0.073), p(-0.235, 0.165, g * 0.06)], [0.011, 0.014], { of: 'bone' });
            kit.ball([0.07, 0.028, 0.04], { at: p(0.04, 0.12, g * 0.115), yaw, of: 'hide', tint: [0.48, 0.22, 0.08] });
        }
        for (let i = 0; i < 7; i++) kit.ball(0.026, { at: p(0.185 * Math.sin(i * 0.9 + 0.4), 0.05, 0.185 * Math.cos(i * 0.9 + 0.4)), of: 'hide', tint: i % 2 ? [0.8, 0.45, 0.12] : [0.82, 0.7, 0.4] });
    }],
    pie: [0.32, ({ kit, p }) => {
        kit.turned([[0.1, 0], [0.15, 0.06], [0.165, 0.065], [0.15, 0.075], [0.09, 0.095], [0, 0.1]], { at: p(0, 0, 0), of: 'hide', tint: crust });
        for (let i = 0; i < 14; i++) kit.ball([0.022, 0.014, 0.022], { at: p(0.152 * Math.sin(i * 0.449), 0.072, 0.152 * Math.cos(i * 0.449)), of: 'hide', tint: bake });
        for (const a of [0, 1.05, 2.1]) kit.box([0.1, 0.008, 0.012], { at: p(0, 0.101, 0), yaw: a, of: 'hide', tint: [0.4, 0.12, 0.08], ease: 0.002 });
    }],
    cheese: [0.3, ({ kit, p }) => {
        const r = 0.13, round = Array.from({ length: 19 }, (_, i) => [r * Math.sin(0.35 + i * 0.31), r * Math.cos(0.35 + i * 0.31)]);
        kit.plate([[0, 0], ...round], { thick: 0.11, at: p(0, 0.056, 0), tilt: -Math.PI / 2, of: 'hide', tint: [0.93, 0.76, 0.32] });
        kit.plate([[0, 0], [0.04, 0.12], [-0.03, 0.125]], { thick: 0.1, at: p(0.04, 0.051, 0.14), tilt: -Math.PI / 2, of: 'hide', tint: [0.94, 0.8, 0.4] });
    }],
    fruit: [0.34, ({ kit, p, rnd }) => {
        kit.turned([[0.06, 0], [0.07, 0.012], [0.15, 0.085], [0.17, 0.1], [0.155, 0.1], [0.06, 0.03], [0, 0.026]], { at: p(0, 0, 0), of: 'oak', tint: [0.42, 0.27, 0.14] });
        const kinds = [[0.72, 0.1, 0.08], [0.55, 0.65, 0.16], [0.9, 0.55, 0.12]];
        for (let i = 0; i < 10; i++) { const top = i > 6, a = i * (top ? 2.09 : 0.898), r = top ? 0.045 : 0.1; kit.ball([0.04, 0.037, 0.04], { at: p(r * Math.sin(a), top ? 0.148 : 0.102, r * Math.cos(a)), of: 'hide', tint: kinds[Math.floor(rnd() * 3)] }); }
        for (let i = 0; i < 12; i++) kit.ball(0.013, { at: p(0.15 + 0.025 * Math.sin(i * 2.4), 0.112 - 0.0045 * i, 0.05 + 0.02 * Math.cos(i * 2.4)), of: 'glass', tint: [0.2, 0.05, 0.2] });
    }],
    fish: [0.44, ({ kit, p, yaw }) => {
        plate(kit, p, 0.21, 'bone', [0.86, 0.84, 0.78], 1);
        kit.tube([p(-0.17, 0.05, 0), p(-0.06, 0.055, 0), p(0.07, 0.055, 0), p(0.18, 0.05, 0.01)], [0.022, 0.044, 0.042, 0.012], { of: 'hide', tint: [0.55, 0.58, 0.55] });
        kit.plate([[0, -0.012], [0.06, -0.045], [0.045, 0], [0.06, 0.045], [0, 0.012]], { thick: 0.01, at: p(0.175, 0.05, 0.01), yaw, tilt: -1.2, of: 'hide', tint: [0.45, 0.47, 0.44] });
        for (const x of [-0.08, 0.02, 0.1]) kit.turned([[0, 0], [0.028, 0], [0.028, 0.006], [0, 0.006]], { at: p(x, 0.05, 0.075), tilt: 0.5, of: 'hide', tint: [0.93, 0.8, 0.22] });
    }],
    cake: [0.3, ({ kit, p }) => {
        plate(kit, p, 0.15, 'bone', [0.9, 0.88, 0.82]);
        kit.turned([[0.12, 0], [0.125, 0.012], [0.125, 0.1], [0.11, 0.115], [0, 0.118]], { at: p(0, 0.02, 0), of: 'hide', tint: [0.95, 0.9, 0.82] });
        kit.turned([[0.127, 0], [0.127, 0.02], [0.1, 0.02]], { at: p(0, 0.062, 0), of: 'hide', tint: [0.7, 0.12, 0.16] });
        for (let i = 0; i < 8; i++) kit.ball(0.017, { at: p(0.09 * Math.sin(i * 0.785), 0.148, 0.09 * Math.cos(i * 0.785)), of: 'hide', tint: [0.75, 0.08, 0.1] });
    }],
    jug: [0.18, ({ kit, p }) => {
        kit.turned([[0.055, 0], [0.085, 0.07], [0.08, 0.14], [0.045, 0.2], [0.055, 0.245], [0.046, 0.245], [0.036, 0.2], [0, 0.19]], { at: p(0, 0, 0), of: 'plaster', tint: [0.5, 0.3, 0.18] });
        kit.tube([p(0.045, 0.21, 0), p(0.11, 0.2, 0), p(0.115, 0.13, 0), p(0.078, 0.09, 0)], 0.011, { of: 'plaster', tint: [0.5, 0.3, 0.18] });
    }],
    mug: [0.12, ({ kit, p }) => {
        kit.turned([[0.04, 0], [0.043, 0.01], [0.038, 0.105], [0.033, 0.105], [0.033, 0.085], [0, 0.085]], { at: p(0, 0, 0), of: 'oak', tint: [0.46, 0.31, 0.17] });
        kit.tube([p(0.038, 0.085, 0), p(0.07, 0.08, 0), p(0.07, 0.035, 0), p(0.04, 0.025, 0)], 0.007, { of: 'oak', tint: [0.46, 0.31, 0.17] });
        kit.turned([[0, 0], [0.033, 0], [0.026, 0.016], [0, 0.02]], { at: p(0, 0.092, 0), of: 'hide', tint: [0.96, 0.93, 0.85] });
    }],
    plate: [0.24, ({ kit, p, rnd }) => {
        plate(kit, p, 0.115, 'bone', [0.88, 0.85, 0.77]);
        const what = rnd();
        if (what < 0.4) kit.ball([0.045, 0.02, 0.032], { at: p(0.01, 0.03, 0.01), of: 'hide', tint: [0.5, 0.25, 0.1] });
        else if (what < 0.75) kit.ball([0.05, 0.025, 0.035], { at: p(-0.01, 0.035, 0), of: 'hide', tint: crust });
        for (let i = 0; i < 3; i++) kit.ball(0.014, { at: p(0.045 * Math.sin(i + 2), 0.026, 0.045 * Math.cos(i + 2)), of: 'hide', tint: [0.35, 0.55, 0.15] });
    }],
    candles: [0.26, ({ kit, p }) => {
        kit.turned([[0.06, 0], [0.065, 0.012], [0.014, 0.03], [0.012, 0.16], [0.02, 0.17], [0, 0.17]], { at: p(0, 0, 0), of: 'bronze' });
        for (const [x, y] of [[-0.09, 0.15], [0, 0.17], [0.09, 0.15]]) {
            if (x) kit.tube([p(0, 0.1, 0), p(x * 0.8, 0.1, 0), p(x, y, 0)], 0.008, { of: 'bronze' });
            kit.turned([[0.011, 0], [0.011, 0.09], [0, 0.092]], { at: p(x, y, 0), of: 'bone', tint: [0.93, 0.9, 0.8] });
            kit.ball([0.007, 0.02, 0.007], { at: p(x, y + 0.112, 0), of: 'glow', tint: [1, 0.68, 0.3] });
        }
    }],
};
const plate = (kit, p, r, of, tint, deep = 0) => kit.turned([[0.6 * r, 0], [0.95 * r, 0.018], [r, 0.022], [0.94 * r, 0.026], [0.6 * r, 0.012], [0, 0.012]], { at: p(0, 0.002 * deep, 0), of, ...(tint ? { tint } : {}) });

/** One helping of `kind`, standing on `at`, [x, y, z]. */
export function food(kit, kind, o, want, say) {
    if (!Object.hasOwn(FOODS, kind)) throw new TypeError(`food's kind must be one of ${Object.keys(FOODS).join(', ')}, not ${say(kind)}`);
    for (const k of Object.keys(o)) if (k !== 'at' && k !== 'yaw') throw new TypeError(`food has no option ${k}; it has at, yaw`);
    const at = want.at(o.at ?? [0, 0, 0], "food's at"), yaw = want.number(o.yaw ?? 0, "food's yaw", -100, 100), c = Math.cos(yaw), s = Math.sin(yaw);
    FOODS[kind][1]({ kit, yaw, rnd: kit.chance, p: (x, y, z) => [at[0] + x * c + z * s, at[1] + y, at[2] + z * c - x * s] });
}

/** Make the table `o` with `kit`. Returns { top: how high it is, seats: how many there are to sit on }. */
export function table(kit, o, want, say) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`table: give its options in an object, not ${say(o)}`);
    for (const k of Object.keys(o)) if (!KNOWN.includes(k)) throw new TypeError(`table has no option ${k}; it has ${KNOWN.join(', ')}`);
    const at = o.at ?? [0, 0], X = want.number(at[0], "table's at x"), Z = want.number(at.at(-1), "table's at z"), yaw = want.number(o.yaw ?? 0, "table's yaw", -100, 100), L = want.number(o.long ?? 3, "table's long", 0.6, 14), W = want.number(o.wide ?? Math.min(0.95, L), "table's wide", 0.4, 2.4), H = want.number(o.high ?? 0.76, "table's high", 0.3, 1.4);
    const of = want.of(o.of, 'table', 'oak'), look = { of, ...(o.tint ? { tint: o.tint } : {}) }, c = Math.cos(yaw), s = Math.sin(yaw), P = (x, y, z) => [X + x * c + z * s, y, Z + z * c - x * s], ground = (x, z) => { const [a, , b] = P(x, 0, z); return kit.ground(a, b); };
    // (Level, whatever it stands on: its legs are as long as they need to be.)
    const out = W / 2 + 0.62, level = [-L / 2, 0, L / 2].flatMap((x) => [-W / 2, W / 2].map((z) => ground(x, z))).reduce((a, g) => a + g, 0) / 6, top = level + H, box = (size, x, y, z) => kit.box(size, { at: P(x, y, z), yaw, ...look });
    const n = Math.max(2, Math.round(W / 0.24));
    for (let i = 0; i < n; i++) box([L, 0.05, W / n - 0.006], 0, top - 0.025, ((i + 0.5) / n - 0.5) * W);
    const legs = L > 4.5 ? [-L / 2 + 0.45, 0, L / 2 - 0.45] : [-L / 2 + Math.min(0.35, 0.2 * L), L / 2 - Math.min(0.35, 0.2 * L)];
    for (const x of legs) {
        box([0.08, 0.08, W - 0.1], x, top - 0.09, 0);
        for (const g of [-1, 1]) kit.beam(P(x, ground(x, g * 0.42 * W) - 0.2, g * 0.42 * W), P(x, top - 0.06, g * 0.3 * W), { wide: 0.09, ...look });
    }
    kit.beam(P(legs[0], level + 0.2, 0), P(legs.at(-1), level + 0.2, 0), { wide: 0.07, ...look });

    // (For whoever is to stand on it: at its end, clear of the dishes in the middle.)
    kit.spot('top', P(Math.max(0, L / 2 - 0.32), top, 0), { yaw });
    let seats = 0;
    if (o.benches !== false) for (const g of [1, -1]) {
        const foot = (ground(-L / 3, g * out) + ground(L / 3, g * out)) / 2, up = 0.59 * H, long = L - 0.2, each = Math.max(1, Math.round(long / 0.72));
        box([long, 0.05, 0.3], 0, foot + up - 0.025, g * out);
        for (const x of [-long / 2 + 0.3, ...(long > 3.5 ? [0] : []), long / 2 - 0.3]) { const low = ground(x, g * out) - 0.2; box([0.07, foot + up - 0.05 - low, 0.24], x, (foot + up - 0.05 + low) / 2, g * out); }
        for (let i = 0; i < each && seats < 18; i++) kit.spot(`seat ${++seats}`, P(((i + 0.5) / each - 0.5) * long, foot, g * (out - 0.02)), { yaw: yaw + (g > 0 ? Math.PI : 0), seat: up });
    }

    if (o.laid !== undefined && o.laid !== true && o.laid !== false && !Array.isArray(o.laid)) throw new TypeError(`table's laid must be a list of ${Object.keys(FOODS).join(', ')}, or true for all of a feast, not ${say(o.laid)}`);
    const dishes = o.laid === true ? ['roast', 'candles', 'bread', 'fruit', 'pie', 'jug', 'cheese', 'fish', 'cake', 'bread', 'candles', 'roast', 'jug'] : o.laid || [], own = dishes.filter((k) => k !== 'plate' && k !== 'mug');
    for (const k of dishes) if (!Object.hasOwn(FOODS, k)) throw new TypeError(`table's laid: there is no ${say(k)}; there are ${Object.keys(FOODS).join(', ')}`);
    const set = (kind, x, z, turn) => { const [a, , b] = P(x, 0, z); food(kit, kind, { at: [a, top, b], yaw: yaw + turn }, want, say); };
    // Down the middle, as many as there is room for; and before each seat a plate and a mug.
    if (own.length) {
        const row = [];
        let used = 0;
        for (let i = 0; i < 40 && (o.laid === true || i < own.length); i++) { const kind = own[i % own.length], w = FOODS[kind][0] + 0.07; if (used + w > L - 0.1) break; row.push([kind, w]); used += w; }
        const gap = (L - used) / row.length;
        let x = -L / 2;
        for (const [kind, w] of row) { x += (w + gap) / 2; set(kind, x, 0.05 * (kit.chance() - 0.5), 0.6 * (kit.chance() - 0.5)); x += (w + gap) / 2; }
    }
    const each = Math.max(1, Math.round((L - 0.2) / 0.72));
    for (const kind of ['plate', 'mug']) if (o.laid === true || dishes.includes(kind)) for (const g of [1, -1]) for (let i = 0; i < each; i++) {
        const x = ((i + 0.5) / each - 0.5) * (L - 0.2);
        if (kind === 'plate') set(kind, x, g * (W / 2 - 0.15), 6 * kit.chance()); else set(kind, x + g * 0.2, g * (W / 2 - 0.13 - 0.05 * kit.chance()), 6 * kit.chance());
    }
    return { top, seats };
}
