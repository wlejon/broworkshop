// apps/tailor/cloth.js: the pieces as they are laid on the cloth, its length from left to right, each showing the print it is cut with.

import { h } from '/lib/kit/dom.js';
import { box } from '/lib/tailor/curve.js';
import { fabricOf } from '/lib/tailor/index.js';
import { fillOf } from './prints.js';

const FONT = 'system-ui, "Segoe UI", sans-serif';

export class ClothView {
    constructor(root) {
        this.root = root;
        this.canvas = h('canvas.paper');
        root.append(this.canvas);
        this.garment = null;
        this.which = 'main';
        new ResizeObserver(() => this.draw()).observe(root);
    }
    show(garment, which = this.which) { this.garment = garment; this.which = garment.lays[which] ? which : 'main'; this.draw(); }
    draw() {
        const w = this.root.clientWidth, H = this.root.clientHeight, dpr = devicePixelRatio || 1, { canvas, garment } = this;
        if (!w || !H || !garment) return;
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(H * dpr);
        const c = canvas.getContext('2d'), lay = garment.lays[this.which], long = Math.max(lay.length, 20), left = 26, top = 34, k = Math.min((w - 2 * left) / long, (H - top - 52) / lay.use), y0 = top + Math.max(0, (H - top - 52 - lay.use * k) / 2);
        // [across, along] of the cloth, the length going to the right.
        const at = ([x, y]) => [left + y * k, y0 + x * k], fabric = this.which === 'main' ? garment.pattern.fabric : fabricOf(this.which), fill = fillOf(c, fabric, at);
        const path = (points, close = true) => { c.beginPath(); points.forEach((v, i) => { const q = at(v); if (i) c.lineTo(...q); else c.moveTo(...q); }); if (close) c.closePath(); };
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.fillStyle = '#ffffff';
        c.fillRect(0, 0, w, H);
        const all = [[0, 0], [lay.use, 0], [lay.use, long], [0, long]];
        path(all); c.fillStyle = fill; c.fill();
        // What is left over is paler than what is cut out.
        c.globalAlpha = 0.66; c.fillStyle = '#ffffff'; c.fill(); c.globalAlpha = 1;
        c.strokeStyle = '#8a93a0'; c.lineWidth = 1; c.stroke();
        for (const q of lay.placed) {
            path(q.ring); c.fillStyle = fill; c.fill();
            c.strokeStyle = '#1d2330'; c.lineWidth = 1.5; c.stroke();
            path(q.piece.arrow().map(q.to), false); c.lineWidth = 1; c.stroke();
        }
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        for (const q of lay.placed) {
            const b = box(q.ring.map(at)), note = q.once ? `${q.name}, from one layer` : q.name, size = b.size[0] < 60 ? 11 : 13;
            c.font = `600 ${size}px ${FONT}`;
            const wide = c.measureText(note).width + 10, x = (b.lo[0] + b.hi[0]) / 2, y = (b.lo[1] + b.hi[1]) / 2;
            c.fillStyle = 'rgba(255,255,255,0.88)'; c.fillRect(x - wide / 2, y - size * 0.75, wide, size * 1.5);
            c.fillStyle = '#1d2330'; c.fillText(note, x, y + 0.5);
        }
        c.font = `12px ${FONT}`;
        c.fillStyle = '#4a5361';
        c.textAlign = 'left';
        c.fillText(lay.folded ? 'the fold of the cloth' : 'a selvedge', left, y0 - 11);
        if (lay.folded) { path([[0, 0], [0, long]], false); c.strokeStyle = '#1a5fa8'; c.lineWidth = 2.5; c.stroke(); }
        const foot = y0 + lay.use * k;
        c.strokeStyle = '#4a5361'; c.lineWidth = 1; c.textAlign = 'center';
        for (let v = 0; v <= long + 1e-6; v += 50) { const x = left + v * k; c.beginPath(); c.moveTo(x, foot + 3); c.lineTo(x, foot + 9); c.stroke(); c.fillText(v ? `${(v / 100).toFixed(1)} m` : '0', x, foot + 19); }
        this.scale = { k, at };
    }
}
