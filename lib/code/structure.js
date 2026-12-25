// structure.js — what a text's brackets, indentation and headings say of its
// shape: the bracket that matches, what folds, the outline, how a new line is
// indented. All of it is read off the lexer's records and none of it needs the
// text to be correct: a file with a bracket missing folds as well as it can.

import { CLOSE, indentOf, NONE, OPEN, T } from './lexer.js';

// The brackets of a line as [{ col, kind, open }].
function bracketsIn(hl, line) {
    const text = hl.doc.line(line), tokens = hl.tokens(line), out = [];
    for (let t = 0; t < tokens.length; t += 2) {
        if (tokens[t + 1] !== T.bracket) continue;
        const stop = t + 2 < tokens.length ? tokens[t + 2] : text.length;
        for (let i = tokens[t]; i < stop; i++) {
            const o = OPEN.indexOf(text[i]), c = CLOSE.indexOf(text[i]);
            if (o >= 0 || c >= 0) out.push({ col: i, kind: Math.max(o, c), open: o >= 0 });
        }
    }
    return out;
}

const of = (record) => (record ? record.brackets : NONE);

// The bracket that closes `depth` open ones of a kind, from a line's column on.
function closing(hl, line, col, kind, depth = 1) {
    const inLine = (l, from, d) => {
        for (const b of bracketsIn(hl, l)) {
            if (b.col < from || b.kind !== kind) continue;
            d += b.open ? 1 : -1;
            if (!d) return { col: b.col };
        }
        return d;
    };
    const here = inLine(line, col, depth);
    if (typeof here === 'object') return { line, col: here.col };
    const hit = hl.info.seek(line + 1, NONE, (sum, r) => here + sum.net[kind] + of(r).low[kind] <= 0,
        (sum, chunk) => here + sum.net[kind] + chunk.low[kind] > 0);
    if (!hit) return null;
    const end = inLine(hit.line, 0, here + hit.sum.net[kind]);
    return typeof end === 'object' ? { line: hit.line, col: end.col } : null;
}

// The bracket that opens what `depth` ones of a kind close, before a column.
function opening(hl, line, col, kind, depth = 1) {
    const inLine = (l, before, d) => {
        const list = bracketsIn(hl, l);
        for (let i = list.length - 1; i >= 0; i--) {
            const b = list[i];
            if (b.col >= before || b.kind !== kind) continue;
            d += b.open ? -1 : 1;
            if (!d) return { col: b.col };
        }
        return d;
    };
    const here = inLine(line, col, depth);
    if (typeof here === 'object') return { line, col: here.col };
    const hit = hl.info.seekBack(line, here, (d, b) => b.net[kind] - b.low[kind] >= d, (d, b) => d - b.net[kind]);
    if (!hit) return null;
    const start = inLine(hit.line, Infinity, hit.acc);
    return typeof start === 'object' ? { line: hit.line, col: start.col } : null;
}

const place = (doc, p) => doc.lineStart(p.line) + p.col;

/** The bracket beside a caret and its partner: { at, match } offsets, `match` -1 with none; null beside no bracket. */
export function matchBracket(hl, pos) {
    const { doc } = hl;
    const { line, col } = doc.at(pos);
    const list = bracketsIn(hl, line);
    const b = list.find((x) => x.col === col) || list.find((x) => x.col === col - 1);
    if (!b) return null;
    const found = b.open ? closing(hl, line, b.col + 1, b.kind) : opening(hl, line, b.col, b.kind);
    return { at: doc.lineStart(line) + b.col, match: found ? place(doc, found) : -1 };
}

/** The innermost brackets that hold [from, to]: { open, close } offsets, or null. */
export function enclosing(hl, from, to = from) {
    const { doc } = hl;
    const a = doc.at(from), b = doc.at(to);
    let best = null;
    for (let kind = 0; kind < 3; kind++) {
        const o = opening(hl, a.line, a.col, kind);
        if (!o) continue;
        const c = closing(hl, b.line, b.col, kind);
        if (!c) continue;
        const open = place(doc, o), close = place(doc, c);
        if (!best || open > best.open) best = { open, close };
    }
    return best;
}

/** How deep a line begins in brackets, for colouring them by depth. */
export function depthAt(hl, line) {
    const sum = hl.info.before(line);
    return Math.max(0, sum.net[0]) + Math.max(0, sum.net[1]) + Math.max(0, sum.net[2]);
}

// ── Folding ─────────────────────────────────────────────────────────────────

const SCAN = 200000;

function indentAt(hl, line) {
    const r = hl.info.get(line);
    if (r) return r.indent;
    const text = hl.doc.line(line);
    return text.trim() ? indentOf(text) : -1;
}

function byIndent(hl, line) {
    const own = indentAt(hl, line), lines = hl.doc.lines;
    if (own < 0) return 0;
    let last = line;
    for (let l = line + 1; l < lines && l < line + SCAN; l++) {
        const n = indentAt(hl, l);
        if (n < 0) continue;
        if (n <= own) break;
        last = l;
    }
    return last;
}

function byHeading(hl, line) {
    const { doc, lang } = hl;
    const level = (l) => (hl.tokens(l)[1] === T.heading ? lang.heading(doc.line(l)) : 0);
    const own = level(line);
    if (!own) return 0;
    let last = line;
    for (let l = line + 1; l < doc.lines && l < line + 20000; l++) {
        const text = doc.line(l);
        if (lang.heading(text) && level(l) && lang.heading(text) <= own) break;
        if (text.trim()) last = l;
    }
    return last;
}

const IN_COMMENT = /^(?:comment|doc)$/;

/** The last line that folding at `line` hides, or 0 when nothing folds there. */
export function foldEnd(hl, line) {
    const { doc, lang } = hl;
    const r = hl.info.get(line);
    if (r && IN_COMMENT.test(r.end.mode) && !IN_COMMENT.test(hl.startOf(line).mode)) {
        let l = line + 1;
        while (l < doc.lines && hl.info.get(l) && IN_COMMENT.test(hl.info.get(l).end.mode)) l++;
        return l > line + 1 || l < doc.lines ? Math.min(l, doc.lines - 1) : 0;
    }
    if (lang.folding === 'heading') return byHeading(hl, line);
    if (lang.folding === 'indent') { const e = byIndent(hl, line); return e > line ? e : 0; }
    const own = of(r);
    if (own === NONE) return 0;
    let end = 0;
    for (let kind = 0; kind < 3; kind++) {
        const opens = own.net[kind] - own.low[kind];
        if (opens <= 0) continue;
        const c = closing(hl, line + 1, 0, kind, 1);
        // The closing bracket's line stays to be seen when the line begins with it.
        if (c) end = Math.max(end, /^\s*[)\]}]/.test(doc.line(c.line)) ? c.line - 1 : c.line);
        else if (hl.done) end = Math.max(end, byIndent(hl, line));
    }
    return end > line ? end : 0;
}

// ── Outline ─────────────────────────────────────────────────────────────────

const QUIET = new Set([T.comment, T.doc, T.string, T.regexp]);

/** The column of the name that an outline pattern matched: where it first stands as a word of its own. */
export function nameAt(m) {
    const [all, name] = m, letter = /[\w$]/;
    for (let i = all.indexOf(name); i >= 0; i = all.indexOf(name, i + 1)) if (!letter.test(all[i - 1] || ' ') && !letter.test(all[i + name.length] || ' ')) return m.index + i;
    return m.index + all.lastIndexOf(name);
}

/** The names a text defines: [{ name, kind, line, col, depth }]. Reads at most `limit` lines. */
export function outline(hl, limit = 60000) {
    const { doc, lang } = hl;
    const out = [], stack = [];
    if (!lang.outline) return out;
    let line = 0;
    const add = (text) => {
        for (const [re, kind] of lang.outline) {
            const m = re.exec(text);
            if (!m || !m[1]) continue;
            const col = nameAt(m);
            if (lang.name !== 'json' && kind !== 'string' && QUIET.has(hl.typeAt(doc.lineStart(line) + col))) return;
            const indent = lang.heading ? (lang.heading(text) || 1) - 1 : indentOf(text);
            while (stack.length && stack[stack.length - 1] >= indent) stack.pop();
            out.push({ name: m[1].trim(), kind, line, col, depth: stack.length });
            stack.push(indent);
            return;
        }
    };
    // In slices of many lines: asking for one at a time would descend the tree for each.
    const last = Math.min(limit, doc.lines);
    while (line < last) {
        const stop = Math.min(last, line + 2000);
        for (const text of doc.slice(doc.lineStart(line), doc.lineEnd(stop - 1)).split('\n')) {
            if (text && text.length < 2000) add(text);
            line++;
        }
    }
    return out;
}

// ── Indentation ─────────────────────────────────────────────────────────────

/** How a file indents: { tabs, size }, from its lines, or what is given when they do not say. */
export function detectIndent(doc, otherwise = { tabs: false, size: 4 }) {
    const steps = new Map();
    let tabs = 0, spaces = 0, last = 0;
    for (const text of doc.slice(0, Math.min(doc.length, 60000)).split('\n')) {
        if (!text.trim() || /^\s*\*/.test(text)) continue;
        if (text[0] === '\t') { tabs++; last = 0; continue; }
        const n = /^ */.exec(text)[0].length;
        if (n) spaces++;
        const step = Math.abs(n - last);
        if (step > 1 && step <= 8) steps.set(step, (steps.get(step) || 0) + 1);
        last = n;
    }
    if (tabs > spaces) return { tabs: true, size: otherwise.size };
    if (!spaces) return { ...otherwise };
    let size = otherwise.size, most = 0;
    for (const [step, n] of steps) if (n > most || (n === most && step < size)) { most = n; size = step; }
    return { tabs: false, size };
}

export const indentText = (columns, { tabs, size }) => (tabs ? '\t'.repeat(Math.floor(columns / size)) + ' '.repeat(columns % size) : ' '.repeat(columns));

/** The columns a new line begins with, broken off at `pos`; `closes` true when the text after it closes a bracket that was opened before it. */
export function newLineIndent(hl, pos, { size }) {
    const { doc } = hl;
    const { line, col } = doc.at(pos);
    const text = doc.line(line), head = text.slice(0, col), rest = text.slice(col).trimStart();
    const lang = hl.languageAt(line);
    const own = Math.min(indentOf(text, size), indentOf(head, size) + (head.trim() ? size * 100 : 0));
    let opened = '';
    const open = [];
    for (const b of bracketsIn(hl, line)) {
        if (b.col >= col) break;
        if (b.open) open.push(b.kind);
        else if (open.length) open.pop();
    }
    if (open.length) opened = CLOSE[open[open.length - 1]];
    const deeper = opened || (lang.indentAfter && lang.indentAfter.test(head));
    const back = !opened && lang.outdentAfter && lang.outdentAfter.test(head) && !rest;
    return { columns: Math.max(0, own + (deeper ? size : 0) - (back ? size : 0)), own, closes: !!opened && rest[0] === opened };
}

/** The columns a line should begin with, by the lines above it. */
export function lineIndent(hl, line, unit) {
    const { doc } = hl;
    const text = doc.line(line);
    const first = /^\s*(.?)/.exec(text)[1];
    const kind = first ? CLOSE.indexOf(first) : -1;
    if (kind >= 0) {
        const o = opening(hl, line, /^\s*/.exec(text)[0].length, kind);
        if (o) return indentOf(doc.line(o.line), unit.size);
    }
    let above = line - 1;
    while (above >= 0 && !doc.line(above).trim()) above--;
    if (above < 0) return 0;
    const { columns } = newLineIndent(hl, doc.lineEnd(above), unit);
    const lang = hl.languageAt(line);
    return Math.max(0, columns - (lang.outdent && lang.outdent.test(text) ? unit.size : 0));
}
