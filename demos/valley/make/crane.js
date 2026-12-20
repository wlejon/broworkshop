// crane.js — a tower crane: its mast of lattice on a block of concrete, its jib
// that goes round on top of that with the cab it is worked from, the trolley
// that runs out along the jib, and the hook on its rope (world/levers.js).
import { known } from "/app/make/parts.js";

const KNOWN = ['high', 'reach', 'tint', 'trim'], SIDE = Math.PI / 2;

/** Make the crane `o` with `kit`, its jib over +z. Returns { high, reach }. */
export function crane(kit, o, want, say) {
    known(o, 'crane', KNOWN, say);
    const H = want.number(o.high ?? 20, "crane's high", 7, 42), R = want.number(o.reach ?? Math.max(6, Math.min(30, 0.85 * H)), "crane's reach", 6, 30), k = Math.max(0.6, Math.min(1.35, Math.sqrt(H / 20)));
    const paint = { of: 'enamel', tint: o.tint ? want.color(o.tint, "crane's tint") : [0.82, 0.5, 0.04] }, trim = { of: 'enamel', tint: o.trim ? want.color(o.trim, "crane's trim") : [0.75, 0.75, 0.73] }, iron = { of: 'iron' }, steel = { of: 'steel' }, black = { of: 'enamel', tint: [0.03, 0.03, 0.035] }, stone = { of: 'mortar', tint: [0.5, 0.49, 0.46] };
    const bar = (kk, a, b, wide, look = paint) => kk.beam(a, b, { wide: wide * k, thick: wide * k, ...look });

    // Its foot, and its mast: four legs, braced on each side from bay to bay, a ladder up the middle of it.
    const w = 0.72 * k, top = H - 0.75 * k, foot = 0.5;
    kit.box([3.4 * k, 1.3, 3.4 * k], { at: [0, foot - 0.65, 0], ...stone });
    kit.box([2.3 * k, 0.3, 2.3 * k], { at: [0, foot + 0.15, 0], ...stone });
    const bays = Math.max(3, Math.round((top - foot) / (1.75 * k))), at = (i) => foot + 0.3 + (top - foot - 0.3) * i / bays, corner = (c, y) => [[-w, y, -w], [w, y, -w], [w, y, w], [-w, y, w]][c % 4];
    for (let c = 0; c < 4; c++) {
        bar(kit, corner(c, foot), corner(c, top), 0.15);
        for (let i = 0; i <= bays; i++) {
            bar(kit, corner(c, at(i)), corner(c + 1, at(i)), 0.07);
            if (i < bays) bar(kit, corner(c + (i + c) % 2, at(i)), corner(c + 1 - (i + c) % 2, at(i + 1)), 0.065);
        }
    }
    for (const x of [-0.2, 0.2]) kit.tube([[x * k, foot + 0.3, -0.3 * k], [x * k, top, -0.3 * k]], 0.02, steel);
    for (let y = foot + 0.6; y < top - 0.1; y += 0.4) kit.tube([[-0.2 * k, y, -0.3 * k], [0.2 * k, y, -0.3 * k]], 0.014, steel);
    kit.turned([[0, top - 0.02], [1.05 * k, top - 0.02], [1.05 * k, top + 0.3 * k], [0.9 * k, top + 0.34 * k], [0.9 * k, top + 0.5 * k], [1.0 * k, top + 0.54 * k], [1.0 * k, top + 0.7 * k], [0, top + 0.7 * k]], iron);

    // All that goes round: the jib, the shorter one behind it with its weights, the peak they hang from, the cab.
    const low = 0.3 * k, high = 1.35 * k, half = 0.5 * k, back = -Math.max(4, 0.42 * R), peak = 4.4 * k, cab = [1.25 * k, 0.05, 0.25 * k];
    kit.part('jib', { at: [0, H, 0], by: 'turn', secs: 34 }, (p) => {
        p.box([1.9 * k, 0.16 * k, 2.0 * k], { at: [0, 0.04 * k, 0], ...iron });
        for (const x of [-0.6, 0.6]) for (const z of [-0.65, 0.65]) bar(p, [x * k, 0.1 * k, z * k], [0.1 * Math.sign(x) * k, peak, 0.1 * Math.sign(z) * k], 0.13);
        for (const t of [0.3, 0.6]) { const q = 0.6 * (1 - t) + 0.1 * t; for (const s of [-1, 1]) { bar(p, [-q * k, t * peak, s * q * k], [q * k, t * peak, s * q * k], 0.07); bar(p, [s * q * k, t * peak, -q * k], [s * q * k, t * peak, q * k], 0.07); } }
        p.box([0.34 * k, 0.3 * k, 0.34 * k], { at: [0, peak, 0], ...iron });
        p.ball(0.09 * k, { at: [0, peak + 0.24 * k, 0], of: 'glow', tint: [1, 0.08, 0.04] });
        // The jib: two rails below that its trolley runs on, one above, and what braces them.
        const from = 0.7 * k, to = R + 0.8, n = Math.max(4, Math.round((to - from) / (1.25 * k))), z = (i) => from + (to - from) * i / n, up = (i) => (i === n ? low + 0.25 * k : high);
        for (const s of [-1, 1]) bar(p, [s * half, low, from - 0.3], [s * half, low, to], 0.11);
        bar(p, [0, high, from], [0, high, z(n - 1)], 0.11);
        bar(p, [0, high, z(n - 1)], [0, up(n), to], 0.09);
        for (let i = 0; i <= n; i++) {
            bar(p, [-half, low, z(i)], [half, low, z(i)], 0.06);
            if (i < n) for (const s of [-1, 1]) { const m = (z(i) + z(i + 1)) / 2; bar(p, [s * half, low, z(i)], [0, i === n - 1 ? (high + up(n)) / 2 : high, m], 0.05); bar(p, [s * half, low, z(i + 1)], [0, i === n - 1 ? (high + up(n)) / 2 : high, m], 0.05); }
        }
        p.box([1.1 * k, 0.3 * k, 0.12 * k], { at: [0, low, to + 0.05], ...black });
        // Behind: a walk with its rail, the winch, and weights at its end.
        p.box([1.2 * k, 0.1 * k, -back], { at: [0, low - 0.05 * k, back / 2], ...iron });
        for (const s of [-1, 1]) {
            bar(p, [s * 0.6 * k, low, 0], [s * 0.6 * k, low, back], 0.12);
            p.tube([[s * 0.6 * k, low + k, -0.9 * k], [s * 0.6 * k, low + k, back]], 0.022, trim);
            for (let q = -0.9 * k; q > back; q -= 1.3 * k) p.tube([[s * 0.6 * k, low, q], [s * 0.6 * k, low + k, q]], 0.018, trim);
        }
        for (let i = 0; i < 4; i++) p.box([1.5 * k, 1.9 * k, 0.32 * k], { at: [0, low - 0.65 * k, back + (0.25 + 0.36 * i) * k], ease: 0.02, ...stone });
        p.turned([[0.4, -0.45], [0.4, -0.4], [0.27, -0.4], [0.27, 0.4], [0.4, 0.4], [0.4, 0.45], [0, 0.45]].map(([a, b]) => [a * k, b * k]), { at: [0, low + 0.45 * k, 0.55 * back], roll: SIDE, ...steel });
        p.box([0.45 * k, 0.5 * k, 0.6 * k], { at: [0.1 * k, low + 0.28 * k, 0.55 * back - 0.85 * k], ease: 0.04, ...trim });
        // The ties from its peak out to both.
        for (const q of [0.36, 0.8]) p.tube([[0, peak, 0.1 * k], [0, high, z(Math.round(q * n))]], 0.035 * k, steel);
        for (const s of [-1, 1]) p.tube([[s * 0.1 * k, peak, -0.1 * k], [s * 0.6 * k, low, back + 0.9 * k]], 0.035 * k, steel);
        // The cab beside its peak, glass down to one's feet so that the hook is seen.
        const [cx, cy, cz] = cab, cw = 0.62, ch = 2.0, cl = 1.75, P = (x, y, zz) => [cx + x * cw, cy + y * ch, cz + zz * cl];
        p.box([2 * cw, 0.07, 0.75 * cl], { at: [cx, cy, cz + 0.375 * cl], ...trim });
        p.box([2 * cw + 0.1, 0.08, 1.12 * cl], { at: [cx, cy + ch, cz + 0.56 * cl], ease: 0.03, ...trim });
        p.box([2 * cw, ch, 0.06], { at: [cx, cy + ch / 2, cz], ...trim });
        for (const s of [-1, 1]) {
            p.beam(P(s, 0, 0.75), P(s, 0.45, 1.1), { wide: 0.05, ...trim });
            p.beam(P(s, 0.45, 1.1), P(s, 1, 1.1), { wide: 0.05, ...trim });
            p.box([0.05, 0.45 * ch, 0.75 * cl], { at: [cx + s * cw, cy + 0.225 * ch, cz + 0.375 * cl], ...trim });
        }
        p.beam(P(-1, 0.45, 1.1), P(1, 0.45, 1.1), { wide: 0.045, ...trim });
        for (const s of [-0.55, 0.55]) { p.box([0.2, 0.5, 0.45], { at: [cx + s * cw, cy + 0.3, cz + 0.55], ease: 0.03, ...black }); p.tube([[cx + s * cw, cy + 0.5, cz + 0.7], [cx + s * cw, cy + 0.78, cz + 0.74]], 0.014, steel); p.ball(0.035, { at: [cx + s * cw, cy + 0.8, cz + 0.74], of: 'rubber' }); }
        p.seat({ at: [cx, cy + 0.04, cz + 0.42], high: 0.42, wide: 0.46, tint: [0.08, 0.08, 0.09] });
    });
    kit.spot('driver', [cab[0], H + cab[1] + 0.04, cab[2] + 0.5], { seat: 0.42, part: 'jib' });
    // (Its glass is not seen from within.)
    kit.part('glass', { at: [0, H, 0], on: 'jib' }, (p) => {
        const [cx, cy, cz] = cab, cw = 0.61, ch = 2.0, cl = 1.75, P = (x, y, z) => [cx + x * cw, cy + y * ch, cz + z * cl], pane = { of: 'pane', thick: 0.008, smooth: false };
        p.sheet([[P(-1, 0, 0.76), P(1, 0, 0.76)], [P(-1, 0.45, 1.1), P(1, 0.45, 1.1)], [P(-1, 0.98, 1.1), P(1, 0.98, 1.1)]], pane);
        for (const s of [-1, 1]) { p.sheet([[P(s, 0.45, 0.02), P(s, 0.45, 1.1)], [P(s, 0.98, 0.02), P(s, 0.98, 1.1)]], pane); p.sheet([[P(s, 0.02, 0.75), P(s, 0.03, 0.77)], [P(s, 0.45, 0.75), P(s, 0.45, 1.1)]], pane); }
    });

    // The trolley, the rope that is let out from it, the hook's block, and the slings that are seen when something hangs in them.
    const near = 2.6 * k, z0 = near + 0.42 * (R - near), y0 = H + low - 0.18 * k, short = 2.2 * k, drop = y0 - short - 0.75 * k - 0.35;
    kit.part('trolley', { at: [0, y0, z0], on: 'jib', by: 'reach', z: [near - z0, R - z0], secs: Math.max(5, R / 2.6) }, (p) => {
        p.box([1.25 * k, 0.1 * k, 0.95 * k], { at: [0, -0.04 * k, 0], ...trim });
        for (const s of [-1, 1]) for (const z of [-0.34, 0.34]) p.turned([[0, -0.05], [0.12, -0.05], [0.12, 0.05], [0, 0.05]].map(([a, b]) => [a * k, b * k]), { at: [s * 0.62 * k, 0.1 * k, z * k], roll: SIDE, ...steel });
        for (const s of [-0.16, 0.16]) p.turned([[0, -0.04], [0.16, -0.04], [0.13, 0], [0.16, 0.04], [0, 0.04]].map(([a, b]) => [a * k, b * k]), { at: [s * k, -0.02 * k, 0], roll: SIDE, ...iron });
    });
    kit.part('rope', { at: [0, y0 - 0.05, z0], on: 'trolley', by: 'raise', tall: [(short + drop) / short, 1], secs: Math.max(4, drop / 3), hangs: true }, (p) => { for (const s of [-0.16, 0.16]) for (const z of [-0.05, 0.05]) p.tube([[s * k, 0, z * k], [s * k, -short, z * k]], 0.014 * k, iron); });
    kit.part('hook', { at: [0, y0 - 0.05 - short, z0], on: 'rope', by: 'raise', y: [-drop, 0] }, (p) => {
        for (const s of [-0.22, 0.22]) p.box([0.05 * k, 0.5 * k, 0.42 * k], { at: [s * k, -0.1 * k, 0], ease: 0.02, ...paint });
        p.turned([[0, -0.17], [0.17, -0.17], [0.14, 0], [0.17, 0.17], [0, 0.17]].map(([a, b]) => [a * k, b * k]), { at: [0, -0.03 * k, 0], roll: SIDE, ...iron });
        p.box([0.4 * k, 0.09 * k, 0.16 * k], { at: [0, -0.32 * k, 0], ...black });
        p.tube([[0, -0.3, 0], [0, -0.44, 0], [0, -0.5, 0.07], [0, -0.62, 0.11], [0, -0.73, 0.03], [0, -0.7, -0.09], [0, -0.6, -0.13]].map((q) => q.map((v) => v * k)), [0.05, 0.05, 0.05, 0.055, 0.055, 0.045, 0.02].map((v) => v * k), steel);
    });
    kit.spot('hook', [0, y0 - 0.05 - short - 0.7 * k, z0], { part: 'hook' });
    kit.part('sling', { at: [0, y0 - 0.05 - short - 0.66 * k, z0], on: 'hook', full: 'held' }, (p) => { for (const x of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) p.tube([[0, 0, 0], [x, -1.0, z]], 0.016, steel); });
    kit.engine({ fuel: 'electric', at: [0, H + 0.5, 0.5 * back], hidden: true, power: 60, gears: 1 });
    return { high: H, reach: R };
}
