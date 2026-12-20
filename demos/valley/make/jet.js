// jet.js — an aeroplane that goes by jets: a long nose, swept wings low on a
// slim hull with an intake to each side of it, one fin or two, and a nozzle
// that glows. Its wheels and their legs are drawn up into it in the air.
import { numbersOf } from "/app/make/engine.js";
import { known, loft, seat, wing } from "/app/make/parts.js";

const LAID = Math.PI / 2;

/** Make the jet `o` (kit.plane's options) with `kit`, its nose at +z, its place 'pilot'. Returns { cockpit }: how high one looks out of it. */
export function jet(kit, o, want, say) {
    known(o, 'plane of the style jet', ['long', 'span', 'tint', 'trim', 'fins', 'engine'], say);
    const L = want.number(o.long ?? 10, "plane's long", 5, 24), span = want.number(o.span ?? 0.68 * L, "plane's span", 3, 24), fins = Math.round(want.number(o.fins ?? 1, "plane's fins", 1, 2)), k = L / 10, z = (f) => f * L, mid = 1.35 * k;
    const paint = { of: 'enamel', tint: o.tint ?? [0.42, 0.46, 0.5] }, trim = { of: 'enamel', tint: o.trim ?? [0.75, 0.1, 0.06] }, steel = { of: 'steel' };
    const hole = [z(0.16), z(0.31)];
    const hull = loft(kit, [[-0.47, 0.82, 0.82, 0.02], [-0.36, 0.98, 1.0, 0.02], [-0.15, 1.12, 1.14, 0.02], [0.05, 1.08, 1.16, 0.02], [0.16, 0.98, 1.12, 0], [0.26, 0.86, 0.98, -0.04], [0.38, 0.56, 0.62, -0.1], [0.47, 0.22, 0.24, -0.14], [0.5, 0.03, 0.03, -0.15]].map(([f, w, h, y]) => [z(f), w * k, h * k, mid + y * k]), { square: 0.12, open: hole, gap: 0.5, ...paint }, want, say);
    kit.tube([[0, mid - 0.15 * k, z(0.498)], [0, mid - 0.15 * k, z(0.56)]], 0.014 * k, steel);
    // What its air goes in by: a mouth to each side, its lip thin, drawn back into the hull.
    for (const s of [-1, 1]) {
        const ring = (f, w, h, x) => Array.from({ length: 17 }, (_, i) => { const a = 2 * Math.PI * i / 16, p = (v) => Math.sign(v) * Math.abs(v) ** 0.6; return [s * (x + w / 2 * p(Math.cos(a))) * k, mid + (0.02 + h / 2 * p(Math.sin(a))) * k, z(f)]; });
        kit.sheet([ring(0.1, 0.3, 0.74, 0.69), ring(0.02, 0.4, 0.8, 0.63), ring(-0.12, 0.42, 0.78, 0.5), ring(-0.28, 0.3, 0.6, 0.38)], { ...paint, thick: 0.012 * k, smooth: false });
        kit.sheet([ring(0.092, 0.27, 0.71, 0.69), ring(0.03, 0.3, 0.7, 0.66), ring(0.02, 0.01, 0.02, 0.66)], { of: 'iron', tint: [0.02, 0.02, 0.02], thick: 0.004, smooth: false });
    }

    // Its engine, its nozzle, and the glow in that.
    const motor = { fuel: 'jet', power: Math.min(5000, 2600 * k ** 2), muffled: 0.1, ...o.engine };
    if (numbersOf(motor, want, say).fuel !== 'jet') throw new TypeError(`a jet's engine goes by fuel: 'jet'; a plane with a propeller has no style`);
    kit.engine({ ...motor, hidden: true, gears: 1, mass: Math.round(2600 * k ** 2) });
    kit.turned([[0.43, 0], [0.44, 0.1], [0.4, 0.32], [0.34, 0.5], [0.31, 0.5], [0.36, 0.3], [0.37, 0.02]].map(([q, y]) => [q * k, y * k]), { at: [0, mid + 0.02 * k, z(-0.465)], tilt: -LAID, of: 'steel', tint: [0.2, 0.18, 0.17] });
    kit.turned([[0, 0], [0.34 * k, 0], [0.34 * k, 0.01 * k], [0, 0.01 * k]], { at: [0, mid + 0.02 * k, z(-0.47) - 0.13 * k], tilt: -LAID, of: 'glow', tint: [1, 0.38, 0.1] });

    // Its wings, its tail, and its fin, or two that lean out.
    const chord = 0.3 * L;
    wing(kit, { at: [0, mid - 0.2 * k, z(-0.02)], span, chord, thick: 0.06, taper: 0.34, sweep: 0.2 * L, rise: -0.01 * span, ...paint }, want, say);
    wing(kit, { at: [0, mid - 0.02 * k, z(-0.36)], span: 0.52 * span, chord: 0.16 * L, thick: 0.06, taper: 0.4, sweep: 0.1 * L, ...paint }, want, say);
    for (const s of fins === 2 ? [-1, 1] : [0]) wing(kit, { at: [s * 0.42 * k, mid + (s ? 0.34 : 0.42) * k, z(-0.3)], span: (s ? 0.15 : 0.19) * L, chord: 0.19 * L, thick: 0.06, taper: 0.4, sweep: 0.13 * L, up: true, ...trim }, want, say);
    for (const s of [-1, 1]) {
        // What it carries at its tips, and a lamp on each: red to its left, green to its right.
        const x = s * (span / 2 - 0.02 * k), back = z(-0.02) - 0.2 * L + 0.05 * L;
        kit.turned([[0, -0.9], [0.05, -0.85], [0.06, -0.6], [0.06, 0.6], [0.04, 0.8], [0, 0.92]].map(([q, y]) => [q * k, y * k]), { at: [x, mid - 0.2 * k - 0.01 * span, back], tilt: LAID, ...trim });
        kit.ball(0.035 * k, { at: [x, mid - 0.13 * k - 0.01 * span, back], of: 'glow', tint: s > 0 ? [1, 0.05, 0.03] : [0.05, 1, 0.2] });
        const [hx, hy] = hull.point(z(0.4), 0.55, s);
        kit.ball([0.012 * k, 0.05 * k, 0.28 * k], { at: [hx, hy, z(0.4)], ...trim });
    }

    // Where one sits, under a canopy.
    const at = z(0.215), rim = hull.point(at, 0.75)[1], sit = rim + 0.4 * k - 0.75;
    seat(kit, { at: [0, sit - 0.2, at - 0.06 * k], high: 0.2, wide: 0.46 * k, back: 0.62, tint: [0.08, 0.08, 0.07], name: 'pilot' }, want, say);
    kit.box([0.62 * k, 0.24 * k, 0.05 * k], { at: [0, rim - 0.1 * k, hole[1] - 0.12 * k], tilt: -0.25, of: 'enamel', tint: [0.02, 0.021, 0.023] });
    for (const x of [-0.18, -0.06, 0.06, 0.18]) kit.turned([[0, 0], [0.045 * k, 0], [0.045 * k, 0.01], [0, 0.01]], { at: [x * k, rim - 0.1 * k, hole[1] - 0.15 * k], tilt: -LAID - 0.25, of: 'bone' });
    kit.tube([[0, sit - 0.15, at + 0.34 * k], [0, sit + 0.16, at + 0.28 * k]], 0.016 * k, { of: 'rubber' });
    const edge = (f) => { const q = hole[0] + (hole[1] - hole[0]) * f, [x, y] = hull.point(q, 0.75); return [x, y, q]; }, over = (f) => 0.56 * k * Math.sin(Math.PI * Math.min(1, 0.1 + 0.9 * f) ** 0.8) ** 0.75 + 0.01 * k;
    kit.part('glass', {}, (p) => p.sheet(Array.from({ length: 15 }, (_, i) => { const [x, y, q] = edge(i / 14), h = over(i / 14); return Array.from({ length: 13 }, (_, j) => { const a = Math.PI * j / 12; return [x * Math.cos(a), y + h * Math.sin(a) ** 0.85, q]; }); }), { of: 'pane', thick: 0.006 * k }));
    for (const s of [-1, 1]) kit.tube(Array.from({ length: 9 }, (_, i) => { const [x, y, q] = edge(i / 8); return [s * x, y, q]; }), 0.018 * k, trim);
    const bow = edge(0.72), high = over(0.72);
    kit.tube(Array.from({ length: 11 }, (_, j) => { const a = Math.PI * j / 10; return [bow[0] * Math.cos(a), bow[1] + high * Math.sin(a) ** 0.85, bow[2]]; }), 0.016 * k, trim);

    // What it rolls on.
    const r = 0.24 * k, legs = [[0, 0.3, 1], [-0.95, -0.1, 1.3], [0.95, -0.1, 1.3]];
    for (const [x, f, big] of legs) kit.wheel({ at: [x * k, r * (big > 1 ? 1.15 : 1), z(f)], r: r * (big > 1 ? 1.15 : 1), broad: 0.12 * k * big, spokes: 0 });
    kit.part('gear', {}, (p) => {
        for (const [x, f, big] of legs) {
            const s = Math.sign(x) || 1, w = r * (big > 1 ? 1.15 : 1), out = x * k - s * 0.14 * k * big;
            p.tube([[x * k - s * 0.02 * k, w, z(f)], [out, w, z(f)], [out, w + 0.16 * k, z(f) - 0.02 * k], [x ? out - s * 0.12 * k : 0.02 * k, mid - 0.3 * k, z(f) - 0.04 * k]], 0.032 * k, steel);
            p.tube([[out, w + 0.3 * k, z(f)], [x ? out - s * 0.25 * k : 0, mid - 0.3 * k, z(f) - 0.45 * k]], 0.02 * k, steel);
        }
    });
    return { cockpit: Math.round((sit + 0.75) * 100) / 100 };
}
