// commands.js — everything a key or a menu does, as fn(editor, arg) by the names
// VS Code uses. A command that had nothing to do answers false, and its key then
// goes on to what else is bound to it. Typing itself is in typing.js.

import { foldCommands } from './folding.js';
import { indentOf } from './lexer.js';
import * as motion from './motion.js';
import { enclosing, indentText, lineIndent, matchBracket } from './structure.js';
import { typingCommands } from './typing.js';
import { isRtl, sideOf, sideways } from './visual.js';

const { from, to, empty, caret } = motion;

export const commands = Object.create(null);

// ── Moving ──────────────────────────────────────────────────────────────────

// Two commands of a place each caret goes to: one that moves, and one that selects as it goes.
function movement(name, go, { collapse = 0, vertical = false } = {}) {
    const run = (selecting) => (ed, arg) => {
        const next = ed.selections.map((s) => {
            if (!selecting && collapse && !empty(s)) return caret(sideOf(ed, s, collapse));
            const at = go(ed, s, arg);
            const { pos, goal, end } = typeof at === 'number' ? { pos: at } : at;
            return { anchor: selecting ? s.anchor : pos, head: pos, goal: vertical ? goal : undefined, end };
        });
        ed.doc.seal();
        ed.select(next, { main: ed.mainIndex });
    };
    commands[name] = run(false);
    commands[name + 'Select'] = run(true);
}

// `rows` rows up or down, keeping to the x the caret set out from.
function vertical(ed, s, rows) {
    const { doc, view } = ed, { layout } = view;
    const { line, col } = doc.at(s.head);
    const here = layout.place(line, col, s.end);
    const goal = s.goal ?? here.x, dir = Math.sign(rows), total = layout.totalRows;
    for (let row = here.row + rows; ; row += dir) {
        if (row < 0) return { pos: 0, goal };
        if (row >= total) return { pos: doc.length, goal };
        const hit = layout.hit(row, goal);
        const place = layout.place(hit.line, hit.col, hit.end);
        // Over the rows of a block the nearest text can be the line set out from.
        if (place.row !== here.row) return { pos: doc.pos(hit.line, hit.col), goal, end: hit.end };
    }
}

movement('cursorLeft', (ed, s) => sideways(ed, s, -1), { collapse: -1 });
movement('cursorRight', (ed, s) => sideways(ed, s, 1), { collapse: 1 });
movement('cursorUp', (ed, s) => vertical(ed, s, -1), { vertical: true });
movement('cursorDown', (ed, s) => vertical(ed, s, 1), { vertical: true });
movement('cursorPageUp', (ed, s) => vertical(ed, s, -ed.view.pageRows), { vertical: true });
movement('cursorPageDown', (ed, s) => vertical(ed, s, ed.view.pageRows), { vertical: true });
movement('cursorWordLeft', (ed, s) => (isRtl(ed, s.head) ? motion.wordRight : motion.wordLeft)(ed.doc, s.head));
movement('cursorWordRight', (ed, s) => (isRtl(ed, s.head) ? motion.wordLeft : motion.wordRight)(ed.doc, s.head));
movement('cursorTop', () => 0);
movement('cursorBottom', (ed) => ed.doc.length);
movement('cursorParagraphUp', (ed, s) => motion.paragraph(ed.doc, s.head, -1));
movement('cursorParagraphDown', (ed, s) => motion.paragraph(ed.doc, s.head, 1));
movement('cursorHome', (ed, s) => {
    const { layout } = ed.view, { line, col } = ed.doc.at(s.head), l = layout.line(line);
    const row = layout.segmentOf(l, col, s.end);
    return row && col !== l.starts[row] ? ed.doc.lineStart(line) + l.starts[row] : motion.lineHome(ed.doc, s.head);
});
movement('cursorEnd', (ed, s) => {
    const { layout } = ed.view, { line, col } = ed.doc.at(s.head), l = layout.line(line);
    const row = layout.segmentOf(l, col, s.end), stop = l.starts[row + 1];
    return stop !== undefined && !(col === stop && s.end) ? { pos: ed.doc.lineStart(line) + stop, end: true } : ed.doc.lineEnd(line);
});
movement('jumpToBracket', (ed, s) => {
    const m = matchBracket(ed.hl, s.head);
    if (m && m.match >= 0) return m.match;
    const around = enclosing(ed.hl, s.head);
    return around ? around.close : s.head;
});
commands.selectToBracket = (ed) => ed.select(ed.selections.map((s) => {
    const m = matchBracket(ed.hl, s.head), around = m && m.match >= 0 ? { open: Math.min(m.at, m.match), close: Math.max(m.at, m.match) } : enclosing(ed.hl, s.head);
    return around ? { anchor: around.open, head: around.close + 1 } : s;
}), { main: ed.mainIndex });

commands.scrollLineUp = (ed) => { ed.view.scrollTo(ed.view.scrollX, ed.view.scrollY - ed.view.lineHeight); };
commands.scrollLineDown = (ed) => { ed.view.scrollTo(ed.view.scrollX, ed.view.scrollY + ed.view.lineHeight); };
commands.scrollPageUp = (ed) => { ed.view.scrollTo(ed.view.scrollX, ed.view.scrollY - ed.view.height); };
commands.scrollPageDown = (ed) => { ed.view.scrollTo(ed.view.scrollX, ed.view.scrollY + ed.view.height); };

// ── Selecting ───────────────────────────────────────────────────────────────

commands.selectAll = (ed) => ed.select({ anchor: 0, head: ed.doc.length }, { reveal: false });
commands.cancelSelection = (ed) => {
    if (ed.selections.length > 1) ed.select(ed.main);
    else if (!empty(ed.main)) ed.select(caret(ed.main.head));
    else return false;
};
commands.expandLineSelection = (ed) => ed.select(ed.selections.map((s) => {
    const last = ed.doc.lineOf(to(s));
    return { anchor: ed.doc.lineStart(ed.doc.lineOf(from(s))), head: last + 1 < ed.doc.lines ? ed.doc.lineStart(last + 1) : ed.doc.length };
}), { main: ed.mainIndex });
commands.cursorUndo = (ed) => {
    const back = ed.past.pop();
    if (!back) return false;
    ed.select(back.list, { main: back.main, push: false });
};

const insertCursor = (dir) => (ed) => {
    const edge = dir < 0 ? ed.selections[0] : ed.selections[ed.selections.length - 1];
    const at = vertical(ed, edge, dir);
    if (ed.doc.lineOf(at.pos) === ed.doc.lineOf(edge.head)) return false;
    ed.select([...ed.selections, { anchor: at.pos, head: at.pos, goal: at.goal }]);
};
commands.insertCursorAbove = insertCursor(-1);
commands.insertCursorBelow = insertCursor(1);
commands.insertCursorAtEndOfEachLineSelected = (ed) => {
    const out = [];
    for (const s of ed.selections) for (let l = ed.doc.lineOf(from(s)); l <= ed.doc.lineOf(to(s)); l++) out.push(caret(Math.min(ed.doc.lineEnd(l), Math.max(to(s), from(s)))));
    ed.select(out);
};

// A block of columns, from where it was begun: arg is [lines, columns] to add to its far corner.
const columnSelect = (dl, dc) => (ed) => {
    const { doc, view } = ed, cw = view.layout.charWidth;
    let c = ed.columns;
    if (!c || c.version !== doc.version || c.selections !== ed.selections) {
        const a = doc.at(ed.main.anchor), h = doc.at(ed.main.head);
        const col = (p) => Math.round(view.layout.xIn(view.layout.line(p.line), p.col) / cw);
        c = { line0: a.line, col0: col(a), line1: h.line, col1: col(h) };
    }
    selectColumns(ed, c.line0, c.col0, Math.max(0, Math.min(doc.lines - 1, c.line1 + dl)), Math.max(0, c.col1 + dc));
};
commands.cursorColumnSelectUp = columnSelect(-1, 0);
commands.cursorColumnSelectDown = columnSelect(1, 0);
commands.cursorColumnSelectLeft = columnSelect(0, -1);
commands.cursorColumnSelectRight = columnSelect(0, 1);

/** Select a block: the columns as they are seen, counted in widths of a digit. */
export function selectColumns(ed, line0, col0, line1, col1) {
    const { doc, view } = ed, { layout } = view, out = [];
    const dir = line1 < line0 ? -1 : 1;
    for (let line = line0, n = 0; n < 10000; line += dir, n++) {
        if (!layout.hidden(line)) {
            const l = layout.line(line), start = doc.lineStart(line);
            out.push({ anchor: start + layout.colIn(l, col0 * layout.charWidth), head: start + layout.colIn(l, col1 * layout.charWidth) });
        }
        if (line === line1) break;
    }
    ed.select(out, { main: out.length - 1 });
    ed.columns = { line0, col0, line1, col1, version: doc.version, selections: ed.selections };
}

const isWord = (c) => c !== '' && motion.charClass(c) === 1;

// Ctrl+D: the word at the caret first, then the next place that has the same text.
const addNext = (move) => (ed) => {
    const { doc } = ed;
    if (ed.selections.some(empty)) {
        ed.select(ed.selections.map((s) => { const w = motion.wordAt(doc, s.head); return empty(s) ? { anchor: w.from, head: w.to } : s; }), { main: ed.mainIndex });
        ed.wholeWords = ed.selections;
        return;
    }
    // Begun from a caret, only whole words are taken.
    const whole = ed.wholeWords === ed.selections;
    const s = ed.main, word = doc.slice(from(s), to(s)), text = doc.toString();
    const taken = new Set(ed.selections.map(from));
    const fits = (i) => !whole ||(!isWord(text[i - 1] || '') && !isWord(text[i + word.length] || ''));
    let i = text.indexOf(word, to(s)), wrapped = false;
    for (;;) {
        if (i < 0) { if (wrapped) return; wrapped = true; i = text.indexOf(word); }
        if (wrapped && i >= from(s)) return;
        if (!taken.has(i) && fits(i)) break;
        i = text.indexOf(word, i + 1);
    }
    const next = { anchor: i, head: i + word.length };
    const list = move ? ed.selections.filter((x) => x !== s) : ed.selections;
    ed.select([...list, next], { center: true });
    if (whole) ed.wholeWords = ed.selections;
};
commands.addSelectionToNextFindMatch = addNext(false);
commands.moveSelectionToNextFindMatch = addNext(true);
commands.selectHighlights = (ed) => {
    const { doc } = ed, s = ed.main, whole = empty(s);
    const w = whole ? motion.wordAt(doc, s.head) : { from: from(s), to: to(s) };
    const word = doc.slice(w.from, w.to), text = doc.toString(), out = [];
    if (!word.trim()) return false;
    let main = 0;
    for (let i = text.indexOf(word); i >= 0 && out.length < 10000; i = text.indexOf(word, i + word.length)) {
        if (whole && (isWord(text[i - 1] || '') || isWord(text[i + word.length] || ''))) continue;
        if (i === w.from) main = out.length;
        out.push({ anchor: i, head: i + word.length });
    }
    ed.select(out, { main, reveal: false });
};

// Grow: word, inside the brackets, the brackets, the lines, everything.
commands.smartSelectExpand = (ed) => {
    const { doc, hl } = ed;
    const grown = ed.selections.map((s) => {
        const a = from(s), b = to(s), steps = [];
        const w = motion.wordAt(doc, a);
        steps.push([w.from, w.to]);
        const around = enclosing(hl, a, b);
        if (around) steps.push([around.open + 1, around.close], [around.open, around.close + 1]);
        const first = doc.lineOf(a), last = doc.lineOf(b);
        steps.push([motion.lineHome(doc, doc.lineEnd(first)), doc.lineEnd(last)], [doc.lineStart(first), doc.lineEnd(last)], [0, doc.length]);
        const fit = steps.filter(([p, q]) => p <= a && q >= b && q - p > b - a).sort((x, y) => (x[1] - x[0]) - (y[1] - y[0]))[0];
        return fit ? { anchor: fit[0], head: fit[1] } : s;
    });
    (ed.grown = ed.grown && ed.grown.last === ed.selections ? ed.grown : { stack: [] }).stack.push(ed.selections);
    ed.select(grown, { main: ed.mainIndex, reveal: false });
    ed.grown.last = ed.selections;
};
commands.smartSelectShrink = (ed) => {
    if (!ed.grown || ed.grown.last !== ed.selections || !ed.grown.stack.length) return false;
    ed.select(ed.grown.stack.pop(), { main: ed.mainIndex, reveal: false });
    ed.grown.last = ed.selections;
};

// ── Whole lines ─────────────────────────────────────────────────────────────

/** The runs of lines the selections touch: [{ first, last }], without the last line when only its start is touched. */
export function lineRuns(ed) {
    const out = [];
    for (const s of ed.selections) {
        const first = ed.doc.lineOf(from(s));
        let last = ed.doc.lineOf(to(s));
        if (last > first && to(s) === ed.doc.lineStart(last)) last--;
        const prev = out[out.length - 1];
        if (prev && first <= prev.last + 1) prev.last = Math.max(prev.last, last);
        else out.push({ first, last });
    }
    return out;
}

function eachLine(ed, fn, options) {
    const edits = [];
    for (const { first, last } of lineRuns(ed)) for (let l = first; l <= last; l++) { const e = fn(l, ed.doc.line(l), ed.doc.lineStart(l)); if (e) edits.push(...[].concat(e)); }
    return ed.edit(edits, { reveal: false, ...options });
}

commands.deleteLines = (ed) => {
    const { doc } = ed, edits = [], carets = [];
    let gone = 0;
    for (const { first, last } of lineRuns(ed)) {
        const end = last + 1 < doc.lines;
        const a = end || !first ? doc.lineStart(first) : doc.lineEnd(first - 1), b = end ? doc.lineStart(last + 1) : doc.length;
        edits.push({ from: a, to: b, text: '' });
        carets.push(caret(a - gone));
        gone += b - a;
    }
    ed.edit(edits, { select: carets });
};

const moveLines = (dir) => (ed) => {
    const { doc } = ed, runs = lineRuns(ed);
    if (dir < 0 ? runs[0].first === 0 : runs[runs.length - 1].last === doc.lines - 1) return false;
    const edits = [];
    const moved = ed.selections.map((s) => ({ ...s }));
    for (const { first, last } of runs) {
        const other = dir < 0 ? first - 1 : last + 1;
        const a = doc.lineStart(Math.min(first, other)), b = doc.lineEnd(Math.max(last, other));
        const block = doc.slice(doc.lineStart(first), doc.lineEnd(last)), swap = doc.line(other);
        edits.push({ from: a, to: b, text: dir < 0 ? block + '\n' + swap : swap + '\n' + block });
        const by = dir * (swap.length + 1);
        ed.selections.forEach((s, i) => {
            if (from(s) >= doc.lineStart(first) && from(s) <= doc.lineEnd(last)) { moved[i].anchor += by; moved[i].head += by; }
        });
    }
    ed.edit(edits, { select: moved, main: ed.mainIndex });
};
commands.moveLinesUp = moveLines(-1);
commands.moveLinesDown = moveLines(1);

const copyLines = (dir) => (ed) => {
    const { doc } = ed, edits = [], moved = ed.selections.map((s) => ({ ...s }));
    let shift = 0;
    for (const { first, last } of lineRuns(ed)) {
        const a = doc.lineStart(first), b = doc.lineEnd(last), text = doc.slice(a, b);
        edits.push({ from: b, to: b, text: '\n' + text });
        const by = shift + (dir > 0 ? text.length + 1 : 0);
        ed.selections.forEach((s, i) => { if (from(s) >= a && from(s) <= b) { moved[i].anchor += by; moved[i].head += by; } });
        shift += text.length + 1;
    }
    ed.edit(edits, { select: moved, main: ed.mainIndex });
};
commands.copyLinesUp = copyLines(-1);
commands.copyLinesDown = copyLines(1);

commands.indentLines = (ed) => eachLine(ed, (l, text, start) => (text.trim() ? { from: start, text: indentText(ed.indent.size, ed.indent) } : null));
commands.outdentLines = (ed) => eachLine(ed, (l, text, start) => {
    const lead = /^[ \t]*/.exec(text)[0], columns = indentOf(lead, ed.indent.size);
    if (!columns) return null;
    return { from: start, to: start + lead.length, text: indentText(Math.floor((columns - 1) / ed.indent.size) * ed.indent.size, ed.indent) };
});
commands.reindentSelectedLines = (ed) => {
    // One line at a time: each depends on how the one above it ended up.
    const runs = lineRuns(ed);
    let join = false;
    for (const { first, last } of runs) {
        for (let l = first; l <= last; l++) {
            const text = ed.doc.line(l), lead = /^[ \t]*/.exec(text)[0], start = ed.doc.lineStart(l);
            const next = text.trim() ? indentText(lineIndent(ed.hl, l, ed.indent), ed.indent) : '';
            if (next !== lead) join = ed.edit([{ from: start, to: start + lead.length, text: next }], { join, reveal: false }) || join;
        }
    }
};
commands.reindentLines = (ed) => { const was = ed.selections; ed.select({ anchor: 0, head: ed.doc.length }, { reveal: false }); commands.reindentSelectedLines(ed); ed.select(was, { reveal: false }); };

commands.commentLine = (ed) => {
    const { doc } = ed;
    const comments = ed.hl.languageAt(lineRuns(ed)[0].first).comments;
    if (!comments.line) return comments.block ? wrapLines(ed, comments.block) : false;
    const mark = comments.line, lines = [];
    for (const { first, last } of lineRuns(ed)) for (let l = first; l <= last; l++) lines.push({ text: doc.line(l), start: doc.lineStart(l) });
    const full = lines.filter((l) => l.text.trim());
    const list = full.length ? full : lines;
    const off = full.length > 0 && full.every((l) => l.text.trimStart().startsWith(mark));
    const at = Math.min(...list.map((l) => /^\s*/.exec(l.text)[0].length));
    ed.edit(list.map(({ text, start }) => {
        if (!off) return { from: start + at, text: mark + ' ' };
        const i = text.indexOf(mark);
        return { from: start + i, to: start + i + mark.length + (text[i + mark.length] === ' ' ? 1 : 0) };
    }), { reveal: false });
};

function wrapLines(ed, [open, close]) {
    const edits = [];
    for (const { first, last } of lineRuns(ed)) {
        const a = motion.lineHome(ed.doc, ed.doc.lineEnd(first)), b = ed.doc.lineEnd(last);
        edits.push(...around(ed.doc, a, b, open, close));
    }
    ed.edit(edits, { reveal: false });
}

// The edits that put marks around a range, or take them off when they are there.
function around(doc, a, b, open, close) {
    const text = doc.slice(a, b), body = text.trim();
    if (body.startsWith(open) && body.endsWith(close) && body.length >= open.length + close.length) {
        const i = a + text.indexOf(open), j = a + text.lastIndexOf(close);
        const s1 = doc.char(i + open.length) === ' ' && i + open.length < j ? 1 : 0;
        const s2 = doc.char(j - 1) === ' ' && j - 1 > i + open.length ? 1 : 0;
        return [{ from: i, to: i + open.length + s1 }, { from: j - s2, to: j + close.length }];
    }
    return [{ from: a, text: open + ' ' }, { from: b, text: ' ' + close }];
}
commands.blockComment = (ed) => {
    const { block } = ed.hl.languageAt(ed.doc.lineOf(from(ed.main))).comments;
    if (!block) return false;
    ed.edit(ed.selections.flatMap((s) => around(ed.doc, from(s), to(s), ...block)), { reveal: false });
};

commands.joinLines = (ed) => {
    const edits = [];
    let done = 0;
    for (const { first, last } of lineRuns(ed)) {
        let some = false;
        for (let l = first; l < Math.max(last, first + 1) && l + 1 < ed.doc.lines; l++) {
            const next = ed.doc.line(l + 1), text = ed.doc.line(l), tail = text.length - text.trimEnd().length;
            some = some || !!text.trim();
            // The space of a blank line is taken already by the line before it.
            const a = Math.max(done, ed.doc.lineEnd(l) - tail);
            done = ed.doc.lineStart(l + 1) + /^\s*/.exec(next)[0].length;
            edits.push({ from: a, to: done, text: next.trim() && some ? ' ' : '' });
        }
    }
    ed.edit(edits);
};

const sortLines = (dir) => (ed) => {
    const edits = lineRuns(ed).map(({ first, last }) => {
        const a = ed.doc.lineStart(first), b = ed.doc.lineEnd(last);
        return { from: a, to: b, text: ed.doc.slice(a, b).split('\n').sort((x, y) => dir * (x < y ? -1 : x > y ? 1 : 0)).join('\n') };
    });
    ed.edit(edits, { reveal: false });
};
commands.sortLinesAscending = sortLines(1);
commands.sortLinesDescending = sortLines(-1);

commands.trimTrailingWhitespace = (ed) => {
    const edits = [];
    let at = 0;
    for (const text of ed.doc.toString().split('\n')) {
        const n = text.trimEnd().length;
        if (n < text.length) edits.push({ from: at + n, to: at + text.length });
        at += text.length + 1;
    }
    return ed.edit(edits, { reveal: false });
};

const transform = (fn) => (ed) => ed.edit(ed.selections.map((s) => {
    const w = empty(s) ? motion.wordAt(ed.doc, s.head) : { from: from(s), to: to(s) };
    return { ...w, text: fn(ed.doc.slice(w.from, w.to)) };
}), { select: ed.selections.map((s) => ({ ...s })), main: ed.mainIndex });
commands.transformToUppercase = transform((t) => t.toUpperCase());
commands.transformToLowercase = transform((t) => t.toLowerCase());

commands.transposeLetters = (ed) => {
    const edits = [];
    for (const s of ed.selections) {
        const { line, col } = ed.doc.at(s.head);
        if (!empty(s) || !col) continue;
        const mid = s.head === ed.doc.lineEnd(line) ? motion.prevChar(ed.doc, s.head) : s.head;
        const a = motion.prevChar(ed.doc, mid), b = motion.nextChar(ed.doc, mid);
        if (a < ed.doc.lineStart(line)) continue;
        edits.push({ from: a, to: b, text: ed.doc.slice(mid, b) + ed.doc.slice(a, mid) });
    }
    return ed.edit(edits);
};

// ── The rest ────────────────────────────────────────────────────────────────

commands.undo = (ed) => ed.undo();
commands.redo = (ed) => ed.redo();
commands.save = (ed) => ed.emit('save');
commands.toggleWordWrap = (ed) => {
    const top = ed.view.anchor();
    ed.setOptions({ wrap: !ed.options.wrap });
    ed.view.restore(top);
};
commands.fontZoomIn = (ed) => ed.setOptions({ fontSize: Math.min(60, ed.options.fontSize + 1) });
commands.fontZoomOut = (ed) => ed.setOptions({ fontSize: Math.max(6, ed.options.fontSize - 1) });
commands.fontZoomReset = (ed) => ed.setOptions({ fontSize: 14 });

const marker = (dir) => (ed) => {
    const list = [...(ed.marks.get('problems') || [])].sort((a, b) => a.from - b.from);
    if (!list.length) return false;
    const at = ed.main.head;
    const next = dir > 0 ? list.find((m) => m.from > at) || list[0] : list.filter((m) => m.from < at).pop() || list[list.length - 1];
    ed.select(next.from, { center: true });
    ed.emit('marker', next);
};
commands.nextMarker = marker(1);
commands.previousMarker = marker(-1);

Object.assign(commands, typingCommands, foldCommands);
