// editor.js — the editor itself: a document, its view, the carets in it, and what
// is drawn over the text. codeEditor(element, options) makes one.
//
// Everything a key or a menu does is a command (commands.js): editor.run('undo').
// Events: 'change', 'select', 'state' (undo and saved state), 'scroll', 'focus',
// 'blur', 'paint', 'lexed', 'language', 'save'.

import { commands } from './commands.js';
import { Completion } from './complete.js';
import { Doc, Emitter, mapPos } from './document.js';
import { Finder } from './find.js';
import { Hover } from './hover.js';
import { Input } from './input.js';
import { defaultKeys, Keymap } from './keymap.js';
import { Highlighter, language, languageOf, T } from './lexer.js';
import './languages/index.js';
import * as motion from './motion.js';
import { detectIndent, foldEnd, matchBracket } from './structure.js';
import { installStyle } from './style.js';
import { theme as themeOf } from './themes.js';
import { View } from './view.js';

export const DEFAULTS = {
    value: '', language: '', path: '', folder: '', theme: 'auto', label: '',
    fontSize: 14, lineHeight: 1.5, fontFamily: "'Cascadia Mono', 'JetBrains Mono', 'SF Mono', Menlo, Consolas, 'DejaVu Sans Mono', monospace",
    lineNumbers: true, gutter: true, minimap: true, wrap: false, whitespace: false, indentGuides: true, highlightLine: true,
    scrollBeyond: true, folding: true, readOnly: false,
    tabSize: 4, insertSpaces: true, detectIndentation: true,
    autoClose: true, autoIndent: true, occurrences: true, suggest: true, suggestWords: true,
    keys: [],
};

export class Editor extends Emitter {
    constructor(element, options = {}) {
        super();
        installStyle();
        this.options = { ...DEFAULTS, ...options };
        this.theme = themeOf(this.options.theme);
        this.marks = new Map();       // name → [{ from, to, fill, box, underline, ruler }]
        this.lineStyles = [];         // functions(line) → { fill, bar, sign, signColor, number } | null
        this.column = null;           // { width, text(line) }: what stands before the numbers
        this.semantic = null;         // line → [from, to, type, ...] from a language server
        this.own = Object.create(null); // commands that parts of this editor add
        this.dropAt = -1;
        this.selections = [motion.caret(0)];
        this.mainIndex = 0;
        this.past = [];               // selections to go back to (cursorUndo)
        this.autoClosed = [];         // closing marks that were put in by themselves
        this.indent = { tabs: false, size: this.options.tabSize };
        this.doc = new Doc('');
        this.view = new View(this, element);
        this.setDoc(this.options.doc || new Doc(this.options.value), this.options);
        this.keymap = new Keymap(defaultKeys(), this.options.keys);
        this.input = new Input(this);
        this.finder = new Finder(this);
        this.completion = new Completion(this);
        this.hover = new Hover(this);
        this.scheme = matchMedia('(prefers-color-scheme: light)');
        this.schemeChanged = () => { if (this.options.theme === 'auto') this.setOptions({ theme: 'auto' }); };
        this.scheme.addEventListener('change', this.schemeChanged);
        if (this.options.focus) this.focus();
    }

    // ── The document ────────────────────────────────────────────────────────

    /** Edit another document. `state` is what getState() gave when it was last shown. */
    setDoc(doc, { path = '', language: name = '', state = null } = {}) {
        if (this.offs) for (const off of this.offs) off();
        if (this.hl) this.hl.dispose();
        this.doc = doc;
        this.path = path;
        this.marks.clear();
        this.semantic = null;
        this.past = [];
        this.autoClosed = [];
        this.snippet = this.foldCache = this.rulerKey = null;
        this.selections = [motion.caret(0)];
        this.mainIndex = 0;
        this.lang = name ? language(name) : languageOf(path, doc.line(0));
        this.setIndent();
        this.hl = new Highlighter(doc, this.lang);
        this.view.attach(doc);
        this.offs = [doc.on('change', (e) => this.changed(e)), doc.on('state', () => this.emit('state'))];
        if (state) this.setState(state);
        this.emit('document', { doc });
        this.emit('language', { language: this.lang.name });
        this.selected();
    }

    /** Where the carets, the folds and the scroll are, for setDoc() or setState() later. */
    getState() {
        const { view } = this;
        return { selections: this.selections.map((s) => ({ ...s })), main: this.mainIndex, folds: view.layout.folds.map((f) => ({ ...f })), x: view.scrollX, y: view.scrollY };
    }

    setState(state) {
        for (const f of state.folds || []) if (f.end < this.doc.lines) this.view.layout.fold(f.line, f.end);
        this.select(state.selections, { main: state.main, reveal: false });
        this.view.scrollTo(state.x, state.y);
    }

    get value() { return this.doc.toString(); }
    set value(text) { this.doc.replaceAll(text); }

    get language() { return this.lang.name; }
    set language(name) {
        this.lang = language(name);
        this.hl.setLanguage(this.lang);
        this.semantic = this.foldCache = null;
        this.setIndent();
        this.view.configure();
        this.emit('language', { language: this.lang.name });
    }

    setIndent() {
        const { tabSize, insertSpaces, detectIndentation } = this.options;
        const wanted = { tabs: this.lang.tabs || !insertSpaces, size: tabSize };
        this.indent = detectIndentation ? detectIndent(this.doc, wanted) : wanted;
    }

    setOptions(options) {
        const { language: name, value, ...rest } = options;
        Object.assign(this.options, rest);
        if ('theme' in rest) this.theme = themeOf(rest.theme);
        if ('keys' in rest) this.keymap = new Keymap(defaultKeys(), rest.keys);
        if ('tabSize' in rest || 'insertSpaces' in rest || 'detectIndentation' in rest) this.setIndent();
        if (name !== undefined) this.language = name;
        if (value !== undefined) this.value = value;
        this.view.configure();
        this.emit('options', rest);
    }

    changed(e) {
        const { edits, lines } = e;
        for (const s of this.selections) {
            const empty = s.anchor === s.head;
            s.head = mapPos(s.head, edits, empty || s.head > s.anchor ? 1 : -1);
            s.anchor = empty ? s.head : mapPos(s.anchor, edits, s.head > s.anchor ? -1 : 1);
            s.goal = undefined;
        }
        for (const [name, list] of this.marks) {
            // What is typed at a mark's end is outside it, unless the mark is one to `keep`, which grows.
            this.marks.set(name, list.map((m) => ({ ...m, from: mapPos(m.from, edits, m.keep ? -1 : 1), to: mapPos(m.to, edits, m.keep ? 1 : -1) })).filter((m) => m.to > m.from || m.keep));
        }
        this.autoClosed = this.autoClosed.map((p) => mapPos(p, edits, 1)).filter((p) => p < this.doc.length);
        if (this.semantic) this.moveSemantic(lines);
        this.rulerKey = null;
        this.view.minimap.changed(lines);
        this.view.invalidate();
        this.emit('change', e);
    }

    /** Change the text; `select` are the carets after it (offsets in the new text), else they move with it. */
    edit(edits, { select = null, main, kind = '', join = false, reveal = true, force = false } = {}) {
        if (this.options.readOnly && !force) { this.emit('refused'); return false; }
        const before = this.selections.map((s) => ({ ...s }));
        const done = this.doc.edit(edits, { kind, join, before });
        if (select) this.select(select, { main, reveal, push: false });
        else { this.select(this.selections, { main: this.mainIndex, reveal, push: false }); }
        const top = this.doc.undos[this.doc.undos.length - 1];
        if (done && top) top.after = this.selections.map((s) => ({ ...s }));
        return done;
    }

    undo() { this.back('undo'); }
    redo() { this.back('redo'); }
    back(way) {
        if (this.options.readOnly) { this.emit('refused'); return; }
        const selection = this.doc[way]();
        if (selection !== undefined) this.select(selection || this.selections, { push: false });
    }

    // ── Carets ──────────────────────────────────────────────────────────────

    get main() { return this.selections[this.mainIndex]; }

    /** Set the carets: [{ anchor, head }], a single one, or an offset. */
    select(list, { main, reveal = true, push = true, center = false } = {}) {
        if (typeof list === 'number') list = [motion.caret(list)];
        if (!Array.isArray(list)) list = [list];
        const { length } = this.doc;
        const keep = (p) => Math.max(0, Math.min(length, p));
        list = list.map((s) => ({ ...s, anchor: keep(s.anchor), head: keep(s.head) }));
        const next = motion.normalize(list, main ?? list.length - 1);
        if (push) {
            this.past.push({ list: this.selections, main: this.mainIndex });
            if (this.past.length > 100) this.past.shift();
        }
        this.selections = next.list;
        this.mainIndex = next.main;
        if (reveal) this.view.reveal(this.main.head, { center, end: this.main.end });
        this.selected();
    }

    selected() {
        this.view.blink = true;
        this.view.invalidate();
        if (this.finder) this.showNear();
        this.emit('select');
    }

    // The bracket at the caret now; other places of the word when the caret rests.
    showNear() {
        const { head, anchor } = this.main;
        const m = head === anchor && this.selections.length === 1 ? matchBracket(this.hl, head) : null;
        this.setMarks('bracket', m && m.match >= 0 ? [m.at, m.match].map((p) => ({ from: p, to: p + 1, fill: 'bracketMatch' })) : []);
        clearTimeout(this.nearTimer);
        if (!this.options.occurrences) return;
        this.nearTimer = setTimeout(() => this.showOccurrences(), 200);
    }

    showOccurrences() {
        const { doc } = this;
        let from = motion.from(this.main), to = motion.to(this.main);
        const whole = from === to;
        if (whole) ({ from, to } = motion.wordAt(doc, from));
        const word = to - from <= 200 && to > from ? doc.slice(from, to) : '';
        const list = [];
        if (/^[\w$\u0080-\uffff]+$/.test(word) || (!whole && word.trim() && !word.includes('\n'))) {
            const start = Math.max(0, from - 200000), text = doc.slice(start, Math.min(doc.length, to + 200000));
            const edge = (c) => !c || motion.charClass(c) !== 1;
            for (let i = text.indexOf(word); i >= 0 && list.length < 1000; i = text.indexOf(word, i + word.length)) {
                if (whole && !(edge(text[i - 1]) && edge(text[i + word.length]))) continue;
                list.push({ from: start + i, to: start + i + word.length, fill: 'word', ruler: 'word' });
            }
        }
        this.setMarks('occurrences', list.length > 1 ? list : []);
    }

    // ── What is drawn over the text ─────────────────────────────────────────

    /** Replace a named set of marks: ranges with a `fill`, `box`, `underline` or `ruler` colour, a theme's name for it or CSS. */
    setMarks(name, list) {
        const old = this.marks.get(name);
        if (!list.length && !(old && old.length)) return;
        if (list.length) this.marks.set(name, list); else this.marks.delete(name);
        if ((old && old.some((m) => m.ruler)) || list.some((m) => m.ruler)) this.rulerKey = null;
        this.view.invalidate();
    }

    * marksIn(from, to) {
        for (const list of this.marks.values()) for (const m of list) if (m.from <= to && m.to >= from) yield m;
    }

    /** Colours for the scrollbar: [{ at: 0..1, color, side }]. */
    rulers() {
        if (this.rulerKey) return this.rulerKey;
        const out = [], seen = new Set(), lines = this.doc.lines;
        for (const list of this.marks.values()) {
            let n = 0;
            for (const m of list) {
                if (!m.ruler || ++n > 2000) continue;
                const line = this.doc.lineOf(m.from), at = line / lines, key = Math.round(at * 1000) + m.ruler;
                if (seen.has(key)) continue;
                seen.add(key);
                out.push({ at, color: m.ruler, side: m.side });
            }
        }
        return (this.rulerKey = out);
    }

    /** Style whole lines: fn(line) → { fill, bar, sign, signColor, number } or null. Returns what takes it away. */
    addLineStyle(fn) {
        this.lineStyles.push(fn);
        this.view.invalidate();
        return () => { this.lineStyles = this.lineStyles.filter((f) => f !== fn); this.view.invalidate(); };
    }

    /** A column of text before the line numbers: { width, text(line) }, the width in characters; null takes it away. */
    setColumn(column) {
        this.column = column;
        this.view.measureArea();
    }

    styleOf(line) {
        let style = null;
        for (const fn of this.lineStyles) { const s = fn(line); if (s) style = style ? { ...style, ...s } : s; }
        return style;
    }

    /** Put something between lines: { pos, rows, above, el } an element, or { lines: [text] } or { fill }. Returns what takes it away. */
    addBlock(block) {
        const { view } = this, { layout } = view;
        block = { above: false, rows: 1, ...block };
        layout.blocks.push(block);
        if (block.el) { block.el.classList.add('ce-block'); view.overlay.append(block.el); }
        const place = () => { if (view.layout === layout) { layout.refresh(this.doc.lineOf(block.pos)); view.invalidate(); } };
        place();
        const remove = () => {
            layout.blocks = layout.blocks.filter((b) => b !== block);
            if (block.el) block.el.remove();
            place();
        };
        remove.resize = (rows) => { block.rows = rows; place(); };
        return remove;
    }

    setInlays(name, list) {
        this.view.layout.setInlays(name, list);
        this.view.invalidate();
    }

    // ── Tokens ──────────────────────────────────────────────────────────────

    /** Colours a server knows better: Map line → [from, to, type, from, to, type, ...] in columns. */
    setSemantic(map) {
        this.semantic = map;
        this.view.invalidate();
    }

    moveSemantic(lines) {
        const next = new Map();
        for (const [line, spans] of this.semantic) {
            let shift = 0, touched = false;
            for (const e of lines) {
                if (e.line + e.removed < line) shift += e.added - e.removed;
                else if (e.line <= line) touched = true;
            }
            if (!touched) next.set(line + shift, spans);
        }
        this.semantic = next;
    }

    tokens(line) {
        const tokens = this.hl.tokens(line);
        const spans = this.semantic && this.semantic.get(line);
        if (!spans) return tokens;
        const out = [], length = this.doc.lineEnd(line) - this.doc.lineStart(line);
        let k = 0;
        for (let t = 0; t < tokens.length; t += 2) {
            const to = t + 2 < tokens.length ? tokens[t + 2] : length;
            let from = tokens[t];
            for (; k < spans.length && spans[k] < to; k += 3) {
                if (spans[k + 1] <= from) continue;
                if (spans[k] > from) out.push(from, tokens[t + 1]);
                out.push(Math.max(from, spans[k]), spans[k + 2]);
                from = Math.min(to, spans[k + 1]);
                if (spans[k + 1] > to) break;
            }
            if (from < to) out.push(from, tokens[t + 1]);
        }
        return out;
    }

    /** Whether a place is in a string or comment. */
    quiet(pos) {
        const type = this.hl.typeAt(pos);
        return type === T.string || type === T.comment || type === T.doc || type === T.regexp;
    }

    /** The last line that a fold at a line would hide, 0 when there is none. */
    foldable(line) {
        if (!this.options.folding) return 0;
        if (!this.foldCache || this.foldCache.version !== this.doc.version || this.foldCache.ready !== this.hl.done) this.foldCache = { version: this.doc.version, ready: this.hl.done, ends: new Map() };
        const { ends } = this.foldCache;
        if (!ends.has(line)) ends.set(line, foldEnd(this.hl, line));
        return ends.get(line);
    }

    // ── The rest ────────────────────────────────────────────────────────────

    /** Do a command by its name; false when it is not one or had nothing to do. */
    run(name, arg) {
        const fn = this.options.commands && this.options.commands[name] || this.own[name] || commands[name];
        return fn ? fn(this, arg) !== false : false;
    }

    focus() { this.view.area.focus({ preventScroll: true }); }
    get focused() { return this.view.focused; }

    /** Say something to a screen reader. */
    announce(text) {
        if (globalThis.bro && bro.a11y && bro.a11y.available) bro.a11y.announce(text, { priority: 'polite' });
    }

    /** Go to a line and column, both from 1. */
    goTo(line, col = 1) { this.select(this.doc.pos(line - 1, col - 1), { center: true }); }

    dispose() {
        this.scheme.removeEventListener('change', this.schemeChanged);
        clearTimeout(this.nearTimer);
        for (const off of this.offs) off();
        this.emit('dispose');
        this.input.dispose();
        this.hl.dispose();
        this.view.dispose();
    }
}

/** Put a code editor on the page: codeEditor(element, { value, language, ... }). */
export function codeEditor(element, options) {
    if (typeof element === 'string') element = document.querySelector(element);
    return new Editor(element, options);
}
