// forklift.js — a fork lift: its weight behind, its driver under a guard of
// bars, and its mast before, in two lengths that run up out of one another with
// the forks (world/levers.js); and the goods it is made for: a crate, a barrel,
// and a pallet of sacks.
import { known } from "/app/make/parts.js";

const SIDE = Math.PI / 2, TURN = 2 * Math.PI;
/** What there is of goods, each with how wide it is, m, if that is not said. */
export const GOODS = { crate: 0.9, barrel: 0.62, pallet: 1.2 };

/** Make the fork lift `o` with `kit`, its forks over +z. Returns { long, high }: how long it is without them, and how high they go. */
export function forklift(kit, o, want, say) {
    known(o, 'forklift', ['long', 'high', 'tint', 'trim', 'engine'], say);
    const L = want.number(o.long ?? 2.3, "forklift's long", 1.2, 6), u = L / 2.3, p = (x, y, z) => [x * u, y * u, z * u], high = want.number(o.high ?? 3 * u, "forklift's high", 0.5, 8);
    const paint = { of: 'enamel', tint: o.tint ? want.color(o.tint, "forklift's tint") : [0.88, 0.42, 0.02] }, trim = { of: 'enamel', tint: o.trim ? want.color(o.trim, "forklift's trim") : [0.06, 0.06, 0.065] }, steel = { of: 'steel' };
    const box = (k, size, at, look, ease = 0) => k.box(p(...size), { at: p(...at), ...(ease ? { ease: ease * u } : {}), ...look }), tube = (k, line, r, look) => k.tube(line.map((q) => p(...q)), r * u, look);

    kit.engine({ fuel: 'diesel', cylinders: 3, litres: 1.8, gears: 2, muffled: 0.45, ...o.engine, at: p(0, 0.6, -0.5), hidden: true, mass: Math.max(200, Math.min(20000, Math.round(3200 * u ** 3))) });
    for (const s of [-1, 1]) {
        kit.wheel({ at: p(s * 0.47, 0.33, 0.6), r: 0.33 * u, broad: 0.24 * u, spokes: 0, tint: [0.8, 0.8, 0.78] });
        kit.wheel({ at: p(s * 0.43, 0.25, -0.72), r: 0.25 * u, broad: 0.19 * u, spokes: 0, tint: [0.8, 0.8, 0.78] });
    }
    tube(kit, [[-0.47, 0.33, 0.6], [0.47, 0.33, 0.6]], 0.05, steel);
    tube(kit, [[-0.43, 0.25, -0.72], [0.43, 0.25, -0.72]], 0.045, steel);
    // Its frame, the weight behind that keeps it down, and the hood one sits on.
    box(kit, [0.66, 0.3, 1.7], [0, 0.42, -0.1], trim, 0.03);
    kit.loft([[-1.16, 0.86, 0.5, 0.72], [-1.1, 0.98, 0.64, 0.7], [-0.96, 1.02, 0.68, 0.7], [-0.92, 1.02, 0.68, 0.7]].map((q) => q.map((v) => v * u)), { square: 0.75, ...paint });
    box(kit, [0.98, 0.34, 0.5], [0, 0.82, -0.7], paint, 0.07);
    box(kit, [0.92, 0.34, 0.62], [0, 0.72, -0.28], paint, 0.05);
    for (const s of [-1, 1]) {
        box(kit, [0.2, 0.3, 0.46], [s * 0.4, 0.6, 0.02], paint, 0.04);
        box(kit, [0.24, 0.06, 0.34], [s * 0.42, 0.34, 0.02], trim, 0.015);
        // (Over each front wheel.)
        kit.sheet([0.33, 0.61].map((x) => Array.from({ length: 9 }, (_, i) => { const a = 0.15 + 2.4 * i / 8; return p(s * x, 0.33 + 0.385 * Math.sin(a), 0.6 - 0.385 * Math.cos(a)); })), { ...paint, thick: 0.02 * u });
        for (let i = 0; i < 4; i++) box(kit, [0.01, 0.025, 0.34], [s * 0.495, 0.74 + 0.055 * i, -0.7], trim);
    }
    box(kit, [0.62, 0.03, 0.62], [0, 0.49, 0.26], trim);
    box(kit, [0.86, 0.42, 0.07], [0, 0.7, 0.58], paint, 0.03);
    kit.seat({ at: p(0, 0.5, -0.36), wide: 0.48 * u, high: 0.5 * u, back: 0.46 * u, tint: [0.07, 0.07, 0.08], name: 'driver' });
    tube(kit, [[0, 0.5, 0.5], [0, 1.1, 0.28]], 0.028, trim);
    kit.part('steering', { at: p(0, 1.12, 0.27) }, (k) => {
        k.tube(Array.from({ length: 18 }, (_, i) => p(0.16 * Math.cos(TURN * i / 18), 0.06 * Math.sin(TURN * i / 18), 0.15 * Math.sin(TURN * i / 18))), 0.014 * u, { closed: true, of: 'rubber' });
        for (const a of [0.5, 2.6, 4.7]) tube(k, [[0, 0, 0], [0.16 * Math.cos(a), 0.06 * Math.sin(a), 0.15 * Math.sin(a)]], 0.011, steel);
    });
    for (const x of [0.2, 0.27]) { tube(kit, [[x, 0.9, 0.56], [x, 1.08, 0.5]], 0.009, steel); kit.ball(0.022 * u, { at: p(x, 1.1, 0.49), of: 'rubber' }); }

    // The guard over the driver.
    for (const s of [-1, 1]) {
        kit.tube([p(s * 0.44, 0.85, 0.6), p(s * 0.44, 1.5, 0.5), p(s * 0.43, 2.02, 0.38), p(s * 0.43, 2.1, 0.28), p(s * 0.43, 2.1, -0.62), p(s * 0.43, 2.04, -0.72), p(s * 0.44, 0.9, -0.88)], 0.032 * u, trim);
        kit.turned([[0, -0.03], [0.06, -0.03], [0.075, 0.03], [0, 0.03]].map(([r, y]) => [r * u, y * u]), { at: p(s * 0.44, 1.86, 0.46), tilt: SIDE, ...trim });
        kit.ball(p(0.062, 0.062, 0.02), { at: p(s * 0.44, 1.86, 0.49), of: 'glow', tint: [1, 0.93, 0.75] });
        box(kit, [0.07, 0.12, 0.02], [s * 0.38, 0.95, -1.12], { of: 'glow', tint: [0.8, 0.05, 0.03] });
    }
    for (let i = 0; i < 7; i++) tube(kit, [[-0.43, 2.1, 0.26 - 0.145 * i], [0.43, 2.1, 0.26 - 0.145 * i]], 0.017, trim);
    kit.turned([[0, 0], [0.05, 0], [0.05, 0.07], [0.03, 0.1], [0, 0.1]].map(([r, y]) => [r * u, y * u]), { at: p(0.3, 2.13, -0.6), of: 'glow', tint: [1, 0.42, 0.04] });

    // Its mast: what stands, what runs up in it, and the forks on their plate, that go twice as far.
    const M = 1.0, top = 1.95;
    for (const s of [-1, 1]) { box(kit, [0.07, top - 0.12, 0.13], [s * 0.33, 0.12 + (top - 0.12) / 2, M - 0.02], trim); tube(kit, [[s * 0.4, 0.5, 0.6], [s * 0.34, 0.85, M - 0.06]], 0.03, steel); }
    for (const y of [0.18, top - 0.06]) box(kit, [0.7, 0.09, 0.05], [0, y, M - 0.08], trim);
    tube(kit, [[0, 0.2, M - 0.02], [0, 1.3, M - 0.02]], 0.045, trim);
    const lift = { by: 'raise', secs: 1.1 * high / u + 0.6 };
    kit.part('mast', { at: p(0, 0, M), y: [0, high / 2], ...lift }, (k) => {
        for (const s of [-1, 1]) { box(k, [0.05, top - 0.16, 0.09], [s * 0.265, 0.14 + (top - 0.16) / 2, 0.02], steel); tube(k, [[s * 0.1, 0.5, 0.06], [s * 0.1, top - 0.08, 0.06]], 0.012, { of: 'iron' }); }
        for (const y of [0.2, top - 0.06]) box(k, [0.56, 0.08, 0.05], [0, y, 0.0], steel);
        tube(k, [[0, 0.3, -0.02], [0, top - 0.1, -0.02]], 0.03, steel);
    });
    kit.part('forks', { at: p(0, 0, M), y: [0, high], ...lift }, (k) => {
        for (const y of [0.16, 0.5]) box(k, [0.92, 0.08, 0.04], [0, y, 0.1], trim);
        for (const x of [-0.42, -0.2, 0, 0.2, 0.42]) box(k, [0.03, 0.75, 0.03], [x, 0.5, 0.085], trim);
        box(k, [0.87, 0.04, 0.03], [0, 0.88, 0.085], trim);
        for (const s of [-1, 1]) {
            box(k, [0.1, 0.5, 0.035], [s * 0.26, 0.31, 0.14], steel);
            k.plate([[0.125, 0.04], [0.125, 0.085], [1.22, 0.06], [1.24, 0.045], [1.2, 0.04]].map(([z, y]) => [z * u, y * u]), { thick: 0.1 * u, at: p(s * 0.26, 0, 0), yaw: -SIDE, ...steel });
        }
    });
    kit.spot('forks', p(0, 0.085, M + 0.15), { part: 'forks' });
    return { long: L, high };
}

/** Make goods with `kit`, { kind: 'crate', 'barrel' or 'pallet', wide, high, of, tint }, standing on the ground. Returns { top }. */
export function goods(kit, o, want, say) {
    known(o, 'goods', ['kind', 'wide', 'high', 'of', 'tint'], say);
    const kind = o.kind ?? 'crate';
    if (!Object.hasOwn(GOODS, kind)) throw new TypeError(`goods' kind must be one of ${Object.keys(GOODS).join(', ')}, not ${say(kind)}`);
    const W = want.number(o.wide ?? GOODS[kind], "goods' wide", 0.15, 5), H = want.number(o.high ?? W * { crate: 0.9, barrel: 1.4, pallet: 0.85 }[kind], "goods' high", 0.1, 8), tint = o.tint && want.color(o.tint, "goods' tint"), wood = { of: o.of ?? 'pine', ...(tint && kind !== 'pallet' ? { tint } : {}) };
    if (kind === 'crate') {
        // Boards on all its sides, held by a frame with a brace across each.
        const t = 0.03 * W, n = 5, h = H / n, w = W - 2 * t, dark = { ...wood, tint: tint ? tint.map((v) => 0.8 * v) : [0.46, 0.33, 0.2] };
        kit.box([w - 2 * t, H - 2 * t, w - 2 * t], { at: [0, H / 2, 0], ...dark });
        for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
            const y = h * (i + 0.5);
            kit.box([w, h - 0.012 * W, t], { at: [0, y, s * (w / 2 - t / 2)], ...wood });
            kit.box([t, h - 0.012 * W, w - 2 * t], { at: [s * (w / 2 - t / 2), y, 0], ...wood });
            kit.box([w, t, w / n - 0.012 * W], { at: [0, s > 0 ? H - t / 2 : t / 2, w * ((i + 0.5) / n - 0.5)], ...wood });
        }
        const b = 0.11 * W;
        for (let q = 0; q < 4; q++) {
            const yaw = q * SIDE, on = (x, y) => { const z = W / 2 - t / 2, c = Math.cos(yaw), s = Math.sin(yaw); return [x * c + z * s, y, z * c - x * s]; };
            for (const x of [-1, 1]) kit.box([b, H, t], { at: on(x * (W - b) / 2, H / 2), yaw, ...dark });
            for (const y of [b / 2, H - b / 2]) kit.box([W - 2 * b, b, t], { at: on(0, y), yaw, ...dark });
            const long = Math.hypot(W - 2 * b, H - 2 * b), a = Math.atan2(H - 2 * b, W - 2 * b);
            kit.box([long, 0.8 * b, 0.8 * t], { at: on(0, H / 2), yaw, roll: a, ...dark });
        }
    } else if (kind === 'barrel') {
        const R = W / 2, at = (y) => R * (0.82 + 0.18 * Math.sin(Math.PI * (0.08 + 0.84 * y / H)));
        const N = 14;
        for (let i = 0; i < N; i++) { const a = TURN * i / N, d = Math.PI / N * 0.97; kit.sheet([-1, 0, 1].map((q) => Array.from({ length: 9 }, (_, j) => { const y = H * j / 8, r = at(y); return [r * Math.sin(a + q * d), y, r * Math.cos(a + q * d)]; })), { of: 'oak', ...(tint ? { tint } : {}), thick: 0.05 * R }); }
        for (const y of [0.07 * H, 0.93 * H]) kit.turned([[0, y - 0.015 * H], [at(y) * 0.97, y - 0.015 * H], [at(y) * 0.97, y + 0.015 * H], [0, y + 0.015 * H]], { of: 'oak', ...(tint ? { tint } : {}) });
        for (const y of [0.06, 0.26, 0.74, 0.94]) { const r = at(y * H) + 0.004, w = 0.03 * H; kit.turned([[r - 0.02, y * H - w], [at(y * H - w) + 0.012, y * H - w], [at(y * H + w) + 0.012, y * H + w], [r - 0.02, y * H + w]], { of: 'iron' }); }
        kit.turned([[0, 0], [0.09 * R, 0], [0.07 * R, 0.05 * R], [0, 0.05 * R]], { at: [0, 0.5 * H, at(0.5 * H)], tilt: SIDE, of: 'oak', tint: [0.3, 0.2, 0.12] });
    } else {
        // Two layers of boards with blocks between, and sacks on them, each row across the one under it.
        const t = 0.018 * W, deck = 0.12 * W;
        for (let i = 0; i < 7; i++) kit.box([W, t, W / 7 - 0.02 * W], { at: [0, deck - t / 2, W * ((i + 0.5) / 7 - 0.5)], ...wood });
        for (const x of [-1, 0, 1]) { kit.box([0.1 * W, t, W], { at: [x * 0.45 * W, t / 2, 0], ...wood }); kit.box([0.1 * W, t, W], { at: [x * 0.45 * W, deck - 1.5 * t, 0], ...wood }); for (const z of [-1, 0, 1]) kit.box([0.1 * W, deck - 3 * t, 0.12 * W], { at: [x * 0.45 * W, deck / 2 - t / 2, z * 0.44 * W], ...wood }); }
        const rows = Math.max(1, Math.round((H - deck) / (0.18 * W))), h = (H - deck) / rows;
        for (let i = 0; i < rows; i++) for (const a of [-1, 1]) for (const b of [-1, 0, 1]) {
            const [x, z] = i % 2 ? [b * 0.31 * W, a * 0.235 * W] : [a * 0.235 * W, b * 0.31 * W], long = 0.245 * W, broad = 0.165 * W, jog = () => 0.012 * W * (kit.chance() - 0.5);
            kit.box([1.9 * long, 1.06 * h, 1.86 * broad], { ease: 0.46 * h, at: [x + jog(), deck + (i + 0.5) * h, z + jog()], yaw: (i % 2 ? SIDE : 0) + 4 * jog(), tilt: 2 * jog(), of: 'cloth', tint: tint ?? [0.55, 0.46, 0.32] });
        }
    }
    return { top: H };
}
