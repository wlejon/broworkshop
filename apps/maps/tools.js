// tools.js: what a click on the map does. Look says what is there, Measure adds up
// distances and areas. (Route and Journey have files of their own.)

import { clear, h } from '/lib/kit/dom.js';

export const metres = (m) => (m < 1000 ? `${Math.round(m)} m` : m < 100000 ? `${(m / 1000).toFixed(m < 10000 ? 2 : 1)} km` : `${Math.round(m / 1000).toLocaleString('en-US')} km`);
export const squares = (a) => (a < 1e4 ? `${Math.round(a)} m²` : a < 1e6 ? `${(a / 1e4).toFixed(1)} ha` : `${(a / 1e6).toLocaleString('en-US', { maximumFractionDigits: a < 1e8 ? 2 : 0 })} km²`);
export const minutes = (s) => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };

// ---- look -----------------------------------------------------------------------------

const UNITS = { km2: 'Catchment', metres: 'Height', people: 'People', cum: 'Flow' };
const called = (column) => { const words = UNITS[column] || column.replace(/[_:]+/g, ' ').trim(); return words.charAt(0).toUpperCase() + words.slice(1); };
const said = (v, column) => {
    if (typeof v === 'boolean') return v ? 'Yes' : 'No';
    if (typeof v === 'object') return JSON.stringify(v);
    if (typeof v !== 'number') return String(v);
    const n = v.toLocaleString('en-US', { maximumFractionDigits: Math.abs(v) >= 1000 ? 0 : 4, useGrouping: Math.abs(v) >= 10000 });
    return column === 'km2' ? `${n} km²` : column === 'metres' ? `${n} m` : n;
};

export class Look {
    constructor(app) {
        this.app = app;
        this.el = app.el.card;
        this.found = [];
    }
    stop() { this.show([]); }
    escape() { this.show([]); }

    click(place, pixel) {
        const { app } = this;
        this.pixel = pixel;
        this.show(app.view.pick(pixel, 5).filter((f) => f.spec.visible !== false && app.items.some((i) => i.entry === f.spec)));
    }

    show(found, k = 0) {
        const { app, el } = this;
        this.found = found;
        el.hidden = !found.length;
        const f = found[k];
        app.setExtra('look', f && f.layer.crs ? [{ layer: f.layer.take([f.index]), stroke: '#d8432b', width: 3, radius: 7 }] : []);
        if (!f) return;
        const item = app.items.find((i) => i.entry === f.spec), p = f.properties, title = p.name || p.NAME || p.Name || item.name;
        const type = f.layer.type(f.index) || '', plain = (c, v) => !item.made || !(['rank', 'value', 'order'].includes(c) || v === false || (c === 'km2' && /Polygon/.test(type)));
        const rows = Object.entries(p).filter(([c, v]) => v !== null && v !== undefined && v !== '' && v !== title && plain(c, v)).map(([c, v]) => [called(c), said(v, c)]);
        if (f.layer.crs && /Line/.test(type)) rows.push(['Length', metres(f.layer.lineLength(f.index))]);
        if (f.layer.crs === 4326 && /Polygon/.test(type)) rows.push(['Area', squares(f.layer.area(f.index))]);
        const next = (by) => () => this.show(found, (k + by + found.length) % found.length);
        clear(el).append(
            h('header', null, h('b', null, String(title)), found.length > 1 && [h('button', { title: 'Above', onclick: next(-1) }, '‹'), h('span.quiet', null, `${k + 1}/${found.length}`), h('button', { title: 'Beneath', onclick: next(1) }, '›')], h('button', { title: 'Close', onclick: () => this.escape() }, '×')),
            h('div.quiet', { hidden: title === item.name }, item.name), h('table', null, rows.map(([c, v]) => h('tr', null, h('td', null, c), h('td', null, v)))));
        const s = app.el.stage, [x, y] = this.pixel, w = el.offsetWidth, tall = el.offsetHeight;
        el.style.left = `${x + 18 + w < s.clientWidth ? x + 18 : Math.max(8, x - 18 - w)}px`;
        el.style.top = `${Math.max(54, Math.min(y - 20, s.clientHeight - tall - 34))}px`;
    }
}

// ---- measure ----------------------------------------------------------------------------

export class Measure {
    constructor(app) {
        this.app = app;
        this.el = app.el.measure;
        this.points = [];
        this.ended = false;
    }
    start() {
        this.el.hidden = false;
        this.changed();
    }
    stop() {
        this.escape();
        this.el.hidden = true;
    }
    escape() {
        this.points = [];
        this.ended = false;
        this.changed();
    }
    end() {
        this.ended = this.points.length > 0;
        this.changed();
    }
    back() {
        this.points.pop();
        this.ended = false;
        this.changed();
    }

    click(place, pixel) {
        // Again on the last place: that is the end.
        const last = !this.ended && this.points.length > 1 && this.app.view.project(this.points[this.points.length - 1]);
        if (last && Math.hypot(last[0] - pixel[0], last[1] - pixel[1]) < 5) return this.end();
        if (this.ended) this.points = [];
        this.ended = false;
        this.points.push(place);
        this.changed();
    }
    move(place) {
        this.hover = place;
        if (this.points.length && !this.ended) this.app.drawOver();
    }

    get line() { return this.ended || !this.hover ? this.points : [...this.points, this.hover]; }
    lengthOf(line) { return line.reduce((sum, p, i, all) => (i ? sum + bro.geo.distance(all[i - 1], p) : 0), 0); }
    areaOf(ring) { return ring.length < 3 ? 0 : Math.abs(bro.geo.from({ type: 'Polygon', coordinates: [[...ring, ring[0]]] }).area(0)); }
    get length() { return this.lengthOf(this.line); }
    get area() { return this.areaOf(this.line); }

    /** The line, or the area it goes round, as a layer of the map. */
    keep(round) {
        const { points, app } = this, words = round ? squares(this.areaOf(points)) : metres(this.lengthOf(points));
        const geometry = round ? { type: 'Polygon', coordinates: [[...points, points[0]]] } : { type: 'LineString', coordinates: points };
        app.keep({ name: `${round ? 'Area' : 'Line'}, ${words}`, as: round ? 'area' : 'line', layer: bro.geo.from({ type: 'Feature', properties: { name: words }, geometry }), color: '#b3402a' });
        this.escape();
    }

    changed() {
        const { el, points } = this, n = points.length;
        this.app.drawOver();
        if (el.hidden) return;
        const row = (what, words, round) => h('div.sum', null, h('span', null, what), h('b', null, words), h('button', { title: 'Make it a layer, to save or print', onclick: () => this.keep(round) }, 'Keep'));
        clear(el).append(
            ...(n > 1 ? [row('Length', metres(this.lengthOf(points)), false)] : []), ...(n > 2 ? [row('Area', squares(this.areaOf(points)), true)] : []),
            n < 2 ? h('div.quiet', null, n ? 'Click the next place.' : 'Click from place to place.')
                : h('div.line', null, h('button', { title: 'Backspace', onclick: () => this.back() }, 'Take back'), h('button', { title: 'Enter', disabled: this.ended, onclick: () => this.end() }, 'End here'), h('button', { title: 'Escape', onclick: () => this.escape() }, 'Clear')));
    }

    draw(ctx) {
        const line = this.line, { view } = this.app;
        if (!line.length) return;
        // Edges are great circles, as the distances are.
        const along = (a, b) => {
            const n = Math.max(1, Math.min(64, Math.ceil(bro.geo.distance(a, b) / 50000)));
            for (let k = 1; k <= n; k++) ctx.lineTo(...view.project(bro.geo.between(a, b, k / n)));
        };
        ctx.beginPath();
        ctx.moveTo(...view.project(line[0]));
        for (let i = 1; i < line.length; i++) along(line[i - 1], line[i]);
        if (line.length > 2) {
            ctx.save();
            along(line[line.length - 1], line[0]);
            ctx.fillStyle = 'rgba(179,64,42,0.12)';
            ctx.fill();
            ctx.restore();
            ctx.beginPath();
            ctx.moveTo(...view.project(line[0]));
            for (let i = 1; i < line.length; i++) along(line[i - 1], line[i]);
        }
        ctx.lineJoin = ctx.lineCap = 'round';
        for (const [color, width] of [['#ffffff', 5], ['#b3402a', 2.5]]) {
            ctx.strokeStyle = color;
            ctx.lineWidth = width;
            ctx.stroke();
        }
        for (const p of this.points) {
            const [x, y] = view.project(p);
            ctx.beginPath();
            ctx.arc(x, y, 4, 0, Math.PI * 2);
            ctx.fillStyle = '#ffffff';
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.stroke();
        }
        if (line.length < 2) return;
        const [x, y] = view.project(line[line.length - 1]), words = [metres(this.length)];
        if (line.length > 2) words.push(squares(this.area));
        ctx.font = '600 13px system-ui, sans-serif';
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        const w = Math.max(...words.map((t) => ctx.measureText(t).width)) + 16, tall = words.length * 18 + 8;
        ctx.fillStyle = '#2b2723';
        ctx.beginPath();
        ctx.roundRect(x + 13, y - tall / 2, w, tall, 6);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        words.forEach((t, i) => ctx.fillText(t, x + 21, y - tall / 2 + 13 + i * 18));
    }
}
