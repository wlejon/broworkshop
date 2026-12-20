// cart.js — a cart or a wagon from its proportions, put together of the kit's
// own pieces (kit.js): its wheels are parts that turn as it goes, and it has a
// place for who drives it, one for what it carries, and one where it is hitched.
import { LOADS, load } from "/app/make/load.js";

const KNOWN = ['long', 'wide', 'wheel', 'wheels', 'sides', 'hood', 'shafts', 'seat', 'load', 'lamp', 'of', 'tint', 'trim', 'hoodTint'];

/**
 * Make the cart `o` with `kit`, its front at +z and level on the ground at its
 * middle. Its wheels are the parts 'wheel 1'...; its places 'driver', 'seat 1',
 * 'bed' and 'hitch'. Returns { bed, hitch }: how high its floor is, and how far before it it is hitched.
 */
export function cart(kit, o, want, say) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`cart: give its proportions in an object, not ${say(o)}`);
    for (const k of Object.keys(o)) if (!KNOWN.includes(k)) throw new TypeError(`cart has no option ${k}; it has ${KNOWN.join(', ')}`);
    const four = (o.wheels ?? 2) === 4, long = want.number(o.long ?? (four ? 3 : 1.9), "cart's long", 0.5, 8), wide = want.number(o.wide ?? 1.35, "cart's wide", 0.4, 4), r = want.number(o.wheel ?? 0.6, "cart's wheel", 0.12, 1.6), sides = want.number(o.sides ?? 0.4, "cart's sides", 0, 2);
    const of = o.of ?? 'oak', wood = { of, tint: o.tint ?? [0.42, 0.29, 0.18] }, trim = { of, tint: o.trim ?? o.tint ?? [0.34, 0.2, 0.12] }, bed = r * 1.12 + 0.06, x = wide / 2 + 0.1, rows = four ? [-0.32 * long, 0.32 * long] : [0], hitch = long / 2 + (o.shafts === false ? 0.2 : 1.55);

    // Its wheels: a rim with its tyre, spokes and a hub, about its own middle.
    let n = 0;
    for (const z of rows) {
        kit.tube([[-x, r, z], [x, r, z]], 0.045 * Math.sqrt(r / 0.6), { of: 'iron' });
        for (const side of [-x, x]) kit.part(`wheel ${++n}`, { at: [side, r, z] }, (k) => {
            const ring = (q, at = 0) => Array.from({ length: 24 }, (_, i) => [at, q * Math.cos(i * Math.PI / 12), q * Math.sin(i * Math.PI / 12)]), t = 0.075 * r;
            k.tube(ring(r - 1.2 * t), t, { closed: true, ...trim });
            k.tube(ring(r - 0.35 * t), 0.4 * t, { closed: true, of: 'iron' });
            for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5; k.beam([0, 0.1 * r * Math.cos(a), 0.1 * r * Math.sin(a)], [0, (r - 1.4 * t) * Math.cos(a), (r - 1.4 * t) * Math.sin(a)], { wide: 0.075 * r, round: true, ...trim }); }
            k.tube([[-0.14 * r, 0, 0], [0.14 * r, 0, 0]], 0.17 * r, { ...trim });
            k.tube([[-0.19 * r, 0, 0], [0.19 * r, 0, 0]], 0.08 * r, { of: 'iron' });
        });
    }

    // Its bed on two sills, boards across, and its sides.
    for (const s of [-1, 1]) kit.beam([s * wide * 0.36, bed - 0.07, -long / 2], [s * wide * 0.36, bed - 0.07, long / 2], { wide: 0.09, thick: 0.1, ...wood });
    for (const z of rows) kit.beam([-wide * 0.45, r + 0.06, z], [wide * 0.45, r + 0.06, z], { wide: 0.12, thick: Math.max(0.05, bed - r - 0.16), ...wood });
    const boards = Math.round(long / 0.2), each = long / boards;
    for (let i = 0; i < boards; i++) kit.box([wide, 0.035, each - 0.008], { at: [0, bed, -long / 2 + (i + 0.5) * each], ...wood });
    if (sides > 0.05) {
        const rails = Math.max(1, Math.round(sides / 0.19)), high = sides / rails;
        for (let i = 0; i < rails; i++) {
            const y = bed + 0.03 + (i + 0.5) * high;
            for (const s of [-1, 1]) kit.box([0.03, high - 0.02, long], { at: [s * (wide / 2 - 0.015), y, 0], ...wood });
            for (const s of [-1, 1]) kit.box([wide - 0.06, high - 0.02, 0.03], { at: [0, y, s * (long / 2 - 0.015)], ...wood });
        }
        for (const s of [-1, 1]) for (const z of [-0.46, 0, 0.46]) kit.beam([s * (wide / 2 + 0.02), bed - 0.1, z * long], [s * (wide / 2 + 0.02), bed + sides + 0.05, z * long], { wide: 0.05, ...trim });
    }

    // The driver's bench, over its front.
    const bench = bed + Math.max(0.38, sides * 0.95), zb = long / 2 - 0.24;
    if (o.seat !== false) {
        kit.box([wide * 0.96, 0.045, 0.34], { at: [0, bench, zb], ...trim });
        for (const s of [-1, 1]) kit.box([0.04, bench - bed, 0.28], { at: [s * wide * 0.4, (bench + bed) / 2, zb], ...wood });
        kit.box([wide * 0.96, 0.2, 0.03], { at: [0, bench + 0.2, zb - 0.19], tilt: -0.12, ...trim });
    }
    if (o.shafts !== false) {
        for (const s of [-1, 1]) kit.tube([[s * wide * 0.36, bed - 0.07, long / 2 - 0.3], [s * Math.min(0.42, wide * 0.36), bed, long / 2 + 0.5], [s * Math.min(0.42, wide * 0.36), bed + 0.12, hitch + 0.75]], 0.032, { ...wood });
        kit.tube([[-0.42, bed + 0.02, long / 2 + 0.35], [0.42, bed + 0.02, long / 2 + 0.35]], 0.03, { ...wood });
    }
    if (o.hood) {
        // (Bows of ash with canvas drawn over them, open before and behind.)
        const top = bed + 1.75, back = -long / 2 + 0.02, front = four ? long / 2 - 0.45 : long / 2 - 0.5, bow = (z, out = 0) => Array.from({ length: 13 }, (_, i) => { const a = Math.PI * i / 12; return [-(wide / 2 + out) * Math.cos(a), bed + sides + (top - bed - sides + out) * Math.sin(a) ** 0.8, z]; }), count = Math.max(3, Math.round((front - back) / 0.6) + 1);
        const at = (i) => back + (front - back) * i / (count - 1);
        for (let i = 0; i < count; i++) kit.tube(bow(at(i)), 0.018, { of: 'oak' });
        kit.sheet(Array.from({ length: count * 2 - 1 }, (_, i) => bow(at(i / 2), i % 2 ? 0.005 : 0.026)), { of: 'cloth', tint: o.hoodTint ?? [0.82, 0.76, 0.62], thick: 0.012 });
    }
    if (o.load) {
        if (!LOADS.includes(o.load)) throw new TypeError(`cart's load must be ${LOADS.map((l) => `'${l}'`).join(', ')}, not ${say(o.load)}`);
        // (Behind who drives it.)
        const from = -long / 2 + 0.05, to = o.seat === false ? long / 2 - 0.05 : zb - 0.26;
        if (to - from < 0.3) throw new RangeError(`the cart is too short to carry anything behind its bench: make it longer than ${long.toFixed(1)}, or say seat: false`);
        load(kit, o.load, { at: [0, bed + 0.02, (from + to) / 2], wide: wide - 0.1, long: to - from, sides });
    }
    if (o.lamp) {
        // (From an iron at its tail, on its right.)
        const at = -long / 2 - 0.02, lx = -wide / 2 + 0.06, up = bed + Math.max(sides, 0.2) + 0.62;
        kit.tube([[lx, bed - 0.05, at], [lx, up - 0.12, at], [lx, up, at - 0.08], [lx, up, at - 0.24]], 0.014, { of: 'iron' });
        kit.lantern({ on: 'hang', at: [lx, up - 0.012, at - 0.22], size: 0.3, reach: 8 });
    }
    if (o.seat !== false) kit.spot('driver', [0, bench - 0.42, zb], { seat: 0.44 });
    kit.spot('bed', [0, bed + 0.02, -0.12 * long]);
    kit.spot('hitch', [0, bed, hitch]);
    return { bed, hitch };
}
