// stage.js — the picture being worked on: three stacked canvases (the picture,
// the mask, and the try that is shown over it), the tries made for the present
// mask, and the pixels the model gets and gives back.
//
// The picture keeps its own size. The model works on about 512 x 512 pixels, so
// only the part around the mask goes to it (workArea), scaled; what comes back
// is scaled again and laid over that part through a soft edge. All else in the
// picture stays exactly as it was.

import { $ } from "/lib/kit/dom.js";
import { MaskPainter } from "./mask.js";
import { maskBits, softAlpha } from "./pixels.js";

const fs = require('fs');
const os = require('os');

export const MAX_SIDE = 2048;       // of a picture; a larger one is made smaller
const MODEL_AREA = 512 * 512;       // what Stable Diffusion 1.5 was taught at
const ROOM = 0.5;                   // around the mask, as a part of its size

const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const copyOf = (src) => { const c = canvasOf(src.width, src.height); c.getContext('2d').drawImage(src, 0, 0); return c; };

/** The box { x, y, w, h } of the marked pixels, or null. */
export function maskBox(alpha, w, h, least) {
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
        if (alpha[i] <= least) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
    }
    return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/**
 * The part of a W x H picture the model is given for a mask box: room around it,
 * no smaller than what the model sees at once, not much longer than wide. `width`
 * and `height` are the size it is given at (multiples of 64, which it needs).
 */
export function workArea(box, W, H) {
    const room = Math.max(48, ROOM * Math.max(box.w, box.h)), least = Math.sqrt(MODEL_AREA);
    let w = Math.max(box.w + 2 * room, least), h = Math.max(box.h + 2 * room, least);
    w = Math.min(W, Math.max(w, h * 0.6));
    h = Math.min(H, Math.max(h, w * 0.6));
    const s = Math.sqrt(MODEL_AREA / (w * h)), side = (v) => Math.max(64, Math.round(v * s / 64) * 64);
    const width = side(w), height = side(h);
    // A little more of the picture one way, so that its shape is the model's.
    if (w / h < width / height) w = Math.min(W, h * width / height);
    else h = Math.min(H, w * height / width);
    w = Math.round(w); h = Math.round(h);
    const at = (mid, size, all) => Math.round(Math.max(0, Math.min(all - size, mid - size / 2)));
    return { x: at(box.x + box.w / 2, w, W), y: at(box.y + box.h / 2, h, H), w, h, width, height };
}

export class Stage {
    /** opts: { history, onChange() after anything on the stage changed, busy() a run is on }. */
    constructor(opts) {
        this.opts = opts;
        this.box = $('#stage');
        this.base = $('#base');
        this.shown = $('#shown');
        this.tries = [];             // [{ canvas, x, y, thumb }] for the present mask
        this.at = -1;                // the try that is shown, -1 for the picture itself
        this.open = false;
        this.dir = os.tmpdir().replace(/\\/g, '/') + '/bro-repaint-' + Date.now().toString(36);
        this.mask = new MaskPainter($('#mask'), {
            allowed: () => this.open && !opts.busy(),
            onBegin: () => { this.from = this.state(); this.keep(); },
            onEnd: (label) => this.record(label, this.from),
        });
        new ResizeObserver(() => this.fit()).observe($('#viewport'));
        const ring = $('#ring');
        this.box.addEventListener('mousemove', (e) => {
            const r = this.box.getBoundingClientRect(), d = this.mask.size;
            ring.hidden = e.target !== this.mask.canvas;
            Object.assign(ring.style, { width: d + 'px', height: d + 'px', left: e.clientX - r.left - d / 2 + 'px', top: e.clientY - r.top - d / 2 + 'px' });
        });
        this.box.addEventListener('mouseleave', () => { ring.hidden = true; });
    }

    get width() { return this.base.width; }
    get height() { return this.base.height; }

    /** Size the box to the viewport, with room for the buttons at its edges. */
    fit() {
        const vp = $('#viewport');
        const s = Math.min((vp.clientWidth - 76) / this.width, (vp.clientHeight - 76) / this.height, 2);
        if (!(s > 0)) return;
        this.box.style.width = Math.round(this.width * s) + 'px';
        this.box.style.height = Math.round(this.height * s) + 'px';
    }

    setSize(w, h) {
        for (const c of [this.base, this.mask.canvas, this.shown]) { c.width = w; c.height = h; }
        this.fit();
    }

    /** Start on a picture (ImageData). */
    load(img) {
        const s = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
        const src = canvasOf(img.width, img.height);
        src.getContext('2d').putImageData(img, 0, 0);
        this.setSize(Math.max(64, Math.round(img.width * s)), Math.max(64, Math.round(img.height * s)));
        this.base.getContext('2d').drawImage(src, 0, 0, this.width, this.height);
        this.picture = copyOf(this.base);
        this.tries = [];
        this.at = -1;
        this.open = true;
        this.paint();
    }

    // ── undo: a step keeps the picture (shared while it is the same), the mask
    //    and the tries ─────────────────────────────────────────────────────────

    state() { return { picture: this.picture, alpha: this.mask.alpha(), tries: this.tries, at: this.at }; }

    restore(s) {
        if (s.picture.width !== this.width || s.picture.height !== this.height) this.setSize(s.picture.width, s.picture.height);
        if (s.picture !== this.picture) {
            this.picture = s.picture;
            const c = this.base.getContext('2d');
            c.clearRect(0, 0, this.width, this.height);
            c.drawImage(s.picture, 0, 0);
        }
        this.mask.setAlpha(s.alpha);
        this.tries = s.tries;
        this.at = s.at;
        this.paint();
    }

    record(label, before) {
        const after = this.state();
        this.opts.history.record(label, () => this.restore(after), () => this.restore(before));
        this.paint();
    }

    /** Show the try that is chosen, or the mask over the picture. */
    paint() {
        const t = this.tries[this.at], c = this.shown.getContext('2d');
        c.clearRect(0, 0, this.width, this.height);
        if (t) c.drawImage(t.canvas, t.x, t.y);
        this.shown.hidden = !t;
        this.mask.canvas.style.opacity = t ? '0' : '';
        this.opts.onChange();
    }

    /** The try that is shown becomes the picture, and the mask starts empty. */
    keep() {
        const t = this.tries[this.at];
        if (t) {
            this.base.getContext('2d').drawImage(t.canvas, t.x, t.y);
            this.picture = copyOf(this.base);
            this.mask.ctx.clearRect(0, 0, this.width, this.height);
        }
        this.tries = [];
        this.at = -1;
        this.paint();
    }

    /** Show try i, or the picture as it was for -1. */
    show(i) { this.at = i; this.paint(); }

    /**
     * More picture on one side ('n' 's' 'w' 'e'), a quarter as much again. The
     * new part starts as a mirror of what is next to it, and is marked. Returns
     * false when the picture is as large as it gets.
     */
    grow(side) {
        const across = side === 'w' || side === 'e', is = across ? this.width : this.height;
        const by = Math.min(MAX_SIDE - is, Math.max(64, Math.round(is / 4)));
        if (by < 16) return false;
        const before = this.state();
        this.keep();
        const W = this.width, H = this.height, old = this.picture, alpha = copyOf(this.mask.canvas);
        const x = side === 'w' ? by : 0, y = side === 'n' ? by : 0;
        this.setSize(W + (across ? by : 0), H + (across ? 0 : by));
        const c = this.base.getContext('2d');
        c.save();
        // About the edge the new part starts from.
        if (across) { c.translate(side === 'w' ? 2 * by : 2 * W, 0); c.scale(-1, 1); }
        else { c.translate(0, side === 'n' ? 2 * by : 2 * H); c.scale(1, -1); }
        c.drawImage(old, side === 'w' ? by : 0, side === 'n' ? by : 0);
        c.restore();
        c.drawImage(old, x, y);
        this.picture = copyOf(this.base);
        this.mask.ctx.drawImage(alpha, x, y);
        // A little over the seam, so that it does not show.
        const over = Math.min(16, Math.round(is / 16));
        if (across) this.mask.mark(side === 'w' ? 0 : W - over, 0, by + over, H);
        else this.mask.mark(0, side === 'n' ? 0 : H - over, W, by + over);
        this.record('More picture', before);
        return true;
    }

    // ── what the model is given and gives back ────────────────────────────────

    /** { area, image, bits } of what is marked, at the model's size; null with nothing marked. */
    work() {
        const alpha = this.mask.alpha(), box = maskBox(alpha, this.width, this.height, 30);
        if (!box) return null;
        const area = workArea(box, this.width, this.height);
        const cut = (src) => {
            const c = canvasOf(area.width, area.height).getContext('2d');
            c.drawImage(src, area.x, area.y, area.w, area.h, 0, 0, area.width, area.height);
            return c.getImageData(0, 0, area.width, area.height);
        };
        return { area, image: cut(this.picture), bits: maskBits(cut(this.mask.canvas)) };
    }

    /** Lay a result (an ImageBitmap at the model's size) over its part of the picture. */
    addTry({ area, bits }, bitmap) {
        const soft = canvasOf(area.width, area.height);
        soft.getContext('2d').putImageData(softAlpha(bits, area.width, area.height, 4), 0, 0);
        const canvas = canvasOf(area.w, area.h), c = canvas.getContext('2d');
        c.drawImage(bitmap, 0, 0, area.w, area.h);
        c.globalCompositeOperation = 'destination-in';
        c.drawImage(soft, 0, 0, area.w, area.h);
        const before = this.state();
        this.tries = [...this.tries, { canvas, x: area.x, y: area.y, thumb: this.thumb(area, canvas) }];
        this.at = this.tries.length - 1;
        this.record('Repaint', before);
    }

    /** A small picture of the part a try is about. */
    thumb(area, canvas) {
        const s = 76 / Math.max(area.w, area.h), c = canvasOf(Math.round(area.w * s), Math.round(area.h * s)), g = c.getContext('2d');
        g.drawImage(this.picture, area.x, area.y, area.w, area.h, 0, 0, c.width, c.height);
        if (canvas) g.drawImage(canvas, 0, 0, c.width, c.height);
        return c;
    }

    /** The picture as it is seen, with the try that is shown. */
    pixels() {
        const c = copyOf(this.picture), t = this.tries[this.at];
        if (t) c.getContext('2d').drawImage(t.canvas, t.x, t.y);
        return c.getContext('2d').getImageData(0, 0, c.width, c.height);
    }

    /** Write pixels as a PNG for the worker to read; returns its path. */
    writePng(name, img) {
        fs.mkdirSync(this.dir, { recursive: true });
        const p = this.dir + '/' + name + '.png';
        bro.image.encodePngFile(p, img.data, img.width, img.height, 4);
        return p;
    }
}
