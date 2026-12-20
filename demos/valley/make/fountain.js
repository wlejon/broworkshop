// fountain.js — a fountain: a round pool with its coping, bowls one over the
// other on their stem, each smaller than the one under it, and water that goes
// up from the topmost and runs over the edge of each into the next (flows.js).
import { known } from "/app/make/parts.js";

const TURN = 2 * Math.PI;

/** Make the fountain `o` with `kit`: { wide, high, bowls: 0 to 3, jet: m its water goes up, of, tint }. Returns { top }. */
export function fountain(plain, o, want, say) {
    known(o, 'fountain', ['wide', 'high', 'bowls', 'jet', 'of', 'tint'], say);
    const W = want.number(o.wide ?? 4, "fountain's wide", 0.6, 16), R = W / 2, bowls = Math.round(want.number(o.bowls ?? 2, "fountain's bowls", 0, 3)), H = want.number(o.high ?? 0.2 * W + bowls * 0.17 * W, "fountain's high", 0.2, 12), jet = want.number(o.jet ?? 0.22 * W, "fountain's jet", 0, 8);
    const stone = { of: o.of ?? 'stone', ...(o.tint ? { tint: want.color(o.tint, "fountain's tint") } : { tint: [0.62, 0.59, 0.53] }) }, pool = Math.min(0.16 * W, 0.7), lip = 0.07 * W ** 0.8;
    // (It stands level, its pool clear of the ground where that is highest, and walled down to where it is lowest.)
    const round = Array.from({ length: 12 }, (_, i) => plain.ground((R + lip) * Math.cos(TURN * i / 12), (R + lip) * Math.sin(TURN * i / 12))), base = Math.max(0, ...round.map((y) => y - 0.25 * pool)), low = Math.min(0, ...round) - base - 0.1, up3 = ([x, y, z]) => [x, y + base, z];
    const kit = { turned: (line, q) => plain.turned(line, { ...q, at: up3(q.at) }), box: (size, q) => plain.box(size, { ...q, at: up3(q.at) }), pour: (q) => plain.pour({ ...q, at: up3(q.at) }) }, turned = (line, at = [0, 0, 0], look = stone) => kit.turned(line, { at, ...look });
    // Water as it stands: dark, and bright where the sky is in it.
    const water = { of: 'glass', tint: [0.05, 0.11, 0.12] };
    turned([[0, low], [R + 0.5 * lip, low], [R + 0.5 * lip, 0.1 * pool], [R + 0.15 * lip, 0.2 * pool], [R, 0.3 * pool], [R, 0.72 * pool], [R + 0.3 * lip, 0.8 * pool], [R + 0.35 * lip, 0.92 * pool], [R + 0.2 * lip, pool], [R - 0.9 * lip, pool], [R - 1.05 * lip, 0.92 * pool], [R - 1.05 * lip, 0.2 * pool], [0, 0.2 * pool]]);
    turned([[0, 0.78 * pool], [R - 1.02 * lip, 0.78 * pool]], [0, 0, 0], water);
    // (Panels round it, between its foot and its coping.)
    const many = Math.max(8, Math.round(TURN * R / 0.8));
    for (let i = 0; i < many; i++) { const a = TURN * i / many; kit.box([0.12 * lip + 0.04, 0.42 * pool, 0.1 * lip + 0.05], { at: [(R + 0.02) * Math.sin(a), 0.51 * pool, (R + 0.02) * Math.cos(a)], yaw: a, ...stone }); }
    let foot = 0.2 * pool, over = { r: R - 1.1 * lip, y: 0.78 * pool };
    const rise = (H - pool) / Math.max(1, bowls);
    for (let k = 0; k < bowls; k++) {
        // A stem that swells, and the bowl on it, full to its edge.
        const top = pool + rise * (k + 1), r = R * 0.56 * 0.56 ** k, d = 0.3 * r, s = Math.max(0.05, 0.16 * r + 0.02 * W), neck = top - d - foot;
        turned([[0, 0], [1.6 * s, 0], [1.6 * s, 0.08 * neck], [1.1 * s, 0.14 * neck], [0.7 * s, 0.26 * neck], [1.15 * s, 0.5 * neck], [0.95 * s, 0.68 * neck], [0.55 * s, 0.84 * neck], [0.95 * s, 0.94 * neck], [1.1 * s, neck], [0, neck]], [0, foot, 0]);
        turned([[0, -0.02], [0.3 * r, 0.02 * d], [0.62 * r, 0.22 * d], [0.86 * r, 0.6 * d], [0.95 * r, 0.9 * d], [r, 0.93 * d], [r, d], [0.94 * r, d], [0.86 * r, 0.78 * d], [0.5 * r, 0.4 * d], [0, 0.34 * d]], [0, top - d, 0]);
        turned([[0, 0.96 * d], [0.95 * r, 0.96 * d]], [0, top - d, 0], water);
        kit.pour({ at: [0, top - 0.01, 0], round: r, wide: 0.06 + 0.02 * W, tall: 0.015, falls: top - over.y, out: Math.min(0.25 * r, over.r - r - 0.05) });
        foot = top - 0.6 * d;
        over = { r, y: top - 0.04 * d };
    }
    // The spout its jet comes from.
    const s = 0.02 * W, up = bowls ? over.y - foot + 0.05 * W : 0.25 * W;
    turned([[0, 0], [1.2 * s, 0], [0.8 * s, 0.3 * up], [1.3 * s, 0.6 * up], [0.5 * s, 0.9 * up], [0.5 * s, up], [0, up]], [0, foot, 0], { of: 'bronze' });
    if (jet > 0.02) kit.pour({ at: [0, foot + up, 0], wide: 0.03 * W, tall: jet, falls: foot + up - over.y, out: 0.5 * over.r });
    return { top: base + foot + up + jet };
}
