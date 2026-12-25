// context.js — what comes up beside the thing the caret is in or that is picked:
// a table's bar, a link's address, a formula's LaTeX, a note's words, a
// picture's size, what a reference says, the works of a citation. Nothing is
// there when there is nothing for it to do.

import { h, trackDrag } from '/lib/kit/dom.js';
import { gridAt, markAround } from '/lib/prose/index.js';
import { FILLS } from './actions.js';
import { ask, menu, placeNear, swatches } from '/lib/kit/float.js';
import { shortOf } from '/lib/cite/index.js';
import { openSource } from './source.js';
import { pickWork, workDialog } from './works.js';

export class Context {
    constructor(app) {
        this.app = app;
        this.ed = app.ed;
        this.key = '';          // what the popover is for
        this.pop = null;
        this.bar = null;
        this.linking = false;   // a link is being written for what is selected
        this.resizing();
    }

    /** Show what belongs to the selection as it is now. */
    update() {
        const { ed } = this, { selection: sel, doc } = ed, found = this.subject(sel, doc), key = found ? `${found.kind} ${found.at}` : '';
        if (key !== this.key) {
            this.pop?.remove();
            this.key = key;
            this.pop = found && this[found.kind](found);
            if (this.pop) document.body.append(this.pop);
        }
        const at = !ed.session.readOnly && gridAt(doc, sel.from), inTable = at && at.cell !== null;
        if (!inTable) {
            this.bar?.remove();
            this.bar = null;
        } else {
            if (!this.bar) document.body.append(this.bar = this.tableBar());
            this.merge.hidden = !ed.can('mergeCells') && !ed.can('splitCell');
            this.merge.textContent = ed.can('mergeCells') ? 'Merge' : 'Split';
        }
        this.place();
    }

    /** Out of the way while something else is written in: a comment, the find bar. */
    aside(focused) {
        const { pop, ed } = this;
        if (pop) pop.hidden = !pop.contains(focused) && !ed.host.contains(focused) && focused.matches('input, textarea');
    }

    /** Make what is up anew: its thing says something else now. */
    again() {
        this.key = '';
        this.update();
    }

    /** Put what is up where its thing is now. */
    place() {
        const { ed, pop, bar } = this, { selection: sel, doc } = ed;
        if (bar) {
            const table = ed.view.elementAt(gridAt(doc, sel.from)?.pos ?? -1);
            if (table) { const rect = table.getBoundingClientRect(); placeNear(bar, rect, { below: this.bareUnder(table, rect.bottom + bar.offsetHeight + 16) }); }
        }
        if (!pop) return;
        const el = sel.type === 'node' ? ed.view.elementAt(sel.from) : null, rect = el ? el.getBoundingClientRect() : ed.view.rectAt(sel.from);
        if (rect) placeNear(pop, rect, { below: true });
    }

    /** Whether nothing is written right under an element, down to `y`: what stands over it was just written, and is not to be covered. */
    bareUnder(el, y) {
        for (let e = el.nextElementSibling; e && e.getBoundingClientRect().top < y; e = e.nextElementSibling) if (e.textContent.trim() || e.querySelector('img, svg, canvas, table')) return false;
        return true;
    }

    subject(sel, doc) {
        if (sel.type === 'node') {
            const { type } = sel.node(doc), kind = { formula: 'latex', math: 'latex', note: 'words', figure: 'picture', image: 'picture', ref: 'refers', cite: 'cites', entry: 'indexed', listing: 'gathers' }[type];
            return kind ? { kind, at: sel.from, node: sel.node(doc) } : null;
        }
        if (sel.type !== 'text') return null;
        if (this.linking) return { kind: 'link', at: 'new', href: '' };
        const around = sel.empty && markAround(doc, sel.head, 'link');
        // At its edges a link is only beside the caret.
        return around && sel.head > around.from && sel.head < around.to ? { kind: 'link', at: around.from, href: around.mark.attrs.href } : null;
    }

    /** Into the field of what is up. */
    enter() {
        this.update();
        this.pop?.querySelector('input, textarea')?.focus();
    }

    /** Pick the node of a type that was just put in before the caret, and go into its field. */
    pickLast(type) {
        const { session } = this.ed, { from } = session.selection;
        let at = null;
        session.doc.between(0, from, (n, pos) => {
            if (n.type === type && pos < from) at = pos;
            return true;
        });
        if (at !== null) session.selectNode(at);
        this.enter();
    }

    /** Back to the text, past what was picked. */
    leave() {
        const { ed } = this, { selection: sel } = ed;
        this.linking = false;
        if (sel.type === 'node') {
            const inline = sel.node(ed.doc).isInline;
            // A formula by itself stays picked: an arrow or Enter goes on from it.
            if (inline) ed.session.select(sel.to);
        }
        ed.focus();
        this.update();
    }

    editLink() {
        const { selection: sel, doc } = this.ed;
        if (sel.type !== 'text') return;
        this.linking = !sel.empty || !markAround(doc, sel.head, 'link');
        this.enter();
        this.pop?.querySelector('input')?.select();
    }

    // ── What comes up ──

    /** A field whose text goes in the picked node as it is typed. */
    field(tag, props, attr, more = {}) {
        const { session } = this.ed, el = h(tag, { ...props, value: session.selection.node(session.doc).attrs[attr] });
        el.addEventListener('input', () => {
            if (session.selection.type !== 'node') return;
            const { tr } = session;
            session.dispatch(tr.setAttrs(session.selection.from, { [attr]: el.value, ...more }).set('group', attr));
        });
        el.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape' && !(e.key === 'Enter' && !e.shiftKey)) return;
            e.preventDefault();
            this.leave();
        });
        return el;
    }

    latex() { return h('div.float', null, this.field('textarea', { rows: 2, placeholder: 'LaTeX, as in \\frac{a}{b}', 'aria-label': 'LaTeX' }, 'latex', { mathml: null })); }
    words() { return h('div.float', null, this.field('textarea', { rows: 2, placeholder: 'The footnote', 'aria-label': 'Footnote', style: 'font: inherit' }, 'text')); }

    picture({ node }) {
        const { ed, app } = this, set = (attrs) => () => {
            ed.run('setAttrs', attrs);
            this.place();
        };
        const wide = app.pages.size.width - app.pages.size.left - app.pages.size.right;
        const sizes = [25, 50, 75, 100].map((p) => h('button', { title: `${p}% of the width of the text`, onclick: set({ width: Math.round(wide * p / 100), height: null }) }, `${p}%`));
        const sides = node.type === 'figure' ? [h('span.line'), ...[['left', 'Left'], ['center', 'Middle'], ['right', 'Right']].map(([align, t]) => h('button', { onclick: set({ align }) }, t))] : [];
        const alt = this.field('input', { placeholder: 'What it shows, for who cannot see it', 'aria-label': 'Description' }, 'alt');
        const change = node.attrs.source ? [h('button', { onclick: () => openSource(app) }, node.attrs.source.kind === 'chart' ? 'Data...' : 'Text...'), h('span.line')] : [];
        return h('div.float', null, change, sizes, sides, h('span.line'), alt);
    }

    // ── What the program says ──

    /** Give the picked node other attributes; those of one `group` in a row are undone together. */
    set(attrs, group) {
        const { session } = this.ed;
        if (session.selection.type === 'node') session.dispatch(session.tr.setAttrs(session.selection.from, attrs).set('group', group));
    }

    /** A field that gives what is typed to `take`; Enter and Escape go back to the text. */
    typed(props, take) {
        const el = h('input', { type: 'text', ...props, oninput: () => take(el.value) });
        el.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape' && e.key !== 'Enter') return;
            e.preventDefault();
            this.leave();
        });
        return el;
    }

    refers({ node: { attrs: { to, show } } }) {
        const { app } = this, target = app.book().ids.get(to);
        if (!target) return h('div.float', null, h('span.says', null, 'What this led to is gone'));
        const says = (value, title) => h('button', { class: show === value ? 'on' : '', onclick: () => { this.set({ show: value }, 'show'); this.again(); } }, title);
        return h('div.float', { 'aria-label': 'Cross reference' }, says('number', 'Number'), target.name && says('name', 'Name'), says('page', 'Page'), h('span.line'),
            h('button', { onclick: () => app.goTo(target.pos) }, 'Go there'));
    }

    cites({ node: { attrs: { items, as } } }) {
        const { app } = this, { references } = app.settings, only = items.length === 1;
        // What was typed in one field is there when the next is typed in.
        let now = items;
        const change = (i, key, value) => {
            const { [key]: gone, ...rest } = now[i];
            now = now.map((c, k) => (k === i ? { ...rest, ...(value.trim() ? { [key]: value.trim() } : {}) } : c));
            this.set({ items: now }, 'cite');
        };
        const put = (list) => {
            this.set({ items: list }, 'cite');
            this.again();
        };
        const line = (c, i) => {
            const item = references.find((r) => r.id === c.id), s = item && shortOf(item);
            const edit = async () => {
                await workDialog(app, item);
                this.again();
            };
            return h('div.work', null,
                this.typed({ class: 'short', value: c.before || '', placeholder: 'see', 'aria-label': 'Words before' }, (v) => change(i, 'before', v)),
                item ? h('button.name', { title: `${s.title}. Change it`, onclick: edit }, [s.who, s.when].filter(Boolean).join(', ') || s.title) : h('span.name.wrong', { title: 'It is not among the works of this document' }, c.id),
                this.typed({ class: 'short', value: c.at || '', placeholder: 'page', 'aria-label': 'Page' }, (v) => change(i, 'at', v)),
                only ? null : h('button', { title: 'Leave this work out', onclick: () => put(now.filter((_, k) => k !== i)) }, '\u00d7'));
        };
        const more = async () => {
            const id = await pickWork(app);
            if (id) put([...now, { id }]);
        };
        return h('div.float.tall', { 'aria-label': 'Citation' }, items.map(line), h('div.work', null, h('button', { onclick: more }, 'Another work...'),
            only ? h('button', { class: as === 'name' ? 'on' : '', title: 'The author as a word of the sentence', onclick: () => { this.set({ as: as === 'name' ? 'usual' : 'name' }, 'as'); this.again(); } }, 'Name (year)') : null));
    }

    indexed() {
        return h('div.float', { 'aria-label': 'Index entry' }, this.field('input', { placeholder: 'In the index under', 'aria-label': 'In the index under' }, 'term'), this.field('input', { placeholder: 'and there under', 'aria-label': 'and there under' }, 'sub'));
    }

    gathers({ node: { attrs: { kind, title, levels } } }) {
        const word = this.app.book().words[kind];
        return h('div.float', { 'aria-label': word }, this.typed({ value: title ?? word, placeholder: 'No title', 'aria-label': 'Title' }, (v) => this.set({ title: v === word ? null : v }, 'title')),
            kind === 'contents' ? [h('span.says', null, 'Levels'), ...[1, 2, 3, 4].map((n) => h('button', { class: n === levels ? 'on' : '', onclick: () => { this.set({ levels: n }, 'levels'); this.again(); } }, String(n)))] : null);
    }

    link({ href }) {
        const { ed } = this, field = h('input', { value: href, placeholder: 'Address', 'aria-label': 'Address' });
        const done = () => {
            this.linking = false;
            if (field.value.trim() && !ed.run('link', field.value)) this.app.note('That is no address', 'error');
            else if (!field.value.trim() && href) ed.run('unlink');
            this.leave();
        };
        field.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') done();
            else if (e.key === 'Escape') this.leave();
            else return;
            e.preventDefault();
        });
        return h('div.float', null, field, href
            ? [h('button', { onclick: () => this.app.follow(href) }, 'Open'), h('button', { onclick: () => { ed.run('unlink'); this.leave(); } }, 'Remove')]
            : h('button', { onclick: done }, 'Link'));
    }

    // ── Tables ──

    tableBar() {
        const { ed } = this, entry = (title, ...command) => ({ title, run: () => ed.run(...command) });
        const button = (title, entries) => {
            const el = h('button', { onclick: () => menu(el, entries()) }, title);
            return el;
        };
        this.merge = h('button', { onclick: () => ed.run(ed.can('mergeCells') ? 'mergeCells' : 'splitCell') });
        const bar = h('div.float', { role: 'toolbar', 'aria-label': 'Table' },
            button('Row', () => [entry('Add above', 'addRow', -1), entry('Add below', 'addRow', 1), entry('Delete', 'deleteRows'), null, entry('First row is a header', 'toggleHeader', 'row')]),
            button('Column', () => [entry('Add before', 'addColumn', -1), entry('Add after', 'addColumn', 1), entry('Delete', 'deleteColumns'), null, entry('First column is a header', 'toggleHeader', 'column'),
                entry('All as wide as they need', 'setWidths', null)]),
            button('Cell', () => [swatches(FILLS, (fill) => ed.run('setCells', { fill })), null, entry('Text at the top', 'setCells', { valign: 'top' }), entry('In the middle', 'setCells', { valign: 'middle' }), entry('At the bottom', 'setCells', { valign: 'bottom' })]),
            this.merge, h('span.line'), h('button', { onclick: () => this.caption() }, 'Caption...'), h('button', { onclick: () => ed.run('deleteTable') }, 'Delete table'));
        // The cells stay selected, and the focus in them.
        bar.addEventListener('mousedown', (e) => e.preventDefault());
        return bar;
    }

    async caption() {
        const { ed } = this, { pos, table } = gridAt(ed.doc, ed.selection.from);
        const got = await ask('Table', [{ name: 'caption', label: 'Caption', value: table.attrs.caption || '' }]);
        if (got) ed.run('setAttrs', { caption: got.caption.trim() || null }, pos);
        ed.focus();
    }

    /** The edges between columns can be dragged. */
    resizing() {
        const { host } = this.ed, { ed } = this;
        const edgeAt = (e) => {
            const el = e.target.closest?.('td, th'), own = el && host.contains(el) && ed.view.owners.get(el);
            if (!own || ed.session.readOnly) return null;
            const box = el.getBoundingClientRect(), side = Math.abs(e.clientX - box.right) < 5 ? 1 : Math.abs(e.clientX - box.left) < 5 ? -1 : 0;
            if (!side) return null;
            const at = gridAt(ed.doc, ed.view.startOf(own.part)), cell = at.grid.cell(at.cell - at.start), x = side > 0 ? cell.right : cell.left;
            return x > 0 ? { ...at, x } : null;
        };
        host.addEventListener('mousemove', (e) => {
            const cell = e.target.closest?.('td, th');
            if (cell) cell.style.cursor = !e.buttons && edgeAt(e) ? 'col-resize' : '';
        });
        host.addEventListener('mousedown', (e) => {
            const edge = e.button === 0 && edgeAt(e);
            if (!edge) return;
            e.preventDefault();
            e.stopPropagation();
            const { pos, grid, table, x } = edge, widths = table.attrs.widths ? [...table.attrs.widths] : this.widthsOf(pos, grid);
            const start = e.clientX, was = widths[x - 1], next = widths[x], last = x === grid.width;
            ed.session.seal();
            trackDrag((m) => {
                const by = Math.max(24 - was, last ? m.clientX - start : Math.min(next - 24, m.clientX - start)), made = [...widths];
                made[x - 1] = Math.round(was + by);
                if (!last) made[x] = Math.round(next - by);
                const { tr } = ed.session;
                ed.session.dispatch(tr.setAttrs(pos, { widths: made }).set('group', 'widths'));
            }, () => ed.session.seal());
        }, true);
    }

    /** How wide the columns of a table that shares the page are now. */
    widthsOf(pos, grid) {
        const { view } = this.ed, box = view.elementAt(pos).getBoundingClientRect(), out = Array(grid.width).fill(0);
        for (const c of grid.cells) {
            const w = view.partAt(pos + 1 + c.pos).dom.getBoundingClientRect().width / (c.right - c.left);
            for (let x = c.left; x < c.right; x++) if (!out[x] || c.right - c.left === 1) out[x] = Math.round(w);
        }
        return out.map((w) => w || Math.round(box.width / grid.width));
    }
}
