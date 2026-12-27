// labels.js — names on a map that is drawn nearer and further: none on top of another, none that comes and goes.
//
//   import { labels } from '/lib/atlas/labels.js';
//   const N = labels({ from: 6, to: 640 });      // the scales it will be seen at, px to a km
//   whole(N.add([                                // (lib/kit/steps.js whole) or in steps: each name is yielded as it finds its place
//       { text: 'Aldmouth', at: [57, 20], font: '600 17px Hearth', dot: 5, rank: 90 },          // beside a place
//       { text: 'Aldren', line, font: 'italic 14px Hearth', every: 420, off: 9, rank: 60 },     // along a line, and again
//       { text: 'THE HARROWS', at: [180, 60], font: '20px Hearth', space: 9, until: 30, rank: 80 } ]));
//   N.draw(ctx, { x, y, per, wide, high }, come);    // those that show there: x, y km of the top left; come(name), 0 to 1, for one just added
//
// More may be added later: they find room beside what is there, and move none of it.
//
// A name has one scale it comes in at, and from there on, nearer, it is always there, on the same side of its place
// (Been, Daiches and Yap 2006). So a map can be moved about without a name jumping, and any frame can be drawn
// without knowing the one before. The scale is found by trying from the nearest out, the highest `rank` first: a name
// goes in as far out as it fits beside those before it. `until` lets one go again, as a mountain range's must.
//
// at/line   km. A line's name is set along it, upright, where it runs straightest, again `every` px of it
// dot       how far from the place itself a name keeps, px (0: the name is on the place, as an area's is)
// off       how far above its line a name stands, px. on: [per, ...] may be used to say `least`, the first scale it may show at
// fill, halo (a colour, null for none), edging (how wide a halo, px), space (between letters, px), size(per) (a factor), lines (a text of several, split at '\n')
import { ease, lengthOf, thin } from './lines.js';

const STEP = 0.25;                                   // octaves between the scales tried
// A name's halo is the name itself, set round about: filled letters are drawn from the glyph atlas, outlined ones are not.
const RING = Array.from({ length: 10 }, (_, i) => [Math.cos(i * Math.PI / 5), Math.sin(i * Math.PI / 5)]);

export function labels({ from = 5, to = 600, margin = 2 } = {}) {
    const pen = document.createElement('canvas').getContext('2d'), widths = new Map();
    const letters = (text, font, space) => { const k = font + '|' + space + '|' + text; let w = widths.get(k); if (!w) { pen.font = font; const all = [...text]; let run = ''; w = [0]; for (const [i, c] of all.entries()) { run += c; w.push(pen.measureText(run).width + (i < all.length - 1 ? space * (i + 1) : space * i)); } widths.set(k, w); } return w; };
    const steps = Math.max(1, Math.ceil(Math.log2(to / from) / STEP)), per = l => from * 2 ** (l * STEP), CELL = 48, taken = Array.from({ length: steps + 1 }, () => new Map());
    const hits = (l, boxes) => { const g = taken[l]; for (const [x0, y0, x1, y1] of boxes) for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (const b of g.get(i * 1048576 + j) ?? []) if (b[0] < x1 && b[2] > x0 && b[1] < y1 && b[3] > y0) return true; return false; };
    const take = (l, boxes) => { const g = taken[l]; for (const b of boxes) for (let j = Math.floor(b[1] / CELL); j <= Math.floor(b[3] / CELL); j++) for (let i = Math.floor(b[0] / CELL); i <= Math.floor(b[2] / CELL); i++) { const k = i * 1048576 + j; let c = g.get(k); if (!c) g.set(k, c = []); c.push(b); } };
    const sizeOf = n => parseFloat(/([\d.]+)px/.exec(n.font)?.[1] ?? 12);

    /** The boxes a name covers at scale `s`, px from the map's corner; null where it cannot be set. */
    const cover = (n, s) => {
        const k = n.size?.(s) ?? 1, h = n.tall * k, m = margin;
        if (!n.line) { const x = n.at[0] * s + n.dx * k, y = n.at[1] * s + n.dy * k, w = n.wide * k; return [[x - m, y - h * 0.5 * n.rows.length - m, x + w + m, y + h * 0.5 * n.rows.length + m]]; }
        const g = along(n, s, k); if (!g) return null; return g.map(([x, y]) => [x - h * 0.45 - m, y - h * 0.5 - m, x + h * 0.45 + m, y + h * 0.5 + m]);
    };
    /** Each letter's place along the line, [x, y, angle], or null: too short there, or too bent. */
    const along = (n, s, k) => {
        const w = n.w, wide = w.at(-1) * k, L = n.path.at(s), mid = n.mid * L.long * s, a = mid - wide / 2; if (a < 2 || mid + wide / 2 > L.long * s - 2) return null;
        const find = d => { let lo = 0, hi = L.run.length - 1; d /= s; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L.run[m] <= d) lo = m; else hi = m; } const t = (d - L.run[lo]) / (L.run[hi] - L.run[lo] || 1), p = L.p[lo], q = L.p[hi]; return [(p[0] + (q[0] - p[0]) * t) * s, (p[1] + (q[1] - p[1]) * t) * s]; };
        const A = find(a), B = find(a + wide), back = B[0] < A[0], out = []; let was = null, bent = 0;
        for (let i = 0; i < w.length - 1; i++) {
            const u = w[i] * k, v = w[i + 1] * k - (i < w.length - 2 ? (n.space ?? 0) * k : 0), c = (u + v) / 2, d = back ? a + wide - c : a + c, e = Math.max((v - u) / 2, n.tall * k * 0.7), p = find(Math.max(0, d - e)), q = find(d + e), f = find(d);
            let t = Math.atan2(q[1] - p[1], q[0] - p[0]); if (back) t += Math.PI; if (was !== null) { let g = t - was; g -= 2 * Math.PI * Math.round(g / (2 * Math.PI)); bent = Math.max(bent, Math.abs(g)); } was = t;
            const o = -(n.off ?? 0) * k; out.push([f[0] - Math.sin(t) * o, f[1] + Math.cos(t) * o, t]);
        }
        return bent > 0.42 ? null : out;
    };

    const pathOf = line => {
        const made = [], long = lengthOf(line);
        return { long, at(s) {
            const k = Math.max(0, Math.min(9, Math.round(Math.log2(s / from)))); if (made[k]) return made[k];
            const p = ease(thin(line.map(q => [q[0], q[1]]), 5 / (from * 2 ** k)), { passes: 3, fine: 6 }), run = [0]; for (let j = 1; j < p.length; j++) run.push(run[j - 1] + Math.hypot(p[j][0] - p[j - 1][0], p[j][1] - p[j - 1][1]));
            return made[k] = { p, run, long: run.at(-1) };
        } };
    };

    const level = s => Math.max(0, Math.ceil(Math.log2(s / from) / STEP - 1e-6)), out = [];
    /** The names of `list`, the highest rank first, each where there is room for it. */
    function* add(list) {
        const all = [];
        for (const [i, n] of list.entries()) {
            yield;
            if (typeof n.text !== 'string' || !n.font || !(n.at || n.line)) throw new TypeError(`labels: name ${i} wants text, font, and at: [x, y] or line: [[x, y], ...]`);
            const rows = n.text.split('\n'), tall = sizeOf(n) * 1.12, space = n.space ?? 0, base = { rank: 0, fill: '#222', halo: 'rgba(247,243,230,0.85)', ...n, rows, tall };
            if (n.line) {
                // The line as it is seen at each scale: far off a river's small bends are gone, and its name does not follow them.
                const path = pathOf(n.line), w = letters(n.text, n.font, space), every = Math.max(n.every ?? 500, w.at(-1) * 1.6);
                // Halves of halves: each new one comes in between two that are there.
                for (let d = 1; d <= 512; d *= 2) for (let j = 0; j < d; j++) { const least = Math.max(n.least ?? 0, d === 1 ? 0 : every * d / path.long); if (least > to) continue; all.push({ ...base, w, path, mid: (j + 0.5) / d, least, rank: base.rank - Math.log2(d) * 4, shifts: 0.32 / d }); }
            } else { const w = rows.map(r => letters(r, n.font, space).at(-1)); all.push({ ...base, w, wide: Math.max(...w), least: n.least ?? 0 }); }
        }
        all.sort((a, b) => b.rank - a.rank);
        /** How far out a name can come in, with its boxes from there on. */
        const reach = n => { const first = level(Math.max(from, n.least)), last = n.until ? Math.min(steps, Math.ceil(Math.log2(n.until / from) / STEP)) : steps, boxes = []; let l = last; for (; l >= first; l--) { const b = cover(n, per(l)); if (!b || hits(l, b)) break; boxes[l] = b; } return { l: l + 1, last, boxes }; };
        for (const n of all) {
            yield;
            let best = null, how = null; const tries = [];
            if (n.line) for (const q of [0, 0.35, -0.35, 0.7, -0.7, 1, -1]) tries.push({ mid: n.mid + q * n.shifts });
            else if (!n.dot) tries.push({ dx: -n.wide / 2, dy: 0 });
            else { const d = n.dot + 3, h = n.tall * 0.5 * n.rows.length; for (const [x, y] of n.sides ?? [[1, 0], [-1, 0], [1, -1], [1, 1], [-1, -1], [-1, 1], [0, -1], [0, 1]]) tries.push({ dx: x > 0 ? (y ? d * 0.6 : d) : x < 0 ? -n.wide - (y ? d * 0.6 : d) : -n.wide / 2, dy: y * (d * 0.5 + h), edge: x }); }
            for (const t of tries) { const m = Object.assign(n, t), r = reach(m); if (r.l <= r.last && (!best || r.l < best.l)) { best = r; how = t; if (r.l <= level(Math.max(from, n.least))) break; } }
            if (!best) continue;
            Object.assign(n, how); n.shows = per(best.l); for (let l = best.l; l <= best.last; l++) take(l, best.boxes[l]);
            out.push(n); yield n;
        }
    }
    return {
        all: out, add,
        /** How strongly a name shows at a scale, 0 to 1: it comes in over a quarter of an octave. */
        shown: (n, s) => Math.min(1, Math.max(0, s <= from * 1.001 && n.shows <= from ? 1 : Math.log2(s / n.shows) / STEP + (n.shows <= from ? 1 : 0))) * (n.until ? Math.min(1, Math.max(0, Math.log2(n.until / s) / STEP)) : 1),
        draw(g, { x, y, per: s, wide, high }, come = () => 1) {
            g.save(); g.textBaseline = 'middle'; g.lineJoin = 'round'; let count = 0;
            for (let i = out.length - 1; i >= 0; i--) {
                const n = out[i], show = this.shown(n, s) * come(n); if (show <= 0) continue; const k = n.size?.(s) ?? 1;
                if (!n.line) {
                    const u = (n.at[0] - x) * s + n.dx * k, v = (n.at[1] - y) * s + n.dy * k; if (u > wide || v > high + 60 || u + n.wide * k < 0 || v < -60) continue;
                    g.globalAlpha = show; g.save(); g.translate(u, v); g.scale(k, k); g.font = n.font; const word = (how, r, a, b) => { if (!n.space) return g[how](r, a, b); const w = letters(r, n.font, n.space); [...r].forEach((c, i) => g[how](c, a + w[i], b)); };
                    n.rows.forEach((r, j) => { const a = n.edge < 0 ? n.wide - n.w[j] : n.edge > 0 ? 0 : (n.wide - n.w[j]) / 2, b = (j - (n.rows.length - 1) / 2) * n.tall; if (n.halo) { g.fillStyle = n.halo; for (const [u, v] of RING) word('fillText', r, a + u * (n.edging ?? 1.6), b + v * (n.edging ?? 1.6)); } g.fillStyle = n.fill; word('fillText', r, a, b); }); g.restore(); count++;
                } else {
                    const c = n.path.at(s), q = Math.min(c.p.length - 1, Math.round(n.mid * (c.p.length - 1))), m = 300 + n.w.at(-1); const px = (c.p[q][0] - x) * s, py = (c.p[q][1] - y) * s, wander = c.long * s * 0.5; if (px < -m - wander || py < -m - wander || px > wide + m + wander || py > high + m + wander) continue;
                    const at = along(n, s, k); if (!at) continue; const ox = x * s, oy = y * s; if (at.every(([a, b]) => a - ox < -20 || b - oy < -20 || a - ox > wide + 20 || b - oy > high + 20)) continue;
                    g.globalAlpha = show; g.font = n.font; g.textAlign = 'center'; const all = [...n.text];
                    for (const pass of n.halo ? [0, 1] : [1]) for (const [j, [a, b, t]] of at.entries()) { const cs = Math.cos(t) * k, sn = Math.sin(t) * k; g.save(); g.transform(cs, sn, -sn, cs, a - ox, b - oy); if (pass) { g.fillStyle = n.fill; g.fillText(all[j], 0, 0); } else { g.fillStyle = n.halo; for (const [u, v] of RING) g.fillText(all[j], u * (n.edging ?? 1.4), v * (n.edging ?? 1.4)); } g.restore(); }
                    g.textAlign = 'start'; count++;
                }
            }
            g.restore(); return count;
        },
    };
}
