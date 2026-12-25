// find.js — finding and replacing in the text: plain, by whole words, by regular
// expression, in a selection; and going to a line.

import * as motion from './motion.js';
import { ask, make } from './popup.js';
import { LiveMatches, scan } from './scan.js';

const LIMIT = 20000;

/** A search as a RegExp; throws when the pattern is not one. */
export function pattern(query, { regex = false, caseSensitive = false, word = false } = {}) {
    let source = regex ? query : query.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
    if (word) source = `(?<![\\w$])(?:${source})(?![\\w$])`;
    return new RegExp(source, caseSensitive ? 'gm' : 'gim');
}

/** The places in a text that match: [{ from, to, match }], at most `limit`. */
export function findAll(text, re, { from = 0, to = text.length, limit = LIMIT } = {}) {
    const out = [];
    re.lastIndex = from;
    for (let m = re.exec(text); m && m.index <= to && out.length < limit; m = re.exec(text)) {
        const end = m.index + m[0].length;
        if (end > to) break;
        if (m[0]) out.push({ from: m.index, to: end, match: m });
        else re.lastIndex++;
    }
    return out;
}

/** The replacement for a match: $1, $&, $<name>, \n and \t in it stand for what they do. */
export function expand(replacement, m) {
    return replacement.replace(/\$(\$|&|\d{1,2}|<([^>]*)>)|\\([nt\\])/g, (all, d, name, esc) => {
        if (esc) return esc === 'n' ? '\n' : esc === 't' ? '\t' : '\\';
        if (d === '$') return '$';
        if (d === '&') return m[0];
        if (name !== undefined) return (m.groups && m.groups[name]) ?? '';
        return Number(d) < m.length ? m[Number(d)] ?? '' : all;
    });
}

export class Finder {
    constructor(ed) {
        this.ed = ed;
        this.open = false;
        this.query = '';
        this.replacement = '';
        this.regex = this.caseSensitive = this.word = false;
        this.scope = null;          // { from, to }: only in there
        this.matches = [];
        this.current = -1;
        Object.assign(ed.own, {
            find: () => this.show(false),
            replace: () => this.show(true),
            closeFind: () => this.close(),
            nextMatch: () => this.step(1),
            previousMatch: () => this.step(-1),
            nextSelectionMatch: () => { this.take(); return this.step(1); },
            replaceOne: () => this.replaceOne(),
            replaceAll: () => this.replaceAll(),
            selectAllMatches: () => { if (!this.search()) return false; ed.select(this.matches.map((m) => ({ anchor: m.from, head: m.to })), { reveal: false }); ed.focus(); },
            gotoLine: () => { this.gotoLine(); },
        });
        this.live = null;           // what was found, kept right as the text changes
        ed.on('change', ({ edits }) => {
            if (!this.open) { this.live = null; return; }
            if (this.live) { this.live.change(edits, this.range()); this.matches = this.live.list; }
            this.later();
        });
        ed.on('document', () => { this.scope = null; this.matches = []; this.live = null; if (this.open) this.search(); });
        ed.on('select', () => { if (this.open) this.count(); });
        ed.on('resize', () => this.place());
        ed.on('dispose', () => clearTimeout(this.timer));
    }

    build() {
        const { ed } = this;
        const el = this.el = make('div', 'ce-find');
        el.setAttribute('role', 'search');
        const field = (hint, fn) => {
            const f = make('input');
            f.setAttribute('placeholder', hint);
            f.setAttribute('aria-label', hint);
            f.addEventListener('input', () => fn(f.value));
            return f;
        };
        const button = (text, title, fn) => {
            const b = make('button', '', text);
            b.title = title;
            b.setAttribute('aria-label', title);
            // Pressing a button leaves the caret in the field.
            b.addEventListener('mousedown', (e) => e.preventDefault());
            b.addEventListener('click', () => fn(b));
            return b;
        };
        const option = (text, title, name) => button(text, title, (b) => { this[name] = !this[name]; b.classList.toggle('on', this[name]); b.setAttribute('aria-pressed', this[name]); this.search(true); });
        this.input = field('Find', (v) => { this.query = v; this.search(true); });
        this.with = field('Replace', (v) => { this.replacement = v; });
        this.counter = make('span', 'count');
        this.counter.setAttribute('aria-live', 'polite');
        const row = make('div', 'row'), row2 = this.row2 = make('div', 'row');
        this.inScope = button('≡', 'Find in the selection', () => { this.setScope(!this.scope); this.search(); });
        this.options = { caseSensitive: option('Aa', 'Match case', 'caseSensitive'), word: option('ab', 'Whole words', 'word'), regex: option('.*', 'Regular expression', 'regex') };
        row.append(...Object.values(this.options), this.counter, button('↑', 'Previous match', () => this.step(-1)), button('↓', 'Next match', () => this.step(1)), this.inScope, button('×', 'Close', () => this.close()));
        row2.append(button('Replace', 'Replace this match', () => this.replaceOne()), button('All', 'Replace all matches', () => this.replaceAll()));
        el.append(this.input, row, this.with, row2);
        el.addEventListener('keydown', (e) => {
            const mod = e.ctrlKey || e.metaKey;
            if (e.key === 'Escape') this.close();
            else if (e.key === 'Enter' && e.target === this.input) this.step(e.shiftKey ? -1 : 1);
            else if (e.key === 'Enter' && e.target === this.with) { if (mod) this.replaceAll(); else this.replaceOne(); }
            else if (e.key === 'F3') this.step(e.shiftKey ? -1 : 1);
            else if (mod && e.key.toLowerCase() === 'f') this.input.select();
            else if (mod && e.key.toLowerCase() === 'h') this.showReplace(true);
            else if (e.altKey && /^[cwrl]$/i.test(e.key)) ({ c: this.options.caseSensitive, w: this.options.word, r: this.options.regex, l: this.inScope }[e.key.toLowerCase()]).click();
            else return;
            e.preventDefault();
            e.stopPropagation();
        });
        ed.view.overlay.append(el);
    }

    place() {
        if (!this.open) return;
        const { view } = this.ed, w = Math.min(440, view.width - 24);
        this.el.style.width = w + 'px';
        this.el.style.left = Math.max(4, view.width - view.minimap.width - w - 20) + 'px';
    }

    // The word at the caret or the selected text is what to look for.
    take() {
        const { ed } = this, s = ed.main;
        const w = motion.empty(s) ? motion.wordAt(ed.doc, s.head) : { from: motion.from(s), to: motion.to(s) };
        const text = w.to - w.from < 1000 ? ed.doc.slice(w.from, w.to) : '';
        if (!text.trim() || text.includes('\n')) return;
        this.query = this.regex ? text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&') : text;
        if (this.el) this.input.value = this.query;
        this.matches = [];
    }

    show(replacing) {
        const { ed } = this;
        if (!this.el) this.build();
        const lines = ed.doc.lineOf(motion.to(ed.main)) - ed.doc.lineOf(motion.from(ed.main));
        const fresh = !this.open;
        this.open = true;
        this.el.style.display = '';
        if (lines > 0 && fresh) this.setScope(true); else this.take();
        this.showReplace(replacing || (!fresh && this.row2.style.display !== 'none'));
        this.place();
        this.input.value = this.query;
        this.input.focus();
        this.input.select();
        this.search();
    }

    showReplace(on) {
        on = on && !this.ed.options.readOnly;
        this.with.style.display = this.row2.style.display = on ? '' : 'none';
        if (on && this.query) this.with.focus();
    }

    setScope(on) {
        const s = this.ed.main;
        this.live = null;
        this.scope = on && !motion.empty(s) ? { from: motion.from(s), to: motion.to(s) } : null;
        this.ed.setMarks('scope', this.scope ? [{ ...this.scope, fill: 'line', keep: true }] : []);
        this.inScope.classList.toggle('on', !!this.scope);
    }

    close() {
        if (!this.open) return false;
        this.open = false;
        this.el.style.display = 'none';
        if (this.scope) this.live = null;
        this.scope = null;
        this.ed.setMarks('scope', []);
        this.ed.setMarks('find', []);
        this.ed.focus();
    }

    later() {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.search(), 120);
    }

    // Where the selection to search in is now: a mark goes along with the text.
    range() { const list = this.scope && this.ed.marks.get('scope'); return list ? list[0] : null; }

    /** Find every match; `go` moves to the first from where the caret is. Answers how many. */
    search(go = false) {
        clearTimeout(this.timer);
        const { ed } = this;
        let bad = false;
        if (!this.query) this.live = null;
        else {
            // The same search in the same text is still right: changes were told to it.
            const what = [this.query, this.regex, this.caseSensitive, this.word].join('\0');
            if (!this.live || this.live.doc !== ed.doc || this.what !== what) {
                this.live = null;
                try { this.live = new LiveMatches(ed.doc, pattern(this.query, this), { limit: LIMIT, scope: this.range() }); } catch { bad = true; }
                this.what = what;
            }
        }
        this.matches = this.live ? this.live.list : [];
        if (this.input) this.input.classList.toggle('bad', bad);
        if (go && this.matches.length) this.goTo(this.matches.find((m) => m.from >= motion.from(ed.main)) || this.matches[0]);
        this.count();
        return this.matches.length;
    }

    goTo(m) { this.ed.select({ anchor: m.from, head: m.to }, { center: true }); }

    // Which match is selected, and all of them marked.
    count() {
        const { ed, matches } = this, s = ed.main, a = motion.from(s), b = motion.to(s);
        this.current = matches.findIndex((m) => m.from === a && m.to === b);
        // Moving the caret about leaves the marks as they are.
        const key = matches.length + '/' + this.current;
        if (this.open && (this.marked !== matches || this.key !== key || !ed.marks.has('find'))) ed.setMarks('find', matches.map((m, i) => ({ from: m.from, to: m.to, fill: i === this.current ? 'findCurrent' : 'find', ruler: 'find' })));
        this.marked = matches;
        this.key = key;
        if (this.counter) this.counter.textContent =!this.query ? '' : !matches.length ? 'None' : `${this.current < 0 ? '?' : this.current + 1} of ${matches.length}${matches.length >= LIMIT ? '+' : ''}`;
    }

    step(dir) {
        const { ed } = this;
        if (!this.query) { this.take(); if (!this.query) return false; }
        if (!this.search()) return false;
        const a = motion.from(ed.main), b = motion.to(ed.main), list = this.matches;
        const next = dir > 0 ? list.find((m) => m.from >= b && !(m.from === a && m.to === b)) || list[0]
            : list.filter((m) => m.to <= a).pop() || list[list.length - 1];
        this.goTo(next);
    }

    textFor(m) { return this.regex ? expand(this.replacement, m.match) : this.replacement; }

    replaceOne() {
        if (!this.search()) return false;
        if (this.current < 0) { this.step(1); return; }
        const m = this.matches[this.current], text = this.textFor(m);
        this.ed.edit([{ from: m.from, to: m.to, text }], { select: motion.caret(m.from + text.length) });
        this.step(1);
    }

    replaceAll() {
        const { ed } = this;
        if (!this.query) return false;
        this.search();
        const scope = this.range();
        const list = this.matches.length < LIMIT ? this.matches : scan(ed.doc, pattern(this.query, this), scope ? { from: scope.from, to: scope.to, bound: scope.to } : {});
        if (!list.length) return false;
        ed.edit(list.map((m) => ({ from: m.from, to: m.to, text: this.textFor(m) })), { reveal: false });
        ed.announce(`${list.length} replaced`);
        this.search();
    }

    async gotoLine() {
        const { ed } = this, was = ed.getState();
        const read = (text) => { const m = /^\s*(\d+)(?:\s*[:,]\s*(\d+))?/.exec(text); return m ? [Number(m[1]), Number(m[2] || 1)] : null; };
        const answer = await ask(ed, {
            top: true, hint: `Line 1 to ${ed.doc.lines}, or line:column`,
            input: (text) => { const at = read(text); if (at) ed.goTo(...at); },
        });
        const at = answer === null ? null : read(answer);
        if (at) ed.goTo(...at); else ed.setState(was);
    }
}
