// route.js: the Route tool: the way from one place to another over a layer of roads, and
// how far one comes in so many minutes.

import { clear, h, trackDrag } from '/lib/kit/dom.js';
import { nameAt, ontoRoads, placeField } from './places.js';
import { metres, minutes } from './tools.js';

const settled = () => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(() => r())); });
const SPEEDS = { motorway: 110, trunk: 90, primary: 75, secondary: 65, tertiary: 55, unclassified: 45, residential: 30, living_street: 10, service: 15, track: 15 };
export const REACHED = ['#2f8f63', '#a3b83a', '#e8a93a', '#d8603a'];
const TURNS = { start: '●', straight: '↑', 'slight left': '↖', left: '←', 'sharp left': '↙', back: '↓', 'slight right': '↗', right: '→', 'sharp right': '↘' };
const lineOf = (...places) => bro.geo.from({ type: 'LineString', coordinates: places });
export const onFoot = (walks) => walks.map((w) => ({ layer: lineOf(w.from, w.to), stroke: '#2b2723', width: 3, dash: [2, 6] }));

export class Route {
    constructor(app) {
        this.app = app;
        this.el = app.el.route;
        this.places = [];     // the start, and where to
        this.names = [];
        this.marks = [];
        this.walks = [];      // from each place to the road, where that is far
        this.item = null;     // the layer travelled on
        this.by = 'car';
        this.times = 0;       // minutes to the farthest line; 0 for none
        this.nets = new WeakMap();
    }
    get roads() { return this.app.items.filter((i) => i.net || i.osm || (i.layer && i.layer.length && ['road', 'line'].includes(i.as) && i.layer.crs)); }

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
        this.names = [];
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

    click(place) { return this.put(Math.min(this.places.length, 1), place); }
    put(k, place, name = nameAt(this.app, place)) {
        this.places[k] = place;
        this.names[k] = name;
        return this.solve();
    }
    turnRound() {
        this.places.reverse();
        this.names.reverse();
        return this.solve();
    }
    called(k) { return this.names[k] || 'AB'[k]; }

    // The way and the areas anew; of two that overlap the later one counts.
    async solve(quick) {
        const { app } = this, turn = this.turn = (this.turn || 0) + 1;
        this.mark();
        this.trouble = '';
        this.walks = [];
        // A field for "to" may have been filled first.
        const places = this.places.filter(Boolean), start = this.places[0], both = places.length > 1;
        if (!this.item || !start) this.way = this.reached = null;
        else {
            try {
                const net = await this.network();
                if (turn !== this.turn) return;
                const { at, walks } = ontoRoads(net, places, (k) => this.called(k));
                this.way = both ? net.route(at) : null;
                if (both && !this.way) this.trouble = `The roads at ${this.called(0)} and at ${this.called(1)} do not meet.`;
                else this.walks = walks;
                if (!quick || !this.times) {
                    const t = this.times;
                    this.reached = t ? net.isochrones(at[0], [t / 4, t / 2, t * 3 / 4, t]) : null;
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
        app.setExtra('route', [...extra, ...onFoot(this.walks)]);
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
                trackDrag((m) => { this.places[k] = at(m); this.solve(true); }, (m) => this.put(k, at(m)));
            });
            app.el.marks.append(el);
            this.marks.push(el);
        }
        this.moved();
    }
    moved() {
        this.marks.forEach((el, k) => {
            el.hidden = !this.places[k];
            if (el.hidden) return;
            const [x, y] = this.app.view.project(this.places[k]);
            el.style.left = `${x}px`;
            el.style.top = `${y}px`;
        });
    }

    /** For the sheet: the two ends by their letters, with the name of the town whose own would lie there. */
    get ends() { return this.places.flatMap((at, k) => (at ? [{ at, name: /^(near |$)/.test(this.names[k] || '') ? 'AB'[k] : `${'AB'[k]}  ${this.names[k]}` }] : [])); }
    /** What the way is called. */
    get title() { return `${this.called(0)} to ${this.called(1)}`.replace(/^near/, 'Near'); }

    /** The way as a layer of the map, to be saved or printed with it. */
    keep() {
        const name = this.title, { way } = this;
        const layer = bro.geo.from({ type: 'Feature', properties: { name, minutes: Math.round(way.seconds / 60) }, geometry: way.layer.geometry(0) });
        this.app.keep({ name, as: 'line', layer, color: '#2a62c9' });
    }

    render() {
        const { el, app, way } = this;
        if (el.hidden) return;
        clear(el);
        if (!this.item) {
            el.append(h('div.quiet', null, 'Open a layer of roads, or an OpenStreetMap file, to travel on.'));
            return;
        }
        const end = (k) => h('div.end', null, h('b.letter', null, 'AB'[k]), placeField(app, {
            title: k ? 'To' : 'From', value: this.places[k] ? this.names[k] || 'A place on the map' : '', placeholder: k ? 'To: click the map or type' : 'From: click the map or type',
            take: ({ at, name }) => {
                app.show([at, ...this.places.filter((p, i) => p && i !== k)]);
                this.put(k, at, name);
            },
        }));
        el.append(h('div.ends', null, h('div', null, end(0), end(1)), h('button.turn', { title: 'The other way round', disabled: !(this.places[0] && this.places[1]), onclick: () => this.turnRound() }, '⇅')));
        const { roads } = this, pick = h('select', { 'aria-label': 'Roads' }, roads.map((i) => h('option', { value: i.id }, i.name)));
        pick.value = this.item.id;
        pick.addEventListener('change', () => { this.item = this.roads.find((i) => i.id === pick.value); this.solve(); });
        const by = h('select', { 'aria-label': 'By' }, [['car', 'Car'], ['bike', 'Bike'], ['foot', 'Foot']].map(([v, words]) => h('option', { value: v }, words)));
        by.value = this.by;
        by.addEventListener('change', () => { this.by = by.value; this.solve(); });
        if (roads.length > 1 || this.item.osm) el.append(h('div.line', null, roads.length > 1 && pick, this.item.osm && by));
        el.append(h('div.times', null, 'Within', [20, 40, 60, 120].map((t) => h('button', { class: this.times === t ? 'on' : '', onclick: () => { this.times = this.times === t ? 0 : t; this.solve(); } }, String(t))), 'min of A'));
        if (this.trouble) el.append(h('div.trouble', null, this.trouble));
        if (!way) return;
        el.append(h('h2', null, minutes(way.seconds), h('small', null, metres(way.metres)), h('button.keep', { title: 'Make it a layer, to save or print', onclick: () => this.keep() }, 'Keep')));
        const step = (sign, words, far, to) => h('div.step', { onclick: () => app.view.setView({ center: to, zoom: Math.max(app.view.zoom, 13) }, { animate: true }) }, h('i', null, sign), h('span', null, words), h('small.quiet', null, metres(far)));
        const walk = (k, words) => this.walks.filter((w) => w.k === k).map((w) => step('┄', words, w.metres, w.from));
        el.append(...walk(0, 'To the road'), ...way.steps.map((s) => step(TURNS[s.direction] || '·', s.name || 'local road', s.metres, [way.xy[s.point * 2], way.xy[s.point * 2 + 1]])), ...walk(1, 'From the road'));
    }
}
