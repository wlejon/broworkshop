// apps/scope/curve.js — the spectrum with the filter's curve over it: rings where
// the pass band ends, squares where the stop band begins and how deep it is.
// Dragged, each moves its edge; the curve itself moves them all.

import { $, trackDrag } from '/lib/kit/dom.js';
import { design, Filter, notch } from '/lib/signal/index.js';
import { say, sayTime } from '/lib/signal/common.js';
import { axes, begin, hertz, INK, logTicks, ticks } from './draw.js';

const TOP = 10, LOW = -110;
/** How wide what goes with a hum is, in Hz: enough for mains that are not quite steady, too little for a note. */
const WIDE = 3;
/** The edges of each kind, from low to high: p for pass, s for stop; f is what a hum hums at. */
const EDGES = { hum: ['f0'], lowpass: ['p0', 's0'], highpass: ['s0', 'p0'], bandpass: ['s0', 'p0', 'p1', 's1'], bandstop: ['p0', 's0', 's1', 'p1'] };

/** What is asked of the filter, and the filter that does it: `filter` (null for none), `wrong` (why there is none). */
export class Wanted {
    constructor() { this.type = 'none'; this.method = 'elliptic'; this.ripple = 1; this.attenuation = 60; this.edges = {}; this.of = [1, 2, 3]; this.rate = 1; this.filter = null; this.wrong = null; this.turn = 0; }
    get names() { return EDGES[this.type] || []; }
    /** Another kind, its edges put where they can be seen. */
    kind(type) {
        this.type = type;
        if (type === 'hum') { this.edges = { f0: Math.min(50, 0.2 * this.rate) }; this.of = [1, 2, 3]; return this.make(); }
        const top = this.rate / 2, at = type === 'lowpass' ? [0.1, 0.16] : type === 'highpass' ? [0.02, 0.032] : [0.03, 0.045, 0.12, 0.18];
        this.edges = Object.fromEntries(this.names.map((k, i) => [k, at[i] * top]));
        return this.make();
    }
    /** From a specification as design() takes it, or { hum: Hz, of: which of its multiples, 1 for itself }. */
    set(spec) {
        if (spec.hum) { this.type = 'hum'; this.edges = { f0: spec.hum }; this.of = spec.of || [1, 2, 3]; return this.make(); }
        const two = Array.isArray(spec.pass), p = [spec.pass].flat(), s = [spec.stop].flat();
        if ([...p, ...s].some((v) => !Number.isFinite(v)) || p.length !== s.length) throw new Error('a filter here is given by `pass` and `stop`, one edge each or two, in Hz');
        this.type = spec.type || (two ? (s[0] > p[0] ? 'bandstop' : 'bandpass') : s[0] < p[0] ? 'highpass' : 'lowpass');
        this.edges = { p0: p[0], s0: s[0], ...(two ? { p1: p[1], s1: s[1] } : {}) };
        for (const k of ['method', 'ripple', 'attenuation']) if (spec[k] !== undefined) this[k] = spec[k];
        return this.make();
    }
    /** What a hum's filter takes out, in Hz. */
    get lines() { return this.of.map((k) => +(k * this.edges.f0).toPrecision(4)).filter((f) => f < 0.49 * this.rate); }
    /** What the filter does, as [name, value, what it means]; `both`: run forth and back. */
    facts(both) {
        if (!this.filter || this.type === 'hum') return [];
        const c = this.filter.check(), twice = both && this.filter.sos ? 2 : 1, { least, most } = c.delay, alike = most - least < 0.01 * Math.abs(most);
        return [
            ['Cut by', `${say(twice * c.attenuation)} dB`, 'At least, where the curve ends low'], ['Ripple', `${say(twice * c.ripple, 2)} dB`, 'How uneven what is let through is'], ['Order', String(c.order), ''],
            ['Delay', both ? 'none' : alike ? sayTime(most) : `${sayTime(least)} – ${sayTime(most)}`, ''], ['Rings for', sayTime(c.ringing), 'After a knock'],
        ];
    }
    /** { ok, text } of the filter there is. */
    check() { return this.type === 'hum' ? { ok: true, text: `Takes out ${this.lines.join(', ')} Hz.` } : this.filter.check(); }
    get code() {
        const s = this.spec, rate = +s.rate.toPrecision(6);
        if (this.type === 'hum') return `[${this.lines.join(', ')}].reduce((x, f) => notch(f, { rate: ${rate}, q: f / ${WIDE} }).both(x), x)`;
        return `design({ rate: ${rate}, pass: ${JSON.stringify(s.pass)}, stop: ${JSON.stringify(s.stop)}, ripple: ${s.ripple}, attenuation: ${s.attenuation}, method: '${s.method}' })`;
    }
    get spec() { if (this.type === 'none') return null; if (this.type === 'hum') return { rate: this.rate, hum: this.edges.f0, of: this.of }; const { edges: e, rate, method, ripple, attenuation } = this, two = this.names.length > 2, r = (v) => +v.toPrecision(4); return { rate, pass: two ? [r(e.p0), r(e.p1)] : r(e.p0), stop: two ? [r(e.s0), r(e.s1)] : r(e.s0), ripple, attenuation, method }; }
    make() {
        this.filter = null; this.wrong = null; this.turn++;
        if (this.type !== 'none') try { this.filter = this.type === 'hum' ? new Filter({ sos: this.lines.map((f) => notch(f, { rate: this.rate, q: f / WIDE }).sos[0]), rate: this.rate, method: 'notch' }) : design(this.spec); } catch (e) { if (!e.kind) throw e; this.wrong = e.message; }
        return this;
    }
    /** One edge to f, kept between its neighbours. */
    move(name, f, low) {
        const k = this.names.indexOf(name), a = k ? this.edges[this.names[k - 1]] * 1.04 : low, b = k < this.names.length - 1 ? this.edges[this.names[k + 1]] / 1.04 : 0.49 * this.rate;
        this.edges[name] = Math.min(b, Math.max(a, f));
    }
    /** All of them, by a factor from where they were. */
    shift(from, by, low) {
        const v = this.names.map((k) => from[k]), g = Math.min((0.49 * this.rate) / v[v.length - 1], Math.max(low / v[0], by));
        this.names.forEach((k, i) => { this.edges[k] = v[i] * g; });
    }
}

/** The canvas. `state()` gives { spectrum (or null), scale, tones, times (the filter is run over the signal) }; `changed(done)` is called while something is dragged, and at the end with true. */
export class Curve {
    constructor(canvas, wanted, state, changed) {
        this.canvas = $(canvas); this.wanted = wanted; this.state = state; this.changed = changed; this.held = null;
        this.canvas.addEventListener('mousedown', (e) => this.grab(e));
        this.canvas.addEventListener('mousemove', (e) => { if (!this.held) { const h = this.under(this.place(e)); this.canvas.style.cursor = h ? (h.what === 'curve' ? 'ew-resize' : 'grab') : 'default'; } });
    }
    place(e) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    get box() { const r = this.canvas.getBoundingClientRect(); return { w: r.width, y1: r.height - 18, x0: 52 }; }
    X(f) { const { w, x0 } = this.box; return x0 + this.state().scale.to(f) * (w - x0); }
    F(x) { const { w, x0 } = this.box; return this.state().scale.at((x - x0) / (w - x0)); }
    Y(db) { return ((TOP - db) / (TOP - LOW)) * this.box.y1; }
    /** Where the handles are: [{ name, x, y }]. */
    get handles() { return this.wanted.names.map((name) => ({ name, x: this.X(this.wanted.edges[name]), y: this.Y(name[0] === 'p' ? 0 : -this.wanted.attenuation) })); }
    under({ x, y }) {
        const near = this.handles.map((h) => ({ ...h, d: Math.hypot(h.x - x, h.y - y) })).sort((a, b) => a.d - b.d)[0];
        if (near && near.d < 13) return { what: near.name };
        const { filter } = this.wanted;
        if (filter && x > 52) for (let q = -5; q <= 5; q++) if (Math.abs(this.Y(Math.max(LOW, filter.gain(this.F(x + q)))) - y) < 6) return { what: 'curve' };
        return null;
    }
    grab(e) {
        const from = this.place(e), h = this.under(from);
        if (!h || e.button) return;
        e.preventDefault(); this.canvas.focus();
        const before = { ...this.wanted.edges }, { scale } = this.state(), low = scale.log ? scale.low * 1.02 : scale.top / 1000, w = this.wanted, slow = w.method === 'equiripple';
        this.held = h.what;
        trackDrag((m) => {
            const p = this.place(m);
            if (h.what === 'curve') w.shift(before, this.F(p.x) / Math.max(1e-12, this.F(from.x)), low);
            else { w.move(h.what, this.F(p.x), low); if (h.what[0] === 's') w.attenuation = Math.round(Math.min(100, Math.max(w.ripple + 10, -(TOP - (p.y / this.box.y1) * (TOP - LOW))))); }
            // A filter without feedback takes a while to work out: at the end.
            if (!slow) w.make();
            this.changed(false);
        }, () => { this.held = null; w.make(); this.changed(true); });
    }
    draw() {
        const P = begin(this.canvas), { ctx, w, x0, y1 } = P, { spectrum: s, scale, tones, times } = this.state(), W = this.wanted, X = (f) => x0 + scale.to(f) * (w - x0), Y = (db) => ((TOP - db) / (TOP - LOW)) * y1;
        axes(P, (scale.log ? logTicks(scale.low, scale.top) : ticks(0, scale.top, (w - x0) / 80)).map((f) => [X(f), `${hertz(f)}Hz`.replace('kHz', ' kHz').replace(/(\d)Hz/, '$1 Hz')]), ticks(LOW, TOP, y1 / 30).map((v) => [Y(v), `${v} dB`]));
        ctx.save(); ctx.beginPath(); ctx.rect(x0, 0, w - x0, y1); ctx.clip();
        if (s) {
            let top = 1e-300;
            for (let k = 1; k < s.p.length; k++) if (s.p[k] > top) top = s.p[k];
            // The highest of the bins that fall on a pixel, or a line between those that do not.
            const line = (more, color) => { ctx.strokeStyle = color; ctx.beginPath(); let k = 1, first = true; while (k < s.f.length) { const px = X(s.f[k]); let p = s.p[k], at = k, j = k + 1; while (j < s.f.length && X(s.f[j]) < px + 1) { if (s.p[j] > p) { p = s.p[j]; at = j; } j++; } const py = Y(Math.max(LOW - 20, 10 * Math.log10(p / top + 1e-30) + (more ? more(s.f[at]) : 0))); if (first) ctx.moveTo(px, py); else ctx.lineTo(px, py); first = false; k = j; } ctx.stroke(); };
            line(null, W.filter ? 'rgba(92, 157, 255, 0.5)' : INK.line);
            if (W.filter) line((f) => times * W.filter.gain(f), INK.over);
            // What the top is, where the signal has a unit for it to be in.
            ctx.fillStyle = INK.text; ctx.textAlign = 'right'; if (!/^1\//.test(s.unit)) ctx.fillText(`0 dB is ${(10 * Math.log10(top)).toFixed(1)} dB of 1 ${s.unit}`, w - 8, 10); ctx.textAlign = 'left';
            ctx.fillStyle = INK.mark;
            let said = -Infinity;
            for (const t of [...(tones || [])].sort((a, b) => a - b)) { ctx.fillRect(X(t) - 0.5, 0, 1, 8); if (X(t) > said) { ctx.fillText(`${hertz(t)}`, X(t) + 4, 6); said = X(t) + 34; } }
        }
        if (W.filter) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6; ctx.beginPath(); for (let px = x0; px <= w; px += 1) { const y = Y(Math.max(LOW - 20, W.filter.gain(scale.at((px - x0) / (w - x0))))); if (px === x0) ctx.moveTo(px, y); else ctx.lineTo(px, y); } ctx.stroke(); ctx.lineWidth = 1; }
        ctx.lineWidth = 2;
        for (const h of W.names.map((name) => ({ name, x: X(W.edges[name]), y: Y(name[0] === 'p' ? 0 : -W.attenuation) }))) {
            ctx.strokeStyle = W.wrong ? INK.bad : INK.over; ctx.fillStyle = INK.bg; ctx.beginPath();
            if (h.name[0] === 'p') ctx.arc(h.x, h.y, 6, 0, 2 * Math.PI); else ctx.rect(h.x - 5, h.y - 5, 10, 10);
            ctx.fill(); ctx.stroke();
        }
        ctx.lineWidth = 1;
        ctx.restore();
    }
}
