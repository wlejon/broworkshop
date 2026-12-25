// lib/geometry/view.js: a figure on a page: its free points are dragged, and what is measured and claimed stands under it.
//
//     const view = new GeometryView({ g: geometry(text), onMove: (name, g) => ... });
//     document.body.append(view.element);
//
// By keys: Enter goes to the next point that can be moved, the arrows move it (with Shift by one pixel).
// The look is GEOMETRY_CSS, which the page puts in its style.

import { texToMathML } from '/lib/algebra/index.js';
import { clear, h, trackDrag } from '/lib/kit/dom.js';
import { describe, layout, toCanvas, toPixels, toPlane, windowOf } from './draw.js';
import { verdicts } from './later.js';

export const GEOMETRY_CSS = `
.geometry-figure { max-width: 100%; color: #1d1d1f; font: 13px/1.45 'Segoe UI', system-ui, sans-serif; }
.geometry-figure canvas, .geometry-figure img { display: block; max-width: 100%; }
.geometry-figure canvas { outline: none; touch-action: none; }
.geometry-figure canvas:focus-visible { box-shadow: 0 0 0 2px #0a66c2; }
.geometry-figure ul { list-style: none; margin: 4px 0 0; padding: 0; }
.geometry-figure li { padding: 2px 0; }
.geometry-figure li > b { display: inline-block; width: 18px; font-weight: 600; }
.geometry-figure .verdict { color: #6e6e73; }
.geometry-figure .true > b, .geometry-figure .true > .verdict { color: #11734b; }
.geometry-figure .false > b, .geometry-figure .false > .verdict { color: #b3261e; }
.geometry-figure .value { font-variant-numeric: tabular-nums; }
.geometry-figure button { margin-left: 8px; padding: 0; border: 0; background: none; color: #0a66c2; font: inherit; font-size: 12px; cursor: pointer; }
.geometry-figure button:hover { text-decoration: underline; }
.geometry-figure ol { list-style: none; margin: 4px 0 8px 18px; padding: 0 0 0 12px; border-left: 2px solid #d5d5da; overflow-x: auto; }
.geometry-figure ol span { display: block; color: #6e6e73; font-size: 12px; }
`;
export const SIGNS = { true: '\u2713', false: '\u2717', 'not decided': '?', checking: '\u2026' };
const REACH = 16;   // pixels from a point at which it is taken hold of

/** A measured value as it is read. */
export const measureText = (s, at) => { const v = s.measure.value(at); return `${s.name ? `${s.name} = ` : ''}${s.measure.text} = ${Number.isFinite(v) ? `${Number(v.toPrecision(4))}${s.measure.angle ? '\u00b0' : ''}` : 'not there'}`; };
/** The measures and claims as a list; `extra(claim)` may give more for the end of its line. */
export function saidElement(g, claims, at, extra = () => null) {
    const el = h('ul');
    for (const s of g.shows) el.append(h('li.value', null, measureText(s, at)));
    for (const c of claims) el.append(h('li', { class: c.verdict.replace(' ', '-'), title: c.how }, h('b', null, SIGNS[c.verdict]), `${c.says}: `, h('span.verdict', null, c.verdict === 'false' ? `false, ${c.how}` : c.verdict), extra(c)));
    return el;
}

export class GeometryView {
    /** `claims` as proveAll gives them; left away, they come from a worker, one after the other. `onMove(name, g)` hears of every move by hand. */
    constructor({ g, claims = null, width = 480, height = 360, onMove = null }) {
        this.width = width; this.height = height; this.onMove = onMove;
        this.chosen = ''; this.shown = null; this.open = new Set(); this.dragging = null;
        this.canvas = h('canvas', { tabindex: '0', role: 'img' });
        this.canvas.style.width = `${width}px`; this.canvas.style.aspectRatio = `${width} / ${height}`;
        this.said = h('div');
        this.element = h('div.figure.geometry-figure', null, this.canvas, this.said);
        this.canvas.addEventListener('mousedown', (e) => this.press(e));
        this.canvas.addEventListener('mousemove', (e) => { if (!this.dragging) this.canvas.style.cursor = this.under(e) ? 'grab' : 'default'; });
        this.canvas.addEventListener('keydown', (e) => this.key(e));
        this.canvas.addEventListener('blur', () => { if (!this.dragging) { this.chosen = ''; this.paint(); } });
        this.put({ g, claims });
    }
    /** Another state of the figure, or another figure: the part of the plane that is seen stays while it will do. */
    put({ g, claims = null }) {
        const same = this.g && this.g.signature() === g.signature();
        this.g = g;
        if (claims) { this.claims = claims; this.unwatch?.(); this.from = this.unwatch = null; } else {
            const from = verdicts(g);
            if (from !== this.from) { this.unwatch?.(); this.unwatch = from.watch(() => this.paint()); }
            this.from = from; this.claims = from.claims;
        }
        if (!same) { this.shown = null; this.open.clear(); this.chosen = ''; }
        if (!same || (!this.dragging && !this.fits())) this.window = windowOf(g, g.place(), this);
        this.paint();
    }
    /** Whether every free point is still in sight. */
    fits() { const at = this.g.place(); return !!this.window && this.g.free.every((i) => { const p = at.get(i.name); if (!p) return true; const [x, y] = toPixels(this.window, p); return x > 0 && y > 0 && x < this.width && y < this.height; }); }
    /** Whether every claim has its verdict. */
    get settled() { return this.claims.every((c) => c.verdict !== 'checking'); }
    /** For when it goes from the page. */
    dispose() { this.unwatch?.(); this.unwatch = null; this.element.remove(); }
    get movable() { return this.g.free.filter((i) => !i.bound && !this.g.hidden.has(i.name)).map((i) => i.name); }

    paint() {
        const { g } = this, at = this.shown ? g.place(this.shown.counterexample.numbers) : g.place();
        this.drawing = layout(g, { at, window: this.shown ? windowOf(g, at, this) : this.window, chosen: this.chosen });
        toCanvas(this.drawing, Math.max(1, globalThis.devicePixelRatio || 1), this.canvas);
        this.canvas.setAttribute('aria-label', describe(g, at));
        clear(this.said);
        this.said.append(saidElement(g, this.claims, at, (c) => this.more(c)));
    }
    more(c) {
        if (c.counterexample) return h('button', { type: 'button', onclick: () => { this.shown = this.shown === c ? null : c; this.paint(); } }, this.shown === c ? 'back' : 'show it');
        if (!c.steps) return null;
        const open = this.open.has(c.text), toggle = h('button', { type: 'button', onclick: () => { if (open) this.open.delete(c.text); else this.open.add(c.text); this.paint(); } }, open ? 'hide the proof' : 'proof');
        if (!open) return toggle;
        return [toggle, h('ol', null, c.steps().map((s) => { const m = h('div'); m.innerHTML = texToMathML(s.tex, { display: true, recover: true }).mathml; return h('li', null, h('span', null, s.why), m); }))];
    }

    // ---- By hand ----

    /** Where an event is, in pixels of the drawing. */
    spot(e) { const r = this.canvas.getBoundingClientRect(); return [(e.clientX - r.left) * this.width / (r.width || 1), (e.clientY - r.top) * this.height / (r.height || 1)]; }
    under(e) {
        const [x, y] = this.spot(e), at = this.g.place();
        let best = null, near = REACH;
        if (this.shown) return null;
        for (const name of this.movable) { const p = at.get(name); if (!p) continue; const [a, b] = toPixels(this.window, p), d = Math.hypot(a - x, b - y); if (d < near) { near = d; best = name; } }
        return best;
    }
    press(e) {
        if (e.button !== 0) return;
        if (this.shown) { this.shown = null; this.paint(); return; }
        const name = this.under(e);
        if (!name) return;
        e.preventDefault();
        this.canvas.focus({ preventScroll: true });
        this.chosen = this.dragging = name;
        this.canvas.style.cursor = 'grabbing';
        // Held by where it was taken, so that it does not leap to the pointer.
        const [x, y] = this.spot(e), [a, b] = toPixels(this.window, this.g.place().get(name));
        this.paint();
        trackDrag((m) => { const [u, v] = this.spot(m); this.moveTo(name, u + a - x, v + b - y); }, () => { this.dragging = null; this.canvas.style.cursor = 'grab'; if (!this.fits()) this.window = windowOf(this.g, this.g.place(), this); this.paint(); });
    }
    /** How many decimals say a place to the pixel. */
    get places() { return Math.min(8, Math.max(0, Math.ceil(Math.log10(this.window.scale)))); }
    /** Puts a free point at a place in pixels, as near as what it is on, and what is given, allow. */
    moveTo(name, x, y) {
        const edge = (v, most) => Math.min(most - 8, Math.max(8, v)), p = toPlane(this.window, edge(x, this.width), edge(y, this.height)).map((v) => Number(v.toFixed(this.places)));
        if (!this.g.move(name, p)) return false;
        this.paint();
        if (this.onMove) this.onMove(name, this.g);
        return true;
    }
    key(e) {
        const list = this.movable, by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        if (!list.length || (e.key !== 'Enter' && !by) || e.ctrlKey || e.altKey) return;
        e.preventDefault();
        e.stopPropagation();
        this.shown = null;
        if (!by || !this.chosen) { this.chosen = list[(list.indexOf(this.chosen) + 1) % list.length]; this.paint(); return; }
        const [x, y] = toPixels(this.window, this.g.place().get(this.chosen) || [0, 0]), k = e.shiftKey ? 1 : 6;
        this.moveTo(this.chosen, x + by[0] * k, y + by[1] * k);
    }
}
