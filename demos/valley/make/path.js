// path.js — a path of flat stones laid on the ground as it lies: from place to
// place, each stone broken to its own shape and leaning as the ground there does.
const KNOWN = ['wide', 'size', 'of', 'tint', 'loose', 'seed'];

/** Lay the path along `line`, [x, z] points, with `kit`; returns { long }. `loose` 0 is a path laid close, 1 one of stepping stones. */
export function path(kit, line, o, want, say) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`path: give its options in an object after its line, not ${say(o)}`);
    for (const k of Object.keys(o)) if (!KNOWN.includes(k)) throw new TypeError(`path has no option ${k}; it has ${KNOWN.join(', ')}`);
    if (!Array.isArray(line) || line.length < 2 || line.length > 60) throw new TypeError(`path: its line must be 2 to 60 points [x, z] on the ground, not ${say(line)}`);
    // (The ground's own height is known: one told with its height is taken without it.)
    const at = line.map((p, i) => { if (!Array.isArray(p) || p.length < 2) throw new TypeError(`path's point ${i} must be [x, z], not ${say(p)}`); return [want.number(p[0], `path's point ${i}'s x`), want.number(p.at(-1), `path's point ${i}'s z`)]; });
    const loose = want.number(o.loose ?? 0.15, "path's loose", 0, 1), wide = want.number(o.wide ?? 1.2, "path's wide", 0.2, 8), size = Math.min(want.number(o.size ?? 0.45, "path's size", 0.12, 2), wide), look = { of: want.of(o.of, 'path', 'stone'), ...(o.tint ? { tint: o.tint } : {}) };
    const run = [0], chance = kit.chance, cross = Math.max(1, Math.round(wide / size)), step = size * (1 + 0.7 * loose), each = wide / cross;
    for (let i = 1; i < at.length; i++) run.push(run[i - 1] + Math.hypot(at[i][0] - at[i - 1][0], at[i][1] - at[i - 1][1]));
    const long = run.at(-1), rows = Math.max(1, Math.round(long / step));
    if (rows * cross > 900) throw new RangeError(`path: ${rows * cross} stones are too many; 900 at most. Make its size larger, or lay less of it`);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cross; c++) {
        const d = (r + 0.5 + 0.12 * (chance() - 0.5) + (c % 2 ? 0.2 : -0.2) * (cross > 1 ? 1 : 0)) * long / rows;
        let k = 1;
        while (k < at.length - 1 && run[k] < d) k++;
        const l = run[k] - run[k - 1] || 1, t = (d - run[k - 1]) / l, [ax, az] = at[k - 1], [bx, bz] = at[k], dx = (bx - ax) / l, dz = (bz - az) / l;
        const off = (c - (cross - 1) / 2 + (0.1 + 0.3 * loose) * (chance() - 0.5)) * each, x = ax + t * (bx - ax) - dz * off, z = az + t * (bz - az) + dx * off;
        // Which way is down there, and how steeply: the stone is turned so, and cut to lie along the path.
        const e = 0.35 * size, gx = (kit.ground(x + e, z) - kit.ground(x - e, z)) / (2 * e), gz = (kit.ground(x, z + e) - kit.ground(x, z - e)) / (2 * e), yaw = Math.atan2(-gx, -gz), cs = Math.cos(yaw), sn = Math.sin(yaw);
        const gap = 0.96 - 0.16 * loose, outline = Array.from({ length: 8 }, (_, i) => {
            // (Eight corners of a block, each broken off as it may be.)
            const a = (i + 0.5) * Math.PI / 4 + 0.16 * (chance() - 0.5), q = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) * (0.9 + 0.12 * chance()) * gap / 2;
            const along = q * Math.cos(a) * long / rows / (1 + 0.5 * loose), over = q * Math.sin(a) * each, wx = along * dx - over * dz, wz = along * dz + over * dx;
            return [wx * cs - wz * sn, -(wx * sn + wz * cs)];
        });
        kit.plate(outline, { thick: 0.1, at: [x, kit.ground(x, z) - 0.02 + 0.012 * chance(), z], yaw, tilt: -Math.PI / 2 + Math.atan(Math.hypot(gx, gz)), ...look });
    }
    return { long };
}
