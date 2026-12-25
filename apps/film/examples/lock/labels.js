// labels.js — words at places of the lock, which follow them as the eye moves.
//
// params: `view`, as the lock has it; `notes`, [{ text, at: [x, y, z] in millimetres, by: [x, y] from there
// to the word as parts of the picture's height, from, until in seconds, colour, line }], with a line to the
// place unless `line` is false; `edge`, 0 to 1, how much of the plug's edge is drawn; `ring`, { at, from, until };
// `only`, { x, half, dim }, a stack that stays as it is while all to its sides goes pale by `dim`, 0 to 1.

import { SANS, fontAt, progress } from '/lib/film/motion/common.js';
import { LENGTH, PLUG, project } from './plan.js';

const INK = '#2f231d', PAPER = '#fbf4e4';

export function draw(ctx, { t, width: w, height: h, params: { view, notes = [], edge = 0, ring = null, only = null, size = 0.052 } }) {
    const base = ctx.globalAlpha, at = (p) => project(view, p, w, h);
    ctx.lineCap = 'round';
    if (only && only.dim > 0) {
        // The colour of the paper, over everything but a slot about the stack.
        ctx.globalAlpha = base * only.dim;
        ctx.fillStyle = '#f4e8d0';
        ctx.beginPath();
        ctx.rect(0, 0, w, h);
        [[-1, 30], [1, 30], [1, -30], [-1, -30]].forEach(([s, y], i) => ctx[i ? 'lineTo' : 'moveTo'](...at([only.x + s * only.half, y, 0])));
        ctx.closePath();
        ctx.fill('evenodd');
        ctx.globalAlpha = base;
    }
    if (edge > 0) {
        const from = -3, to = LENGTH + 3, a = at([from, PLUG, 1.6]), b = at([from + (to - from) * edge, PLUG, 1.6]);
        for (const [colour, wide] of [[INK, 0.014], ['#ffffff', 0.0075]]) {
            ctx.strokeStyle = colour;
            ctx.lineWidth = wide * h;
            ctx.beginPath();
            ctx.moveTo(...a);
            ctx.lineTo(...b);
            ctx.stroke();
        }
    }
    const shown = (n) => progress(t, n.from || 0, 0.3) * (1 - progress(t, n.until === undefined ? Infinity : n.until, 0.25));
    if (ring && shown(ring) > 0) {
        const [x, y] = at(ring.at), u = progress(t, ring.from || 0, 0.45, 'outBack');
        ctx.globalAlpha = base * shown(ring);
        ctx.strokeStyle = '#cf3f2a';
        ctx.lineWidth = 0.009 * h;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(0, h * 0.075 * u * (1 + 0.05 * Math.sin(t * 5))), 0, 7);
        ctx.stroke();
    }
    ctx.textBaseline = 'middle';
    ctx.font = fontAt(size * h, { font: SANS, weight: 650 });
    for (const n of notes) {
        const u = shown(n);
        if (u <= 0) continue;
        const [x, y] = at(n.at), by = n.by || [0, 0], tx = x + by[0] * h, ty = y + by[1] * h, side = Math.sign(by[0]);
        ctx.globalAlpha = base * u;
        ctx.textAlign = side > 0 ? 'left' : side < 0 ? 'right' : 'center';
        if (n.line !== false) {
            const grown = progress(t, n.from || 0, 0.35), ex = tx - side * 0.012 * h, ey = ty + (side ? 0 : 0.035 * h * Math.sign(y - ty));
            ctx.strokeStyle = INK;
            ctx.lineWidth = 0.004 * h;
            ctx.beginPath();
            ctx.moveTo(ex, ey);
            ctx.lineTo(ex + (x - ex) * grown, ey + (y - ey) * grown);
            ctx.stroke();
            ctx.fillStyle = INK;
            ctx.beginPath();
            ctx.arc(ex + (x - ex) * grown, ey + (y - ey) * grown, 0.008 * h, 0, 7);
            ctx.fill();
        }
        // Paper about the letters, so that they are read over anything.
        ctx.lineJoin = 'round';
        ctx.strokeStyle = PAPER;
        ctx.lineWidth = 0.014 * h;
        ctx.strokeText(n.text, tx, ty);
        ctx.fillStyle = n.colour || INK;
        ctx.fillText(n.text, tx, ty);
    }
    ctx.globalAlpha = base;
}
