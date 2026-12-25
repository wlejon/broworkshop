// board.js: the map one moves and zooms, the place before its changes on the left of a
// divider, the marks A and B, and the tools that draw changes.

import { clear, h, trackDrag } from '/lib/kit/dom.js';
import { far } from '/lib/place/words.js';
import { isClosed, oneOf, stretch, TAGS } from './changes.js';
import { entryOf, LAND, layersOf } from './looks.js';
import { pinsOf } from './views.js';

const VIEW = { minZoom: 9, maxZoom: 20, padding: 40, background: LAND };
const HINTS = { path: 'Click where the path goes', trees: 'Click along the row', close: 'Click a street', building: 'Click where it is to stand', thing: 'Click where it is to be' };

export class Board {
    constructor(app) {
        this.app = app;
        const { el } = app;
        this.tool = 'look';
        this.draft = [];
        this.cursor = null;
        this.options = { to: 'cars', high: 30, wide: 18, deep: 18, what: 'bench' };
        this.lit = null;               // what a row leads to: { at } or { lines }
        this.split = 0.5;
        this.comparing = false;
        this.view = bro.geo.view(el.map, { ...VIEW, bounds: [0, 0, 1, 1], onchange: () => { if (this.ready) this.moved(); } });
        // The place before is drawn when the map is, on the same frame.
        this.was = bro.geo.view(el.was, { ...VIEW, interactive: false });
        this.was.redraw = () => {};
        this.ready = true;
        this.wire();
        this.resized();
    }

    // ---- what is shown -------------------------------------------------------------------------

    /** The place with a drawing in it, `more` layers over that, and the same before the changes, or null. */
    show(now, before) {
        const all = ({ here, drawing, more = [] }) => [...layersOf(here, drawing), ...more.map((l) => entryOf(l))];
        this.view.layers = all(now);
        this.comparing = !!before;
        this.was.layers = before ? all(before) : [];
        const { el } = this.app;
        el.wasBox.hidden = el.split.hidden = !before;
        if (before) this.was.resize();
        this.divide();
        this.moved();
    }
    fit(box, options) { this.view.fitBounds(box, { padding: 40, ...options }); }
    /** Moves only when something is not in view, or under what lies at the map's edges. */
    include(box) {
        if (!box) return;
        const { stage } = this.app.el, [x0, y1] = this.view.project([box[0], box[1]]), [x1, y0] = this.view.project([box[2], box[3]]);
        if (x0 < 30 || y0 < 70 || x1 > stage.clientWidth - 30 || y1 > stage.clientHeight - 90) this.fit(box, { padding: 100, animate: true });
    }

    divide() {
        const { el } = this.app, x = Math.round(el.stage.clientWidth * this.split);
        el.wasBox.style.width = `${x}px`;
        el.split.style.left = `${x}px`;
    }
    resized() {
        const { el } = this.app, r = globalThis.devicePixelRatio || 1, { clientWidth: w, clientHeight: tall } = el.stage;
        el.was.style.width = `${w}px`;
        el.was.style.height = `${tall}px`;
        this.view.resize();
        this.was.resize();
        el.over.width = Math.round(w * r);
        el.over.height = Math.round(tall * r);
        this.divide();
        this.moved();
    }
    moved() {
        const { app, view } = this, { el, desk } = app;
        if (this.comparing) {
            this.was.setView({ center: view.center, zoom: view.zoom });
            this.was.draw();
        }
        const shown = pinsOf(app.view, app.settings || {}).filter((k) => desk.marks[k]);
        // A pin that is being dragged stays the one it is.
        for (const m of [...el.marks.children]) if (!shown.includes(m.dataset.pin)) m.remove();
        for (const k of shown) {
            const [x, y] = view.project(desk.marks[k]), m = el.marks.querySelector(`[data-pin="${k}"]`) || el.marks.appendChild(this.pin(k));
            m.style.left = `${x}px`;
            m.style.top = `${y}px`;
        }
        const at = `${view.center}|${view.zoom}`;
        if (this.at !== at) el.card.hidden = true;
        this.at = at;
        const one = 40075016.7 * Math.cos(view.center[1] * Math.PI / 180) / (256 * 2 ** view.zoom), most = one * 120, power = 10 ** Math.floor(Math.log10(most)), long = [5, 2, 1].find((k) => k * power <= most) * power;
        el.scale.querySelector('span').style.width = `${Math.round(long / one)}px`;
        el.scale.querySelector('b').textContent = long >= 1000 ? `${long / 1000} km` : `${long} m`;
        this.drawDraft();
    }
    pin(k) {
        const { app } = this, m = h('div.mark', { dataset: { pin: k }, title: `${k === 'a' ? 'From' : 'To'}: drag it` }, k.toUpperCase());
        m.addEventListener('mousedown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const r = app.el.map.getBoundingClientRect();
            let moved = false;
            trackDrag((d) => {
                const at = this.view.unproject([d.clientX - r.left, d.clientY - r.top]), { surface } = app.desk.here;
                if (!surface.within(...surface.xy(at))) return;
                moved = true;
                app.mark(k, at);
            }, () => { if (moved && app.view) app.pin(k, app.desk.marks[k]); });
        });
        return m;
    }
    /** Shows where something is: { at } a place, or { lines } a street, brought into view and rimmed. */
    spot({ at, lines }) {
        this.app.space.close();
        this.lit = { at, lines };
        const points = at ? [at] : lines.flat(), side = (f, k) => f(...points.map((p) => p[k])), box = [side(Math.min, 0), side(Math.min, 1), side(Math.max, 0), side(Math.max, 1)], v = this.view.bounds, m = [0.1 * (v[2] - v[0]), 0.1 * (v[3] - v[1])];
        const within = box[0] > v[0] + m[0] && box[1] > v[1] + m[1] && box[2] < v[2] - m[0] && box[3] < v[3] - m[1];
        if (at) this.view.setView({ center: at, zoom: Math.max(this.view.zoom, 16.5) }, { animate: true });
        else if (!within) this.fit(box, { padding: 90, animate: true });
        this.drawDraft();
    }
    // What a row leads to.
    drawLit(ctx) {
        const { at, lines, closing } = this.lit;
        ctx.lineCap = ctx.lineJoin = 'round';
        const rim = (width, color) => {
            ctx.lineWidth = width;
            ctx.strokeStyle = color;
            ctx.beginPath();
            if (at) { const [x, y] = this.view.project(at); ctx.arc(x, y, 17, 0, Math.PI * 2); }
            else for (const l of lines) l.forEach((p, i) => { const [x, y] = this.view.project(p); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
            ctx.stroke();
        };
        if (at) { rim(6, '#ffffff'); rim(3, '#1f1b17'); }
        else rim(closing ? 9 : 15, closing ? 'rgba(179,64,42,0.55)' : 'rgba(31,27,23,0.28)');
    }
    drawDraft() {
        const { over } = this.app.el, r = globalThis.devicePixelRatio || 1, ctx = over.getContext('2d');
        ctx.setTransform(r, 0, 0, r, 0, 0);
        ctx.clearRect(0, 0, over.width, over.height);
        if (this.lit) this.drawLit(ctx);
        if (!this.draft.length) return;
        const points = [...this.draft, ...(this.cursor ? [this.cursor] : [])].map((p) => this.view.project(p));
        ctx.strokeStyle = this.tool === 'trees' ? '#4f8a3a' : '#b3402a';
        ctx.lineWidth = 3;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#ffffff';
        for (const p of this.draft) {
            const [x, y] = this.view.project(p);
            ctx.beginPath();
            ctx.arc(x, y, 4.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
        }
    }

    // ---- the tools ---------------------------------------------------------------------------------

    use(tool) {
        const { el } = this.app;
        this.tool = tool;
        if (this.lit?.closing) this.lit = null;
        this.draft = [];
        this.cursor = null;
        for (const b of el.tools.querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === tool);
        el.stage.classList.toggle('pointing', tool !== 'look');
        el.card.hidden = true;
        this.renderHint();
        this.drawDraft();
    }
    renderHint() {
        const { hint } = this.app.el, { options, tool } = this;
        clear(hint).hidden = tool === 'look';
        if (tool === 'look') return;
        const pick = (label, key, list) => {
            const s = h('select', { 'aria-label': label }, list.map(([v, words]) => h('option', { value: v }, words)));
            s.value = options[key];
            s.addEventListener('change', () => { options[key] = s.value; });
            return s;
        };
        if (tool === 'close') hint.append(pick('Closed to', 'to', [['cars', 'to cars'], ['all', 'to all']]));
        if (tool === 'thing') hint.append(pick('What', 'what', Object.keys(TAGS).map((k) => [k, oneOf(k)])));
        if (tool === 'building') {
            for (const [key, words, min, max] of [['high', 'High', 3, 300], ['wide', 'Wide', 3, 200], ['deep', 'Deep', 3, 200]]) {
                const size = h('input', { type: 'number', min, max, 'aria-label': `${words}, in metres` });
                size.value = String(options[key]);
                size.addEventListener('input', () => { const v = Number(size.value); if (v >= min && v <= max) options[key] = v; });
                hint.append(h('label', null, words, size));
            }
            hint.append(h('span.quiet', null, 'm'));
        }
        const drawn = this.draft.reduce((m, p, i) => (i ? m + bro.geo.distance(this.draft[i - 1], p) : 0), 0);
        hint.append(drawn ? h('b', null, far(drawn)) : h('span', null, HINTS[tool]));
        if (this.draft.length > 1) hint.append(h('button.main', { title: 'Enter, or click the last point again', onclick: () => this.end() }, 'Done'));
    }

    /** A click on the map with the tool in hand; gives a promise when something comes of it. */
    click(place, pixel) {
        const { app, tool, options } = this;
        if (this.lit) { this.lit = null; this.drawDraft(); }
        if (tool === 'look') return app.clicked(place, pixel);
        if (tool === 'path' || tool === 'trees') {
            const last = this.draft[this.draft.length - 1], [x, y] = last ? this.view.project(last) : [Infinity, 0];
            if (last && Math.hypot(x - pixel[0], y - pixel[1]) < 9) return this.end();
            this.draft.push(place);
            this.renderHint();
            this.drawDraft();
            return null;
        }
        if (tool === 'close') {
            const run = stretch(app.desk.now.streets, place);
            if (!run) return app.note('There is no street within 25 m of there.', 'bad');
            if (isClosed(app.desk.changes, run, options.to)) return app.note(`${run.name || 'This street'} is closed already.`);
            return app.change({ kind: 'close', to: options.to, ...run });
        }
        if (tool === 'building') {
            // Along the street it is beside.
            const { here } = app.desk, near = here.ways.near(...here.surface.xy(place), { within: 200 });
            return app.change({ kind: 'building', at: place, wide: options.wide, deep: options.deep, turn: near ? Math.atan2(near.piece.dx, near.piece.dy) * 180 / Math.PI : 90, high: options.high, name: 'the new building' });
        }
        return app.change({ kind: 'thing', what: options.what, at: place });
    }
    /** Ends the line that is being drawn. */
    end() {
        const { draft: line, tool } = this;
        this.draft = [];
        this.cursor = null;
        this.renderHint();
        this.drawDraft();
        return line.length > 1 ? this.app.change({ kind: tool, line }) : null;
    }
    escape() {
        if (this.draft.length) {
            this.draft = [];
            this.cursor = null;
            this.renderHint();
            this.drawDraft();
        } else if (this.tool !== 'look') this.use('look');
        else {
            this.app.el.card.hidden = true;
            this.lit = null;
            this.drawDraft();
        }
    }

    wire() {
        const { el } = this.app, at = (e) => {
            const r = el.map.getBoundingClientRect();
            return [e.clientX - r.left, e.clientY - r.top];
        };
        let down = null;
        el.map.addEventListener('pointerdown', (e) => { down = e.button === 0 ? at(e) : null; });
        el.map.addEventListener('pointerup', (e) => {
            const p = at(e), was = down;
            down = null;
            if (was && Math.hypot(p[0] - was[0], p[1] - was[1]) < 4) this.click(this.view.unproject(p), p);
        });
        el.map.addEventListener('pointermove', (e) => {
            // The street that a click would close.
            if (this.tool === 'close' && !e.buttons) {
                const run = stretch(this.app.desk.now.streets, this.view.unproject(at(e)));
                this.lit = run && { lines: run.segments, closing: true };
                this.drawDraft();
            }
            if (!this.draft.length) return;
            this.cursor = this.view.unproject(at(e));
            this.drawDraft();
        });
        // While something is drawn two quick clicks are two points, not a closer look.
        el.stage.addEventListener('dblclick', (e) => { if (e.target === el.map && this.tool !== 'look') e.stopPropagation(); }, true);
        el.split.addEventListener('mousedown', (e) => {
            e.preventDefault();
            trackDrag((m) => {
                const r = el.stage.getBoundingClientRect();
                this.split = Math.max(0.02, Math.min(0.98, (m.clientX - r.left) / r.width));
                this.divide();
            });
        });
        for (const b of el.tools.querySelectorAll('[data-tool]')) b.addEventListener('click', () => { this.app.space.close(); this.use(b.dataset.tool); });
    }
}
