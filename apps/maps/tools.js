// tools.js: what a click on the map does. Look says what is there, Measure adds up
// distances and areas, Route finds ways and how far one comes.

import { clear, h, trackDrag } from '/lib/kit/dom.js';

export const metres = (m) => (m < 1000 ? `${Math.round(m)} m` : m < 100000 ? `${(m / 1000).toFixed(m < 10000 ? 2 : 1)} km` : `${Math.round(m / 1000).toLocaleString('en-US')} km`);
export const squares = (a) => (a < 1e4 ? `${Math.round(a)} m²` : a < 1e6 ? `${(a / 1e4).toFixed(1)} ha` : `${(a / 1e6).toLocaleString('en-US', { maximumFractionDigits: a < 1e8 ? 2 : 0 })} km²`);
export const minutes = (s) => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
const settled = () => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(() => r())); });

// ---- look -----------------------------------------------------------------------------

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
        const say = (v) => (typeof v === 'number' ? v.toLocaleString('en-US', { maximumFractionDigits: 6, useGrouping: Math.abs(v) >= 10000 }) : typeof v === 'object' ? JSON.stringify(v) : String(v));
        const rows = Object.entries(p).filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== title);
        const type = f.layer.type(f.index) || '';
        if (f.layer.crs && /Line/.test(type)) rows.push(['length', metres(f.layer.lineLength(f.index))]);
        if (f.layer.crs === 4326 && /Polygon/.test(type)) rows.push(['area', squares(f.layer.area(f.index))]);
        const next = (by) => () => this.show(found, (k + by + found.length) % found.length);
        clear(el).append(
            h('header', null, h('b', null, String(title)), found.length > 1 && [h('button', { title: 'Above', onclick: next(-1) }, '‹'), h('span.quiet', null, `${k + 1}/${found.length}`), h('button', { title: 'Beneath', onclick: next(1) }, '›')]),
            h('div.quiet', null, item.name), h('table', null, rows.map(([c, v]) => h('tr', null, h('td', null, c), h('td', null, say(v))))));
        const s = app.el.stage, [x, y] = this.pixel, w = el.offsetWidth, tall = el.offsetHeight;
        el.style.left = `${x + 18 + w < s.clientWidth ? x + 18 : Math.max(8, x - 18 - w)}px`;
        el.style.top = `${Math.max(54, Math.min(y - 20, s.clientHeight - tall - 34))}px`;
    }
}

// ---- measure ----------------------------------------------------------------------------

export class Measure {
    constructor(app) {
        this.app = app;
        this.points = [];
        this.ended = false;
    }
    start() { this.app.note('Click from place to place. Enter ends the line, Backspace takes the last place back.'); }
    stop() { this.escape(); }
    escape() {
        this.points = [];
        this.ended = false;
        this.app.drawOver();
    }
    end() {
        this.ended = this.points.length > 0;
        this.app.drawOver();
    }
    back() {
        this.points.pop();
        this.ended = false;
        this.app.drawOver();
    }

    click(place, pixel) {
        // Again on the last place: that is the end.
        const last = !this.ended && this.points.length > 1 && this.app.view.project(this.points[this.points.length - 1]);
        if (last && Math.hypot(last[0] - pixel[0], last[1] - pixel[1]) < 5) return this.end();
        if (this.ended) this.points = [];
        this.ended = false;
        this.points.push(place);
        this.app.drawOver();
    }
    move(place) {
        this.hover = place;
        if (this.points.length && !this.ended) this.app.drawOver();
    }

    get line() { return this.ended || !this.hover ? this.points : [...this.points, this.hover]; }
    get length() { return this.line.reduce((sum, p, i, all) => (i ? sum + bro.geo.distance(all[i - 1], p) : 0), 0); }
    get area() {
        const ring = this.line;
        return ring.length < 3 ? 0 : Math.abs(bro.geo.from({ type: 'Polygon', coordinates: [[...ring, ring[0]]] }).area(0));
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

// ---- route -------------------------------------------------------------------------------------

const SPEEDS = { motorway: 110, trunk: 90, primary: 75, secondary: 65, tertiary: 55, unclassified: 45, residential: 30, living_street: 10, service: 15, track: 15 };
export const REACHED =['#2f8f63', '#a3b83a', '#e8a93a', '#d8603a'];
const TURNS = { start: '●', straight: '↑', 'slight left': '↖', left: '←', 'sharp left': '↙', back: '↓', 'slight right': '↗', right: '→', 'sharp right': '↘' };

export class Route {
    constructor(app) {
        this.app = app;
        this.el = app.el.route;
        this.places = [];     // the start, and where to
        this.marks = [];
        this.item = null;     // the layer travelled on
        this.by = 'car';
        this.times = 0;       // minutes to the farthest line; 0 for none
        this.nets = new WeakMap();
    }
    get roads() { return this.app.items.filter((i) => i.net || i.osm || (i.layer && i.layer.length && /Line/.test(i.layer.type(0) || '') && i.layer.crs)); }

    /** The layer to travel on: the one there was, or the likeliest. */
    choose() {
        const { roads } = this;
        if (!roads.includes(this.item)) this.item = roads.find((i) => i.as === 'road') || roads.find((i) => i.net) || roads[0] || null;
        return this.item;
    }
    start() {
        this.choose();
        this.el.hidden = false;
        this.render();
    }
    stop() {
        this.el.hidden = true;
        this.escape();
    }
    escape() {
        this.places = [];
        this.way = null;
        this.solve();
    }

    /** The roads as a network; a layer's are for cars unless they are asked for on foot. */
    async network(by = this.item.osm ? this.by : 'car') {
        const { item, app } = this;
        if (item.net) return item.net;
        if (!this.nets.has(item)) this.nets.set(item, {});
        const kept = this.nets.get(item), key = by;
        if (!kept[key]) {
            app.note('Preparing the roads…', 'stay');
            await settled();
            try {
                if (item.osm) kept[key] = bro.geo.network(item.osm, { by });
                else {
                    let { layer } = item, speed = 50;
                    const names = layer.columns.filter((c) => c.type === 'number').map((c) => c.name), oneway = layer.columns.some((c) => c.name === 'oneway') ? 'oneway' : undefined;
                    speed = ['speed', 'maxspeed'].find((n) => names.includes(n)) || speed;
                    if (by === 'foot') {
                        speed = 5;
                        if (layer.column('highway')) layer = layer.filter((p) => !/^motorway/.test(p.highway));
                    } else if (speed === 50 && layer.column('highway')) {
                        layer = bro.geo.merge([layer]);
                        layer.setColumn('km/h', Array.from(layer.column('highway'), (c) => SPEEDS[String(c).replace('_link', '')] || 40));
                        speed = 'km/h';
                    }
                    kept[key] = bro.geo.network(layer.crs === 4326 ? layer : bro.geo.transform(layer, 4326), { speed, oneway: by === 'foot' ? undefined : oneway });
                }
            } finally { app.note(''); }
        }
        return kept[key];
    }

    click(place) {
        if (this.places.length < 2) this.places.push(place);
        else this.places[1] = place;
        return this.solve();
    }

    // The way and the areas anew; of two that overlap the later one counts.
    async solve(quick) {
        const { app } = this, turn = this.turn = (this.turn || 0) + 1;
        this.mark();
        this.trouble = '';
        if (!this.item || !this.places.length) this.way = this.reached = null;
        else {
            try {
                const net = await this.network();
                if (turn !== this.turn) return;
                this.way = this.places.length > 1 ? net.route(this.places, { reach: 5000 }) : null;
                if (this.places.length > 1 && !this.way) this.trouble = 'No way between these places.';
                if (!quick || !this.times) {
                    const t = this.times;
                    this.reached = t ? net.isochrones(this.places[0], [t / 4, t / 2, t * 3 / 4, t], { reach: 5000 }) : null;
                    if (t && !this.reached) this.trouble = 'No road is near.';
                }
            } catch (e) {
                this.way = this.reached = null;
                this.trouble = e.message;
            }
        }
        const extra = [], t = this.times, r = this.reached;
        if (r) {
            const colour = (p) => REACHED[Math.max(0, Math.min(3, Math.round(p.minutes / t * 4) - 1))];
            // The farthest first, so that the nearer ones lie on it.
            const order = Array.from({ length: r.length }, (_, i) => i).sort((a, b) => r.get(b, 'minutes') - r.get(a, 'minutes'));
            extra.push({ layer: r.take(order), rules: [{ fill: colour, opacity: 0.24 }, { stroke: colour, width: 1.8 }] });
        }
        if (this.way) extra.push({ layer: this.way.layer, rules: [{ stroke: '#ffffff', width: 8 }, { stroke: '#2a62c9', width: 5 }] });
        app.setExtra('route', extra);
        this.render();
    }

    // The places as marks that can be dragged.
    mark() {
        const { app } = this;
        while (this.marks.length > this.places.length) this.marks.pop().remove();
        while (this.marks.length < this.places.length) {
            const k = this.marks.length, el = h('div.mark', { title: k ? 'To here: drag it' : 'From here: drag it' }, 'AB'[k]);
            el.addEventListener('mousedown', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const at = (m) => {
                    const r = app.el.map.getBoundingClientRect();
                    return app.view.unproject([m.clientX - r.left, m.clientY - r.top]);
                };
                trackDrag((m) => { this.places[k] = at(m); this.solve(true); }, (m) => { this.places[k] = at(m); this.solve(); });
            });
            app.el.marks.append(el);
            this.marks.push(el);
        }
        this.moved();
    }
    moved() {
        this.marks.forEach((el, k) => {
            const [x, y] = this.app.view.project(this.places[k]);
            el.style.left = `${x}px`;
            el.style.top = `${y}px`;
        });
    }

    render() {
        const { el, app, way } = this;
        if (el.hidden) return;
        clear(el);
        if (!this.item) {
            el.append(h('div.quiet', null, 'Open a layer of roads, or an OpenStreetMap file, to travel on.'));
            return;
        }
        const pick = h('select', { 'aria-label': 'Roads' }, this.roads.map((i) => h('option', { value: i.id }, i.name)));
        pick.value = this.item.id;
        pick.addEventListener('change', () => { this.item = this.roads.find((i) => i.id === pick.value); this.solve(); });
        const by = h('select', { 'aria-label': 'By' }, [['car', 'Car'], ['bike', 'Bike'], ['foot', 'Foot']].map(([v, words]) => h('option', { value: v }, words)));
        by.value = this.by;
        by.addEventListener('change', () => { this.by = by.value; this.solve(); });
        el.append(h('div.line', null, pick, this.item.osm && by));
        el.append(h('div.times', null, 'Within', [20, 40, 60, 120].map((t) => h('button', { class: this.times === t ? 'on' : '', onclick: () => { this.times = this.times === t ? 0 : t; this.solve(); } }, String(t))), 'min of A'));
        if (this.trouble) el.append(h('div.quiet', { style: { marginTop: '8px' } }, this.trouble));
        else if (this.places.length < 2) el.append(h('div.quiet', { style: { marginTop: '8px' } }, this.places.length ? 'Click where to.' : 'Click where from.'));
        if (!way) return;
        el.append(h('h2', null, minutes(way.seconds), h('small', null, metres(way.metres))));
        for (const s of way.steps) {
            el.append(h('div.step', { onclick: () => app.view.setView({ center: [way.xy[s.point * 2], way.xy[s.point * 2 + 1]], zoom: Math.max(app.view.zoom, 13) }, { animate: true }) },
                h('i', null, TURNS[s.direction] || '·'), h('span', null, s.name || 'local road'), h('small.quiet', null, metres(s.metres))));
        }
    }
}
