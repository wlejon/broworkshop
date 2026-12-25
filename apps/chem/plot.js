// apps/chem/plot.js: a spectrum and the list of its peaks. A peak that is pointed at lights its atoms, and atoms that are lit
// anywhere light their peaks here.

import { clear, h } from '/lib/kit/dom.js';
import { fitCanvas } from '/lib/kit/gauges.js';
import { localPoint } from '/lib/kit/viewport3d.js';
import { drawSpectrum, paintMolecule, peakText } from '/lib/chem/index.js';

const GLOW = 'rgba(255, 196, 64, 0.45)';
/** A peak in words, with how sure its place is. */
export function sayPeak(kind, p) {
    if (kind === '1H' || kind === '13C') return `${peakText(kind, p)}${p.exchange ? ', anywhere in a wide range' : ` \u00b1 ${p.spread}`}${p.tight ? ', lines lean' : ''}`;
    if (kind === 'IR') return `${Math.round(p.from)} to ${Math.round(p.to)} cm\u207b\u00b9: ${p.name}`;
    return `m/z ${p.mz}, ${p.height < 1 ? 'under 1' : Math.round(p.height)} %: ${p.formula}, ${p.name}`;
}

export class Plot {
    /** `hooks`: light(atoms), lit(). */
    constructor({ box, canvas, peaks, unsure }, hooks) {
        Object.assign(this, { box, canvas, list: peaks, unsure, hooks, spectrum: null, drawing: null, rows: [] });
        canvas.addEventListener('mousemove', (e) => { const p = this.under(...localPoint(canvas, e)); hooks.light(p ? p.atoms : []); });
        canvas.addEventListener('mouseleave', () => hooks.light([]));
        new ResizeObserver(() => { if (this.spectrum || this.error) this.draw(); }).observe(box);
    }
    /** Shows { spectrum } or { error }, with what it rests on. */
    show({ spectrum = null, error = '' }, unsure = '') {
        this.spectrum = spectrum; this.error = error; this.unsure.textContent = spectrum ? 'An estimate' : ''; this.unsure.title = spectrum ? unsure : ''; clear(this.list); this.rows = [];
        if (spectrum) for (const p of spectrum.peaks) if (p.letter) { const b = h('button', { type: 'button', onmouseenter: () => this.hooks.light(p.atoms), onmouseleave: () => this.hooks.light([]), onfocus: () => this.hooks.light(p.atoms), onblur: () => this.hooks.light([]) }, h('b', null, p.letter), h('span', null, sayPeak(spectrum.kind, p))); this.list.append(b); this.rows.push({ b, p }); }
        this.draw();
    }
    draw() {
        const w = Math.max(320, this.box.clientWidth), high = Math.max(180, this.box.clientHeight - 2);
        if (!this.spectrum) { this.drawing = null; const { ctx, h: hh } = fitCanvas(this.canvas, { width: w, height: high }); ctx.clearRect(0, 0, w, hh); ctx.fillStyle = '#6a7280'; ctx.font = '15px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(this.error || '', w / 2, hh / 2); return; }
        // Enlarged multiplets stand above the axis and take from its height, down to a point; then one scrolls.
        let d = drawSpectrum(this.spectrum, { width: w, height: high, molecule: false });
        if (d.height > high) d = drawSpectrum(this.spectrum, { width: w, height: Math.max(140, 2 * high - d.height), molecule: false });
        this.drawing = d; this.paint();
    }
    isLit(p) { const lit = this.hooks.lit(); return lit.size > 0 && p.atoms.some((i) => lit.has(i)); }
    /** Paints the spectrum with what is lit. Of fragments that is the one made of just these atoms, or else all that hold them. */
    paint() {
        const { drawing: d } = this;
        if (!d) return;
        const { ctx, w, h: high } = fitCanvas(this.canvas, { width: Math.max(320, this.box.clientWidth), height: d.height }), on = (p) => (this.spectrum.kind === 'MS' ? this.whole(p) : this.isLit(p));
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, high);
        ctx.fillStyle = GLOW;
        for (const k of d.peaks) if (on(k.peak)) ctx.fillRect(k.x - 8, Math.min(k.y, high - 60) - 26, 16, high - 42 - Math.min(k.y, high - 60) + 26);
        paintMolecule(ctx, d);
        for (const { b, p } of this.rows) b.classList.toggle('lit', on(p));
    }
    whole(p) { const lit = this.hooks.lit(), has = (q) => [...lit].every((i) => q.atoms.includes(i)); return lit.size > 0 && has(p) && (p.atoms.length === lit.size || !this.spectrum.peaks.some((q) => q.atoms.length === lit.size && has(q))); }
    /** The peak at a pixel: the nearest within 12. */
    under(x) { let best = null, least = 12; if (this.drawing) for (const k of this.drawing.peaks) if (Math.abs(k.x - x) < least) { least = Math.abs(k.x - x); best = k.peak; } return best; }
    /** The page's pixel of a peak by its letter, for the tests. */
    page(letter) { const k = this.drawing.peaks.find((q) => q.letter === letter), r = this.canvas.getBoundingClientRect(); return [r.left + k.x, r.top + Math.min(k.y, this.box.clientHeight - 60)]; }
}
