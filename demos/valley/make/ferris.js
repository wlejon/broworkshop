// ferris.js — a big wheel at a fair: two rims with their spokes and lamps on
// one axle, between legs on either side, and cars hung between the rims. The
// rims are the part 'round', which turns about z; each car is a part 'round
// hung N', which is taken round by it and hangs upright all the way (things.js).
import { known } from "/app/make/parts.js";

const TAU = 2 * Math.PI, LAMPS = [[1, 0.5, 0.1], [1, 0.07, 0.04], [0.08, 0.35, 1]];
/** How far out of the whole its second ring is: below the feet of who is at the top. */
const INNER = 0.7;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const on = (from, to, n) => Array.from({ length: n + 1 }, (_, i) => from + (to - from) * i / n);

/** Make the big wheel `o` with `kit`, its face to +z, the side one gets in from. Returns { hub, high, cars }. */
export function ferris(kit, o, want, say) {
    known(o, 'ferris', ['high', 'cars', 'tint', 'trim', 'tints'], say);
    const H = want.number(o.high ?? 14, "ferris's high", 8, 36), R = (H - 2.6) / 2, many = o.cars ?? Math.max(6, Math.min(16, Math.round(TAU * R / 3.6)));
    const room = Math.min(16, Math.floor(TAU * R / 2.1));
    if (!Number.isInteger(many) || many < 3 || many > 16) throw new RangeError(`ferris's cars must be a whole number from 3 to 16, not ${say(many)}`);
    const cars = Math.min(many, room), tints = o.tints ?? [[0.72, 0.08, 0.06], [0.88, 0.62, 0.12], [0.1, 0.32, 0.58], [0.16, 0.42, 0.2]];
    if (!Array.isArray(tints) || !tints.length || tints.length > 16) throw new TypeError(`ferris's tints must be a list of 1 to 16 colours, [[r, g, b], ...], not ${say(tints)}`);
    tints.forEach((t, i) => want.light(t, `ferris's tint ${i}`));
    const paint = { of: 'enamel', tint: o.tint ?? [0.86, 0.84, 0.78] }, trim = { of: 'enamel', tint: o.trim ?? [0.68, 0.08, 0.07] }, steel = { of: 'steel' }, brass = { of: 'gold' }, wood = { of: 'pine', tint: [0.5, 0.35, 0.2] };
    const deep = 0.78, side = deep + 0.42, thick = 0.1 + 0.004 * H, stride = 0.62 * R;

    // It stands level on the highest of the ground under it, its legs let into that.
    const under = [-1, 0, 1].flatMap((a) => [-1, 0, 1, 2].map((b) => kit.ground(a * stride, b * (side + 0.6)))), base = Math.max(...under) + 0.1, foot = Math.min(...under) - 0.4, deck = base + 0.3, hub = deck + 2.35 + R;
    const P = (r, a, z) => [r * Math.sin(a), hub + r * Math.cos(a), z];

    for (const s of [-1, 1]) {
        const z = s * (side + 0.1), out = s * (side + 0.9);
        for (const x of [-1, 1]) {
            kit.beam([x * stride, foot, out], [x * 0.1, hub, z], { wide: 1.7 * thick, ...paint });
            // (Its foot is in a block let into the ground there, a little of it seen.)
            const here = kit.ground(x * stride, out) + 0.16, t = clamp01((here - foot) / (hub - foot)), bx = x * stride * (1 - t) + x * 0.1 * t, bz = out + (z - out) * t;
            kit.box([0.75, 0.9, 0.75], { at: [bx, here - 0.45, bz], of: 'stone' });
        }
        for (const t of [0.3, 0.6]) { const x = stride * (1 - t), y = foot + (hub - foot) * t, q = out + (z - out) * t; kit.beam([-x, y, q], [x, y, q], { wide: thick, ...paint }); }
        const low = 0.3, high = 0.6, X = (t) => stride * (1 - t), Y = (t) => foot + (hub - foot) * t, Z = (t) => out + (z - out) * t;
        for (const x of [-1, 1]) kit.beam([x * X(low), Y(low), Z(low)], [-x * X(high), Y(high), Z(high)], { wide: 0.55 * thick, ...steel });
        // What its axle turns in, with a boss before it.
        kit.box([0.5, 0.5, 0.3], { at: [0, hub, z], ease: 0.04, ...trim });
        kit.turned([[0, 0], [0.34, 0], [0.3, 0.08], [0.14, 0.16], [0, 0.18]], { at: [0, hub, s * (side + 0.25)], tilt: s * Math.PI / 2, ...brass });
    }
    for (const x of [-1, 1]) kit.beam([x * stride * 0.7, foot + (hub - foot) * 0.3, -side - 0.65], [x * stride * 0.7, foot + (hub - foot) * 0.3, -side - 0.6], { wide: 0.1, ...steel });

    // Where one gets in: a deck under the lowest car, with steps to it and rails at its sides.
    const wide = 2.8;
    kit.box([wide, deck - foot, 2 * side + 1.5], { at: [0, (deck + foot) / 2, 0.75], of: 'stone' });
    for (let i = 0; i < 12; i++) kit.box([wide + 0.06, 0.04, (2 * side + 1.5) / 12 - 0.012], { at: [0, deck + 0.02, 0.75 - side - 0.75 + (i + 0.5) * (2 * side + 1.5) / 12], ...wood });
    // (Steps down from it to wherever the ground is.)
    for (let i = 1, z = side + 1.5; i < 24; i++, z += 0.3) {
        const y = deck - 0.19 * i, low = Math.min(kit.ground(-0.35 * wide, z + 0.15), kit.ground(0.35 * wide, z + 0.15)) - 0.15;
        if (y < low + 0.17) break;
        kit.box([wide * 0.72, y - low, 0.32], { at: [0, (y + low) / 2, z + 0.15], of: 'stone' });
    }
    for (const s of [-1, 1]) {
        const x = s * (wide / 2 - 0.05);
        for (const z of [side - 0.1, side + 1.4]) { kit.beam([x, deck, z], [x, deck + 1.05, z], { wide: 0.06, round: true, ...trim }); kit.ball(0.055, { at: [x, deck + 1.08, z], ...brass }); }
        for (const y of [0.55, 1.0]) kit.beam([x, deck + y, side - 0.1], [x, deck + y, side + 1.4], { wide: 0.04, round: true, ...brass });
    }

    kit.part('round', { at: [0, hub, 0] }, (k) => {
        const at = (r, a, z) => [r * Math.sin(a), r * Math.cos(a), z], ring = (r, z, q, look, n = 64) => k.tube(on(0, TAU * (n - 1) / n, n - 1).map((a) => at(r, a, z)), q, { closed: true, ...look });
        k.beam([0, 0, -side - 0.2], [0, 0, side + 0.2], { wide: 0.2, round: true, ...steel });
        for (const s of [-1, 1]) {
            const z = s * deep;
            ring(R, z, 0.62 * thick, paint);
            ring(INNER * R, z, 0.38 * thick, trim);
            ring(0.4 * R, z, 0.3 * thick, trim, 40);
            k.turned([[0, -0.07], [0.45, -0.07], [0.5, 0], [0.45, 0.07], [0, 0.07]], { at: [0, 0, z], tilt: Math.PI / 2, ...trim });
            for (let i = 0; i < cars; i++) {
                // (No spoke goes where a car hangs, as it would be before who sits there.)
                const a = i * TAU / cars, half = (i + 0.5) * TAU / cars;
                k.beam(at(0.3, half, z), at(R, half, z), { wide: 0.85 * thick, ...paint });
                for (const e of [-1, 1]) k.beam(at(0.4 * R, a, z), at(INNER * R, a + e * TAU / cars / 2, z), { wide: 0.3 * thick, round: true, ...paint });
            }
            const lamps = Math.min(64, cars * Math.max(3, Math.round(TAU * R / cars / 0.75)));
            for (let i = 0; i < lamps; i++) k.ball(0.05 + 0.0015 * H, { at: at(R, (i + 0.5) * TAU / lamps, z + s * (0.62 * thick + 0.03)), of: 'glow', tint: LAMPS[i % LAMPS.length] });
        }
        for (let i = 0; i < cars; i++) { const a = (i + 0.5) * TAU / cars; k.beam(at(INNER * R, a, -deep), at(INNER * R, a, deep), { wide: 0.5 * thick, round: true, ...steel }); }
    });

    // The cars: a tub with a bench across it, under an awning, hung by its middle from a rod between the rims.
    const S = 0.62, W = 0.72, D = deep - 0.17, floor = -1.9, rim = floor + 0.72;
    for (let i = 0; i < cars; i++) {
        const a = i * TAU / cars, tint = { of: 'enamel', tint: tints[i % tints.length] };
        kit.part(`round hung ${i + 1}`, { at: P(R, a, 0) }, (k) => {
            k.beam([0, 0, -deep - 0.03], [0, 0, deep + 0.03], { wide: 0.07, round: true, ...steel });
            const tub = [[0.62, 0], [0.8, 0.08], [0.94, 0.3], [1, 0.62], [1.04, 0.74]], round = on(0, 1, 24).map((u) => { const b = u * TAU, p = (v) => Math.sign(v) * Math.abs(v) ** 0.55; return [p(Math.sin(b)), p(Math.cos(b))]; });
            k.sheet(tub.map(([q, y]) => round.map(([x, z]) => [x * W * q, floor + y, z * D * q])), { ...tint, thick: 0.03, smooth: false });
            k.box([1.5 * W, 0.04, 1.5 * D], { at: [0, floor + 0.06, 0], ...wood });
            k.tube(round.slice(0, -1).map(([x, z]) => [x * W * 1.04, rim + 0.02, z * D * 1.04]), 0.028, { closed: true, ...brass });
            k.tube(round.slice(0, -1).map(([x, z]) => [x * W * 0.985, floor + 0.4, z * D * 0.985]), 0.016, { closed: true, ...brass });
            k.box([0.42, 0.08, 1.45 * D], { at: [-0.3 * W, floor + 0.46, 0], ease: 0.03, of: 'leather', tint: [0.3, 0.12, 0.07] });
            k.box([0.07, 0.4, 1.45 * D], { at: [-0.72 * W, floor + 0.68, 0], roll: 0.12, ease: 0.03, of: 'leather', tint: [0.3, 0.12, 0.07] });
            k.box([0.34, 0.4, 1.3 * D], { at: [-0.33 * W, floor + 0.24, 0], ...wood });
            // (One sits in it facing along the wheel, and it is held at one's sides, by the rims: nothing is before one's eyes.)
            for (const s of [-1, 1]) k.tube([[0, rim, s * D * 1.02], [0, -0.55, s * D], [0, -0.16, s * 0.6 * D], [0, 0, 0]], 0.028, steel);
            const gores = 12;
            for (let g = 0; g < gores; g++) { const b = (u) => (g + u) * TAU / gores, q = (u, r, y) => [1.16 * W * r * Math.sin(b(u)), y, D * r * Math.cos(b(u))]; k.sheet([[0.04, -0.04], [0.5, -0.12], [1, -0.24], [1.02, -0.34]].map(([r, y]) => [0, 0.5, 1].map((u) => q(u, r, y - (r > 1 ? 0.06 * Math.sin(Math.PI * u) : 0)))), { of: 'cloth', tint: g % 2 ? [0.9, 0.87, 0.78] : tints[i % tints.length], thick: 0.008, smooth: false }); }
            k.beam([0, 0, 0], [0, -0.26, 0], { wide: 0.014, round: true, ...steel });
            k.ball(0.045, { at: [0, -0.29, 0], of: 'glow', tint: LAMPS[0] });
        });
        const [x, y, z] = P(R, a, 0);
        kit.spot(`car ${i + 1}`, [x - 0.22 * W, y + floor + 0.06, z], { yaw: Math.PI / 2, seat: 0.44, part: `round hung ${i + 1}` });
    }
    for (const [x, y, z] of [[0, hub, side + 0.9], [0, hub, -side - 0.9]]) kit.light({ at: [x, y, z], color: [1, 0.75, 0.45], bright: 1.6, reach: 1.5 * R });
    kit.light({ at: [0, deck + 2.2, side + 1.2], color: [1, 0.8, 0.55], bright: 0.9, reach: 7 });
    return { hub, high: hub + R, cars };
}
