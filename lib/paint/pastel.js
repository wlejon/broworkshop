// pastel.js — working a coloured sheet up and down from its own tone with a box of sticks.
//
//   const page = await createPaper({ width: 1200, height: 1500, surface: 'laid', color: '#8d7b69' });
//   page.load('white', 'black', 'gamboge', 'vermilion', 'crimson', 'ultramarine', 'cerulean', 'viridian');
//   const box = sticks(page, { night: '#26263a', rust: '#a8452a', flesh: '#e8a06c', ice: '#a9c8ea', cream: '#fff0cf' }, { color: '#8d7b69' });
//   work(page, want, { box, way });                    // want: (x, y) => [r, g, b] of linear light, or null where the paper stays
//   soften(page, soft, { way, size: 40 });             // a finger, where soft(x, y) says how much
//   work(page, want, { box, way, goings: LAST });
//
// Nothing is mixed. Each going looks at the page as an eye does that sees tones and not lines, and where that is not yet
// what is wanted, takes the one stick that, broken over what lies there, brings it nearest; how hard it is pressed is
// how much of that colour is needed. So blue beside orange makes a grey that is alive, and where the paper is
// right already it is left: it is the middle tone.
import { chance, waver } from '/lib/draw/line.js';
import { linear, mixer } from '/lib/paint/palette.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ON = [0.16, 0.3, 0.45, 0.62, 0.82];
const cbrt = Math.cbrt;
/** Oklab of linear light, colour counted `rich` times. */
function look(r, g, b, out, rich = 1.5) {
    const l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    out[0] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s; out[1] = (1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s) * rich; out[2] = (0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s) * rich;
}

/** A box of sticks by name, '#rrggbb' each: the nearest the page's pigments come to it. [{ name, paint, light: linear [r, g, b], off }], dark to light. */
export function sticks(page, colors, { color = null } = {}) {
    const mix = mixer(page.names, { color });
    return Object.entries(colors).map(([name, c]) => { const { paint, color: got, off } = mix.near(c); return { name, paint, light: linear(got), off }; }).sort((a, b) => a.light[1] - b.light[1]);
}

/**
 * Goings over, first to last: `brush` ('edge' the stick laid flat, 'stick' its end) of `size`, `every` px between strokes, `long` px, `turn` from the way of the form (`across` it is laid, not along it),
 * `eye` how far a tone is judged over (px), `least` how much nearer a stroke must bring it (0.02 is just seen), `most` the hardest it is pressed.
 */
export const GOINGS = [
    { brush: 'edge', size: 54, every: 30, long: 120, turn: 0.2, eye: 26, least: 0.05, most: 0.55 },
    { brush: 'edge', size: 34, every: 19, long: 80, turn: -0.25, eye: 15, least: 0.035, most: 0.6 },
    { brush: 'stick', size: 13, every: 11, long: 70, turn: 0.1, eye: 9, least: 0.03, most: 0.7 },
    { brush: 'stick', size: 8, every: 8, long: 50, turn: 0.3, eye: 6, least: 0.03, most: 0.8 },
];
/** After the finger: lines, crisp, few, and pressed. */
export const LAST = [
    { brush: 'stick', size: 6, every: 7.5, long: 44, turn: 0.15, eye: 5, least: 0.035, most: 0.85 },
    { brush: 'stick', size: 3.6, every: 5, long: 28, turn: -0.1, eye: 3, least: 0.05, most: 1.05 },
];

/** Three numbers a cell of `step` px over a box, eased, each cell by how much is known there. */
function eased(from, has, wide, tall, r) {
    if (r < 1) return from;
    let a = from.slice(), w = has.slice(); const run = (n, m, at) => { const A = new Float32Array(a.length), B = new Float32Array(w.length); for (let j = 0; j < m; j++) { const s = [0, 0, 0]; let k = 0; const add = (i, q) => { if (i < 0 || i >= n) return; const c = at(i, j); k += w[c] * q; for (let e = 0; e < 3; e++) s[e] += a[c * 3 + e] * q; }; for (let i = -r; i < r; i++) add(i, 1); for (let i = 0; i < n; i++) { add(i + r, 1); if (i > 0) add(i - r - 1, -1); const c = at(i, j); B[c] = k; for (let e = 0; e < 3; e++) A[c * 3 + e] = s[e]; } } a = A; w = B; };
    for (let c = 0; c < w.length; c++) for (let e = 0; e < 3; e++) a[c * 3 + e] *= w[c];
    for (let n = 0; n < 2; n++) { run(wide, tall, (i, j) => j * wide + i); run(tall, wide, (i, j) => i * wide + j); const k = 1 / (2 * r + 1) ** 2; for (let c = 0; c < w.length; c++) { w[c] *= k; for (let e = 0; e < 3; e++) a[c * 3 + e] *= k; } }
    for (let c = 0; c < w.length; c++) { const k = w[c] > 1e-3 ? 1 / w[c] : 0; for (let e = 0; e < 3; e++) a[c * 3 + e] *= k; }
    return a;
}
const LIN = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });

/**
 * Brings the page toward `want` (x, y) => linear [r, g, b] or null, with the sticks of `box`, in `goings`. `way` (x, y) => radians, how the form goes. `within` [x, y, w, h] is the part of the page;
 * `where` (x, y) => 0 to 1 how likely a stroke is to begin there; `stray` how much the hand takes another stick that would do nearly as well, so that no
 * passage is of one colour; `tame` how much it is held against a stick to be far from the colour wanted (0: any that mixes to it will do, and there are flecks of everything); `loose` how far one stroke's way is from the next's. `each(count, stick)` after every stroke. Gives how many strokes it took of each stick.
 */
export function work(page, want, { box, way = () => -0.9, goings = GOINGS, within = [...page.corner, page.width / page.scale, page.height / page.scale], where = null, stray = 0.02, tame = 0.22, loose = 0.14, seed = 1, each = null } = {}) {
    const [bx, by, bw, bh] = within, step = Math.max(1.5, Math.min(3, Math.min(...goings.map((g) => g.eye)) / 2)), wide = Math.ceil(bw / step), tall = Math.ceil(bh / step), asks = new Float32Array(wide * tall * 3), has = new Float32Array(wide * tall), count = {}; let drawn = 0;
    for (let j = 0; j < tall; j++) for (let i = 0; i < wide; i++) { const v = want(bx + (i + 0.5) * step, by + (j + 0.5) * step), c = j * wide + i; if (v) { has[c] = 1; asks.set(v, c * 3); } }
    const at = (x, y) => clamp(Math.floor((y - by) / step), 0, tall - 1) * wide + clamp(Math.floor((x - bx) / step), 0, wide - 1), n = box.length, lights = box.map((s) => s.light), A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0];
    goings.forEach((go, pass) => {
        const im = page.image(), k = page.scale, now = new Float32Array(wide * tall * 3), px = Math.max(1, Math.round(step * k)), [cx, cy] = page.corner, r = Math.round(go.eye / step / 1.6);
        for (let j = 0; j < tall; j++) for (let i = 0; i < wide; i++) { const x = Math.floor((bx + i * step - cx) * k), y = Math.floor((by + j * step - cy) * k); let m = 0, s0 = 0, s1 = 0, s2 = 0; for (let v = Math.max(0, y); v < Math.min(im.height, y + px); v++) for (let u = Math.max(0, x); u < Math.min(im.width, x + px); u++) { const o = (v * im.width + u) * 4; s0 += LIN[im.data[o]]; s1 += LIN[im.data[o + 1]]; s2 += LIN[im.data[o + 2]]; m++; } const c = (j * wide + i) * 3; if (m) { now[c] = s0 / m; now[c + 1] = s1 / m; now[c + 2] = s2 / m; } }
        const seen = eased(now, has, wide, tall, r), goal = eased(asks, has, wide, tall, Math.floor(r / 2)), most = go.most ?? 0.8;
        /** How near stick `s` can bring a place, and how much of it that takes: [how much is gained, how much of it]. */
        const gains = (c, s, base) => {
            const S = lights[s], o = c * 3; let best = base, on = 0; look(goal[o], goal[o + 1], goal[o + 2], A);
            for (const a of ON) { if (a > most * 1.1) break; look(seen[o] * (1 - a) + S[0] * a, seen[o + 1] * (1 - a) + S[1] * a, seen[o + 2] * (1 - a) + S[2] * a, B); const d = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) + a * wild(S); if (d < best - 0.002) { best = d; on = a; } }
            return [base - best, on];
        };
        /** What a stick costs for being itself far from what is wanted (which is in A): it would do from across the room, and be a fleck from near by. */
        const wild = (S) => { look(S[0], S[1], S[2], C); return tame * Math.max(0, Math.hypot(A[0] - C[0], A[1] - C[1], A[2] - C[2]) - 0.12); };
        /** Whether a place at the side of a broad stroke can bear it: it is to be drawn on, and is not made worse. */
        const bears = (x, y, s, p) => {
            if (!inside(x, y)) return true; const c = at(x, y), o = c * 3, S = lights[s], a = p * 0.8; if (!has[c]) return false;
            look(goal[o], goal[o + 1], goal[o + 2], A); look(seen[o] * (1 - a) + S[0] * a, seen[o + 1] * (1 - a) + S[1] * a, seen[o + 2] * (1 - a) + S[2] * a, B); const d = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
            look(seen[o], seen[o + 1], seen[o + 2], C); return d < Math.hypot(A[0] - C[0], A[1] - C[1], A[2] - C[2]) + go.least * 0.8;
        };
        const off = (c) => { const o = c * 3; look(goal[o], goal[o + 1], goal[o + 2], A); look(seen[o], seen[o + 1], seen[o + 2], B); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); };
        const every = go.every, cols = Math.ceil(bw / every) + 3, near = new Map(), key = (x, y) => Math.floor((y - by) / every + 1) * cols + Math.floor((x - bx) / every + 1), clear = (x, y, d, me) => { const q = key(x, y); for (const row of [-cols, 0, cols]) for (let i = -1; i < 2; i++) for (const p of near.get(q + row + i) ?? []) if (p[2] !== me && Math.hypot(p[0] - x, p[1] - y) < d) return false; return true; };
        const inside = (x, y) => x >= bx && y >= by && x < bx + bw && y < by + bh, pace = Math.max(2.5, go.size * 0.3), lines = [], rows = Math.ceil(bh / every), across = Math.ceil(bw / every); let id = 0;
        for (let j = 0; j < rows; j++) for (let i = 0; i < across; i++) {
            const h = (e) => chance(seed + pass * 31, j * across + i, e), x = bx + (i + 0.5 + 0.8 * (h(1) - 0.5)) * every, y = by + (j + 0.5 + 0.8 * (h(2) - 0.5)) * every; if (!inside(x, y)) continue;
            const c = at(x, y); if (!has[c] || (where && h(6) >= where(x, y)) || !clear(x, y, every * 0.9, -1)) continue;
            const base = off(c); if (base < go.least) continue;
            let s = -1, top = go.least; for (let e = 0; e < n; e++) { const [g] = gains(c, e, base); if (g > go.least && g + stray * (chance(seed + pass, id * 17 + e, 9) - 0.5) > top) { top = g; s = e; } } if (s < 0) continue; id++;
            const lean = (h(5) - 0.5) * 2 * loose + (go.turn ?? 0), long = go.long * (0.5 + 0.8 * h(3)), first = way(x, y) + lean, press = (u, v) => { if (!inside(u, v)) return 0; const q = at(u, v); if (!has[q]) return 0; const [g, a] = gains(q, s, off(q)); return g > go.least * 0.45 ? clamp(0.08 + a * 0.95, 0, most) : 0; };
            const trace = (a) => { const out = []; let u = x, v = y; for (let gone = 0; gone < long / 2; gone += pace) { let t = way(u, v) + lean; while (t - a > Math.PI / 2) t -= Math.PI; while (a - t > Math.PI / 2) t += Math.PI; a = t; u += Math.cos(a) * pace; v += Math.sin(a) * pace; const p = press(u, v), w = go.size > 9 ? go.size * 0.4 : 0; if (!p || (w && !(bears(u - Math.sin(a) * w, v + Math.cos(a) * w, s, p) && bears(u + Math.sin(a) * w, v - Math.cos(a) * w, s, p))) || !clear(u, v, every * 0.55, id)) break; out.push([u, v, p]); } return out; };
            const line = [...trace(first + Math.PI).reverse(), [x, y, press(x, y) || 0.2], ...trace(first)]; if ((line.length - 1) * pace < go.size * (go.brush === 'edge' ? 0.3 : 0.8)) continue;
            for (const [u, v] of line) { const q = key(u, v); if (!near.has(q)) near.set(q, []); near.get(q).push([u, v, id]); } lines.push({ s, line, id, flip: h(4) < 0.5, a: first });
        }
        // One stick is taken up, used wherever it is wanted, and put down: dark ones first, lights over them.
        lines.sort((a, b) => a.s - b.s || a.id - b.id);
        for (const { s, line, id: me, flip, a } of lines) {
            // It comes down, goes, and is lifted, a little unsteady; the pressure is a hand's, which does not jump.
            const m = line.length - 1, pts = line.map(([u, v, p], e) => { const q = (line[Math.max(0, e - 1)][2] + 2 * p + line[Math.min(m, e + 1)][2]) / 4, w = waver(e * 0.4, me + seed) * go.size * 0.06; return [u + w, v - w, q * Math.min(1, 0.7 + e * 0.3) * Math.min(1, 0.45 + (m - e) * 0.3), 1, 0, 0]; });
            page.draw(flip ? pts.reverse() : pts, box[s].paint, { medium: 'pastel', brush: go.brush, size: go.size, seed: me + pass * 977, ...(go.brush === 'edge' ? { turn: a + Math.PI / 2 } : {}), ...go.with }); count[box[s].name] = (count[box[s].name] ?? 0) + 1; each?.(++drawn, box[s]);
        }
    });
    return count;
}

/** A finger over it, along the form: `soft` (x, y) => 0 to 1 how much. It takes one thing into the next, and the grain out. Gives how many times it went. */
export function soften(page, soft, { way = () => -0.9, size = 40, every = size * 0.7, long = size * 2.6, much = 0.7, within = [...page.corner, page.width / page.scale, page.height / page.scale], seed = 1, each = null } = {}) {
    const [bx, by, bw, bh] = within, rows = Math.ceil(bh / every), cols = Math.ceil(bw / every); let n = 0;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const h = (e) => chance(seed, j * cols + i, e), x = bx + (i + 0.5 + 0.6 * (h(1) - 0.5)) * every, y = by + (j + 0.5 + 0.6 * (h(2) - 0.5)) * every, p = soft(x, y); if (!(p > 0.04)) continue;
        const line = [], pace = size * 0.22; let a = way(x, y) + (h(3) - 0.5) * 0.5, u = x - Math.cos(a) * long / 2, v = y - Math.sin(a) * long / 2;
        for (let gone = 0; gone <= long; gone += pace) { let t = way(u, v); while (t - a > Math.PI / 2) t -= Math.PI; while (a - t > Math.PI / 2) t += Math.PI; a += (t - a) * 0.4; const q = soft(u, v); if (q > 0.04) line.push([u, v, much * q * Math.min(1, 0.3 + Math.min(gone, long - gone) / long * 3), 1, 0, 0]); else if (line.length) break; u += Math.cos(a) * pace; v += Math.sin(a) * pace; }
        if (line.length < 3) continue; page.draw(h(4) < 0.5 ? line : line.reverse(), {}, { medium: 'smudge', brush: 'finger', size: size * (0.8 + 0.4 * h(5)), seed: ++n }); each?.(n);
    }
    return n;
}
