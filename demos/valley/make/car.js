// car.js — a motor car from its proportions: its body a skin drawn over the
// line of its side, cut round its wheels, with its glass, its lamps, its seats
// and all that is worked from them. Its wheels are parts that turn and steer
// (world/wheels.js drives it), its glass a part that is not seen from within.
import { numbersOf, sizeOf } from "/app/make/engine.js";
import { known, loft, seat, through } from "/app/make/parts.js";

/**
 * The bodies there are. `top` is the line its sides end at, [z, y] of its length
 * and height; `glass` where its windscreen stands, its roof begins and ends,
 * and its rear window comes down; `axles` where they are; `boxy` 0 to 1.
 */
export const STYLES = {
    saloon: { long: 4.3, wide: 1.78, high: 1.42, wheel: 0.33, boxy: 0.2, clear: 0.6, axles: [0.315, -0.3], rows: 2, glass: [0.2, 0.04, -0.2, -0.36], top: [[-0.5, 0.57], [-0.44, 0.64], [-0.3, 0.655], [0, 0.635], [0.2, 0.62], [0.42, 0.53], [0.5, 0.45]] },
    sports: { long: 4.25, wide: 1.86, high: 1.2, wheel: 0.34, boxy: 0, clear: 0.42, axles: [0.31, -0.29], rows: 1, glass: [0.12, -0.04, -0.17, -0.4], top: [[-0.5, 0.62], [-0.42, 0.72], [-0.28, 0.73], [-0.05, 0.655], [0.12, 0.655], [0.3, 0.63], [0.44, 0.5], [0.5, 0.4]] },
    truck: { long: 5.2, wide: 1.9, high: 1.82, wheel: 0.4, boxy: 0.75, clear: 0.95, axles: [0.325, -0.29], rows: 1, bed: true, glass: [0.19, 0.1, -0.095, -0.11], top: [[-0.5, 0.6], [0, 0.605], [0.17, 0.605], [0.44, 0.56], [0.5, 0.5]] },
    van: { long: 4.9, wide: 1.95, high: 2.15, wheel: 0.35, boxy: 0.6, clear: 0.7, axles: [0.32, -0.3], rows: 1, blind: true, glass: [0.36, 0.25, -0.475, -0.49], top: [[-0.5, 0.49], [0, 0.49], [0.36, 0.48], [0.46, 0.41], [0.5, 0.35]] },
    jeep: { long: 3.7, wide: 1.65, high: 1.72, wheel: 0.39, boxy: 0.9, clear: 0.95, axles: [0.32, -0.28], rows: 2, open: true, glass: [0.15, 0.11, -0.3, -0.42], top: [[-0.5, 0.56], [0, 0.56], [0.15, 0.58], [0.45, 0.56], [0.5, 0.53]] },
};
const KNOWN = ['style', 'long', 'wide', 'high', 'wheel', 'spokes', 'open', 'tint', 'trim', 'seats', 'engine', 'bonnet', 'gears', 'clear'];
/** What each style has under its bonnet, if nothing is said of it (make/engine.js). */
const ENGINES = {
    saloon: { cylinders: 4, litres: 1.8, muffled: 0.78 }, sports: { cylinders: 8, litres: 4, redline: 7600, muffled: 0.35 }, truck: { cylinders: 8, litres: 5.2, redline: 5000, muffled: 0.55 },
    van: { fuel: 'diesel', cylinders: 4, litres: 2.4, muffled: 0.75 }, jeep: { cylinders: 4, litres: 2.6, redline: 4800, muffled: 0.55 },
};
const mix = (a, b, t) => a + (b - a) * t, steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => mix(a, b, i / n));

/**
 * Make the car `o` with `kit`, its front at +z, its wheels on the ground. Its places are 'driver',
 * 'seat 1'... and, of a truck, 'bed'. Returns { belt, roof }: how high its sides and its roof are.
 */
export function car(kit, o, want, say) {
    known(o, 'car', KNOWN, say);
    const style = STYLES[o.style ?? 'saloon'];
    if (!style) throw new TypeError(`car: there is no style ${say(o.style)}; there are ${Object.keys(STYLES).join(', ')}`);
    const n = (k, least, most) => want.number(o[k] ?? style[k], `car's ${k}`, least, most), W = n('wide', 1.1, 3), H = n('high', 0.9, 3.6);
    // (Its nose is as long as its engine needs, unless one has said how long it is.)
    if (o.engine !== undefined && (!o.engine || typeof o.engine !== 'object')) throw new TypeError(`car's engine: give its numbers in an object, as { cylinders: 8, litres: 5 }, not ${say(o.engine)}`);
    const motor = { ...(o.engine?.fuel && o.engine.fuel !== 'petrol' ? {} : ENGINES[o.style ?? 'saloon']), ...(o.engine?.cylinders ? { litres: undefined, redline: undefined } : {}), ...o.engine }, runs = numbersOf(motor, want, say), block = sizeOf(runs, motor.size), nose = 0.5 - style.glass[0] - 0.05;
    const L = o.long === undefined ? style.long * Math.max(1, Math.min(1.35, (block.long * 1.25 + 0.6) / (nose * style.long))) : n('long', 2.4, 12), r =Math.min(n('wheel', 0.2, 1), 0.3 * H, 0.11 * L), open = o.open ?? Boolean(style.open), { boxy, rows } = style;
    const paint = { of: 'enamel', tint: o.tint ?? [0.62, 0.07, 0.06] }, trim = { of: 'steel', ...(o.trim ? { tint: o.trim } : {}) }, black = { of: 'rubber' }, hide = { of: 'leather', tint: o.seats ?? [0.3, 0.2, 0.13] };
    const low = o.clear === undefined ? style.clear * r : want.number(o.clear, "car's clear", 0.06, 0.4 * H), R = r * 1.17, broad = Math.min(0.62 * r, 0.16 * W), wx = W / 2 - broad / 2 - 0.025, bulge = 0.035 * L * (1 - 0.6 * boxy), end = L / 2 - bulge, axles = style.axles.map((a) => a * L), [z1, z2, z3, z4] = style.glass.map((g) => g * L), bent = 0.085 * H * (1 - 0.6 * boxy);
    const top = (z) => H * through(style.top, 0, Math.max(-0.5, Math.min(0.5, z / L)))[1];
    const half = (z) => { const t = Math.max(0, (Math.abs(z) / L - 0.26) / 0.24); return W / 2 * (1 - (0.17 - 0.1 * boxy) * t ** 2.2); };
    const bulged = (z, y) => { const t = top(z), m = low + 0.55 * (t - low); return half(z) * (1 - 0.06 * ((y - m) / (t - low) * 2) ** 2); };
    /** How low its side comes at z: up round its wheels. */
    const bottom = (z) => { for (const a of axles) if (Math.abs(z - a) <= R) return Math.max(low, r + Math.sqrt(R * R - (z - a) ** 2)); return low; };
    const K = 8, A = 4;
    /** Its side at z, from below up and over its shoulder. */
    const column = (z, s) => {
        const yb = bottom(z), yt = top(z), up = yt - bent, x = (y) => bulged(z, y), all = steps(Math.min(yb, up - 0.01), up, K).map((y) => [s * x(y), y, z]);
        for (let i = 1; i <= A; i++) { const a = Math.PI / 2 * i / A; all.push([s * (x(up) - bent * (1 - Math.cos(a))), up + bent * Math.sin(a), z]); }
        return all;
    };
    const shoulder = (z) => Math.abs(column(z, 1).at(-1)[0]);

    // Its sides, in one from end to end, close by one another where they go round a wheel.
    const cuts = new Set(steps(-end, end, 26));
    for (const a of axles) { for (const z of [...cuts]) if (Math.abs(z - a) < R + 0.03) cuts.delete(z); for (let i = 0; i <= 12; i++) cuts.add(a - R * Math.cos(Math.PI * i / 12)); cuts.add(a - R - 0.004); cuts.add(a + R + 0.004); }
    const zs = [...cuts].filter((z) => Math.abs(z) <= end + 1e-9).sort((a, b) => a - b), skin = { ...paint, smooth: false, thick: 0.02 };
    for (const s of [-1, 1]) {
        kit.sheet(zs.map((z) => column(z, s)), skin);
        // (A lip round each wheel, and it is dark in behind.)
        for (const a of axles) {
            const from = low < r ? 0 : Math.asin((low - r) / R), arc = steps(from, Math.PI - from, 16).map((t) => [a + R * Math.cos(t), r + R * Math.sin(t)]);
            kit.tube(arc.map(([z, y]) => [s * (bulged(z, y) + 0.004), y, z]), 0.016, boxy > 0.5 ? black : paint);
            kit.sheet([W / 2 - 0.03, W / 2 - broad - 0.12].map((x) => arc.map(([z, y]) => [s * Math.min(x, half(a) - 0.02), y, z])), { ...black, smooth: false });
        }
    }
    const across = (z, crown) => { const x = shoulder(z), y = top(z); return steps(-1, 1, 12).map((u) => [u * x, y + crown * (1 - u * u), z]); }, crown = 0.03 * (1 - 0.6 * boxy);
    const bare = o.bonnet === false;
    kit.sheet(steps(bare ? end - 0.06 * L : z1, end, bare ? 3 : 14).map((z) => across(z, crown)), skin);
    if (!style.bed && z4 > -end) kit.sheet(steps(-end, z4, 10).map((z) => across(z, crown)), skin);
    // Its ends, rounded off.
    const round = (z) => { const a = column(z, 1), b = column(z, -1).reverse(), mid = across(z, style.bed && z < 0 ? 0 : crown).slice(1, -1).reverse(); return [...a, ...mid, ...b, a[0]]; }, faced = (z, x, y) => { const m = (low + top(z)) / 2, t = Math.min(1, Math.max(Math.abs(x) / half(z), Math.abs(y - m) / (top(z) - m))); return end + bulge * Math.sqrt(1 - t * t); };
    for (const s of [1, -1]) { const edge = round(s * end), m = (low + top(s * end)) / 2; kit.sheet([1, 0.985, 0.94, 0.86, 0.7, 0.4, 0.01].map((t) => edge.map(([x, y]) => [x * t, m + (y - m) * t, s * (end + bulge * Math.sqrt(1 - t * t))])), skin); }

    // Under it and within: its floor, what is under its bonnet, its boot.
    const between = W - 2 * broad - 0.24, floor = low + 0.05;
    kit.box([between, 0.08, 1.9 * end], { at: [0, low + 0.02, 0], ...black });
    kit.box([W * 0.93, 0.03, axles[0] - axles[1] - 2 * R - 0.02], { at: [0, floor, (axles[0] + axles[1]) / 2], ...black });
    // Its engine: seen if it has no bonnet, and pushing the bonnet up where it is too tall for it.
    const bay = (z1 + end) / 2 - 0.02 * L, sump = bare ? Math.max(low + 0.07, top((z1 + end) / 2) - 0.6 * block.high) : low + 0.07;
    kit.engine({ ...motor, at: [0, sump, bay], hidden: !bare, mass: Math.round(105 * L * W * H), gears: o.gears ?? (runs.fuel === 'electric' || runs.fuel === 'jet' || runs.fuel === 'steam' ? 1 : L > 5 ? 4 : 5) });
    if (bare) kit.box([1.9 * shoulder(z1), top(z1) - low - 0.06, 0.03], { at: [0, (top(z1) + low) / 2, z1], ...black });
    else {
        kit.box([between, top(z1) - low - 0.12, end - z1 - 0.1], { at: [0, (top(end) + low) / 2 - 0.02, (z1 + end) / 2], ...black });
        const over = Math.min(0.24, sump + block.high + 0.03 - top(bay)), w = Math.min(0.42 * W, 0.7 * block.wide + 0.1), far = Math.min(block.long * 0.6 + 0.12, (end - z1) * 0.45);
        if (over > 0.015) {
            loft(kit, [[-1, 0.5], [-0.6, 0.85], [0.4, 1], [1, 0.95]].map(([f, t]) => [bay + f * far, w * (0.7 + 0.3 * t), 2 * (over * t + 0.03), top(bay + f * far)]), { square: 0.6, ...paint }, want, say);
            if (over > 0.05) kit.box([0.8 * w, 0.7 * over, 0.02], { at: [0, top(bay + far) + 0.45 * over, bay + far + 0.12 * 2 * over], ...black });
        }
    }
    // What carries it: an axle to each two wheels, a spring and a damper over each, and the shaft that drives them.
    for (const z of axles) {
        kit.tube([[-wx, r, z], [wx, r, z]], 0.12 * r, { of: 'steel', tint: [0.2, 0.2, 0.21] });
        kit.ball([0.3 * r, 0.3 * r, 0.32 * r], { at: [0, r, z], of: 'steel', tint: [0.2, 0.2, 0.21] });
        for (const s of [-1, 1]) {
            const x = s * (wx - broad / 2 - 0.09), up = Math.max(r + 0.12, Math.min(low + 0.28, top(z) - 0.12));
            kit.tube(Array.from({ length: 29 }, (_, i) => [x + 0.055 * Math.cos(i * 1.2), r + 0.04 + (up - r - 0.04) * i / 28, z + 0.055 * Math.sin(i * 1.2)]), 0.009, trim);
            kit.tube([[x, r, z], [x, up, z]], 0.02, black);
        }
    }
    if (runs.fuel !== 'electric') kit.tube([[0, r + 0.02, bay - block.long / 2], [0, r, axles[1]]], 0.03, { of: 'steel' });
    const belt = top(0), roof = H - 0.035;

    // Where one sits: as high as leaves one's head under the roof.
    const sit = Math.max(floor + 0.08, open ? belt - 0.32 : Math.min(belt - 0.16, H * 0.85 - 0.75)), front = Math.max(Math.min(z2 - 0.28, z1 - 0.26 * L * (style.blind ? 0.75 : 1)), z4 + 0.46), sx = 0.23 * W;
    for (const s of [1, -1]) seat(kit, { at: [s * sx, floor, front], high: sit - floor, wide: 0.29 * W, back: Math.min(0.56, roof - sit - 0.3), ...hide, name: s > 0 ? 'driver' : 'seat 1' }, want, say);
    const rear = Math.max(z3 + 0.12, front - 0.86);
    if (rows > 1 && rear < front - 0.55) seat(kit, { at: [0, floor, rear], high: sit - floor, wide: 0.72 * W, back: Math.min(0.5, roof - sit - 0.3), ...hide }, want, say);
    if (rows > 1 && rear < front - 0.55) for (const [i, s] of [1, -1].entries()) kit.spot(`seat ${i + 2}`, [s * sx, floor, rear], { seat: sit - floor });
    const board = z1 - 0.04 * L;
    kit.box([shoulder(board) * 1.9, 0.2 * H, 0.07 * L], { at: [0, belt - 0.11 * H, board], ease: 0.05, of: 'leather', tint: [0.09, 0.08, 0.08] });
    for (const x of [-0.075, 0.075]) { kit.turned([[0, 0], [0.055, 0], [0.055, 0.012], [0, 0.012]], { at: [sx + x, belt - 0.05 * H, board - 0.036 * L], tilt: -Math.PI / 2, of: 'bone' }); kit.tube([[sx + x - 0.056, belt - 0.05 * H, board - 0.039 * L], [sx + x, belt - 0.05 * H + 0.056, board - 0.039 * L], [sx + x + 0.056, belt - 0.05 * H, board - 0.039 * L], [sx + x, belt - 0.05 * H - 0.056, board - 0.039 * L]], 0.006, { closed: true, ...trim }); }
    const hold = [sx, Math.min(belt - 0.02, sit + 0.34), Math.min(front + 0.5, board - 0.06 * L)], ring = Math.min(0.19, 0.105 * W);
    kit.beam(hold, [sx, belt - 0.15 * H, board], { wide: 0.04, round: true, ...black });
    kit.part('steering', { at: hold }, (k) => {
        k.tube(Array.from({ length: 16 }, (_, i) => [ring * Math.cos(i * Math.PI / 8), ring * Math.sin(i * Math.PI / 8), 0]), 0.013, { closed: true, ...black });
        for (const a of [0, Math.PI, -Math.PI / 2]) k.beam([0, 0, 0.01], [ring * Math.cos(a), ring * Math.sin(a), 0], { wide: 0.028, thick: 0.01, ...trim });
        k.ball([0.04, 0.04, 0.02], { ...black });
    });

    // What is over its sides: pillars, roof and glass.
    const edge = (z) => [shoulder(z) + 0.25 * bent, top(z) - 0.006], rw = W / 2 * mix(0.74, 0.9, boxy), glass = [], post = Math.max(0.018, 0.014 * W);
    const high = open ? mix(belt, roof, 0.86) : roof, lean = open ? mix(z1, z2, 0.86) : z2, tops = open ? mix(edge(z1)[0], rw, 0.6) : rw;
    const screen = (za, zb, y, x, way) => [0, 0.5, 1].map((t) => steps(-1, 1, 12).map((u) => [u * mix(edge(za)[0], x, t), mix(edge(za)[1], y, t), mix(za, zb, t) + way * 0.028 * L * (1 - u * u) * (1 - 0.4 * t)]));
    glass.push(screen(z1, lean, high, tops, 1));
    const foot = (z, s) => [s * edge(z)[0], edge(z)[1], z];
    for (const s of [-1, 1]) kit.tube([foot(z1, s), [s * tops, high, lean]], post, paint);
    const bow = (z, x, y, way) => steps(-1, 1, 10).map((u) => [u * x, y + (open ? 0 : 0.035 * (1 - u * u)), z + way * 0.017 * L * (1 - u * u)]);
    kit.tube(bow(lean, tops, high, 1), post * 0.9, paint);
    if (!open) {
        for (const s of [-1, 1]) {
            kit.tube([foot(z4, s), [s * rw, roof, z3]], post * (style.blind ? 1 : 1.7), paint);
            kit.tube([[s * rw, roof, z2], [s * rw * 1.01, roof + 0.008, (z2 + z3) / 2], [s * rw, roof, z3]], post * 0.95, paint);
            // The side windows, from its belt up to its roof, with a pillar between two; of a van, the panels behind.
            const side = (a, b) => [0, 0.5, 1].map((t) => steps(a, b, 8).map((u) => { const z = mix(z1, z4, u), [x, y] = edge(z); return [s * mix(x, rw, t), mix(y, roof, t), mix(z, mix(z2, z3, u), t)]; }));
            const at = style.blind ? 0.3 : rows > 1 ? 0.5 : 1;
            glass.push(side(0.01, at));
            if (at < 1) { const [a, b] = [side(at, 1)[0][0], side(at, 1)[2][0]]; kit.tube([a, b], post * 1.2, paint); if (style.blind) kit.sheet(side(at, 1), { ...skin, smooth: false }); else glass.push(side(at, 0.99)); }
        }
        glass.push(screen(z4, z3, roof, rw, style.blind ? 0 : -0.6));
        kit.tube(bow(z3, rw, roof, style.blind ? 0 : -0.6), post * 0.9, paint);
        kit.sheet(steps(z3, z2, 10).map((z, i) => bow(z, rw, roof + 0.012 * Math.sin(Math.PI * i / 10), mix(style.blind ? 0 : -0.6, 1, i / 10))), { ...skin, thick: 0.03 });
        // (What is behind the last seat, under its rear window.)
        if (!style.bed && !style.blind && z4 < rear - 0.3) kit.sheet([rear - 0.32, z4].map((z) => steps(-1, 1, 6).map((u) => [u * shoulder(z), top(z) - 0.01, z])), { of: 'leather', tint: [0.09, 0.08, 0.08], smooth: false });
    } else if (boxy > 0.5) kit.tube([[-edge(z3)[0] + 0.06, belt - 0.1, z3], [-edge(z3)[0] + 0.07, roof - 0.12, z3], [-edge(z3)[0] + 0.2, roof, z3], [edge(z3)[0] - 0.2, roof, z3], [edge(z3)[0] - 0.07, roof - 0.12, z3], [edge(z3)[0] - 0.06, belt - 0.1, z3]], 0.032, black);
    kit.part('glass', {}, (k) => { for (const g of glass) k.sheet(g, { of: 'glass', thick: 0.008, smooth: false }); });

    if (style.bed) {
        const back = z4 - 0.03, deck = Math.max(low + 0.12, R + r - 0.1);
        kit.sheet([0, 1].map((t) => steps(-1, 1, 4).map((u) => [u * half(back) * 0.97, mix(low, top(back), t), back])), skin);
        for (let i = 0; i < 9; i++) kit.box([2 * half(back) * 0.95 / 9 - 0.008, 0.03, back + end - 0.02], { at: [(i - 4) * 2 * half(back) * 0.95 / 9, deck, (back - end) / 2], of: 'pine' });
        kit.spot('bed', [0, deck + 0.02, (back - end) / 2]);
    } else if (end + axles[1] > 0) kit.box([between, Math.max(0.1, top(-end) - low - 0.14), Math.max(0.1, end + Math.min(axles[1] + 0.1, rear - 0.35))], { at: [0, (top(-end) + low) / 2, (-end + Math.min(axles[1] + 0.1, rear - 0.35)) / 2], ...black });

    // Its face and its back: lamps, grille, bumpers, plates.
    const face = (x, y) => faced(end, x, y), tail = (x, y) => -faced(-end, x, y), ey = mix(low, top(end), 0.66), ex = 0.36 * W, er = Math.min(0.05 * W + 0.012, 0.3 * (top(end) - low));
    for (const s of [-1, 1]) {
        const z = face(ex, ey) - 0.012;
        kit.turned([[0, -0.05], [er * 1.25, -0.05], [er * 1.25, 0.008], [er * 1.12, 0.022], [er, 0.012]], { at: [s * ex, ey, z], tilt: Math.PI / 2, ...trim });
        kit.ball([er * 1.02, er * 1.02, er * 0.36], { at: [s * ex, ey, z + 0.008], of: 'glow', tint: [1, 0.93, 0.78] });
        const ty = mix(low, top(-end), 0.68), tx = 0.385 * W, tz = tail(tx, ty);
        kit.box([0.085 * W, 0.1 * H, 0.05], { at: [s * tx, ty, tz + 0.008], yaw: s * 0.2, ease: 0.018, of: 'glow', tint: [0.75, 0.03, 0.02] });
        // A mirror on each door, on its arm.
        const mz = z1 - 0.075 * L, [mx, my] = edge(mz);
        kit.tube([[s * mx, my, mz], [s * (mx + 0.11), my + 0.06, mz + 0.02]], 0.011, black);
        kit.ball([0.085, 0.055, 0.035], { at: [s * (mx + 0.15), my + 0.075, mz + 0.02], ...paint });
        // Its doors: the seams round them, and their handles.
        const b = (u) => mix(z1 - 0.02 * L, style.blind ? z1 - 0.26 * L : Math.max(z4, axles[1] + R * 0.75), u), doors = rows > 1 && !open ? [0, 0.52, 1] : [0, rows > 1 || style.bed || style.blind ? 1 : 0.8];
        const out = (p) => [p[0] + s * 0.011, p[1], p[2]], seam = { ...black, tint: [0.02, 0.02, 0.02] };
        for (const u of doors) { const c = column(b(u), s).filter(([, y]) => y > low + 0.05); if (c.length > 1) kit.tube(c.map(out), 0.0045, seam); }
        kit.tube(steps(b(doors[0]), b(doors.at(-1)), 14).map((z) => { const y = Math.max(low + 0.06, bottom(z) + 0.012); return [s * (bulged(z, y) + 0.011), y, z]; }), 0.0045, seam);
        for (const u of doors.slice(1)) { const z = b(u) + 0.16, y = top(z) - bent - 0.05 * H; kit.tube([[s * (bulged(z, y) + 0.008), y, z - 0.07], [s * (bulged(z, y) + 0.032), y, z - 0.045], [s * (bulged(z, y) + 0.032), y, z + 0.045], [s * (bulged(z, y) + 0.008), y, z + 0.07]], 0.009, trim); }
    }
    const gw = 0.4 * W, gh = 0.34 * (top(end) - low), gy = mix(low, top(end), 0.6);
    kit.box([gw, gh, 0.05], { at: [0, gy, face(gw / 2, gy) - 0.008], ease: 0.02, ...black });
    for (let i = 0; i < 5; i++) { const y = gy + (i - 2) * gh / 5; kit.tube([-1, 0, 1].map((u) => [u * gw * 0.47, y, face(gw / 2, gy) + 0.02]), 0.007, trim); }
    for (const [way, at] of [[1, face], [-1, tail]]) {
        const y = mix(low, top(way * end), 0.2), thick = 0.052 * Math.sqrt(H / 1.4);
        kit.tube([-1, -0.97, -0.8, -0.4, 0, 0.4, 0.8, 0.97, 1].map((u, i) => { const x = u * half(end) * 1.015; return [x, y, i === 0 || i === 8 ? way * (end - 0.16 * L * 0.5) : at(Math.min(Math.abs(x), half(end) * 0.97), y) + way * 0.05]; }), thick, boxy > 0.5 ? { of: 'steel', tint: [0.14, 0.14, 0.15] } : trim);
        kit.box([0.42, 0.1, 0.012], { at: [0, y + (way > 0 ? 0 : 0.17 * H), at(0.2, y) + way * (way > 0 ? 0.11 : 0.012)], of: 'enamel', tint: [0.88, 0.87, 0.8] });
        kit.light({ at: [0, ey, way * (L / 2 + (way > 0 ? 1.6 : 0.5))], color: way > 0 ? [1, 0.92, 0.76] : [1, 0.12, 0.08], bright: way > 0 ? 1.6 : 0.25, reach: way > 0 ? 14 : 4 });
    }
    // Its exhaust: a pipe from its engine through a box under the floor, as thick as it needs, or one to each bank; none, if it burns nothing.
    const thick = Math.min(0.055, 0.02 + 0.005 * Math.sqrt(runs.litres * 2)), pipes = runs.fuel === 'electric' ? [] : runs.cylinders >= 6 ? [-0.3, 0.3] : [-0.3];
    for (const s of pipes) {
        const x = s * W, y = low - 0.02, turns = -end + 0.5;
        kit.tube([[Math.sign(s) * 0.12 * W, low + 0.05, bay - 0.4 * block.long], [x * 0.7, y, axles[0] - R - 0.1], [x * 0.7, y, 0], [x, y, turns], [x, y + 0.02, -L / 2 - 0.03]], thick, trim);
        kit.ball([0.1, 0.06, 0.16 + 0.25 * runs.muffled], { at: [x * 0.7, y, 0.1], of: 'steel', tint: [0.4, 0.38, 0.36] });
        kit.turned([[thick * 1.25, 0], [thick * 1.3, 0.1], [thick * 1.05, 0.1], [thick * 1.0, 0.01]], { at: [x, y + 0.02, -L / 2 - 0.08], tilt: Math.PI / 2, ...trim });
    }
    for (const z of axles) for (const s of [-1, 1]) kit.wheel({ at: [s * wx, r, z], r, broad, spokes: o.spokes ?? (boxy > 0.5 ? 6 : 5) });
    return { belt: Math.round(belt * 100) / 100, roof: H };
}
