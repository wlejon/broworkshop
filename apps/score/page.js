// page.js — the score on its sheets: drawn by bro.score, with what is chosen
// coloured, the caret where the next note goes, and the mouse.

import { clear, h, trackDrag } from '/lib/kit/dom.js';

const S = bro.score;
export const PAPER = { A4: [794, 1122], letter: [816, 1055] };
export const SPACE = 6.6, MARGIN = 56, GAP = 24;
const CHOSEN = '#2464c8';
const placeKey = (p) => (p.at === undefined ? `${p.part}/${p.bar}/${p.voice || 0}#${p.index}` : `${p.part}/${p.bar}/${p.voice || 0}/${p.at}`);

export class Page {
    constructor(desk, paper, app) {
        Object.assign(this, { desk, paper, app, view: null, lit: [], boxes: [] });
        this.caret = h('div#caret', { hidden: true });
        this.ghost = h('div#ghost', { hidden: true });
        paper.addEventListener('mousedown', (e) => this.down(e));
        paper.addEventListener('mousemove', (e) => this.hover(e));
        paper.addEventListener('mouseleave', () => { this.ghost.hidden = true; });
    }

    /** How large the page can be for all its width to be seen. */
    room() { return (this.desk.clientWidth - 2 * GAP) / PAPER[this.app.size][0]; }

    draw() {
        const { app } = this, { zoom, shown, size } = app, [w, height] = PAPER[size], { scrollTop, scrollLeft } = this.desk;
        if (this.view) this.view.remove();
        clear(this.paper);
        this.view = app.edit.score.view(this.paper, {
            width: Math.round(w * zoom), height: Math.round(height * zoom), space: SPACE * zoom, margin: MARGIN * zoom,
            parts: shown === null ? undefined : [shown], partNames: shown === null, seek: false, background: null, noteColor: '#c0561d', cursorColor: 'rgba(192, 86, 29, 0.35)',
        });
        for (const box of this.view.pages) box.classList.add('sheet');
        this.ids = new Map();
        this.view.engraving.notes.forEach((n, id) => this.ids.set(n.event.grace ? `${n.part}/${n.bar}/${n.voice}#${n.index}` : `${n.part}/${n.bar}/${n.voice}/${n.at}`, id));
        this.paper.append(this.caret, this.ghost);
        this.lit = [];
        this.boxes = [];
        this.desk.scrollTop = scrollTop;
        this.desk.scrollLeft = scrollLeft;
        this.paint();
    }

    /** The place an engraved sign's number stands for. */
    placeOf(id, note) {
        const n = this.view.engraving.notes[id], p = { part: n.part, bar: n.bar, voice: n.voice };
        if (n.event.grace) p.index = n.index; else p.at = String(n.at);
        if (note >= 0 && n.event.notes.length > 1) p.note = note;
        return p;
    }

    // ---- what is chosen, and the caret ------------------------------------------------

    paint() {
        const { app, view } = this;
        for (const e of this.lit) e.removeAttribute('fill');
        for (const b of this.boxes) b.remove();
        this.lit = [];
        this.boxes = [];
        for (const p of app.chosen) {
            const id = this.ids.get(placeKey(p));
            for (const e of (id !== undefined && view.marks.get(id)) || []) {
                if (p.note !== undefined && e.getAttribute('data-head') !== String(p.note)) continue;
                e.setAttribute('fill', CHOSEN);
                this.lit.push(e);
            }
        }
        if (app.bars) for (const b of view.engraving.bars) if (b.bar >= app.bars.from && b.bar < app.bars.to) for (const s of view.engraving.staves) {
            if (s.page !== b.page || s.system !== b.system || !app.bars.parts.includes(s.part)) continue;
            const o = this.origin(b.page), box = h('div.picked', { style: { left: o.x + b.x + 'px', top: o.y + s.y - 4 + 'px', width: b.width + 'px', height: s.height + 8 + 'px' } });
            this.paper.append(box);
            this.boxes.push(box);
        }
        const c = app.entry && this.spot(app.entry);
        this.caret.hidden = !c;
        if (c) Object.assign(this.caret.style, { left: c.x - 4 + 'px', top: c.y - 12 + 'px', height: c.height + 24 + 'px' });
        this.ghost.hidden = true;
    }

    /** Where a sheet's corner is in the paper. */
    origin(page) { const box = this.view.pages[page]; return { x: box.offsetLeft, y: box.offsetTop }; }

    /** Where a place is: x, and the top and height of its staff, in the paper. */
    spot(place) {
        const en = this.view.engraving, { bars } = this.app.edit.score, over = place.bar >= bars.length, bar = over ? bars.length - 1 : place.bar;
        const quarter = over ? bars[bar].length.valueOf() * 4 : S.fraction(place.at || 0).valueOf() * 4, at = en.locate(bar, quarter), b = en.bars.find((x) => x.bar === bar);
        const staff = b && en.staves.find((s) => s.page === b.page && s.system === b.system && s.part === (place.part || 0) && s.staff === (place.voice || 0) >> 2);
        if (!at || !staff) return null;
        const o = this.origin(at.page);
        return { x: o.x + at.x, y: o.y + staff.y, height: staff.height, top: o.y + b.y, bottom: o.y + b.y + b.height };
    }
    /** Brings a place into view, with room about it. */
    reveal(place) {
        const c = this.spot(place), { desk } = this;
        if (!c) return;
        const room = 70;
        if (c.y - room < desk.scrollTop) desk.scrollTop = Math.max(0, c.y - room);
        else if (c.y + c.height + room > desk.scrollTop + desk.clientHeight) desk.scrollTop = c.y + c.height + room - desk.clientHeight;
        if (c.x - 40 < desk.scrollLeft) desk.scrollLeft = Math.max(0, c.x - 40);
        else if (c.x + 40 > desk.scrollLeft + desk.clientWidth) desk.scrollLeft = c.x + 40 - desk.clientWidth;
    }

    // ---- the mouse ----------------------------------------------------------------------

    sheetAt(e) {
        const page = this.view ? this.view.pages.findIndex((b) => b === e.target || b.contains(e.target)) : -1;
        if (page < 0) return null;
        const r = this.view.pages[page].getBoundingClientRect();
        return { page, x: e.clientX - r.left, y: e.clientY - r.top };
    }
    hover(e) {
        if (!this.app.entry) return;
        const at = this.sheetAt(e), hit = at && this.view.engraving.hit(at.page, at.x, at.y);
        this.ghost.hidden = !hit;
        if (!hit) return;
        const en = this.view.engraving, b = en.bars.find((x) => x.bar === hit.bar), s = en.staves.find((q) => q.page === at.page && q.system === b.system && q.part === hit.part && q.staff === hit.staff);
        const half = s.height / 8, y = s.y + Math.round((at.y - s.y) / half) * half, o = this.origin(at.page), size = SPACE * this.app.zoom, spot = en.locate(hit.bar, hit.quarter);
        const g = S.glyph(this.app.value.base >= 4 ? 'noteheadBlack' : this.app.value.base === 2 ? 'noteheadHalf' : 'noteheadWhole', size);
        this.ghost.innerHTML = `<svg width="${size * 2}" height="${size * 2}" viewBox="0 ${-size} ${size * 2} ${size * 2}"><path d="${g.path}"/></svg>`;
        Object.assign(this.ghost.style, { left: o.x + spot.x + 'px', top: o.y + y - size + 'px' });
    }
    down(e) {
        const at = this.sheetAt(e), { app } = this;
        if (!at || e.button !== 0) return;
        e.preventDefault();
        this.desk.focus();
        const en = this.view.engraving, hit = en.hit(at.page, at.x, at.y);
        const heading = () => { if (at.page === 0 && en.staves[0] && at.y < en.staves[0].y) app.tools.heading(at.x > en.pages[0].width * 0.68 ? 'composer' : 'title'); };
        if (app.entry) { if (hit) app.enterAt(hit, e.shiftKey); else heading(); return; }
        const under = en.noteAt(at.page, at.x, at.y);
        if (under) {
            const place = this.placeOf(under.id, under.note), extend = e.shiftKey ? 'range' : e.ctrlKey || e.metaKey ? 'toggle' : '';
            if (extend || !app.isChosen(place)) app.choose([place], extend);
            // Up or down with the mouse held moves what is chosen along the key.
            const half = SPACE * app.zoom / 2;
            let steps = 0;
            trackDrag((m) => {
                steps = Math.round((e.clientY - m.clientY) / half);
                app.say(steps ? `${Math.abs(steps)} ${Math.abs(steps) === 1 ? 'step' : 'steps'} ${steps > 0 ? 'up' : 'down'}` : '');
            }, () => { if (steps) app.act((edit) => edit.move(app.chosen, { steps })); });
            return;
        }
        // A box round some notes; a press without one takes the bar.
        const o = this.origin(at.page), frame = h('div#frame');
        let to = null;
        trackDrag((m) => {
            const r = this.view.pages[at.page].getBoundingClientRect(), x = m.clientX - r.left, y = m.clientY - r.top;
            if (!to && Math.hypot(x - at.x, y - at.y) < 4) return;
            if (!to) this.paper.append(frame);
            to = { x, y };
            Object.assign(frame.style, { left: o.x + Math.min(x, at.x) + 'px', top: o.y + Math.min(y, at.y) + 'px', width: Math.abs(x - at.x) + 'px', height: Math.abs(y - at.y) + 'px' });
        }, () => {
            frame.remove();
            if (to) app.choose(en.notesIn(at.page, at.x, at.y, to.x, to.y).map((id) => this.placeOf(id)), e.ctrlKey ? 'toggle' : '');
            else if (hit) app.chooseBars(hit.bar, hit.part, e.shiftKey);
            else { app.choose([]); heading(); }
        });
    }
}
