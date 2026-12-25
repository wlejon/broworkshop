// letters.js — capitals as a comic is lettered: each written again with a round pen, so no two are the same.
//
//   import { createLetters } from '/lib/comic/letters.js';
//   const pen = createLetters({ size: 30 });                      // a capital's height, px
//   pen.width('IT *NEVER* STOPS');                                 // *leaning and heavy* for what is said hard
//   pen.write(ctx, 'IT NEVER STOPS', x, y, { seed: 4 });           // y the line they stand on
//
// Letters are ways of a pen in a box one high: 0 is the top, 1 the line. '-' goes straight from place to
// place, '~' round through them. An I with bars is for the word I, and for I'M and its like; inside a word it is a bar.
import { chance, waver } from '/lib/draw/line.js';

const S = (...p) => ['-', ...p], C = (...p) => ['~', ...p], O = (x0, x1, y0 = 0, y1 = 1) => { const c = (x0 + x1) / 2, m = (y0 + y1) / 2, a = (x1 - x0) / 2, b = (y1 - y0) / 2, p = []; for (let i = 0; i <= 13; i++) { const t = -1.9 + i / 12 * 2 * Math.PI; p.push(c + a * Math.cos(t), m + b * Math.sin(t)); } return C(...p); };
const BOX = {
    A: [0.74, S(0, 1, 0.38, 0, 0.74, 1), S(0.13, 0.66, 0.62, 0.64)], B: [0.6, S(0.04, 0, 0.04, 1), C(0, 0.02, 0.34, 0.0, 0.52, 0.2, 0.38, 0.42, 0.06, 0.47), C(0.06, 0.47, 0.42, 0.48, 0.6, 0.7, 0.44, 0.95, 0, 1)], C: [0.66, C(0.64, 0.16, 0.42, 0, 0.14, 0.16, 0, 0.52, 0.12, 0.87, 0.4, 1, 0.66, 0.86)],
    D: [0.68, S(0.05, 0, 0.05, 1), C(0, 0.02, 0.34, 0.03, 0.62, 0.24, 0.67, 0.55, 0.5, 0.85, 0, 1)], E: [0.54, S(0.52, 0.02, 0.03, 0, 0.03, 1, 0.54, 0.98), S(0.03, 0.48, 0.44, 0.47)], F: [0.52, S(0.53, 0.01, 0.03, 0, 0.03, 1), S(0.03, 0.48, 0.42, 0.47)],
    G: [0.72, C(0.66, 0.14, 0.42, 0, 0.14, 0.15, 0, 0.52, 0.12, 0.87, 0.4, 1, 0.68, 0.86), S(0.69, 0.92, 0.69, 0.56, 0.4, 0.57)], H: [0.66, S(0.03, 0, 0.03, 1), S(0.64, 0, 0.64, 1), S(0.03, 0.5, 0.64, 0.48)], I: [0.06, S(0.03, 0, 0.03, 1)],
    J: [0.52, C(0.48, 0, 0.49, 0.4, 0.46, 0.84, 0.24, 1, 0.02, 0.8)], K: [0.62, S(0.03, 0, 0.03, 1), S(0.58, 0, 0.05, 0.55), S(0.2, 0.42, 0.62, 1)], L: [0.52, S(0.03, 0, 0.03, 1, 0.53, 0.98)],
    M: [0.84, S(0.02, 1, 0.12, 0, 0.42, 0.72, 0.72, 0, 0.83, 1)], N: [0.68, S(0.03, 1, 0.04, 0, 0.64, 1, 0.65, 0)], O: [0.78, O(0, 0.78)], P: [0.56, S(0.04, 0, 0.04, 1), C(0, 0.02, 0.36, 0, 0.56, 0.25, 0.4, 0.52, 0.05, 0.57)],
    Q: [0.8, O(0, 0.78), S(0.48, 0.72, 0.84, 1.08)], R: [0.62, S(0.04, 0, 0.04, 1), C(0, 0.02, 0.36, 0, 0.55, 0.23, 0.4, 0.48, 0.05, 0.53), S(0.26, 0.53, 0.62, 1)], S: [0.56, C(0.52, 0.12, 0.3, 0, 0.06, 0.14, 0.1, 0.38, 0.42, 0.55, 0.55, 0.78, 0.32, 1, 0, 0.88)],
    T: [0.66, S(0, 0.01, 0.66, 0), S(0.33, 0, 0.33, 1)], U: [0.68, C(0.03, 0, 0.03, 0.45, 0.1, 0.88, 0.35, 1, 0.58, 0.88, 0.65, 0.45, 0.66, 0)], V: [0.68, S(0, 0, 0.35, 1, 0.68, 0)], W: [0.98, S(0, 0, 0.25, 1, 0.49, 0.2, 0.73, 1, 0.98, 0)], X: [0.66, S(0.02, 0, 0.66, 1), S(0.64, 0, 0, 1)],
    Y: [0.66, S(0, 0, 0.34, 0.5), S(0.66, 0, 0.34, 0.5, 0.33, 1)], Z: [0.62, S(0.02, 0.01, 0.6, 0, 0, 1, 0.62, 0.98)],
    0: [0.6, O(0, 0.6)], 1: [0.24, S(0, 0.2, 0.2, 0, 0.2, 1)], 2: [0.56, C(0.03, 0.2, 0.28, 0, 0.52, 0.2, 0.36, 0.58, 0, 1), S(0, 1, 0.56, 0.98)], 3: [0.54, C(0.02, 0.08, 0.32, 0, 0.5, 0.22, 0.34, 0.44, 0.16, 0.47), C(0.16, 0.47, 0.44, 0.5, 0.54, 0.74, 0.32, 1, 0, 0.9)], 4: [0.62, S(0.46, 1, 0.46, 0, 0, 0.7, 0.62, 0.69)],
    5: [0.54, S(0.5, 0, 0.09, 0, 0.05, 0.42), C(0.05, 0.42, 0.34, 0.36, 0.54, 0.65, 0.36, 0.97, 0, 0.92)], 6: [0.56, C(0.46, 0, 0.16, 0.26, 0, 0.66, 0.14, 0.97, 0.42, 0.96, 0.55, 0.7, 0.36, 0.48, 0.05, 0.62)], 7: [0.54, S(0, 0, 0.54, 0, 0.18, 1)], 8: [0.56, C(0.5, 0.16, 0.28, 0, 0.07, 0.18, 0.28, 0.44, 0.55, 0.72, 0.3, 1, 0.01, 0.76, 0.26, 0.45, 0.5, 0.18)], 9: [0.56, C(0.52, 0.28, 0.3, 0, 0.02, 0.24, 0.2, 0.52, 0.52, 0.32), C(0.52, 0.28, 0.48, 0.7, 0.26, 1)],
    '.': [0.08, S(0.03, 0.95, 0.05, 0.98)], ',': [0.12, S(0.09, 0.92, 0.02, 1.18)], '!': [0.14, S(0.1, 0, 0.06, 0.7), S(0.04, 0.95, 0.06, 0.98)], '?': [0.5, C(0, 0.18, 0.24, 0, 0.5, 0.2, 0.36, 0.46, 0.22, 0.7), S(0.2, 0.95, 0.22, 0.98)], "'": [0.08, S(0.06, 0, 0.02, 0.24)], '-': [0.36, S(0, 0.54, 0.36, 0.53)], '\u2014': [0.8, S(0, 0.54, 0.8, 0.52)], ':': [0.08, S(0.03, 0.34, 0.05, 0.37), S(0.03, 0.9, 0.05, 0.93)], '"': [0.26, S(0.05, 0, 0.02, 0.24), S(0.24, 0, 0.21, 0.24)], '&': [0.7, C(0.68, 1, 0.2, 0.34, 0.3, 0, 0.48, 0.18, 0.06, 0.62, 0.2, 1, 0.66, 0.6)],
};
BOX['\u2019'] = BOX["'"]; BOX['\u201c'] = BOX['\u201d'] = BOX['"']; BOX['\u2026'] = [0.6, S(0.03, 0.95, 0.05, 0.98), S(0.29, 0.95, 0.31, 0.98), S(0.55, 0.95, 0.57, 0.98)]; BOX.bar = [0.34, S(0.17, 0, 0.17, 1), S(0, 0, 0.34, 0), S(0, 1, 0.34, 1)];
const ROUND = 'CGOQ0', OPEN = { T: 'AJ', L: 'TVYW', A: 'TVYW', V: 'A', Y: 'AO', W: 'A', P: 'A', F: 'A' };

/** Words with what is said hard: [{ text, loud }]. */
export const runsOf = (text) => text.split('*').map((t, i) => ({ text: t, loud: i % 2 === 1 })).filter((r) => r.text);

/** `size` a capital's height, `pen` how thick its line is, `loose` how far from its place anything may be, `gap` between letters, `space` between words, all but the first as shares of the size. */
export function createLetters({ size = 30, pen = 0.125, loose = 0.03, gap = 0.17, space = 0.52, color = '#1f1a2b' } = {}) {
    /** Where each letter goes: [{ box, x, loud }] and how far it all comes. */
    const lay = (text) => {
        let x = 0, last = ''; const out = [];
        for (const { text: t, loud } of runsOf(text)) [...t].forEach((c, i) => {
            const u = c.toUpperCase(); if (u === ' ') { x += space * size; last = ''; return; }
            const alone = u === 'I' && !/[\p{L}]/u.test(t[i - 1] ?? ' ') && !/[\p{L}]/u.test(t[i + 1] ?? ' '), box = BOX[alone ? 'bar' : u]; if (!box) throw new Error(`letters: no '${c}' is written yet`);
            if (last) x += (gap + (loud ? 0.07 : 0)) * size * (ROUND.includes(last) && ROUND.includes(u) ? 0.75 : 1) - (OPEN[last]?.includes(u) ? 0.14 * size : 0);
            out.push({ box, x, loud }); x += box[0] * size * (loud ? 1.06 : 1); last = u;
        });
        return { list: out, width: x };
    };
    function write(ctx, text, x, y, { seed = 1, color: own = color, heavy = 1 } = {}) {
        const { list } = lay(text); ctx.save(); ctx.strokeStyle = own; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        list.forEach(({ box, x: at, loud }, k) => {
            const r = (i) => (chance(seed, k, i) - 0.5) * 2 * loose, big = 1 + r(1) * 0.8, up = r(2) * size * 0.7, lean = (loud ? 0.2 : 0.015) + r(3) * 0.6;
            box.slice(1).forEach(([how, ...p], s) => {
                const pts = []; for (let i = 0; i < p.length; i += 2) { const u = p[i] * size * (loud ? 1.06 : 1) + r(10 + s * 20 + i) * size * 0.7, v = (p[i + 1] - 1) * size * big + r(11 + s * 20 + i) * size * 0.7; pts.push([x + at + u - v * lean, y + v + up]); }
                ctx.lineWidth = Math.max(0.6, size * pen * heavy * (loud ? 1.38 : 1) * (1 + 0.12 * waver(k * 0.7 + s, seed))); ctx.beginPath(); ctx.moveTo(...pts[0]);
                if (how === '-') for (const q of pts.slice(1)) ctx.lineTo(...q);
                else for (let i = 0; i + 1 < pts.length; i++) { const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)]; ctx.bezierCurveTo(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]); }
                ctx.stroke();
            });
        });
        ctx.restore();
    }
    return { size, width: (text) => lay(text).width, write };
}
