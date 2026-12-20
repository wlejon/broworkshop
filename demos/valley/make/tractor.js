// tractor.js — what goes slowly and pulls: a steam roller on its rolls, a
// traction engine on its great wheels, whose piston and flywheel go as they
// turn, geared down; and a farm's tractor with its engine bare.
import { known } from "/app/make/parts.js";

const KNOWN = ['kind', 'long', 'tint', 'trim', 'roof', 'engine'], SIDE = Math.PI / 2, TURN = 2 * Math.PI;
/** The kinds of it, each with how long it is, m, if that is not said. */
export const TRACTORS = { roller: 4.9, steam: 4.8, farm: 3.4 };
/** How many times round its flywheel goes to once of its wheels. */
const GEAR = 9;

/** Make the tractor `o` with `kit`, its front at +z. Returns { long }. `crank(name, how)` has a part go with a wheel, `round(name, r)` tells how large a wheel is. */
export function tractor(kit, o, want, say, { crank, round }) {
    known(o, 'tractor', KNOWN, say);
    const kind = o.kind ?? 'farm';
    if (!Object.hasOwn(TRACTORS, kind)) throw new TypeError(`tractor's kind must be one of ${Object.keys(TRACTORS).join(', ')}, not ${say(kind)}`);
    const L = want.number(o.long ?? TRACTORS[kind], "tractor's long", 1.5, 14), u = L / TRACTORS[kind], p = (x, y, z) => [x * u, y * u, z * u];
    const paint = { of: 'enamel', tint: o.tint ?? { roller: [0.1, 0.24, 0.1], steam: [0.36, 0.07, 0.06], farm: [0.75, 0.12, 0.05] }[kind] }, trim = { of: 'enamel', tint: o.trim ?? (kind === 'farm' ? [0.85, 0.75, 0.5] : [0.72, 0.1, 0.06]) }, iron = { of: 'iron' }, steel = { of: 'steel' }, brass = { of: 'gold' }, black = { of: 'enamel', tint: [0.03, 0.03, 0.033] };
    const turned = (list, at, more) => kit.turned(list.map(([r, y]) => [r * u, y * u]), { at: p(...at), ...more }), box = (size, at, more) => kit.box(p(...size), { at: p(...at), ...more }), tube = (line, r, more) => kit.tube(line.map((q) => p(...q)), r * u, more);
    /** A wheel of it at `at`, `r` and `broad`, with `grip`: 'smooth', 'strakes' of iron across it, or 'lugs' of a tyre. */
    const wheel = (name, at, r, broad, grip, spokes = 12) => {
        const h = broad / 2, lay = { roll: SIDE }, ring = (k, list, more) => k.turned(list.map(([a, y]) => [a * u, y * u]), { ...lay, ...more }), on = (a, d, x) => p(x, d * Math.cos(a), d * Math.sin(a));
        kit.part(name, { at: p(...at) }, (k) => {
            if (grip === 'lugs') {
                const q = 0.6 * r;
                ring(k, [[q, -0.75 * h], [0.82 * r, -h], [0.93 * r, -0.9 * h], [0.95 * r, 0], [0.93 * r, 0.9 * h], [0.82 * r, h], [q, 0.75 * h]], { of: 'rubber' });
                // (Its lugs, in a herringbone that meets at its middle.)
                for (let i = 0; i < 22; i++) for (const s of [-1, 1]) { const a = TURN * (i + (s > 0 ? 0.5 : 0)) / 22; k.beam(on(a, 0.965 * r, 0.02 * s), on(a - 0.17, 0.95 * r, s * 0.95 * h), { wide: 0.05 * r * u, thick: 0.075 * r * u, of: 'rubber' }); }
                ring(k, [[0, -0.12 * h], [0.5 * q, -0.1 * h], [0.75 * q, 0.2 * h], [1.02 * q, 0.35 * h], [1.02 * q, 0.5 * h], [0.7 * q, 0.35 * h], [0.45 * q, 0.1 * h], [0, 0.1 * h]], trim);
                ring(k, [[1.03 * q, -0.76 * h], [0.95 * q, -0.6 * h], [0.95 * q, 0.6 * h], [1.03 * q, 0.76 * h]], trim);
                ring(k, [[0, -0.5 * h], [0.2 * q, -0.5 * h], [0.2 * q, 0.5 * h], [0, 0.5 * h]], iron);
                for (let i = 0; i < 6; i++) { const a = TURN * i / 6; k.ball(0.035 * r * u, { at: on(a, 0.35 * q, (Math.sign(at[0]) || 1) * 0.16 * h), ...steel }); }
                return;
            }
            const t = 0.045 * r + 0.01;
            ring(k, [[r - t, -h], [r, -h], [r, h], [r - t, h], [r - t, -h]], grip === 'smooth' ? steel : { of: 'iron' });
            if (grip === 'strakes') for (let i = 0; i < 26; i++) { const a = TURN * i / 26; k.beam(on(a, r + 0.008, -0.96 * h), on(a + 0.16, r + 0.008, 0.96 * h), { wide: 0.05 * u, thick: 0.03 * u, ...iron }); }
            for (const s of [-1, 1]) {
                for (let i = 0; i < spokes; i++) { const a = TURN * (i + (s > 0 ? 0.5 : 0)) / spokes; k.beam(on(a, 0.14 * r, s * 0.95 * h), on(a, r - 0.8 * t, s * 0.55 * h), { wide: 0.07 * r * u, thick: 0.022 * u, ...trim }); }
                ring(k, [[0, s * 0.6 * h], [0.2 * r, s * 0.6 * h], [0.2 * r, s * 1.0 * h], [0.1 * r, s * 1.0 * h], [0.1 * r, s * 1.16 * h], [0, s * 1.18 * h]], brass);
            }
        });
        round(name, r * u);
        return name;
    };
    /** Its wheel to steer by, at `at` on a post from `foot`. */
    const steering = (at, foot, r = 0.2) => {
        kit.beam(p(...foot), p(...at), { wide: 0.045 * u, round: true, ...steel });
        kit.part('steering', { at: p(...at) }, (k) => {
            k.tube(Array.from({ length: 18 }, (_, i) => p(r * Math.cos(TURN * i / 18), r * Math.sin(TURN * i / 18), 0)), 0.014 * u, { closed: true, ...black });
            for (const a of [0, 2.1, 4.2]) k.beam([0, 0, 0], p(r * Math.cos(a), r * Math.sin(a), 0), { wide: 0.028 * u, thick: 0.012 * u, ...steel });
            k.tube([p(0.85 * r, 0, 0), p(0.85 * r, 0, -0.09)], 0.016 * u, { of: 'oak' });
        });
    };
    /** Its lamp at `at`, looking forward. */
    const lamp = (at, r = 0.09) => {
        turned([[0, -0.1], [0.6 * r, -0.09], [r, 0.02], [1.08 * r, 0.04], [0.9 * r, 0.04], [0, 0.0]], at, { tilt: SIDE, ...brass });
        kit.ball(p(0.85 * r, 0.85 * r, 0.02), { at: p(at[0], at[1], at[2] + 0.035), of: 'glow', tint: [1, 0.9, 0.66] });
        kit.light({ at: p(at[0], at[1], at[2] + 0.9), color: [1, 0.88, 0.62], bright: 1, reach: 12 });
    };
    if (kind === 'farm') farm(); else steam();
    return { long: L };

    function steam() {
        const rolls = kind === 'roller', R = 0.88, back = -0.85, fore = 1.85, r = rolls ? 0.6 : 0.56, y = 1.42, b = 0.4, shaft = [2.12, -0.35], top = 3.2;
        kit.engine({ fuel: 'steam', cylinders: 1, power: 45, gears: 2, muffled: 0.3, ...o.engine, at: p(0, y - b, 0), hidden: true, mass: Math.min(60000, Math.round(10000 * u ** 3)) });
        // Its wheels: two great ones behind; before, a roll in its yoke, or two that steer.
        const great = [-1, 1].map((s) => wheel(s > 0 ? 'wheel left' : 'wheel right', [s * (rolls ? 0.86 : 0.88), R, back], R, rolls ? 0.46 : 0.42, rolls ? 'smooth' : 'strakes'))[1];
        tube([[-0.98, R, back], [0.98, R, back]], 0.06, iron);
        if (rolls) {
            wheel('wheel front', [0, r, fore], r, 1.15, 'smooth', 10);
            kit.part('fork', { at: p(0, r, fore) }, (k) => {
                for (const s of [-1, 1]) { k.beam(p(s * 0.66, 0, 0), p(s * 0.66, 0.68, 0), { wide: 0.07 * u, thick: 0.16 * u, ...paint }); k.turned([[0, 0], [0.1 * u, 0], [0.1 * u, 0.05 * u], [0, 0.05 * u]], { at: p(s * 0.69, 0, 0), roll: -s * SIDE, ...brass }); }
                k.beam(p(-0.69, 0.7, 0), p(0.69, 0.7, 0), { wide: 0.2 * u, thick: 0.1 * u, ...paint });
                k.turned([[0, 0.72], [0.17, 0.72], [0.13, 0.86], [0, 0.86]].map(([a, c]) => [a * u, c * u]), paint);
            });
        } else {
            for (const s of [-1, 1]) wheel(s > 0 ? 'wheel front left' : 'wheel front right', [s * 0.62, r, fore], r, 0.24, 'smooth', 10);
            tube([[-0.66, r, fore], [0.66, r, fore]], 0.05, iron);
            kit.beam(p(0, r, fore), p(0, y - b + 0.05, fore), { wide: 0.18 * u, thick: 0.2 * u, ...paint });
        }
        // Its boiler, lagged and banded, to the smokebox over its front; the saddle that bears on the yoke; its door.
        turned([[0, -0.75], [b, -0.75], [b, 1.35], [1.05 * b, 1.36], [1.05 * b, 2.02], [0.95 * b, 2.06], [0.3 * b, 2.14], [0, 2.15]], [0, y, 0], { tilt: SIDE, ...paint });
        turned([[1.06 * b, 1.37], [1.065 * b, 1.4], [1.065 * b, 1.98], [1.04 * b, 2.04], [0.96 * b, 2.065]], [0, y, 0], { tilt: SIDE, ...black });
        for (const z of [-0.1, 0.4, 0.9, 1.33]) turned([[1.005 * b, z - 0.025], [1.04 * b, z], [1.005 * b, z + 0.025]], [0, y, 0], { tilt: SIDE, ...brass });
        if (rolls) box([0.5, 0.3, 0.5], [0, y - 0.1, fore], { ease: 0.04 * u, ...black });
        tube([[0, y, 2.15], [0, y, 2.22]], 0.05, brass);
        tube([[-0.12, y, 2.2], [0.12, y, 2.2]], 0.016, steel);
        // Its firebox, between its wheels, with plates at its sides that bear its shaft and its axle.
        box([1.02 * 2 * b, 1.25, 0.85], [0, y - 0.28, -0.72], { ease: 0.05 * u, ...paint });
        for (const s of [-1, 1]) kit.plate([[-1.3, 0.7], [-0.2, 0.7], [-0.02, 1.35], [-0.12, shaft[0] + 0.16], [-0.58, shaft[0] + 0.16], [-0.75, 1.75], [-1.3, 1.55]].map(([z, c]) => [z * u, c * u]), { thick: 0.04 * u, at: p(s * 0.46, 0, 0), yaw: -SIDE, ...paint });
        // Its chimney, capped with bronze, and its smoke.
        const stack = [0, y + b - 0.04, 1.7];
        turned([[0.24, 0], [0.15, 0.1], [0.13, 0.2], [0.125, 1.2], [0.13, 1.22]], stack, black);
        turned([[0.13, 1.18], [0.2, 1.27], [0.21, 1.36], [0.17, 1.4], [0.13, 1.37], [0.12, 1.25], [0, 1.2]], stack, { of: 'bronze' });
        kit.smoke({ at: p(stack[0], stack[1] + 1.4, stack[2]), wide: 0.28 * u, tall: 4, thick: 0.8, dark: 0.5, steam: 0.35 });
        // Its cylinder on its back, in line with its shaft; the bars its crosshead slides on; its valve chest and safety valve.
        const cyl = 1.05, cross = 0.5, throwing = 0.13, far = cross - shaft[1];
        box([0.44, 0.34, 0.5], [0, y + b + 0.12, cyl], { ease: 0.05 * u, ...paint });
        turned([[0, -0.3], [0.17, -0.3], [0.17, 0.3], [0, 0.3]], [0.02, shaft[0], cyl], { tilt: SIDE, ...paint });
        for (const z of [-0.31, 0.31]) turned([[0, z - 0.02], [0.19, z - 0.02], [0.19, z + 0.02], [0, z + 0.02]], [0.02, shaft[0], cyl], { tilt: SIDE, ...brass });
        box([0.16, 0.2, 0.4], [-0.22, shaft[0], cyl], { ease: 0.02 * u, ...black });
        turned([[0, 0], [0.07, 0], [0.05, 0.12], [0.07, 0.14], [0.05, 0.22], [0, 0.23]], [0.02, shaft[0] + 0.16, cyl + 0.05], brass);
        for (const c of [-0.09, 0.09]) box([0.06, 0.025, 0.62], [0.02, shaft[0] + c, cross], steel);
        for (const z of [0.2, 0.78]) box([0.09, 0.42, 0.04], [0.02, shaft[0] - 0.12, z], iron);
        // Its shaft across it, its flywheel at its left, its gears at its right, under a guard.
        tube([[-0.7, shaft[0], shaft[1]], [0.78, shaft[0], shaft[1]]], 0.045, steel);
        kit.part('flywheel', { at: p(0.72, ...shaft) }, (k) => {
            const ring = (list, more) => k.turned(list.map(([a, c]) => [a * u, c * u]), { roll: SIDE, ...more }), F = 0.56;
            ring([[F - 0.07, -0.07], [F, -0.07], [F, 0.07], [F - 0.07, 0.07], [F - 0.07, -0.07]], steel);
            ring([[F - 0.1, -0.05], [F - 0.068, -0.06], [F - 0.068, 0.06], [F - 0.1, 0.05], [F - 0.1, -0.05]], trim);
            for (let i = 0; i < 6; i++) { const a = TURN * i / 6; k.beam(p(0, 0.06 * Math.cos(a), 0.06 * Math.sin(a)), p(0, (F - 0.08) * Math.cos(a), (F - 0.08) * Math.sin(a)), { wide: 0.075 * u, thick: 0.04 * u, ...trim }); }
            ring([[0, -0.1], [0.1, -0.1], [0.1, 0.1], [0, 0.1]], trim);
        });
        crank('flywheel', { wheel: great, gear: GEAR, how: 'turns' });
        kit.part('crank', { at: p(0.02, ...shaft) }, (k) => {
            for (const s of [-1, 1]) k.beam(p(s * 0.06, -0.09, 0), p(s * 0.06, throwing + 0.05, 0), { wide: 0.04 * u, thick: 0.1 * u, ...steel });
            k.tube([p(-0.07, throwing, 0), p(0.07, throwing, 0)], 0.035 * u, steel);
        });
        crank('crank', { wheel: great, gear: GEAR, how: 'turns' });
        kit.part('crosshead', { at: p(0.02, shaft[0], cross) }, (k) => { k.box(p(0.09, 0.13, 0.13), { ease: 0.01 * u, ...steel }); k.tube([p(0, 0, 0), p(0, 0, cyl - 0.3 - cross + throwing)], 0.022 * u, steel); });
        crank('crosshead', { wheel: great, gear: GEAR, r: throwing * u, turn: 0, how: 'slide' });
        kit.part('great rod', { at: p(0.02, shaft[0], cross) }, (k) => { k.beam(p(0, 0, 0), p(0, 0, -far), { wide: 0.045 * u, thick: 0.07 * u, ...steel }); for (const z of [0, -far]) k.turned([[0, -0.035], [0.065, -0.035], [0.065, 0.035], [0, 0.035]].map(([a, c]) => [a * u, c * u]), { at: p(0, 0, z), roll: SIDE, ...brass }); });
        crank('great rod', { wheel: great, gear: GEAR, r: throwing * u, turn: 0, how: 'reach', far: far * u });
        box([0.1, 0.62, 0.62], [-0.6, 1.72, -0.5], { ease: 0.1 * u, ...paint });
        // Behind: the boards one stands on, water and coal round them, a bench, and what it is worked by.
        const floor = 0.72, end = -2.35;
        box([1.0, 0.05, 1.3], [0, floor, (end - 1.1) / 2], { of: 'oak', tint: [0.22, 0.14, 0.08] });
        for (const s of [-1, 1]) box([0.05, 0.62, 1.1], [s * 0.52, floor + 0.28, end + 0.55], paint);
        box([1.09, 0.95, 0.05], [0, floor + 0.35, end], paint);
        box([1.09, 0.5, 0.05], [0, floor + 0.2, end + 0.42], paint);
        for (let i = 0; i < 12; i++) kit.rock((0.16 + 0.08 * kit.chance()) * u, { at: p((kit.chance() - 0.5) * 0.85, floor + 0.46 + 0.12 * kit.chance(), end + 0.12 + 0.2 * kit.chance()), of: 'slate', tint: [0.03, 0.03, 0.033], worn: 0.15 });
        kit.seat({ at: p(0.2, floor, end + 0.68), high: 0.62 * u, wide: 0.44 * u, back: 0.22 * u, tint: [0.2, 0.12, 0.07], name: 'driver' });
        kit.spot('seat 1', p(-0.3, floor + 0.03, end + 0.72));
        steering([0.2, floor + 1.0, -1.28], [0.2, y - 0.1, -0.95]);
        for (const [x, h] of [[-0.12, 1.1], [-0.24, 0.95]]) { tube([[x, floor, -1.22], [x, floor + h, -1.34]], 0.014, steel); kit.ball(0.028 * u, { at: p(x, floor + h, -1.34), ...brass }); }
        turned([[0, 0], [0.09, 0], [0.09, 0.03], [0, 0.035]], [-0.16, y + 0.3, -1.17], { tilt: -SIDE, ...brass });
        for (const s of [-1, 1]) tube([[s * 0.53, floor + 0.6, end + 1.1], [s * 0.53, floor + 1.05, end + 1.0], [s * 0.53, floor + 0.95, end]], 0.018, steel);
        // Its roof, on its posts, with a board along each side.
        const ends = [1.4, end + 0.05], half = 0.95;
        for (const s of [-1, 1]) {
            tube([[s * 0.38, y + 0.1, 1.15], [s * 0.6, y + 0.6, 1.12], [s * 0.6, top + 0.03, 1.1]], 0.025, steel);
            tube([[s * 0.53, floor + 0.9, end + 0.02], [s * 0.6, top + 0.03, end + 0.2]], 0.025, steel);
            box([0.03, 0.16, ends[0] - ends[1]], [s * half, top - 0.02, (ends[0] + ends[1]) / 2], paint);
        }
        for (const z of [1.1, end + 0.2]) tube([[-half, top + 0.01, z], [-0.5 * half, top + 0.13, z], [0, top + 0.17, z], [0.5 * half, top + 0.13, z], [half, top + 0.01, z]], 0.022, steel);
        kit.sheet([0, 1].map((t) => Array.from({ length: 13 }, (_, i) => { const q = i / 6 - 1; return p(q * (half + 0.03), top + 0.16 * (1 - q * q) + 0.04, ends[0] + t * (ends[1] - ends[0])); })), { of: 'enamel', tint: o.roof ?? [0.72, 0.68, 0.56], thick: 0.035 * u });
        lamp([0, y + 0.1, 2.28]);
        kit.spot('hitch', p(0, 0.62, end - 0.12));
    }

    function farm() {
        const R = 0.74, r = 0.4, back = -0.72, fore = 1.3, hood = [1.12, 1.42];
        const block = kit.engine({ fuel: 'diesel', cylinders: 3, litres: 2.6, gears: 4, muffled: 0.35, size: 1.25 * u, tint: [0.3, 0.31, 0.33], trim: paint.tint, ...o.engine, at: p(0, 0.5, 0.72), mass: Math.round(2200 * u ** 3) });
        for (const s of [-1, 1]) wheel(s > 0 ? 'wheel left' : 'wheel right', [s * 0.68, R, back], R, 0.4, 'lugs');
        for (const s of [-1, 1]) wheel(s > 0 ? 'wheel front left' : 'wheel front right', [s * 0.6, r, fore], r, 0.2, 'lugs');
        // What joins its axles: its gearbox behind its engine, a bar each side of that, and the axle it steers by.
        kit.loft([[-1.0, 0.36, 0.34, 0.74], [-0.72, 0.5, 0.5, 0.76], [-0.35, 0.36, 0.42, 0.74], [0.2, 0.34, 0.5, 0.78]].map((q) => q.map((v) => v * u)), { square: 0.6, of: 'enamel', tint: [0.2, 0.2, 0.21] });
        tube([[-0.66, R, back], [0.66, R, back]], 0.09, black);
        for (const s of [-1, 1]) box([0.06, 0.12, 1.5], [s * 0.2, 0.6, 0.78], black);
        tube([[-0.56, r + 0.02, fore], [-0.3, 0.52, fore], [0.3, 0.52, fore], [0.56, r + 0.02, fore]], 0.045, black);
        box([0.4, 0.16, 0.2], [0, 0.58, fore], { ease: 0.02 * u, ...black });
        // Its bonnet over its engine, open at its sides, behind its grille; its tank, its dash.
        kit.loft([[0.02, 0.5, 0.3, 1.28], [0.3, 0.5, 0.31, 1.28], [1.1, 0.46, 0.28, 1.27], [1.46, 0.42, 0.25, 1.25]].map((q) => q.map((v) => v * u)), { square: 0.7, ...paint });
        box([0.44, 0.78, 0.12], [0, 0.98, 1.46], { ease: 0.05 * u, ...paint });
        for (let i = 0; i < 9; i++) box([0.32, 0.018, 0.02], [0, 0.68 + 0.06 * i, 1.53], steel);
        box([0.46, 0.6, 0.04], [0, 1.0, 0.1], black);
        for (const x of [-0.1, 0.1]) turned([[0, 0], [0.055, 0], [0.055, 0.015], [0, 0.015]], [x, 1.27, 0.015], { tilt: -SIDE, of: 'bone' });
        // Its exhaust, up beside its bonnet, with the flap at its end.
        tube([[0.28, 0.98, 0.9], [0.31, 1.05, 0.9], [0.31, 1.2, 0.9]], 0.035, steel);
        turned([[0, 0], [0.04, 0], [0.065, 0.05], [0.065, 0.4], [0.04, 0.45], [0.035, 0.85], [0, 0.85]], [0.31, 1.18, 0.9], black);
        kit.smoke({ at: p(0.31, 2.05, 0.9), wide: 0.07 * u, tall: 1.2, thick: 0.3, dark: 0.6 });
        // Guards over its great wheels, a seat on its spring between them, boards to stand on.
        for (const s of [-1, 1]) {
            kit.sheet([0.46, 0.92].map((x) => Array.from({ length: 13 }, (_, i) => { const a = -1.15 + 2.1 * i / 12, g = R + 0.1; return p(s * x, R + g * Math.cos(a), back + g * Math.sin(a)); })), { ...paint, thick: 0.03 * u });
            kit.plate([...Array.from({ length: 13 }, (_, i) => { const a = -1.15 + 2.1 * i / 12, g = R + 0.1; return [(back + g * Math.sin(a)) * u, (R + g * Math.cos(a)) * u]; }), [(back + 0.45) * u, 0.75 * u], [(back - 0.45) * u, 0.75 * u]], { thick: 0.025 * u, at: p(s * 0.46, 0, 0), yaw: -SIDE, ...paint });
            box([0.3, 0.04, 0.5], [s * 0.36, 0.56, 0.1], black);
            lamp([s * 0.33, 1.18, 1.46], 0.075);
        }
        kit.seat({ at: p(0, 0.98, back + 0.06), high: 0.16 * u, wide: 0.46 * u, back: 0.24 * u, tint: [0.12, 0.1, 0.09], name: 'driver' });
        tube([[0, 0.9, back - 0.1], [0, 1.0, back + 0.02]], 0.06, iron);
        steering([0, 1.5, -0.2], [0, 1.2, 0.1], 0.19);
        for (const [x, h] of [[-0.14, 0.5], [0.14, 0.42]]) { tube([[x, 0.85, -0.2], [x, 0.85 + h, -0.28]], 0.012, steel); kit.ball(0.026 * u, { at: p(x, 0.85 + h, -0.28), ...black }); }
        // Its drawbar, and the arms that lift what it draws.
        box([0.1, 0.05, 0.5], [0, 0.5, -1.2], iron);
        for (const s of [-1, 1]) tube([[s * 0.2, 0.55, -0.95], [s * 0.3, 0.5, -1.45]], 0.025, iron);
        kit.spot('hitch', p(0, 0.5, -1.5));
        return block;
    }
}
