// rails.js — the rails a train runs on (world/track.js has their curve and how
// high they lie): sleepers and two rails, laid on the ground where it goes
// gently, on a bank of ballast where they stand a little over it, and on a
// timber trestle where they stand high, over a hollow or the stream.
import { known } from "/app/make/parts.js";
import { alongAt, curveOf, levelOf } from "/app/world/track.js";

/** m between the rails, as a rule. */
export const GAUGE = 1.1;
/** m over the ground from which there is a bank under them, and from which a trestle; m from one of its frames to the next. */
const BANKED = 0.12, RAISED = 0.8, BAY = 2.6;
/** The sides of a sleeper and of the timbers that carry them, m. */
const SLEEPER = 0.13, BEARER = 0.24;
/** The grass down the sides of a bank. */
const TURF = { of: 'turf', hair: 0.16, tint: [0.3, 0.38, 0.11] };

/**
 * Lay rails with `kit` along `line`, [x, z] points, all round if it ends where
 * it began; or in a ring `wide` by `deep`. They climb `grade` m in one at the
 * most, if that stands them nowhere more than 8 m over the ground. Where they
 * end there is a buffer stop, unless `stops` is false. Returns
 * { long, track: { line, high } }.
 */
export function rails(kit, o, want, say) {
    known(o, 'rails', ['line', 'wide', 'deep', 'gauge', 'grade', 'tint', 'stops'], say);
    const wide = want.number(o.wide ?? 34, "rails' wide", 12, 110) / 2, deep = want.number(o.deep ?? 24, "rails' deep", 12, 110) / 2, grade = want.number(o.grade ?? 0.05, "rails' grade", 0, 0.4);
    const line = o.line ?? Array.from({ length: 17 }, (_, i) => { const a = 2 * Math.PI * (i % 16) / 16, p = (v) => Math.sign(v) * Math.abs(v) ** 0.8; return [Math.round(wide * p(Math.cos(a)) * 100) / 100, Math.round(deep * p(Math.sin(a)) * 100) / 100]; });
    if (!Array.isArray(line) || line.length < 2 || line.length > 60) throw new TypeError(`rails: their line must be 2 to 60 points [x, z] on the ground, not ${say(line)}`);
    const at = line.map((p, i) => { if (!Array.isArray(p) || p.length < 2) throw new TypeError(`rails' point ${i} must be [x, z], not ${say(p)}`); return [want.number(p[0], `rails' point ${i}'s x`, -60, 60), want.number(p.at(-1), `rails' point ${i}'s z`, -60, 60)]; });
    const gauge = want.number(o.gauge ?? GAUGE, "rails' gauge", 0.5, 2), half = gauge / 2 + 0.26, curve = curveOf(at), { pts, long, ring } = curve, n = pts.length - 1;
    if (long < 2) throw new RangeError(`rails: they are ${say(long)} m long; lay 2 m at least`);
    const high = levelOf(curve, (x, z) => kit.ground(x, z), { half, least: kit.water + 0.5, grade: Math.max(0.005, grade) }).map((y) => Math.round(y * 1000) / 1000), track = { ...curve, high };
    const wood = { of: 'oak', tint: o.tint ?? [0.2, 0.14, 0.09] };

    /** Where they are at `s` m along: their middle, how high they lie there, and across(q, y): q m to one side of that, y over it. */
    const place = (s) => {
        const [x, z, y] = alongAt(track, s), [a, b] = [alongAt(track, ring ? s - 0.4 : Math.max(0, s - 0.4)), alongAt(track, ring ? s + 0.4 : Math.min(long, s + 0.4))], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
        const side = (q) => [x + q * dz, z - q * dx];
        // (Over the lowest of the ground under them: on the side of a hill a bank would run far down it.)
        return { y, side, over: y - Math.min(...[-half, 0, half].map((q) => kit.ground(...side(q)))), across: (q, up) => { const [u, v] = side(q); return [u, y + up, v]; } };
    };
    const places = pts.map((_, i) => place(curve.run[i])), many = Math.max(2, Math.min(520, Math.round(long / 0.62)));
    for (let i = 0; i < many; i++) { const { across } = place((i + 0.5) * long / many); kit.beam(across(-half, -0.025), across(half, -0.025), { wide: 0.2, thick: SLEEPER, ...wood }); }

    /** A skin over the places from `a` to `b`, in lengths of a few metres: `rows` gives its points at one place. */
    const skin = (a, b, rows, look) => {
        for (let i = a; i < b; i += 40) {
            const part = places.slice(i, Math.min(b, i + 40) + 1).map(rows);
            if (part.length > 1) kit.sheet(part[0].map((_, r) => part.map((p) => p[r])), look);
        }
    };
    // Each rail, its foot broader than its head: its two sides and its top, in one skin.
    for (const s of [-1, 1]) skin(0, n, ({ across }) => [[-0.05, 0.035], [-0.015, 0.05], [-0.022, 0.1], [0.022, 0.1], [0.015, 0.05], [0.05, 0.035]].map(([q, up]) => across(s * gauge / 2 + q, up)), { of: 'steel', tint: [0.42, 0.38, 0.35], thick: 0.004, smooth: false });

    // The bank: stone under the sleepers, and at each side grass down to the ground.
    const bank = places.map(({ over }) => over > BANKED && over < RAISED + 0.15), foot = (p, s) => {
        let q = half + 0.12;
        for (let k = 0; k < 4; k++) { const [x, z] = p.side(s * q); q = half + 0.12 + 1.3 * Math.max(0, p.y - kit.ground(x, z)); }
        const [x, z] = p.side(s * q); return [x, kit.ground(x, z) - 0.12, z];
    };
    for (let i = 0; i <= n; i++) {
        if (!bank[i]) continue;
        let to = i;
        while (to < n && bank[to + 1]) to++;
        const a = Math.max(0, i - 1), b = Math.min(n, to + 1);
        skin(a, b, (p) => [p.across(-half - 0.14, -0.1), p.across(-half + 0.04, -0.03), p.across(half - 0.04, -0.03), p.across(half + 0.14, -0.1)], { of: 'stone', tint: [0.3, 0.28, 0.25], thick: 0.02, smooth: false });
        for (const s of [-1, 1]) skin(a, b, (p) => (s > 0 ? [p.across(half + 0.1, -0.1), foot(p, 1)] : [foot(p, -1), p.across(-half - 0.1, -0.1)]), { ...TURF, thick: 0.02, smooth: false });
        i = to;
    }

    // The trestle: a frame of posts every few metres, braced across, and bearers under the rails from each to the next.
    const bays = Math.max(1, Math.round(long / BAY)), frames = Array.from({ length: ring ? bays : bays + 1 }, (_, i) => place(i * long / bays)), top = -0.09 - BEARER, timber = { wide: 0.22, thick: 0.22, ...wood };
    for (const [i, p] of frames.entries()) {
        const next = frames[ring ? (i + 1) % bays : i + 1];
        if (next && Math.max(p.over, next.over) > RAISED) for (const s of [-1, 1]) kit.beam(p.across(s * gauge / 2, top + BEARER / 2), next.across(s * gauge / 2, top + BEARER / 2), { wide: 0.2, thick: BEARER, ...wood });
        if (p.over < RAISED) continue;
        kit.beam(p.across(-half - 0.2, top - 0.12), p.across(half + 0.2, top - 0.12), { wide: 0.24, thick: 0.24, ...wood });
        // (Its outer posts lean out as they go down.)
        const post = (s, up) => p.across(s * (half - (up - top) / 7), up), low = (s) => { let up = top; for (let k = 0; k < 4; k++) { const [x, , z] = post(s, up); up = kit.ground(x, z) - p.y; } return up; }, feet = [-1, 1].map(low);
        // (On a hillside its upper side may lie on the ground, and want no post.)
        for (const [k, s] of [-1, 1].entries()) if (feet[k] < top - 0.1) kit.beam(post(s, top - 0.2), post(s, feet[k] - 0.5), timber);
        const least = Math.max(...feet);
        if (p.over > 3) kit.beam(p.across(0, top - 0.2), p.across(0, Math.min(...feet) - 0.5), timber);
        for (let up = top - 0.3, floors = Math.max(1, Math.round((top - 0.5 - least) / 2.4)), high = (up - least - 0.2) / floors, k = 0; k < floors && high > 0.5; k++) {
            const a = up - k * high, b = a - high;
            for (const s of [-1, 1]) { const [x, y, z] = post(s, a), [u, v, w] = post(-s, b), d = s * 0.14, [ox, oz] = [p.side(1)[1] - p.side(0)[1], p.side(0)[0] - p.side(1)[0]]; kit.beam([x + d * ox, y, z + d * oz], [u + d * ox, v, w + d * oz], { wide: 0.16, thick: 0.07, ...wood }); }
            if (k) kit.beam(post(-1.08, a), post(1.08, a), { wide: 0.16, thick: 0.16, ...wood });
        }
    }
    // Where they end: the bank let down to the ground beyond, and a stop of timber whose buffers meet a train's.
    for (const [p, w, banked] of ring ? [] : [[places[0], -1, bank[0]], [places[n], 1, bank[n]]]) {
        const [[ax, az], [bx, bz]] = [p.side(0), p.side(1)], on = (q, f) => { const [x, z] = p.side(q); return [x - w * f * (bz - az), z + w * f * (bx - ax)]; }, is = (q, up, f) => { const [x, z] = on(q, f); return [x, p.y + up, z]; }, low = (q, f) => { const [x, z] = on(q, f); return [x, kit.ground(x, z) - 0.12, z]; };
        if (banked) {
            const far = 0.9 + 1.4 * p.over, rows = [[foot(p, -1), is(-half - 0.12, -0.1, 0), is(half + 0.12, -0.1, 0), foot(p, 1)], [foot(p, -1), is(-half - 0.12, -0.1, 0.75), is(half + 0.12, -0.1, 0.75), foot(p, 1)], [foot(p, -1), low(-half, far), low(half, far), foot(p, 1)]];
            kit.sheet(rows, { ...TURF, thick: 0.02, smooth: false });
        }
        if (o.stops === false) continue;
        for (const s of [-1, 1]) {
            const x = s * 0.5;
            kit.beam(low(x, 0.5).map((v, i) => v - (i === 1 ? 0.3 : 0)), is(x, 1.12, 0.5), { wide: 0.2, thick: 0.2, ...wood });
            kit.beam(low(x, 1.5).map((v, i) => v - (i === 1 ? 0.2 : 0)), is(x, 0.72, 0.56), { wide: 0.16, thick: 0.16, ...wood });
            for (const [r, a, b] of [[0.07, 0.36, 0.14], [0.14, 0.15, 0.1]]) kit.beam(is(x, 0.75, a), is(x, 0.75, b), { wide: 2 * r, round: true, of: 'iron' });
        }
        kit.beam(is(-half - 0.25, 0.75, 0.36), is(half + 0.25, 0.75, 0.36), { wide: 0.12, thick: 0.34, of: 'enamel', tint: [0.6, 0.06, 0.04] });
        kit.beam(is(-half - 0.26, 0.75, 0.33), is(half + 0.26, 0.75, 0.33), { wide: 0.09, thick: 0.1, of: 'enamel', tint: [0.85, 0.83, 0.78] });
    }
    return { long: Math.round(long * 10) / 10, track: { line: at, high } };
}
