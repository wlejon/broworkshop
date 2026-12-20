// chest.js — a chest of planks bound with iron, its lid a barrel of staves
// hinged at its back (the part 'lid'), with a hoard in it, or nothing.
import { known } from "/app/make/parts.js";

const LOADS = ['gold', 'gems', 'none'];
/** The gems' colours. */
const GEMS = [[0.8, 0.03, 0.06], [0.04, 0.55, 0.16], [0.06, 0.16, 0.85], [0.75, 0.5, 0.05], [0.5, 0.08, 0.7], [0.85, 0.88, 0.95]];

/** Make the chest `o` with `kit`, its front at +z; `name` is its lid's part. Returns { inside: how high what lies in it may be put }. */
export function chest(kit, o, want, say, { name }) {
    known(o, 'chest', ['wide', 'high', 'deep', 'of', 'tint', 'trim', 'load', 'glow'], say);
    const W = want.number(o.wide ?? 1, "chest's wide", 0.25, 4), H = want.number(o.high ?? 0.5 * W, "chest's high", 0.12, 2.5), D = want.number(o.deep ?? 0.6 * W, "chest's deep", 0.15, 3), load = o.load ?? 'gold';
    if (!LOADS.includes(load)) throw new TypeError(`chest's load must be one of ${LOADS.join(', ')}, not ${say(load)}`);
    const k = W, t = 0.035 * k, wood = { of: want.of(o.of, 'chest', 'oak'), ...(o.tint ? { tint: o.tint } : {}) }, iron = { of: 'iron', ...(o.trim ? { tint: o.trim } : {}) };
    // (It stands level, on the lowest of the ground under it, its foot sunk where that is uneven.)
    const y0 = Math.max(...[-1, 1].flatMap((a) => [-1, 1].map((b) => kit.ground(a * W / 2, b * D / 2)))), low = Math.min(...[-1, 1].flatMap((a) => [-1, 1].map((b) => kit.ground(a * W / 2, b * D / 2)))), foot = 0.05 * k;
    /** A box whose foot is at `at`. */
    const box = (size, at, look) => kit.box(size, { at: [at[0], y0 + at[1] + size[1] / 2, at[2]], ...look });
    for (const a of [-1, 1]) for (const b of [-1, 1]) box([0.11 * k, foot + y0 - low + 0.06, 0.11 * k], [a * (W / 2 - 0.055 * k), low - y0 - 0.06, b * (D / 2 - 0.055 * k)], wood);

    // Its sides of three planks each, and its floor.
    const rows = 3, plank = (H - foot) / rows, gap = 0.004 * k;
    for (let i = 0; i < rows; i++) {
        const y = foot + i * plank, h = plank - gap;
        for (const b of [-1, 1]) box([W, h, t], [0, y, b * (D - t) / 2], wood);
        for (const a of [-1, 1]) box([t, h, D - 2 * t], [a * (W - t) / 2, y, 0], wood);
    }
    box([W - 2 * t, t, D - 2 * t], [0, foot, 0], wood);
    // Bands about it, its corners bound, and its lock.
    const b1 = 0.3 * W, band = 0.06 * k, thin = Math.max(0.002, 0.008 * k);
    for (const x of [-b1, b1]) for (const b of [-1, 1]) box([band, H - foot, thin], [x, foot, b * (D + thin) / 2], iron);
    for (const a of [-1, 1]) for (const b of [-1, 1]) { box([0.07 * k, H - foot, thin], [a * (W / 2 - 0.035 * k + thin), foot, b * (D + thin) / 2], iron); box([thin, H - foot, 0.07 * k], [a * (W + thin) / 2, foot, b * (D / 2 - 0.035 * k)], iron); }
    for (const a of [-1, 1]) kit.tube([[-0.09, 0], [-0.085, -0.07], [0, -0.095], [0.085, -0.07], [0.09, 0]].map(([z, y]) => [a * (W / 2 + 0.03 * k), y0 + 0.72 * H + y * k, z * k]), 0.011 * k, iron);
    box([0.16 * k, 0.17 * k, 0.014 * k], [0, H - 0.2 * k, D / 2 + 0.007 * k], { of: 'bronze' });
    box([0.02 * k, 0.05 * k, Math.max(0.002, 0.006 * k)], [0, H - 0.15 * k, D / 2 + 0.016 * k], { of: 'iron', tint: [0.01, 0.01, 0.01] });

    // Its lid, about its hinges: staves side by side over the arch of it, and an end to each side.
    const rise = 0.42 * D, staves = 7, arch = (u, out = 0) => { const a = Math.PI * u; return [(rise + out) * Math.sin(a), D / 2 - (D / 2 + out) * Math.cos(a)]; };
    kit.part(name, { at: [0, y0 + H, -D / 2] }, (p) => {
        const stave = (wide, u, v, out, thick, x, look) => { const [ya, za] = arch(u, out), [yb, zb] = arch(v, out), long = Math.hypot(yb - ya, zb - za), tilt = -Math.atan2(yb - ya, zb - za); p.box([wide, thick, long], { at: [x, (ya + yb - thick * Math.cos(tilt)) / 2, (za + zb - thick * Math.sin(tilt)) / 2], tilt, ...look }); };
        for (let i = 0; i < staves; i++) { const u = i / staves, v = (i + 1) / staves; stave(W - 2 * thin, u + 0.002, v - 0.002, 0, t, 0, wood); for (const x of [-b1, b1]) stave(band, u, v, 1.3 * thin, 1.2 * thin, x, iron); }
        const half = Array.from({ length: 15 }, (_, i) => { const [y, z] = arch(i / 14, -0.6 * t); return [z, y]; });
        for (const a of [-1, 1]) p.plate(half, { thick: t, at: [a * (W / 2 - 0.8 * t), 0, 0], yaw: -Math.PI / 2, ...wood });
        p.box([0.07 * k, 0.16 * k, 0.014 * k], { at: [0, -0.03 * k, D + 0.022 * k], ...iron });
        for (const x of [-b1, b1]) p.turned([[0, 0], [0.018 * k, 0], [0.018 * k, 0.1 * k], [0, 0.1 * k]], { at: [x - 0.05 * k, 0, -0.01 * k], roll: -Math.PI / 2, ...iron });
    });

    // What is in it: so much that it is heaped over its edge.
    const inside = y0 + foot + t, deep = H - foot - t;
    if (load !== 'none') {
        const glow = o.glow ?? (load === 'gold' ? [1, 0.68, 0.22] : [0.7, 0.8, 1]), bed = 0.62 * deep;
        kit.box([W - 2 * t, bed, D - 2 * t], { at: [0, inside + bed / 2, 0], of: load === 'gold' ? 'gold' : 'cloth', ...(load === 'gold' ? {} : { tint: [0.16, 0.01, 0.03] }) });
        const wide = D - 2.6 * t, many = Math.max(1, Math.round((W - 2 * t) / (0.6 * wide)));
        if (load === 'gold') for (let i = 0; i < many; i++) kit.heap({ kind: 'coins', size: Math.min(0.5, Math.max(0.02, 0.055 * k)), wide, high: 0.36 * deep + 0.05 * k, at: [((i + 0.5) / many - 0.5) * (W - 2.6 * t - 0.4 * wide), inside + bed - 0.02 * k, 0] });
        const gems = load === 'gold' ? 5 : 34;
        for (let i = 0; i < gems; i++) {
            const r = k * (0.016 + 0.018 * kit.chance()), x = (kit.chance() - 0.5) * (W - 5 * t), z = (kit.chance() - 0.5) * (D - 5 * t), up = (load === 'gold' ? 0.3 : 0.12) * deep * (1 - (2 * x / W) ** 2) * (1 - (2 * z / D) ** 2);
            kit.turned([[0, 0], [r, 0.8 * r], [0.72 * r, 1.2 * r], [0, 1.2 * r]], { at: [x, inside + bed + up, z], tilt: kit.chance() - 0.5, roll: kit.chance() - 0.5, of: 'glass', tint: GEMS[Math.floor(kit.chance() * GEMS.length)] });
        }
        kit.light({ at: [0, y0 + H + 0.1 * k, 0], color: glow, bright: 0.5 * Math.min(2, k), reach: 4 * k });
    }
    return { inside: inside - y0 };
}
