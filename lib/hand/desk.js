/**
 * Where it is written: a table, sheets on it, the pen at work, one soft light.
 *
 *   const d = desk([{ sheet: s, at: [0, 0], turn: 4 }], { table: 'oak', pot: [105, 60] });
 *   d.wrote(0, s.lay(w, PENS.dip, { from: t - 1 / 24, to: t }));                             // tell it which sheet has changed, and where
 *   const { pixels } = d.see({ eye: [0, -180, 260], look: [0, 0, 0], pen: d.held(w, t, 0), now: t, ...LIGHTS.lamp }, { width: 1280, height: 720 });
 *
 * Millimetres: x right, y away from the writer, z up. A sheet's `at` is its middle, `turn` in degrees, left about.
 */
let kernels = null;
const load = () => kernels ??= bro.kernel.compile(require('fs').readFileSync(new URL('./desk.bk', import.meta.url).pathname, 'utf8'), { file: 'hand/desk.bk' });
const unit = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (t) => t * t * (3 - 2 * t);

/** An oil lamp at the writer's left, and a window by day. `light` where it hangs, `size` its radius, `shine` and `air` what it and the room give. */
export const LIGHTS = {
    lamp: { light: [-80, 295, 170], size: 26, shine: [0.95, 0.62, 0.335], air: [0.05, 0.055, 0.075] },
    window: { light: [-420, 520, 620], size: 170, shine: [2.7, 2.75, 2.85], air: [0.3, 0.33, 0.38] },
};
const TABLES = { oak: [0.2, 0.105, 0.05, 0], pine: [0.62, 0.42, 0.22, 0], check: [0.55, 0.07, 0.06, 1] };

/** `papers`: `sheet`, `at`, `turn`, `paper` its colour, `ruled` the lines' distance (mm, 0 none), `margin` where a red line stands, `fold` how far down it was folded, `wavy`; later ones lie on top. */
export function desk(papers, { table = 'oak', pot = null, ink = [0.012, 0.016, 0.05] } = {}) {
    if (!TABLES[table]) throw new Error(`desk: no table '${table}': ${Object.keys(TABLES).join(', ')}`);
    const m = load(), from = []; let cells = 0; for (const p of papers) { from.push(cells); cells += p.sheet.W * p.sheet.H; }
    const marks = bro.kernel.createBuffer(Math.max(1, cells) * 16), wrote = (i, [a, b] = [0, papers[i].sheet.H]) => { const s = papers[i].sheet; if (b > a) marks.write(s.marks.subarray(a * s.W * 4, b * s.W * 4), (from[i] + a * s.W) * 16); }; papers.forEach((_, i) => wrote(i));
    const place = (p) => { const a = (p.turn ?? 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), x = -p.sheet.wide / 2, y = p.sheet.high / 2; return { a, c, s, x: p.at[0] + x * c - y * s, y: p.at[1] + x * s + y * c }; };
    const lie = bro.kernel.createBuffer(new Float32Array(papers.length ? papers.flatMap((p, i) => { const q = place(p); return [q.x, q.y, q.a, p.lift ?? 0.5, p.sheet.wide, p.sheet.high, p.sheet.per, from[i], ...(p.paper ?? [0.86, 0.82, 0.72]), p.wavy ?? 0.5, p.ruled ?? 0, p.margin ?? -9, p.fold ?? 0, 0]; }) : 16));
    /** A place on a sheet (mm from its upper left corner), on the table. */
    const spot = (i, x, y) => { const q = place(papers[i]); return [q.x + x * q.c + y * q.s, q.y + x * q.s - y * q.c]; };

    /** Where the pen is at a second of its writing, on sheet `i`: at the paper or over it, or at the pot when it is dipped. */
    const gaps = new WeakMap();
    function held(w, t, i, { kind = 'dip', hue, lean = [0.8, -0.62, 0.78] } = {}) {
        let air = gaps.get(w); if (!air) { air = []; let a = 0; for (let k = 1; k < w.press.length; k++) { if (!w.press[k] && w.press[k - 1]) a = k; if (w.press[k] && !w.press[k - 1]) air.push([a * w.step, k * w.step]); } if (!w.press.at(-1)) air.push([a * w.step, 1e9]); gaps.set(w, air); }
        const k = clamp(Math.round(t / w.step), 0, w.x.length - 1), g = air.find(([a, b]) => t >= a && t <= b); let [x, y] = spot(i, w.x[k], w.y[k]), z = 0;
        if (g) {
            const [a, b] = g, up = Math.min(t - a, b - t), long = b - a, dip = pot && w.dips.some((q, n) => n && q > a && q <= b + 0.2);
            z = Math.min(long > 0.5 ? 9 : 2.6, 60 * up * up + 9 * up);
            if (dip) { const [x0, y0] = spot(i, w.x[Math.round(a / w.step)], w.y[Math.round(a / w.step)]), [x1, y1] = spot(i, w.x[Math.min(w.x.length - 1, Math.round(b / w.step))], w.y[Math.min(w.x.length - 1, Math.round(b / w.step))]), u = (t - a) / long, there = u < 0.36 ? ease(u / 0.36) : u > 0.64 ? ease((1 - u) / 0.36) : 1, [ex, ey] = u < 0.5 ? [x0, y0] : [x1, y1], down = clamp(1 - Math.abs(u - 0.5) / 0.14, 0, 1); x = ex + (pot[0] - ex) * there; y = ey + (pot[1] - ey) * there; z = Math.max(z, Math.sin(Math.min(1, there * 1.02) * Math.PI / 2) * 62) - 36 * ease(down); }
        }
        // It swings a little after the fingers, and the arm moves less than they do.
        const swing = [(w.x[k] - w.x[Math.max(0, k - 60)]) * 0.004, (w.y[k] - w.y[Math.max(0, k - 30)]) * -0.006];
        return { tip: [x, y, z], along: unit([lean[0] + swing[0], lean[1] + swing[1], lean[2]]), kind, hue: hue ?? (kind === 'pencil' ? [0.62, 0.07, 0.05] : [0.16, 0.03, 0.02]) };
    }

    let print = null, size = 0, nth = 0;
    /** `eye` and `look` (mm), `fov` degrees from top to bottom, `sharp` a place in focus, `lens` its opening (mm), `now` the sheets' clock (s), `dries` in how many seconds, `open` the exposure. */
    function see({ eye, look, fov = 32, tilt = 0, sharp = look, lens = 1.5, pen = null, now = 0, dries = 7, open = 1, light, size: wide, shine, air }, { width = 1280, height = 720, samples = 8, into = null } = {}) {
        const ahead = unit(look.map((v, i) => v - eye[i])), a = tilt * Math.PI / 180, right = unit(cross(ahead, Math.abs(ahead[2]) > 0.999 ? [Math.sin(a), Math.cos(a), 0] : [Math.sin(a) * 0.6, 0.0001 + Math.cos(a) * 0.35, 1])), up = cross(right, ahead);
        const D = { eye: [...eye, Math.tan(fov * Math.PI / 360)], right: [...right, 0], up: [...up, 0], ahead: [...ahead, sharp.reduce((s, v, i) => s + (v - eye[i]) * ahead[i], 0)], light: [...light, wide], shine: [...shine, lens], air: [...air, dries], tip: [...(pen?.tip ?? [0, 0, 0]), pen ? pen.kind === 'pencil' ? 2 : 1 : 0], along: [...(pen?.along ?? [0, 0, 1]), now], hue: [...(pen?.hue ?? [0, 0, 0]), 0], pot: pot ? [pot[0], pot[1], 0, 1] : [0, 0, 0, 0], ink: [...ink, 0], table: TABLES[table], more: [papers.length, samples, nth++ % 64, 0] };
        if (size !== width * height) { print?.destroy(); size = width * height; print = bro.kernel.createBuffer(size * 4); }
        const bands = Math.max(1, Math.ceil(size * samples / 2e6)); for (let i = 0, y = 0; i < bands; i++) { const e = Math.round(height * (i + 1) / bands); m.kernel('k_desk').dispatch([width, e - y], print, D, lie, marks, width, height, y, open); y = e; }
        const pixels = into ?? new Uint8Array(size * 4); print.read(pixels); return { pixels, width, height };
    }
    return { see, held, spot, wrote, destroy() { for (const b of [marks, lie, print]) b?.destroy(); } };
}
