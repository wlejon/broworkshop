// apps/house/garden.js: the ground round the house, drawn from above in the pane's own size. Trees, beds, terraces and
// the rain garden are dragged where there is room for them; what is wrong is marked where it is.

import { clear, h, trackDrag } from '/lib/kit/dom.js';
import { localPoint } from '/lib/kit/viewport3d.js';
import { drawGarden, Grounds, nameOf, Sheet, sizeAt, TREES, View } from '/lib/building/index.js';
import { boxOf, centroidOf, dist, inside, mid, offSegment, sub } from '/lib/building/plane.js';

const PX = 3.3, ACCENT = '#1f6feb', BAD = '#c8372d', MOVES = ['tree', 'bed', 'terrace', 'rain'], upper = (s) => s[0].toUpperCase() + s.slice(1);

export class GardenView {
    /** `hooks`: change(act, said), say(sentence), note(text). */
    constructor(root, hooks) {
        Object.assign(this, { root, hooks, building: null, faults: [], season: { year: 5, month: 6 }, picked: null, pulling: false });
        this.canvas = h('canvas'); this.top = h('canvas'); this.marks = h('div.marks'); this.card = h('div.card', { hidden: true });
        root.append(this.canvas, this.top, this.marks, this.card);
        root.tabIndex = 0;
        this.top.addEventListener('mousedown', (e) => this.down(e));
        this.top.addEventListener('mousemove', (e) => { if (e.buttons || this.pulling) return; const t = this.pick(this.metres(...localPoint(this.top, e))); this.top.style.cursor = t && MOVES.includes(t.kind) ? 'grab' : 'default'; this.hooks.note(t ? upper(this.g.tell(t)) : ''); });
        root.addEventListener('keydown', (e) => { if (e.target !== root) return; if (e.key === 'Escape') { this.picked = null; this.mark(); } if (e.key === 'Delete' && this.picked) { e.preventDefault(); this.remove(this.picked); } });
        new ResizeObserver(() => { if (!this.pulling) this.draw(); }).observe(root);
    }
    show(building, faults) {
        this.building = building;
        this.g = Grounds.of(building);
        this.faults = faults.filter((f) => f.garden);
        if (this.picked && !(this.g && this.g.find(this.picked))) this.picked = null;
        this.draw();
    }
    setSeason(season) { Object.assign(this.season, season); this.draw(); }
    draw(g = this.g) {
        const w = this.root.clientWidth, H = this.root.clientHeight, k = devicePixelRatio || 1;
        if (!w || !H) return;
        for (const c of [this.canvas, this.top]) if (c.width !== Math.round(w * k) || c.height !== Math.round(H * k)) { c.width = Math.round(w * k); c.height = Math.round(H * k); }
        const c = this.canvas.getContext('2d');
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.fillStyle = '#ffffff';
        c.fillRect(0, 0, this.canvas.width, this.canvas.height);
        this.view = null;
        if (!g) { this.mark(); return; }
        const paper = [w / PX, H / PX], sheet = new Sheet({ paper }), { size, middle } = boxOf(g.plot);
        sheet.scale = 1000 * Math.max(size[0] / Math.max(20, paper[0] - 16), size[1] / Math.max(20, paper[1] - 22));
        const s = 1000 / sheet.scale;
        this.view = new View(sheet, [paper[0] / 2 - middle[0] * s, paper[1] / 2 + middle[1] * s]);
        drawGarden(this.view, g, this.season);
        sheet.north([11, 14], g.building.site.north, 6);
        sheet.paint(c, PX * k);
        this.mark(g);
    }
    metres(x, y) { const { view } = this; return view ? [(x / PX - view.origin[0]) / view.k, (view.origin[1] - y / PX) / view.k] : [NaN, NaN]; }
    pixels(p) { return this.view.at(p).map((v) => v * PX); }
    placeOf(t) { return t.at || (t.ring ? centroidOf(t.ring) : mid(t.line[0], t.line[t.line.length - 1])); }
    /** What lies under a place: a tree's stem or crown last, for it may stand over a bed. */
    pick(p) {
        if (!this.g || !this.view) return null;
        const { g } = this, reach = 7 / PX / this.view.k, over = (t) => g.ringsOf(t).some((r) => inside(p, r));
        return g.of('tree').find((t) => dist(p, t.at) < Math.max(reach, 0.4)) || ['bed', 'rain', 'terrace', 'path'].flatMap((k) => g.of(k)).find(over) || [...g.of('hedge'), ...g.of('fence')].find((t) => over(t) || g.runs(t).some(([a, b]) => offSegment(p, a, b) < reach)) || g.of('tree').find((t) => dist(p, t.at) < sizeAt(TREES[t.plant], this.season.year)[1] / 2) || null;
    }

    down(e) {
        if (e.button !== 0 || !this.g) return;
        e.preventDefault();
        this.root.focus();
        const from = this.metres(...localPoint(this.top, e)), t = this.pick(from), start = [e.clientX, e.clientY];
        this.picked = t ? t.id : null;
        this.mark();
        if (!t || !MOVES.includes(t.kind)) return;
        let last = null, moved = false;
        const end = () => { window.removeEventListener('keydown', leave, true); this.pulling = false; this.tag = null; }, leave = (k) => { if (k.key !== 'Escape') return; k.preventDefault(); k.stopPropagation(); stop(); end(); this.draw(); };
        window.addEventListener('keydown', leave, true);
        const stop = trackDrag((m) => {
            if (!moved && Math.hypot(m.clientX - start[0], m.clientY - start[1]) < 3) return;
            moved = this.pulling = true;
            const to = this.metres(...localPoint(this.top, m)), r = this.moved(t.id, sub(to, from));
            if (r.building) last = r;
            this.tag = { at: to, text: r.word ? `Not on ${r.word}` : upper(nameOf(t)), bad: !!r.word };
            this.draw(last ? last.g : this.g);
        }, () => { end(); if (last) this.commit(last, t.id); else this.draw(); });
    }
    // A copy with a thing moved, or the word for what is in its way.
    moved(id, d) {
        const building = this.building.clone(), g = new Grounds(building), had = this.g.clash(id);
        g.shift(id, d.map((v) => Math.round(v * 20) / 20));
        const word = g.clash(id);
        return word && word !== had ? { word } : { building, g };
    }
    commit({ g }, id) { const t = g.need(id), { at, ring } = t; this.hooks.change((b) => { new Grounds(b).set(id, at ? { at } : { ring }); }, `the ${nameOf(t)} is moved`); }
    /** Moves a thing by [x, y] metres as the hand would: { moved, says }. */
    pull(id, by) { const r = this.moved(id, by); if (r.word) return { moved: false, says: `It would lie on ${r.word}` }; this.commit(r, id); return { moved: true, says: `the ${nameOf(r.g.need(id))} is moved` }; }
    remove(id) { const name = nameOf(this.g.need(id)); this.hooks.change((b) => { new Grounds(b).remove(id); }, `the ${name} is taken out`); }

    mark(g = this.g) {
        clear(this.marks);
        this.card.hidden = true;
        const c = this.top.getContext('2d'), k = devicePixelRatio || 1;
        c.setTransform(k, 0, 0, k, 0, 0);
        c.clearRect(0, 0, this.top.width / k, this.top.height / k);
        if (!g || !this.view) {
            // Nothing there yet: how to begin.
            this.marks.append(h('div.begin', null, h('p', null, 'There is no garden yet.'), h('button.small', { type: 'button', onclick: () => this.hooks.say('a garden') }, 'Lay one out'), h('p', null, 'Or say what you want: "a terrace of 20 m2 to the south, a hedge along the street".')));
            return;
        }
        if (this.tag) { const { at, text, bad } = this.tag, [x, y] = this.pixels(at); c.font = '600 13px system-ui, "Segoe UI", sans-serif'; const w = c.measureText(text).width + 16; c.fillStyle = bad ? BAD : ACCENT; c.fillRect(x + 14, y - 34, w, 24); c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.fillText(text, x + 22, y - 21.5); }
        if (this.pulling) return;
        const places = new Map();
        for (const f of this.faults) if (f.id && g.find(f.id)) places.set(f.id, [...(places.get(f.id) || []), f]);
        for (const [id, list] of places) { const [x, y] = this.pixels(this.placeOf(g.need(id))); this.marks.append(h('button.mark', { type: 'button', style: { left: `${x - 12}px`, top: `${y - 12}px` }, 'aria-label': list.map((f) => f.says).join(' '), title: list[0].says, onclick: () => { this.picked = id; this.mark(); } }, list.length > 1 ? String(list.length) : '!')); }
        const t = this.picked && g.find(this.picked);
        if (!t) return;
        c.strokeStyle = ACCENT; c.lineWidth = 2;
        for (const r of g.ringsOf(t)) { c.beginPath(); r.forEach((p, i) => { const q = this.pixels(p); if (i) c.lineTo(...q); else c.moveTo(...q); }); c.closePath(); c.stroke(); }
        const say = (text, sentence) => h('button.small', { type: 'button', onclick: () => this.hooks.say(sentence) }, text), [x, y] = this.pixels(this.placeOf(t));
        clear(this.card).append(h('p', null, `${upper(g.tell(t))}.`), ...(places.get(t.id) || []).map((f) => h('div.fault', null, h('p', null, f.says), h('p.remedy', null, f.remedy))), h('div.row', null, ...(['terrace', 'path'].includes(t.kind) && g.of(t.kind)[g.of(t.kind).length - 1] === t ? [say('Larger', `the ${t.kind} wider`), say('Smaller', `the ${t.kind} narrower`)] : []), ...(t.plants ? [h('button.small', { type: 'button', onclick: () => this.hooks.change((b) => { new Grounds(b).replant(t.id); }, `the ${nameOf(t)} is planted anew`) }, 'Plant anew')] : []), h('button.small', { type: 'button', onclick: () => this.remove(t.id) }, 'Take out')));
        this.card.hidden = false;
        const w = this.card.offsetWidth || 250, H = this.card.offsetHeight || 90;
        this.card.style.left = `${Math.max(6, Math.min(this.root.clientWidth - w - 6, x + 16))}px`;
        this.card.style.top = `${Math.max(6, y + 16 + H < this.root.clientHeight ? y + 16 : y - H - 16)}px`;
    }
}
