/**
 * Paper that is written on: what a pen leaves there, and when.
 *
 *   const s = sheet({ wide: 148, high: 210, per: 12 });          // mm, and cells to a mm
 *   s.lay(her.write('Dear Tom,'), PENS.dip);                     // all of it; or lay(w, pen, { from, to }) as time goes
 *   s.marks                                                      // for each cell what it takes from red, green, blue, and when it was laid (s)
 *
 * Ink runs out of a nib by the time it is there: a slow stroke is darker and a little wider, a stop makes a blot, a quick one is thin.
 * It creeps along the paper's fibres. A pencil touches only the tops of the grain. Crossing what is dry goes over it; what is wet runs together.
 */
/**
 * `base` the width of the line without pressing (mm), `flex` what pressing adds, `edge` a broad nib's length and `angle` how it is held
 * (degrees), `takes` what a full line takes from red, green and blue, `creep` how far the ink goes along fibres (mm), `holds` how many mm of
 * line a dipped pen writes until it is nearly dry (0: it has a tank), `grain` 1 for what rubs off on the paper instead of flowing.
 */
export const PENS = {
    dip: { base: 0.1, flex: 0.85, takes: [4.6, 4.1, 2.6], creep: 0.05, holds: 1100 },
    fountain: { base: 0.3, flex: 0.22, takes: [2.4, 1.7, 0.75], creep: 0.05 },
    broad: { base: 0.14, flex: 0.05, edge: 1.3, angle: 40, takes: [2.4, 2.5, 2.5], creep: 0.04 },
    ball: { base: 0.3, flex: 0.1, takes: [1.9, 1.45, 0.5], creep: 0.015, thin: 0.3 },
    pencil: { base: 0.36, flex: 0.34, takes: [2.0, 1.95, 1.85], creep: 0, grain: 1 },
    crayon: { base: 1.3, flex: 0.9, takes: [0.3, 1.0, 2.0], creep: 0.1, grain: 0.8 },
};

const dice = (s) => { s = (s * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };

/** The paper's grain, 0 to 1 in each cell, evenly spread: fibres laid every way, many times over. */
function fibres(W, H, per, seed) {
    const T = 512, tile = new Float32Array(T * T), rnd = dice(seed + 3);
    for (let i = 0; i < T * T * 0.09; i++) { let x = rnd() * T, y = rnd() * T, a = rnd() * 6.283; const n = (0.25 + rnd() * 0.9) * per, turn = (rnd() - 0.5) * 0.25, v = rnd() < 0.5 ? 1 : -1; for (let k = 0; k < n; k++) { tile[((y | 0) & T - 1) * T + ((x | 0) & T - 1)] += v; x += Math.cos(a); y += Math.sin(a); a += turn; } }
    // By rank, so that a share of the grain is that share of the cells.
    const order = Uint32Array.from(tile.keys()); for (let i = 0; i < tile.length; i++) tile[i] += rnd() * 0.9; order.sort((a, b) => tile[a] - tile[b]); order.forEach((c, i) => { tile[c] = i / order.length; });
    return (x, y) => tile[(y & T - 1) * T + (x & T - 1)];
}

export function sheet({ wide = 148, high = 210, per = 12, seed = 1 } = {}) {
    const W = Math.round(wide * per), H = Math.round(high * per), marks = new Float32Array(W * H * 4), deep = new Float32Array(W * H), grain = fibres(W, H, per, seed);
    for (let i = 3; i < marks.length; i += 4) marks[i] = -1e4;
    /** A dab: everything nearer than `r` to the line from a to b (cells), `much` ink, at the time `now`. */
    function dab(ax, ay, bx, by, r, much, now, pen) {
        const creep = pen.creep * per, reach = r + creep + 1, x0 = Math.max(0, Math.floor(Math.min(ax, bx) - reach)), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + reach)), y0 = Math.max(0, Math.floor(Math.min(ay, by) - reach)), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by) + reach)), dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-9, [tr, tg, tb] = pen.takes;
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
            const u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)), d = Math.hypot(x - ax - u * dx, y - ay - u * dy), g = grain(x, y); let c = r + creep * (g * 2 - 0.8) - d + 0.5; if (c <= 0) continue; c = Math.min(1, c);
            const at = y * W + x, m = at * 4; let more;
            if (pen.grain) { const round = 1 - 0.55 * (d / (r + 0.5)) ** 2, full = much * c * round * Math.max(0, Math.min(1, (g - 1 + much * 1.05 * round) * 3.5)); more = now - marks[m + 3] - 2e4 < 0.12 && marks[m + 3] < -5e3 ? Math.max(0, full - deep[at]) : full * (1 - Math.min(1, deep[at] / 1.5)); marks[m + 3] = now - 2e4; } // Rubbed on: never wet, so its time is one long gone.
            else { const full = much * c; more = now - marks[m + 3] < 0.3 ? Math.max(0, full - deep[at]) : full * 0.62 * (1 - Math.min(1, deep[at] / 2.4)) + Math.max(0, full - deep[at]) * 0.38; if (more > 0.004) marks[m + 3] = now; }
            if (more > 0) { deep[at] += more; marks[m] += more * tr; marks[m + 1] += more * tg; marks[m + 2] += more * tb; }
        }
    }
    /** What `w` (from a hand) leaves between two of its seconds; `at` where its beginning lies (mm), `clock` what the sheet's time is at its second 0. Gives the rows it touched, from and to. */
    function lay(w, pen, { from = 0, to = w.seconds, at = [0, 0], clock = 0 } = {}) {
        const a = Math.max(1, Math.ceil(from / w.step)), b = Math.min(w.x.length - 1, Math.ceil(to / w.step) - 1), angle = -(pen.angle ?? 0) * Math.PI / 180, ex = Math.cos(angle) * (pen.edge ?? 0) / 2 * per, ey = Math.sin(angle) * (pen.edge ?? 0) / 2 * per, dips = w.dips ?? [0], wide = Math.ceil((pen.base + pen.flex + pen.creep + (pen.edge ?? 0)) * per) + 2; let d = 0, used = 0, top = H, low = 0;
        if (pen.holds) { for (let i = 1; i < a; i++) { while (dips[d + 1] <= i * w.step) { d++; used = 0; } if (w.press[i]) used += Math.hypot(w.x[i] - w.x[i - 1], w.y[i] - w.y[i - 1]); } }
        for (let i = a; i <= b; i++) {
            if (pen.holds) while (dips[d + 1] <= i * w.step) { d++; used = 0; }
            const p = Math.min(w.press[i], w.press[i - 1]); if (!p) continue;
            const x0 = (w.x[i - 1] + at[0]) * per, y0 = (w.y[i - 1] + at[1]) * per, x1 = (w.x[i] + at[0]) * per, y1 = (w.y[i] + at[1]) * per, went = Math.hypot(x1 - x0, y1 - y0) / per, slow = 1 / (1 + went / w.step / 22), now = clock + i * w.step; used += went; top = Math.min(top, y0 - wide, y1 - wide); low = Math.max(low, y0 + wide, y1 + wide);
            // Full from the pot, then thinner; a nib barely touching gives little.
            const left = pen.holds ? 1.18 - 0.62 * Math.min(1, used / pen.holds) ** 1.6 : 1, touch = Math.min(1, p / 0.16), r = ((pen.base + pen.flex * p ** 1.5) * (0.86 + 0.28 * slow) * (0.75 + 0.25 * left) * (0.6 + 0.4 * touch)) / 2 * per;
            const much = pen.grain ? Math.min(1, 0.3 + 0.75 * p) * touch : (0.62 + 0.55 * slow) * left * touch * (pen.thin ? 1 - pen.thin * (grain(Math.round(used * 9), 7) > 0.8 ? 1 : 0) : 1);
            if (pen.edge) { const n = Math.max(1, Math.ceil(went * per / 0.35)); for (let k = 1; k <= n; k++) { const x = x0 + (x1 - x0) * k / n, y = y0 + (y1 - y0) * k / n; dab(x - ex, y - ey, x + ex, y + ey, r, much, now, pen); } } else dab(x0, y0, x1, y1, r, much, now, pen);
        }
        return low > top ? [Math.max(0, Math.floor(top)), Math.min(H, Math.ceil(low))] : [0, 0];
    }
    /** Flat to a picture, RGBA, as a scanner sees it. */
    function flat({ paper = [0.93, 0.9, 0.82] } = {}) { const out = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) { const g = 0.985 + 0.02 * grain(i % W, i / W | 0); for (let c = 0; c < 3; c++) { const v = paper[c] * g * Math.exp(-marks[i * 4 + c]); out[i * 4 + c] = 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055); } out[i * 4 + 3] = 255; } return out; }
    return { wide, high, per, W, H, marks, deep, lay, flat };
}
