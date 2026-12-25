// view.js — a session's document on the page, and which place on the page is
// which in the document.
//
// Every node has a part: its element (`dom`), the element its children go in
// (`hold`), and either `kids`, the parts of its children, or `runs`, the pieces
// of its line of text. After a change only the parts whose node is another one
// are touched, so a letter typed changes one text node.
//
// `setGaps` opens room before positions, between blocks or in the middle of a
// line of text: a word processor puts its page breaks there. `setFloats` draws
// blocks further down than they stand, with what follows closed up. `say` shows what
// the program works out from the document and the document does not hold: the
// number of a heading, the words of a reference, a table of contents.

import { Place, text } from '/lib/prose/node.js';
import { sameAttrs, sameMarks } from '/lib/prose/schema.js';
import { Selection } from '/lib/prose/selection.js';
import { DRESSES, SHAPES } from '/lib/prose/html.js';
import { checkView } from '/lib/prose/check.js';
import { codeEditor } from '/lib/code/index.js';

const HTML = document.createElement('div');

/** An element of what `SHAPES` says; gives it and the element for its children. */
function make([tag, attrs, ...kids]) {
    const el = document.createElement(tag);
    let hold = null;
    for (const k in attrs) if (attrs[k] != null) el.setAttribute(k, attrs[k]);
    for (const k of kids) {
        if (k === 0) hold = el;
        else if (Array.isArray(k)) {
            const inner = make(k);
            el.appendChild(inner.dom);
            hold = hold || inner.hold;
        } else if (k.html !== undefined) {
            HTML.innerHTML = k.html;
            while (HTML.firstChild) el.appendChild(HTML.firstChild);
        } else el.appendChild(document.createTextNode(String(k)));
    }
    return { dom: el, hold };
}

/** Kinds whose element only has its attributes changed when the node's change. */
const PATCHED = new Set(['paragraph', 'heading', 'quote', 'list', 'item', 'row', 'cell']);

/** Highlights are shared by every view of the page. */
const painted = new Map();

function highlight(name) {
    let h = painted.get(name);
    if (!h) {
        painted.set(name, h = new Highlight());
        h.priority = { 'found-here': 3, found: 2, comment: 1 }[name] || 0;
        CSS.highlights.set(`prose-${name}`, h);
    }
    return h;
}

export class View {
    /** `host` is the editable element; `options.code` are options for the code blocks' editors. */
    constructor(host, session, options = {}) {
        this.host = host;
        this.session = session;
        this.options = options;
        /** Elements and text nodes of parts and runs: `{ part, run }`. */
        this.owners = new WeakMap();
        this.gaps = [];
        this.gapEls = new Map();
        this.floats = [];
        this.floating = new Set();
        this.ranges = new Map();
        this.picked = [];
        this.root = { node: session.doc, dom: host, hold: host, parent: null, kids: [], runs: null };
        this.owners.set(host, { part: this.root });
        this.kids(this.root, session.doc);
        this.offs = [
            session.on('change', (e) => {
                this.gaps = this.gaps.map((g) => ({ ...g, pos: e.mapping.map(g.pos) }));
                this.floats = this.floats.map((f) => ({ ...f, pos: e.mapping.map(f.pos) }));
                this.update();
            }),
            session.on('decorations', (name) => this.paint(name)),
        ];
    }

    // ── Drawing ──

    update() {
        this.root.node = this.session.doc;
        this.kids(this.root, this.session.doc);
        if (this.gaps.length) this.setGaps(this.gaps, true);
        if (this.floating.size) this.setFloats(this.floats);
        for (const name of this.session.layers.keys()) this.paint(name);
        for (const name of this.ranges.keys()) if (!this.session.layers.has(name)) this.paint(name);
        this.showPicked();
    }

    /** Draw everything again, after the page was changed by something else. */
    rebuild() {
        for (const p of this.root.kids) this.drop(p);
        while (this.host.firstChild) this.host.removeChild(this.host.firstChild);
        this.gapEls.clear();
        this.root.kids = [];
        this.update();
    }

    create(node, parent) {
        const { dom, hold } = make(SHAPES[node.type](node)), part = { node, dom, hold, parent, kids: null, runs: null, editor: null };
        this.owners.set(dom, { part });
        if (node.type === 'code') this.createCode(part);
        else if (node.isTextblock) {
            this.owners.set(hold, { part });
            part.runs = [];
            this.runs(part, node);
        } else if (hold) {
            this.owners.set(hold, { part });
            part.kids = [];
            this.kids(part, node);
        } else dom.setAttribute('contenteditable', 'false');
        const still = node.type === 'figure' && node.attrs.source ? '.prose-drawn' : node.type === 'table' && node.attrs.caption !== null ? 'caption' : null;
        if (still) [...dom.children].find((c) => c.matches(still)).setAttribute('contenteditable', 'false');
        return part;
    }

    fits(part, node) {
        const old = part.node;
        if (old.type !== node.type) return false;
        if (node.type === 'code') return old.attrs.language === node.attrs.language;
        if (sameAttrs(old.attrs, node.attrs)) return true;
        return PATCHED.has(node.type) && SHAPES[node.type](node)[0] === part.dom.tagName.toLowerCase();
    }

    refresh(part, node) {
        if (part.node === node) return;
        const old = part.node;
        part.node = node;
        if (!sameAttrs(old.attrs, node.attrs) && PATCHED.has(node.type)) {
            const a = SHAPES[node.type](old)[1], b = SHAPES[node.type](node)[1];
            for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
                if (a[k] === b[k]) continue;
                if (b[k] == null) part.dom.removeAttribute(k);
                else part.dom.setAttribute(k, b[k]);
            }
        }
        if (node.type === 'code') this.refreshCode(part);
        else if (part.runs) this.runs(part, node);
        else if (part.kids) this.kids(part, node);
    }

    drop(part) {
        if (part.editor) part.editor.dispose();
        for (const k of part.kids || []) this.drop(k);
    }

    /** Make the parts of `part` those of the children of `node`. */
    kids(part, node) {
        const old = part.kids, next = node.children, made = new Array(next.length);
        let a = 0, oldEnd = old.length, newEnd = next.length;
        while (a < oldEnd && a < newEnd && old[a].node === next[a]) {
            made[a] = old[a];
            a++;
        }
        while (oldEnd > a && newEnd > a && old[oldEnd - 1].node === next[newEnd - 1]) made[--newEnd] = old[--oldEnd];
        const free = old.slice(a, oldEnd), held = new Set(free.map((p) => p.node));
        const take = (test) => {
            const i = free.findIndex(test);
            return i < 0 ? null : free.splice(i, 1)[0];
        };
        // Those that only moved first, so that no other takes them.
        for (let i = a; i < newEnd; i++) made[i] = held.has(next[i]) ? take((p) => p.node === next[i]) : null;
        for (let i = a; i < newEnd; i++) {
            if (made[i]) continue;
            const p = made[i] = take((o) => this.fits(o, next[i])) || this.create(next[i], part);
            this.refresh(p, next[i]);
        }
        for (const p of free) {
            this.drop(p);
            p.dom.remove();
        }
        part.kids = made;
        let at = a > 0 ? made[a - 1].dom.nextSibling : part.hold.firstChild;
        for (let i = a; i < newEnd; i++) {
            while (at && this.isGap(at)) at = at.nextSibling;
            if (at === made[i].dom) at = at.nextSibling;
            else part.hold.insertBefore(made[i].dom, at);
        }
    }

    isGap(el) { return el.nodeType === 1 && el.hasAttribute('data-gap'); }

    /** What a line of text is drawn as: texts, atoms, and gaps between. */
    pieces(node, gaps) {
        const out = [];
        let at = 0;
        const cuts = [...gaps];
        for (const c of node.children) {
            const end = at + c.size;
            let from = at;
            while (cuts.length && cuts[0].at < end) {
                const { at: cut, height } = cuts.shift();
                if (cut > from && c.isText) {
                    out.push({ kind: 'text', text: c.text.slice(from - at, cut - at), start: from, size: cut - from, marks: c.marks, node: c });
                    from = cut;
                }
                out.push({ kind: 'gap', height, start: from, size: 0, marks: [] });
            }
            if (c.isText) out.push({ kind: 'text', text: c.text.slice(from - at), start: from, size: end - from, marks: c.marks, node: c });
            else out.push({ kind: 'atom', start: at, size: 1, marks: c.marks, node: c });
            at = end;
        }
        return out;
    }

    runs(part, node) {
        const next = this.pieces(node, part.cuts || []), old = part.runs, { hold } = part;
        const stays = (o, n) => o.kind === n.kind && sameMarks(o.marks, n.marks)
            && (o.kind !== 'atom' || (o.node.type === n.node.type && sameAttrs(o.node.attrs, n.node.attrs)));
        let same = 0, end = old.length, nextEnd = next.length;
        while (same < end && same < nextEnd && stays(old[same], next[same])) same++;
        while (end > same && nextEnd > same && stays(old[end - 1], next[nextEnd - 1])) {
            end--;
            nextEnd--;
        }
        const keep = (o, n) => {
            if (n.kind === 'text' && o.dom.data !== n.text) o.dom.data = n.text;
            if (n.kind === 'gap' && o.height !== n.height) o.dom.style.height = `${n.height}px`;
            n.dom = o.dom;
            n.top = o.top;
            n.told = o.told;
            this.owners.set(n.dom, { part, run: n });
        };
        for (let i = 0; i < same; i++) keep(old[i], next[i]);
        for (let i = 0; i < old.length - end; i++) keep(old[end + i], next[nextEnd + i]);
        for (let i = same; i < end; i++) old[i].top.remove();
        const before = nextEnd < next.length ? next[nextEnd].top : part.filler || null;
        for (let i = same; i < nextEnd; i++) {
            const n = next[i];
            this.createRun(part, n);
            hold.insertBefore(n.top, before);
        }
        part.runs = next;
        // A line with nothing in it, or a break at its end, needs an element for the caret to stand at.
        const open = !next.length || (next.at(-1).kind === 'atom' && next.at(-1).node.type === 'break');
        if (open && !part.filler) hold.appendChild(part.filler = document.createElement('br'));
        else if (!open && part.filler) {
            part.filler.remove();
            part.filler = null;
        }
    }

    createRun(part, run) {
        if (run.kind === 'text') run.dom = document.createTextNode(run.text);
        else if (run.kind === 'gap') run.dom = gapElement('span', run.height);
        else {
            run.dom = make(SHAPES[run.node.type](run.node)).dom;
            if (run.node.type !== 'break') run.dom.setAttribute('contenteditable', 'false');
        }
        this.owners.set(run.dom, { part, run });
        run.top = run.dom;
        for (let i = run.marks.length - 1; i >= 0; i--) {
            const { dom } = make(DRESSES[run.marks[i].type](run.marks[i].attrs));
            dom.appendChild(run.top);
            run.top = dom;
        }
    }

    /** Draw a line of text again from nothing, after something else wrote in it. */
    redraw(part) {
        part.runs = [];
        part.filler = null;
        while (part.hold.firstChild) part.hold.removeChild(part.hold.firstChild);
        this.runs(part, part.node);
    }

    // ── Code blocks ──

    createCode(part) {
        part.dom.setAttribute('contenteditable', 'false');
        part.dom.classList.add('prose-code');
        while (part.dom.firstChild) part.dom.removeChild(part.dom.firstChild);
        const box = document.createElement('div');
        part.dom.appendChild(part.hold = box);
        const editor = part.editor = codeEditor(box, {
            minimap: false, lineNumbers: false, folding: false, scrollBeyond: false, wrap: true,
            ...this.options.code, value: part.node.textContent, language: part.node.attrs.language || 'text', readOnly: this.session.readOnly,
        });
        const size = () => {
            const rows = Math.max(1, editor.view.layout.totalRows), height = `${Math.ceil(rows * editor.view.lineHeight) + 8}px`;
            if (box.style.height !== height) box.style.height = height;
        };
        part.size = size;
        size();
        // Its lines are wrapped once it is on the page and has a width.
        requestAnimationFrame(() => { if (box.isConnected) size(); });
        editor.on('change', () => {
            size();
            this.takeCode(part);
            this.takeCodeSelection(part);
        });
        editor.on('select', () => this.takeCodeSelection(part));
    }

    /** The caret in a code editor is that of the session while one types there. */
    takeCodeSelection(part) {
        const { editor } = part;
        if (part.filling || !editor.focused || editor.value !== part.node.textContent) return;
        const start = this.startOf(part) + 1, sel = Selection.text(start + editor.main.anchor, start + editor.main.head);
        if (!sel.equals(this.session.selection)) this.session.select(sel);
    }

    /** What was typed in the code editor, put in the document: the stretch that is not the same. */
    takeCode(part) {
        if (part.filling) return;
        const was = part.node.textContent, now = part.editor.value;
        if (was === now) return;
        let a = 0, b = was.length, c = now.length;
        while (a < b && a < c && was[a] === now[a]) a++;
        while (b > a && c > a && was[b - 1] === now[c - 1]) {
            b--;
            c--;
        }
        const start = this.startOf(part) + 1, { tr } = this.session;
        tr.splice([start + a, start + b, ...(c > a ? [text(now.slice(a, c))] : [])]).set('group', 'code').set('outright', true);
        this.session.dispatch(tr);
    }

    refreshCode(part) {
        const want = part.node.textContent;
        if (!part.editor || part.editor.value === want) return;
        part.filling = true;
        part.editor.value = want;
        part.filling = false;
        part.size();
    }

    // ── What is said ──

    /**
     * What stands at nodes without the document holding it: `[{ pos, number,
     * html }]` in the order of the document, for the kinds in `SPOKEN`. A node
     * that is not in the list says nothing. Gives the top blocks whose elements
     * changed, as a set of indices.
     */
    say(list) {
        const changed = new Set();
        let i = 0, top = 0;
        const tell = (own, type, now) => {
            const was = own.told || null;
            if (was === now || (was && now && was.number === now.number && was.html === now.html)) return;
            changed.add(top);
            own.told = now;
            const label = type === 'heading' || type === 'formula' ? own.dom : type === 'figure' ? own.hold : type === 'table' ? [...own.dom.children].find((c) => c.tagName === 'CAPTION') : null;
            if (label && (was?.number || null) !== (now?.number || null)) {
                if (now?.number) label.setAttribute('data-number', now.number);
                else label.removeAttribute('data-number');
            }
            if ((was?.html || '') === (now?.html || '')) return;
            const box = type === 'figure' ? own.dom.querySelector('.prose-drawn') : own.dom;
            if (box) box.innerHTML = now?.html || '';
            own.rows = null;
        };
        const take = (pos) => (i < list.length && list[i].pos === pos ? list[i++] : null);
        const visit = (part, pos) => {
            const first = i;
            tell(part, part.node.type, take(pos));
            let deep = false;
            if (part.kids) {
                let at = pos + 1;
                for (const k of part.kids) {
                    const end = at + k.node.size;
                    if (k.says || (i < list.length && list[i].pos < end)) deep = visit(k, at) || deep;
                    at = end;
                }
            } else for (const r of part.runs || []) {
                if (r.kind !== 'atom') continue;
                tell(r, r.node.type, take(pos + 1 + r.start));
            }
            return part.says = deep || i > first;
        };
        let at = 0;
        this.root.kids.forEach((k, index) => {
            const end = at + k.node.size;
            top = index;
            if (k.says || (i < list.length && list[i].pos < end)) visit(k, at);
            at = end;
        });
        return changed;
    }

    // ── Gaps ──

    /**
     * Room before positions: `[{ pos, height }]`. In front of a row, `head` is how
     * many of its table's first rows are shown again after the room; in a listing,
     * `row` is the line of it that the room is before. `quiet` when only the page
     * changed under the old ones.
     */
    setGaps(gaps, quiet = false) {
        this.gaps = gaps;
        const { doc } = this.session, lines = new Map(), used = new Set(), listings = new Map();
        for (const g of gaps) {
            if (g.pos < 0 || g.pos > doc.inside) continue;
            const place = new Place(doc, g.pos);
            if (place.parent.isTextblock) {
                const start = place.start();
                if (!lines.has(start)) lines.set(start, []);
                lines.get(start).push({ at: g.pos - start, height: g.height });
                continue;
            }
            const part = this.partAt(g.pos);
            if (!part) continue;
            if (g.row && part.node.type === 'listing') {
                if (!listings.has(part)) listings.set(part, []);
                listings.get(part).push(g);
                continue;
            }
            used.add(part);
            const isRow = part.node.type === 'row';
            let els = this.gapEls.get(part);
            if (!els) this.gapEls.set(part, els = [isRow ? gapRow(place.parent) : gapElement('div', g.height)]);
            (isRow ? els[0].firstChild : els[0]).style.height = `${g.height}px`;
            for (const old of els.splice(1)) old.remove();
            if (els[0].nextSibling !== part.dom) part.dom.parentNode.insertBefore(els[0], part.dom);
            if (isRow && g.head) {
                for (const k of part.parent.kids.slice(0, g.head)) {
                    const again = k.dom.cloneNode(true);
                    for (const [name, value] of [['data-gap', 'head'], ['contenteditable', 'false'], ['aria-hidden', 'true']]) again.setAttribute(name, value);
                    part.dom.parentNode.insertBefore(again, part.dom);
                    els.push(again);
                }
            }
        }
        for (const [part, els] of this.gapEls) {
            if (used.has(part)) continue;
            for (const el of els) el.remove();
            this.gapEls.delete(part);
        }
        for (const part of new Set([...(this.listed || []), ...listings.keys()])) openRows(part, listings.get(part) || []);
        this.listed = [...listings.keys()];
        const cutNow = new Set();
        for (const [start, cuts] of lines) {
            const part = this.partAt(start - 1);
            if (!part?.runs) continue;
            cutNow.add(part);
            if (sameAttrs(part.cuts || [], cuts)) continue;
            part.cuts = cuts;
            this.runs(part, part.node);
        }
        for (const part of this.cut || []) {
            if (cutNow.has(part) || !part.cuts) continue;
            part.cuts = null;
            if (part.dom.isConnected) this.runs(part, part.node);
        }
        this.cut = cutNow;
        if (!quiet) for (const name of this.session.layers.keys()) this.paint(name);
    }

    /**
     * Blocks drawn away from where they stand: `[{ pos, by, height }]`, `by` px
     * lower, with what follows a block of that height where the block would be.
     * The room it is drawn in is a gap's.
     */
    setFloats(floats) {
        this.floats = floats;
        const now = new Map();
        for (const f of floats) {
            const part = this.partAt(f.pos);
            if (part) now.set(part, { position: 'relative', top: `${f.by}px`, 'margin-bottom': `${-f.height}px` });
        }
        for (const part of this.floating) if (!now.has(part)) for (const k of ['position', 'top', 'margin-bottom']) part.dom.style.removeProperty(k);
        for (const [{ dom }, look] of now) for (const k in look) if (dom.style.getPropertyValue(k) !== look[k]) dom.style.setProperty(k, look[k]);
        this.floating = new Set(now.keys());
    }

    // ── Places ──

    /** The part of the node that starts at `pos`. */
    partAt(pos) {
        let part = this.root, start = 0;
        while (part.kids) {
            const [i, offset] = part.node.childAt(pos - start), at = start + offset, kid = part.kids[i];
            if (!kid) return null;
            if (at === pos) return kid;
            part = kid;
            start = at + 1;
        }
        return null;
    }

    /** The part of the line of text around `pos`, and where its content starts. */
    lineAt(pos) {
        const place = new Place(this.session.doc, pos);
        return place.parent.isTextblock ? { part: this.partAt(place.before()), start: place.start() } : null;
    }

    /** The position before the node of a part. */
    startOf(part) {
        let pos = 0;
        for (let p = part; p.parent; p = p.parent) {
            pos += p.parent.node.childStarts()[p.parent.kids.indexOf(p)] ?? p.parent.node.inside;
            if (p.parent.parent) pos++;
        }
        return pos;
    }

    /** Where a position is on the page: `{ node, offset }`, or null inside a code block. */
    domAt(pos) {
        const line = this.lineAt(pos);
        if (!line) return this.domBetween(pos);
        const { part, start } = line, at = pos - start;
        if (!part?.runs) return null;
        let best = null;
        for (const run of part.runs) {
            if (run.start > at) break;
            if (run.start + run.size < at) continue;
            // The end of a text goes before the start of the next, but past a gap one is on the next page.
            if (run.kind === 'gap') best = null;
            else if (run.kind === 'text' && (!best || best.run.kind !== 'text')) best = { run, node: run.dom, offset: at - run.start };
            else if (run.kind === 'atom' && !best) best = { run, node: part.hold, offset: indexIn(run.top) + (at > run.start ? 1 : 0) };
        }
        return best ? { node: best.node, offset: best.offset } : { node: part.hold, offset: 0 };
    }

    /** A position between blocks. */
    domBetween(pos) {
        const part = this.partAt(pos), { doc } = this.session;
        if (part) return { node: part.dom.parentNode, offset: indexIn(part.dom) };
        const place = new Place(doc, pos), around = place.depth ? this.partAt(place.before()) : this.root;
        return around?.hold ? { node: around.hold, offset: around.hold.childNodes.length } : null;
    }

    /** The position of a place on the page, or null when it is not the document's. */
    posAt(node, offset) {
        if (!this.host.contains(node)) return null;
        const own = this.owners.get(node);
        if (own?.run) {
            const start = this.startOf(own.part) + 1 + own.run.start;
            return start + (own.run.kind === 'text' ? Math.min(offset, own.run.size) : 0);
        }
        let el = node;
        while (el && !this.owners.has(el)) el = el.parentNode;
        const { part, run } = this.owners.get(el), start = part === this.root ? 0 : this.startOf(part) + 1;
        if (run) return start + run.start;      // in an atom
        // Between the pieces of a line or the blocks of a block: past all that lie before the place.
        let pos = 0;
        for (const r of part.runs || []) {
            if (!liesBefore(r.dom, node, offset)) break;
            pos = r.start + r.size;
        }
        for (const k of part.kids || []) {
            if (!liesBefore(k.dom, node, offset)) break;
            pos += k.node.size;
        }
        return part.runs || part.kids ? start + pos : start - 1;
    }

    /** Where the caret is on the page at a position, in window coordinates, or null when it is not drawn. */
    rectAt(pos) {
        const at = this.domAt(pos);
        if (!at) return this.partAt(new Place(this.session.doc, pos).before())?.dom.getBoundingClientRect() || null;
        const range = document.createRange();
        range.setStart(at.node, at.offset);
        range.collapse(true);
        const r = range.getBoundingClientRect();
        if (r.height) return r;
        const line = this.lineAt(pos), box = (line ? line.part.hold : this.partAt(pos)?.dom || this.host).getBoundingClientRect();
        return new DOMRect(box.left, box.top, 0, Math.min(box.height, 24));
    }

    /** The page's range over from..to. */
    rangeOf(from, to) {
        const a = this.domAt(from), b = this.domAt(to);
        if (!a || !b) return null;
        const range = document.createRange();
        range.setStart(a.node, a.offset);
        range.setEnd(b.node, b.offset);
        return range;
    }

    /** The position under a point of the window, or null. */
    posAtPoint(x, y) {
        const at = document.caretPositionFromPoint(x, y);
        return at ? this.posAt(at.offsetNode, at.offset) : null;
    }

    /** The element of the node at `pos`. */
    elementAt(pos) {
        const part = this.partAt(pos);
        if (part) return part.dom;
        const line = this.lineAt(pos);
        return line?.part?.runs?.find((r) => r.kind === 'atom' && r.start === pos - line.start)?.dom || null;
    }

    // ── Marks for the eye ──

    paint(name) {
        const h = highlight(name);
        for (const r of this.ranges.get(name) || []) h.delete(r);
        const made = [];
        for (const { from, to } of this.session.decorations(name)) {
            const range = this.rangeOf(from, to);
            if (!range) continue;
            h.add(range);
            made.push(range);
        }
        if (made.length) this.ranges.set(name, made);
        else this.ranges.delete(name);
    }

    /** Show the node or the cells that are selected. */
    showPicked() {
        const { selection: sel, doc } = this.session;
        let els = [];
        if (sel.type === 'node') els = [this.elementAt(sel.from)];
        if (sel.type === 'cells') els = sel.ranges(doc).map(([from]) => this.partAt(from - 1)?.dom);
        els = els.filter(Boolean);
        for (const el of this.picked) if (!els.includes(el)) el.classList.remove('prose-picked');
        for (const el of els) el.classList.add('prose-picked');
        this.picked = els;
        this.host.classList.toggle('prose-has-picked', els.length > 0);
    }

    // ── Selection ──

    /** Put the page's selection where the session's is. */
    writeSelection() {
        const { selection: sel } = this.session, dom = document.getSelection();
        if (!dom || sel.type === 'cells') return;
        const a = this.domAt(sel.anchor), h = this.domAt(sel.head);
        if (!a || !h) return;
        if (dom.anchorNode === a.node && dom.anchorOffset === a.offset && dom.focusNode === h.node && dom.focusOffset === h.offset) return;
        dom.setBaseAndExtent(a.node, a.offset, h.node, h.offset);
    }

    /** What the page's selection is in the document: `{ anchor, head }`, or null when it is somewhere else. */
    readSelection() {
        const dom = document.getSelection();
        if (!dom || !dom.anchorNode) return null;
        const anchor = this.posAt(dom.anchorNode, dom.anchorOffset), head = this.posAt(dom.focusNode, dom.focusOffset);
        return anchor === null || head === null ? null : { anchor, head };
    }

    /** What is wrong with the page, in a sentence, or null. */
    check() { return checkView(this); }

    destroy() {
        for (const off of this.offs) off();
        for (const name of [...this.ranges.keys()]) for (const r of this.ranges.get(name)) highlight(name).delete(r);
        for (const p of this.root.kids) this.drop(p);
        while (this.host.firstChild) this.host.removeChild(this.host.firstChild);
    }
}

/** Whether all of `el` comes before the place `offset` in `node`. */
function liesBefore(el, node, offset) {
    if (!node.contains(el) || node === el) return !!(node.compareDocumentPosition(el) & 2) && !el.contains(node);
    let child = el;
    while (child.parentNode !== node) child = child.parentNode;
    return indexIn(child) < offset;
}

function indexIn(el) {
    let i = 0;
    for (let e = el.previousSibling; e; e = e.previousSibling) i++;
    return i;
}

function gapElement(tag, height) {
    const el = document.createElement(tag);
    el.setAttribute('data-gap', '');
    el.setAttribute('contenteditable', 'false');
    el.setAttribute('style', `display: block; height: ${height}px`);
    return el;
}

/** Room before lines of a listing, whose elements are the program's. */
function openRows(part, gaps) {
    const now = JSON.stringify(gaps.map((g) => [g.row, g.height]));
    if (part.rows === now) return;
    part.rows = now;
    for (const el of [...part.dom.children]) if (el.hasAttribute('data-gap')) el.remove();
    const rows = [...part.dom.children];
    for (const g of gaps) if (rows[g.row]) part.dom.insertBefore(gapElement('div', g.height), rows[g.row]);
}

function gapRow(table) {
    const row = document.createElement('tr'), cell = document.createElement('td');
    row.setAttribute('data-gap', '');
    row.setAttribute('contenteditable', 'false');
    cell.setAttribute('colspan', String(table.children[0].children.reduce((n, c) => n + c.attrs.colspan, 0) || 1));
    row.appendChild(cell);
    return row;
}
