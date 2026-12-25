// lexer.js — text to coloured tokens, a line at a time, from tables of rules.
//
// A language (languages/*.js) is a set of modes, each a list of rules
// [pattern, type, action]. The patterns of a mode are joined into one sticky
// regular expression, so a token costs one match. What a line leaves open (a
// comment, a template string in a template string) is a State: a stack of modes
// in which equal stacks are the same object, so "did this line end as before?"
// is one comparison, and an edit is lexed again only until the answer is yes.
//
//   pattern   regular expression source without capturing groups
//   type      a name from TYPES, or (text, lx) => name
//   action    'pop' | 'push mode' | 'to mode' | (lx) => State | undefined
//
// A mode may also have `base` (the type of what no rule matches) and `eol` (an
// action at the end of each line: a string that was not closed ends there).

import { LineList } from './linelist.js';

export const TYPES = ['text', 'keyword', 'control', 'type', 'function', 'variable', 'constant', 'property', 'string', 'escape',
    'regexp', 'number', 'comment', 'doc', 'operator', 'punctuation', 'bracket', 'tag', 'attribute', 'meta', 'heading',
    'emphasis', 'strong', 'link', 'code', 'invalid', 'builtin', 'inserted', 'deleted'];
export const T = Object.fromEntries(TYPES.map((name, i) => [name, i]));

/** Characters of a line that are lexed; what is past them is plain text. */
export const LINE_LIMIT = 20000;

// ── States ──────────────────────────────────────────────────────────────────

let states = 0;
const interned = new Map();

/** The one state with this parent, mode and data. `inner` is an embedded language's own state. */
export function push(parent, mode, data = '', inner = null) {
    const depth = parent ? parent.depth + 1 : 0;
    if (depth > 400) return parent;
    const key = (parent ? parent.id : 0) + '/' + mode + '/' + data + '/' + (inner ? inner.id : 0);
    let s = interned.get(key);
    if (!s) interned.set(key, s = { id: ++states, parent, mode, data, inner, depth });
    return s;
}

// ── Languages ───────────────────────────────────────────────────────────────

const languages = new Map();

/** Make a language known by its name and aliases. See languages/ for the fields. */
export function defineLanguage(def) {
    const lang = { comments: {}, folding: 'brackets', pairs: ['()', '[]', '{}', '""', "''"], extensions: [], names: [], ...def, compiled: {} };
    for (const [name, mode] of Object.entries(def.modes)) {
        const rules = (Array.isArray(mode) ? mode : mode.rules).filter(Boolean);
        lang.compiled[name] = {
            re: new RegExp(rules.map((r) => '(' + r[0] + ')').join('|'), 'y' + (def.ignoreCase ? 'i' : '')),
            rules, base: T[mode.base || 'text'], eol: mode.eol || null,
        };
    }
    lang.start = push(null, def.start || 'code', def.name);
    for (const n of [def.name, ...(def.aliases || [])]) languages.set(n, lang);
    return lang;
}

export const language = (name) => languages.get(String(name || '').toLowerCase()) || languages.get('text');
export const languageNames = () => [...new Set([...languages.values()].map((l) => l.name))].sort();

/** The language of a file by its name, and its first line where the name does not say. */
export function languageOf(path, firstLine = '') {
    const file = String(path || '').replace(/\\/g, '/').split('/').pop().toLowerCase();
    let best = null, length = 0;
    for (const lang of new Set(languages.values())) {
        if (lang.names.includes(file)) return lang;
        for (const ext of lang.extensions) if (file.endsWith('.' + ext) && ext.length > length) { best = lang; length = ext.length; }
    }
    if (best) return best;
    if (/^#!.*\b(ba|z|da|k)?sh\b/.test(firstLine)) return language('shell');
    if (/^#!.*\bpython/.test(firstLine)) return language('python');
    if (/^#!.*\b(node|bun|deno|bronze)\b/.test(firstLine)) return language('javascript');
    if (/^\s*<(!doctype|html|\?xml)/i.test(firstLine)) return language('html');
    return language('text');
}

/** A type function for words: `sets` maps a type to the words that have it. */
export function words(sets, otherwise = 'text', ignoreCase = false) {
    const map = new Map();
    for (const [type, list] of Object.entries(sets)) for (const w of list.split(/\s+/)) if (w) map.set(w, type);
    return (text, lx) => map.get(ignoreCase ? text.toLowerCase() : text) || (typeof otherwise === 'function' ? otherwise(text, lx) : otherwise);
}

// Where an embedded language ends: by name, (line, from, data) => index or -1.
const ENDS = {
    script: (line, from) => { const i = line.slice(from).search(/<\/script/i); return i < 0 ? -1 : from + i; },
    style: (line, from) => { const i = line.slice(from).search(/<\/style/i); return i < 0 ? -1 : from + i; },
    fence: (line, from, mark) => (from === 0 && line.trim().startsWith(mark) && !line.trim().replace(new RegExp('^\\' + mark[0] + '+'), '') ? 0 : -1),
    rule: (line, from, mark) => (from === 0 && line.trim() === mark ? 0 : -1),
};

/** A state inside another language until `end` (a name in ENDS) says so; then `parent` goes on. */
export const embed = (parent, name, end, data = '') => push(parent, '@in', language(name).name + '|' + end + '|' + data, language(name).start);

// ── A line ──────────────────────────────────────────────────────────────────

// What rules' functions are given: the match, where it is, and what came before it.
class Lexer {
    constructor(lang, line, state) {
        this.lang = lang;
        this.line = line;
        this.state = state;
        this.out = [];
        this.pos = this.end = 0;
        this.text = '';
        this.prev = '';          // the last token that is no space or comment
        this.prevType = '';
        this.goesOn = false;     // set by a rule: the line's end does not close the mode
    }

    emit(start, type) {
        const { out } = this;
        if (out.length && out[out.length - 1] === type) return;
        out.push(start, type);
    }

    /** What follows the token. */
    get rest() { return this.line.slice(this.end); }

    act(action) {
        const s = this.state;
        if (typeof action === 'function') return action(this) || s;
        if (action === 'pop') return s.parent || s;
        if (action.startsWith('push ')) return push(s, action.slice(5));
        if (action.startsWith('to ')) return push(s.parent, action.slice(3));
        return s;
    }

    run() {
        const { line, lang } = this;
        while (this.pos < line.length) {
            const state = this.state;
            if (state.mode === '@in') { this.embedded(); continue; }
            const mode = lang.compiled[state.mode];
            mode.re.lastIndex = this.pos;
            const m = mode.re.exec(line);
            if (!m) { this.emit(this.pos++, mode.base); continue; }
            let g = 1;
            while (m[g] === undefined) g++;
            const rule = mode.rules[g - 1];
            this.text = m[0];
            this.end = this.pos + m[0].length;
            // The function may take less than was matched, by moving lx.end back.
            const type = typeof rule[1] === 'function' ? rule[1](m[0], this) : rule[1];
            if (this.end > this.pos) {
                this.emit(this.pos, T[type] ?? 0);
                const text = this.end - this.pos === m[0].length ? m[0] : line.slice(this.pos, this.end);
                if (type !== 'comment' && type !== 'doc' && text.trim()) { this.prev = text; this.prevType = type; }
            }
            if (rule[2]) this.state = this.act(rule[2]);
            // A rule that takes nothing and changes nothing would stay here for ever.
            if (this.end === this.pos && this.state === state) this.emit(this.pos++, mode.base);
            else this.pos = this.end;
        }
        while (!this.goesOn && this.state.mode !== '@in') {
            const { eol } = lang.compiled[this.state.mode];
            const next = eol ? this.act(eol) : this.state;
            if (next === this.state) break;
            this.state = next;
        }
        return this;
    }

    embedded() {
        const { state, line, pos } = this;
        const [name, end, data] = state.data.split('|');
        const stop = ENDS[end](line, pos, data);
        const part = stop < 0 ? line.length : stop;
        if (part > pos) {
            const inner = new Lexer(language(name), line.slice(pos, part), state.inner).run();
            for (let i = 0; i < inner.out.length; i += 2) this.emit(pos + inner.out[i], inner.out[i + 1]);
            this.state = push(state.parent, '@in', state.data, inner.state);
        }
        if (stop >= 0) this.state = state.parent;
        this.pos = part;
        this.prev = '';
    }
}

// The last very long line: typing past the part that is lexed does not change its tokens.
let long = { lang: null, state: null, head: '', tokens: null };

/** { tokens: [start, type, start, type, ...], end: State } of one line. */
export function lexLine(lang, line, state) {
    if (line.length > LINE_LIMIT) {
        const head = line.slice(0, LINE_LIMIT);
        if (long.lang !== lang || long.state !== state || long.head !== head) {
            const lx = new Lexer(lang, head, state).run();
            lx.emit(LINE_LIMIT, T.text);
            long = { lang, state, head, tokens: lx.out };
        }
        return { tokens: long.tokens, end: state };
    }
    const lx = new Lexer(lang, line, state).run();
    return { tokens: lx.out, end: lx.state };
}

// ── Brackets of a line ──────────────────────────────────────────────────────

// For each kind of bracket, `low` is how many a stretch of text closes that it
// did not open (as 0 or less) and `net` what it opens less what it closes.
// Stretches add up, so whole chunks of lines can be passed over.

export const OPEN = '([{', CLOSE = ')]}';
export const NONE = { low: [0, 0, 0], net: [0, 0, 0] };
const sums = new Map();

function bracketsOf(line, tokens) {
    let low = null, net = null;
    for (let t = 0; t < tokens.length; t += 2) {
        if (tokens[t + 1] !== T.bracket) continue;
        const stop = t + 2 < tokens.length ? tokens[t + 2] : line.length;
        for (let i = tokens[t]; i < stop; i++) {
            const o = OPEN.indexOf(line[i]), c = CLOSE.indexOf(line[i]);
            if (o < 0 && c < 0) continue;
            if (!low) { low = [0, 0, 0]; net = [0, 0, 0]; }
            if (o >= 0) net[o]++;
            else low[c] = Math.min(low[c], --net[c]);
        }
    }
    if (!low) return NONE;
    const key = low.join() + '/' + net.join();
    let sum = sums.get(key);
    if (!sum) sums.set(key, sum = { low, net });
    return sum;
}

export function addBrackets(a, b) {
    if (b === NONE) return a;
    if (a === NONE) return b;
    const low = [0, 0, 0], net = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
        low[k] = Math.min(a.low[k], a.net[k] + b.low[k]);
        net[k] = a.net[k] + b.net[k];
    }
    return { low, net };
}

// ── A document's lines ──────────────────────────────────────────────────────

const records = new Map();
const CACHE = 600;

/**
 * Keeps the state each line ends in as the text changes. Lines are lexed when
 * they are asked for, or in slices of time by work(). `holes` are lines whose
 * text or start changed since; lines from `tail` on were never lexed.
 */
export class Highlighter {
    constructor(doc, lang) {
        this.doc = doc;
        this.info = new LineList({ zero: NONE, of: (r) => (r ? r.brackets : NONE), add: addBrackets });
        this.off = doc.on('change', (e) => this.changed(e));
        this.setLanguage(lang);
    }

    setLanguage(lang) {
        this.lang = lang;
        this.cache = new Map();
        this.holes = [];
        this.tail = 0;
        this.info.reset(this.doc.lines, null);
    }

    changed({ lines }) {
        this.cache.clear();
        for (let i = lines.length - 1; i >= 0; i--) {
            const { line, removed, added } = lines[i];
            const fresh = new Array(added + 1).fill(null);
            this.info.splice(line, removed + 1, fresh);
            if (this.tail <= line) continue;
            const last = line + removed;
            if (this.tail <= last) { this.tail = line; this.holes = this.holes.filter((h) => h < line); continue; }
            this.tail += added - removed;
            const before = [], after = [];
            for (const h of this.holes) {
                if (h < line) before.push(h);
                else if (h > last) after.push(h + added - removed);
            }
            for (let k = 0; k <= added; k++) before.push(line + k);
            this.holes = before.concat(after);
        }
    }

    record(text, tokens, end) {
        const brackets = bracketsOf(text, tokens);
        const indent = text.trim() ? indentOf(text) : -1;
        const key = end.id + '/' + brackets.low.join() + '/' + brackets.net.join() + '/' + indent;
        let r = records.get(key);
        if (!r) {
            if (records.size > 200000) records.clear();
            records.set(key, r = { end, brackets, indent });
        }
        return r;
    }

    startOf(line) {
        const r = line > 0 ? this.info.get(line - 1) : null;
        return r ? r.end : this.lang.start;
    }

    // Lex the first line that needs it; false when none does.
    step() {
        const hole = this.holes.length > 0;
        const line = hole ? this.holes[0] : this.tail;
        if (line >= this.doc.lines) { this.holes.length = 0; return false; }
        const text = this.doc.line(line);
        const { tokens, end } = lexLine(this.lang, text, this.startOf(line));
        const old = this.info.get(line);
        const now = this.record(text, tokens, end);
        if (old !== now) this.info.set(line, now);
        if (!hole) { this.tail++; return true; }
        this.holes.shift();
        if ((!old || old.end !== end) && line + 1 < this.tail && this.holes[0] !== line + 1) this.holes.unshift(line + 1);
        return true;
    }

    /** Lines before this one are lexed for good. */
    get ready() { return this.holes.length ? this.holes[0] : this.tail; }
    get done() { return this.ready >= this.doc.lines; }

    /** Lex for up to `ms`, or until `line` is ready. Answers whether it is. */
    work(ms, line = Infinity) {
        const until = clock() + ms;
        let n = 0;
        while (this.ready <= line) {
            if (!this.step()) { this.cacheStale(); return true; }
            if ((++n & 31) === 0 && clock() > until) break;
        }
        if (n) this.cacheStale();
        return this.ready > line;
    }

    // Tokens made from a guessed start are made again once the start is known.
    cacheStale() {
        for (const [line, c] of this.cache) if (c.start !== this.startOf(line)) this.cache.delete(line);
    }

    /** A line's tokens. Before its turn has come they are made from the best guess of how it starts. */
    tokens(line) {
        const start = this.startOf(line);
        let c = this.cache.get(line);
        if (!c || c.start !== start) {
            if (this.cache.size > CACHE) this.cache.clear();
            c = { start, tokens: lexLine(this.lang, this.doc.line(line), start).tokens };
            this.cache.set(line, c);
        }
        return c.tokens;
    }

    /** The type (a number, see T) of the token at an offset. */
    typeAt(pos) {
        const { line, col } = this.doc.at(pos);
        const tokens = this.tokens(line);
        let type = T.text;
        for (let i = 0; i < tokens.length && tokens[i] <= col; i += 2) type = tokens[i + 1];
        return type;
    }

    /** The language a line begins in: a script's in a page, a fence's in Markdown. */
    languageAt(line) {
        let lang = this.lang;
        for (let s = this.startOf(line); s && s.mode === '@in'; s = s.inner) lang = language(s.data.split('|')[0]);
        return lang;
    }

    dispose() { this.off(); }
}

/** The clock of the machine: headless runs hold performance.now() still between frames. */
export const clock = () => (globalThis.perf && globalThis.perf.now ? globalThis.perf.now() : performance.now());

/** The width of a line's leading space in columns. */
export function indentOf(text, tab = 4) {
    let n = 0;
    for (let i = 0; i < text.length; i++) {
        if (text[i] === ' ') n++;
        else if (text[i] === '\t') n += tab - (n % tab);
        else break;
    }
    return n;
}
