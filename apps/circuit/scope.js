// apps/circuit/scope.js: the curves of the probes, one strip under another, as time goes on. Each strip has its own
// scale in volts; the pointer reads all of them at one time.

import { show } from '/lib/circuit/index.js';
import { fitCanvas } from '/lib/kit/gauges.js';
import { localPoint } from '/lib/kit/viewport3d.js';
import { volts } from './sheet.js';

const LEFT = 118, FOOT = 20;
// The inks of the sheet are for paper; on the dark ground of the strips the same hues are lighter.
const LIGHT = ['#fb923c', '#7aa7ff', '#34d399', '#e879f9', '#eab308', '#22d3ee'];

/** A step of 1, 2 or 5 that divides `span` into some four parts. */
export function stepOf(span, parts = 4) { const raw = span / parts, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p; return p * (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10); }

export class Scope {
    constructor(canvas, desk) {
        this.canvas = canvas; this.desk = desk; this.span = 4; this.at = null; this.scales = new Map();
        canvas.addEventListener('mousemove', (e) => { this.at = localPoint(canvas, e)[0]; this.draw(); });
        canvas.addEventListener('mouseleave', () => { this.at = null; this.draw(); });
    }
    reset() { this.scales.clear(); }
    /** The scale of a strip: it grows at once, and does not shrink while it runs. */
    scale(net, least, most) {
        const s = this.scales.get(net) || [0, 0.1], lo = Math.min(s[0], least), hi = Math.max(s[1], most);
        if (lo !== s[0] || hi !== s[1]) this.scales.set(net, [lo, hi]);
        return [lo - (hi - lo) * 0.06, hi + (hi - lo) * 0.06];
    }
    draw() {
        if (!this.canvas.clientWidth) return;
        const { ctx: c, w, h } = fitCanvas(this.canvas), { run, now, trouble } = this.desk, probes = now ? now.probes : [];
        c.fillStyle = '#0c0e12'; c.fillRect(0, 0, w, h);
        c.font = '12px system-ui, sans-serif'; c.textAlign = 'start'; c.textBaseline = 'alphabetic';
        const say = (text) => { c.fillStyle = '#97a1b2'; c.font = '14px system-ui, sans-serif'; c.fillText(text, 16, h / 2); };
        if (!run) { say(now && now.d.parts.size ? (/Without a ground/.test(trouble) ? (this.desk.groundWaits ? 'Draw a wire from the ground to a pin.' : 'It needs a ground: drag one onto the sheet.') : trouble.replace(/^It cannot run yet\. /, '')) || 'Run it to see voltages here.' : ''); return; }
        if (!probes.length) { say('Click a wire to see its voltage here.'); return; }
        const right = w - 10, wide = right - LEFT, high = (h - FOOT) / probes.length, to = Math.max(run.live.t, this.span), from = to - this.span, X = (t) => LEFT + (t - from) / this.span * wide, step = stepOf(this.span, 6);
        c.strokeStyle = '#1a202b'; c.lineWidth = 1; c.fillStyle = '#818d9e'; c.textAlign = 'center'; c.font = '11px system-ui, sans-serif';
        for (let k = Math.ceil(from / step); k * step <= to; k++) { const x = Math.round(X(k * step)) + 0.5; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h - FOOT); c.stroke(); if (x > LEFT + 12 && x < right - 20) c.fillText(show(k * step, 's', 4), x, h - 6); }
        const read = this.at !== null && this.at >= LEFT && this.at <= right ? from + (this.at - LEFT) / wide * this.span : null;
        probes.forEach((net, k) => {
            const y0 = k * high, y1 = y0 + high, ink = LIGHT[k % LIGHT.length];
            let course;
            try { course = run.course(net, from, to, Math.max(2, Math.floor(wide))); } catch { return; }
            const seen = course.filter(Boolean);
            if (!seen.length) return;
            const [lo, hi] = this.scale(net, Math.min(...seen.map((p) => p[1])), Math.max(...seen.map((p) => p[2]))), Y = (v) => y1 - 3 - (v - lo) / (hi - lo) * (high - 6);
            c.strokeStyle = '#2a3242'; c.beginPath(); c.moveTo(0, Math.round(y1) - 0.5); c.lineTo(w, Math.round(y1) - 0.5); c.stroke();
            // Its least and most round step beside it.
            const s = stepOf(hi - lo, 2);
            c.font = '11px system-ui, sans-serif'; c.textAlign = 'end';
            for (let v = Math.ceil(lo / s) * s; v <= hi; v += s) { const y = Math.round(Y(v)) + 0.5; c.strokeStyle = Math.abs(v) < s / 1e3 ? '#364154' : '#1a202b'; c.beginPath(); c.moveTo(LEFT, y); c.lineTo(right, y); c.stroke(); if (y > y0 + 30 && y < y1 - 3) { c.fillStyle = '#818d9e'; c.fillText(show(Math.abs(v) < s / 1e3 ? 0 : v, 'V'), LEFT - 6, y + 4); } }
            c.strokeStyle = ink; c.fillStyle = ink; c.lineWidth = 1.6; c.lineJoin = 'round';
            c.beginPath();
            let pen = false;
            for (const p of course) { if (!p) { pen = false; continue; } const x = X(p[0]), a = Y(p[1]), b = Y(p[2]); if (pen) c.lineTo(x, b); else c.moveTo(x, b); if (a - b > 0.8) c.lineTo(x, a); pen = true; }
            c.stroke();
            const p = read === null ? null : course[Math.min(course.length - 1, Math.floor((read - from) / this.span * course.length))], now = read === null ? run.v(net) : p ? (p[1] + p[2]) / 2 : null;
            c.textAlign = 'start'; c.fillRect(8, y0 + 9, 9, 9); c.fillStyle = '#d7dde6'; c.font = '600 12px system-ui, sans-serif';
            c.fillText(net.length > 13 ? `${net.slice(0, 12)}\u2026` : net, 22, y0 + 18); c.font = '12px system-ui, sans-serif'; if (now !== null) c.fillText(volts(now), 22, y0 + 33);
        });
        if (read !== null) { c.strokeStyle = '#97a1b2'; c.lineWidth = 1; const x = Math.round(this.at) + 0.5; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h - FOOT); c.stroke(); c.fillStyle = '#d7dde6'; c.textAlign = this.at > w - 90 ? 'end' : 'start'; c.fillText(show(read, 's', 4), this.at + (this.at > w - 90 ? -6 : 6), h - FOOT - 6); }
    }
}
