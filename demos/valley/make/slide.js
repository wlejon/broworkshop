// slide.js — what one slides down on (world/slides.js): the chute or the wire
// itself; and whole, with the ladders up to them, a slide in a playground, a
// helter-skelter round its tower, and a wire from one mast to another.
import { known } from "/app/make/parts.js";

const TURN = 2 * Math.PI;

/** The points of `line` with more between them, about `step` m apart, on a smooth curve through all. */
export function smoothed(line, step = 0.25) {
    const all = [], at = (i) => line[Math.max(0, Math.min(line.length - 1, i))];
    for (let i = 0; i + 1 < line.length; i++) {
        const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], n = Math.max(1, Math.round(Math.hypot(...c.map((v, k) => v - b[k])) / step));
        for (let j = 0; j < n; j++) { const t = j / n; all.push(b.map((v, k) => 0.5 * (2 * v + (c[k] - a[k]) * t + (2 * a[k] - 5 * v + 4 * c[k] - d[k]) * t * t + (3 * v - a[k] - 3 * c[k] + d[k]) * t ** 3))); }
    }
    return [...all, [...line.at(-1)]];
}

/** The chute, or the wire, along `line`, its top first. Returns its points, as it is slid on. */
export function slide(kit, o, want, say) {
    known(o, 'slide', ['line', 'wide', 'of', 'tint', 'trim', 'legs', 'wire'], say);
    if (!Array.isArray(o.line) || o.line.length < 2 || o.line.length > 60) throw new TypeError(`slide: its line is 2 to 60 points [x, y, z], its top first, not ${say(o.line)}`);
    const told = o.line.map((p, i) => want.at(p, `slide's line's point ${i}`));
    if (told[0][1] - told.at(-1)[1] < 0.3) throw new RangeError('slide: its line goes from its top, first, down to its end, at least 0.3 lower');
    const long = told.reduce((l, p, i) => l + (i ? Math.hypot(...p.map((v, k) => v - told[i - 1][k])) : 0), 0), step = Math.max(o.wire ? 1 : 0.25, long / 60), line = smoothed(told, step);
    if (o.wire) { kit.tube(line, 0.014, { of: 'steel', tint: [0.5, 0.5, 0.52] }); return line; }
    const w = want.number(o.wide ?? 0.6, "slide's wide", 0.4, 3) / 2, look = { of: want.of(o.of, 'slide', 'steel'), ...(o.tint ? { tint: want.tint(o.tint, "slide's tint") } : {}) }, trim = { of: 'enamel', tint: o.trim ? want.tint(o.trim, "slide's trim") : o.tint ? want.tint(o.tint, "slide's tint") : [0.75, 0.08, 0.05] };
    const side = line.map((p, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], d = [b[0] - a[0], b[2] - a[2]], l = Math.hypot(...d) || 1; return [-d[1] / l, d[0] / l]; });
    const over = (i, across, up) => [line[i][0] + side[i][0] * across, line[i][1] + up, line[i][2] + side[i][1] * across];
    kit.sheet(line.map((_, i) => [[-w - 0.02, 0.2], [-w, 0.06], [-0.8 * w, 0.005], [0, -0.01], [0.8 * w, 0.005], [w, 0.06], [w + 0.02, 0.2]].map(([a, y]) => over(i, a, y))), { thick: 0.016, ...look });
    for (const s of [-1, 1]) kit.tube(line.map((_, i) => over(i, s * (w + 0.02), 0.2)), 0.024, trim);
    // (Legs under it, two and two, where it is high enough for them.)
    if (o.legs !== false) for (let i = 4, last = -9; i < line.length - 2; i++) {
        const [x, y, z] = line[i], g = kit.ground(x, z);
        if (y - g < 0.4 || (i - last) * step < 1.5) continue;
        last = i;
        const feet = [-1, 1].map((s) => { const [a, , b] = over(i, s * (w + 0.12), 0); return [a, kit.ground(a, b) - 0.1, b]; });
        for (const [k, s] of [-1, 1].entries()) kit.tube([over(i, s * (w - 0.06), -0.01), feet[k]], 0.026, trim);
        kit.tube([over(i, -w, -0.03), over(i, w, -0.03)], 0.02, trim);
    }
    return line;
}

/** Make the playground slide `o` with `kit`, going down toward +z. Returns how high its top is. */
export function playslide(kit, o, want, say) {
    known(o, 'playslide', ['high', 'wide', 'tint', 'trim'], say);
    const H = want.number(o.high ?? 2.4, "playslide's high", 1, 12), w = want.number(o.wide ?? 0.6, "playslide's wide", 0.5, 2), red = { of: 'enamel', tint: o.trim ? want.tint(o.trim, "playslide's trim") : [0.75, 0.06, 0.04] }, half = w / 2 + 0.16;
    const g = kit.ground(0, 0), top = Math.max(g, kit.ground(0, -0.9)) + H, run = 1.45 * H, end = kit.ground(0, run + 1);
    const mid = end + 0.3, line = [[0, top, 0], [0, top - 0.04, 0.3], [0, top - 0.13 * (top - mid), 0.16 * run + 0.15], [0, mid + 0.1 * (top - mid), 0.82 * run], [0, mid + 0.02, run], [0, mid, run + 0.8]];
    kit.slide({ line, wide: w, of: 'steel', ...(o.tint ? { of: 'enamel', tint: o.tint } : {}), ...(o.trim ? { trim: o.trim } : { trim: [0.75, 0.06, 0.04] }) });
    // Where one stands at its top, its posts and rails, and the ladder up behind.
    kit.box([2 * half + 0.06, 0.05, 0.86], { at: [0, top - 0.03, -0.4], ease: 0.01, of: 'pine' });
    for (const s of [-1, 1]) {
        for (const z of [-0.8, 0]) kit.beam([s * half, kit.ground(s * half, z) - 0.2, z], [s * half, top + 0.85, z], { wide: 0.06, round: true, ...red });
        for (const y of [0.45, 0.85]) kit.tube([[s * half, top + y, -0.8], [s * half, top + y, 0]], 0.022, red);
        kit.beam([s * half, kit.ground(s * half, -0.8) + 0.2, -0.8], [s * half, top - 0.15, 0], { wide: 0.03, round: true, ...red });
    }
    kit.ladder({ from: [0, kit.ground(0, -0.9 - 0.3 * H), -0.9 - 0.3 * H], to: [0, top, -0.84], wide: 0.46, of: 'steel' });
    return top - g;
}

/** Make the helter-skelter `o` with `kit`. Returns how high one stands at its top. */
export function helter(kit, o, want, say) {
    known(o, 'helter', ['high', 'tint', 'band', 'slide'], say);
    const H = want.number(o.high ?? 7, "helter's high", 4, 16), R = 0.2 * H + 0.35, out = R + 0.62, { ground } = kit;
    const one = { of: 'enamel', tint: o.tint ? want.tint(o.tint, "helter's tint") : [0.78, 0.07, 0.05] }, two = { of: 'enamel', tint: o.band ? want.tint(o.band, "helter's band") : [0.93, 0.88, 0.74] }, gold = { of: 'gold' };
    const rim = Array.from({ length: 12 }, (_, i) => ground(out * Math.sin(TURN * i / 12), out * Math.cos(TURN * i / 12))), g = Math.max(...rim) + 0.1, low = Math.min(...rim) - 0.3, top = g + H, P = (r, a, y) => [r * Math.sin(a), y, r * Math.cos(a)];
    // The tower, in stripes that wind up it.
    kit.turned([[0, low], [out + 0.5, low], [out + 0.5, g - 0.02], [out + 0.42, g + 0.02], [0, g + 0.02]], { of: 'pine', tint: [0.5, 0.36, 0.2] });
    const stripes = 12, rows = 14, at = (j, i, e) => P(R * (1.12 - 0.12 * j / rows) + e, TURN * (i / stripes + 0.55 * j / rows), g + (H - 0.1) * j / rows);
    for (let i = 0; i < stripes; i++) kit.sheet(Array.from({ length: rows + 1 }, (_, j) => [0, 0.34, 0.67, 1].map((k) => at(j, i + k, 0))), { thick: 0.03, ...(i % 2 ? one : two) });
    // Its slide goes once round it, all but where the ladder is; a lip and stays hold it to the tower.
    const from = Math.PI + 0.42, round = TURN - 0.78, n = 30, exit = g + 0.28;
    const line = [P(out, from, top), ...Array.from({ length: n }, (_, i) => { const t = (i + 1) / n; return P(out + 0.02, from + round * t, top - 0.05 - (top - 0.05 - exit) * (t < 0.9 ? t * 1.06 : 0.954 + 0.046 * (1 - ((1 - t) / 0.1) ** 2))); })];
    kit.slide({ line, wide: 0.7, of: 'enamel', tint: o.slide ?? [0.95, 0.72, 0.12], ...(o.tint ? { trim: o.tint } : {}), legs: false });
    for (let i = 2; i < n; i += 3) { const [x, y, z] = line[i], a = Math.atan2(x, z); kit.beam(P(out + 0.3, a, y - 0.03), P(R * 0.98, a, y - 0.03), { wide: 0.05, ...two }); kit.beam(P(out + 0.25, a, y - 0.04), P(R * 1.0, a, Math.max(g, y - 0.6)), { wide: 0.04, ...two }); }
    // The stage at its top, railed but for the ladder and the slide, under a pointed roof with its lamps and flag.
    kit.turned([[0, top - 0.14], [R, top - 0.14], [out + 0.02, top - 0.07], [out + 0.02, top], [0, top]], two);
    const gap = [Math.PI - 0.5, from + 0.6], turn = TURN - (gap[1] - gap[0]), posts = 9;
    for (const y of [0.5, 0.95]) kit.tube(Array.from({ length: 36 }, (_, i) => P(out - 0.06, gap[1] + turn * i / 35, top + y)), 0.022, one);
    for (let i = 0; i <= posts; i++) { const a = gap[1] + turn * i / posts; kit.beam(P(out - 0.06, a, top - 0.02), P(out - 0.06, a, top + 0.96), { wide: 0.045, round: true, ...one }); }
    const eave = top + 2.35;
    const under = eave + 0.38 * H * (1 - ((0.72 * R - 0.02) / (out + 0.1)) ** (1 / 1.15));
    for (let i = 0; i < 6; i++) { const a = TURN * (i + 0.5) / 6; kit.beam(P(0.72 * R, a, top - 0.02), P(0.72 * R, a, under + 0.02), { wide: 0.07, round: true, ...two }); }
    for (let i = 0; i < stripes; i++) kit.sheet(Array.from({ length: 6 }, (_, j) => { const t = j / 5; return [0, 0.5, 1].map((k) => P((out + 0.1) * (1 - t) ** 1.15 + 0.02, TURN * (i + k) / stripes, eave + 0.38 * H * t)); }), { thick: 0.03, ...(i % 2 ? one : two) });
    for (let i = 0; i < 24; i++) { const a = TURN * i / 24; kit.ball(0.045, { at: P(out + 0.1, a, eave - 0.03), of: 'glow', tint: i % 2 ? [1, 0.8, 0.4] : [1, 0.3, 0.2] }); }
    kit.tube([P(0, 0, eave + 0.37 * H), P(0, 0, eave + 0.38 * H + 0.9)], 0.02, gold);
    kit.ball(0.07, { at: [0, eave + 0.38 * H + 0.92, 0], ...gold });
    kit.sheet([0, 0.33, 0.67, 1].map((t) => [0, 1].map((k) => [0.02 + 0.6 * t, eave + 0.38 * H + 0.5 + (0.34 - 0.17 * t) * k + 0.085 * t + 0.03 * Math.sin(5 * t), 0.05 * Math.sin(6 * t)])), { thick: 0.008, of: 'cloth', tint: one.tint });
    kit.light({ at: [0, eave - 0.2, 0], color: [1, 0.82, 0.5], bright: 1.2, reach: 8 });
    for (const a of [0.6, 2.6, 4.6]) kit.light({ at: P(out + 0.6, a, eave - 0.2), color: [1, 0.75, 0.42], bright: 0.5, reach: 7 });
    // The ladder behind, and the door painted on its front.
    kit.ladder({ from: P(out + 0.42, Math.PI, ground(0, -out - 0.42)), to: P(out + 0.06, Math.PI, top), wide: 0.5, of: 'steel' });
    return H;
}

/** Make the wire `o` with `kit`, from its stage down along +z. Returns how high its stage is. */
export function zipwire(kit, o, want, say) {
    known(o, 'zipwire', ['long', 'high', 'tint'], say);
    const L = want.number(o.long ?? 30, "zipwire's long", 8, 55), { ground } = kit, g = ground(0, 0), H = want.number(o.high ?? Math.max(3, 0.11 * L), "zipwire's high", 2, 14);
    const oak = { of: 'oak', tint: o.tint ? want.tint(o.tint, "zipwire's tint") : [0.42, 0.29, 0.17] }, iron = { of: 'iron' };
    // (High enough that it goes down however the land lies, and clears it all the way.)
    const far = ground(0, L), base = Math.max(g, far + 0.02 * L), top = Math.max(base + H, ...Array.from({ length: 8 }, (_, i) => ground(0, L * i / 8) + 1.5)), end = far + 2.45, hung = top + 2.1;
    const line = Array.from({ length: 13 }, (_, i) => { const t = i / 12; return [0, hung + (end - hung) * t - 0.1 * L * t * (1 - t) * 0.6, L * t]; });
    for (let i = 1; i < 12; i++) line[i][1] = Math.max(line[i][1], ground(0, line[i][2]) + 2.4);
    kit.slide({ line, wire: true });
    // Its stage on four legs, braced, the mast the wire is made fast to, and rails.
    const W = 0.85, back = -1.75;
    for (let i = 0; i < 9; i++) kit.box([2 * W + 0.1, 0.05, 0.215], { at: [0, top - 0.025, back + 0.12 + 0.22 * i], ease: 0.008, ...oak });
    for (const s of [-1, 1]) {
        for (const z of [back + 0.1, 0.05]) kit.beam([1.15 * s * W, ground(1.15 * s * W, z) - 0.3, z], [s * W * 0.96, z < -1 ? top + 1 : hung + 0.35, z], { wide: 0.14, round: true, ...oak });
        kit.beam([s * W, ground(s * W, 0) + 0.3, 0.05], [s * W, top - 0.2, back + 0.1], { wide: 0.07, round: true, ...oak });
        kit.beam([s * W, top - 0.1, back], [s * W, top - 0.1, 0.12], { wide: 0.1, ...oak });
        for (const y of [0.5, 0.95]) kit.beam([s * W * 0.97, top + y, back + 0.1], [s * W * 0.97, top + y, 0.05], { wide: 0.06, round: true, ...oak });
    }
    kit.beam([-W - 0.15, hung + 0.04, 0.05], [W + 0.15, hung + 0.04, 0.05], { wide: 0.14, round: true, ...oak });
    kit.ladder({ from: [0, ground(0, back - 0.28 * (top - g)), back - 0.28 * (top - g)], to: [0, top, back + 0.02], wide: 0.5, of: 'oak' });
    // The mast at its other end, stayed, with a mat of straw before it.
    kit.beam([0, far - 0.4, L + 0.06], [0, end + 0.35, L + 0.06], { wide: 0.2, round: true, ...oak });
    for (const s of [-1, 1]) { const x = 1.5 * s, z = L + 1.8; kit.tube([[0, end + 0.1, L + 0.06], [x, ground(x, z), z]], 0.012, iron); kit.beam([x, ground(x, z) - 0.2, z], [x, ground(x, z) + 0.2, z + 0.05], { wide: 0.08, round: true, ...oak }); }
    kit.box([1.1, 1.3, 0.3], { at: [0, far + 0.75, L - 0.2], ease: 0.1, of: 'thatch' });
    kit.ball([0.05, 0.08, 0.05], { at: [0, hung - 0.03, 0.15], ...iron });
    return top - g;
}
