// paper.js — the paper that the lock lies on, and the drawing of how many keys there are.
//
// params: `show` 'paper', with `view` as the lock has it for the shadow under it (`shadow`, how dark);
// or 'count', with `value`, the keys counted so far, and `settle`, 0 to 1, as one of them is chosen.

import { draw as counter } from '/lib/film/motion/counter.js';
import { CODES, project } from './plan.js';

const PAPER = '#f4e8d0', INK = '#3a2c25', RED = '#cf3f2a', FAINT = '#d9c6a3';
let grain = null;

// Fibres, the same each time.
function sheet(w, h) {
    if (grain && grain.width === w && grain.height === h) return grain;
    grain = new OffscreenCanvas(w, h);
    const ctx = grain.getContext('2d');
    let a = 41;
    const some = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, w, h);
    ctx.lineWidth = h / 900;
    for (let i = 0; i < 2600; i++) {
        const x = some() * w, y = some() * h, turn = some() * 6.3, long = (0.004 + 0.012 * some()) * h;
        ctx.strokeStyle = some() < 0.5 ? 'rgba(120,84,40,0.07)' : 'rgba(255,255,255,0.22)';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + Math.cos(turn) * long, y + Math.sin(turn) * long, x + Math.cos(turn + 0.7) * long * 1.7, y + Math.sin(turn + 0.7) * long * 1.7);
        ctx.stroke();
    }
    return grain;
}

function shadowUnder(ctx, w, h, view, dark, from, to) {
    const a = project(view, [from, -15, 0], w, h), b = project(view, [to, -15, 0], w, h), wide = Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.62;
    ctx.save();
    ctx.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    ctx.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
    ctx.scale(1, 0.13);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, wide);
    g.addColorStop(0, `rgba(96,62,30,${0.34 * dark})`);
    g.addColorStop(0.6, `rgba(96,62,30,${0.13 * dark})`);
    g.addColorStop(1, 'rgba(96,62,30,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-wide, -wide, 2 * wide, 2 * wide);
    ctx.restore();
}

function count(ctx, w, h, { value = 0, settle = 0 }) {
    const code = CODES.right, step = h * 0.15, left = w * 0.09, foot = h * 0.72, unit = h * 0.052, whole = Math.max(0, Math.min(99999, Math.floor(value)));
    code.forEach((right, i) => {
        const x = left + step * (i + 0.5), digit = Math.floor(whole / 10 ** (4 - i)) % 10, high = (digit + (right - digit) * settle + 1) * unit;
        ctx.fillStyle = FAINT;
        for (let k = 1; k <= 10; k++) ctx.fillRect(x - step * 0.36, foot - k * unit - h * 0.002, step * 0.72, h * 0.004);
        ctx.fillStyle = RED;
        ctx.beginPath();
        ctx.moveTo(x - step * 0.06, foot);
        ctx.lineTo(x + step * 0.06, foot);
        ctx.lineTo(x + step * 0.2, foot - unit * 0.7);
        ctx.lineTo(x + step * 0.2, foot - high);
        ctx.lineTo(x - step * 0.2, foot - high);
        ctx.lineTo(x - step * 0.2, foot - unit * 0.7);
        ctx.fill();
    });
    ctx.fillStyle = INK;
    ctx.fillRect(left, foot, step * 5, h * 0.005);
    const box = [0.55, 0.24, 0.4, 0.36], look = { width: w, height: h }, base = ctx.globalAlpha;
    // The many have gone before the one comes.
    const many = Math.max(0, 1 - settle / 0.45), one = Math.max(0, (settle - 0.5) / 0.5);
    ctx.globalAlpha = base * many;
    if (many > 0) counter(ctx, { ...look, params: { value: Math.round(value) >= 100000 ? 100000 : value, size: 0.17, label: 'keys', labelSize: 0.07, colour: INK, box } });
    ctx.globalAlpha = base * one;
    if (one > 0) counter(ctx, { ...look, params: { value: 1, size: 0.17 + 0.09 * one, label: 'key', labelSize: 0.07, colour: RED, box } });
    ctx.globalAlpha = base;
}

export function draw(ctx, { width: w, height: h, params }) {
    ctx.drawImage(sheet(w, h), 0, 0);
    if (params.show === 'count') count(ctx, w, h, params);
    else if (params.view && params.shadow !== 0) shadowUnder(ctx, w, h, params.view, params.shadow === undefined ? 1 : params.shadow, ...(params.under || [-2, 34]));
}
