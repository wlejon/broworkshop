// mask.js — painting what is to be repainted: a brush and an eraser on the mask
// canvas that lies over the picture.

import { trackDrag } from "/lib/kit/dom.js";
import { MASK_ALPHA } from "./pixels.js";

const RGB = [247, 37, 133], ALPHA = 217, HARD = 0.8;
const PAINT = `rgba(${RGB}, 0.85)`, CLEAR = `rgba(${RGB}, 0)`;

export class MaskPainter {
    /**
     * canvas: the mask. opts: onBegin() before a stroke or a change to the whole
     * mask, onEnd(label) after it, allowed() may one begin now?
     */
    constructor(canvas, opts) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.opts = opts;
        this.tool = 'brush';           // brush | eraser
        this.size = 48;                // across, in CSS pixels
        canvas.addEventListener('mousedown', (e) => this.begin(e));
    }

    get width() { return this.canvas.width; }
    get height() { return this.canvas.height; }

    /** Picture pixels per CSS pixel. */
    get scale() { return this.width / (this.canvas.getBoundingClientRect().width || this.width); }

    /** Picture pixel under a mouse event. */
    toPicture(e) {
        const r = this.canvas.getBoundingClientRect();
        return { x: (e.clientX - r.left) * this.width / r.width, y: (e.clientY - r.top) * this.height / r.height };
    }

    begin(e) {
        if (e.button !== 0 || !this.opts.allowed()) return;
        e.preventDefault();
        this.opts.onBegin();
        const radius = this.size * this.scale / 2;
        let last = this.toPicture(e);
        this.dab(last.x, last.y, radius);
        trackDrag((ev) => {
            const p = this.toPicture(ev);
            this.line(last, p, radius);
            last = p;
        }, () => this.opts.onEnd(this.tool === 'eraser' ? 'Rub out' : 'Paint'));
    }

    dab(x, y, radius) {
        const c = this.ctx;
        c.save();
        c.beginPath();
        c.arc(x, y, radius, 0, Math.PI * 2);
        if (this.tool === 'eraser') {
            c.globalCompositeOperation = 'destination-out';
            c.fillStyle = '#000';
        } else {
            const g = c.createRadialGradient(x, y, radius * HARD, x, y, radius);
            g.addColorStop(0, PAINT);
            g.addColorStop(1, CLEAR);
            c.fillStyle = g;
        }
        c.fill();
        c.restore();
    }

    line(a, b, radius) {
        const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1, radius * 0.4));
        for (let i = 1; i <= n; i++) this.dab(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n, radius);
    }

    change(label, fn) {
        if (!this.opts.allowed()) return;
        this.opts.onBegin();
        fn();
        this.opts.onEnd(label);
    }

    clear() { this.change('Clear', () => this.ctx.clearRect(0, 0, this.width, this.height)); }

    invert() {
        this.change('Swap', () => this.setAlpha(this.alpha().map((a) => (a > MASK_ALPHA ? 0 : ALPHA))));
    }

    /** Mark a rectangle (the border a grown picture gets). */
    mark(x, y, w, h) { this.ctx.fillStyle = PAINT; this.ctx.fillRect(x, y, w, h); }

    /** The mask as one byte a pixel, and back: what an undo step keeps. */
    alpha() {
        const d = this.ctx.getImageData(0, 0, this.width, this.height).data, out = new Uint8Array(d.length / 4);
        for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3];
        return out;
    }

    setAlpha(alpha) {
        const img = new ImageData(this.width, this.height), d = img.data;
        for (let i = 0; i < alpha.length; i++) {
            d[i * 4] = RGB[0]; d[i * 4 + 1] = RGB[1]; d[i * 4 + 2] = RGB[2]; d[i * 4 + 3] = alpha[i];
        }
        this.ctx.putImageData(img, 0, 0);
    }
}
