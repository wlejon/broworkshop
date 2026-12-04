// view.js — an arena drawn top-down on a canvas: the floor, the hero's reach
// and trail, the foes with their health, and a strip of the score.

import { fitCanvas } from "/lib/kit/gauges.js";
import { HALF } from "/app/arena.js";

export function drawArena(canvas, a, { color = '#ffb35c', caption = '' } = {}) {
    const { ctx, w, h } = fitCanvas(canvas);
    ctx.fillStyle = '#0d1116';
    ctx.fillRect(0, 0, w, h);
    const top = 28;
    const size = Math.min(w - 16, h - top - 10);
    const ox = (w - size) / 2, oy = top + (h - top - size) / 2;
    const k = size / (2 * HALF);
    const X = (x) => ox + (x + HALF) * k, Z = (z) => oy + (z + HALF) * k;

    // Floor and grid.
    ctx.fillStyle = '#171d25';
    ctx.fillRect(ox, oy, size, size);
    ctx.strokeStyle = '#1f2833';
    ctx.lineWidth = 1;
    for (let g = -HALF + 2; g < HALF; g += 2) {
        ctx.beginPath(); ctx.moveTo(X(g), oy); ctx.lineTo(X(g), oy + size); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(ox, Z(g)); ctx.lineTo(ox + size, Z(g)); ctx.stroke();
    }
    ctx.strokeStyle = '#3a4656';
    ctx.lineWidth = 2;
    ctx.strokeRect(ox, oy, size, size);
    if (!a) return;

    const hero = a.hero;
    // Trail, fading.
    const n = a.trail.length;
    for (let i = 1; i < n; i++) {
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.05 + 0.5 * (i / n);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(X(a.trail[i - 1][0]), Z(a.trail[i - 1][1]));
        ctx.lineTo(X(a.trail[i][0]), Z(a.trail[i][1]));
        ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Foes.
    for (const f of a.foes) {
        if (!f.unit.alive) continue;
        ctx.fillStyle = '#d9534f';
        ctx.beginPath(); ctx.arc(X(f.x), Z(f.z), Math.max(4, 0.45 * k), 0, Math.PI * 2); ctx.fill();
        const frac = f.unit.hp / f.unit.maxHp;
        ctx.fillStyle = '#2a0f10';
        ctx.fillRect(X(f.x) - 0.6 * k, Z(f.z) - 0.85 * k, 1.2 * k, 3);
        ctx.fillStyle = '#ff8a7a';
        ctx.fillRect(X(f.x) - 0.6 * k, Z(f.z) - 0.85 * k, 1.2 * k * frac, 3);
    }

    // Hero, its reach, its health.
    if (hero.unit.alive) {
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.25;
        ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.arc(X(hero.x), Z(hero.z), hero.unit.attackRange * k, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(X(hero.x), Z(hero.z), Math.max(5, 0.55 * k), 0, Math.PI * 2); ctx.fill();
    }
    const frac = Math.max(0, hero.unit.hp / hero.unit.maxHp);
    ctx.fillStyle = '#26303b';
    ctx.fillRect(ox, 8, size, 8);
    ctx.fillStyle = frac > 0.5 ? '#7ddc8a' : frac > 0.25 ? '#f0c060' : '#ff6b6b';
    ctx.fillRect(ox, 8, size * frac, 8);
    ctx.fillStyle = '#cfd8e3';
    ctx.font = '12px system-ui';
    ctx.textAlign = 'right';
    ctx.fillText(`${caption}${a.kills} down · ${Math.round(a.taken)} taken · ${a.t.toFixed(0)} s${a.over ? ' · fallen' : ''}`, ox + size, 8 + 8 + 14);
    ctx.textAlign = 'left';
}
