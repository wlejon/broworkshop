// load.js — what is carried on a cart's bed: hay, logs, barrels, sacks, or a
// heap of coal, apples or stones, laid on it so that it stays there. And hay by
// itself, in a stack on the ground.
export const LOADS = ['hay', 'logs', 'barrels', 'sacks', 'coal', 'apples', 'stones'];
const STRAW = [0.72, 0.56, 0.24], TAU = 2 * Math.PI;
const steps = (n, from, to) => Array.from({ length: n + 1 }, (_, i) => from + (to - from) * i / n);

/**
 * Hay `wide` by `deep` m and `high`, its foot at [x, y, z]: a body as shaggy as
 * hay is, with straws that stick out of it. `square`: 0 round, to 1 as a cart's
 * bed is.
 */
export function hay(kit, { at: [x, y, z], wide, deep = wide, high, square = 0, tint = STRAW }) {
    const { chance } = kit, power = 1 - 0.55 * square, around = (v) => Math.sign(v) * Math.abs(v) ** power;
    // Out over its foot a little, as a load is, and round at its top.
    const rows = [[0.9, 0], [1, 0.16], [1.03, 0.38], [0.94, 0.62], [0.72, 0.84], [0.38, 0.97], [0.02, 1]], lumps = Array.from({ length: 24 }, () => 0.94 + 0.1 * chance());
    const skin = (r, a, up) => [x + r * wide / 2 * around(Math.sin(a)), y + up * high, z + r * deep / 2 * around(Math.cos(a))];
    kit.sheet(rows.map(([r, up]) => steps(24, 0, 1).map((u, i) => skin(r * lumps[i % 24], u * TAU, up))), { of: 'fur', tint, hair: Math.min(0.16, 0.06 + 0.05 * high), thick: 0.02 });
    const many = Math.round(Math.min(160, 30 * (wide + deep) * high + 30));
    for (let i = 0; i < many; i++) {
        const k = Math.floor(chance() * 5), t = chance(), r = rows[k][0] + (rows[k + 1][0] - rows[k][0]) * t, up = rows[k][1] + (rows[k + 1][1] - rows[k][1]) * t, a = chance() * TAU, long = 0.14 + 0.22 * chance(), way = a + 1.2 * (chance() - 0.5);
        // (From a little way under the skin as that is there, so that each comes out through it.)
        const s = a / TAU * 24, l = Math.floor(s), lump = lumps[l % 24] + (lumps[(l + 1) % 24] - lumps[l % 24]) * (s - l), from = skin((r - 0.05 / Math.max(wide, deep)) * lump, a, up);
        kit.beam(from, [from[0] + long * Math.sin(way), from[1] + long * (0.7 * chance() - 0.25), from[2] + long * Math.cos(way)], { wide: 0.007 + 0.005 * chance(), of: 'thatch', tint: tint.map((v) => v * (0.8 + 0.5 * chance())) });
    }
    return { top: y + high };
}

/** A barrel of staves with its hoops, its foot at [x, y, z]. */
function barrel(kit, [x, y, z], r, high) {
    const line = [0, 0.15, 0.35, 0.5, 0.65, 0.85, 1].map((t) => [r * (0.82 + 0.18 * Math.sin(Math.PI * t)), high * t]);
    kit.turned([[0, 0], ...line, [0.76 * r, high], [0.76 * r, high - 0.03], [0, high - 0.03]], { at: [x, y, z], of: 'oak', tint: [0.4, 0.26, 0.14] });
    for (const t of [0.08, 0.3, 0.7, 0.92]) { const q = r * (0.825 + 0.18 * Math.sin(Math.PI * t)); kit.turned([[q - 0.01, -0.018], [q + 0.006, -0.018], [q + 0.006, 0.018], [q - 0.01, 0.018]], { at: [x, y + t * high, z], of: 'iron' }); }
}

/** A sack tied at its neck, standing at [x, y, z]. */
export function sack(kit, [x, y, z], s, yaw) {
    const look = { of: 'cloth', tint: [0.56, 0.46, 0.3] }, { chance } = kit;
    // (Full and square at its foot, slack at its shoulders, its neck drawn in and its mouth flaring over the cord. Rows of
    // [out, up, how far it is from square to round], with folds that run up to the neck.)
    const rows = [[0.12, 0, 0.6], [0.2, 0.015, 0.6], [0.225, 0.12, 0.65], [0.215, 0.28, 0.75], [0.17, 0.38, 0.9], [0.08, 0.435, 1], [0.04, 0.455, 1], [0.045, 0.48, 1], [0.1, 0.55, 1]], lean = 0.12 * (chance() - 0.5), fold = TAU * chance(), n = 24;
    const around = (v, p) => Math.sign(v) * Math.abs(v) ** p;
    const skin = rows.map(([r, up, p], k) => steps(n, 0, TAU).map((a) => {
        const q = s * r * (1 + (k > 3 ? 0.16 : 0.035) * Math.sin(7 * a + fold)), u = q * around(Math.sin(a), p), v = 0.85 * q * around(Math.cos(a), p);
        return [x + u * Math.cos(yaw) + v * Math.sin(yaw) + lean * up, y + s * up, z + v * Math.cos(yaw) - u * Math.sin(yaw)];
    }));
    kit.sheet(skin, { thick: 0.008, ...look });
    kit.tube(steps(7, 0, TAU * 7 / 8).map((a) => [x + 0.05 * s * Math.sin(a) + lean * 0.46, y + 0.457 * s, z + 0.045 * s * Math.cos(a)]), 0.01 * s, { closed: true, of: 'leather' });
}

/** Lay the load `what` on a bed `wide` by `long` m, its middle [x, y, z], with sides `sides` m high round it. Returns { top }. */
export function load(kit, what, { at: [x, y, z], wide, long, sides }) {
    const { chance } = kit, high = Math.max(0.35, sides + 0.1);
    if (what === 'hay') return hay(kit, { at: [x, y, z], wide: wide * 1.06, deep: long * 1.02, high: Math.max(0.75, 0.6 * wide + sides), square: 1 });
    if (what === 'logs') {
        // (Each row in the hollows of the one under it, held in by the sides.)
        const size = Math.min(0.24, wide / 4), first = Math.floor(wide / size), rows = Math.max(1, Math.min(first, Math.round(high / (0.87 * size))));
        for (let k = 0; k < rows; k++) for (let i = 0; i < first - k; i++) {
            const u = x + (i - (first - k - 1) / 2) * size, v = y + size * (0.48 + 0.87 * k), half = long * (0.46 + 0.05 * chance()), slip = 0.04 * long * (chance() - 0.5);
            kit.beam([u, v, z + slip - half], [u, v, z + slip + half], { wide: size * (0.92 + 0.08 * chance()), round: true, of: 'bark' });
        }
        return { top: y + size * (1 + 0.87 * (rows - 1)) };
    }
    if (what === 'barrels') {
        const across = Math.max(1, Math.round(wide / 0.62)), r = Math.min(0.48 * wide / across, 0.34), along = Math.max(1, Math.floor(long / (2.06 * r))), tall = 2.5 * r;
        for (let i = 0; i < across; i++) for (let j = 0; j < along; j++) barrel(kit, [x + (i - (across - 1) / 2) * 2.06 * r, y, z + (j - (along - 1) / 2) * 2.06 * r], r, tall);
        return { top: y + tall };
    }
    if (what === 'sacks') {
        const across = Math.max(1, Math.floor(wide / 0.42)), along = Math.max(1, Math.floor(long / 0.42));
        for (let i = 0; i < across; i++) for (let j = 0; j < along; j++) sack(kit, [x + (i - (across - 1) / 2) * wide / across, y, z + (j - (along - 1) / 2) * long / along], 0.95 + 0.2 * chance(), TAU * chance());
        return { top: y + 0.6 };
    }
    // What is loose lies as deep as the sides hold it, heaped to its middle.
    const { of, tints, size } = { coal: { of: 'stone', tints: [[0.035, 0.035, 0.04]], size: 0.15 }, apples: { of: 'enamel', tints: [[0.42, 0.04, 0.03], [0.5, 0.12, 0.05], [0.3, 0.34, 0.06]], size: 0.11 }, stones: { of: 'stone', tints: [[0.42, 0.4, 0.37]], size: 0.2 } }[what];
    const lies = (u, v) => Math.max(0.1, sides * 0.8) + 0.45 * Math.min(wide, long) * Math.max(0, (1 - u * u) * (1 - v * v)) ** 0.7 * 0.6;
    const half = [wide / 2 - 0.05, long / 2 - 0.05], n = [0, 1].map((k) => Math.max(3, Math.min(14, Math.round(2 * half[k] / size))));
    kit.sheet(steps(10, -1, 1).map((v) => steps(10, -1, 1).map((u) => [x + u * half[0], y + lies(u, v) - 0.45 * size, z + v * half[1]])), { of: what === 'apples' ? 'leather' : of, tint: tints[0].map((c) => c * 0.6), thick: 0.02 });
    for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) {
        const u = ((i + 0.5 + 0.5 * (chance() - 0.5)) / n[0] * 2 - 1) * 0.94, v = ((j + 0.5 + 0.5 * (chance() - 0.5)) / n[1] * 2 - 1) * 0.94, at = [x + u * half[0], y + lies(u, v) - 0.15 * size, z + v * half[1]], tint = tints[Math.floor(chance() * tints.length)];
        if (what === 'apples') kit.ball([0.5 * size, 0.46 * size, 0.5 * size], { at, of, tint });
        else kit.rock(size * (0.85 + 0.5 * chance()), { at, worn: what === 'coal' ? 0.15 : 0.6, yaw: TAU * chance(), of, tint });
    }
    return { top: y + lies(0, 0) + 0.3 * size };
}
