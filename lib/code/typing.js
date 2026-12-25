// typing.js — what typing does beside putting in letters: closing marks, new lines
// indented, deleting by the letter, word and indentation, the clipboard.

import { indentOf, T } from './lexer.js';
import { mapPos } from './document.js';
import * as motion from './motion.js';
import { endSnippet, nextStop } from './snippets.js';
import { indentText, lineIndent, newLineIndent } from './structure.js';

const { from, to, empty } = motion;

/**
 * Put text in place of every selection: fn(selection, index) → { from, to, text,
 * at, length }, `at` where in the text the caret comes (its end when left out)
 * and `length` how much is selected from there. null leaves a caret alone.
 */
export function replaceEach(ed, fn, options = {}) {
    const edits = [], select = [];
    let shift = 0, last = 0;
    ed.selections.forEach((s, i) => {
        const e = fn(s, i);
        if (!e) { select.push({ anchor: s.anchor + shift, head: s.head + shift }); return; }
        // Two carets can want the same stretch: the second gets what is left.
        const a = Math.max(last, e.from ?? from(s)), b = Math.max(a, e.to ?? to(s)), text = e.text ?? '';
        const head = a + shift + (e.at ?? text.length);
        select.push({ anchor: head, head: head + (e.length || 0) });
        edits.push({ from: a, to: b, text });
        shift += text.length - (b - a);
        last = b;
    });
    return ed.edit(edits, { select, main: ed.mainIndex, ...options });
}

const closeOf = (lang, c) => { const p = lang.pairs.find((x) => x[0] === c); return p ? p[1] : ''; };
const isClose = (lang, c) => lang.pairs.some((p) => p[1] === c);

/** What a key that makes a letter does. */
export function type(ed, text) {
    const { doc, hl, options } = ed;
    if (text === '\n') return newLine(ed);
    if (text.length > 1 || !options.autoClose) { replaceEach(ed, () => ({ text }), { kind: 'type' }); ed.emit('typed', { text }); return true; }
    const lang = hl.languageAt(doc.lineOf(ed.main.head));

    // A mark that closes, where one that came by itself already is: step over it.
    if (isClose(lang, text) && ed.selections.every((s) => empty(s) && ed.autoClosed.includes(s.head) && doc.char(s.head) === text)) {
        const gone = new Set(ed.selections.map((s) => s.head));
        ed.autoClosed = ed.autoClosed.filter((p) => !gone.has(p));
        ed.select(ed.selections.map((s) => motion.caret(s.head + 1)), { main: ed.mainIndex });
        ed.emit('typed', { text });
        return true;
    }
    const close = closeOf(lang, text);
    if (close && ed.selections.some((s) => !empty(s))) {
        const edits = [], select = [];
        let shift = 0;
        for (const s of ed.selections) {
            const a = from(s), b = to(s);
            edits.push({ from: a, text }, { from: b, text: close });
            select.push({ anchor: s.anchor + shift + 1, head: s.head + shift + 1 });
            shift += 2;
        }
        // Around an empty selection both marks go to one place: they are one edit.
        const joined = edits.reduce((out, e) => { const p = out[out.length - 1]; if (p && p.from === e.from) p.text += e.text; else out.push(e); return out; }, []);
        return ed.edit(joined, { select, main: ed.mainIndex });
    }
    if (close) {
        const quote = close === text;
        const fits = (s) => {
            const next = doc.char(s.head), prev = doc.char(s.head - 1);
            if (next && !/[\s)\]};:,.>`]/.test(next)) return false;
            if (!quote) return true;
            return motion.charClass(prev) !== 1 && prev !== text && !ed.quiet(Math.max(0, s.head - 1));
        };
        if (ed.selections.every(fits)) {
            replaceEach(ed, () => ({ text: text + close, at: 1 }), { kind: 'type' });
            for (const s of ed.selections) ed.autoClosed.push(s.head);
            ed.emit('typed', { text });
            return true;
        }
    }
    const blank = ed.selections.map((s) => empty(s) && !doc.slice(doc.lineStart(doc.lineOf(s.head)), s.head).trim());
    replaceEach(ed, () => ({ text }), { kind: 'type' });
    if (text === '>' && lang.closeTags) closeTag(ed);
    else if (options.autoIndent && (/[)\]}]/.test(text) || (lang.outdent && /\w/.test(text)))) settle(ed, blank, /\w/.test(text));
    ed.emit('typed', { text });
    return true;
}

// A line that now begins with what closes a block goes back to where the block began.
function settle(ed, blank, byWord) {
    const edits = [];
    ed.selections.forEach((s, i) => {
        const line = ed.doc.lineOf(s.head), text = ed.doc.line(line), lead = /^[ \t]*/.exec(text)[0];
        const { outdent } = ed.hl.languageAt(line);
        if (byWord ? !(outdent && outdent.test(text) && s.head === ed.doc.lineEnd(line)) : !blank[i]) return;
        if (byWord && indentOf(lead, ed.indent.size) < indentOf(ed.doc.line(line - 1), ed.indent.size)) return;
        const start = ed.doc.lineStart(line), wanted = indentText(lineIndent(ed.hl, line, ed.indent), ed.indent);
        if (wanted !== lead) edits.push({ from: start, to: start + lead.length, text: wanted });
    });
    if (edits.length) ed.edit(edits, { join: true });
}

const VOID = /^(?:area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/i;

function closeTag(ed) {
    const { doc } = ed, s = ed.main;
    if (ed.selections.length > 1) return;
    const line = doc.lineOf(s.head), head = doc.slice(doc.lineStart(line), s.head);
    const m = /<([A-Za-z][\w:.-]*)(?:[^<>"']|"[^"]*"|'[^']*')*>$/.exec(head);
    if (!m || VOID.test(m[1]) || /\/>$/.test(head) || ed.quiet(s.head - 1)) return;
    replaceEach(ed, () => ({ text: `</${m[1]}>`, at: 0 }), { join: true });
}

function newLine(ed) {
    const { doc, hl, indent, options } = ed;
    hl.work(5, doc.lineOf(ed.main.head));
    replaceEach(ed, (s) => {
        const pos = from(s), { line, col } = doc.at(pos), text = doc.line(line), head = text.slice(0, col);
        if (!options.autoIndent) return { text: '\n' };
        // In the space before a text, the text goes down as it is and the caret with it.
        if (empty(s) && !head.trim() && text.trim()) return { text: '\n' + head, from: pos, to: pos };
        // A comment of several lines goes on with its star.
        const star = /^(\s*)(?:\/\*\*?|\*)(?!\/)(\s*)/.exec(head);
        if (star && !/\*\/\s*$/.test(head) && (ed.hl.typeAt(Math.max(0, pos - 1)) === T.comment || ed.hl.typeAt(Math.max(0, pos - 1)) === T.doc)) {
            const lead = star[1] + (/^\s*\/\*/.test(head) ? ' ' : '');
            const closes = /^\s*\/\*\*/.test(head) && /^\s*\*\/\s*$/.test(text.slice(col));
            return closes ? { text: `\n${lead}* \n${lead}`, at: lead.length + 3 } : { text: `\n${lead}* ` };
        }
        const { columns, own, closes } = newLineIndent(hl, pos, indent);
        const lead = indentText(columns, indent);
        // Spaces around the break go: before it when the line is blank, after it always.
        const a = head.trim() ? pos : pos - col, skip = empty(s) ? /^[ \t]*/.exec(text.slice(col))[0].length : 0;
        const kept = head.trim() ? '' : head.replace(/[^\t ]/g, '');
        if (closes) return { from: a, to: to(s) + skip, text: `${kept}\n${lead}\n${indentText(own, indent)}`, at: kept.length + 1 + lead.length };
        return { from: a, to: to(s) + skip, text: (text.trim() ? kept : '') + '\n' + lead };
    });
    ed.emit('typed', { text: '\n' });
    return true;
}

// ── Deleting ────────────────────────────────────────────────────────────────

const deleteTo = (where) => (ed) => {
    replaceEach(ed, (s) => {
        if (!empty(s)) return {};
        const p = where(ed, s.head);
        return typeof p === 'number' ? { from: Math.min(p, s.head), to: Math.max(p, s.head) } : p;
    }, { kind: 'delete' });
    ed.emit('erased');
};

function back(ed, pos) {
    const { doc, indent } = ed, { line, col } = doc.at(pos);
    const head = doc.slice(pos - col, pos);
    if (col && !/[^ ]/.test(head) && !indent.tabs) return pos - ((col % indent.size) || indent.size);
    const next = doc.char(pos);
    if (next && closeOf(ed.hl.languageAt(line), doc.char(pos - 1)) === next && ed.autoClosed.includes(pos)) return { from: pos - 1, to: pos + 1 };
    return motion.prevChar(doc, pos);
}

/** Lines cut or copied with no selection are whole lines, and go back in as such. */
const clip = { text: '', whole: false };

function copied(ed) {
    if (ed.selections.every(empty)) {
        const lines = [...new Set(ed.selections.map((s) => ed.doc.lineOf(s.head)))];
        clip.whole = true;
        clip.parts = null;
        return (clip.text = lines.map((l) => ed.doc.line(l) + '\n').join(''));
    }
    clip.whole = false;
    clip.parts = ed.selections.filter((s) => !empty(s)).map((s) => ed.doc.slice(from(s), to(s)));
    return (clip.text = clip.parts.join('\n'));
}

const write = (ed, text) => Promise.resolve(navigator.clipboard.writeText(ed.doc.eol === '\n' ? text : text.replace(/\n/g, ed.doc.eol))).catch((e) => ed.emit('error', e));

export function paste(ed, text) {
    text = text.replace(/\r\n?/g, '\n');
    if (!text) return false;
    const mine = text === clip.text;
    if (mine && clip.whole && ed.selections.every(empty)) {
        const edits = [], seen = new Set();
        for (const s of ed.selections) {
            const start = ed.doc.lineStart(ed.doc.lineOf(s.head));
            if (!seen.has(start)) { seen.add(start); edits.push({ from: start, text }); }
        }
        const select = ed.selections.map((s) => motion.caret(mapPos(s.head, edits.map((e) => ({ ...e, to: e.from })), 1)));
        return ed.edit(edits, { select, main: ed.mainIndex });
    }
    const n = ed.selections.length;
    const parts = n > 1 ? (mine && clip.parts && clip.parts.length === n ? clip.parts : text.replace(/\n$/, '').split('\n')) : null;
    return replaceEach(ed, (s, i) => ({ text: parts && parts.length === n ? parts[i] : text }));
}

// ── Commands ────────────────────────────────────────────────────────────────

const newLineAt = (below) => (ed) => {
    const { doc } = ed, edits = [], select = [], seen = new Set();
    let shift = 0;
    for (const s of ed.selections) {
        const line = doc.lineOf(s.head);
        if (seen.has(line)) continue;
        seen.add(line);
        const at = below ? doc.lineEnd(line) : doc.lineStart(line);
        const lead = indentText(below ? newLineIndent(ed.hl, at, ed.indent).columns : indentOf(doc.line(line), ed.indent.size), ed.indent);
        const text = below ? '\n' + lead : lead + '\n';
        edits.push({ from: at, text });
        select.push(motion.caret(at + shift + (below ? text.length : lead.length)));
        shift += text.length;
    }
    ed.edit(edits, { select });
};

export const typingCommands = {
    type,
    newLine,
    insertLineAfter: newLineAt(true),
    insertLineBefore: newLineAt(false),
    deleteLeft: deleteTo(back),
    deleteRight: deleteTo((ed, pos) => motion.nextChar(ed.doc, pos)),
    deleteWordLeft: deleteTo((ed, pos) => motion.wordLeft(ed.doc, pos)),
    deleteWordRight: deleteTo((ed, pos) => motion.wordRight(ed.doc, pos)),
    deleteAllLeft: deleteTo((ed, pos) => { const a = ed.doc.lineStart(ed.doc.lineOf(pos)); return a === pos ? Math.max(0, pos - 1) : a; }),
    deleteAllRight: deleteTo((ed, pos) => { const b = ed.doc.lineEnd(ed.doc.lineOf(pos)); return b === pos ? Math.min(ed.doc.length, pos + 1) : b; }),
    tab: (ed) => {
        const { doc, indent } = ed;
        if (ed.selections.some((s) => doc.lineOf(from(s)) !== doc.lineOf(to(s)))) { ed.run('indentLines'); return; }
        replaceEach(ed, (s) => {
            if (indent.tabs) return { text: '\t' };
            const { line, col } = doc.at(from(s)), l = ed.view.layout.line(line);
            const at = Math.round(ed.view.layout.xIn(l, col) / ed.view.layout.charWidth);
            return { text: ' '.repeat(indent.size - (at % indent.size)) };
        }, { kind: 'type' });
    },
    // With nothing to take away the key is still used up: it must not move the focus.
    outdent: (ed) => { ed.run('outdentLines'); },
    nextSnippetPlaceholder: (ed) => nextStop(ed, 1),
    previousSnippetPlaceholder: (ed) => nextStop(ed, -1),
    leaveSnippet: endSnippet,
    copy: (ed) => { write(ed, copied(ed)); },
    cut: (ed) => {
        write(ed, copied(ed));
        if (clip.whole) ed.run('deleteLines'); else replaceEach(ed, () => ({}));
    },
    paste: (ed, text) => {
        if (typeof text === 'string') return paste(ed, text);
        Promise.resolve(navigator.clipboard.readText()).then((t) => paste(ed, t || ''), (e) => ed.emit('error', e));
    },
};
