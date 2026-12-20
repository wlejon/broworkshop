// treehouse.js — a house in a tree: the tree, a deck of planks round its trunk on
// posts with their braces, a rail about it, a hut of boards on it under a shingled
// roof, a lantern, and a ladder one climbs (kit.ladder) to the gap in the rail.
import { known } from "/app/make/parts.js";

/** Make the treehouse `o` with `kit`, its ladder at +z. Returns { deck: how high one stands, top }. */
export function treehouse(kit, o, want, say) {
    known(o, 'treehouse', ['high', 'wide', 'tree', 'of', 'tint', 'roofTint', 'glow'], say);
    const D = want.number(o.high ?? 3, "treehouse's high", 1.6, 9), W = want.number(o.wide ?? 4.4, "treehouse's wide", 3.2, 7), h = W / 2, z0 = 0.35, trunk = [-0.22 * W, -0.16 * W], T = Math.max(0.5, 0.15 * W);
    const wood = { of: o.of ?? 'oak', tint: o.tint ? want.tint(o.tint, "treehouse's tint") : [0.36, 0.23, 0.13] }, pale = { ...wood, tint: wood.tint.map((v) => Math.min(1, 1.35 * v)) }, roof = { of: 'oak', tint: o.roofTint ? want.tint(o.roofTint, "treehouse's roofTint") : [0.2, 0.13, 0.085] };
    /** `look` some shade darker or lighter, as one board is than the next. */
    const shaded = (look, least, more) => { const k = least + more * kit.chance(); return { ...look, tint: look.tint.map((v) => Math.min(1, v * k)) }; };
    kit.tree({ kind: 'oak', at: trunk, high: D + 6.2, wide: W + 3.4, thick: T, lean: 0.02, seed: 7, ...o.tree });
    // The deck: posts, beams on them, joists, and planks that stop round the trunk.
    const post = h - 0.18, under = D - 0.05;
    for (const x of [-post, post]) for (const z of [-post, post]) {
        kit.beam([x, kit.ground(x, z + z0) - 0.4, z + z0], [x, under - 0.16, z + z0], { wide: 0.17, round: true, of: 'bark' });
        for (const [a, b] of [[Math.sign(x), 0], [0, Math.sign(z)]]) kit.beam([x, under - 0.95, z + z0], [x - 0.75 * a, under - 0.2, z - 0.75 * b + z0], { wide: 0.1, ...wood });
    }
    for (const z of [-post, post]) kit.beam([-h, under - 0.22, z + z0], [h, under - 0.22, z + z0], { wide: 0.14, thick: 0.18, ...wood });
    for (let i = 0; i < 7; i++) { const x = -post + 2 * post * i / 6; kit.beam([x, under - 0.08, -h + z0], [x, under - 0.08, h + z0], { wide: 0.08, thick: 0.1, ...wood }); }
    const many = Math.round(W / 0.2), wide = W / many;
    for (let i = 0; i < many; i++) {
        const z = -h + (i + 0.5) * wide + z0, gap = Math.abs(z - trunk[1]) < T / 2 + 0.1 ? [trunk[0] - T / 2 - 0.1, trunk[0] + T / 2 + 0.1] : null, look = shaded(wood, 0.9, 0.22);
        for (const [a, b] of gap ? [[-h, gap[0]], [gap[1], h]] : [[-h, h]]) if (b - a > 0.1) kit.box([b - a, 0.045, wide - 0.012], { at: [(a + b) / 2, D - 0.0225, z], ...look });
    }
    // Its rail, open where the ladder comes up.
    const way = 0.42 * h, gate = 0.36, rail = (a, b) => {
        const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.95)), P = (t, y) => [a[0] + t * (b[0] - a[0]), D + y, a[1] + t * (b[1] - a[1]) + z0];
        for (let i = 0; i <= n; i++) kit.beam(P(i / n, -0.02), P(i / n, 0.98), { wide: 0.075, ...wood });
        kit.beam(P(0, 0.96), P(1, 0.96), { wide: 0.06, round: true, of: 'bark' });
        for (const y of [0.32, 0.64]) kit.tube(Array.from({ length: 4 * n + 1 }, (_, i) => P(i / (4 * n), y - 0.035 * Math.abs(Math.sin(Math.PI * i / 4)))), 0.013, { of: 'cloth', tint: [0.6, 0.5, 0.35] });
    };
    const e = h - 0.05;
    for (const [a, b] of [[[-e, e], [way - gate, e]], [[way + gate, e], [e, e]], [[e, e], [e, -e]], [[e, -e], [-e, -e]], [[-e, -e], [-e, e]]]) rail(a, b);
    const foot = h + z0 + 0.06 + 0.2 * D;
    kit.ladder({ from: [way, kit.ground(way, foot), foot], to: [way, D, h + z0 + 0.06], wide: 0.5, ...pale });
    // The hut, against the trunk: boards on a frame, a doorway toward the ladder, a window each side.
    const [x1, x2, z1, z2] = [-0.02 * W, h - 0.12, -h + 0.12 + z0, 0.16 * W + z0], H = 2.05, door = [x1 + 0.28, x1 + 1.0], board = 0.17, ridge = (x2 - x1) * 0.36;
    const wall = (a, b, holes, peak = 0) => {
        const long = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(long / board), u = [(b[0] - a[0]) / long, (b[1] - a[1]) / long], yaw = Math.atan2(-u[1], u[0]);
        for (let i = 0; i < n; i++) {
            const s = (i + 0.5) * long / n, top = H + peak * (1 - Math.abs(2 * s / long - 1)), look = shaded(pale, 0.86, 0.28);
            let from = 0.01;
            const on = holes.filter(([l, r]) => s > l && s < r).sort((p, q) => p[2] - q[2]);
            for (const [, , low, high] of [...on, [0, 0, top, top]]) { if (low - from > 0.04) kit.box([long / n - 0.008, low - from, 0.03], { at: [a[0] + u[0] * s, D + (low + from) / 2, a[1] + u[1] * s], yaw, ...look }); from = high; }
        }
        for (const [l, r, low, high] of holes) {
            const P = (s, y) => [a[0] + u[0] * s, D + y, a[1] + u[1] * s];
            for (const [p, q] of [[P(l, low), P(l, high)], [P(r, low), P(r, high)], [P(l - 0.05, high), P(r + 0.05, high)], ...(low > 0.1 ? [[P(l - 0.05, low), P(r + 0.05, low)], [P((l + r) / 2, low), P((l + r) / 2, high)]] : [])]) kit.beam(p, q, { wide: 0.07, ...wood });
        }
    };
    const w = x2 - x1, d = z2 - z1, sill = [0.85, 1.5];
    wall([x1, z2], [x2, z2], [[door[0] - x1, door[1] - x1, 0, 1.85], ...(w > 1.9 ? [[w - 0.72, w - 0.22, ...sill]] : [])], ridge);
    wall([x2, z1], [x1, z1], [[w / 2 - 0.3, w / 2 + 0.3, ...sill]], ridge);
    wall([x2, z2], [x2, z1], [[d / 2 - 0.35, d / 2 + 0.35, ...sill]]);
    wall([x1, z1], [x1, z2], []);
    for (const x of [x1, x2]) for (const z of [z1, z2]) kit.beam([x, D, z], [x, D + H, z], { wide: 0.1, ...wood });
    // Its roof, in courses of shingles either side of the ridge.
    const mid = (x1 + x2) / 2, out = 0.28, run = Math.hypot(w / 2 + out, ridge * (1 + 2 * out / w)), rows = Math.round(run / 0.26), pitch = Math.atan2(ridge, w / 2);
    for (const s of [-1, 1]) for (let i = 0; i < rows; i++) {
        const t = (i + 0.5) / rows * run, x = mid + s * (w / 2 + out - t * Math.cos(pitch)), y = D + H + ridge - (w / 2 + out - t * Math.cos(pitch)) * Math.tan(pitch) + 0.05, n = Math.round((d + 0.6) / 0.24);
        for (let k = 0; k < n; k++) { const l = (d + 0.6) / n, z = z1 - 0.3 + (k + 0.5) * l; kit.box([run / rows * 1.5, 0.018, l - 0.008], { at: [x, y + 0.008 * kit.chance(), z], roll: -s * (pitch - 0.05), ease: 0.004, ...shaded(roof, 0.75, 0.6) }); }
    }
    kit.beam([mid, D + H + ridge + 0.09, z1 - 0.32], [mid, D + H + ridge + 0.09, z2 + 0.32], { wide: 0.1, round: true, ...wood });
    // Within: a stool by the window and a lantern that hangs from the ridge.
    kit.turned([[0.16, 0], [0.16, 0.05], [0.05, 0.08], [0.05, 0.36], [0.17, 0.4], [0.17, 0.44], [0, 0.44]], { at: [x2 - 0.5, D, z1 + 0.5], ...wood });
    kit.spot('stool', [x2 - 0.5, D, z1 + 0.5], { seat: 0.44, yaw: Math.PI / 4 });
    kit.lantern({ on: 'hang', at: [mid, D + H + 0.12, z2 + 0.2], size: 0.24, bright: 0.8, reach: 9, ...(o.glow ? { color: o.glow } : {}) });
    kit.tube([[mid, D + H + ridge + 0.05, z2 + 0.2], [mid, D + H + 0.1, z2 + 0.2]], 0.008, { of: 'iron' });
    return { deck: D, top: D + H + ridge };
}
