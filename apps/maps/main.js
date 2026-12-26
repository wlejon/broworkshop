// main.js: the map, its layers and what is done with them. bro.geo reads, measures,
// draws and prints; without a file there is a country made in code (country/).

import { clear, h, ids, rowKeys } from '/lib/kit/dom.js';
import { menu } from '/lib/kit/float.js';
import { prefStore } from '/lib/kit/prefs.js';
import { recentFiles } from '/lib/kit/start.js';
import { housesOf } from './country/buildings.js';
import { COUNTRY, SEA, SHEET } from './country/country.js';
import { country } from './country/kept.js';
import { FILTER, openAddress, openFile } from './files.js';
import { Fly } from './fly.js';
import { Journey } from './journey.js';
import { LayerList } from './layers.js';
import { isMap, readMap, written } from './mapfile.js';
import { offerNames } from '/lib/kit/names.js';
import { Pins } from './pins.js';
import { Printer } from './print.js';
import { Route } from './route.js';
import { COLOURS, entryOf } from './styles.js';
import { Look, Measure, metres } from './tools.js';
import { Wishes } from './wishes.js';

const fs = require('fs'), path = require('path');
const settled = () => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(() => r())); });
const meet = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

class App {
    constructor() {
        this.el = ids('side', 'open', 'save', 'more', 'address-form', 'url', 'layers', 'stage', 'map', 'over', 'marks', 'land', 'tools', 'terrain', 'print', 'find', 'pins', 'measure', 'route', 'journey', 'fly', 'card', 'scale', 'where', 'note', 'printer');
        this.prefs = prefStore('maps.v1', { paper: 'A4' });
        this.recent = recentFiles('maps');
        this.file = null;         // the .map it is kept as
        this.country = COUNTRY;
        this.items = [];          // the lowest first
        this.extra = new Map();   // what the tools draw
        this.count = 0;
        this.view = bro.geo.view(this.el.map, { bounds: SHEET, padding: 0, maxZoom: 20, background: SEA, onchange: () => { if (this.tool) this.moved(); },onerror: (e) => this.note(`A tile could not be read: ${e.message}`, 'bad') });
        this.list = new LayerList(this, this.el.layers);
        this.look = new Look(this);
        this.pins = new Pins(this);
        this.measure = new Measure(this);
        this.route = new Route(this);
        this.journey = new Journey(this);
        this.fly = new Fly(this);
        this.wishes = new Wishes(this);
        this.houses = null;       // of the made-up country: a function from a box to a layer
        this.printer = new Printer(this);
        this.tool = this.look;
        this.wire();
        this.resized();
        this.view.fitBounds(SHEET, { padding: 0 });
    }

    async start() {
        const given = (bro.app.argv || []).filter((a) => a && !a.startsWith('-')).map((a) => path.resolve(bro.app.cwd || '.', a));
        if (given.length) await this.openFiles(given);
        if (!this.items.length) await this.make();
    }

    // ---- layers ------------------------------------------------------------------------

    get background() { return this.items.some((i) => i.made) ? SEA : '#f1f0ec'; }

    add(spec) {
        const n = this.count++;
        const item = { color: COLOURS[n % COLOURS.length], ...spec, id: `l${n}`, look: { visible: true, opacity: 1, width: 1, ...spec.look } };
        this.items.push(item);
        return item;
    }
    remove(item) {
        this.items = this.items.filter((i) => i !== item);
        this.refresh();
        if (item.tiles) item.tiles.close();
        this.list.render();
        if (this.tool === this.look) this.look.show([]);
        if (this.tool === this.pins) this.pins.escape();
        if (this.tool === this.route && this.route.item === item) this.route.escape();
        this.again();
    }
    /** The tools that go by layers look at them anew. */
    again() {
        if (this.tool === this.route || this.tool === this.journey) this.tool.start();
    }
    restyle(item, patch) {
        Object.assign(item.look, patch);
        item.entry = null;
        this.refresh();
    }
    setExtra(who, entries) {
        if (!entries.length && !(this.extra.get(who) || []).length) return;
        this.extra.set(who, entries);
        this.refresh();
    }
    refresh() {
        this.view.background = this.background;
        for (const i of this.items) i.entry = i.entry || entryOf(i);
        this.view.layers = [...this.items.flatMap((i) => (i.key === 'roads' && i.look.visible !== false ? [...(this.extra.get('houses') || []), i.entry] : [i.entry])), ...(this.extra.get('route') || []), ...(this.extra.get('journey') || []), ...(this.extra.get('look') || [])];
    }

    boundsOf(item) {
        if (item.layer) return item.layer.bounds;
        if (item.tiles) return item.tiles.bounds;
        return bro.geo.warp(item.raster, { crs: 4326, width: 2, height: 2 }).bounds;
    }
    zoomTo(...items) {
        const all = items.map((i) => this.boundsOf(i)).filter(Boolean);
        if (!all.length) return;
        const b = [0, 1, 2, 3].map((k) => (k < 2 ? Math.min : Math.max)(...all.map((x) => x[k])));
        if (this.fly.on) this.fly.close();
        if (b[2] - b[0] < 1e-4 && b[3] - b[1] < 1e-4) this.view.setView({ center: [b[0], b[1]], zoom: 15 }, { animate: true });
        else this.view.fitBounds(b, { padding: 50, animate: true });
    }

    // ---- where layers come from ------------------------------------------------------------

    /** The made-up country; `looks` of the layers it is to have, when it is of a map that was kept. */
    async make(looks = null) {
        const turn = this.making = (this.making || 0) + 1;
        this.note(`Making ${COUNTRY}…`, 'stay');
        await settled();
        for await (const part of country()) {
            if (turn !== this.making) return;
            const { id, name, as, layer, raster } = part;
            if (looks && !looks[id]) continue;
            this.add({ made: true, key: id, name, as: raster ? 'raster' : as, layer, raster, look: looks ? looks[id] : raster ? { ramp: 'Relief', shade: true } : {} });
            this.refresh();
            this.list.render();
            this.again();
        }
        const made = (key) => (this.items.find((i) => i.made && i.key === key) || {});
        if (made('roads').layer && made('places').layer) this.houses = housesOf({ roads: made('roads').layer, places: made('places').layer, heights: made('heights').raster });
        this.note(looks ? '' : `${COUNTRY} is made up. Open a file, or drop one here, for a map of your own.`);
    }
    /** Back to the made-up country alone. */
    async example() {
        this.empty();
        this.view.fitBounds(SHEET, { padding: 0 });
        await this.make();
    }
    empty() {
        this.use('look');
        for (const i of this.items) if (i.tiles) i.tiles.close();
        this.making = (this.making || 0) + 1;
        this.items = [];
        this.file = this.houses = null;
        this.refresh();
        this.list.render();
    }

    // ---- the map as a file -------------------------------------------------------------------

    async save(file = this.file) {
        if (!file) [file] = [].concat(await showSaveFileDialogAsync('Map|map', `${this.title.replace(/[\\/:*?"<>|]/g, ' ')}.map`) || []);
        if (!file) return null;
        const left = [];
        try {
            fs.writeFileSync(file, written(this, file, left));
        } catch (e) {
            this.note(`It could not be saved: ${e.message}`, 'bad');
            return null;
        }
        this.file = file;
        this.recent.add(file);
        this.note(left.length ? `Saved, but without what came from an address: ${left.join(', ')}` : `Saved ${path.basename(file)}`, left.length ? 'bad' : '');
        return file;
    }
    async openMap(file) {
        this.note(`Reading ${path.basename(file)}…`, 'stay');
        await settled();
        const { view, country, specs, missing } = await readMap(file);
        this.empty();
        if (country) await this.make(country);
        for (const s of specs) this.add(s);
        this.refresh();
        this.list.render();
        this.view.setView(view);
        this.file = file;
        this.recent.add(file);
        this.note(missing.length ? `Not found: ${missing.join(', ')}` : path.basename(file), missing.length ? 'bad' : '');
        return this.items;
    }
    /** What the map is called: its file, or its topmost layer from one. */
    get title() {
        if (this.file) return path.basename(this.file, path.extname(this.file));
        const own = [...this.items].reverse().find((i) => !i.made && !i.kept);
        return own ? own.name : this.items.some((i) => i.made) ? COUNTRY : 'Map';
    }
    /** What a tool drew, as a layer. */
    keep(spec) {
        const item = this.add({ ...spec, kept: true });
        this.refresh();
        this.list.open = item;
        this.list.render();
        this.note(`${item.name} is a layer now.`);
        return item;
    }

    async openFiles(files) {
        const map = files.find(isMap);
        if (map) {
            try {
                return await this.openMap(map);
            } catch (e) {
                this.note(`${path.basename(map)} could not be opened: ${e.message}`, 'bad');
                return [];
            }
        }
        const fresh = [];
        for (const file of files) {
            this.note(`Reading ${path.basename(file)}…`, 'stay');
            await settled();
            try {
                fresh.push(...(await openFile(file)).map((s, part) => ({ ...s, source: { file: path.resolve(file), part } })));
                this.recent.add(file);
            } catch (e) {
                this.note(`${path.basename(file)} could not be opened: ${e.message}`, 'bad');
                if (files.length === 1) return [];
            }
        }
        return this.take(fresh);
    }
    async openAddress(url) {
        this.note('Fetching…', 'stay');
        try {
            const fresh = await openAddress(url);
            this.el.addressForm.hidden = true;
            return this.take(fresh);
        } catch (e) {
            this.note(`It could not be opened: ${e.message}`, 'bad');
            return [];
        }
    }

    take(specs) {
        if (!specs.length) return [];
        const items = specs.map((s) => this.add(s));
        // The made-up country goes, unless what came lies on it.
        const boxes = items.map((i) => this.boundsOf(i)).filter(Boolean);
        if (!boxes.some((b) => meet(b, SHEET) && b[2] - b[0] < 30)) {
            this.making = (this.making || 0) + 1;
            this.items = this.items.filter((i) => !i.made);
        }
        this.refresh();
        this.list.render();
        this.again();
        if (this.tool === this.look) this.look.show([]);
        this.zoomTo(...items);
        this.note(items.length === 1 ? items[0].name : `${items.length} layers`);
        return items;
    }

    // ---- the page -------------------------------------------------------------------------------

    /** `kind` is 'bad', 'said' for an answer, or 'stay' for what is under way. */
    note(text, kind) {
        const { note } = this.el;
        clearTimeout(this.hush);
        note.textContent = text;
        note.hidden = !text;
        note.className = kind === 'bad' ? 'bad' : '';
        if (text && kind !== 'stay') this.hush = setTimeout(() => { note.hidden = true; }, { bad: 9000, said: 20000 }[kind] || 6000);
    }

    /** All of these places in view, if they are not already. */
    show(places) {
        const b = this.view.bounds, w = (b[2] - b[0]) * 0.04, tall = (b[3] - b[1]) * 0.06;
        if (places.every((p) => p[0] > b[0] + w && p[0] < b[2] - w && p[1] > b[1] + tall && p[1] < b[3] - tall)) return;
        const x = places.map((p) => p[0]), y = places.map((p) => p[1]), box = [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
        if (places.length === 1) this.view.setView({ center: places[0] }, { animate: true });
        else this.view.fitBounds(box, { padding: 110, animate: true });
    }

    use(name) {
        const tool = this[name];
        if (this.fly.on) this.fly.close();
        if (tool !== this.tool) {
            this.tool.stop();
            this.tool = tool;
            for (const b of this.el.tools.querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === name);
            this.el.stage.classList.toggle('pointing', tool !== this.look);
            if (tool.start) tool.start();
        }
    }

    resized() {
        const { over, stage } = this.el, r = globalThis.devicePixelRatio || 1;
        this.view.resize();
        stage.classList.toggle('narrow', stage.clientWidth < 600);
        over.width = Math.round(stage.clientWidth * r);
        over.height = Math.round(stage.clientHeight * r);
        this.moved();
    }
    // The made-up country's houses about the view, once they are large enough to be seen.
    showHouses() {
        const near = this.houses && this.view.zoom >= 14.6 && this.items.some((i) => i.key === 'roads'), b = this.view.bounds, k = 0.03;
        const box = near ? [Math.floor(b[0] / k) * k, Math.floor(b[1] / k) * k, Math.ceil(b[2] / k) * k, Math.ceil(b[3] / k) * k] : null, key = String(box);
        if (key === this.housed) return;
        this.housed = key;
        const layer = box && this.houses(box);
        this.setExtra('houses', layer ? [{ layer, rules: [{ fill: '#cdbfb2' }, { stroke: '#ab9c8e', width: 0.6, minZoom: 15 }] }] : []);
    }
    moved() {
        this.showHouses();
        this.drawOver();
        this.pins.moved();
        this.route.moved();
        this.journey.moved();
        const { scale } = this.el, one = 40075016.7 * Math.cos(this.view.center[1] * Math.PI / 180) / (256 * 2 ** this.view.zoom);
        const most = one * 120, power = 10 ** Math.floor(Math.log10(most)), long = [5, 2, 1].find((k) => k * power <= most) * power;
        scale.querySelector('span').style.width = `${Math.round(long / one)}px`;
        scale.querySelector('b').textContent = metres(long).replace(/\.0+ /, ' ');
        if (!this.el.card.hidden && this.at !== `${this.view.center}|${this.view.zoom}`) this.el.card.hidden = true;
        this.at = `${this.view.center}|${this.view.zoom}`;
    }
    drawOver() {
        const { over } = this.el, r = globalThis.devicePixelRatio || 1, ctx = over.getContext('2d');
        ctx.setTransform(r, 0, 0, r, 0, 0);
        ctx.clearRect(0, 0, over.width, over.height);
        if (this.tool === this.measure) this.measure.draw(ctx);
    }
    point([lon, lat]) {
        const say = (v, a, b) => `${Math.abs(v).toFixed(this.view.zoom > 12 ? 5 : 3)}° ${v < 0 ? b : a}`, item = this.fly.heights;
        const up = item && item.raster.at(bro.geo.transform([lon, lat], item.raster.crs) || [NaN, NaN]);
        this.el.where.textContent = `${say(lat, 'N', 'S')}  ${say(lon, 'E', 'W')}${typeof up === 'number' ? `  ·  ${Math.round(up).toLocaleString('en-US')} m` : ''}`;
    }

    // ---- finding a place --------------------------------------------------------------------------

    /** What the things of a layer are called, '' for those without a name. */
    namesOf(item) {
        if (!item.names) {
            const c = item.layer && item.layer.columns.find((x) => /^name$/i.test(x.name));
            item.names = c ? Array.from(item.layer.column(c.name), (v) => (v === null ? '' : String(v))) : [];
        }
        return item.names;
    }
    /** Does what was typed in the Find box and is no name, and says so. */
    async heed(words) {
        const { find } = this.el, before = this.el.note.textContent;
        try {
            const said = await this.wishes.take(words);
            if (find.value === words) find.value = '';
            find.blur();
            // What the tool or the file dialog has said itself stays.
            if (said) this.note(said, 'said');
            else if (this.el.note.textContent === before) this.note('');
            return said;
        } catch (e) {
            this.note(e.message, 'bad');
            find.focus();
            find.select();
            return null;
        }
    }
    search(words) {
        const want = words.trim().toLowerCase(), first = [], later = [];
        if (!want) return [];
        for (const item of [...this.items].reverse()) {
            if (!item.layer) continue;
            const names = this.namesOf(item), said = new Set();
            for (let i = 0; i < names.length && first.length < 8; i++) {
                const name = names[i], at = name.toLowerCase().indexOf(want);
                if (at < 0 || said.has(name)) continue;
                said.add(name);
                (at === 0 ? first : later).push({ item, index: i, name, kind: item.name });
            }
        }
        return [...first, ...later].slice(0, 8);
    }
    goTo({ item, index, name }) {
        // A road or a river is often in pieces: all of them.
        const line = /Line/.test(item.layer.type(index) || ''), which = line ? item.names.flatMap((n, i) => (n === name ? [i] : [])) : [index];
        const found = item.layer.take(which), b = found.bounds, centre = item.layer.labelPoint(index);
        if (!b) return;
        this.use('look');
        if (b[2] - b[0] > 0.002 || b[3] - b[1] > 0.002) this.view.fitBounds(b, { padding: 90, animate: true });
        else this.view.setView({ center: centre, zoom: Math.max(this.view.zoom, 12) }, { animate: true });
        this.setExtra('look', [{ layer: found, stroke: '#d8432b', width: 3, radius: 9 }]);
        this.el.find.value = name;
        this.el.find.blur();
    }

    // ---- hands on it ---------------------------------------------------------------------------------

    async choose() {
        const files = await showOpenFileDialogAsync(FILTER, true);
        if (files && files.length) await this.openFiles(files);
    }
    more() {
        const { recent, el } = this, files = recent.files;
        menu(el.more, [
            { title: 'From an address…', run: () => { el.addressForm.hidden = false; el.url.focus(); } },
            { title: 'Save as…', run: () => this.save(null) },
            ...(this.items.every((i) => i.made) ? [] : [{ title: `${COUNTRY}, the example`, run: () => this.example() }]),
            ...(files.length ? [null, ...files.map((f) => ({ title: path.basename(f), run: () => this.openFiles([f]) }))] : []),
        ]);
    }

    wire() {
        const { el } = this;
        const place = (e) => {
            const r = el.map.getBoundingClientRect();
            return [e.clientX - r.left, e.clientY - r.top];
        };
        let down = null;
        el.map.addEventListener('pointerdown', (e) => { down = e.button === 0 ? place(e) : null; });
        el.map.addEventListener('pointerup', (e) => {
            const at = place(e), was = down;
            down = null;
            if (was && Math.hypot(at[0] - was[0], at[1] - was[1]) < 4) this.tool.click(this.view.unproject(at), at);
        });
        el.map.addEventListener('pointermove', (e) => {
            const p = this.view.unproject(place(e));
            this.point(p);
            if (this.tool.move) this.tool.move(p);
        });
        // While places are set, two quick clicks are two places.
        el.stage.addEventListener('dblclick', (e) => { if (e.target === el.map && this.tool !== this.look) e.stopPropagation(); }, true);

        el.open.addEventListener('click', () => this.choose());
        el.save.addEventListener('click', () => this.save());
        el.more.addEventListener('click', () => this.more());
        el.addressForm.addEventListener('submit', (e) => {
            e.preventDefault();
            if (el.url.value.trim()) this.openAddress(el.url.value.trim());
        });
        for (const b of el.tools.querySelectorAll('[data-tool]')) b.addEventListener('click', () => this.use(b.dataset.tool));
        el.terrain.addEventListener('click', () => this.fly.toggle());
        el.print.addEventListener('click', () => this.printer.toggle());
        el.find.parentNode.append(offerNames(el.find, {
            find: (text) => this.search(text), take: (f) => { this.wishes.topic = { ...f, at: f.item.layer.labelPoint(f.index) }; this.note(''); this.goTo(f); },
            none: (text) => { if (text) this.heed(text); },
        }));
        rowKeys(el.layers, '.layer > .row');
        rowKeys(el.route, '.step');
        rowKeys(el.journey, '.choice, .leg');
        document.addEventListener('keydown', (e) => this.key(e));
        el.stage.addEventListener('dragover', (e) => { if ([...((e.dataTransfer && e.dataTransfer.types) || [])].includes('Files')) e.preventDefault(); });
        el.stage.addEventListener('drop', (e) => {
            const files = e.dataTransfer ? [...e.dataTransfer.files].map((f) => f.path).filter(Boolean) : [];
            if (!files.length) return;
            e.preventDefault();
            this.openFiles(files);
        });
        new ResizeObserver(() => this.resized()).observe(el.stage);
    }

    key(e) {
        const typing = /^(INPUT|SELECT|TEXTAREA)$/.test((document.activeElement || {}).tagName || ''), key = e.key.toLowerCase();
        const does = (f) => { e.preventDefault(); f(); };
        if (e.ctrlKey || e.metaKey) {
            if (key === 'o') does(() => this.choose());
            else if (key === 's') does(() => this.save(e.shiftKey ? null : this.file));
            else if (key === 'p') does(() => this.printer.toggle());
            else if (key === 'f') does(() => { this.el.find.focus(); this.el.find.select(); });
            return;
        }
        if (key === 'escape') {
            if (typing) document.activeElement.blur();
            else if (this.fly.flight) this.fly.stopFlight();
            else if (this.fly.on) this.fly.close();
            else this.tool.escape();
            return;
        }
        if (typing) return;
        if (key === 'm') this.use(this.tool === this.measure ? 'look' : 'measure');
        else if (key === 'p') this.use(this.tool === this.pins ? 'look' : 'pins');
        else if (this.tool === this.pins && this.pins.on >= 0 && key === 'delete') this.pins.take();
        else if (key === 'r') this.use(this.tool === this.route ? 'look' : 'route');
        else if (key === 'j') this.use(this.tool === this.journey ? 'look' : 'journey');
        else if (key === 't') this.fly.toggle();
        else if (this.tool === this.measure && key === 'enter') this.measure.end();
        else if (this.tool === this.measure && key === 'backspace') does(() => this.measure.back());
    }
}

export const app = new App();
export const started = app.start();
started.catch((e) => { console.error(e); app.note(e.message, 'bad'); });
