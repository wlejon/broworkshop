// train.js — a train: its engine with its boiler, its wheels and the rods that
// turn them; a carriage one can sit in, a wagon; and the rails it runs on
// (world/track.js has their curve).
import { known } from "/app/make/parts.js";
import { sizeOf, numbersOf } from "/app/make/engine.js";
import { curveOf } from "/app/world/track.js";

const KNOWN = ['kind', 'long', 'gauge', 'tint', 'trim', 'roof', 'engine', 'load'], KINDS = ['engine', 'carriage', 'wagon'];
/** m between the rails, as a rule; how long a carriage and a wagon are. */
export const GAUGE = 1.1;
const LONG = { carriage: 7, wagon: 4.2 }, SIDE = Math.PI / 2, TURN = 2 * Math.PI;

/** Its buffers at the end `z` of it, `way` 1 before and -1 behind, and the hook between them. */
function buffers(kit, z, way, y, wide, trim) {
    kit.box([wide, 0.26, 0.1], { at: [0, y, z - way * 0.05], ...trim });
    for (const s of [-1, 1]) kit.turned([[0, 0], [0.07, 0], [0.05, 0.16], [0.05, 0.24], [0.13, 0.25], [0.13, 0.28], [0.09, 0.3], [0, 0.305]], { at: [s * 0.36 * wide, y, z], tilt: way * SIDE, of: 'iron' });
    kit.tube([[0, y, z], [0, y + 0.02, z + way * 0.14], [0, y - 0.07, z + way * 0.2], [0, y - 0.1, z + way * 0.13]], 0.022, { of: 'iron' });
}

/** Make the engine, the carriage or the wagon `o` with `kit`, its front at +z. Returns { long }. */
export function train(kit, o, want, say, { crank }) {
    known(o, 'train', KNOWN, say);
    const kind = o.kind ?? 'engine';
    if (!KINDS.includes(kind)) throw new TypeError(`train's kind must be one of ${KINDS.join(', ')}, not ${say(kind)}`);
    const gauge = want.number(o.gauge ?? GAUGE, "train's gauge", 0.5, 2), paint = { of: 'enamel', tint: o.tint ?? (kind === 'engine' ? [0.05, 0.2, 0.11] : kind === 'carriage' ? [0.36, 0.06, 0.07] : [0.24, 0.23, 0.22]) }, trim = { of: 'enamel', tint: o.trim ?? (kind === 'engine' ? [0.6, 0.07, 0.05] : [0.8, 0.68, 0.36]) }, iron = { of: 'iron' }, black = { of: 'enamel', tint: [0.03, 0.03, 0.035] };
    return kind === 'engine' ? engine() : car();

    function engine() {
        const told = { fuel: 'steam', power: 250, cylinders: 2, gears: 1, muffled: 0.3, ...o.engine }, n = numbersOf(told, want, say);
        if (n.fuel !== 'steam') throw new TypeError(`train's engine: one with this boiler goes by steam, not ${say(n.fuel)}`);
        const { bore: b, shaft } = sizeOf(n, told.size ?? 1), r = 1.05 * b, mid = r + 1.6 * b, x = gauge / 2, wide = Math.max(2.5 * b, gauge + 0.45), deck = 2 * r + 0.08, cabs = -3.25 * b, cabe = cabs - Math.max(1.35, 1.5 * b), back = cabe - 1.1 * b, front = 3.2 * b, c = 0.36 * b;
        // Its boiler, its pistons level with its axles.
        kit.engine({ mass: 14000, ...told, at: [0, r + 0.2 * b - shaft, 0], tint: paint.tint });
        // Its wheels: four that drive it, four before that lead and two behind that bear the cab.
        const drive = [0.05 * b, -2.15 * b], small = 0.48 * b, names = [];
        for (const z of drive) for (const s of [-1, 1]) names.push([s, z, kit.wheel({ at: [s * x, r, z], r, broad: 0.15 * b, kind: 'iron', spokes: 14, tint: trim.tint, pin: [c, s > 0 ? 0 : SIDE] })]);
        for (const z of [1.55 * b, 2.7 * b, cabe + 0.1 * b]) { kit.tube([[-x, small, z], [x, small, z]], 0.1 * b, iron); for (const s of [-1, 1]) kit.wheel({ at: [s * x, small, z], r: small, broad: 0.14 * b, kind: 'iron', spokes: 8, tint: trim.tint }); }
        for (const z of drive) kit.tube([[-x, r, z], [x, r, z]], 0.12 * b, iron);
        // Rods: from pin to pin, and from each piston's crosshead to the pin behind. One side goes a quarter turn before the other.
        const [fore, aft] = drive, cross = fore + 0.36 * b, far = cross - aft;
        for (const s of [-1, 1]) {
            const turn = s > 0 ? 0 : SIDE, wheel = names.find(([q, z]) => q === s && z === aft)[2], name = s > 0 ? 'left' : 'right', steel = { of: 'steel' }, out = x + 0.16 * b;
            kit.part(`${name} rod`, { at: [s * out, r, (fore + aft) / 2] }, (k) => {
                const h = (fore - aft) / 2;
                k.box([0.05 * b, 0.13 * b, 2 * h - 0.1 * b], { at: [0, 0, 0], ease: 0.015 * b, ...steel });
                for (const z of [-h, h]) k.turned([[0, 0], [0.13 * b, 0], [0.13 * b, 0.09 * b], [0.06 * b, 0.09 * b], [0.06 * b, 0.12 * b], [0, 0.12 * b]], { at: [-s * 0.045 * b, 0, z], roll: -s * SIDE, ...steel });
            });
            crank(`${name} rod`, { wheel, r: c, turn, how: 'round' });
            kit.part(`${name} great rod`, { at: [s * (out + 0.13 * b), r, cross] }, (k) => {
                k.beam([0, 0, 0], [0, 0, -far], { wide: 0.05 * b, thick: 0.12 * b, ...steel });
                for (const z of [0, -far]) k.turned([[0, 0], [0.12 * b, 0], [0.12 * b, 0.08 * b], [0, 0.08 * b]], { at: [-s * 0.04 * b, 0, z], roll: -s * SIDE, ...steel });
            });
            crank(`${name} great rod`, { wheel, r: c, turn, how: 'reach', far });
            kit.part(`${name} crosshead`, { at: [s * (out + 0.1 * b), r, cross] }, (k) => k.box([0.16 * b, 0.3 * b, 0.24 * b], { at: [0, 0, 0], ease: 0.02 * b, ...steel }));
            crank(`${name} crosshead`, { wheel, r: c, turn, how: 'slide' });
            for (const y of [-0.2, 0.2]) kit.box([0.12 * b, 0.05 * b, 1.35 * b], { at: [s * (out + 0.1 * b), r + y * b, cross + 0.02 * b], ...steel });
        }
        // Its frame, the boards along it over its wheels, and splashers over those that stand up through them.
        for (const s of [-1, 1]) {
            kit.box([0.05, 0.62 * b, front - back - 0.2], { at: [s * 0.62 * x, r + 0.1 * b, (front + back) / 2], ...black });
            kit.box([wide / 2 - 0.5 * b, 0.04, front + 2.8 * b], { at: [s * (wide / 2 + 0.5 * b) / 2, deck, (front - 2.8 * b) / 2], ...black });
            kit.box([0.03, 0.1, front + 2.8 * b], { at: [s * wide / 2, deck - 0.03, (front - 2.8 * b) / 2], ...trim });
            // A rail to hold by along the boiler.
            kit.tube([[s * 1.06 * b, mid + 0.35 * b, 2 * b], [s * 1.06 * b, mid + 0.35 * b, -1.6 * b]], 0.014, { of: 'bronze' });
        }
        // Its cab: floor, front and sides with their windows, roof; coal behind.
        // (One stands lower in it than the boards are, behind the wheels.)
        const floor = 2 * small + 0.16, head = Math.max(floor + 2.08, mid + 1.2 * b), tall = head - floor, deep = cabs - cabe, half = wide / 2;
        kit.box([wide, 0.06, cabs - back], { at: [0, floor, (cabs + back) / 2], ...black });
        for (const s of [-1, 1]) {
            kit.plate([[-deep / 2, 0], [deep / 2, 0], [deep / 2, tall], [-deep / 2, tall]], { holes: [[[-0.2 * deep, 0.5 * tall], [0.34 * deep, 0.5 * tall], [0.34 * deep, 0.84 * tall], [-0.2 * deep, 0.84 * tall]]], thick: 0.04, at: [s * half, floor, (cabs + cabe) / 2], yaw: -SIDE, ...paint });
            kit.tube([[s * (half + 0.03), floor + 0.1, cabe + 0.02], [s * (half + 0.03), floor + 0.75 * tall, cabe + 0.02]], 0.016, { of: 'bronze' });
        }
        const pane = (s) => [[s * 0.52 * half, 0.6 * tall], [s * 0.88 * half, 0.6 * tall], [s * 0.88 * half, 0.84 * tall], [s * 0.52 * half, 0.84 * tall]];
        kit.plate([[-half, 0], [half, 0], [half, tall], [-half, tall]], { holes: [pane(-1), pane(1)], thick: 0.04, at: [0, floor, cabs], ...paint });
        kit.sheet([0, 1].map((t) => Array.from({ length: 13 }, (_, i) => { const u = i / 6 - 1; return [u * (half + 0.1), head + 0.2 * (1 - u * u), cabs + 0.15 - t * (deep + 0.3)]; })), { ...black, thick: 0.04 });
        kit.box([0.62 * wide, 0.9, 0.3], { at: [0, floor + 0.45, cabs - 0.12], ease: 0.03, ...black });
        for (const [gx, gy] of [[-0.16, 0.7], [0.1, 0.78], [0.24, 0.62]]) kit.turned([[0, 0], [0.06, 0], [0.06, 0.03], [0, 0.035]], { at: [gx, floor + gy, cabs - 0.27], tilt: -SIDE, of: 'bronze' });
        kit.tube([[0.2, floor + 0.95, cabs - 0.2], [0.42, floor + 1.0, cabs - 0.35], [0.46, floor + 1.12, cabs - 0.36]], 0.014, { of: 'steel' });
        kit.seat({ at: [0.28 * wide, floor + 0.03, cabe + 0.42], high: 0.5, wide: 0.42, back: 0.3, tint: [0.2, 0.12, 0.07], name: 'driver' });
        kit.spot('fireman', [-0.28 * wide, floor + 0.03, cabe + 0.35]);
        const bin = 0.62 * tall;
        for (const s of [-1, 1]) kit.box([0.04, bin, cabe - back], { at: [s * half, floor + bin / 2, (cabe + back) / 2], ...paint });
        kit.box([wide, bin, 0.04], { at: [0, floor + bin / 2, back], ...paint });
        kit.box([wide, 0.8 * bin, 0.04], { at: [0, floor + 0.4 * bin, cabe], ...paint });
        for (let i = 0; i < 26; i++) kit.rock(0.2 + 0.12 * kit.chance(), { at: [(kit.chance() - 0.5) * (wide - 0.3), floor + bin * (0.82 + 0.26 * kit.chance()), back + 0.16 + kit.chance() * Math.max(0.05, cabe - back - 0.32)], of: 'slate', tint: [0.03, 0.03, 0.033], worn: 0.15 });
        // Before it: a lamp, the plate that clears the rails, a bell, and its number.
        buffers(kit, front, 1, r + 0.1 * b, wide * 0.94, trim);
        buffers(kit, back, -1, r + 0.1 * b, wide * 0.94, trim);
        kit.plate([[-0.46 * wide, 0], [0.46 * wide, 0], [0.34 * wide, 0.55 * r], [-0.34 * wide, 0.55 * r]], { thick: 0.04, at: [0, 0.14, front - 0.02], tilt: -0.35, ...trim });
        const lamp = [0, mid + 1.28 * b, 2.25 * b];
        kit.box([0.26 * b, 0.34 * b, 0.34 * b], { at: lamp, ease: 0.02, ...black });
        kit.turned([[0.2 * b, 0], [0.24 * b, 0.12 * b], [0.21 * b, 0.12 * b], [0.17 * b, 0.02 * b], [0, 0.02 * b]], { at: [0, lamp[1], lamp[2] + 0.17 * b], tilt: SIDE, of: 'bronze' });
        kit.ball([0.17 * b, 0.17 * b, 0.05 * b], { at: [0, lamp[1], lamp[2] + 0.22 * b], of: 'glow', tint: [1, 0.9, 0.66] });
        kit.light({ at: [0, lamp[1], lamp[2] + 1.4], color: [1, 0.88, 0.62], bright: 1.8, reach: 18 });
        kit.light({ at: [0, floor + 0.8, cabs - 0.6], color: [1, 0.45, 0.12], bright: 0.35, reach: 3 });
        kit.turned([[0.16 * b, 0], [0.13 * b, 0.05 * b], [0.09 * b, 0.2 * b], [0.04 * b, 0.26 * b], [0, 0.27 * b]], { at: [0, mid + 1.08 * b, -1.1 * b], of: 'gold' });
        kit.tube([[-0.22 * b, mid + 0.95 * b, -1.1 * b], [-0.22 * b, mid + 1.4 * b, -1.1 * b], [0.22 * b, mid + 1.4 * b, -1.1 * b], [0.22 * b, mid + 0.95 * b, -1.1 * b]], 0.03 * b, iron);
        kit.spot('hitch', [0, r, front + 0.35]);
        kit.spot('coupling', [0, r, back - 0.35]);
        return { long: Math.round((front - back) * 100) / 100 };
    }

    function car() {
        const L = want.number(o.long ?? LONG[kind], "train's long", 2.4, 14), r = 0.3, wide = gauge + 0.75, floor = 2 * r + 0.2, half = wide / 2, bogies = L > 5.5 ? [-L / 2 + 1.25, L / 2 - 1.25] : [0], apart = L > 5.5 ? 0.5 : 0.28 * L, steel = { of: 'iron' };
        for (const z of bogies) {
            for (const e of [-apart, apart]) { for (const s of [-1, 1]) kit.wheel({ at: [s * gauge / 2, r, z + e], r, broad: 0.09, kind: 'iron', spokes: 8, tint: [0.12, 0.12, 0.13] }); kit.tube([[-gauge / 2, r, z + e], [gauge / 2, r, z + e]], 0.045, steel); }
            for (const s of [-1, 1]) { kit.box([0.06, 0.16, 2 * apart + 0.36], { at: [s * (gauge / 2 + 0.14), r + 0.1, z], ease: 0.01, ...black }); for (const e of [-apart, apart]) kit.box([0.1, 0.2, 0.2], { at: [s * (gauge / 2 + 0.16), r, z + e], ease: 0.03, ...steel }); }
        }
        for (const s of [-1, 1]) kit.box([0.1, 0.2, L], { at: [s * 0.34 * wide, floor - 0.13, 0], ...black });
        kit.box([wide, 0.07, L], { at: [0, floor, 0], of: 'oak', tint: [0.3, 0.2, 0.12] });
        for (const w of [-1, 1]) buffers(kit, w * L / 2, w, floor - 0.12, wide * 0.94, black);
        if (kind === 'wagon') {
            const high = 0.95;
            for (let i = 0; i < 4; i++) { const y = floor + 0.04 + (i + 0.5) * high / 4; for (const s of [-1, 1]) { kit.box([0.05, high / 4 - 0.015, L], { at: [s * half, y, 0], of: 'oak', tint: paint.tint }); kit.box([wide, high / 4 - 0.015, 0.05], { at: [0, y, s * (L / 2 - 0.025)], of: 'oak', tint: paint.tint }); } }
            for (const s of [-1, 1]) for (const z of [-0.47, -0.17, 0.17, 0.47]) kit.box([0.05, high + 0.1, 0.08], { at: [s * (half + 0.045), floor + high / 2, z * L], ...steel });
            const load = o.load ?? 'coal', LOADS = { coal: ['slate', [0.03, 0.03, 0.033]], stone: ['stone', null], gold: ['gold', null], none: null };
            if (!(load in LOADS)) throw new TypeError(`train's load must be one of ${Object.keys(LOADS).join(', ')}, not ${say(load)}`);
            if (LOADS[load]) {
                const [of, tint] = LOADS[load];
                kit.box([wide - 0.1, 0.5, L - 0.12], { at: [0, floor + 0.4, 0], of, ...(tint ? { tint } : {}) });
                for (let i = 0; i < 90; i++) { const u = 2 * kit.chance() - 1, v = 2 * kit.chance() - 1; kit.rock(0.22 + 0.16 * kit.chance(), { at: [u * (half - 0.17), floor + 0.62 + 0.42 * (1 - u * u) * (1 - v * v), v * (L / 2 - 0.2)], of, ...(tint ? { tint } : {}), worn: 0.15 }); }
            }
            kit.spot('bed', [0, floor + (LOADS[load] ? 1.05 : 0.04), 0]);
        } else {
            // Sides with a row of windows over their panels, ends with a door, and a roof over it all.
            const high = 2.05, lower = 0.95, n = Math.max(2, Math.round((L - 0.5) / 0.95)), each = (L - 0.5) / n, hole = (a, b, y0, y1) => [[a, y0], [b, y0], [b, y1], [a, y1]], glaze = Array.from({ length: n }, (_, i) => hole(-L / 2 + 0.25 + i * each + 0.1, -L / 2 + 0.25 + (i + 1) * each - 0.1, lower, 1.72));
            for (const s of [-1, 1]) {
                kit.plate([[-L / 2, 0], [L / 2, 0], [L / 2, high], [-L / 2, high]], { holes: glaze, thick: 0.05, at: [s * half, floor, 0], yaw: -SIDE, ...paint });
                for (const [y, h] of [[0.08, 0.04], [lower - 0.07, 0.035], [1.8, 0.035]]) kit.box([0.02, h, L], { at: [s * (half + 0.03), floor + y, 0], ...trim });
                kit.plate([[-half, 0], [half, 0], [half, high], [-half, high]], { holes: [hole(-0.36, 0.36, 0.04, 1.86)], thick: 0.05, at: [0, floor, s * (L / 2 - 0.03)], ...paint });
                // Benches across, two and two that face each other, and a way between.
                for (let i = 0; i < n; i++) { const z = -L / 2 + 0.25 + (i + 0.5) * each; kit.seat({ at: [s * (half - 0.36), floor + 0.04, z], high: 0.45, wide: 0.56, back: 0.55, tint: [0.12, 0.2, 0.32], name: `seat ${2 * i + (s > 0 ? 1 : 2)}` }); }
            }
            const top = (u, out = 0) => floor + high + 0.02 + (0.34 + out) * (1 - Math.abs(u) ** 2.4);
            kit.sheet([-1, -0.5, 0, 0.5, 1].map((t) => Array.from({ length: 17 }, (_, i) => { const u = i / 8 - 1; return [u * (half + 0.09), top(u), t * (L / 2 + 0.16)]; })), { of: 'enamel', tint: o.roof ?? [0.5, 0.49, 0.45], thick: 0.045, smooth: false });
            for (const s of [-1, 1]) kit.plate(Array.from({ length: 13 }, (_, i) => { const u = 1 - i / 6; return [u * half, top(u) - floor - 0.03]; }), { thick: 0.04, at: [0, floor, s * (L / 2 - 0.03)], ...paint });
            for (const z of [-0.25, 0.25]) { kit.turned([[0, 0], [0.07, 0], [0.09, 0.08], [0.03, 0.14], [0, 0.14]], { at: [0, floor + high + 0.14, z * L], of: 'bronze' }); kit.ball(0.06, { at: [0, floor + high + 0.1, z * L], of: 'glow', tint: [1, 0.8, 0.5] }); kit.light({ at: [0, floor + high - 0.12, z * L], color: [1, 0.79, 0.5], bright: 0.7, reach: 5 }); }
        }
        kit.spot('hitch', [0, r, L / 2 + 0.35]);
        kit.spot('coupling', [0, r, -L / 2 - 0.35]);
        return { long: L };
    }
}

/** Lay rails over the ground with `kit`: sleepers, and on them two rails, along `line`, [x, z] points, all round if it ends where it began; or in a ring `wide` by `deep`. Returns { long, line }. */
export function rails(kit, o, want, say) {
    known(o, 'rails', ['line', 'wide', 'deep', 'gauge', 'tint'], say);
    const wide = want.number(o.wide ?? 34, "rails' wide", 12, 110) / 2, deep = want.number(o.deep ?? 24, "rails' deep", 12, 110) / 2;
    const line = o.line ?? Array.from({ length: 17 }, (_, i) => { const a = TURN * (i % 16) / 16, p = (v) => Math.sign(v) * Math.abs(v) ** 0.8; return [Math.round(wide * p(Math.cos(a)) * 100) / 100, Math.round(deep * p(Math.sin(a)) * 100) / 100]; });
    if (!Array.isArray(line) || line.length < 2 || line.length > 60) throw new TypeError(`rails: their line must be 2 to 60 points [x, z] on the ground, not ${say(line)}`);
    const at = line.map((p, i) => { if (!Array.isArray(p) || p.length < 2) throw new TypeError(`rails' point ${i} must be [x, z], not ${say(p)}`); return [want.number(p[0], `rails' point ${i}'s x`, -60, 60), want.number(p.at(-1), `rails' point ${i}'s z`, -60, 60)]; });
    const gauge = want.number(o.gauge ?? GAUGE, "rails' gauge", 0.5, 2), track = curveOf(at), { pts, run, long, ring } = track;
    if (long < 2) throw new RangeError(`rails: they are ${say(long)} m long; lay 2 m at least`);
    const way = (i) => { const [a, b] = [pts[Math.max(0, i - 1)], pts[Math.min(pts.length - 1, i + 1)]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    const many = Math.max(2, Math.min(520, Math.round(long / 0.62))), wood = { of: 'oak', tint: o.tint ?? [0.2, 0.14, 0.09] };
    let k = 0;
    for (let i = 0; i < many; i++) {
        const s = (i + 0.5) * long / many;
        while (k < run.length - 2 && run[k + 1] < s) k++;
        const t = (s - run[k]) / (run[k + 1] - run[k] || 1), x = pts[k][0] + t * (pts[k + 1][0] - pts[k][0]), z = pts[k][1] + t * (pts[k + 1][1] - pts[k][1]), [dx, dz] = way(k), h = gauge / 2 + 0.26, end = (q) => [x + q * h * dz, kit.ground(x + q * h * dz, z - q * h * dx) - 0.025, z - q * h * dx];
        kit.beam(end(-1), end(1), { wide: 0.2, thick: 0.13, ...wood });
    }
    // Each rail, in lengths of a few metres, its foot broader than its head.
    for (const s of [-1, 1]) {
        const all = pts.map(([x, z], i) => { const [dx, dz] = ring && (i === 0 || i === pts.length - 1) ? way2(pts) : way(i), q = s * gauge / 2; return [x + q * dz, z - q * dx]; }), step = 40;
        for (let i = 0; i < all.length - 1; i += step) {
            const part = all.slice(i, i + step + 1);
            if (part.length < 2) break;
            const row = (out, y) => part.map(([x, z], j) => { const [dx, dz] = way(Math.min(pts.length - 1, i + j)); return [x + out * dz, kit.ground(x, z) + y, z - out * dx]; });
            // (Its two sides and its top, in one skin.)
            kit.sheet([row(-0.05, 0.035), row(-0.015, 0.05), row(-0.022, 0.1), row(0.022, 0.1), row(0.015, 0.05), row(0.05, 0.035)], { of: 'steel', tint: [0.42, 0.38, 0.35], thick: 0.004, smooth: false });
        }
    }
    return { long: Math.round(long * 10) / 10, line: at };
}
/** The way a ring goes where it closes. */
const way2 = (pts) => { const a = pts.at(-2), b = pts[1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
