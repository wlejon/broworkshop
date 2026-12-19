// bridge.js — a bridge over the stream from a few words about it, put together
// of the kit's own pieces (kit.js): it finds both banks along its own x, opens
// as many arches as the water needs, and comes down to the ground at each end
// as steeply as one likes to walk. Of stone it is arched; of timber it stands
// on posts.
const LAID = ['stone', 'sandstone', 'slate'];
const KNOWN = ['at', 'yaw', 'wide', 'clear', 'arches', 'long', 'of', 'tint', 'parapet'];

/**
 * Make the bridge `o` with `kit`; `water` is the stream's height as the thing
 * has it. Returns { crown, from, to, deck(x), rail(x), edge }: how high its
 * way is at the top, where it begins and ends (x), how high the way and the
 * top of its parapets are at x, and how far from its middle (z) those are.
 */
export function bridge(kit, o, want, say) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`bridge: give what is wanted of it in an object, not ${say(o)}`);
    for (const k of Object.keys(o)) if (!KNOWN.includes(k)) throw new TypeError(`bridge has no option ${k}; it has ${KNOWN.join(', ')}`);
    const of = want.of(o.of, 'bridge', 'stone'), laid = LAID.includes(of), wide = want.number(o.wide ?? 2.4, "bridge's wide", 1, 8), rail = want.number(o.parapet ?? (laid ? 0.75 : 0.95), "bridge's parapet", 0, 2);
    const at = o.at ?? [0, 0], ax = want.number(at[0], "bridge's at x"), az = want.number(at.at(-1), "bridge's at z"), yaw = want.number(o.yaw ?? 0, "bridge's yaw", -100, 100), cos = Math.cos(yaw), sin = Math.sin(yaw);
    const P = (x, y, z) => [ax + x * cos + z * sin, y, az + z * cos - x * sin], where = { at: P(0, 0, 0), yaw, of, ...(o.tint ? { tint: o.tint } : {}) }, water = kit.water;
    const g = (x, z = 0) => { const p = P(x, 0, z); return kit.ground(p[0], p[2]); }, least = (x) => Math.min(...[-0.5, 0, 0.5].map((k) => g(x, k * wide))), most = (x) => Math.max(...[-0.5, 0, 0.5].map((k) => g(x, k * wide)));

    // The water's edges, the nearest water to its middle.
    const wet = (x) => least(x) < water - 0.02;
    let mid = null;
    for (let d = 0; d < 12 && mid === null; d += 0.2) mid = wet(d) ? d : wet(-d) ? -d : null;
    if (mid === null) throw new RangeError('bridge: there is no water under it. Put it in the middle of the stream, its own x across');
    let left = mid, right = mid;
    while (wet(left) && mid - left < 25) left -= 0.1;
    while (wet(right) && right - mid < 25) right += 0.1;
    if (right - left > 24) throw new RangeError('bridge: there is water under it from end to end. Its own x goes across the stream, which runs about north to south: turn it');
    mid = (left + right) / 2;

    // (Of more arches than the water needs, the rest stand on its banks.)
    const over = right - left + 0.7, arches = Math.round(want.number(o.arches ?? Math.max(1, Math.round(over / 7.5)), "bridge's arches", 1, 9)), open = arches > 1 ? Math.max(over, arches * 4.4) : over, pier = arches > 1 ? Math.max(0.7, open / arches * 0.16) : 0, span = (open - pier * (arches - 1)) / arches, ring = Math.min(0.42, 0.2 + span * 0.025);
    // How much room there is under it, and so how high its way is in the middle.
    const spring = water + 0.12, clear = want.number(o.clear ?? (arches > 1 ? 2.4 : Math.min(2.4, Math.max(1.3, span * 0.27))), "bridge's clear", 0.5, 12), rise = Math.max(0.3, Math.min(clear - 0.12, span * 0.75)), top = laid ? ring + 0.2 : 0.35;
    const crown = Math.max(water + clear + top, most(left - 0.5) + 0.35, most(right + 0.5) + 0.35);
    if (laid) { left = Math.min(left, mid - open / 2 + 0.35); right = Math.max(right, mid + open / 2 - 0.35); }
    const end = (edge, way) => { let x = edge + way * 0.9; while (most(x) + 0.05 < crown - 0.15 * Math.abs(x - mid) && Math.abs(x - edge) < 14) x += way * 0.1; return x; };
    const long = o.long === undefined ? 0 : want.number(o.long, "bridge's long", 2, 60), from = Math.min(end(left, -1), mid - long / 2), to = Math.max(end(right, 1), mid + long / 2);
    const deck = (x) => { const e = x < mid ? from : to, s = Math.min(1, Math.abs((x - mid) / (e - mid))), foot = most(e) + 0.05; return Math.max(foot + (crown - foot) * (1 - s * s), most(x) + 0.05); };
    const n = Math.max(12, Math.round((to - from) / 0.6)), along = (a, b, m = n) => Array.from({ length: m + 1 }, (_, i) => a + (b - a) * i / m), line = along(from, to).map((x) => [x, deck(x)]);
    const edge = wide / 2 - (laid ? 0.16 : 0.06), side = (z, more = {}) => ({ ...where, at: P(0, 0, z), ...more });

    if (laid) {
        const under = [], rings = [];
        let x = from;
        const floor = (a, b) => { for (const v of along(a, b, Math.max(1, Math.ceil((b - a) / 0.8)))) under.push([v, least(v) - 0.45]); };
        for (let i = 0; i < arches; i++) {
            const l = mid - open / 2 + i * (span + pier), r = l + span;
            floor(x, l);
            for (const [u, v] of kit.curve(span, rise)) under.push([l + span / 2 + u, spring + v]);
            x = r;
            rings.push(l + span / 2);
        }
        floor(x, to);
        kit.wall([...under, ...[...line].reverse().map(([a, b]) => [a, b - 0.1])], side(0, { thick: wide, course: 0.24 }));
        for (const c of rings) kit.arch({ span, rise, ring, deep: wide + 0.1, of, at: P(c, spring, 0), yaw, ...(o.tint ? { tint: o.tint } : {}) });
        // (What stands in the stream is pointed against it, on both sides.)
        for (let i = 1; i < arches; i++) {
            const c = mid - open / 2 + i * (span + pier) - pier / 2, low = least(c) - 0.4;
            for (const s of [-1, 1]) kit.box([pier * 0.72, spring + rise * 0.5 - low, pier * 0.72], { at: P(c, (low + spring + rise * 0.5) / 2, s * wide / 2), yaw: yaw + Math.PI / 4, of, ease: 0.03 });
        }
        kit.paving(line, side(0, { wide: wide - (rail ? 0.6 : 0), size: 0.26 }));
        if (rail) for (const s of [-1, 1]) {
            const a = from + 0.35, b = to - 0.35, up = along(a, b).map((v) => [v, deck(v)]);
            kit.wall([...up.map(([v, y]) => [v, y - 0.14]), ...[...up].reverse().map(([v, y]) => [v, y + rail - 0.1])], side(s * edge, { thick: 0.3, course: 0.2 }));
            kit.paving(up.map(([v, y]) => [v, y + rail]), side(s * edge, { wide: 0.42, size: 0.5, thick: 0.13 }));
            for (const v of [from + 0.22, to - 0.22]) {
                const low = least(v) - 0.35, high = deck(v) + rail + 0.14;
                kit.box([0.46, high - low, 0.46], { ...where, at: P(v, (low + high) / 2, s * edge), ease: 0.025 });
                kit.box([0.56, 0.1, 0.56], { ...where, at: P(v, high + 0.05, s * edge), ease: 0.03 });
            }
        }
    } else {
        const posts = Math.max(2, Math.round((to - from - 1) / 2.3)), spots = along(from + 0.5, to - 0.5, posts);
        for (const s of [-1, 1]) {
            kit.plate([...line.map(([a, b]) => [a, b - 0.06]), ...[...line].reverse().map(([a, b]) => [a, b - 0.32])].reverse(), side(s * (edge - 0.12), { thick: 0.16 }));
            for (const v of spots) { const p = P(v, 0, s * edge), low = kit.ground(p[0], p[2]) - 0.5; kit.beam([p[0], low, p[2]], [p[0], deck(v) + rail, p[2]], { of, wide: 0.16 }); }
            if (rail) for (const h of [rail, rail * 0.52]) for (let i = 0; i < posts; i++) kit.beam(P(spots[i], deck(spots[i]) + h - 0.06, s * edge), P(spots[i + 1], deck(spots[i + 1]) + h - 0.06, s * edge), { of, wide: h === rail ? 0.14 : 0.09, thick: h === rail ? 0.08 : 0.06 });
        }
        for (const v of spots) kit.beam(P(v, deck(v) - 0.36, -wide / 2 - 0.1), P(v, deck(v) - 0.36, wide / 2 + 0.1), { of, wide: 0.14 });
        // (The planks lie on a way that one can walk: paving is what is known as one.)
        kit.paving(line, side(0, { wide: wide - 0.1, size: 0.3, thick: 0.05, plank: true }));
    }
    return { crown, from, to, deck, rail: (x) => deck(x) + rail, edge };
}
