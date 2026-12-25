// pins.js: the Place tool. A click puts a place of one's own on the map, to be named at once; a click on one that is
// there takes it up again, and its mark is dragged. They are one layer, "My places", which the map's file holds.

import { clear, h, trackDrag } from '/lib/kit/dom.js';

const NEAR = 10;  // pixels

export class Pins {
    constructor(app) {
        this.app = app;
        this.el = app.el.pins;
        this.on = -1;      // the place that is changed, of `list`
        this.mark = null;
    }
    /** The layer they are in, once there is one. */
    get item() { return this.app.items.find((i) => i.kept && i.as === 'place'); }
    /** The places: { at, name, note }. */
    get list() {
        const { item } = this;
        if (!item) return [];
        const { layer } = item, has = (n) => layer.columns.some((c) => c.name === n), of = (i, n) => (has(n) && layer.get(i, n)) || '';
        return Array.from({ length: layer.length }, (_, i) => ({ at: layer.labelPoint(i), name: String(of(i, 'name')), note: String(of(i, 'note')) }));
    }

    start() { this.el.hidden = false; this.pick(-1); }
    stop() { this.pick(-1); this.el.hidden = true; }
    escape() { this.pick(-1); }

    click(place, pixel) {
        const { app } = this, list = this.list;
        let best = -1, least = NEAR;
        list.forEach((p, i) => { const [x, y] = app.view.project(p.at), d = Math.hypot(x - pixel[0], y - pixel[1]); if (d < least) { least = d; best = i; } });
        if (best < 0) {
            const used = new Set(list.map((p) => p.name));
            let n = 1;
            while (used.has(`Place ${n}`)) n++;
            best = list.push({ at: place, name: `Place ${n}`, note: '' }) - 1;
            this.put(list);
        }
        this.pick(best);
        const name = this.el.querySelector('input');
        name.focus();
        name.select();
    }

    /** Has the layer hold these places; without any it goes. */
    put(list) {
        const { app } = this, { item } = this;
        if (!list.length) { if (item) app.remove(item); return; }
        const layer = bro.geo.from({ type: 'FeatureCollection', features: list.map(({ at, name, note }) => ({ type: 'Feature', properties: { name, note }, geometry: { type: 'Point', coordinates: at } })) });
        if (item) {
            Object.assign(item, { layer, names: null, entry: null });
            app.refresh();
        } else {
            app.add({ name: 'My places', as: 'place', kept: true, layer, color: '#b3402a' });
            app.refresh();
            app.list.render();
        }
    }
    change(patch) {
        const list = this.list;
        Object.assign(list[this.on], patch);
        this.put(list);
    }
    take() {
        const list = this.list;
        list.splice(this.on, 1);
        this.pick(-1);
        this.put(list);
    }

    /** Shows the place that is changed, or with -1 what to do. */
    pick(k) {
        const { app, el } = this;
        this.on = k;
        if (this.mark) this.mark.remove();
        this.mark = null;
        const p = this.list[k];
        clear(el);
        if (!p) { el.append(h('div.quiet', null, 'Click where it is.')); return; }
        const field = (what, value, key) => h('input', { type: 'text', value, placeholder: what, 'aria-label': what, spellcheck: 'false', oninput: (e) => this.change({ [key]: e.target.value }), onkeydown: (e) => { if (e.key === 'Enter') { e.target.blur(); this.pick(-1); } } });
        el.append(field('Name', p.name, 'name'), field('Note', p.note, 'note'), h('div.line', null, h('button', { title: 'Delete', onclick: () => this.take() }, 'Remove'), h('button', { title: 'Enter', onclick: () => this.pick(-1) }, 'Done')));
        this.mark = h('div.mark.pin', { title: 'Drag it' });
        this.mark.addEventListener('mousedown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const to = (m) => { const r = app.el.map.getBoundingClientRect(); this.change({ at: app.view.unproject([m.clientX - r.left, m.clientY - r.top]) }); this.moved(); };
            trackDrag(to, to);
        });
        app.el.marks.append(this.mark);
        this.moved();
    }
    moved() {
        const p = this.mark && this.list[this.on];
        if (!p) return;
        const [x, y] = this.app.view.project(p.at);
        this.mark.style.left = `${x}px`;
        this.mark.style.top = `${y}px`;
    }
}
