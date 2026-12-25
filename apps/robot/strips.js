// apps/robot/strips.js: what is drawn under a motion: speed, torque and how near anything comes, one strip under
// another on the same time; pressing or dragging goes to a time. Each joint keeps the colour it has beside its slider.

import { trackDrag } from '/lib/kit/dom.js';
import { fitCanvas } from '/lib/kit/gauges.js';
import { say } from '/lib/robot/common.js';

export const INK = ['#5c9dff', '#e6a23c', '#4fc08d', '#e56b6f', '#b48ead', '#c9d15a', '#56c7d6', '#d98bb8'];
export const colorOf = (i) => (i < 0 ? '#d7dde6' : INK[i % INK.length]);
const LEFT = 46, RIGHT = 118, HEAD = 18, FOOT = 18;

export class Strips {
    constructor(canvas, seek) {
        this.canvas = canvas; this.take = null;
        const to = (e) => { if (!this.take) return; const r = canvas.getBoundingClientRect(); seek(Math.max(0, Math.min(1, (e.clientX - r.left - LEFT) / Math.max(1, r.width - LEFT - RIGHT))) * this.take.duration); };
        canvas.addEventListener('mousedown', (e) => { if (e.button !== 0) return; e.preventDefault(); to(e); trackDrag(to); });
        new ResizeObserver(() => this.draw(true)).observe(canvas);
    }
    show(take) { this.take = take && take.strips ? take : null; this.draw(true); }
    /** Draws the lines when they are other ones, and the time where it is; the lines are kept on a canvas of their own. */
    draw(anew = false) {
        const { take, canvas } = this, { ctx, w, h } = fitCanvas(canvas), wide = w - LEFT - RIGHT;
        if (!take || wide < 40) { ctx.clearRect(0, 0, w, h); return; }
        const n = take.strips.length, high = (h - FOOT) / n, X = (t) => LEFT + (t / take.duration) * wide;
        if (anew || !this.kept || this.size !== `${w} ${h}`) { this.size = `${w} ${h}`; this.kept = this.kept || document.createElement('canvas'); this.lines(w, h, wide, high, X); }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(this.kept, 0, 0, w, h);
        const x = X(take.t), [i, u] = take.step(take.t);
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h - FOOT); ctx.stroke();
        ctx.font = '12px system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        // What it is now, at the right: the greatest of the lines, or the only one.
        take.strips.forEach((s, k) => {
            if (!s.lines.length) return;
            const now = s.values.map((v) => v[i] + u * (v[i + 1] - v[i])), at = now.indexOf(Math.max(...now)), v = now[at], over = (s.limit && v > s.limit) || (s.least !== undefined && v <= s.least);
            ctx.fillStyle = over ? '#ff8585' : colorOf(s.lines[at].color);
            ctx.fillText(s.values.length > 1 ? s.lines[at].name : s.lines[at].color < 0 ? 'now' : s.lines[at].name, LEFT + wide + 10, k * high + HEAD + 8);
            ctx.font = '600 15px system-ui';
            ctx.fillText(`${v >= s.top * 0.999 && s.least !== undefined ? `over ${s.top}` : say(v)} ${s.unit}`, LEFT + wide + 10, k * high + HEAD + 27);
            ctx.font = '12px system-ui';
        });
    }
    lines(w, h, wide, high, X) {
        const { take, kept } = this, dpr = window.devicePixelRatio || 1;
        kept.width = Math.round(w * dpr); kept.height = Math.round(h * dpr);
        const c = kept.getContext('2d');
        c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h); c.font = '12px system-ui'; c.textBaseline = 'middle';
        const each = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 30, 60, 120, 300].find((s) => (take.duration / s) * 56 < wide) || 600;
        take.strips.forEach((s, k) => {
            const y0 = k * high + HEAD, y1 = (k + 1) * high - 6, most = s.values.reduce((m, v) => v.reduce((a, b) => Math.max(a, b), m), 0), top = Math.max(s.least !== undefined ? 0 : s.top, Math.min(s.least !== undefined ? s.top : Infinity, most * 1.05)) || s.top, Y = (v) => y1 - (Math.min(v, top) / top) * (y1 - y0);
            c.textAlign = 'left'; c.fillStyle = '#97a1b2'; c.fillText(s.title, LEFT, k * high + 9);
            c.strokeStyle = '#1d2330'; c.lineWidth = 1; c.textAlign = 'right';
            for (const v of [0, top / 2, top]) { c.beginPath(); c.moveTo(LEFT, Y(v)); c.lineTo(LEFT + wide, Y(v)); c.stroke(); c.fillText(say(v, 2), LEFT - 6, Y(v)); }
            for (let t = each; t < take.duration; t += each) { c.beginPath(); c.moveTo(X(t), y0); c.lineTo(X(t), y1); c.stroke(); }
            // The line that is not to be crossed.
            const bound = s.limit !== undefined ? s.limit : s.least;
            if (bound !== undefined && s.lines.length) { c.strokeStyle = '#c8574f'; c.beginPath(); c.moveTo(LEFT, Y(bound)); c.lineTo(LEFT + wide, Y(bound)); c.stroke(); }
            s.values.forEach((v, m) => {
                c.strokeStyle = colorOf(s.lines[m].color); c.lineWidth = 1.5; c.beginPath();
                const every = Math.max(1, Math.floor(v.length / (2 * wide)));
                for (let i = 0; i < v.length; i += every) { const x = X(i * take.dt), y = Y(v[i]); if (i) c.lineTo(x, y); else c.moveTo(x, y); }
                c.stroke();
            });
        });
        c.textAlign = 'center'; c.fillStyle = '#97a1b2';
        for (let t = 0; t <= take.duration; t += each) c.fillText(`${+t.toPrecision(4)} s`, X(t), h - FOOT / 2);
    }
}
