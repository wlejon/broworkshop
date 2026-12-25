// block.js — a wooden block that is cut into. What is left standing prints; nothing can be put back.
//
//   const b = block(plank({ wide: 240, high: 320 }));
//   b.turn([horse], { facing: s.facing(), light: [-0.6, -0.5, 0.6], pitch: 2.2 });         // a form turned: cuts round it, wide in the light
//   b.hold([horse]);                                                     // work from the front to the back: what is held is not cut again
//   b.hatch([hill], { way: (x, y) => 0.3, light: (x, y) => 0.5, pitch: 3 });   // a tone made of separate cuts that follow `way`
//   b.clear([sky], { way: (x, y) => 0 });                                 // wood taken out with a wide gouge, along `way`
//   b.cut([[10, 10], [60, 20]], { width: 1.2 });                          // one cut
//
// Lengths are mm, x right and y down, as it will be printed (the block itself is the other way round; press.js shows it so). A shape is a
// list of outlines [[x, y], ...]; what is inside an odd number of them is in it. A light is how much of the wood goes, 0 to 1. A `v` tool
// goes in as a point and gets wider as it goes deeper; a `u` gouge begins and ends round. Both are pushed in quickly and flicked
// out slowly, so a cut has a direction. Each cut is as deep as it is wide allows, and the ridges between wide ones are left
// standing a little lower than the face, where a roller may still find them.
import { chance, waver } from '/lib/draw/line.js';

const STEEP = 1.7, NONE = -1e6, clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);

/** How far each place is from the nearest where `is` is true, in cells: a Float32Array. */
export function away(is, W, H) {
    const far = 1e12, out = new Float32Array(W * H), n = Math.max(W, H), f = new Float64Array(n), at = new Int32Array(n), z = new Float64Array(n + 1);
    for (let i = 0; i < W * H; i++) out[i] = is[i] ? 0 : far;
    const pass = (from, step, m) => {
        for (let q = 0; q < m; q++) f[q] = out[from + q * step];
        let k = 0; at[0] = 0; z[0] = -1e30; z[1] = 1e30;
        for (let q = 1; q < m; q++) { let s = (f[q] + q * q - f[at[k]] - at[k] * at[k]) / (2 * (q - at[k])); while (s <= z[k]) { k--; s = (f[q] + q * q - f[at[k]] - at[k] * at[k]) / (2 * (q - at[k])); } at[++k] = q; z[k] = s; z[k + 1] = 1e30; }
        k = 0; for (let q = 0; q < m; q++) { while (z[k + 1] < q) k++; const d = q - at[k]; out[from + q * step] = d * d + f[at[k]]; }
    };
    for (let x = 0; x < W; x++) pass(x, W, H); for (let y = 0; y < H; y++) pass(y * W, 1, W);
    for (let i = 0; i < W * H; i++) out[i] = Math.sqrt(out[i]); return out;
}

export function block(wood) {
    const { W, H, per, wide, high } = wood, N = W * H;
    // How far inside a cut a place is (mm; under 0 how far outside, near one), how deep it goes there, and how far a place is from what is held.
    const edge = new Float32Array(N).fill(NONE), deep = new Float32Array(N); let held = null, count = 0;
    /** A shape as how far inside it each place is, mm, under 0 outside. */
    const inside = (shape, less = null, round = 3) => {
        if (!Array.isArray(shape?.[0]?.[0])) throw new Error('block: a shape is a list of outlines, each a list of [x, y]');
        // (Looked at no further off than it matters.)
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const o of shape) for (const [x, y] of o) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } const at = (v, m) => Math.min(m, Math.max(0, Math.round(v * per))), I = at(x0 - round, W - 1), J = at(y0 - round, H - 1), w = at(x1 + round, W) - I || 1, h = at(y1 + round, H) - J || 1;
        const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true }), draw = (s, rule) => { g.beginPath(); for (const o of s) { if (o.length < 3) throw new Error('block: an outline has at least three points'); o.forEach(([x, y], i) => (i ? g.lineTo(x * per - I, y * per - J) : g.moveTo(x * per - I, y * per - J))); g.closePath(); } g.fill(rule); };
        g.fillStyle = '#000'; draw(shape, 'evenodd'); if (less) { g.globalCompositeOperation = 'destination-out'; for (const s of less) draw(s, 'evenodd'); }
        const px = g.getImageData(0, 0, w, h).data, n = w * h, non = new Uint8Array(n), is = new Uint8Array(n); for (let i = 0; i < n; i++) { const a = px[i * 4 + 3]; non[i] = a < 128 ? 1 : 0; is[i] = 1 - non[i]; }
        const d = away(non, w, h), e = away(is, w, h), out = new Float32Array(N).fill(-1e3); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = j * w + i, a = px[k * 4 + 3]; out[(j + J) * W + i + I] = a > 0 && a < 255 ? (a / 255 - 0.5) / per : a ? (d[k] - 0.5) / per : (0.5 - e[k]) / per; } return out;
    };
    const free = (shape, less) => { const d = shape ? inside(shape, less) : new Float32Array(N).fill(1e3); if (held) for (let i = 0; i < N; i++) if (-held[i] < d[i]) d[i] = -held[i]; return d; };
    // (A tool runs on over the edge of the block.)
    const PAST = 5, at = (f, x, y) => { if (x < -PAST || y < -PAST || x >= wide + PAST || y >= high + PAST) return -1; const i = Math.floor(clamp(x * per, 0, W - 1)), j = Math.floor(clamp(y * per, 0, H - 1)); return f[j * W + i]; };

    /** One cut pushed through [x, y, half its width]; `lim` keeps it in. */
    const stamp = (p, u, most, lim) => {
        count++; const lean = wood.across ? 0 : 1;
        for (let k = 0; k + 1 < p.length; k++) {
            const [ax, ay, ar] = p[k], [bx, by, br] = p[k + 1], r = Math.max(ar, br) + 1.5 / per, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-9, i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r) * per)), i1 = Math.min(W - 1, Math.ceil((Math.max(ax, bx) + r) * per)), j0 = Math.max(0, Math.floor((Math.min(ay, by) - r) * per)), j1 = Math.min(H - 1, Math.ceil((Math.max(ay, by) + r) * per));
            // Across the grain the wood tears; along it the tool only slides.
            const tear = 0.03 + 0.09 * Math.abs(lean ? dx : dy) / Math.sqrt(l2);
            for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
                const x = (i + 0.5) / per, y = (j + 0.5) / per, t = clamp(((x - ax) * dx + (y - ay) * dy) / l2), ex = x - ax - dx * t, ey = y - ay - dy * t, d = Math.sqrt(ex * ex + ey * ey), h = ar + (br - ar) * t, c = j * W + i;
                let s = h - d; if (s < -1.5 / per) continue; s += tear * wood.split[c] * Math.min(1, h * 3); if (lim && lim[c] < s) s = lim[c]; if (s > edge[c]) edge[c] = s;
                if (s > 0) { const q = d / h, z = Math.min(most, u ? 0.62 * h * Math.max(0, 1 - q * q) : STEEP * s, lim ? STEEP * lim[c] : 9); if (z > deep[c]) deep[c] = z; }
            }
        }
    };
    /** Points to a cut: as wide as `size(t, x, y)` says (mm), in quickly and out slowly, by a hand that is not quite steady; `driven` [start, end] up against a knife's cut or off the block there, at its full depth. */
    const push = (points, size, { driven = [false, false], u = false, most = 1.5, lim = null, seed = 1, keep = null, steady = 1 }) => {
        const n = points.length; if (n < 2) return; const run = [0]; for (let i = 1; i < n; i++) run.push(run[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])); const all = run[n - 1]; if (all < 0.3) return;
        let wideAt = 0; for (let i = 0; i < n; i++) wideAt = Math.max(wideAt, size(run[i] / all, ...points[i])); const into = Math.min(all * 0.3, (u ? 0.5 : 1.3) * wideAt), out = Math.min(all * 0.6, (u ? 1.1 : 3.4) * wideAt), p = [];
        for (let i = 0; i < n; i++) {
            const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, e = Math.min(1, driven[0] ? 1 : run[i] / into, driven[1] ? 1 : (all - run[i]) / out), ends = u ? Math.sqrt(Math.max(0, e)) : Math.max(0, e) ** 0.85, w = size(run[i] / all, ...points[i]), o = steady * 0.05 * w * waver(run[i] / 7, seed); let h = 0.5 * w * ends * (1 + 0.10 * waver(run[i] / 2.6, seed + 3));
            const x = points[i][0] - (b[1] - a[1]) / l * o, y = points[i][1] + (b[0] - a[0]) / l * o; if (lim && keep !== null) h = Math.min(h, Math.max(0, at(lim, x, y) - keep)); p.push([x, y, h]);
        }
        stamp(p, u, most, lim);
    };
    /** Lines that follow `way` and keep `pitch` from each other, over where `lim` is more than `keep`: lists of points. */
    const flow = (lim, { way, pitch, keep, seed, longest = 1e9 }) => {
        let big = 0.1; for (let j = 0; j <= 24; j++) for (let i = 0; i <= 24; i++) big = Math.max(big, pitch(i / 24 * wide, j / 24 * high)); big *= 1.05; const cw = Math.ceil((wide + 2 * PAST) / big) + 1, ch = Math.ceil((high + 2 * PAST) / big) + 1, cells = Array.from({ length: cw * ch }, () => []), lines = [], cell = (v) => Math.floor((v + PAST) / big), ok = (x, y) => at(lim, x, y) > keep;
        const near = (x, y, mine, d) => { const i = cell(x), j = cell(y), d2 = d * d; for (let b = Math.max(0, j - 1); b <= Math.min(ch - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(cw - 1, i + 1); a++) for (const q of cells[b * cw + a]) if (q[2] !== mine && (q[0] - x) ** 2 + (q[1] - y) ** 2 < d2) return true; return false; };
        const dir = (x, y, last) => { const w = way(x, y); if (w === null || w === undefined) return null; let u = typeof w === 'number' ? [Math.cos(w), Math.sin(w)] : w; const l = Math.hypot(u[0], u[1]); if (l < 1e-6) return null; u = [u[0] / l, u[1] / l]; return last && u[0] * last[0] + u[1] * last[1] < 0 ? [-u[0], -u[1]] : u; };
        const trace = (x0, y0) => {
            if (!ok(x0, y0) || near(x0, y0, -1, pitch(x0, y0) * 0.86)) return false; const id = lines.length, step = pitch(x0, y0) * 0.3, first = dir(x0, y0, null); if (!first) return false; const arm = (s) => { const out = []; let x = x0, y = y0, d = [first[0] * s, first[1] * s], run = 0; while (run < longest) { const m = dir(x + d[0] * step / 2, y + d[1] * step / 2, d); if (!m || m[0] * d[0] + m[1] * d[1] < 0.6) break; x += m[0] * step; y += m[1] * step; if (!ok(x, y) || near(x, y, id, pitch(x, y) * 0.55)) break; if (out.length > 12 && Math.hypot(x - x0, y - y0) < step) break; d = m; run += step; out.push([x, y]); } return out; };
            const line = [...arm(-1).reverse(), [x0, y0], ...arm(1)]; if (line.length < 4) return false; for (const [x, y] of line) cells[cell(y) * cw + cell(x)].push([x, y, id]); line.step = step; lines.push(line); return true;
        };
        const grow = (from) => { for (let k = from; k < lines.length; k++) { const l = lines[k]; for (let i = 1; i + 1 < l.length; i += 3) for (const s of [1, -1]) { const dx = l[i + 1][0] - l[i - 1][0], dy = l[i + 1][1] - l[i - 1][1], n = Math.hypot(dx, dy) || 1, p = pitch(...l[i]); trace(l[i][0] - dy / n * p * s, l[i][1] + dx / n * p * s); } } };
        for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) { const x = (i + 0.2 + 0.6 * chance(i, j, seed)) * big, y = (j + 0.2 + 0.6 * chance(j, i, seed + 1)) * big, from = lines.length; if (trace(x, y)) grow(from); }
        // (And whatever small places those did not come to.)
        let least = big; for (let j = 0; j <= 24; j++) for (let i = 0; i <= 24; i++) least = Math.min(least, pitch(i / 24 * wide, j / 24 * high)); for (let y = least / 2; y < high; y += least) for (let x = least / 2; x < wide; x += least) { const from = lines.length; if (trace(x, y)) grow(from); }
        return lines;
    };

    const me = {
        wood, W, H, per, wide, high, edge, deep, inside,
        /** How many times a tool has gone in. */
        get cuts() { return count; },
        /** One cut through points; `width` mm at its widest, `swell(t)` 0 to 1 along it; `within` a shape it stays in. */
        cut(points, { width = 1, swell = () => 1, tool = 'v', within = null, depth = 1.5, seed = count + 1, steady = 1 } = {}) {
            if (tool !== 'v' && tool !== 'u') throw new Error(`block: no tool '${tool}': v or u`); const p = []; for (let i = 0; i + 1 < points.length; i++) { const [a, b] = [points[i], points[i + 1]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.6)); for (let k = 0; k < n; k++) p.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } p.push(points.at(-1));
            push(p, (t) => width * swell(t), { u: tool === 'u', most: depth, lim: within || held ? free(within, null) : null, seed, steady }); return me;
        },
        /**
         * A shape filled with separate cuts that run along `way(x, y)` (radians, or [dx, dy]; null for none there), `pitch` mm from each other, and take
         * `light(x, y)` of the wood away. `pitch` may be a function of the place, for what goes off into the distance. Each is `long` [least, most] mm; `keep` mm are left standing inside the shape's outline;
         * a cut narrower than about `least` mm is not made.
         */
        hatch(shape, { way, light = () => 0.5, pitch = 2, long = [12, 40], keep = 0, tool = 'v', least: fine = 0.16, less = null, depth = 1.5, seed = 1, steady = 1 } = {}) {
            const lim = free(shape, less), apart = typeof pitch === 'function' ? pitch : () => pitch, lines = flow(lim, { way, pitch: apart, keep, seed }), most = (p) => light(...p) * apart(...p);
            lines.forEach((l, n) => {
                const back = chance(n, seed, 5) < 0.12, run = back ? [...l].reverse() : l, step = l.step, least = fine * (0.7 + 1.5 * chance(n, seed, 9) ** 2); let i = Math.floor(chance(n, seed, 6) * 6 * (1 - clamp(light(...run[0]))));
                while (i < run.length) {
                    while (i < run.length && most(run[i]) < least) i++; const want = Math.ceil((long[0] + (long[1] - long[0]) * chance(n, i, seed + 7)) / step); let j = i; while (j < run.length && j - i < want && most(run[j]) >= least) j++;
                    // Never a stub at the end of a line.
                    if (run.length - j < long[0] * 0.4 / step) while (j < run.length && most(run[j]) >= least) j++;
                    if (j - i > 3) push(run.slice(i, j), (_, x, y) => apart(x, y) * 1.12 * clamp(light(x, y)), { u: tool === 'u', most: depth, lim, keep, seed: seed * 97 + n * 7 + i, steady });
                    // Where little is to be left the next cut begins in the end of the last, and there is no bead between them.
                    const end = run[Math.min(j, run.length - 1)], share = clamp(light(...end)), lap = share > 0.6 && j < run.length ? Math.min(j - i - 2, Math.round((share - 0.6) * 4 * apart(...end) / step)) : 0; i = j + (lap > 0 ? -lap : 1 + Math.round(chance(i, n, seed + 8) * 3));
                }
            }); return me;
        },
        /**
         * A form turned by its cuts: `facing(x, y)` is which way its surface faces ([right, down, toward us] or null), `light` where light comes from.
         * They go about it as hoops go about a barrel whose length lies along `round` ([right, down, toward us], or a function of the place: a neck lies
         * another way than a belly); one that comes a little toward us shows the hoops bent. `soft` over 1 keeps the light to where it falls straight,
         * `back` is what the ground throws up into the shade.
         */
        turn(shape, { facing, light = [-0.6, -0.55, 0.6], round = [0, 1, 0.4], pitch = 2, soft = 1.3, most = 0.95, back = 0.25, dark = 0, keep = 0.5, ...o }) {
            const l = Math.hypot(...light), to = light.map((v) => v / l), about = typeof round === 'function' ? round : () => round;
            return me.hatch(shape, { ...o, pitch, keep, way: (x, y) => { const n = facing(x, y); if (!n) return null; const a = about(x, y); return [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2]]; }, light: (x, y) => { const n = facing(x, y); if (!n) return 0; const d = n[0] * to[0] + n[1] * to[1] + n[2] * to[2], under = Math.max(0, -(n[0] * to[0] + n[1] * to[1])) * (1 - n[2]) * back; return clamp((d > 0 ? most * d ** soft : 0) + under - dark); } });
        },
        /** Wood taken out: a knife round it, then a gouge `gouge` mm wide along `way`. What it leaves standing between its passes is levelled `level` mm down (0: not at all). */
        clear(shape, { way = () => (wood.across ? 0 : Math.PI / 2), gouge = 3.6, keep = 0, level = 0.3, long = [18, 60], less = null, depth = 1.3, seed = 1 } = {}) {
            const lim = free(shape, less), pitch = gouge * 0.72, knife = 0.9; if (keep) for (let i = 0; i < N; i++) lim[i] -= keep;
            for (let i = 0; i < N; i++) { const s = lim[i]; if (s < -1.5 / per) continue; const v = level ? s : Math.min(s, knife - s), z = s < knife * 1.6 ? Math.min(depth * 0.6, STEEP * (level ? s : v)) : level ? Math.min(level, STEEP * s) : 0; if (v > edge[i]) edge[i] = v; if (z > deep[i]) deep[i] = z; }
            flow(lim, { way, pitch: () => pitch, keep: 0.2, seed }).forEach((l, n) => { const step = l.step; for (let i = 0; i < l.length;) { let j = Math.min(l.length, i + Math.ceil((long[0] + (long[1] - long[0]) * chance(n, i, seed)) / step)); if (l.length - j < 5) j = l.length; push(l.slice(Math.max(0, i - 3), j), () => gouge * (0.85 + 0.4 * chance(n, i, seed + 2)), { u: true, driven: [i === 0, j === l.length], most: depth, lim, seed: seed * 31 + n * 5 + i }); i = j; } }); return me;
        },
        /** What is not to be cut from now on, whatever comes near it. */
        hold(shape, { grow = 0, less = null } = {}) { const d = inside(shape, less, 3 + grow); if (!held) held = new Float32Array(N).fill(-1e3); for (let i = 0; i < N; i++) if (d[i] + grow > held[i]) held[i] = d[i] + grow; return me; },
        /** How much of the face is still standing, 0 to 1, over a shape or all of it. */
        standing(shape = null) { const d = shape ? inside(shape) : null; let s = 0, n = 0; for (let i = 0; i < N; i++) if (!d || d[i] > 0) { n++; s += clamp(0.5 - edge[i] * per); } return s / n; },
    };
    return me;
}
