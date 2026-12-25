// print.js: the middle of the view on paper at a true scale, seen before it is saved.

import { clear, h } from '/lib/kit/dom.js';
import { SEA } from './country/country.js';
import { printed } from './styles.js';

const PAPERS = { A5: [559, 794], A4: [794, 1123], A3: [1123, 1587], A2: [1587, 2245], Letter: [816, 1056], Tabloid: [1056, 1632] };  // CSS pixels, 96 to an inch
const SCALES = [2500, 5000, 10000, 25000, 50000, 100000, 200000, 250000, 500000, 750000, 1000000, 1500000, 2000000, 3000000, 5000000, 10000000, 25000000, 50000000];

export class Printer {
    constructor(app) {
        this.app = app;
        this.el = app.el.printer;
        this.map = null;
    }

    toggle() {
        if (!this.el.hidden) return this.close();
        const { app } = this, { data } = app.prefs, view = app.view.bounds, mid = (view[1] + view[3]) / 2;
        this.view = view;
        const made = app.items.find((i) => i.made);
        this.paper = PAPERS[data.paper] ? data.paper : 'A4';
        this.wide = (view[2] - view[0]) * Math.cos(mid * Math.PI / 180) > view[3] - view[1];
        this.title = made ? app.country : (app.items[app.items.length - 1] || { name: 'Map' }).name;
        // The first scale at which all that is in view has room.
        const [w, tall] = this.size, across = bro.geo.distance([view[0], mid], [view[2], mid]), up = bro.geo.distance([view[0], view[1]], [view[0], view[3]]);
        const need = Math.max(across / ((w - 44) * 0.0254 / 96), up / ((tall - 100) * 0.0254 / 96));
        this.scale = SCALES.find((s) => s >= need) || SCALES[SCALES.length - 1];
        this.el.hidden = false;
        this.render();
        app.resized();
        return this.preview();
    }
    close() {
        this.el.hidden = true;
        this.app.resized();
    }

    get size() {
        const [a, b] = PAPERS[this.paper];
        return this.wide ? [b, a] : [a, b];
    }

    render() {
        const select = (title, options, value, set) => {
            const el = h('select', { 'aria-label': title, title }, options.map(([v, words]) => h('option', { value: v }, words)));
            el.value = String(value);
            el.addEventListener('change', () => { set(el.value); this.preview(); });
            return el;
        };
        const title = h('input', { 'aria-label': 'Title', placeholder: 'Title' });
        title.value = this.title;
        title.addEventListener('change', () => { this.title = title.value; this.preview(); });
        this.sheet = h('div.sheet');
        clear(this.el).append(
            h('div.line', null, title),
            h('div.line', null,
                select('Paper', Object.keys(PAPERS).map((k) => [k, k]), this.paper, (v) => { this.paper = v; this.app.prefs.set({ paper: v }); }),
                select('Way up', [['tall', 'Upright'], ['wide', 'Across']], this.wide ? 'wide' : 'tall', (v) => { this.wide = v === 'wide'; }),
                select('Scale', SCALES.map((s) => [s, `1:${s.toLocaleString('en-US')}`]), this.scale, (v) => { this.scale = Number(v); })),
            this.sheet,
            h('div.line', null, h('button.main#print-save', { onclick: () => this.save() }, 'Save as PDF…'), h('button', { onclick: () => this.close() }, 'Close')));
    }

    lay() {
        const { app, scale } = this, [width, height] = this.size;
        const layers = app.items.map((i) => printed(i, scale)).filter(Boolean), sea = app.items.some((i) => i.made && i.raster && i.look.visible !== false);
        return bro.geo.map({
            title: this.title, subtitle: `1:${scale.toLocaleString('en-US')}`, source: app.items.some((i) => i.osm) ? '© OpenStreetMap contributors' : undefined,
            width, height, bounds: this.view, scale, layers, theme: sea ? { base: 'paper', water: SEA } : 'paper',
        });
    }

    // Laid out a frame later, so that the choice is seen first.
    async preview() {
        const turn = this.turn = (this.turn || 0) + 1;
        await new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(() => r())); });
        if (turn !== this.turn || this.el.hidden) return;
        clear(this.sheet);
        try {
            this.map = this.lay();
        } catch (e) {
            this.map = null;
            this.sheet.append(h('div.quiet', null, e.message));
            return;
        }
        const [w, tall] = this.size, k = Math.min(352 / w, Math.max(200, this.sheet.clientHeight) / tall), r = globalThis.devicePixelRatio || 1;
        const canvas = h('canvas', { width: Math.round(w * k * r), height: Math.round(tall * k * r), style: { width: `${Math.round(w * k)}px`, height: `${Math.round(tall * k)}px` } });
        const ctx = canvas.getContext('2d');
        ctx.scale(k * r, k * r);
        this.map.draw(ctx);
        this.sheet.append(canvas);
    }

    async save() {
        const file = await showSaveFileDialogAsync('PDF|pdf', `${(this.title || 'Map').replace(/[\\/:*?"<>|]/g, ' ')}.pdf`);
        if (!file) return null;
        try {
            this.lay().save(file);
            this.app.note(`Saved ${file}`);
            return file;
        } catch (e) {
            this.app.note(`It could not be printed: ${e.message}`, 'bad');
            return null;
        }
    }
}
