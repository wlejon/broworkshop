// complete.js — the list of suggestions while typing, and text suggested ahead of
// the caret. What is in the list comes from sources: the words of the text, a
// language server (lsp/features.js), or an app's own:
//
//   editor.completion.sources.push(async ({ doc, pos, word, from }) => ({
//       items: [{ label: 'forEach', kind: 'method', detail: '(fn)', insert: 'forEach($1)', snippet: true }],
//   }));
//
// An item may also have `doc` (Markdown), `filter` and `sort` texts, its own
// `from` offset, `more` edits made with it, and resolve() for a promise of
// { doc, detail, more } that is only asked for when the item is looked at.

import { mapPos } from './document.js';
import { clock } from './lexer.js';
import * as motion from './motion.js';
import { docHtml, escape, make, placeAt } from './popup.js';
import { insertSnippet, parseSnippet, variables } from './snippets.js';
import { replaceEach } from './typing.js';

const ROWS = 11, WORD = /[\w$\u0080-\uffff]*$/;
const ICONS = { method: 'ƒ', function: 'ƒ', constructor: 'ƒ', field: 'p', property: 'p', variable: 'x', class: 'C', interface: 'I', struct: 'S', module: 'M', enum: 'E', enumMember: 'e', keyword: 'k', snippet: '…', constant: 'c', type: 'T', typeParameter: 'T', file: 'F', folder: 'D', text: 'a', value: 'v', unit: 'u', color: '#', event: '!', operator: '+', reference: '&' };

/** How well a word fits a label: { score, at: indices of its letters }, or null. */
export function fit(label, word) {
    if (!word) return { score: 0, at: [] };
    const low = label.toLowerCase(), want = word.toLowerCase();
    if (low.startsWith(want)) return { score: 1000 - label.length + (label.startsWith(word) ? 100 : 0), at: [...want].map((c, i) => i) };
    const at = [];
    let score = 0, i = 0;
    for (const c of want) {
        // The start of a part of the name is worth more than the next place the letter is.
        let hump = -1, plain = -1;
        for (let k = i; k < low.length; k++) {
            if (low[k] !== c) continue;
            if (plain < 0) plain = k;
            if (k === i || /[_\-$. ]/.test(label[k - 1]) || (label[k] !== low[k] && label[k - 1] === low[k - 1])) { hump = k; break; }
        }
        const k = hump >= 0 ? hump : plain;
        if (k < 0) return null;
        score += (k === i && at.length ? 12 : hump >= 0 ? 10 : 1) - Math.min(5, (k - i) * 0.2);
        at.push(k);
        i = k + 1;
    }
    return at[0] > 0 && !/[_\-$. ]/.test(label[at[0] - 1]) && label[at[0]] === low[at[0]] ? null : { score: score - label.length * 0.1, at };
}

/** The words of the text around the caret. */
export function wordSource({ ed, doc, pos, from, word }) {
    if (!word || !ed.options.suggestWords) return null;
    const seen = new Set(), items = [], until = clock() + 8;
    const read = (a, b) => {
        // No word is cut where a piece begins: up to a line's start, or as far as a word is long.
        a = Math.max(doc.lineStart(doc.lineOf(a)), a - 64);
        for (const m of doc.slice(a, b).matchAll(/[A-Za-z_$\u0080-\uffff][\w$\u0080-\uffff]{2,60}/g)) {
            if (a + m.index === from || seen.has(m[0])) continue;
            seen.add(m[0]);
            items.push({ label: m[0], kind: 'text', low: true });
        }
    };
    // The nearest text first, and further out while there is time: this is done between two letters.
    for (let far = 0; far < 60000 && (!far || clock() < until); far += 5000) {
        if (pos - far > 0) read(Math.max(0, pos - far - 5000), pos - far + (far ? 0 : word.length));
        if (pos + far < doc.length) read(pos + far, Math.min(doc.length, pos + far + 5000));
    }
    return { items };
}

export class Completion {
    constructor(ed) {
        this.ed = ed;
        this.open = false;
        this.sources = [wordSource];
        this.triggers = new Set();
        this.items = [];
        this.index = 0;
        this.asked = 0;
        this.ghost = null;
        Object.assign(ed.own, {
            suggest: () => { this.ask(true); },
            suggestNext: () => this.move(1), suggestPrevious: () => this.move(-1),
            suggestPageDown: () => this.move(ROWS - 1), suggestPageUp: () => this.move(1 - ROWS),
            acceptSuggestion: () => this.accept(), closeSuggest: () => this.close(),
            acceptGhost: () => this.acceptGhost(), dismissGhost: () => this.setGhost(null),
        });
        ed.on('typed', ({ text }) => this.typed(text));
        ed.on('erased', () => { if (this.open) this.typed(''); });
        ed.on('change', (e) => this.changed(e));
        ed.on('select', () => this.moved());
        ed.on('scroll', () => { if (this.open) this.place(); });
        ed.on('blur', () => this.close());
        ed.on('document', () => { this.close(); this.ghost = null; });
        ed.on('dispose', () => clearTimeout(this.timer));
    }

    // The word that ends at the caret.
    context(explicit, trigger) {
        const { ed } = this, { doc } = ed, pos = ed.main.head, start = doc.lineStart(doc.lineOf(pos));
        const word = WORD.exec(doc.slice(Math.max(start, pos - 200), pos))[0];
        return { ed, doc, pos, word, from: pos - word.length, explicit, trigger };
    }

    typed(text) {
        const { ed } = this;
        if (!ed.options.suggest || ed.options.readOnly || !motion.empty(ed.main)) return this.close();
        const c = this.context(false);
        const trigger = this.triggers.has(text) ? text : '';
        if (this.open && !trigger) {
            if (c.from !== this.from || (!c.word && !this.explicit)) return this.close();
            if (!this.incomplete) return this.filter(c.word);
        }
        if (trigger || (c.word && !/^\d/.test(c.word) && /^[\w$\u0080-\uffff]$/.test(text) && !ed.quiet(c.pos - 1)) || this.open) this.ask(false, trigger);
        else this.close();
    }

    async ask(explicit, trigger = '') {
        const c = this.context(explicit, trigger), mine = ++this.asked, { version } = c.doc;
        const lists = this.sources.map((source) => Promise.resolve().then(() => source(c)).catch((e) => { this.ed.emit('error', e); return null; }));
        const got = [];
        // What is there at once is shown at once; slower sources join it.
        await Promise.all(lists.map(async (p, n) => {
            const list = await p;
            if (mine !== this.asked || !list || !list.items.length) return;
            const now = this.context(explicit, trigger);
            if (now.from !== c.from || this.ed.doc !== c.doc || (now.pos < c.pos && version !== c.doc.version)) return;
            got[n] = list;
            this.from = c.from;
            this.explicit = explicit || !!trigger;
            this.incomplete = got.some((l) => l && l.incomplete);
            const known = new Set(got.flatMap((l) => (l ? l.items.filter((i) => !i.low).map((i) => i.label) : [])));
            this.all = got.flatMap((l) => (l ? l.items.filter((i) => !i.low || !known.has(i.label)) : []));
            this.filter(now.word);
        }));
        if (mine === this.asked && !got.some(Boolean)) this.close();
    }

    filter(word) {
        const list = [];
        for (const item of this.all) {
            const f = fit(item.filter || item.label, word);
            if (f) list.push({ item, at: item.filter && item.filter !== item.label ? [] : f.at, score: f.score - (item.low ? 500 : 0) });
        }
        list.sort((a, b) => b.score - a.score || ((a.item.sort || a.item.label) < (b.item.sort || b.item.label) ? -1 : 1));
        // A word that is already whole needs no list of itself.
        if (!list.length || (list.length === 1 && !this.explicit && list[0].item.label === word)) return this.hide();
        this.items = list;
        this.index = Math.max(0, list.findIndex((x) => x.item.preselect && x.score >= list[0].score));
        this.open = true;
        this.render();
    }

    render() {
        const { ed } = this;
        if (!this.el) {
            this.el = make('div', 'ce-popup ce-suggest');
            this.list = make('div', 'ce-list');
            this.list.setAttribute('role', 'listbox');
            this.about = make('div', 'ce-doc');
            this.el.append(this.list, this.about);
            this.el.addEventListener('wheel', (e) => { if (e.target.closest('.ce-list')) { e.preventDefault(); this.move(Math.sign(e.deltaY) * 3, false); } });
            this.list.addEventListener('mousedown', (e) => {
                e.preventDefault();
                const row = e.target.closest('.ce-item');
                if (row) { this.index = Number(row.dataset.index); this.accept(); }
            });
        }
        const first = Math.max(0, Math.min(this.index - (ROWS >> 1), this.items.length - ROWS));
        this.list.innerHTML = this.items.slice(first, first + ROWS).map(({ item, at }, k) => {
            const i = first + k, hit = new Set(at);
            const name = [...item.label].map((c, n) => (hit.has(n) ? `<b>${escape(c)}</b>` : escape(c))).join('').replace(/<\/b><b>/g, '');
            return `<div class="ce-item${i === this.index ? ' on' : ''}" role="option" aria-selected="${i === this.index}" data-index="${i}"><span class="kind">${escape(ICONS[item.kind] || '·')}</span><span class="name">${name}</span><span class="more">${escape(item.detail || '')}</span></div>`;
        }).join('');
        this.describe();
        this.place();
        const now = this.items[this.index].item;
        if (this.said !== now) { this.said = now; ed.announce(now.label); }
    }

    place() { placeAt(this.ed, this.el, Math.min(this.from, this.ed.doc.length)); }

    describe() {
        const { item } = this.items[this.index];
        if (item.resolve && !item.asked) {
            item.asked = true;
            clearTimeout(this.timer);
            this.timer = setTimeout(() => item.resolve().then((more) => {
                Object.assign(item, more);
                if (this.open && this.items[this.index] && this.items[this.index].item === item) { this.describe(); this.place(); }
            }, () => {}), 60);
        }
        const html = docHtml(item.doc);
        this.about.innerHTML = html;
        this.about.style.display = html ? '' : 'none';
    }

    move(by, wrap = true) {
        const n = this.items.length;
        this.index = wrap && Math.abs(by) === 1 ? (this.index + by + n) % n : Math.max(0, Math.min(n - 1, this.index + by));
        this.render();
    }

    async accept() {
        if (!this.open) return false;
        const { ed } = this, { item } = this.items[this.index], c = this.context(false);
        const { from } = this;
        this.close();
        const text = item.insert ?? item.label, a = item.from !== undefined ? Math.min(item.from, from) : from;
        ed.doc.seal();
        if (item.snippet && ed.selections.length === 1) await insertSnippet(ed, text, a, c.pos);
        else replaceEach(ed, (s) => ({ from: Math.max(0, s.head - (c.pos - a)), to: s.head, text: item.snippet ? parseSnippet(text, variables(ed)).text : text }));
        const { version } = ed.doc;
        // An import that the item needs is above it: put in after it, and undone with it.
        let { more } = item;
        if (!more && item.resolve) more = ((await item.resolve().catch(() => null)) || {}).more;
        const above = (more || []).filter((e) => e.to <= a);
        if (above.length && ed.doc.version === version) ed.edit(above, { join: true, reveal: false });
        ed.emit('completed', { item });
    }

    // The list goes away when the caret leaves the word it is for.
    moved() {
        if (this.ghost && this.ed.main.head !== this.ghost.pos) this.setGhost(null);
        if (!this.open) return;
        const { head } = this.ed.main;
        if (head < this.from || this.context(false).from !== this.from) this.close();
    }

    close() {
        this.asked++;
        return this.hide();
    }

    // Out of sight, but what a slower source still has to say may bring it back.
    hide() {
        if (!this.open) return false;
        this.open = false;
        this.said = null;
        this.el.remove();
    }

    // ── Text ahead of the caret ─────────────────────────────────────────────

    /** Suggest text at the caret, shown faint until Tab takes it: setGhost('...') or setGhost(null). */
    setGhost(text) {
        const { ed } = this;
        if (!text && !this.ghost) return false;
        if (this.more) { this.more(); this.more = null; }
        this.ghost = null;
        if (text) {
            const pos = ed.main.head, [first, ...rest] = text.split('\n');
            this.ghost = { pos, text };
            ed.setInlays('ghost', first ? [{ pos, text: first, kind: 'ghost', after: true }] : []);
            if (rest.length) this.more = ed.addBlock({ pos, rows: rest.length, lines: rest });
        } else ed.setInlays('ghost', []);
    }

    // Typing what is suggested leaves the rest of it.
    changed({ edits }) {
        const { ghost } = this;
        if (!ghost) return;
        const [e] = edits;
        const rest = edits.length === 1 && e.from === ghost.pos && e.to === e.from && ghost.text.startsWith(e.text) ? ghost.text.slice(e.text.length) : null;
        ghost.pos = mapPos(ghost.pos, edits, 1);
        this.setGhost(null);
        if (rest) Promise.resolve().then(() => { if (this.ed.main.head === e.from + e.text.length) this.setGhost(rest); });
    }

    acceptGhost() {
        const { ghost } = this;
        if (!ghost) return false;
        this.setGhost(null);
        this.ed.doc.seal();
        replaceEach(this.ed, (s, i) => (i === this.ed.mainIndex ? { text: ghost.text } : null));
    }
}
