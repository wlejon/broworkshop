// heap.js — a heap of many small things: a hoard of coins, a pile of rubble
// or apples, a stack of logs. It lies on the ground as that is, or on what
// is as high as it is told to be (a table, a shelf), and what is
// on top of it is held up by what is under it.
import { hay } from "/app/make/load.js";

const KNOWN = ['kind', 'at', 'yaw', 'wide', 'high', 'size', 'of', 'tint', 'seed'], KINDS = { coins: 'gold', lumps: 'stone', logs: 'bark', hay: 'fur' };
const SIZES = { coins: [0.07, 0.02, 0.5], lumps: [0.22, 0.04, 1.5], logs: [0.2, 0.05, 1], hay: [0.2, 0.05, 1] };

/** Make the heap `o` with `kit`; returns { top: how high its top is }. */
export function heap(kit, o, want, say) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`heap: give its options in an object, not ${say(o)}`);
    for (const k of Object.keys(o)) if (!KNOWN.includes(k)) throw new TypeError(`heap has no option ${k}; it has ${KNOWN.join(', ')}`);
    const kind = o.kind ?? 'lumps';
    if (!Object.hasOwn(KINDS, kind)) throw new TypeError(`heap's kind must be ${Object.keys(KINDS).map((k) => `'${k}'`).join(', ')}, not ${say(kind)}`);
    const [usual, least, most] = SIZES[kind], size = want.number(o.size ?? usual, "heap's size", least, most), wide = Math.max(2 * size, want.number(o.wide ?? 2, "heap's wide", 0, 14));
    const high = Math.max(size / 4, want.number(o.high ?? ({ logs: 0.45, hay: 0.8 }[kind] ?? 0.3) * wide, "heap's high", 0, 6)), at = o.at ?? [0, 0], x0 = want.number(at[0], "heap's at x"), z0 = want.number(at.at(-1), "heap's at z"), yaw = want.number(o.yaw ?? 0, "heap's yaw", -100, 100);
    const look = { of: want.of(o.of, 'heap', KINDS[kind]), ...(o.tint ? { tint: o.tint } : {}) }, R = wide / 2, c = Math.cos(yaw), s = Math.sin(yaw), chance = kit.chance;
    const place = (x, z) => [x0 + x * c + z * s, z0 + z * c - x * s], raised = at.length === 3 && at[1] > kit.ground(x0, z0) + 0.1, land = (x, z) => (raised ? at[1] : kit.ground(x, z)), ground = (x, z) => land(...place(x, z));
    if (kind === 'hay') {
        // (Its foot goes into the ground where that is highest, so that it has none in the air where it is lowest.)
        const foot = raised ? at[1] : Math.min(...Array.from({ length: 12 }, (_, i) => ground(0.94 * R * Math.sin(i * 0.5236), 0.94 * R * Math.cos(i * 0.5236)))) - 0.04;
        return hay(kit, { at: [x0, foot, z0], wide, high: ground(0, 0) + high - foot, ...(o.tint ? { tint: o.tint } : {}) });
    }
    if (kind === 'logs') {
        // (Each row lies in the hollows of the one under it.)
        const long = Math.min(1.6 * wide, 2.4), r = size / 2, rows = Math.max(1, Math.round((high - size) / (0.87 * size)) + 1), first = Math.max(rows, Math.round(wide / size)), foot = Math.min(...[-1, 1].flatMap((a) => [-1, 1].map((b) => ground(a * R, b * long / 2)))), over = Math.max(foot, ground(0, 0) - 0.5 * r);
        for (let k = 0; k < rows; k++) for (let i = 0; i < first - k; i++) {
            const x = (i - (first - k - 1) / 2) * size, y = over + r * 0.9 + 0.87 * size * k, l = long * (0.94 + 0.12 * chance()) / 2, slip = 0.06 * long * (chance() - 0.5), [ax, az] = place(x, slip - l), [bx, bz] = place(x, slip + l);
            kit.beam([ax, y, az], [bx, y, bz], { wide: size * (0.9 + 0.1 * chance()), round: true, ...look });
        }
        return { top: over + size + 0.87 * size * (rows - 1) };
    }
    // How high it is over the ground at r, 0 to 1 of the way out: steep above, run out at its foot.
    const over = (r) => high * (1 - r) ** 1.15 * (1 + 0.5 * r), steep = (r) => (over(Math.min(1, r + 0.02)) - over(Math.max(0, r - 0.02))) / (0.04 * R), top = ground(0, 0) + high;
    // It lies as the slope does: its body, under the ones that are seen, leans with it.
    const mid = ground(0, 0), up = (dx, dz) => (land(x0 + dx * R, z0 + dz * R) - land(x0 - dx * R, z0 - dz * R)) / (2 * R), [gx, gz] = [up(1, 0), up(0, 1)], tilt = Math.atan(-gz), roll = Math.atan(gx);
    // Where what would be at x, y, z from its middle on the level is, as it leans: rolled, then tilted (things.js).
    const leant = (x, y, z) => { const u = x * Math.cos(roll) - y * Math.sin(roll), v = x * Math.sin(roll) + y * Math.cos(roll); return [x0 + u, mid + v * Math.cos(tilt) - z * Math.sin(tilt), z0 + v * Math.sin(tilt) + z * Math.cos(tilt)]; };
    // (Coins are thin, and lie right on it.)
    const body = [...Array(9)].map((_, i) => i / 8).map((r) => [R * r, kind === 'coins' ? over(r) : 0.95 * over(r) - 0.4 * size]).reverse();
    const under = raised ? -0.004 : -0.3;
    kit.turned([[0, under], [0.9 * R, under], ...body.slice(0, -1), [0, body.at(-1)[1]]], { at: [x0, mid, z0], tilt, roll, ...look });
    const n = Math.round(Math.min(kind === 'coins' ? 650 : 260, (kind === 'coins' ? 2.2 : 2.4) * (wide / size) ** 2));
    for (let i = 0; i < n; i++) {
        // (Evenly over it, a few rolled away past its foot, unless it is up on something.)
        const far = i % 12 === 11 && !raised ? 1 + 0.45 * chance() ** 2 : Math.sqrt((i + 0.5) / n), a = (i * 2.399963) % 6.283185 + 0.5 * chance(), x = far * R * Math.sin(a), z = far * R * Math.cos(a), [fx, fz] = place(x, z), [px, py, pz] = far < 1 ? leant(fx - x0, over(far), fz - z0) : [fx, 0, fz], y = far < 1 ? Math.max(py, land(px, pz)) : land(px, pz) + 0.2 * size, k = 0.85 + 0.3 * chance();
        if (kind === 'lumps') { kit.rock(size * k, { at: [px, y, pz], worn: look.of === 'stone' ? 0.35 : 0.8, yaw: 6.28 * chance(), ...look }); continue; }
        const lean = (far < 1 ? Math.atan(-steep(far)) : 0) + 0.5 * (chance() - 0.5), r = size * k / 2, thick = 0.13 * size;
        kit.turned([[0, 0], [r, 0], [r, thick], [0, thick]], { at: [px, y, pz], yaw: a + yaw, tilt: lean, ...look });
    }
    return { top };
}
