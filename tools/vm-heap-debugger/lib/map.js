// map.js — what holds the memory, as a map: a thing is as big as what would go
// with it, and what it holds lies inside it (a squarified treemap).

import { fitCanvas } from '/lib/kit/gauges.js';
import { fmtBytes } from '/lib/kit/index.js';

const HEAD = 18, DEEP = 3, SMALL = 5;
const COLOURS = { object: '#2f5f9e', closure: '#7a4a9c', array: '#2f7d5b', native: '#a3632c', string: '#4d6275' };
export const LEGEND = [['objects', COLOURS.object], ['functions', COLOURS.closure], ['lists', COLOURS.array], ['data', COLOURS.native], ['text', COLOURS.string]];

const worst = (sum, big, little, side) => Math.max((side * side * big) / (sum * sum), (sum * sum) / (side * side * little));

/** Rectangles [x, y, w, h] for sizes, biggest first, that fill a box and are as near square as they go. */
export function squarify(sizes, x, y, w, h) {
    const out = [], total = sizes.reduce((a, b) => a + b, 0);
    if (!(total > 0) || w <= 0 || h <= 0) return sizes.map(() => [x, y, 0, 0]);
    const scale = (w * h) / total;
    for (let i = 0; i < sizes.length;) {
        const side = Math.min(w, h), big = sizes[i] * scale;
        let sum = big, end = i + 1;
        while (end < sizes.length) {
            const a = sizes[end] * scale;
            if (worst(sum + a, big, a, side) > worst(sum, big, sizes[end - 1] * scale, side)) break;
            sum += a; end++;
        }
        const thick = side > 0 ? sum / side : 0;
        for (let k = i, at = 0; k < end; k++) {
            const long = thick > 0 ? (sizes[k] * scale) / thick : 0;
            out.push(w >= h ? [x, y + at, thick, long] : [x + at, y, long, thick]);
            at += long;
        }
        if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
        i = end;
    }
    return out;
}

export class HeapMap {
    /** `pick(i)` when one is clicked, `into(i)` when it is double-clicked. */
    constructor(canvas, { pick, into }) {
        Object.assign(this, { canvas, heap: null, at: 0, chosen: -1, boxes: [] });
        const under = (e) => { const r = canvas.getBoundingClientRect(); return this.boxAt(e.clientX - r.left, e.clientY - r.top); };
        canvas.addEventListener('click', (e) => { const b = under(e); if (b) pick(b.i); });
        canvas.addEventListener('dblclick', (e) => { const b = under(e); if (b) into(b.i); });
        canvas.addEventListener('mousemove', (e) => { const b = under(e); canvas.title = b ? `${this.heap.label(b.i)}, ${fmtBytes(this.heap.holds[b.i])}` : ''; });
        new ResizeObserver(() => this.draw()).observe(canvas);
    }

    boxAt(x, y) {
        let hit = null;
        for (const b of this.boxes) if (x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h) hit = b;
        return hit;
    }

    show(heap, at, chosen) { Object.assign(this, { heap, at, chosen }); this.draw(); }

    draw() {
        if (!this.heap || !this.canvas.clientWidth) return;
        const { ctx, w, h } = fitCanvas(this.canvas);
        ctx.clearRect(0, 0, w, h);
        ctx.font = '12px system-ui, "Segoe UI", sans-serif';
        ctx.textBaseline = 'middle';
        this.boxes = [];
        this.fill(ctx, this.at, 0, 0, w, h, 0);
        const c = this.boxes.find((b) => b.i === this.chosen);
        if (c) { ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.strokeRect(c.x + 1, c.y + 1, c.w - 2, c.h - 2); }
    }

    fill(ctx, i, x, y, w, h, depth) {
        const { heap } = this, all = heap.held(i), least = (heap.holds[i] * SMALL * SMALL) / (w * h || 1);
        const list = all.filter((k) => heap.holds[k] > least);
        // Its own bytes and the many small ones are the bare part.
        const rest = Math.max(0, heap.holds[i] - list.reduce((a, k) => a + heap.holds[k], 0));
        const sizes = list.map((k) => heap.holds[k]);
        const place = sizes.findIndex((s) => s < rest), k0 = place < 0 ? sizes.length : place;
        sizes.splice(k0, 0, rest);
        const rects = squarify(sizes, x, y, w, h);
        const [[rx, ry, rw, rh]] = rects.splice(k0, 1);
        if (!depth && rw > 2 && rh > 2) {
            ctx.fillStyle = '#1b222c';
            ctx.fillRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);
            ctx.fillStyle = '#8b95a3';
            if (rw > 90 && rh > HEAD) ctx.fillText('Small things', rx + 5, ry + HEAD / 2 + 1);
        }
        list.forEach((k, n) => {
            const [bx, by, bw, bh] = rects[n];
            if (bw < 2 || bh < 2) return;
            this.boxes.push({ i: k, x: bx, y: by, w: bw, h: bh });
            ctx.globalAlpha = 1;
            ctx.fillStyle = '#0d1117';
            ctx.fillRect(bx, by, bw, bh);
            ctx.globalAlpha = 0.5 + 0.17 * depth;
            ctx.fillStyle = COLOURS[heap.nodeTypes[heap.type[k]]] || '#3a4452';
            ctx.fillRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
            ctx.globalAlpha = 1;
            const named = bw > 46 && bh > HEAD;
            if (named) {
                ctx.save();
                ctx.beginPath();
                ctx.rect(bx, by, bw - 4, HEAD);
                ctx.clip();
                ctx.fillStyle = '#fff';
                ctx.fillText(heap.label(k), bx + 5, by + HEAD / 2 + 1);
                ctx.restore();
            }
            if (depth + 1 < DEEP && bw > 24 && bh > HEAD + 12) this.fill(ctx, k, bx + 3, by + (named ? HEAD : 3), bw - 6, bh - (named ? HEAD : 3) - 3, depth + 1);
        });
    }
}
