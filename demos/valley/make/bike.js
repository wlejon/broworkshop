// bike.js — what goes on two wheels: a motorcycle about its engine, and a
// bicycle. Its fork is the part 'fork', which turns in its head with the wheel
// in it; it leans into a bend by itself (world/wheels.js).
import { known } from "/app/make/parts.js";
import { numbersOf, sizeOf } from "/app/make/engine.js";

const KNOWN = ['style', 'long', 'wheel', 'tint', 'trim', 'seat', 'engine', 'gears'];
/**
 * Each style: long, m; wheel, its radius; broad, a tyre; rake, how far the fork leans back; sit, how high one sits;
 * bars [how high over the head, how wide, how far back]; and what it runs on.
 */
export const STYLES = {
    roadster: { long: 2.1, wheel: 0.32, broad: 0.11, rake: 0.42, sit: 0.78, bars: [0.12, 0.72, 0.2], engine: { cylinders: 2, layout: 'flat', litres: 0.8, muffled: 0.4 } },
    chopper: { long: 2.55, wheel: 0.34, broad: 0.13, rake: 0.72, sit: 0.66, bars: [0.36, 0.8, 0.36], engine: { cylinders: 2, layout: 'vee', litres: 1.4, redline: 5200, idle: 760, muffled: 0.15 } },
    racer: { long: 2, wheel: 0.31, broad: 0.15, rake: 0.36, sit: 0.82, bars: [-0.06, 0.6, 0.1], engine: { cylinders: 4, layout: 'line', litres: 1, redline: 12500, muffled: 0.25 } },
    bicycle: { long: 1.75, wheel: 0.34, broad: 0.03, rake: 0.32, sit: 0.92, bars: [0.1, 0.56, 0.12], engine: null },
};
export const BIKES = Object.keys(STYLES);
const SIDE = Math.PI / 2, TURN = 2 * Math.PI;

/** Make the bike `o` with `kit`, its front at +z. Its place is 'driver', and a motorcycle's 'seat 1' behind it. Returns { sit }: how high one sits. */
export function bike(kit, o, want, say) {
    known(o, 'bike', KNOWN, say);
    const name = o.style ?? 'roadster', S = Object.hasOwn(STYLES, name) ? STYLES[name] : null;
    if (!S) throw new TypeError(`bike: there is no style ${say(name)}; there are ${BIKES.join(', ')}`);
    const legs = !S.engine, L = want.number(o.long ?? S.long, "bike's long", 1.2, 4), k = L / S.long, r = want.number(o.wheel ?? S.wheel * k, "bike's wheel", 0.15, 0.7), broad = S.broad * k, zr = -L / 2 + r, zf = L / 2 - r, sit = S.sit * k;
    if (legs && o.engine) throw new TypeError('bike: a bicycle has no engine; take a roadster, a chopper or a racer');
    const paint = { of: 'enamel', tint: o.tint ?? { roadster: [0.05, 0.07, 0.1], chopper: [0.5, 0.05, 0.06], racer: [0.75, 0.08, 0.05], bicycle: [0.08, 0.28, 0.24] }[name] }, steel = { of: 'steel', ...(o.trim ? { tint: o.trim } : {}) }, black = { of: 'rubber' }, hide = { of: 'leather', tint: o.seat ?? [0.13, 0.08, 0.05] }, tube = (legs ? 0.016 : 0.021) * k;
    for (const z of [zr, zf]) kit.wheel({ at: [0, r, z], r, broad, kind: 'wire', ...(o.trim ? { tint: o.trim } : {}) });

    // The head its fork turns in, over and behind the front wheel.
    const top = [0, 2.35 * r + (legs ? 0.2 * k : 0.06 * k), 0], slope = Math.tan(S.rake), zh = zf - slope * (top[1] - r), head = (t) => [0, top[1] - t * 0.16 * k, zh + slope * t * 0.16 * k], apart = broad / 2 + 0.028 * k;
    kit.tube([head(0), head(1)], 1.7 * tube, paint);
    kit.part('fork', { at: [0, 0, zh] }, (p) => {
        const P = (x, y, z) => [x, y, z - zh], on = (y) => zh + slope * (top[1] - y), [up, wide, back] = S.bars, yt = top[1] + 0.05 * k, yb = top[1] - 0.2 * k, bars = yt + up * k;
        for (const s of [-1, 1]) {
            if (legs) p.tube([P(s * 0.02, yb, on(yb)), P(s * apart, yb - 0.07, on(yb - 0.07)), P(s * apart, r + 0.12, on(r + 0.12)), P(s * apart, r, zf)], [tube, 0.9 * tube, 0.7 * tube, 0.55 * tube], paint);
            else { p.tube([P(s * apart, yt, on(yt)), P(s * apart, 1.35 * r, on(1.35 * r))], 1.05 * tube, steel); p.tube([P(s * apart, 1.45 * r, on(1.45 * r)), P(s * apart, r - 0.02, zf)], 1.45 * tube, black); }
            // Its bars, its grips and levers.
            const end = [s * wide * k / 2, bars, zh - back * k];
            p.tube([P(0, yt, on(yt)), P(s * 0.07 * k, yt + 0.3 * up * k, on(yt) - 0.01), P(s * 0.3 * wide * k, bars, zh - 0.25 * back * k), P(...end)], 0.6 * tube + 0.002, steel);
            p.tube([P(s * (wide / 2 - 0.12) * k, bars, zh - 0.72 * back * k), P(s * (wide / 2 + 0.01) * k, bars, zh - 1.03 * back * k)], 0.017, black);
            p.tube([P(s * (wide / 2 - 0.13) * k, bars - 0.005, zh - 0.6 * back * k), P(s * (wide / 2 - 0.02) * k, bars - 0.015, zh - 0.75 * back * k)], 0.005, steel);
            if (!legs && name !== 'racer') { p.tube([P(s * 0.36 * wide * k, bars, zh - 0.5 * back * k), P(s * 0.42 * wide * k, bars + 0.15, zh - 0.4 * back * k)], 0.005, steel); p.turned([[0, 0], [0.05, 0], [0.055, 0.008], [0.02, 0.03], [0, 0.03]], { at: P(s * 0.42 * wide * k, bars + 0.17, zh - 0.4 * back * k), tilt: SIDE, ...steel }); }
        }
        for (const y of legs ? [yb] : [yt, yb]) p.box([2 * apart + 0.04, 0.035, 0.06], { at: P(0, y, on(y)), ease: 0.01, ...(legs ? paint : steel) });
        p.tube([P(0, yb, on(yb)), P(0, yt, on(yt))], 1.1 * tube, steel);
        guard(p, zf - zh, legs ? [-0.35, 2.1] : [-0.2, 1.75]);
        // Its lamp, and what one reads its speed by.
        const l = (legs ? 0.04 : 0.085) * k, ly = top[1] + (legs ? 0.02 : 0.0) * k, lz = on(ly) + (legs ? 0.07 : 0.1) * k;
        p.turned([[0, 0], [0.5 * l, 0.02 * k], [0.95 * l, 0.9 * l], [l, 1.5 * l], [0.9 * l, 1.5 * l], [0, 1.45 * l]], { at: P(0, ly, lz - 0.5 * l), tilt: SIDE, ...(legs ? steel : paint) });
        p.ball([0.88 * l, 0.88 * l, 0.22 * l], { at: P(0, ly, lz + l), of: 'glow', tint: [1, 0.93, 0.78] });
        if (!legs) for (const s of name === 'racer' ? [-0.5, 0.5] : [0]) p.turned([[0, 0], [0.042, 0], [0.042, 0.05], [0.036, 0.055], [0, 0.05]], { at: P(s * 0.1, yt + 0.05, on(yt) - 0.02), tilt: -0.5, of: 'glass' });
    });
    kit.light({ at: [0, top[1], zf + r + 0.9], color: [1, 0.92, 0.76], bright: legs ? 0.5 : 1.3, reach: legs ? 7 : 13 });

    const drop = (side, z, from, to, o) => kit.tube([[side * 0.05, from, z], [side * 0.05, to, z]], 0.012, o);
    if (legs) cycle(); else motor();
    // Its lamp behind: under the saddle, or on the guard over its wheel.
    const back = 2.35, out = r + 0.065 * k;
    kit.box([0.06, 0.05, 0.03], { at: [0, legs ? sit - 0.2 * k : r + out * Math.sin(back), legs ? zr + 0.08 : zr + out * Math.cos(back)], ease: 0.01, of: 'glow', tint: [0.75, 0.03, 0.02] });
    return { sit: Math.round(sit * 100) / 100 };

    /** A guard over the wheel whose middle is at z, from one turn about it to another (0 straight before it, a quarter over it). */
    function guard(p, z, [from, to]) {
        const R = r + 0.035 * k, w = 0.5 * broad + 0.012 + (legs ? 0.004 : 0.016), many = 15;
        p.sheet(Array.from({ length: many }, (_, i) => { const a = from + SIDE / 2 + (to - from) * i / (many - 1); return [-1, -0.8, 0, 0.8, 1].map((u) => [u * w, r + (R + 0.014 * k * (1 - u ** 4)) * Math.sin(a), z + (R + 0.014 * k * (1 - u ** 4)) * Math.cos(a)]); }), { ...paint, thick: 0.003, smooth: false });
    }

    function cycle() {
        const crank = [0, 0.28 * k, zr + 0.43 * k], post = (y) => [0, y, crank[2] - (y - crank[1]) * 0.33], seatAt = post(sit - 0.1 * k), lug = post(0.82 * top[1]);
        for (const [a, b] of [[crank, post(sit - 0.06 * k)], [lug, head(0.2)], [crank, head(0.9)]]) kit.tube([a, b], tube, paint);
        for (const s of [-1, 1]) { const axle = [s * 0.055, r, zr]; kit.tube([[s * 0.03, crank[1], crank[2]], axle], 0.6 * tube, paint); kit.tube([[s * 0.012, lug[1], lug[2]], axle], 0.5 * tube, paint); }
        // Saddle, chain and its wheels, pedals.
        kit.loft([[-0.13, 0.2, 0.07, 0.005], [-0.08, 0.22, 0.08, 0.005], [0.02, 0.12, 0.06, 0], [0.11, 0.06, 0.045, -0.004], [0.14, 0.03, 0.03, -0.01]].map(([z, w, h, y]) => [seatAt[2] + z * k, w * k, h * k, sit - 0.03 * k + y]), { of: 'leather', tint: o.seat ?? [0.36, 0.19, 0.09] });
        kit.turned([[0.03, -0.003], [0.095 * k, -0.003], [0.095 * k, 0.003], [0.03, 0.003]], { at: [0.06, crank[1], crank[2]], roll: -SIDE, ...steel });
        kit.turned([[0, -0.004], [0.035 * k, -0.004], [0.035 * k, 0.004], [0, 0.004]], { at: [0.06, r, zr], roll: -SIDE, ...steel });
        for (const [a, b] of [[0.095, 0.035], [-0.095, -0.035]]) kit.tube([[0.06, crank[1] + a * k, crank[2]], [0.06, r + b * k, zr]], 0.006, { of: 'iron' });
        for (const s of [-1, 1]) { const y = crank[1] + s * 0.12 * k, z = crank[2] + s * 0.11 * k; kit.tube([[s * 0.05, crank[1], crank[2]], [s * 0.08, crank[1], crank[2]], [s * 0.09, y, z]], 0.009, steel); kit.box([0.09, 0.02, 0.07], { at: [s * 0.14, y, z], ease: 0.005, ...black }); }
        guard(kit, zr, [0.3, 2.6]);
        kit.tube([[0.07, 0.3 * k, zr + 0.08], [0.2, 0.01, zr + 0.16]], 0.007, steel);
        kit.spot('driver', [0, sit - 0.44, seatAt[2]], { seat: 0.44 });
    }

    function motor() {
        const motor = { gears: o.gears ?? 5, mass: 240, ...S.engine, ...(o.engine?.cylinders ? { layout: undefined, litres: undefined, redline: undefined, idle: undefined } : {}), ...o.engine }, runs = numbersOf(motor, want, say), dims = sizeOf(runs, motor.size ?? 1), low = 0.16 * k, room = zf - r - (zr + r), most = 0.95 * room, size = (motor.size ?? 1) * Math.min(runs.layout === 'flat' ? 1 : 1.45, most / dims.long, (sit - 0.14 * k - low) / dims.high), ze = zr + r + 0.5 * room + 0.02 * k;
        const block = kit.engine({ ...motor, size, fan: false, at: [0, low, ze], tint: [0.42, 0.43, 0.45], trim: o.trim ?? [0.5, 0.5, 0.52] });
        const seatZ = zr + 0.46 * (ze - zr) + 0.1 * k, under = sit - 0.09 * k, hipZ = zr + 0.35 * k, w = Math.min(0.13 * k, 0.1 * k + 0.02);
        // Its gears behind it, in their case, with the clutch at their side and the kick that starts it; what it breathes through over them.
        const cast = { of: 'steel', tint: [0.42, 0.43, 0.45] }, gz = ze - block.long / 2 - 0.1 * k, gh = Math.min(0.3 * k, 0.75 * block.high), room1 = gz - 0.13 * k;
        kit.loft([[room1, 0.12, 0.14, 0], [room1 + 0.05 * k, 0.17, 0.2, 0], [gz, 0.21, 0.26, 0], [ze, 0.22, 0.27, 0], [ze + block.long / 2 + 0.03 * k, 0.17, 0.2, 0]].map(([z, a, h, y]) => [z, a * k, Math.min(h * k, gh), low + 0.15 * k + y]), { square: 0.5, ...cast });
        for (const s of [-1, 1]) kit.turned([[0, 0], [0.088 * k, 0], [0.085 * k, 0.018 * k], [0.06 * k, 0.03 * k], [0, 0.033 * k]], { at: [s * 0.095 * k, low + 0.15 * k, gz + 0.02 * k], roll: -s * SIDE, ...steel });
        kit.box([0.14 * k, 0.15 * k, 0.2 * k], { at: [0, low + 0.39 * k, gz - 0.03 * k], ease: 0.02, ...black });
        kit.tube([[0.11 * k, low + 0.16 * k, gz - 0.05 * k], [0.15 * k, low + 0.18 * k, gz - 0.06 * k], [0.15 * k, low + 0.36 * k, gz - 0.12 * k], [0.21 * k, low + 0.37 * k, gz - 0.12 * k]], 0.009 * k, steel);
        // Its frame: one tube over the engine, two before it and under it, up behind it to the seat; an arm to the wheel, on its springs.
        kit.tube([head(0.3), [0, under + 0.05 * k, zh - 0.28 * k], [0, under, hipZ + 0.1 * k]], 1.25 * tube, paint);
        for (const s of [-1, 1]) {
            kit.tube([head(0.8), [s * 0.6 * w, low + 0.8 * block.high, ze + block.long / 2 + 0.07 * k], [s * w, low - 0.02, ze + 0.4 * block.long], [s * w, low - 0.02, ze - 0.5 * block.long], [s * w, r + 0.06 * k, hipZ + 0.12 * k], [s * 0.7 * w, under - 0.02, hipZ]], tube, paint);
            kit.tube([[s * 0.7 * w, under - 0.02, hipZ + 0.06 * k], [s * 0.8 * w, under, zr + 0.02 * k], [s * 0.7 * w, under + 0.02, zr - 0.5 * r]], 0.8 * tube, paint);
            const arm = broad / 2 + 0.04 * k;
            kit.beam([s * w, r + 0.02 * k, hipZ + 0.12 * k], [s * arm, r, zr - 0.03 * k], { wide: 0.026 * k, thick: 0.05 * k, ...paint });
            const a = [s * (arm + 0.02), r + 0.04 * k, zr + 0.05 * k], b = [s * (w + 0.01), under - 0.02, zr + 0.16 * k], mid = (t) => a.map((v, i) => v + t * (b[i] - v)), turns = 7;
            kit.tube([a, b], 0.011 * k, steel);
            kit.tube(Array.from({ length: turns * 8 + 1 }, (_, i) => { const t = 0.25 + 0.65 * i / (turns * 8), c = TURN * i / 8, p = mid(t); return [p[0] + 0.028 * k * Math.cos(c), p[1], p[2] + 0.028 * k * Math.sin(c)]; }), 0.0055 * k, steel);
            // Where the feet go.
            kit.tube([[s * w, low + 0.04 * k, ze - 0.45 * block.long], [s * (w + 0.16 * k), low + 0.05 * k, ze - 0.45 * block.long - 0.02]], 0.014, black);
        }
        // Its tank, its seat, its guard behind; a racer's tail and fairing.
        const tz = (seatZ + 0.16 * k + zh - 0.05 * k) / 2, tl = Math.max(0.3 * k, zh - 0.08 * k - (seatZ + 0.2 * k)), ty = under + 0.14 * k, tank = [[-0.5, 0.14, 0.11, -0.03], [-0.34, 0.2, 0.17, -0.01], [0, 0.27, 0.23, 0], [0.3, 0.27, 0.23, 0.01], [0.46, 0.18, 0.15, 0.02], [0.5, 0.1, 0.1, 0.02]];
        kit.loft(tank.map(([f, a, h, y]) => [tz + f * tl, a * k, h * k, ty + y * k]), { square: 0.12, ...paint });
        kit.turned([[0, 0], [0.03 * k, 0], [0.03 * k, 0.012], [0, 0.016]], { at: [0, ty + 0.12 * k, tz + 0.12 * tl], ...steel });
        const pillion = name === 'racer' ? 0.16 : 0.34, s0 = seatZ + 0.2 * k, s1 = seatZ - pillion * k - 0.05;
        kit.loft([[s1, 0.16 * k, 0.07 * k, sit + 0.045 * k], [s1 + 0.08 * k, 0.23 * k, 0.12 * k, sit + 0.03 * k], [seatZ - 0.12 * k, 0.25 * k, 0.12 * k, sit + 0.012 * k], [seatZ, 0.25 * k, 0.11 * k, sit - 0.045 * k], [s0 - 0.06 * k, 0.19 * k, 0.12 * k, sit - 0.04 * k], [s0, 0.12 * k, 0.08 * k, sit - 0.035 * k]], { square: 0.3, ...hide });
        guard(kit, zr, name === 'chopper' ? [0.1, 2.3] : [0.25, 1.9]);
        if (name === 'racer') {
            const nose = kit.loft([[zh - 0.12 * k, 0.5, 0.42, 0], [zh + 0.1 * k, 0.44, 0.38, 0], [zh + 0.3 * k, 0.28, 0.26, -0.02], [zh + 0.4 * k, 0.08, 0.1, -0.05]].map(([z, a, h, y]) => [z, a * k, h * k, top[1] + y * k]), { square: 0.2, open: [zh - 0.12 * k, zh + 0.14 * k], gap: 0.8, ...paint });
            void nose;
            kit.loft([[zr - 0.62 * r, 0.05, 0.05, 0.1], [zr - 0.2 * r, 0.16, 0.12, 0.08], [s1 + 0.1 * k, 0.24, 0.14, 0.04]].map(([z, a, h, y]) => [z, a * k, h * k, sit + y * k]), { ...paint });
        }
        // Its chain, and its pipes back past the wheel, each into what hushes it.
        for (const y of [0.05, -0.05]) kit.tube([[-(broad / 2 + 0.015), r + y * k, zr], [-(w - 0.02), low + 0.38 * block.high + 0.4 * y * k, ze - 0.5 * block.long]], 0.007, { of: 'iron' });
        const ends = block.out.length ? block.out : [[0.1 * k, low + 0.1, ze]];
        ends.forEach(([x, y, z], i) => {
            const s = ends.length > 1 ? Math.sign(x) || 1 : 1, px = s * Math.max(0.16 * k, w + 0.05), py = Math.min(y, 0.24 * k) + (name === 'racer' ? 0.06 : 0.02) * i * k, zz = zr + 0.05 * k;
            kit.tube([[x, y, z], [(x + px) / 2, py, z - 0.06 * k], [px, py, (z + zz) / 2 + 0.05], [px, py + 0.02 * k, zz + 0.1 * k]], 0.021 * k, steel);
            kit.turned([[0.02, 0], [0.034 * k, 0.06 * k], [0.042 * k, 0.14 * k], [0.042 * k, 0.42 * k], [0.034 * k, 0.47 * k], [0.026 * k, 0.47 * k], [0.024 * k, 0.38 * k], [0, 0.36 * k]], { at: [px, py + 0.015 * k, zz + 0.12 * k], tilt: -SIDE - 0.07, ...steel });
        });
        drop(-1, ze - 0.4 * block.long, low, 0.02, steel);
        kit.spot('driver', [0, sit - 0.44, seatZ], { seat: 0.44 });
        if (name !== 'racer') kit.spot('seat 1', [0, sit - 0.4, seatZ - 0.3 * k], { seat: 0.44 });
    }
}
