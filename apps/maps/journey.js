// journey.js: the Journey tool, over lib/journey: by timetable, several stops in the best
// order (with vans), and walks timed by slope. Each answer shows what it assumed.

import { figure } from '/lib/figure/index.js';
import { bestOrder, clock, dateOf, dayOf, journeys, reachable, readTimetable, rounds, span, timeOf, walkProfile } from '/lib/journey/index.js';
import { clear, h, trackDrag } from '/lib/kit/dom.js';
import { makeTimetable } from './country/timetable.js';
import { nameAt, ontoRoads, placeField } from './places.js';
import { onFoot, REACHED } from './route.js';
import { metres } from './tools.js';

const settled = () => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(() => r())); });
const VANS = ['#2a62c9', '#c2571a', '#2f8f63', '#8a3fa0', '#b3402a', '#4f7f8f', '#8f7a1f', '#c03f7d'];
const MODES = [['transit', 'Timetable'], ['stops', 'Stops'], ['walk', 'Walk']], MOST = 40;
const lineOf = (places) => bro.geo.from({ type: 'LineString', coordinates: places });
const cased = (layer, color) => ({ layer, rules: [{ stroke: '#ffffff', width: 8 }, { stroke: color, width: 5 }] });

export class Journey {
    constructor(app) {
        this.app = app;
        this.el = app.el.journey;
        this.mode = 'transit';
        this.marks = [];
        this.date = dateOf(dayOf(new Date()));
        this.depart = '8:00';
        this.minutes = 0;   // by timetable, to the farthest area; 0 for none
        this.end = 'first';
        this.vans = 1;
        this.most = 10;     // stops a van has room for
        this.stay = 5;      // minutes at each stop
        this.clean();
    }
    clean() {
        this.places = [];
        this.hours = [];    // of each place, [from, to] as typed
        this.answer = this.reached = null;
        this.chosen = 0;
        this.trouble = '';
    }

    start() {
        this.el.hidden = false;
        return this.solve();
    }
    stop() {
        this.el.hidden = true;
        this.escape();
    }
    escape() {
        this.clean();
        return this.solve();
    }
    turnTo(mode) {
        this.mode = mode;
        this.clean();
        return this.solve();
    }

    click(place) {
        if (this.mode === 'stops') {
            if (this.places.length >= MOST) return this.app.note(`No more than ${MOST} stops.`, 'bad');
            this.places.push(place);
            this.hours.push(['', '']);
        } else this.places[this.places[0] ? 1 : 0] = place;
        return this.solve();
    }
    /** For the sheet: the places by what stands on their marks. */
    get ends() { return this.places.flatMap((at, k) => (at ? [{ at, name: this.letter(k)[0] }] : [])); }
    drop(k) {
        this.places.splice(k, 1);
        this.hours.splice(k, 1);
        return this.solve();
    }

    // ---- what it goes by ----------------------------------------------------------------

    /** The topmost timetable that was opened, or the made-up country's. */
    async timetable() {
        const { app } = this, opened = [...app.items].reverse().find((i) => i.timetable);
        if (opened) return opened.timetable;
        const [places, rail, roads] = ['places', 'rail', 'roads'].map((k) => app.items.find((i) => i.made && i.key === k));
        if (!places || !rail || !roads) return null;
        if (!this.made || this.made.of !== roads) {
            app.note('Making the timetable…', 'stay');
            await settled();
            try {
                this.made = { of: roads, timetable: readTimetable(bro.zip.pack(makeTimetable({ places: places.layer, rail: rail.layer, roads: roads.layer }), { level: 1 })) };
            } finally { app.note(''); }
        }
        return this.made.timetable;
    }
    async network(by) {
        const { route } = this.app;
        route.choose();
        if (!route.item) throw new Error('Open a layer of roads, or an OpenStreetMap file, to travel on.');
        return route.network(by);
    }
    /** What a place is called: a town near it. */
    nameOf(k) {
        const at = this.places[k], item = [...this.app.items].reverse().find((i) => i.as === 'city' && i.layer && i.layer.crs === 4326 && i.layer.column('name'));
        const [near] = item ? bro.geo.nearest(item.layer, at, { count: 1, within: 4000 }) : [];
        return (near && item.layer.get(near.index, 'name')) || (k ? `Stop ${k}` : 'Start');
    }

    // ---- answers ---------------------------------------------------------------------------------

    // Of two that overlap the later one counts.
    async solve() {
        const turn = this.turn = (this.turn || 0) + 1, { mode } = this;
        this.answer = this.reached = null;
        this.trouble = '';
        this.mark();
        this.render();
        let answer = null;
        try {
            if (!this.el.hidden && this.places[0]) answer = await this[mode]();
        } catch (e) { this.trouble = turn === this.turn ? e.message : this.trouble; }
        if (turn !== this.turn) return;
        this.answer = answer;
        if (this.chosen >= ((answer && answer.journeys) || []).length) this.chosen = 0;
        this.draw();
        this.mark();
        this.render();
    }

    async transit() {
        const tt = await this.timetable();
        if (!tt) throw new Error('Open a GTFS timetable (.zip) to travel by.');
        const { route } = this.app, [from, to] = this.places, walks = route.choose() && route.item.osm ? await route.network('foot') : undefined;
        const how = { from, date: this.date, depart: this.depart, network: walks, reach: this.nearStops(tt) }, t = this.minutes;
        const reached = t ? reachable(tt, { ...how, minutes: [t / 4, t / 2, t * 3 / 4, t] }) : null;
        const found = to ? journeys(tt, { ...how, to }) : null;
        if (found && !found.journeys.length) this.trouble = found.direct ? `Nothing is quicker than walking: ${span(found.direct.seconds)}, ${metres(found.direct.metres)}.` : this.whyNone(tt);
        return { reached, journeys: found ? found.journeys : [], assumed: (found || reached || { assumed: [] }).assumed, name: tt.name };
    }

    // How far one walks to a stop: a kilometre, or to the nearest where that is within an hour.
    nearStops(tt) {
        const stops = tt.layer(), far = this.places.map((at) => ((bro.geo.nearest(stops, at, { count: 1 })[0] || {}).distance || 0) * 1.4 + 200);
        return Math.max(1000, ...far.filter((m) => m <= 5000));
    }
    // Why nothing goes: a place too far from any stop, or nothing in that hour.
    whyNone(tt) {
        const stops = tt.layer(), most = this.nearStops(tt);
        for (const k of [0, 1]) {
            const [near] = bro.geo.nearest(stops, this.places[k], { count: 1 });
            if (near && near.distance * 1.3 > most) return `The nearest stop to ${'AB'[k]} is ${stops.get(near.index, 'name') || 'one'}, ${metres(near.distance)} away.`;
        }
        return `Nothing goes there within an hour of ${this.depart}.`;
    }

    async stops() {
        if (this.places.length < 2) return null;
        const network = await this.network('car'), places = this.places.map((at, k) => {
            const [from, to] = this.hours[k], window = from || to ? [from || undefined, to || undefined] : undefined;
            return { at, window, service: k ? this.stay * 60 : 0, load: 1 };
        });
        const line = (order) => {
            const way = network.route(order.map((k) => this.places[k]), { reach: 5000 });
            if (!way) throw new Error('No way between some of these places.');
            return way;
        };
        if (this.vans > 1) {
            const jobs = places.slice(1).map((p) => ({ ...p, window: p.window && [p.window[0] || 0, p.window[1]] }));
            const plan = rounds(jobs, { depot: this.places[0], network, reach: 5000, vehicles: Array.from({ length: this.vans }, () => ({ capacity: this.most, from: this.depart })) });
            for (const r of plan.rounds) r.way = line([0, ...r.visits.map((v) => v.job + 1), 0]);
            return { plan, assumed: plan.assumed };
        }
        const best = bestOrder(places, { network, reach: 5000, end: this.end, depart: this.depart });
        const way = best.order.length > 1 ? line(this.end === 'first' ? [...best.order, 0] : best.order) : null;
        return { best, way, assumed: best.assumed };
    }

    async walk() {
        if (this.places.length < 2) return null;
        const item = this.app.fly.heights;
        if (!item) throw new Error('A walk needs heights: open a GeoTIFF of elevations.');
        const net = await this.network('foot'), { at, walks } = ontoRoads(net, this.places, (k) => 'AB'[k]), way = net.route(at);
        if (!way) throw new Error('The roads at A and at B do not meet.');
        const profile = walkProfile(way, item.raster);
        return { way, walks, profile, assumed: profile.assumed };
    }

    // ---- on the map -----------------------------------------------------------------------------------

    draw() {
        const { answer } = this, extra = [];
        if (answer && answer.reached && answer.reached.layer) {
            const { layer } = answer.reached, colour = (p) => REACHED[Math.max(0, Math.min(3, Math.round(p.minutes / this.minutes * 4) - 1))];
            const order = Array.from({ length: layer.length }, (_, i) => i).sort((a, b) => layer.get(b, 'minutes') - layer.get(a, 'minutes'));
            extra.push({ layer: layer.take(order), rules: [{ fill: colour, opacity: 0.24 }, { stroke: colour, width: 1.8 }] });
        }
        const j = answer && answer.journeys && answer.journeys[this.chosen];
        if (j) {
            for (const l of j.legs) {
                if (l.kind === 'walk') extra.push({ layer: lineOf([l.from.at, l.to.at]), stroke: '#2b2723', width: 3, dash: [2, 6] });
                else {
                    extra.push(cased(lineOf(l.calls.map((c) => c.at)), l.color || '#2a62c9'));
                    extra.push({ layer: bro.geo.from([l.from.at, l.to.at]), fill: '#ffffff', stroke: l.color || '#2a62c9', width: 2.5, radius: 5 });
                }
            }
        }
        if (answer && answer.way) extra.push(cased(answer.way.layer, VANS[0]), ...onFoot(answer.walks || []));
        if (answer && answer.plan) answer.plan.rounds.forEach((r) => extra.push(cased(r.way.layer, VANS[r.vehicle % VANS.length])));
        this.app.setExtra('journey', extra);
    }

    // What stands on each mark: A and B, or its place in the order.
    letter(k) {
        const { answer } = this;
        if (this.mode !== 'stops') return ['AB'[k], ''];
        if (!k) return ['A', ''];
        if (answer && answer.best && answer.best.order.includes(k)) return [String(answer.best.order.indexOf(k)), ''];
        const round = answer && answer.plan && answer.plan.rounds.find((r) => r.visits.some((v) => v.job === k - 1));
        return round ? [String(round.visits.findIndex((v) => v.job === k - 1) + 1), VANS[round.vehicle % VANS.length]] : ['·', ''];
    }
    mark() {
        const { app } = this;
        while (this.marks.length > this.places.length) this.marks.pop().remove();
        while (this.marks.length < this.places.length) {
            const k = this.marks.length, el = h('div.mark', { title: 'Drag it' });
            el.addEventListener('mousedown', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const to = (m) => {
                    const r = app.el.map.getBoundingClientRect();
                    this.places[k] = app.view.unproject([m.clientX - r.left, m.clientY - r.top]);
                    this.moved();
                };
                trackDrag(to, (m) => { to(m); this.solve(); });
            });
            app.el.marks.append(el);
            this.marks.push(el);
        }
        this.marks.forEach((el, k) => {
            const [letter, color] = this.letter(k);
            el.textContent = letter;
            el.style.background = color;
        });
        this.point(null);
        this.moved();
    }
    moved() {
        const put = (el, place) => {
            const [x, y] = this.app.view.project(place);
            el.style.left = `${x}px`;
            el.style.top = `${y}px`;
        };
        this.marks.forEach((el, k) => { if (this.places[k]) put(el, this.places[k]); });
        if (this.dot) put(this.dot, this.dotAt);
    }
    /** Shows where on the map a place of the profile is. */
    point(place) {
        if (!place) {
            if (this.dot) this.dot.remove();
            this.dot = null;
            return;
        }
        if (!this.dot) this.app.el.marks.append(this.dot = h('div.dot'));
        this.dotAt = place;
        this.moved();
    }

    // ---- beside it ---------------------------------------------------------------------------------------

    // A field for a time, a date or a number: what cannot be read stays as it was.
    field(name, value, size, read, take) {
        const el = h('input', { 'aria-label': name, title: name, value: String(value), style: { width: `${size}px` } });
        el.addEventListener('change', () => {
            try {
                read(el.value);
            } catch (e) {
                el.value = String(value);
                this.app.note(e.message.replace(/^journey: /, ''), 'bad');
                return;
            }
            take(el.value);
            this.solve();
        });
        return el;
    }
    whole(low, high) {
        return (v) => { if (!(Number.isInteger(Number(v)) && Number(v) >= low && Number(v) <= high)) throw new Error(`A whole number from ${low} to ${high} is needed.`); };
    }

    render() {
        const { el, mode, places, answer } = this;
        if (el.hidden) return;
        const at = el.scrollTop;
        clear(el).append(h('div.modes', null, MODES.map(([m, words]) => h('button', { class: m === mode ? 'on' : '', dataset: { mode: m }, onclick: () => this.turnTo(m) }, words))));
        if (mode !== 'stops') {
            el.append(h('div.ends', null, h('div', null, ['From', 'To'].map((title, k) => h('div.end', null, h('b.letter', null, 'AB'[k]), placeField(this.app, {
                title, value: places[k] ? nameAt(this.app, places[k]) || 'A place on the map' : '', placeholder: `${title}: click the map or type`,
                take: ({ at: to }) => { this.places[k] = to; this.app.show(this.places.filter(Boolean)); this.solve(); },
            }))))));
        }
        const time = () => this.field('Leaving at', this.depart, 52, (v) => timeOf(v, NaN), (v) => { this.depart = v || '8:00'; });
        if (mode === 'transit') {
            el.append(h('div.line', null, 'Leave', time(), this.field('Date', this.date, 88, dayOf, (v) => { this.date = dateOf(dayOf(v)); })));
            el.append(h('div.times', null, 'Within', [30, 60, 90, 120].map((t) => h('button', { class: this.minutes === t ? 'on' : '', onclick: () => { this.minutes = this.minutes === t ? 0 : t; this.solve(); } }, String(t))), 'min of A'));
        } else if (mode === 'stops') {
            const end = h('select', { 'aria-label': 'End' }, [['first', 'and back'], ['last', 'to the last'], ['any', 'end anywhere']].map(([v, words]) => h('option', { value: v }, words)));
            end.value = this.end;
            end.addEventListener('change', () => { this.end = end.value; this.solve(); });
            el.append(h('div.line', null, 'Leave', time(), this.vans === 1 && end));
            el.append(h('div.line', null, this.field('Vans', this.vans, 32, this.whole(1, 8), (v) => { this.vans = Number(v); }), this.vans > 1 ? 'vans for' : 'van',
                this.vans > 1 && this.field('Stops a van has room for', this.most, 32, this.whole(1, 99), (v) => { this.most = Number(v); }), this.vans > 1 && 'stops', this.field('Minutes at each stop', this.stay, 32, this.whole(0, 600), (v) => { this.stay = Number(v); }), 'min each'));
        }
        const say = (words) => el.append(h('div.quiet.say', null, words));
        if (this.trouble) say(this.trouble);
        else if (mode === 'stops' && places.length < 2) say(places.length ? 'Click the stops, in any order.' : 'Click the start, then each stop.');
        if (mode === 'stops' && places.length > 1) this.showStops(answer);
        if (answer && answer.journeys) this.showJourneys(answer);
        if (answer && answer.profile) this.showWalk(answer);
        if (answer && answer.assumed.length) {
            el.append(h('button.why', { onclick: () => { this.open = !this.open; this.render(); } }, `${this.open ? '▾' : '▸'} What this assumes`));
            if (this.open) el.append(h('ul.assumed.quiet', null, answer.assumed.map((s) => h('li', null, s))));
        }
        el.scrollTop = at;
    }

    showJourneys({ journeys: list }) {
        const { el, app } = this;
        list.forEach((j, k) => {
            const lines = j.legs.filter((l) => l.kind === 'ride').map((l) => h('b.sign', { style: { background: l.color || '#2a62c9' } }, l.line));
            el.append(h(`div.choice${k === this.chosen ? '.on' : ''}`, { onclick: () => { this.chosen = k; this.draw(); this.render(); } }, h('span', null, `${clock(j.depart)} – ${clock(j.arrive)}`), h('span.signs', null, lines), h('small.quiet', null, span(j.seconds))));
            if (k !== this.chosen) return;
            for (const l of j.legs) {
                const go = () => app.view.setView({ center: l.from.at, zoom: Math.max(app.view.zoom, 12) }, { animate: true });
                el.append(l.kind === 'walk' ? h('div.leg.quiet', { onclick: go }, h('i', null, clock(l.depart)), h('span', null, `Walk ${metres(l.metres)}${l.to.name ? ` to ${l.to.name}` : ''}`))
                    : h('div.leg', { onclick: go }, h('i', null, clock(l.depart)), h('span', null, `${l.from.name}: ${l.by} ${l.line} to ${l.towards}`, h('div.quiet', null, `${clock(l.arrive)} ${l.to.name}${l.calls.length > 2 ? `, ${l.calls.length - 1} stops` : ''}`))));
            }
        });
    }

    showStops(answer) {
        const { el } = this;
        const row = (k, letter, color, when, late) => el.append(h('div.stop', null, h('b.sign', { style: { background: color } }, letter), h('i', { class: late ? 'late' : '', title: late ? `${span(late)} late` : '' }, when), h('span', null, this.nameOf(k)),
            ...[0, 1].map((side) => {
                const f = this.field(side ? 'Closes at' : 'Opens at', this.hours[k][side], 44, (v) => timeOf(v, 0), (v) => { this.hours[k][side] = v; });
                f.placeholder = side ? 'to' : 'from';
                return f;
            }), h('button', { title: 'Take it out', onclick: () => this.drop(k) }, '×')));
        const { best, plan } = answer || {}, over = (gap) => (gap < 0.005 ? 'as good as can be' : `at most ${Math.ceil(gap * 100)}% above the best`);
        if (best) {
            el.append(h('h2', null, span(best.seconds), h('small', null, best.exact ? 'the best order' : best.possible ? over(best.gap) : 'not all in time')));
            best.visits.forEach((v, i) => row(v.stop, i ? String(i) : 'A', VANS[0], clock(v.arrive), v.late > 0 && v.late));
            if (this.end === 'first') el.append(h('div.quiet', null, `Back at ${clock(best.finish)}`));
            best.left.forEach((k) => row(k, '·', '#7b736a', 'no way'));
        } else if (plan) {
            el.append(h('h2', null, span(plan.travel), h('small', null, plan.bound === null ? 'on the road' : `on the road, ${over(plan.gap)}`)));
            row(0, 'A', '#2b2723', '');
            for (const r of plan.rounds) {
                const color = VANS[r.vehicle % VANS.length];
                el.append(h('div.quiet', null, `Van ${r.vehicle + 1}: ${clock(r.leave)} to ${clock(r.back)}`));
                r.visits.forEach((v, i) => row(v.job + 1, String(i + 1), color, clock(v.arrive)));
            }
            for (const { job, why } of plan.left) {
                row(job + 1, '·', '#7b736a', '');
                el.append(h('div.quiet', null, `Left out: ${why}.`));
            }
        } else this.places.forEach((_, k) => row(k, k ? '·' : 'A', '#7b736a', ''));
    }

    showWalk({ profile: p }) {
        const { el } = this, every = Math.max(1, Math.ceil(p.points.length / 400)), points = p.points.filter((_, i) => i % every === 0 || i === p.points.length - 1);
        el.append(h('h2', null, span(p.seconds), h('small', null, `${metres(p.metres)}, back ${span(p.back)}`)));
        el.append(h('div.quiet', null, `${Math.round(p.climb)} m up, ${Math.round(p.descent)} m down, steepest ${Math.round(Math.abs(p.steepest) * 100)}%`));
        const fig = figure(points.map((q) => ({ km: q.metres / 1000, m: q.height })), { x: { value: 'km', label: 'km' }, y: { value: 'm', label: 'Height (m)' }, mark: 'line', color: '#b3402a', size: { width: 276, height: 150, text: 11 }, alt: `Heights along the walk, from ${Math.round(p.lowest)} to ${Math.round(p.highest)} m` });
        fig.on('hover', (e) => this.point(e && e.row >= 0 && points[e.row] ? points[e.row].at : null));
        el.append(fig.element);
    }
}
