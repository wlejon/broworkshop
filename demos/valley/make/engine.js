// engine.js — an engine from its numbers: its cylinders in a line, a vee, flat
// or round about, as large as its litres make them; or a boiler with its
// pistons, an electric motor, a jet. Its numbers are the thing's `works`, by
// which it pulls (world/works.js) and is heard (sounds/engines.js).
import { known } from "/app/make/parts.js";

const KNOWN = ['at', 'fuel', 'cylinders', 'layout', 'litres', 'power', 'idle', 'redline', 'muffled', 'pipe', 'gears', 'mass', 'tint', 'trim', 'size', 'hidden', 'trumpets', 'fan'];
export const FUELS = ['petrol', 'diesel', 'steam', 'electric', 'jet'], LAYOUTS = ['line', 'vee', 'flat', 'radial'];
const SIDE = Math.PI / 2, TURN = 2 * Math.PI;

/** The numbers of the engine `o`, with those it was not told of as such an engine has them. */
export function numbersOf(o, want, say) {
    const fuel = o.fuel ?? 'petrol', burns = fuel === 'petrol' || fuel === 'diesel';
    if (!FUELS.includes(fuel)) throw new TypeError(`engine: there is no fuel ${say(fuel)}; there are ${FUELS.join(', ')}`);
    const cylinders = fuel === 'electric' || fuel === 'jet' ? 0 : Math.round(want.number(o.cylinders ?? (fuel === 'steam' ? 2 : 4), "engine's cylinders", 1, 18));
    const layout = cylinders ? o.layout ?? (cylinders > 6 && cylinders % 2 === 0 ? 'vee' : 'line') : 'line';
    if (!LAYOUTS.includes(layout)) throw new TypeError(`engine: there is no layout ${say(layout)}; there are ${LAYOUTS.join(', ')}`);
    if ((layout === 'vee' || layout === 'flat') && cylinders % 2) throw new RangeError(`engine: a ${layout} has an even number of cylinders, not ${cylinders}`);
    const litres = want.number(o.litres ?? (burns ? 0.5 * cylinders : 6), "engine's litres", 0.02, 60);
    // (Small cylinders turn fast, and large ones slowly.)
    const each = burns ? litres / cylinders : 1, quick = Math.max(0.35, Math.min(2.2, (0.5 / each) ** 0.33));
    const [idle, redline] = { petrol: [780 * quick, 6200 * quick], diesel: [620 * quick, 3600 * quick], steam: [30, 420], electric: [60, 9000], jet: [4200, 14000] }[fuel];
    const redlined = want.number(o.redline ?? Math.round(redline), "engine's redline", 60, 20000), idles = want.number(o.idle ?? Math.round(Math.min(idle, 0.3 * redlined)), "engine's idle", 10, 8000);
    if (idles > 0.6 * redlined) throw new RangeError(`engine: its idle, ${idles}, is too near its redline, ${redlined}`);
    const power = want.number(o.power ?? { petrol: 48 * litres * quick, diesel: 36 * litres, steam: 60, electric: 110, jet: 900 }[fuel], "engine's power (kW)", 0.2, 5000);
    return { fuel, cylinders, layout, litres, power, idle: idles, redline: redlined, muffled: want.number(o.muffled ?? 0.6, "engine's muffled", 0, 1), pipe: want.number(o.pipe ?? (fuel === 'petrol' || fuel === 'diesel' ? 2.6 : 1), "engine's pipe", 0.1, 8) };
}

/** A thing's works as they go into its recipe: what has a propeller and was given no engine has a small one. */
export const worksOf = (works) => (works.engine ? works : { ...works, engine: { fuel: 'petrol', cylinders: 5, layout: 'radial', litres: 5, power: 80, idle: 500, redline: 2300, muffled: 0.25, pipe: 0.5 } });

/** How large the engine of `numbers` is, m: { bore, long, wide, high }, its crankshaft along z and `shaft` over its foot. */
export function sizeOf({ fuel, cylinders, layout, litres, power }, size = 1) {
    if (fuel === 'electric') { const r = 0.085 * Math.cbrt(power / 60) * size; return { bore: r, long: 3.4 * r, wide: 2.3 * r, high: 2.9 * r, shaft: 1.1 * r }; }
    if (fuel === 'jet') { const r = 0.3 * Math.cbrt(power / 900) * size; return { bore: r, long: 5 * r, wide: 2.2 * r, high: 2.2 * r, shaft: 1.1 * r }; }
    if (fuel === 'steam') { const r = 0.36 * Math.cbrt(power / 60) * size; return { bore: r, long: 5.2 * r, wide: 2.7 * r, high: 5.2 * r, shaft: 1.5 * r }; }
    const bore = Math.cbrt(4 * litres / 1000 / cylinders / Math.PI) * size, rows = layout === 'line' ? cylinders : cylinders / 2;
    if (layout === 'radial') return { bore, long: 4 * bore, wide: 10 * bore, high: 10 * bore, shaft: 5 * bore };
    return { bore, long: (1.28 * rows + 0.5) * bore, wide: { line: 2.8, vee: 6.6, flat: 10.4 }[layout] * bore, high: { line: 6.1, vee: 5.5, flat: 3.4 }[layout] * bore, shaft: 1.5 * bore };
}

/**
 * Make the engine `o` with `kit`, its crankshaft along z, its fan at +z and its foot at `at`;
 * `hidden`, only its numbers are kept, as of one under a bonnet. Its fan is the part 'fan'.
 * Returns { long, wide, high, shaft, out: where its exhaust ends, [[x, y, z], ...], numbers }.
 */
export function engine(kit, o, want, say, { inside, taken, born }) {
    known(o, 'engine', KNOWN, say);
    if (inside) throw new Error(`an engine is not made inside a part (${inside})`);
    const n = numbersOf(o, want, say), dims = sizeOf(n, want.number(o.size ?? 1, "engine's size", 0.2, 12)), { bore: b, long, wide, high, shaft } = dims, [X, Y, Z] = want.at(o.at ?? [0, 0, 0], "engine's at"), out = [];
    born({ engine: n, ...(o.gears === undefined ? {} : { gears: Math.round(want.number(o.gears, "engine's gears", 1, 10)) }), ...(o.mass === undefined ? {} : { mass: want.number(o.mass, "engine's mass", 20, 60000) }) });
    const at = (x, y, z) => [X + x, Y + y, Z + z], iron = { of: 'steel', tint: o.tint ?? [0.36, 0.37, 0.39] }, trim = { of: 'enamel', tint: o.trim ?? [0.55, 0.08, 0.06] }, steel = { of: 'steel' }, black = { of: 'rubber' };
    if (!o.hidden) ({ electric: motor, jet, steam, petrol: burner, diesel: burner })[n.fuel]();
    return { long, wide, high, shaft, out, numbers: n };

    /** Its fan and what it is belted to, `r` across, at its front. */
    function fan(r, z, blades = 5) {
        let name = 'fan';
        for (let i = 2; taken(name); i++) name = `fan ${i}`;
        kit.part(name, { at: at(0, shaft, z) }, (k) => {
            for (let i = 0; i < blades; i++) { const a = TURN * i / blades, c = Math.cos(a), s = Math.sin(a); k.sheet([0.2, 0.6, 1].map((t) => [-1, 1].map((e) => { const w = 0.2 * r * e, x = w * 0.75; return [x * c - t * r * s, x * s + t * r * c, 0.6 * w]; })), { ...steel, thick: 0.004, smooth: false }); }
            k.turned([[0, -0.1 * r], [0.3 * r, -0.1 * r], [0.26 * r, 0.12 * r], [0, 0.16 * r]], { tilt: SIDE, ...iron });
        });
    }

    function burner() {
        const { cylinders, layout } = n, round = layout === 'radial', banks = { line: [0], vee: [-0.785, 0.785], flat: [-SIDE, SIDE], radial: Array.from({ length: cylinders }, (_, i) => TURN * i / cylinders) }[layout], rows = round ? 1 : cylinders / banks.length;
        const deck = round ? 2.1 * b : 1.9 * b, air = round || layout === 'flat';
        /** A place `up` along the cylinder that leans `lean`, `over` across it, at z. */
        const on = (lean, up, over, z) => at(Math.sin(lean) * up + Math.cos(lean) * over, shaft + Math.cos(lean) * up - Math.sin(lean) * over, z);
        if (round) kit.turned([[0, -1.1 * b], [1.5 * b, -1.1 * b], [2 * b, -0.6 * b], [2 * b, 0.6 * b], [1.3 * b, 1.2 * b], [0.5 * b, 1.7 * b], [0, 1.7 * b]], { at: at(0, shaft, 0), tilt: SIDE, ...iron });
        else {
            kit.box([2 * b, 1.5 * b, long * 0.98], { at: at(0, shaft + 0.1 * b, 0), ease: 0.15 * b, ...iron });
            kit.box([1.7 * b, 1.2 * b, long * 0.9], { at: at(0, 0.6 * b, -0.04 * long), ease: 0.2 * b, ...black });
        }
        const each = (i) => (rows > 1 ? (i - (rows - 1) / 2) * 1.28 * b : 0);
        for (const [k, lean] of banks.entries()) {
            const side = layout === 'line' ? 1 : Math.sign(Math.sin(lean)) || 1;
            if (!air) {
                kit.box([1.55 * b, 2.4 * b, long * 0.96], { at: on(lean, 1.5 * b, 0, 0), roll: -lean, ease: 0.08 * b, ...iron });
                kit.box([1.7 * b, 0.9 * b, long * 0.98], { at: on(lean, 3.05 * b, 0, 0), roll: -lean, ease: 0.06 * b, ...steel });
                kit.box([1.25 * b, 0.62 * b, long * 0.94], { at: on(lean, 3.75 * b, 0, 0), roll: -lean, ease: 0.22 * b, ...trim });
            }
            const ports = [];
            for (let i = 0; i < rows; i++) {
                const z = each(i);
                if (air) {
                    // (A barrel with its fins, and a head with more of them.)
                    const fins = [[0.5 * b, 0.9 * b]];
                    for (let f = 0; f < 8; f++) { const y = deck * 0.5 + f * 0.24 * b, w = f > 5 ? 0.98 * b : 0.82 * b; fins.push([0.56 * b, y], [w, y + 0.03 * b], [w, y + 0.09 * b], [0.56 * b, y + 0.13 * b]); }
                    fins.push([0.6 * b, deck * 0.5 + 2 * b], [0.35 * b, deck * 0.5 + 2.25 * b], [0, deck * 0.5 + 2.25 * b]);
                    kit.turned(fins, { at: at(0, shaft, z), roll: -lean, ...iron });
                    if (round) for (const e of [-0.22, 0.22]) kit.tube([on(lean, 1.5 * b, e * 2 * b, 0.95 * b), on(lean, 3.15 * b, e * 2.6 * b, 0.62 * b)], 0.06 * b, steel);
                }
                ports.push(on(lean, round ? 2.8 * b : 3 * b, side * 0.8 * b, z - (round ? 0.35 * b : 0)));
                if (n.fuel === 'diesel') kit.tube([on(lean, 3.5 * b, -side * 0.65 * b, z), on(lean, 4.15 * b, -side * 0.5 * b, z), on(lean, 3.4 * b, -side * 0.95 * b, z + 0.4 * b)], 0.05 * b, steel);
                else if (!air) kit.tube([on(lean, 4.05 * b, 0, z), on(lean, 4.35 * b, 0, z), on(lean, 4.2 * b, -side * 0.9 * b, z - 0.3 * b)], 0.06 * b, black);
            }
            // What it breathes out by: a pipe from each into one, that goes back.
            if (round) continue;
            const run = on(lean, layout === 'line' ? 1.2 * b : 1.6 * b, side * 1.75 * b, 0), low = layout === 'flat' ? Y + 0.45 * b : run[1], x = layout === 'flat' ? ports[0][0] : run[0], end = [x, low, Z - long / 2 - 0.5 * b];
            for (const p of ports) kit.tube([p, [p[0] + side * 0.55 * b, (p[1] * 2 + low) / 3 + 0.15 * b, p[2] - 0.1 * b], [x, low, p[2] - 0.6 * b]], 0.24 * b, { of: 'steel', tint: [0.5, 0.36, 0.24] });
            kit.tube([[x, low, Z + long / 2 - b], end], 0.36 * b, { of: 'steel', tint: [0.45, 0.34, 0.25] });
            out.push(end);
        }
        if (round) {
            const R = 3.1 * b, ring = Array.from({ length: 24 }, (_, i) => at(R * Math.cos(TURN * i / 24), shaft + R * Math.sin(TURN * i / 24), -1.2 * b));
            kit.tube(ring, 0.3 * b, { closed: true, of: 'steel', tint: [0.45, 0.34, 0.25] });
            for (const lean of banks) kit.tube([on(lean, 2.8 * b, 0.3 * b, -0.5 * b), on(lean, 3.1 * b, 0.3 * b, -1.2 * b)], 0.2 * b, { of: 'steel', tint: [0.5, 0.36, 0.24] });
            out.push(at(0, shaft - R, -1.2 * b));
            return;
        }
        // What it breathes in by: trumpets, one to a cylinder, or a pan over them all.
        const top = layout === 'line' ? on(0, 3.1 * b, -1.5 * b, 0) : at(0, shaft + (layout === 'vee' ? 3.1 : 2.2) * b, 0);
        if (o.trumpets) for (let i = 0; i < rows; i++) for (const s of layout === 'line' ? [0] : [-0.5, 0.5]) kit.turned([[0.36 * b, 0], [0.34 * b, 0.9 * b], [0.4 * b, 1.3 * b], [0.6 * b, 1.55 * b], [0.55 * b, 1.55 * b], [0.3 * b, 1.1 * b], [0, 0.9 * b]], { at: [top[0] + s * 1.2 * b, top[1], Z + each(i)], ...steel });
        else if (layout === 'line') kit.box([1.2 * b, 1.1 * b, 0.8 * long], { at: on(0, 2.9 * b, -1.35 * b, 0), ease: 0.3 * b, ...trim });
        else { const r = Math.min(1.7 * b, 0.4 * long); kit.turned([[0.5 * b, -0.6 * b], [0.5 * b, 0], [r, 0], [r, 0.75 * b], [0.85 * r, 0.85 * b], [0, 0.85 * b]], { at: top, ...trim }); }
        if (o.fan === false) return;
        // At its front what it drives by its belt; behind it its flywheel, in its bell.
        for (const [x, y, r] of [[0, shaft, 0.75 * b], [-1 * b, shaft + 1.5 * b, 0.42 * b], [0.95 * b, shaft + 1.7 * b, 0.36 * b]]) kit.turned([[0, 0], [r, 0], [r * 0.85, 0.1 * b], [r, 0.2 * b], [0, 0.2 * b]], { at: at(x, y, long / 2), tilt: SIDE, ...steel });
        kit.tube([at(0, shaft - 0.75 * b, long / 2 + 0.1 * b), at(-1.35 * b, shaft + 1.4 * b, long / 2 + 0.1 * b), at(-0.9 * b, shaft + 1.95 * b, long / 2 + 0.1 * b), at(1.1 * b, shaft + 2.05 * b, long / 2 + 0.1 * b), at(1.25 * b, shaft + 1.4 * b, long / 2 + 0.1 * b)], 0.06 * b, { closed: true, ...black });
        kit.turned([[0, 0], [1.7 * b, 0], [1.5 * b, 0.8 * b], [0.8 * b, 1.6 * b], [0, 1.6 * b]], { at: at(0, shaft, -long / 2), tilt: -SIDE, ...iron });
        fan(1.9 * b, long / 2 + 0.55 * b);
    }

    function motor() {
        const ribs = [[0, -1.5 * b], [0.8 * b, -1.5 * b]];
        for (let i = 0; i <= 10; i++) { const y = (-1.3 + 0.26 * i) * b; ribs.push([0.92 * b, y - 0.06 * b], [b, y - 0.04 * b], [b, y + 0.04 * b], [0.92 * b, y + 0.06 * b]); }
        kit.turned([...ribs, [0.8 * b, 1.5 * b], [0.3 * b, 1.6 * b], [0.3 * b, 1.9 * b], [0, 1.9 * b]], { at: at(0, shaft, 0), tilt: SIDE, ...iron });
        kit.box([1.3 * b, 0.7 * b, 1.9 * b], { at: at(0, shaft + 1.3 * b, 0), ease: 0.1 * b, ...trim });
        for (const x of [-0.4, 0, 0.4]) kit.tube([at(x * b, shaft + 1.45 * b, -0.9 * b), at(x * b, shaft + 1.5 * b, -1.3 * b), at(x * b, shaft + 0.8 * b, -1.6 * b)], 0.09 * b, { of: 'enamel', tint: [0.9, 0.35, 0.02] });
    }

    function jet() {
        const skin = { of: 'enamel', tint: o.tint ?? [0.75, 0.76, 0.78] };
        kit.turned([[0.86 * b, -2.4 * b], [0.95 * b, -1.6 * b], [1.08 * b, 0.4 * b], [1.1 * b, 1.6 * b], [1.02 * b, 2.35 * b], [0.95 * b, 2.45 * b], [0.9 * b, 2.3 * b], [0.92 * b, 1.6 * b]], { at: at(0, shaft, 0), tilt: SIDE, ...skin });
        kit.turned([[0, -2.5 * b], [0.35 * b, -2.2 * b], [0.5 * b, -1.6 * b], [0.8 * b, -1.6 * b], [0.8 * b, -2.75 * b], [0.74 * b, -2.75 * b], [0.74 * b, -1.5 * b], [0, -1.5 * b]], { at: at(0, shaft, 0), tilt: SIDE, ...iron });
        fan(0.9 * b, 1.7 * b, 16);
        out.push(at(0, shaft, -2.75 * b));
    }

    function steam() {
        const hull = { of: 'enamel', tint: o.tint ?? [0.06, 0.16, 0.09] }, y = shaft + 1.2 * b, ends = [-1.7 * b, 2.3 * b], w = 1.25 * b;
        kit.turned([[0, ends[0]], [b, ends[0]], [b, ends[1]], [1.06 * b, ends[1]], [1.06 * b, ends[1] + 0.1 * b], [0.9 * b, ends[1] + 0.24 * b], [0, ends[1] + 0.3 * b]], { at: at(0, y, 0), tilt: SIDE, ...hull });
        for (const t of [0.06, 0.35, 0.65, 0.94]) { const z = ends[0] + t * (ends[1] - ends[0]); kit.turned([[1.005 * b, -0.05 * b], [1.03 * b, 0], [1.005 * b, 0.05 * b]], { at: at(0, y, z), tilt: SIDE, of: 'bronze' }); }
        // Its firebox behind, with its door; its chimney before, its dome between.
        kit.box([2 * b, 2.6 * b, 1.1 * b], { at: at(0, y - 0.4 * b, ends[0] - 0.4 * b), ease: 0.2 * b, ...hull });
        kit.turned([[0, 0], [0.45 * b, 0], [0.45 * b, 0.06 * b], [0, 0.08 * b]], { at: at(0, y - 0.3 * b, ends[0] - 0.95 * b), tilt: -SIDE, of: 'iron' });
        const stack = [X, Y + y + 2.6 * b, Z + ends[1] - 0.55 * b];
        kit.turned([[0.42 * b, 0], [0.3 * b, 0.25 * b], [0.27 * b, 1.5 * b], [0.42 * b, 1.62 * b], [0.42 * b, 1.85 * b], [0.34 * b, 1.88 * b], [0.25 * b, 1.6 * b], [0, 1.5 * b]], { at: at(0, y + 0.85 * b, ends[1] - 0.55 * b), of: 'iron' });
        kit.turned([[0.5 * b, 0], [0.42 * b, 0.15 * b], [0.4 * b, 0.5 * b], [0.25 * b, 0.72 * b], [0, 0.8 * b]], { at: at(0, y + 0.85 * b, 0.1 * b), of: 'bronze' });
        kit.smoke({ at: [stack[0], stack[1] + 0.1 * b, stack[2]], wide: 0.6 * b, tall: 5, thick: 1, dark: 0.45, steam: 0.4 });
        // Its cylinders, one each side, with their valve chests and slide bars.
        for (const s of n.cylinders > 1 ? [-1, 1] : [1]) {
            kit.turned([[0, -0.6 * b], [0.4 * b, -0.6 * b], [0.4 * b, 0.6 * b], [0, 0.6 * b]], { at: at(s * w, shaft - 0.2 * b, ends[1] - 0.7 * b), tilt: SIDE, ...iron });
            kit.box([0.5 * b, 0.4 * b, 0.9 * b], { at: at(s * w, shaft + 0.25 * b, ends[1] - 0.7 * b), ease: 0.04 * b, ...hull });
            kit.tube([at(s * w, shaft - 0.2 * b, ends[1] - 1.2 * b), at(s * w, shaft - 0.2 * b, ends[1] - 2.2 * b)], 0.08 * b, steel);
            kit.tube([at(s * w, shaft + 0.4 * b, ends[1] - 0.9 * b), at(s * b, y + 0.2 * b, ends[1] - 1 * b), at(s * 0.4 * b, y + 0.9 * b, 0.2 * b)], 0.1 * b, { of: 'bronze' });
        }
        out.push(stack);
    }
}
