// pages.js — the pages at the side: chosen, dragged to another place, turned,
// taken out, added from another file, saved as one of their own; and the
// document's contents.

import { menu, pointAt } from '/lib/kit/float.js';
import { $, $$, clear, h, rowKeys, trackDrag } from '/lib/kit/dom.js';

const WIDE = 112;

export class Side {
    constructor(app) {
        this.app = app;
        this.list = $('#pages');
        this.chosen = new Set();
        this.items = [];
        this.list.addEventListener('scroll', () => this.draw());
        this.list.addEventListener('keydown', (e) => {
            const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
            if (by && this.items.length) {
                const to = Math.max(1, Math.min(this.items.length, (this.chosen.size ? this.anchor || 1 : this.app.view.page) + by));
                this.pick(to, { shiftKey: false });
                this.items[to - 1].el.scrollIntoView({ block: 'nearest' });
            } else if (e.key === 'Delete' && this.chosen.size) this.remove([...this.chosen]);
            else if (e.key.toLowerCase() === 'a' && e.ctrlKey) this.choose(this.items.map((_, i) => i + 1));
            else return;
            e.preventDefault();
        });
        rowKeys('#outline', '.row');
        for (const b of $$('#tabs button')) b.addEventListener('click', () => this.tab(b.dataset.side));
        $('#add').addEventListener('click', () => this.add());
        $('#extract').addEventListener('click', () => this.extract());
    }

    tab(name) {
        for (const b of $$('#tabs button')) b.classList.toggle('on', b.dataset.side === name);
        this.list.hidden = name !== 'pages';
        $('#outline').hidden = name !== 'outline';
        $('#side-acts').hidden = name !== 'pages';
        this.draw();
    }

    /** The document changed, or is another. */
    update() {
        const { doc } = this.app, top = this.list.scrollTop;
        for (const n of [...this.chosen]) if (n > doc.pageCount) this.chosen.delete(n);
        clear(this.list);
        this.items = doc.pageSizes.map((size, i) => this.item(i + 1, size));
        this.list.append(...this.items.map((t) => t.el));
        this.list.scrollTop = top;
        const contents = doc.outline.filter((o) => o.page);
        clear($('#outline')).append(...contents.map((o) => h('div.row', {
            title: o.title, style: { paddingLeft: `${6 + Math.min(o.depth, 6) * 12}px` }, onclick: () => this.app.view.goTo(o.page, o.toY),
        }, o.title)));
        $('#tabs').hidden = !contents.length;
        if (!contents.length) this.tab('pages');
        this.show();
    }

    /** A place as large as the page will be; `fill` puts it there when it comes into sight. */
    item(number, size) {
        const high = Math.max(8, Math.min(240, Math.round(WIDE * size.height / size.width))), wide = Math.round(high * size.width / size.height);
        const el = h('div.thumb', { dataset: { page: number } }, h('div.paper', { style: { width: `${wide}px`, height: `${high}px` } }), h('span', null, String(number)));
        el.addEventListener('mousedown', (e) => this.down(e, number));
        el.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            if (!this.chosen.has(number)) this.pick(number, {});
            const all = [...this.chosen], several = all.length > 1;
            menu(pointAt(e.clientX, e.clientY), [
                { title: 'Turn right', run: () => this.turn(all) }, { title: 'Turn left', run: () => this.turn(all, 270) },
                { title: several ? `Save ${all.length} pages as...` : 'Save page as...', run: () => this.extract() },
                { title: 'Add pages after it...', run: () => this.add() }, null,
                { title: several ? `Delete ${all.length} pages` : 'Delete page', key: 'Delete', off: all.length === this.items.length, run: () => this.remove(all) },
            ]);
        });
        return { el, number, wide, drawn: false };
    }

    fill(t) {
        const { number } = t, page = this.app.doc.page(number), canvas = h('canvas');
        const act = (sign, title, f) => h('button', { title, onmousedown: (e) => e.stopPropagation(), onclick: (e) => { e.stopPropagation(); f(this.chosen.has(number) ? [...this.chosen] : [number]); } }, sign);
        t.drawn = true;
        page.render(canvas, { width: Math.round(t.wide * (window.devicePixelRatio || 1)) });
        t.el.firstChild.append(canvas);
        if (page.label) t.el.children[1].textContent = page.label;
        t.el.append(h('span.acts', null, act('\u21bb', 'Turn', (all) => this.turn(all)), act('\u2715', 'Delete', (all) => this.remove(all))));
    }

    /** Fill in those in sight, a few at a time. */
    draw() {
        if (this.list.hidden || !this.items.length) return;
        const top = this.list.scrollTop - 100, bottom = top + this.list.clientHeight + 200, until = performance.now() + 20;
        // The first in sight: they stand in order.
        let from = 0;
        for (let end = this.items.length; from < end;) {
            const mid = (from + end) >> 1, { el } = this.items[mid];
            if (el.offsetTop + el.offsetHeight < top) from = mid + 1;
            else end = mid;
        }
        for (const t of this.items.slice(from)) {
            if (t.el.offsetTop > bottom) return;
            if (t.drawn) continue;
            if (performance.now() > until) {
                clearTimeout(this.later);
                this.later = setTimeout(() => this.draw(), 0);
                return;
            }
            this.fill(t);
        }
    }

    /** Which are chosen, and which one is looked at. */
    show() {
        const now = this.app.view?.page;
        this.items.forEach((t, i) => {
            t.el.classList.toggle('chosen', this.chosen.has(i + 1));
            t.el.classList.toggle('now', i + 1 === now);
        });
        const n = this.chosen.size;
        $('#extract').hidden = !n;
        $('#extract').textContent = n === 1 ? 'Save 1 as\u2026' : `Save ${n} as\u2026`;
        this.draw();
    }

    choose(pages) {
        this.chosen = new Set(pages);
        this.show();
    }

    // ── Dragging ──

    down(e, number) {
        if (e.button) return;
        this.list.focus();
        const from = e.clientY, line = h('div.drop');
        let to = -1;
        trackDrag((m) => {
            if (to < 0 && Math.abs(m.clientY - from) < 5) return;
            if (!this.chosen.has(number)) this.choose([number]);
            const box = this.list.getBoundingClientRect();
            if (m.clientY < box.top + 24) this.list.scrollTop -= 14;
            else if (m.clientY > box.bottom - 24) this.list.scrollTop += 14;
            const y = m.clientY - box.top + this.list.scrollTop;
            to = this.items.findIndex((t) => y < t.el.offsetTop + t.el.offsetHeight / 2);
            if (to < 0) to = this.items.length;
            const near = this.items[Math.min(to, this.items.length - 1)].el;
            line.style.top = `${near.offsetTop + (to === this.items.length ? near.offsetHeight : 0) - 1}px`;
            this.list.append(line);
        }, (u) => {
            line.remove();
            if (to >= 0) this.move([...this.chosen], to);
            else this.pick(number, u);
        });
    }

    pick(number, e) {
        if (e.shiftKey && this.chosen.size) {
            const start = this.anchor || number, [a, b] = [Math.min(start, number), Math.max(start, number)];
            this.choose(Array.from({ length: b - a + 1 }, (_, i) => a + i));
            return;
        }
        if (e.ctrlKey || e.metaKey) {
            if (!this.chosen.delete(number)) this.chosen.add(number);
            this.show();
        } else {
            this.choose([number]);
            this.app.view.goTo(number);
        }
        this.anchor = number;
    }

    // ── What is done with them ──

    /** Put pages before the one that is now at place `to` (from 0). */
    move(pages, to) {
        const some = pages.sort((a, b) => a - b), all = this.items.map((_, i) => i + 1), rest = all.filter((n) => !some.includes(n));
        const at = rest.filter((n) => n <= to).length, order = [...rest.slice(0, at), ...some, ...rest.slice(at)];
        if (order.every((n, i) => n === i + 1)) return;
        this.chosen = new Set(some.map((_, i) => at + 1 + i));
        this.app.change((doc) => doc.arrange(order));
    }

    turn(pages, by = 90) { this.app.change((doc) => { for (const n of pages) doc.page(n).rotate(by); }); }

    remove(pages) {
        const rest = this.items.map((_, i) => i + 1).filter((n) => !pages.includes(n));
        if (!rest.length) return this.app.note('A document has at least one page', 'error');
        this.chosen.clear();
        this.app.change((doc) => doc.arrange(rest));
    }

    async add() {
        const [file] = await showOpenFileDialogAsync('PDF|pdf', false) || [];
        if (file) this.addFile(file);
    }

    addFile(file) {
        const { app } = this, at = app.view.page + 1;
        const done = app.change((doc) => {
            const other = bro.pdf.open(file), n = other.pageCount;
            doc.append(other, { at });
            this.chosen = new Set(Array.from({ length: n }, (_, i) => at + i));
        });
        if (done) app.view.goTo(at);
        return done;
    }

    async extract() {
        const pages = [...this.chosen].sort((a, b) => a - b), { app } = this;
        const file = await showSaveFileDialogAsync('PDF|pdf', `${app.name} ${pages.length === 1 ? pages[0] : `${pages[0]}-${pages.at(-1)}`}.pdf`);
        if (file) this.extractTo(file, pages);
    }

    extractTo(file, pages) {
        try {
            this.app.doc.extract(pages).save({ path: file });
            this.app.note('Saved');
            return true;
        } catch (e) {
            this.app.note(e.message, 'error');
            return false;
        }
    }
}
