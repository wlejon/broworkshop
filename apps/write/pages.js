// pages.js — the text laid out on paper, as much of it at a time as a frame has room for.
//
// The document stays one flow of text. Where a page is full, a gap as high as
// the rest of the page, the margins and the desk between is opened in it
// (lib/prose view.setGaps), in the middle of a paragraph or between two rows of
// a table when that is where it is; the sheets are drawn behind.
//
// Each top block is measured (measure.js) once, as a list of units that are not
// cut, and again only when it is another one. A page is a run of units. After a
// change the pages are laid again from a little before it until one begins just
// where it did before: from there on all is as it was. When that takes long, as
// in a book that is opened, the rest is laid in the next frames.
//
// Where a page ends is decided as bro's own printing decides it
// (bro/src/pdf/write/paginate.cpp), so that the PDF has the same pages.

import { h } from '/lib/kit/dom.js';
import { Measure, notesIn } from './measure.js';
import { headline, px, sheetOf } from './paper.js';

export const DESK = 22;        // between two sheets
export const NOTES_EDGE = 15;  // the line over the notes and the space around it
const BUDGET = 14;             // ms of a frame for laying out
const NEAR = 0.05;
const ROUNDS = 3;              // of page numbers in the text that move what they count

export class Pages {
    /**
     * `sheets` holds the sheets, `text` the editor, and `paper` both; `settings()`
     * gives the document's, and `book()` what it says (book.js).
     */
    constructor(editor, { paper, sheets, text, settings, book }) {
        Object.assign(this, { editor, paper, sheets, text, settings, book });
        this.pages = [];
        this.drawn = [];        // what each sheet was drawn from
        this.noteHeights = new Map();
        this.measure = new Measure(editor.view, (node) => !!settings().looks[this.styleOf(node)]?.page);
        this.asked = false;
        this.rounds = 0;
        this.off = 0;
        this.onLayout = () => {};
        this.forget();
        editor.on('change', (e) => {
            // Until they are laid again, pages are where their text went.
            for (const p of this.pages) [p.from, p.to] = [e.mapping.map(p.from), e.mapping.map(p.to)];
            if (e.origin === 'load') {
                this.pages = [];
                this.forget();
            }
            this.rounds = 0;
            this.ask();
        });
        // A picture that has come, or a code block that has found its height.
        const look = () => this.look();
        editor.host.addEventListener('load', look, true);
        this.watch = new ResizeObserver(look);
        this.watch.observe(editor.host);
    }

    styleOf({ type, attrs }) { return attrs.style || (type === 'heading' ? `Heading ${attrs.level}` : ''); }

    /** Everything is to be laid anew. */
    forget() {
        this.runs = [];         // the pages that are right, as they begin: see `lay`
        this.old = [];          // those from before that may be right again further on
        this.dirty = [];        // stretches of blocks, `[from, to]`, that changed since `old` was laid
        this.seen = [];         // the blocks as they were then
        this.cursor = null;     // where the next page begins, or null when all is laid
    }

    /** Lay out before the next frame. */
    ask() {
        if (this.asked) return;
        this.asked = true;
        requestAnimationFrame(() => { if (this.asked) this.layout(); });
    }

    get done() { return !this.asked && !this.cursor; }

    /** Set the paper's size and margins; everything is measured again. */
    reset() {
        const sheet = sheetOf(this.settings()), m = sheet.margin, whole = (pt) => Math.round(px(pt));
        this.size = { width: whole(sheet.width), height: whole(sheet.height), top: whole(m.top), bottom: whole(m.bottom), left: whole(m.left), right: whole(m.right) };
        this.room = this.size.height - this.size.top - this.size.bottom;
        this.paper.style.width = `${this.size.width}px`;
        Object.assign(this.text.style, { left: `${this.size.left}px`, top: `${this.size.top}px`, width: `${this.size.width - this.size.left - this.size.right}px` });
        // A picture is never higher than a page, with a line for its caption.
        document.documentElement.style.setProperty('--room', `${Math.max(80, this.room - 60)}px`);
        this.noteHeights.clear();
        this.measure.clear();
        this.forget();
        this.rounds = 0;
        this.ask();
    }

    /** Lay out all that is left, however long it takes. */
    settle() { this.layout(Infinity); }

    layout(budget = BUDGET) {
        this.asked = false;
        if (!this.size) return;
        const until = performance.now() + budget;
        this.compare();
        this.say();
        for (;;) {
            this.measure.close();
            while (this.cursor && performance.now() < until) this.step();
            this.assemble();
            // The pages are other ones now: so may be what the text says of them.
            if (this.cursor || this.rounds >= ROUNDS || !this.say()) break;
            this.rounds++;
        }
        this.show();
        if (this.cursor) this.ask();
        this.onLayout(this);
    }

    // ── What changed ──

    get parts() { return this.editor.view.root.kids; }

    /** Find the blocks that are not those that were laid. */
    compare() {
        const now = this.editor.session.doc.children, was = this.seen;
        if (now === was) return;
        let a = 0, s = 0;
        while (a < now.length && a < was.length && now[a] === was[a]) a++;
        while (s < now.length - a && s < was.length - a && now[now.length - 1 - s] === was[was.length - 1 - s]) s++;
        this.seen = now;
        if (a === now.length && a === was.length) return;
        const end = was.length - s, by = now.length - was.length, stop = now.length - s;
        this.back(a);
        this.old = this.old.filter((r) => r.block < a || r.block >= end).map((r) => (r.block < a ? r : { ...r, block: r.block + by }));
        this.dirty = this.dirty.map(([x, y]) => [x >= end ? x + by : Math.min(x, a), y > end ? y + by : Math.min(y, stop)]).filter(([x, y]) => x < y);
        // Where blocks only went, the one after them is on another place.
        this.touch(Math.min(a, now.length - 1), Math.max(stop, Math.min(a, now.length - 1) + 1));
    }

    touch(from, to) {
        this.dirty.push([from, to]);
        this.dirty.sort((p, q) => p[0] - q[0]);
    }

    /** Take the laid pages back to a little before what block `a` can have moved: a page looks past its end for what is kept together there. */
    back(a) {
        const { runs, cursor } = this;
        let p = runs.length;
        while (p > 0 && runs[p - 1].block >= a) p--;
        p = Math.max(0, p - 3);
        const cut = runs.splice(p);
        if (cut.length) {
            // What was not laid yet does not go on from what is taken back.
            if (cursor) this.touch(cursor.block, cursor.block + 1);
            this.old = [...cut, ...this.old];
            const { block, unit, forced, gap, offset } = cut[0];
            this.cursor = { block, unit, forced, gap, offset };
        }
        if (!runs.length) this.cursor = { block: 0, unit: 0, forced: true, gap: 0 };
    }

    /** Show what the document says with the pages as they are now; true when that changed something. */
    say() {
        const changed = this.editor.view.say(this.book().list(this.pages.length ? (pos) => this.pageOf(pos) : null));
        for (const i of changed) {
            this.measure.drop(this.parts[i]);
            this.back(i);
            this.touch(i, i + 1);
        }
        return changed.size > 0;
    }

    /** Whether the text is as high as was measured; blocks that are not are measured again. */
    look() {
        if (!this.done || !this.size) return;
        const { view } = this.editor;
        let sum = 0, apart = 0;
        for (const part of this.parts) {
            const m = this.measure.known(part);
            if (!m) return void this.ask();
            sum += m.height;
        }
        for (const g of view.gaps) apart += g.height;
        for (const r of this.runs) apart += r.used;
        const off = view.host.getBoundingClientRect().height - apart - sum;
        if (Math.abs(off - this.off) <= 1) return;
        let found = false;
        this.parts.forEach((part, i) => {
            if (!this.measure.stale(part)) return;
            this.measure.drop(part);
            this.back(i);
            this.touch(i, i + 1);
            found = true;
        });
        this.off = found ? 0 : off;
        if (found) this.ask();
    }

    // ── Laying ──

    /** One page more, or many that are as they were. */
    step() {
        const { cursor: c, old, runs } = this, before = (r) => r.block < c.block || (r.block === c.block && r.unit < c.unit);
        while (old.length && before(old[0])) old.shift();
        this.dirty = this.dirty.filter(([, to]) => to > c.block);
        const next = this.dirty.length ? this.dirty[0][0] : Infinity, [o] = old;
        if (o && next > c.block && o.block === c.block && o.unit === c.unit && o.forced === c.forced) {
            const at = next === Infinity ? -1 : old.findIndex((r) => r.block >= next), take = next === Infinity ? old.length : (at < 0 ? old.length : at) - 3;
            if (take > 0) {
                o.gap = c.gap;
                runs.push(...old.splice(0, take));
                if (next === Infinity) return void this.finish();
                const [{ block, unit, forced, gap, offset }] = old;
                this.cursor = { block, unit, forced, gap, offset };
                return;
            }
        }
        const { run, next: following } = this.lay(c);
        runs.push(run);
        if (following) this.cursor = following;
        else this.finish();
    }

    finish() {
        this.cursor = null;
        this.old = [];
        this.dirty = [];
    }

    /**
     * The page that begins at unit `unit` of block `block`, and where the next
     * begins. `forced`: a break is why it begins there, so the space above it
     * stays; `gap` is the room before it. A page is `{ block, unit, forced, gap,
     * offset, used, head, notes, more }`: `used` the height of the table rows
     * shown again on it, `head` how many, and `more` how many pages what is
     * higher than one goes on over.
     */
    lay({ block, unit, forced, gap, offset }) {
        const { parts, room, size } = this, first = this.measure.of(parts[block]), start = first.units[unit], units = [];
        const again = start.head <= room * 0.4 ? start.head : 0;
        let base = again - (forced ? start.top : start.ink), b = block, u = unit, broken = false, next = null;
        // Up to the first that does not fit; that one is looked at too, for what it is kept with.
        for (let m = first; ;) {
            if (u === m.units.length) {
                if (++b === parts.length) break;
                base += m.height;
                m = this.measure.of(parts[b]);
                u = 0;
                continue;
            }
            const it = m.units[u], one = { it, block: b, unit: u, base };
            if (units.length && (it.breaks || units.at(-1).it.ends)) {
                next = one;
                broken = true;
                break;
            }
            units.push(one);
            if (units.length > 1 && base + it.bottom > room + NEAR) break;
            u++;
        }
        // Where the page is cut when that is between two units: what goes on at both sides of it goes on from there.
        let cut = 0;
        /** How many of the units there are on the page when it is `limit` high. */
        const fill = (limit) => {
            let i = 1;
            while (i < units.length && units[i].base + units[i].it.bottom <= limit + NEAR) i++;
            cut = limit;
            if (i === units.length) return i;
            let j = i;
            while (j > 0 && (!units[j].it.ok || units[j - 1].it.keep)) j--;
            if (j && j < i) cut = Infinity;
            return j || i;
        };
        const notesOf = (n) => units.slice(0, n).flatMap((x) => x.it.notes), most = room * 0.7;
        let n = fill(room), notes = notesOf(n);
        while (notes.length) {
            const left = room - Math.min(notes.reduce((sum, t) => sum + this.noteHeight(t), NOTES_EDGE), most), last = units[n - 1];
            if (last.base + last.it.bottom <= left + NEAR) break;
            const fewer = fill(Math.max(8, left));
            if (fewer >= n) break;
            n = fewer;
            notes = notesOf(n);
        }
        if (n < units.length) {
            next = units[n];
            broken = false;
        }
        const last = units[n - 1], more = Math.max(0, Math.ceil((last.base + last.it.bottom - room - 1) / size.height));
        const run = { block, unit, forced, gap, offset: offset ?? this.offsetOf(start), used: again, head: again ? 1 : 0, row: start.row || 0, notes, more };
        if (!next) return { run, next: null };
        const ink = next.base + next.it.ink, top = broken ? next.base + next.it.top : next.it.inside ? Math.max(last.base + last.it.bottom, Math.min(ink, cut)) : ink;
        return { run, next: { block: next.block, unit: next.unit, forced: broken, gap: Math.round(((more + 1) * (size.height + DESK) - top) * 100) / 100 } };
    }

    offsetOf(unit) { return typeof unit.at === 'function' ? unit.at() : unit.at; }

    /** The pages by position, from the runs that are laid and those that still stand as they were. */
    assemble() {
        const { doc } = this.editor.session, starts = doc.childStarts(), pages = this.pages = [];
        let serial = 0;
        for (const r of [...this.runs, ...this.old]) {
            const from = pages.length ? starts[r.block] + r.offset : 0;
            if (pages.length) pages.at(-1).to = from;
            const page = { from, to: doc.inside, row: r.row, notes: r.notes, first: serial, of: null, shift: 0, run: r };
            pages.push(page);
            serial += r.notes.length;
            for (let k = 1; k <= r.more; k++) pages.push({ from, to: from, row: r.row, notes: [], first: serial, of: page, shift: k, run: r });
        }
    }

    /** Open the gaps and draw the sheets. */
    show() {
        const { view } = this.editor, gaps = this.pages.filter((p, i) => i && !p.of).map(({ from, run }) => ({ pos: from, height: run.gap, ...(run.row ? { row: run.row } : {}), ...(run.head ? { head: run.head } : {}) }));
        const alike = (a, b) => a.pos === b.pos && a.height === b.height && a.row === b.row && a.head === b.head;
        if (gaps.length !== view.gaps.length || gaps.some((g, i) => !alike(g, view.gaps[i]))) view.setGaps(gaps);
        this.draw();
    }

    // ── Notes ──

    noteHeight(text) {
        let height = this.noteHeights.get(text);
        if (height === undefined) {
            const probe = h('div.sheet', { style: 'visibility: hidden; height: 0' }, this.notesElement([text], 0));
            this.sheets.append(probe);
            height = probe.querySelector('p').getBoundingClientRect().height + 3;
            probe.remove();
            this.noteHeights.set(text, height);
        }
        return height;
    }

    notesElement(notes, first) {
        const { left, right, bottom } = this.size;
        return h('div.notes', { style: `left: ${left}px; right: ${right}px; bottom: ${bottom}px` }, notes.map((t, i) => h('p', null, h('sup', null, String(first + i + 1)), t || ' ')));
    }

    // ── Drawing ──

    /** The chapter each page is in: the first that begins on it, or the one that goes on. */
    chapters() {
        const { header, footer } = this.settings(), out = [];
        if (!/\{chapter\}/.test(header + footer)) return out;
        for (const c of this.book().chapters) out[this.pageOf(c.pos) - 1] ??= c.name;
        for (let i = 0; i < this.pages.length; i++) out[i] ??= out[i - 1] || '';
        return out;
    }

    /** A sheet with its head, foot and notes, and nothing of the text. */
    sheet(page, i, chapter) {
        const { size, pages } = this, s = this.settings(), about = { page: i + 1, pages: pages.length, title: s.title, chapter };
        const el = h('div.sheet', { style: `width: ${size.width}px; height: ${size.height}px`, dataset: { page: i + 1 } });
        const side = (which, string, style) => h(`div.${which}`, { style: `left: ${size.left}px; right: ${size.right}px; ${style}`, title: which === 'head' ? 'Header: double click to change' : 'Footer: double click to change' },
            headline(i === 0 && !s.firstPage ? '' : string, about).map((t) => h('span', null, t)));
        el.append(side('head', s.header, `top: ${Math.max(8, size.top / 2 - 8)}px`), side('foot', s.footer, `bottom: ${Math.max(8, size.bottom / 2 - 8)}px`));
        if (page.notes.length) el.append(this.notesElement(page.notes, page.first));
        return el;
    }

    draw() {
        const { sheets, pages, size } = this, step = size.height + DESK, high = pages.length * step - DESK, chapters = this.chapters();
        // What is not laid yet is on one long sheet.
        const rest = this.cursor && !this.old.length ? Math.max(size.height, this.editor.host.getBoundingClientRect().height + size.top + size.bottom - high - DESK) : 0;
        this.paper.style.height = `${high + (rest ? rest + DESK : 0)}px`;
        // Only the sheets that say something else are made again.
        const { header, footer, firstPage, title } = this.settings(), all = JSON.stringify([size, header, footer, firstPage, title, /\{pages\}/.test(header + footer) ? pages.length : 0]);
        while (sheets.children.length > pages.length) sheets.lastElementChild.remove();
        pages.forEach((p, i) => {
            const says = `${all}${p.notes.length ? p.first : ''}${JSON.stringify(p.notes)}${chapters[i] || ''}`, old = sheets.children[i];
            if (old && this.drawn[i] === says) return;
            const made = this.sheet(p, i, chapters[i]);
            made.style.top = `${i * step}px`;
            this.drawn[i] = says;
            if (old) old.replaceWith(made);
            else sheets.append(made);
        });
        this.drawn.length = pages.length;
        if (!rest) return;
        // Drawn from nothing that a page is, so that the page that takes its place is made.
        this.drawn.push(null);
        sheets.append(h('div.sheet.rest', { style: `width: ${size.width}px; height: ${rest}px; top: ${pages.length * step}px` }));
    }

    /** The number of the page a position is on, from 1. */
    pageOf(pos) {
        const { pages } = this, past = (p) => p.from < pos || (p.from === pos && !p.row);
        let low = 0, high = pages.length - 1;
        while (low < high) {
            const mid = (low + high + 1) >> 1;
            if (past(pages[mid])) low = mid;
            else high = mid - 1;
        }
        // Of what goes on over several pages it is on the first.
        const p = pages[low];
        return (p?.of ? low - p.shift : low) + 1;
    }
}

export { notesIn };
