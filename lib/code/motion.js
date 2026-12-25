// motion.js — where a caret goes: by letter as a reader counts them, by word, by
// line, by paragraph; and selections as { anchor, head } offsets, kept in order.

const letters = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter() : null;

// Below U+0300 every UTF-16 unit is a letter of its own.
const simple = (s) => { for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) >= 0x300) return false; return true; };

export function nextChar(doc, pos) {
    if (pos >= doc.length) return doc.length;
    const near = doc.slice(pos, pos + 2);
    if (simple(near)) return pos + 1;
    const text = doc.slice(pos, Math.min(pos + 64, doc.lineEnd(doc.lineOf(pos))));
    if (!text) return pos + 1;
    if (letters) for (const s of letters.segment(text)) return pos + s.segment.length;
    return pos + (text.codePointAt(0) > 0xffff ? 2 : 1);
}

export function prevChar(doc, pos) {
    if (pos <= 0) return 0;
    if (simple(doc.slice(pos - 1, pos))) return pos - 1;
    const from = Math.max(pos - 64, doc.lineStart(doc.lineOf(pos)));
    const text = doc.slice(from, pos);
    if (letters) {
        let last = 0;
        for (const s of letters.segment(text)) last = s.index;
        return from + last;
    }
    const c = text.charCodeAt(text.length - 1);
    return pos - (c >= 0xdc00 && c < 0xe000 && text.length > 1 ? 2 : 1);
}

const SEPARATORS = new Set('`~!@#$%^&*()-=+[{]}\\|;:\'",.<>/?');

/** 0 a space, 1 part of a word, 2 punctuation. */
export const charClass = (c) => (c === ' ' || c === '\t' || c === '\u00a0' || c === '' ? 0 : SEPARATORS.has(c) ? 2 : 1);

/** Ctrl+Right: the end of the next word. */
export function wordRight(doc, pos) {
    let { line, col } = doc.at(pos);
    let text = doc.line(line);
    if (col >= text.length) {
        if (line >= doc.lines - 1) return doc.length;
        text = doc.line(++line);
        col = 0;
    }
    const start = doc.lineStart(line);
    let i = col;
    while (i < text.length && !charClass(text[i])) i++;
    if (i >= text.length) return start + text.length;
    let kind = charClass(text[i]), from = i;
    while (i < text.length && charClass(text[i]) === kind) i++;
    // One mark that a word follows goes with that word: `.name`
    if (kind === 2 && i - from === 1 && i < text.length && charClass(text[i]) === 1) while (i < text.length && charClass(text[i]) === 1) i++;
    return start + i;
}

/** Ctrl+Left: the start of the word before. */
export function wordLeft(doc, pos) {
    let { line, col } = doc.at(pos);
    if (col === 0) {
        if (line === 0) return 0;
        col = doc.line(--line).length;
    }
    const text = doc.line(line), start = doc.lineStart(line);
    let i = col;
    while (i > 0 && !charClass(text[i - 1])) i--;
    if (i === 0) return start;
    const kind = charClass(text[i - 1]), from = i;
    while (i > 0 && charClass(text[i - 1]) === kind) i--;
    if (kind === 2 && from - i === 1 && i > 0 && charClass(text[i - 1]) === 1) while (i > 0 && charClass(text[i - 1]) === 1) i--;
    return start + i;
}

/** The word, run of punctuation or run of spaces at a place: { from, to }. */
export function wordAt(doc, pos) {
    const line = doc.lineOf(pos), start = doc.lineStart(line), text = doc.line(line);
    let col = pos - start;
    if (!text) return { from: pos, to: pos };
    if (col >= text.length || (!charClass(text[col]) || charClass(text[col]) === 2) && col > 0 && charClass(text[col - 1]) === 1) col--;
    const kind = charClass(text[col]);
    let a = col, b = col + 1;
    while (a > 0 && charClass(text[a - 1]) === kind) a--;
    while (b < text.length && charClass(text[b]) === kind) b++;
    return { from: start + a, to: start + b };
}

/** Home: the first character that is no space, or the line's start when already there. */
export function lineHome(doc, pos) {
    const { line, col } = doc.at(pos);
    const indent = /^\s*/.exec(doc.line(line))[0].length;
    return doc.lineStart(line) + (col === indent ? 0 : indent);
}

/** The next empty line up (dir -1) or down (1). */
export function paragraph(doc, pos, dir) {
    let line = doc.lineOf(pos);
    const blank = (l) => !doc.line(l).trim();
    while (line + dir >= 0 && line + dir < doc.lines && blank(line + dir)) line += dir;
    while (line + dir >= 0 && line + dir < doc.lines && !blank(line + dir)) line += dir;
    line = Math.max(0, Math.min(doc.lines - 1, line + dir));
    return dir < 0 ? doc.lineStart(line) : doc.lineEnd(line);
}

// ── Selections ──────────────────────────────────────────────────────────────

export const caret = (pos) => ({ anchor: pos, head: pos });
export const from = (s) => Math.min(s.anchor, s.head);
export const to = (s) => Math.max(s.anchor, s.head);
export const empty = (s) => s.anchor === s.head;

/**
 * Selections in order, those that overlap made one. The main one (at `main`)
 * is followed: { list, main }. A caret touching a selection's end joins it.
 */
export function normalize(list, main = list.length - 1) {
    const order = list.map((s, i) => ({ s, main: i === main })).sort((a, b) => from(a.s) - from(b.s) || to(a.s) - to(b.s));
    const out = [];
    for (const o of order) {
        const last = out[out.length - 1];
        const touches = last && (from(o.s) < to(last.s) || (from(o.s) === to(last.s) && (empty(o.s) || empty(last.s))));
        if (!touches) { out.push({ ...o }); continue; }
        const a = from(last.s), b = Math.max(to(last.s), to(o.s));
        const lead = empty(o.s) ? last.s : o.s;
        last.s = lead.head < lead.anchor ? { anchor: b, head: a } : { anchor: a, head: b };
        last.main = last.main || o.main;
    }
    return { list: out.map((o) => o.s), main: Math.max(0, out.findIndex((o) => o.main)) };
}
