// wishes.js: what is said in the Find box beyond a name: ways, how far one comes, facts of places, layers and the view.
//
//     const asks = new Wishes(app); await asks.take('how far is it from Asholm to Sandness?')   // the reply; rejects with why not
//
// "It" and "there" are the place that was last found or named.

import { dateOf, dayOf, clock, span } from '/lib/journey/index.js';
import { heard, Lost, numbered, told } from '/lib/kit/plainly.js';
import { nameAt } from './places.js';
import { metres, minutes, squares } from './tools.js';

const HINT = 'Type a name, or say “Asholm to Sandness”, “the longest river”, “hide the roads”';
const CANNOT = [
    [/^where am i\b|\bmy (?:location|position|house|home|street|address)\b|\b(?:near|to|from|around) me\b/, 'The map does not know where you are; name a place, or click it'],
    [/\b(?:weather|rain|forecast)\b/, 'There is no weather here, only what lies on the map'],
    [/\b(?:traffic|roadworks|congestion)\b/, 'Nothing is known of traffic; ways are timed by the speed of each road'],
    [/\b(?:avoid\w*|without) (?:the )?(?:motorways?|highways?|tolls?|ferr\w+)\b/, 'The way is always the quickest; click or name a place on the road you prefer, “A to B via C”'],
    [/\b(?:satellite|aerial|street ?view|photos?)\b/, 'Pictures come from tiles: ▾ beside Save, “From an address…”'],
    [/\b(?:hotels?|restaurants?|caf[eé]s?|petrol|gas stations?|hospitals?|schools?|shops?|supermarkets?|pubs?|parking|airports?|beach(?:es)?)\b/, 'Such places are found only where a file with them is open'],
    [/\b(?:arriv\w+|be there|get there) (?:by|before|at) (?=\d|noon|midnight)/, 'Say when to leave: “by train from A to B at 9:00”'],
];
const KINDS = [['city', /^(?:towns?|cit(?:y|ies)|places?|settlements?)$/], ['water', /^lakes?$/], ['river', /^(?:rivers?|streams?)$/], ['road', /^(?:roads?|motorways?|streets?)$/], ['region', /^(?:shires?|regions?|count(?:y|ies)|provinces?|states?|districts?)$/], ['park', /^(?:forests?|woods?)$/], ['rail', /^(?:railways?|rails?|train lines?|tracks?)$/], ['built', /^(?:built[- ]up areas?|houses|buildings)$/], ['relief', /^(?:heights|relief)$/], ['peak', /^(?:peaks?|mountains?|hills?|summits?)$/], ['sea', /^(?:seas?|oceans?|bays?)$/]];
const COLOURS = { red: '#c8372d', green: '#2f8f4e', blue: '#2a62c9', black: '#222222', white: '#ffffff', grey: '#888888', gray: '#888888', yellow: '#e3c22b', orange: '#e2832b', purple: '#7d4bb0', pink: '#dd6fa3', brown: '#7a5236' };
const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const count = (n) => Math.round(n).toLocaleString('en-US'), some = (list, most = 6) => (list.length <= most ? list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : `${list.slice(0, most).join(', ')} and ${list.length - most} more`);

export class Wishes {
    constructor(app) {
        this.app = app;
        this.topic = null;   // { at, name, item, index }
    }
    async take(sentence) {
        const { app } = this;
        this.said = '';
        this.sentence = sentence;
        const { got, took } = heard(sentence, (s) => {
            const doing = this.wish(s);
            if (!doing) throw new Lost(s, HINT);
            return doing;
        }, { known: () => ['route from towns lakes rivers roads shires forest railway longest biggest largest smallest highest lowest nearest closest distance between people minutes train zoom hide show print measure', ...new Set(app.items.flatMap((i) => (i.layer && i.layer.length < 60000 ? app.namesOf(i) : [])))].filter(Boolean) });
        const said = this.said;
        return told(took, told(said, await got()));
    }

    // ---- what is on the map -----------------------------------------------------------------

    /** The layer of a kind: "towns", "the lakes", or of whatever a layer is called. */
    layerOf(words) {
        const w = words.replace(/^(?:all )?(?:the |my )?/, '').replace(/ (?:layer|lines)$/, '').trim(), items = [...this.app.items].reverse(), kind = (KINDS.find(([, re]) => re.test(w)) || [])[0], one = (s) => s.toLowerCase().replace(/ies$/, 'y').replace(/s$/, '');
        return items.find((i) => one(i.name) === one(w)) || (kind && items.find((i) => i.as === kind)) || (w.length > 3 && items.find((i) => i.name.toLowerCase().split(/[^\p{L}\p{N}]+/u).some((q) => one(q) === one(w)))) || null;
    }
    /** A place by what it is called: { at, name, item, index }; throws where there is none, or several. */
    place(words) {
        const { app } = this, w = words.trim().replace(/^(?:the )?(?:(?:town|city|lake|river|shire) (?:of |called )?)?(?=\S)/, '').replace(/^the /, ''), whole = words.trim().replace(/^the /, '');
        if (/^(?:it|there|that|this|that place|this place|that town)$/.test(whole)) { if (this.topic) return this.topic; throw new Error('Which place? Name it'); }
        if (/^(?:here|the middle|the middle of the map)$/.test(whole)) { this.said = 'Here is the middle of the view.'; return { at: [...app.view.center], name: nameAt(app, app.view.center) || 'here' }; }
        const at = this.numbers(whole);
        if (at) return { at, name: nameAt(app, at) || `${at[1]}, ${at[0]}` };
        const exact = [], part = [], cut = w.replace(/ (?:town|city|lake|river|shire)$/, '');
        for (const item of [...app.items].reverse()) {
            if (!item.layer) continue;
            const seen = new Set();
            app.namesOf(item).forEach((name, index) => {
                if (!name || seen.has(name)) return;
                seen.add(name);
                const n = name.toLowerCase();
                if (n === whole || n === w || n === cut) exact.push({ item, index, name });
                else if (w.length > 2 && ` ${n}`.includes(` ${w}`)) part.push({ item, index, name });
            });
        }
        const known = (f) => ({ ...f, at: f.item.layer.labelPoint(f.index) }), best = exact.find((f) => f.item.as === 'city') || exact.find((f) => f.item.as !== 'built') || exact[0];
        if (best) return known(best);
        const top = /^(biggest|largest|smallest|longest|shortest|highest|lowest) ([\p{L} -]+)$/u.exec(whole), named = top && this.layerOf(top[2].replace(/^point$/, 'peak')) && this.most(top[1], top[2].replace(/^point$/, 'peak'));
        if (named) { this.said = `The ${whole} is ${named.name}.`; return named; }
        const names = [...new Set(part.map((f) => f.name))];
        if (names.length === 1) return known(part.find((f) => f.item.as === 'city') || part[0]);
        if (names.length) throw new Error(`Which one: ${names.slice(0, 4).join(', ')}?`);
        const made = app.items.length && app.items.every((i) => i.made || i.kept);
        const from = this.sentence.toLowerCase().indexOf(words.trim()), typed = from < 0 ? words.trim() : this.sentence.slice(from, from + words.trim().length);
        throw new Error(`No place here is called “${typed}”.${made ? ` ${app.country} is made up; open a file for a real map.` : ''}`);
    }
    /** The "longest" of the "rivers", the "smallest" "town", as a place. */
    most(which, kind) {
        const item = this.layerOf(kind), low = /smallest|shortest|lowest/.test(which), seen = new Set();
        if (!item || !item.layer) throw new Error(`No layer of ${kind} is on this map`);
        const list = this.app.namesOf(item).flatMap((name, index) => {
            if (!name || seen.has(name)) return [];
            seen.add(name);
            const f = { item, index, name, at: item.layer.labelPoint(index) }, { long, area } = this.size(f), v = /highest|lowest/.test(which) ? this.tall(f) ?? this.height(f.at) : long || area || (this.people(item, index) ?? this.tall(f));
            return typeof v === 'number' ? [{ ...f, v }] : [];
        }).sort((a, b) => (low ? a.v - b.v : b.v - a.v));
        if (!list.length) throw new Error(`Nothing says how large the ${kind} are`);
        return list[0];
    }
    /** Latitude and longitude, as they are mostly written: "47.5, 8.3", "47.5 N 8.3 E". */
    numbers(t) {
        const m = /^(-?\d+(?:\.\d+)?)\s*°?\s*([ns])?\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*°?\s*([ew])?$/.exec(t);
        if (!m) return null;
        const lat = Number(m[1]) * (m[2] === 's' ? -1 : 1), lon = Number(m[3]) * (m[4] === 'w' ? -1 : 1);
        if (Math.abs(lat) > 85 || Math.abs(lon) > 180) throw new Error('Write the latitude first, then the longitude: 47.5, 8.3');
        if (!m[2] && !m[4]) this.said = 'The first is taken as the latitude.';
        return [lon, lat];
    }
    /** Of "a to b" the two places, wherever the "to" is. */
    two(words, by = ' to ') {
        const parts = words.split(by);
        let bad = null;
        for (let k = 1; k < parts.length; k++) try { return [this.place(parts.slice(0, k).join(by)), this.place(parts.slice(k).join(by))]; } catch (e) { bad = bad || e; }
        if (bad) throw bad;
        return null;
    }
    height(at) {
        const item = this.app.fly.heights, v = item && item.raster.at(bro.geo.transform(at, item.raster.crs) || [NaN, NaN]);
        return typeof v === 'number' ? v : null;
    }
    people(item, index) {
        const c = item.layer.columns.find((q) => q.type === 'number' && /^(?:people|pop(?:ulation)?)$/i.test(q.name));
        return c ? item.layer.get(index, c.name) : null;
    }
    /** How high a peak is said to be. */
    tall({ item, index }) {
        const c = item && item.layer.columns.find((q) => q.type === 'number' && /^(?:metres|height|ele(?:vation)?)$/i.test(q.name));
        return c ? item.layer.get(index, c.name) : null;
    }
    /** How long all of a line is that has this name, or how large an area. */
    size({ item, index, name }) {
        const { layer } = item, type = layer.type(index) || '', all = this.app.namesOf(item).flatMap((n, i) => (n === name ? [i] : [])), sum = (f) => (all.length ? all : [index]).reduce((s, i) => s + f(i), 0);
        if (/Line/.test(type)) return { long: sum((i) => layer.lineLength(i)) };
        if (/Polygon/.test(type) && layer.crs === 4326) return { area: sum((i) => layer.area(i)) };
        return {};
    }
    /** The shire or region a place is in. */
    region(at) {
        const item = this.layerOf('shires'), [i] = item && item.layer && item.layer.crs === 4326 ? bro.geo.at(item.layer, at) : [];
        return i === undefined ? '' : this.app.namesOf(item)[i] || '';
    }
    townsIn(region) {
        const item = this.layerOf('towns');
        if (!item || !/Polygon/.test(region.item ? region.item.layer.type(region.index) || '' : '')) return null;
        return { item, which: this.app.namesOf(item).flatMap((n, i) => (n && [...bro.geo.at(region.item.layer, item.layer.labelPoint(i))].includes(region.index) ? [i] : [])) };
    }
    found(place) {
        this.topic = place;
        if (place.item) this.app.goTo(place);
        else {
            this.app.use('look');
            this.app.view.setView({ center: place.at, zoom: Math.max(this.app.view.zoom, 12) }, { animate: true });
            this.app.setExtra('look', [{ layer: bro.geo.from([place.at]), stroke: '#d8432b', width: 3, radius: 9 }]);
        }
    }
    about(p) {
        const { long, area } = p.item ? this.size(p) : {}, people = p.item ? this.people(p.item, p.index) : null, up = long || area ? null : this.tall(p) ?? this.height(p.at), region = long || p.item && p.item.as === 'region' ? '' : this.region(p.at);
        return `${p.name}: ${[people !== null && `${count(people)} people`, long && `${metres(long)} long`, area && squares(area), up !== null && `${Math.round(up)} m above the sea`, region && `in ${region}`].filter(Boolean).join(', ') || (p.item ? p.item.name : 'here')}`;
    }

    // ---- ways ----------------------------------------------------------------------------------

    async drive(a, b, crow) {
        const { app } = this, { route } = app;
        app.use('route');
        if (!route.item) throw new Error('Open a layer of roads, or an OpenStreetMap file, to travel on');
        route.by = 'car'; route.times = 0;
        route.places = [a.at, b.at]; route.names = [a.name, b.name];
        await route.solve();
        app.show([a.at, b.at]);
        this.topic = b;
        if (!route.way) throw new Error(route.trouble || 'There is no way');
        const off = route.walks.map((w) => `${metres(w.metres)} ${w.k ? 'from' : 'to'} the road`).join(' and ');
        return `${a.name} to ${b.name}: ${minutes(route.way.seconds)} by car, ${metres(route.way.metres)}${off && `, and ${off}`}${crow ? `; ${metres(bro.geo.distance(a.at, b.at))} in a straight line` : ''}`;
    }
    async cycle(a, b) {
        const { route } = this.app;
        route.choose();
        if (!route.item || !route.item.osm) throw new Error('Bikes need an OpenStreetMap file; here it goes by car, on foot or by train');
        this.app.use('route');
        route.by = 'bike'; route.times = 0; route.places = [a.at, b.at]; route.names = [a.name, b.name];
        await route.solve(); this.app.show([a.at, b.at]);
        if (!route.way) throw new Error(route.trouble || 'There is no way');
        return `${a.name} to ${b.name}: ${minutes(route.way.seconds)} by bike, ${metres(route.way.metres)}`;
    }
    /** The Journey tool with these places in one of its modes. */
    async journey(mode, places, more = {}) {
        const { app } = this, { journey } = app;
        app.use('journey');
        journey.mode = mode; journey.clean(); journey.minutes = 0; journey.vans = 1;
        Object.assign(journey, more, { places: places.map((p) => p.at), hours: places.map(() => ['', '']) });
        await journey.solve();
        app.show(places.map((p) => p.at));
        this.topic = places[places.length - 1];
        if (journey.trouble) throw new Error(journey.trouble);
        return journey.answer;
    }
    async walk(a, b) {
        const { profile: p } = await this.journey('walk', [a, b]);
        return `${a.name} to ${b.name}: ${span(p.seconds)} on foot, ${metres(p.metres)}, ${Math.round(p.climb)} m up`;
    }
    async ride(a, b, when) {
        const { journeys: [j] } = await this.journey('transit', [a, b], when);
        return `${a.name} to ${b.name}: leaves ${clock(j.depart)}, arrives ${clock(j.arrive)}, ${j.legs.filter((l) => l.kind === 'ride').map((l) => `${l.by} ${l.line}`).join(', then ')}`;
    }
    async stops(places, end) {
        // Places passed on the way are not stopped at.
        const { best } = await this.journey('stops', places, end === 'last' ? { end, stay: 0 } : { end });
        if (best.left.length) throw new Error('No way goes to all of these places');
        return `${best.order.map((k) => places[k].name).join(', ')}${end === 'first' ? ` and back to ${places[0].name}` : ''}: ${span(best.seconds)} by car${places.length > 3 ? ', in the best order' : ''}${this.app.journey.stay ? `, with ${this.app.journey.stay} min at each stop` : ''}`;
    }
    async reach(a, mins, by) {
        const { app } = this;
        this.topic = a;
        if (by === 'ride') { await this.journey('transit', [a], { minutes: mins }); return `As far as one comes from ${a.name} by train and bus in ${mins} min, leaving at ${app.journey.depart}`; }
        app.use('route');
        const { route } = app;
        if (!route.item) throw new Error('Open a layer of roads, or an OpenStreetMap file, to travel on');
        route.by = 'car'; route.times = mins; route.places = [a.at]; route.names = [a.name];
        await route.solve();
        if (!route.reached) throw new Error(route.trouble || 'Nothing is reached');
        app.show([a.at]);
        const towns = this.layerOf('towns'), far = Array.from({ length: route.reached.length }, (_, i) => i).sort((p, q) => route.reached.get(q, 'minutes') - route.reached.get(p, 'minutes'))[0], n = towns ? app.namesOf(towns).filter((q, i) => q && q !== a.name && [...bro.geo.at(route.reached, towns.layer.labelPoint(i))].includes(far)).length : 0;
        const b = route.reached.bounds; app.show([[b[0], b[1]], [b[2], b[3]]]);
        return `As far as one comes from ${a.name} by car in ${mins} min${n ? `: ${n} other ${n > 1 ? 'towns' : 'town'}` : ''}`;
    }

    // ---- the sentence -----------------------------------------------------------------------------

    /** What a sentence asks for, as what does it and gives the reply; null where it is not understood. */
    wish(sentence) {
        const { app } = this;
        let t = numbered(sentence).toLowerCase().replace(/[?!]+/g, ' ').replace(/\bhalf an hour\b/g, '30 minutes').replace(/\b(?:an|1) hour and a half\b/g, '90 minutes').replace(/\ban hour\b/g, '1 hour').replace(/\s+/g, ' ').trim(), m;
        const is = (form) => (m = new RegExp(`^(?:${form})$`).exec(t));
        if (this.numbers(t)) {
            const p = this.place(t), [x, y] = p.at;
            if (!app.items.some((i) => { const b = app.boundsOf(i); return b && x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]; })) throw new Error(`${p.name} is not on this map`);
            return async () => { this.found(p); return this.about(p); };
        }
        for (const [re, hint] of CANNOT) if (re.test(t)) {
            const layer = /hotel|restaurant|caf|petrol|gas|hospital|school|shop|supermarket|pub|parking|airport|beach/.test(re.source) && (re.exec(t) || [''])[0];
            if (!layer || !this.layerOf(layer)) throw new Error(hint);
        }

        // ---- the view and the layers ----
        const zoom = (by) => async () => { app.view.setView({ zoom: app.view.zoom + by }, { animate: true }); return ''; };
        if (is('zoom in(?: more| further)?|closer|nearer|bigger')) return zoom(1);
        if (is('zoom out(?: more| further)?|farther|further away')) return zoom(-1);
        if (is('(?:show(?: me)? |zoom (?:out )?to |see |back to )?(?:the )?(?:whole (?:map|country|thing|land)|everything|all of it|all)|zoom out (?:all the way|completely)')) return async () => { app.zoomTo(...app.items); return ''; };
        if (is('(?:go |move |pan |scroll |look )?(?:further )?(?:to the )?(north|south|east|west|left|right|up|down)')) { const [x, y] = { north: [0, 1], up: [0, 1], south: [0, -1], down: [0, -1], east: [1, 0], right: [1, 0], west: [-1, 0], left: [-1, 0] }[m[1]], b = app.view.bounds, c = app.view.center; return async () => { app.view.setView({ center: [c[0] + x * (b[2] - b[0]) / 3, c[1] + y * (b[3] - b[1]) / 3] }, { animate: true }); return ''; }; }
        if (is('(?:show (?:it|this|the (?:land|map))? ?)?(?:in )?3d|(?:show (?:it|this) )?in 3d|fly(?: around| over (?:it|the land))?')) return async () => { if (!app.fly.on) app.fly.toggle(); if (!app.fly.on) throw new Error(app.el.note.textContent); return ''; };
        if (is('fly (?:over|to|around) (.+)') || is('(?:show(?: me)? )?(.+) in 3d')) { const p = this.place(m[1]); return async () => { this.topic = p; app.use('look'); app.view.setView({ center: p.at, zoom: Math.max(app.view.zoom, 11) }); app.fly.toggle(); if (!app.fly.on) throw new Error(app.el.note.textContent); return `${p.name}, from the air`; }; }
        if (is('(?:back to )?(?:2d|the (?:flat )?map)|flat|stop flying|leave 3d')) return async () => { app.use('look'); return ''; };
        if (is('print(?: (?:it|this|the map))?|(?:make|save) (?:it |this |the map )?(?:as )?a? ?pdf')) return async () => { app.printer.toggle(); return ''; };
        if (is('measure(?: (?:something|a distance|an area|the distance|it))?')) return async () => { app.use('measure'); return 'Click from place to place'; };
        if (is('save(?: (?:it|this|the map))?')) return async () => { await app.save(); return ''; };
        if (is('open(?: (?:a|another|my) (?:file|map))?')) return async () => { await app.choose(); return ''; };
        if (is('(?:clear|remove|delete|hide|close|forget|cancel|stop)(?: (?:it|the (?:route|way|journey|line|search|selection|marks?)))?|start over|start again|reset')) return async () => { app.use('measure'); app.use('look'); this.topic = null; return 'Cleared'; };

        // Places of one's own.
        if (is('(?:put|add|set|place|drop|make|stick) (?:a |my |another )?(?:pin|marker|mark|place|flag|point|star) (?:at|in|on|near|for|to|by) (.+?)(?: (?:called|named|with the name|as) (.+))?') || is('(?:mark|pin|remember|bookmark) (.+?)(?: as (.+))?')) {
            const p = this.place(m[1]), name = m[2] ? sentence.trim().replace(/[?.!]+$/, '').slice(-m[2].length) : p.name;
            return async () => { app.use('look'); app.pins.put([...app.pins.list, { at: p.at, name, note: '' }]); app.list.render(); this.topic = p; app.show([p.at]); return name === p.name ? `${name} is one of your places` : `“${name}” is put at ${p.name}`; };
        }
        if (is('(?:remove|delete|take away) (?:the |my )?(?:pin|marker|mark|place|flag|point|star) (?:at |in |called |named )?(.+)')) { const i = app.pins.list.findIndex((p) => p.name.toLowerCase() === m[1]); if (i < 0) throw new Error(app.pins.list.length ? `None of your places is called “${m[1]}”` : 'There are no places of your own yet'); return async () => { const name = app.pins.list[i].name; app.pins.put(app.pins.list.filter((_, k) => k !== i)); return `${name} is taken away`; }; }

        const names = is('(hide|show|turn off|turn on|no|without) (?:the )?(?:names|labels)(?: (?:of|on|for) (.+))?');
        if (names) { const item = this.layerOf(m[2] || 'towns'), off = /hide|off|no|without/.test(m[1]); if (!item || !item.layer) throw new Error('There is no such layer'); return async () => { for (const i of m[2] ? [item] : app.items.filter((q) => q.layer)) app.restyle(i, { label: off ? '' : undefined }); app.list.render(); return `${m[2] ? `The names of ${item.name}` : 'All names'} are ${off ? 'hidden' : 'shown'}`; }; }
        const seen = (list, on) => { for (const i of list) app.restyle(i, { visible: on }); app.list.render(); };
        if (is('(?:show|see) (?:me )?(?:only|just|nothing but) (.+)|only (?:show )?(.+)|hide (?:everything|all) (?:but|except) (.+)')) { const word = m[1] || m[2] || m[3], keep = word.split(/,? and |, /).map((w) => this.layerOf(w)); if (keep.every(Boolean)) return async () => { seen(app.items.filter((i) => !keep.includes(i)), false); seen(keep, true); return `Only ${some(keep.map((i) => i.name))}; “show all layers” brings the others back`; }; }
        if (is('(?:show|turn on) (?:all|every)(?: the)? layers?|show (?:the )?(?:others|rest)(?: again)?')) return async () => { seen(app.items, true); return 'All layers are shown'; };
        if (is('(hide|turn off|switch off|remove|delete|take away|take off|no|without|show(?: me)?|turn on|switch on|bring back) (.+?)(?: again| back)?')) {
            const list = m[2].split(/,? and |, /).map((w) => this.layerOf(w)), on = /show|on$|bring/.test(m[1]) && !/hide|off/.test(m[1]);
            if (list.length && list.every(Boolean)) return async () => { seen(list, on); return `${some(list.map((i) => i.name))} ${on ? 'shown' : 'hidden'}${/remove|delete/.test(t) ? '; click it in the list to remove it for good' : ''}`; };
            if (!on) throw new Error(`No layer here is called “${m[2]}”`);
        }
        if (is(`(?:make|colou?r|paint|draw) (.+?) (?:in )?(${Object.keys(COLOURS).join('|')})`)) { const item = this.layerOf(m[1]), c = m[2]; if (!item || !item.layer) throw new Error(`No layer here is called “${m[1]}”`); return async () => { app.restyle(item, { color: COLOURS[c], by: '' }); app.list.render(); return `${item.name} in ${c}`; }; }

        // ---- ways ----
        let when = null;
        t = t.replace(/,? (?:(?:leaving|departing|starting|if i leave) )?at (\d{1,2})(?::(\d\d))? ?(am|pm|o'clock)?\b/, (_, hour, min = '00', half) => { when = { ...when, depart: `${(Number(hour) % (half === 'am' || half === 'pm' ? 12 : 24)) + (half === 'pm' ? 12 : 0)}:${min}` }; return ''; }).replace(/ (today|tomorrow)\b/, (_, day) => { when = { ...when, date: dateOf(dayOf(new Date()) + (day === 'tomorrow' ? 1 : 0)) }; return ''; }).trim();
        const RIDE = /\b(?:by|with|on|take|taking|using) (?:the |a )?(?:train|bus|tram|rail|coach|public transport|timetable)\b|\b(?:trains?|bus(?:es)?) (?:from|to)\b|\bnext (?:train|bus)\b/, WALK = /\b(?:on foot|by foot|walk(?:ing)?|hik(?:e|ing))\b/, BIKE = /\b(?:by (?:bike|bicycle)|cycl(?:e|ing)|bik(?:e|ing))\b/;
        const by = RIDE.test(t) ? 'ride' : WALK.test(t) ? 'walk' : BIKE.test(t) ? 'cycle' : 'drive';
        if (when && by === 'ride' && !when.depart) this.said = `Leaving at ${app.journey.depart}.`;
        const bare = t.replace(/^(?:(?:is|are) there (?:a |any )?)(?=trains?|bus|way|route|road)/, '').replace(/^by (?:car|train|bus|tram|rail|bike|bicycle|foot) /, '').replace(/ (?:->|→|–|—|-) /g, ' to ').replace(/\b(get|go|come|drive|walk|travel) there\b/, '$1 to there').replace(/,? (?:by (?:car|train|bus|tram|rail|coach|bike|bicycle|foot|public transport)|on foot|by road|with (?:the|a) (?:car|train|bus|bike))\b/g, '').trim();
        const go = (a, b, crow) => () => { if (a.at[0] === b.at[0] && a.at[1] === b.at[1]) throw new Error(`Both are ${a.name}`); return by === 'ride' ? this.ride(a, b, when || {}) : by === 'drive' ? this.drive(a, b, crow) : this[by](a, b); };
        const timed = (doing) => { if (when && by !== 'ride') this.said = `${this.said ? `${this.said} ` : ''}The hour makes no difference here.`; return doing; };
        const T = '(\\d+(?:\\.\\d+)?) ?(minutes?|mins?|hours?|h)', span60 = (n, u) => Math.round(Number(n) * (/^h/.test(u) ? 60 : 1));
        const CAN = '(?:how far|where|what|which (?:towns|places)|how many (?:towns|places)) (?:can|could|do|does) (?:i|we|you|one) (?:get|go|come|drive|travel|reach|walk|be|cycle|make it)(?: to)?', from = '(?:from|starting (?:from|in|at)|of) ';
        let reach = null;
        const r1 = new RegExp(`^${CAN}(?: ${from}(.+?))? (?:in|within|with) ${T}(?: ${from}(.+))?$`).exec(bare), r2 = new RegExp(`^(?:show(?: me)? )?(?:everything |all |what is |towns |places )?(?:with)?in ${T} (?:drive |ride |by car )?${from}(.+)$`).exec(bare), r3 = new RegExp(`^(?:show(?: me)? |drive |driving )?${T} (?:drive |ride )?(?:around|from) (.+)$`).exec(bare);
        if (r1) reach = [r1[1] || r1[4] || 'it', r1[2], r1[3]]; else if (r2) reach = [r2[3], r2[1], r2[2]]; else if (r3) reach = [r3[3], r3[1], r3[2]];
        if (reach) {
            if (by === 'walk' || by === 'cycle') throw new Error('How far one comes is known by car and by train; say “by train” or nothing');
            const mins = span60(reach[1], reach[2]), a = this.place(reach[0]);
            if (!(mins >= 4 && mins <= 600)) throw new Error('From 4 minutes to 10 hours can be shown');
            return () => this.reach(a, mins, by);
        }
        const LEAD = "(?:(?:show(?: me)?|find|give me|get|plan|what is|i (?:am|want) (?:to go|going)|go(?:ing)?|travel|drive|driving|walk|walking|hike|cycle|bike|take me|how (?:do|can|would) (?:i|we|you|one) (?:get|go|come|drive|walk|travel)|how to (?:get|go)|take the (?:train|bus|tram)|(?:the )?(?:next )?(?:trains?|bus(?:es)?)) )*", WAY = '(?:(?:the |a )?(?:quickest |fastest |best |shortest )?(?:route|way|directions?|road|path|trip|journey|walk|drive|ride)(?: goes)? )?';
        const start = (word) => { if (word) return this.place(word); if (this.topic) { this.said = `From ${this.topic.name}.`; return this.topic; } throw new Error('From where? Say “from … to …”'); };
        const far = /^how (?:far|long|much time)\b|\bdistance\b/.test(bare);
        if (/\bshortest\b/.test(bare)) this.said = 'The quickest is taken.';
        if ((m = /^(?:how far(?: apart| away| off)? (?:is|are) (?:it )?|(?:what is |how (?:big|long|far) is )?(?:the )?distance |how (?:long|much time) (?:is it|does it take|would it take|will it take|to (?:drive|walk|go)|is the (?:drive|walk|trip|ride|journey|way))?(?: to (?:drive|walk|get|go|travel|cycle))? ?)(.+)$/.exec(bare))) {
            const w = m[1].replace(/^(?:from|between) /, '');
            if (/ (?:and|from|to) /.test(` ${w} `) || /^to /.test(w)) {
                if (/^to /.test(w)) { const f = / from /.test(w) ? w.slice(3).split(' from ') : [w.slice(3)]; const b = this.place(f[0]), a = start(f[1]); return timed(go(a, b, true)); }
                const pair = / to /.test(w) ? this.two(w) : / from /.test(w) ? this.two(w, ' from ').reverse() : this.two(w, ' and ');
                return timed(go(pair[0], pair[1], true));
            }
            if (/^how far/.test(bare)) { const b = this.place(w), a = start(); return timed(go(a, b, true)); }
        }
        // A round through several, or a way by others.
        if ((m = /^(?:(?:show(?: me)? |find |plan )?(?:the |a )?(?:best |quickest |shortest )?(?:round(?: trip)?|tour|order|loop) (?:through|to|for|of|by|over) |visit |i (?:want|have) to visit )(.+?)(?: (?:starting )?from (.+))?$/.exec(bare))) {
            const list = m[1].split(/,? and |, ?/).map((w) => this.place(w)); if (m[2]) list.unshift(this.place(m[2]));
            if (list.length < 3) throw new Error('Name three places or more: “visit A, B and C”');
            if (by !== 'drive') throw new Error('A round goes by car');
            return timed(() => this.stops(list, 'first'));
        }
        if ((m = new RegExp(`^${LEAD}${WAY}(?:from )?(.+?) to (.+?) (?:via|by way of|through|over|passing) (.+)$`).exec(bare))) { const a = this.place(m[1]), b = this.place(m[2]), via = m[3].split(/,? and |, ?/).map((w) => this.place(w)); if (by !== 'drive') throw new Error('A way by other places goes by car'); return timed(() => this.stops([a, ...via, b], 'last')); }
        if (!/ from | to .* to /.test(bare) && (m = new RegExp(`^${LEAD}${WAY}to (.+)$`).exec(bare)) && !/^(?:show(?: me)?|find|give me|go|take me) to /.test(bare)) { const b = this.place(m[1]), a = start(); return timed(go(a, b)); }
        if ((m = /^from (.+)$/.exec(bare)) && !/ to /.test(bare)) throw new Error(`From ${this.place(m[1]).name} to where?`);
        if ((m = new RegExp(`^${LEAD}${WAY}to (.+?) from (.+)$`).exec(bare))) { const b = this.place(m[1]), a = this.place(m[2]); return timed(go(a, b, far)); }
        if ((m = new RegExp(`^${LEAD}${WAY}(?:from )?(.+ to .+)$`).exec(bare)) && !/^(?:go|take me|drive|walk|directions?|nearest|closest|what|which|how|who|is|close|near) /.test(m[1]) && !/^(?:the )?(?:nearest|closest) /.test(m[1])) { const [a, b] = this.two(m[1]); return timed(go(a, b, far)); }
        if (when) return null;

        // ---- facts ----
        if (is('(?:what|which|where)(?: town| city)? is the (?:capital|seat)(?: (?:city|town))?(?: of (.+))?|(?:the )?(?:capital|seat) of (.+)')) {
            const word = m[1] || m[2], p = word && word !== app.country.toLowerCase() ? this.place(word) : null, seat = p && p.item && p.item.layer.columns.some((c) => c.name === 'seat') && p.item.layer.get(p.index, 'seat');
            const towns = this.layerOf('towns'), first = !p && towns && towns.layer.columns.some((c) => c.name === 'capital') ? Array.from(towns.layer.column('capital')).findIndex((v) => v === true || v === 'yes') : -1;
            if (first >= 0) { const town = { item: towns, index: first, name: app.namesOf(towns)[first], at: towns.layer.labelPoint(first) }; return async () => { this.found(town); return `${town.name} is the capital`; }; }
            if (!seat) throw new Error('Nothing here says which town is the capital; ask for the biggest town');
            const town = this.place(seat.toLowerCase()); return async () => { this.found(town); return `${seat} is the seat of ${p.name}`; };
        }
        if (is('is (.+?) (bigger|larger|smaller|longer|shorter|higher|lower) than (.+)')) {
            const a = this.place(m[1]), b = this.place(m[3]), how = m[2], low = /smaller|shorter|lower/.test(how), of = (p) => { const { long, area } = p.item ? this.size(p) : {}; return /higher|lower/.test(how) ? ['height', this.tall(p) ?? this.height(p.at), (v) => `${count(v)} m`] : long ? ['line', long, metres] : area ? ['area', area, squares] : ['people', p.item ? this.people(p.item, p.index) : null, (v) => `${count(v)} people`]; };
            const x = of(a), y = of(b); if (x[0] !== y[0] || typeof x[1] !== 'number' || typeof y[1] !== 'number') throw new Error(`${a.name} and ${b.name} cannot be compared in that`);
            return async () => { this.topic = a; return `${(low ? x[1] < y[1] : x[1] > y[1]) ? 'Yes' : 'No'}: ${a.name} ${x[2](x[1])}, ${b.name} ${y[2](y[1])}`; };
        }
        if (is(`(?:(?:where|what) is |show(?: me)? )?(?:the )?${app.country.toLowerCase()}`) && app.items.some((i) => i.made)) return async () => { app.zoomTo(...app.items.filter((i) => i.made)); return `${app.country} is made up: a country drawn by the program`; };
        if (is('(?:what|where|which) is the (highest|lowest) (?:point|mountain|peak|hill|summit|place|spot)(?: .*)?|(?:show(?: me)? |find |go to )?(?:the )?(highest|lowest) (?:point|mountain|peak|hill|summit|place|spot)|(?:what is )?the (?:highest )?(?:mountain|summit|peak)')) {
            const item = app.fly.heights, low = (m[1] || m[2]) === 'lowest', peaks = low ? null : this.layerOf('peaks');
            if (peaks && peaks.layer) { const p = this.most('highest', 'peaks'); return async () => { this.found(p); return this.about(p); }; }
            if (!item) throw new Error('That needs heights: open a GeoTIFF of elevations');
            return async () => {
                const { raster } = item, z = raster.band(0); let k = -1;
                for (let i = 0; i < z.length; i++) if (Number.isFinite(z[i]) && (k < 0 || (low ? z[i] < z[k] : z[i] > z[k]))) k = i;
                const own = raster.place((k % raster.width) + 0.5, Math.floor(k / raster.width) + 0.5), at = raster.crs === 4326 ? own : bro.geo.transform(own, 4326, raster.crs), region = this.region(at);
                this.found({ at, name: `the ${low ? 'lowest' : 'highest'} point` });
                return `The ${low ? 'lowest' : 'highest'} point is ${count(z[k])} m${region ? `, in ${region}` : ''}`;
            };
        }
        if ((m = /^(?:(?:what|where|which)(?: is| are|'s)? |show(?: me)? |find |go to |zoom to )?(?:the )?(biggest|largest|smallest|longest|shortest|highest|lowest) ([\p{L} -]+?)(?: (?:here|on (?:the|this) map|in (?:the country|this country|all)|there is))?$/u.exec(bare))) {
            const p = this.most(m[1], m[2]);
            return async () => { this.found(p); return this.about(p); };
        }
        if ((m = /^(?:(?:what|where|which)(?: is| are)? |show(?: me)? |find |go to )?(?:the )?(?:nearest|closest|next) ([\p{L} -]+?)(?: (?:to|from|of|near|by) (.+))?$/u.exec(bare)) || (m = /^(?:what|which) ([\p{L}]+) is (?:the )?(?:nearest|closest)(?: to (.+))?$/u.exec(bare))) {
            const item = this.layerOf(m[1]), from1 = m[2] ? this.place(m[2]) : this.topic || this.place('here');
            if (!item || !item.layer || item.layer.crs !== 4326) throw new Error(`No layer of ${m[1]} is on this map`);
            const list = app.namesOf(item), [near] = bro.geo.nearest(item.layer, from1.at, { count: 40 }).filter((n) => n.distance > 0 && list[n.index] !== from1.name && (list[n.index] || !list.some(Boolean)));
            if (!near) throw new Error(`There is none but ${from1.name}`);
            return async () => { const p = { item, index: near.index, name: list[near.index] || item.name, at: item.layer.labelPoint(near.index) }; this.found(p); return `${p.name}, ${metres(near.distance)} from ${from1.name}`; };
        }
        if (is('(?:which|what) (?:shire|region|county|province|state|district) is (.+?)(?: in)?|in (?:which|what) (?:shire|region|county|province|state|district) is (.+)')) { const p = this.place(m[1] || m[2]), region = this.region(p.at); if (!region) throw new Error(`${p.name} lies in none that is on the map`); return async () => { this.topic = p; return `${p.name} is in ${region}`; }; }
        if (is('(?:which|what) (?:towns|cities|places) (?:are|lie|do you have)(?: there)? in (.+)|(?:list )?(?:the )?(?:towns|cities|places) in (.+)|how many (towns|cities|places) (?:are |lie )?(?:there )?in (.+)')) {
            const p = this.place(m[1] || m[2] || m[4]), n = this.townsIn(p); if (!n) throw new Error(`${p.name} is no area with towns in it`);
            const list = n.which.map((i) => [app.namesOf(n.item)[i], this.people(n.item, i) || 0]).sort((a, b) => b[1] - a[1]).map(([name]) => name);
            return async () => { this.found(p); return `${list.length} in ${p.name}: ${some(list)}`; };
        }
        if (is('how many ([a-z -]+?)(?: (?:are|is) (?:there|here|on (?:the|this) map).*| does .+ have)?') && !/^people/.test(m[1])) { const item = this.layerOf(m[1]); if (!item || !item.layer) throw new Error(`No layer of ${m[1]} is on this map`); const n = new Set(app.namesOf(item).filter(Boolean)).size || item.layer.length; return async () => `${count(n)} ${m[1]}`; }
        t = t.replace(/^(how many people live) (?=there$|here$)/, '$1 in ');
        if (is('how many people (?:live |are )?(?:there )?(?:in|on) (.+?)(?: have)?|how many (?:people|inhabitants) (?:does|has) (.+?)(?: have)?|(?:what is )?the population (?:of|in) (.+)|population (?:of|in) (.+)')) {
            const all = /^(?:here|the country|all|total|the map|this country|(?:the )?whole country)$/, word = [m[1], m[2], m[3], m[4]].find(Boolean), towns = this.layerOf('towns');
            if (!towns) throw new Error('Nothing here says how many people live anywhere');
            const add = (list) => list.reduce((s, i) => s + (this.people(towns, i) || 0), 0);
            if (all.test(word) || word === app.country.toLowerCase()) return async () => `${count(add(app.namesOf(towns).map((_, i) => i)))} in all the towns on the map`;
            const p = this.place(word), own = this.people(p.item || towns, p.index ?? -1), n = own === null || own === undefined ? this.townsIn(p) : null;
            if (n) return async () => { this.found(p); return `${count(add(n.which))} in the towns of ${p.name}`; };
            if (own === null || own === undefined) throw new Error(`Nothing says how many people live in ${p.name}`);
            return async () => { this.found(p); return `${count(own)} people live in ${p.name}`; };
        }
        if (is('how (?:high|low)(?: up)? is (.+)|(?:what is )?(?:the )?(?:height|altitude|elevation) of (.+)')) { const p = this.place(m[1] || m[2]), v = this.tall(p) ?? this.height(p.at); if (v === null) throw new Error('Nothing here says how high it is there'); return async () => { this.found(p); return `${p.name} is ${count(v)} m above the sea`; }; }
        if (is('how (long|big|large|wide) is (.+)|(?:what is )?the (length|size|area) of (.+)')) {
            const p = this.place(m[2] || m[4]), { long, area } = p.item ? this.size(p) : {}, people = p.item ? this.people(p.item, p.index) : null;
            if (m[1] === 'wide' || (m[1] === 'long' && !long)) throw new Error(`Nothing says how ${m[1]} ${p.name} is`);
            if (!long && !area && people === null) throw new Error(`Nothing says how large ${p.name} is`);
            return async () => { this.found(p); return this.about(p); };
        }
        if (is('where(?: is|\'s| are| can i find| do i find) (.+)')) {
            const p = this.place(m[1]), towns = this.layerOf('towns'), region = p.item && p.item.as === 'region' ? '' : this.region(p.at);
            const [big] = towns ? app.namesOf(towns).map((name, index) => ({ name, index, people: this.people(towns, index) || 0 })).filter((q) => q.name && q.name !== p.name).sort((a, b) => b.people - a.people) : [], at = big && big.people && towns.layer.labelPoint(big.index);
            return async () => { this.found(p); return `${p.name}${region ? ` is in ${region}` : ''}${at ? `${region ? ', ' : ' is '}${metres(bro.geo.distance(at, p.at))} ${WINDS[Math.round((((bro.geo.bearing(at, p.at) % 360) + 360) % 360) / 45) % 8]} of ${big.name}` : ''}`; };
        }
        // A name with words about it.
        if (is('(?:go to|show(?: me)?|find|take me to|zoom (?:in )?(?:to|on)|look (?:at|for)|search(?: for)?|see|open|center on|centre on|what is|who is|what about|tell me about|about|info(?:rmation)? (?:on|about)|is there (?:a )?(?:place |town )?(?:called )?)? ?(.+)')) {
            const led = t !== m[1];
            if (!led && !/^(?:the |lake |river |town |city )/.test(t) && (t.split(' ').length > 3 || / /.test(t) && /\b(?:it|this|that|them|is|are|a|an|my|me|you|make|do|does|change|delete|add|put|turn|use|why|who|how|when)\b/.test(t))) return null;
            const layer = led || / layer$/.test(t) || KINDS.some(([, re]) => re.test(t)) ? this.layerOf(m[1]) : null;
            if (layer) return async () => { seen([layer], true); app.zoomTo(layer); return `${layer.name} shown`; };
            const p = this.place(m[1]);
            return async () => { this.found(p); return this.about(p); };
        }
        return null;
    }
}
