// picture.js — two functions over all whole numbers: one number as a curve,
// two as a square, red where they part.

import { alpha, kitColors } from '/lib/kit/evidence.js';
import { fitCanvas } from '/lib/kit/gauges.js';
import { GRID, HIGH, LOW } from './ask.js';

const C = kitColors(), SPAN = HIGH - LOW, ENDS = [[LOW, '−2 billion'], [0, '0'], [HIGH, '2 billion']];
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

export function drawComparison(canvas, r) {
    const { ctx, w, h } = fitCanvas(canvas);
    ctx.clearRect(0, 0, w, h);
    ctx.font = '12px system-ui, "Segoe UI", sans-serif';
    ctx.textBaseline = 'middle';
    if (r.points) curve(ctx, r, 74, 12, w - 74 - 40, h - 46); else square(ctx, r, w, h);
}

function ring(ctx, x, y) {
    ctx.strokeStyle = C.warn;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.stroke();
}

function axes(ctx, x, y, w, h) {
    ctx.strokeStyle = C.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    ctx.fillStyle = C.dim;
    for (const [v, name] of ENDS) {
        const t = (v - LOW) / SPAN;
        ctx.fillStyle = alpha(C.text, 0.12);
        ctx.fillRect(x + t * w, y, 1, h);
        ctx.fillRect(x, y + (1 - t) * h, w, 1);
        ctx.fillStyle = C.dim;
        ctx.textAlign = 'center';
        ctx.fillText(name, x + t * w, y + h + 14);
        ctx.textAlign = 'right';
        ctx.fillText(name, x - 12, y + (1 - t) * h - (t ? 0 : 7));
    }
    ctx.textAlign = 'left';
}

function curve(ctx, r, x, y, w, h) {
    axes(ctx, x, y, w, h);
    const px = (v) => x + ((v - LOW) / SPAN) * w, py = (v) => y + h - ((Math.max(LOW, Math.min(HIGH, v)) - LOW) / SPAN) * h;
    ctx.strokeStyle = C.muted;
    ctx.lineWidth = 2;
    ctx.beginPath();
    let on = false;
    for (const p of r.points) { if (!finite(p.a)) { on = false; continue; } if (on) ctx.lineTo(px(p.x), py(p.a)); else ctx.moveTo(px(p.x), py(p.a)); on = true; }
    ctx.stroke();
    ctx.fillStyle = C.accent;
    for (const p of r.points) if (p.same && finite(p.b)) ctx.fillRect(px(p.x) - 1.5, py(p.b) - 1.5, 3, 3);
    ctx.lineWidth = 1;
    for (const p of r.points) {
        if (p.same || !finite(p.b)) continue;
        ctx.strokeStyle = alpha(C.err, 0.5);
        if (finite(p.a)) { ctx.beginPath(); ctx.moveTo(px(p.x), py(p.a)); ctx.lineTo(px(p.x), py(p.b)); ctx.stroke(); }
        ctx.fillStyle = C.err;
        ctx.beginPath(); ctx.arc(px(p.x), py(p.b), 3, 0, 7); ctx.fill();
    }
    if (r.at && finite(r.b)) ring(ctx, px(r.at[0]), py(r.b));
}

function square(ctx, r, w, h) {
    const size = Math.min(w - 120, h - 46), x = Math.max(74, (w - size) / 2), y = 12, cell = size / GRID, { all, bad } = r.plane;
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
        const k = j * GRID + i;
        if (!all[k]) continue;
        ctx.fillStyle = bad[k] ? alpha(C.err, 0.35 + (0.65 * bad[k]) / all[k]) : alpha(C.accent, 0.4);
        const [l, r2] = [i, i + 1].map((c) => Math.round(x + c * cell)), [t, b] = [GRID - 1 - j, GRID - j].map((c) => Math.round(y + c * cell));
        ctx.fillRect(l, t, r2 - l, b - t);
    }
    axes(ctx, x, y, size, size);
    ctx.fillStyle = C.text;
    ctx.textAlign = 'center';
    ctx.fillText(`${r.names[0]} →`, x + size * 0.75, y + size + 14);
    ctx.fillText(`${r.names[1]} ↑`, x - 24, y + size * 0.25);
    ctx.textAlign = 'left';
    if (r.at) ring(ctx, x + ((r.at[0] - LOW) / SPAN) * size, y + size - ((r.at[1] - LOW) / SPAN) * size);
}
