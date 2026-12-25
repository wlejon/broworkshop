// rail.js — all slides at the side, small: to go to, put in another order, and
// see which have something wrong.

import { h, rowKeys, trackDrag } from '/lib/kit/dom.js';
import { menu, pointAt } from '/lib/kit/float.js';
import { drawSlide, nameOf } from '/lib/deck/index.js';

export class Rail {
    constructor(app, host) {
        this.app = app;
        this.host = host;
        this.rows = new Map();      // slide id → { el, mini, dot, n, slide, look }
        host.addEventListener('mousedown', (e) => this.down(e));
        // A mouse has gone there on its way down; a click without one is a key.
        host.addEventListener('click', (e) => { const id = this.idAt(e); if (id && !e.detail) app.goTo(id); });
        rowKeys(host, '.thumb');
        host.addEventListener('contextmenu', (e) => {
            const id = this.idAt(e);
            e.preventDefault();
            if (id) menu(pointAt(e.clientX, e.clientY), this.entries(id));
        });
    }

    idAt(e) { return e.target.closest('.thumb')?.dataset.id; }

    /** Draw what has changed. A slide that is the same object is the same picture. */
    update() {
        const { app, host, rows } = this, { deck } = app, here = new Set(deck.slides.map((s) => s.id));
        for (const [id, row] of rows) {
            if (here.has(id)) continue;
            row.el.remove();
            rows.delete(id);
        }
        let before = null;
        deck.slides.forEach((slide, i) => {
            let row = rows.get(slide.id);
            if (!row) {
                const n = h('span.n'), mini = h('div.mini'), dot = h('i.dot', { hidden: true });
                rows.set(slide.id, row = { n, mini, dot, el: h('div.thumb', { dataset: { id: slide.id } }, n, mini) });
            }
            const next = before ? before.nextSibling : host.firstChild;
            if (next !== row.el) host.insertBefore(row.el, next);
            before = row.el;
            row.n.textContent = String(i + 1);
            const same = row.slide === slide && row.master === deck.master && row.layouts === deck.layouts && row.at === i;
            if (!same) {
                row.mini.replaceChildren(drawSlide(deck, slide, { number: i + 1 }), row.dot);
                Object.assign(row, { slide, master: deck.master, layouts: deck.layouts, at: i });
            }
            const on = slide.id === app.at && !app.layout;
            if (on && !row.on) row.el.scrollIntoView({ block: 'nearest' });
            row.on = on;
            row.el.classList.toggle('on', on);
            row.el.classList.toggle('off', !!slide.hidden);
            row.el.title = nameOf(slide) + (slide.hidden ? ' (hidden)' : '');
        });
        this.mark();
    }

    /** A dot where something is wrong, of the colour of the worst. */
    mark() {
        for (const { slide, dot } of this.rows.values()) {
            const known = this.app.faults.get(slide), worst = known?.find((f) => f.severity !== 'note');
            // Until a changed slide is looked at again it keeps the dot it has.
            if (!known) continue;
            dot.hidden = !worst;
            dot.className = `dot ${worst?.severity || ''}`;
            dot.title = worst?.what || '';
        }
    }

    down(e) {
        const id = this.idAt(e), { app, host } = this;
        if (!id || e.button !== 0) return;
        e.preventDefault();
        app.goTo(id);
        app.stage.focus();
        const line = h('div.drop'), from = e.clientY;
        let to = null;
        trackDrag((m) => {
            if (to === null && Math.abs(m.clientY - from) < 5) return;
            const all = [...host.querySelectorAll('.thumb')], n = all.findIndex((t) => { const r = t.getBoundingClientRect(); return m.clientY < r.top + r.height / 2; });
            to = n < 0 ? all.length : n;
            line.style.top = `${(n < 0 ? all[all.length - 1].offsetTop + all[0].offsetHeight : all[n].offsetTop) - 1}px`;
            host.append(line);
            const r = host.getBoundingClientRect();
            if (m.clientY < r.top + 30) host.scrollTop -= 12;
            else if (m.clientY > r.bottom - 30) host.scrollTop += 12;
        }, () => {
            line.remove();
            if (to !== null) app.moveSlide(id, to);
        });
    }

    entries(id) {
        const { app } = this, slide = app.deck.slides.find((s) => s.id === id);
        return [
            { title: 'New slide after it', run: () => { app.goTo(id); app.addSlide(); } },
            { title: 'Copy', key: 'Ctrl+D', run: () => app.doubleSlide(id) },
            { title: slide.hidden ? 'Show it' : 'Leave it out', run: () => app.change((d) => ({ ...d, slides: d.slides.map((s) => (s.id === id ? { ...s, hidden: !s.hidden } : s)) })) },
            null,
            { title: 'Delete', key: 'Delete', off: app.deck.slides.length === 1, run: () => app.dropSlide(id) },
        ];
    }
}
