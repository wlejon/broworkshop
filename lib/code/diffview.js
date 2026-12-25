// diffview.js — two versions of a text shown side by side or in one column, what
// changed coloured by line and by word; and conflicts of a merge, each settled
// with a click. The changed text is an editor like any other: it can be typed in.
//
//   const view = diffView(element, { original, modified, language: 'javascript' });
//   view.next(1);  view.revert(0);  view.setMode('inline');
//   mergeView(element, { base, ours, theirs });

import { diffLines, diffWords } from './diff.js';
import { Doc } from './document.js';
import { codeEditor } from './editor.js';
import { showCarets } from './folding.js';
import { clock } from './lexer.js';
import { mergeCode, mergesAs } from './merge/index.js';
import { make } from './popup.js';
import { LiveMatches } from './scan.js';

const linesOf = (doc) => doc.toString().split('\n');

export class DiffView {
    /** Options: `original` and `modified` (texts, or documents), `mode` 'side' or 'inline', and an editor's own. */
    constructor(element, { original = '', modified = '', mode = 'side', ...options } = {}) {
        this.box = make('div');
        this.box.style.cssText = 'display:flex;width:100%;height:100%;min-width:0;';
        element.append(this.box);
        const pane = () => { const el = make('div'); el.style.cssText = 'flex:1 1 0;min-width:0;height:100%;overflow:hidden;'; this.box.append(el); return el; };
        this.left = pane();
        this.right = pane();
        const source = (v) => (typeof v === 'string' ? { value: v } : { doc: v });
        const shared = { scrollBeyond: false, occurrences: false, ...options };
        this.before = codeEditor(this.left, { ...shared, ...source(original), readOnly: true, minimap: false, label: 'Original text' });
        this.after = codeEditor(this.right, { ...shared, ...source(modified), minimap: false, label: 'Changed text' });
        this.hunks = [];
        this.removers = [];
        this.pads = [];
        this.wrap = options.wrap || false;
        this.before.addLineStyle((line) => this.style(line, 'a'));
        this.after.addLineStyle((line) => this.style(line, 'b'));
        let leading = null;
        const follow = (from, to) => from.on('scroll', ({ x, y }) => {
            if (leading && leading !== from) return;
            leading = from;
            to.view.scrollTo(x, y);
            leading = null;
        });
        follow(this.before, this.after);
        follow(this.after, this.before);
        for (const ed of [this.before, this.after]) {
            // Until it is compared again the hunks are of the text as it was.
            ed.on('change', () => { this.stale = true; clearTimeout(this.timer); this.timer = setTimeout(() => this.update(), 120); });
            ed.on('fold', () => { this.mirror(ed); this.level(); });
            ed.on('resize', () => this.level());
            ed.own.toggleWordWrap = () => this.setWrap(!this.wrap);
        }
        this.after.on('gutter', ({ line, x }) => { if (x >= 0 && x < 16) { const i = this.hunks.findIndex((h) => this.signLine(h) === line); if (i >= 0) this.revert(i); } });
        this.setMode(mode);
    }

    get value() { return this.after.value; }

    /** 'side' for two columns, 'inline' for one. */
    setMode(mode) {
        this.mode = mode;
        this.left.style.display = mode === 'inline' ? 'none' : '';
        this.setWrap(this.wrap);
        this.update();
    }

    /** Wrap long lines: true, a number of columns, or false. Side by side both wrap at the same one. */
    setWrap(wrap) {
        this.wrap = wrap;
        for (const ed of [this.before, this.after]) if (ed.options.wrap !== wrap) ed.setOptions({ wrap });
        this.level();
    }

    setOriginal(text) { this.before.doc.replaceAll(text); this.update(); }

    // Where the sign that takes a change back is: the first changed line, or the one a deletion was at.
    signLine(h) { return Math.min(h.b0, this.after.doc.lines - 1); }

    /** Compare again: done by itself shortly after a change. */
    update() {
        clearTimeout(this.timer);
        this.stale = false;
        for (const remove of this.removers) remove();
        this.removers = [];
        const a = linesOf(this.before.doc), b = linesOf(this.after.doc);
        this.hunks = diffLines(a, b);
        this.at = { a: new Map(), b: new Map() };
        const marks = { a: [], b: [] };
        this.hunks.forEach((h, i) => {
            for (let l = h.a0; l < h.a1; l++) this.at.a.set(l, i);
            for (let l = h.b0; l < h.b1; l++) this.at.b.set(l, i);
            const old = a.slice(h.a0, h.a1), now = b.slice(h.b0, h.b1);
            const words = old.length && now.length ? diffWords(old.join('\n'), now.join('\n')) : null;
            const start = { a: this.before.doc.lineStart(h.a0), b: this.after.doc.lineStart(h.b0) };
            if (words) {
                for (const [p, q] of words.a) marks.a.push({ from: start.a + p, to: start.a + q, fill: 'removedText' });
                for (const [p, q] of words.b) marks.b.push({ from: start.b + p, to: start.b + q, fill: 'addedText' });
            }
            const end = Math.max(start.b, h.b1 > h.b0 ? this.after.doc.lineEnd(h.b1 - 1) : start.b);
            marks.b.push({ from: start.b, to: Math.max(end, start.b + 1), ruler: h.a0 === h.a1 ? 'addedMark' : h.b0 === h.b1 ? 'removedMark' : 'changedMark' });
            if (this.mode === 'inline' && old.length) this.showOld(h, old, words);
        });
        this.mirror(this.after);
        this.level();
        this.before.setMarks('diff', marks.a);
        this.after.setMarks('diff', marks.b);
        this.before.view.invalidate();
        this.after.view.invalidate();
        this.after.emit('diff', { hunks: this.hunks });
    }

    // Empty rows on the side of a change that takes fewer keep the rest level. What
    // counts is the rows that are seen: lines may be wrapped, or folded away.
    level() {
        clearTimeout(this.leveling);
        if (this.stale) return;
        for (const remove of this.pads) remove();
        this.pads = [];
        const both = [this.before, this.after];
        if (this.mode === 'inline' || both.some((ed) => !ed.view.width)) return;
        let done = true;
        if (this.wrap) {
            const cols = Math.min(...both.map((ed) => Math.floor(ed.view.textWidth / ed.view.layout.charWidth) - 1));
            const wrap = Math.max(10, typeof this.wrap === 'number' ? Math.min(this.wrap, cols) : cols);
            for (const ed of both) {
                if (ed.options.wrap !== wrap) ed.setOptions({ wrap });
                done = ed.view.layout.work(clock, 40) && done;
            }
        }
        const rows = (ed, from, to) => {
            const { layout } = ed.view;
            if (this.wrap) for (let l = from; l < to && l < from + 5000; l++) layout.refresh(l);
            return layout.rowOf(to) - layout.rowOf(from);
        };
        // All are counted before the first is put in: a pad is a row too.
        const more = this.hunks.map((h) => rows(this.before, h.a0, h.a1) - rows(this.after, h.b0, h.b1));
        this.hunks.forEach((h, i) => {
            if (more[i]) this.pads.push(this.block(more[i] > 0 ? this.after : this.before, more[i] > 0 ? h.b1 : h.a1, { rows: Math.abs(more[i]), fill: 'blank' }));
        });
        // Very long texts are measured a little at a time.
        if (!done) this.leveling = setTimeout(() => this.level(), 60);
    }

    // ── Folds ───────────────────────────────────────────────────────────────

    // The line beside one of a side that did not change, or -1 when it did.
    across(line, side) {
        const other = side === 'a' ? 'b' : 'a';
        let shift = 0;
        for (const h of this.hunks) {
            if (line < h[side + 0]) break;
            if (line < h[side + 1]) return -1;
            shift = h[other + 1] - h[side + 1];
        }
        return line + shift;
    }

    // What is folded on one side is folded on the other: the lines there that go with it.
    mirror(source) {
        if (this.mode === 'inline' || this.stale) return;
        const side = source === this.after ? 'b' : 'a', other = source === this.after ? this.before : this.after;
        const { layout } = other.view, wanted = [];
        // The first and last lines from l to end that did not change, beside which there is a line.
        const paired = (l, end) => {
            for (const h of this.hunks) if (l >= h[side + 0] && l < h[side + 1]) l = h[side + 1];
            for (const h of this.hunks) if (end >= h[side + 0] && end < h[side + 1]) end = h[side + 0] - 1;
            return l <= end ? [this.across(l, side), this.across(end, side)] : null;
        };
        for (const f of source.view.layout.folds) {
            const pair = paired(f.line + 1, f.end);
            if (!pair) continue;
            const head = this.across(f.line, side), line = head >= 0 ? head : pair[0] - 1, last = wanted[wanted.length - 1];
            // Two folds with nothing left between them on this side are one.
            if (last && line <= last.end) last.end = pair[1];
            else if (line >= 0) wanted.push({ line, end: pair[1] });
        }
        const back = side === 'a' ? 'b' : 'a';
        const alone = (f) => { for (let l = f.line + 1; l <= f.end; l++) if (this.across(l, back) >= 0) return false; return true; };
        for (const f of layout.folds.slice()) if (!wanted.some((w) => w.line === f.line && w.end === f.end) && !alone(f)) layout.unfold(f);
        for (const w of wanted) { layout.unfold(layout.foldOver(w.line)); layout.fold(w.line, w.end); }
        showCarets(other);
        other.view.invalidate();
    }

    /** Fold away what is the same on both sides, but for `context` lines around each change; or show it all again. */
    hideSame(on = true, context = 3) {
        if (this.stale) this.update();
        const ed = this.after, { layout } = ed.view, { lines } = ed.doc;
        for (const f of layout.folds.slice()) layout.unfold(f);
        this.hiding = on && this.hunks.length > 0;
        if (this.hiding) {
            for (let i = 0; i <= this.hunks.length; i++) {
                // A fold shows its first line.
                const line = i ? Math.max(0, this.hunks[i - 1].b1 + context - 1) : 0, end = i < this.hunks.length ? this.hunks[i].b0 - context - 1 : lines - 1;
                if (end - line >= 3) layout.fold(line, end);
            }
        }
        showCarets(ed);
        this.mirror(ed);
        this.level();
        ed.view.clampScroll();
        ed.view.invalidate();
    }

    showOld(h, old, words) {
        const spans = [];
        if (words) {
            // From places in the whole text to places in its lines.
            let line = 0, start = 0;
            for (let [p, q] of words.a) {
                while (p < q) {
                    while (p > start + old[line].length) start += old[line++].length + 1;
                    const stop = Math.min(q, start + old[line].length);
                    if (stop > p) spans.push([line, p - start, stop - start]);
                    p = Math.max(stop, p) + 1;
                }
            }
        }
        this.removers.push(this.block(this.after, h.b0, { rows: old.length, lines: old, fill: 'removed', color: 'text', spans, spanFill: 'removedText' }));
    }

    // A block before a line, or after the last one. Before one that is folded away: before the next that is seen.
    block(ed, line, block) {
        const { layout } = ed.view;
        const fold = () => (line < ed.doc.lines && layout.hidden(line) ? layout.foldOver(line) : null);
        for (let f = fold(); f; f = fold()) line = f.end + 1;
        const last = line >= ed.doc.lines;
        if (last) { line = ed.doc.lines - 1; if (layout.hidden(line)) line = layout.foldOver(line).line; }
        return ed.addBlock({ ...block, above: !last, pos: ed.doc.lineStart(line) });
    }

    style(line, side) {
        const { at } = this;
        if (!at) return null;
        const i = at[side].get(line);
        if (side === 'b') {
            const h = this.hunks.find((x) => this.signLine(x) === line);
            const sign = h && !this.after.options.readOnly ? { sign: '↶', signColor: 'gutterActive' } : null;
            return i === undefined ? sign : { ...sign, fill: 'added', bar: 'addedMark' };
        }
        return i === undefined ? null : { fill: 'removed', bar: 'removedMark' };
    }

    /** Go to the next change (1) or the one before (-1) from the caret. */
    next(dir = 1) {
        const line = this.after.doc.lineOf(this.after.main.head), list = this.hunks;
        if (!list.length) return false;
        const h = dir > 0 ? list.find((x) => this.signLine(x) > line) || list[0] : list.filter((x) => this.signLine(x) < line).pop() || list[list.length - 1];
        this.after.select(this.after.doc.lineStart(this.signLine(h)), { center: true });
        return true;
    }

    /** Make a changed stretch as it was. */
    revert(index) {
        const h = this.hunks[index], a = this.before.doc, b = this.after.doc;
        if (!h) return false;
        let text = h.a1 > h.a0 ? a.slice(a.lineStart(h.a0), a.lineEnd(h.a1 - 1)) : '';
        let from, to;
        if (h.b1 > h.b0) {
            from = b.lineStart(h.b0);
            to = b.lineEnd(h.b1 - 1);
            // Lines that were not there go with their line end.
            if (h.a1 === h.a0) { if (h.b1 < b.lines) to++; else if (from > 0) from--; }
        } else if (h.b0 < b.lines) { from = to = b.lineStart(h.b0); text += '\n'; } else { from = to = b.length; text = '\n' + text; }
        this.after.edit([{ from, to, text }], { reveal: false });
        this.update();
        return true;
    }

    dispose() {
        clearTimeout(this.timer);
        clearTimeout(this.leveling);
        this.before.dispose();
        this.after.dispose();
        this.box.remove();
    }
}

export const diffView = (element, options) => new DiffView(typeof element === 'string' ? document.querySelector(element) : element, options);

// ── Conflicts ───────────────────────────────────────────────────────────────

/** The conflicts marked in a text: [{ start, middle, end, base }] as lines; `base` is that of ||||||| or -1. */
export function findConflicts(text) {
    const doc = new Doc(text);
    return conflictsOf(doc, new LiveMatches(doc, conflictMarks()).list);
}

const conflictMarks = () => /^(?:(?:<{7}|\|{7}|>{7})(?=[ \t]|$)|={7}$)/gm;

// The conflicts that the marks found in a document make.
function conflictsOf(doc, marks) {
    const out = [];
    let c = null;
    for (const m of marks) {
        const i = doc.lineOf(m.from), kind = m.match[0][0];
        if (kind === '<') c = { start: i, base: -1, middle: -1, end: -1 };
        else if (c && kind === '|') c.base = i;
        else if (c && kind === '=') c.middle = i;
        else if (c && c.middle >= 0 && kind === '>') { c.end = i; out.push(c); c = null; }
    }
    return out;
}

/**
 * Colour the conflicts in an editor's text and put above each what settles it.
 * Emits 'conflicts' with how many are left. Returns what takes it away.
 */
export function showConflicts(ed) {
    let list = [], removers = [], timer = 0;
    // The whole text is read once; after that an edit is looked at in its own lines.
    let marks = new LiveMatches(ed.doc, conflictMarks());
    const settle = (c, keep) => {
        const { doc } = ed, part = (a, b) => (b > a ? doc.slice(doc.lineStart(a), doc.lineEnd(b - 1)) : null);
        const ours = part(c.start + 1, c.base >= 0 ? c.base : c.middle), theirs = part(c.middle + 1, c.end);
        const text = (keep === 'ours' ? [ours] : keep === 'theirs' ? [theirs] : [ours, theirs]).filter((t) => t !== null).join('\n');
        const from = doc.lineStart(c.start), last = c.end + 1 >= doc.lines, none = (keep !== 'theirs' && ours !== null) || (keep !== 'ours' && theirs !== null);
        ed.edit([{ from, to: last ? doc.length : doc.lineStart(c.end + 1), text: text + (none && !last ? '\n' : '') }], { select: { anchor: from, head: from } });
        update();
    };
    const update = () => {
        clearTimeout(timer);
        for (const r of removers) r();
        removers = [];
        list = conflictsOf(ed.doc, marks.list);
        list.forEach((c) => {
            const bar = make('div');
            bar.style.cssText = 'display:flex;gap:14px;align-items:center;font:12px system-ui,sans-serif;color:var(--ce-accent);';
            for (const [keep, name] of [['ours', 'Keep ours'], ['theirs', 'Keep theirs'], ['both', 'Keep both']]) {
                const b = make('span', '', name);
                b.style.cursor = 'pointer';
                b.setAttribute('role', 'button');
                b.addEventListener('mousedown', (e) => e.preventDefault());
                b.addEventListener('click', () => settle(c, keep));
                bar.append(b);
            }
            removers.push(ed.addBlock({ el: bar, rows: 1, above: true, pos: ed.doc.lineStart(c.start) }));
        });
        ed.view.invalidate();
        ed.emit('conflicts', { count: list.length });
    };
    const off = ed.addLineStyle((line) => {
        const c = list.find((x) => line >= x.start && line <= x.end);
        if (!c) return null;
        if (line === c.start || line === c.end || line === c.middle || line === c.base) return { fill: 'changed' };
        return line < c.middle ? (c.base >= 0 && line > c.base ? { fill: 'blank' } : { fill: 'added', bar: 'addedMark' }) : { fill: 'removed', bar: 'removedMark' };
    });
    const changed = ({ edits }) => {
        marks.change(edits);
        if (!marks.list.length && !removers.length) return;
        list = [];
        clearTimeout(timer);
        timer = setTimeout(update, 100);
    };
    const offs = [off, ed.on('change', changed), ed.on('document', () => { marks = new LiveMatches(ed.doc, conflictMarks()); removers = []; update(); })];
    update();
    const stop = () => { clearTimeout(timer); for (const f of offs) f(); for (const r of removers) r(); };
    // Object.assign would copy what count is now.
    return Object.defineProperties(stop, { settle: { value: (i, keep) => { if (list[i]) settle(list[i], keep); } }, count: { get: () => list.length } });
}

/**
 * Three texts merged: ours and theirs above, each beside what it was made from, and below them the result to edit. `path` or
 * `language` says how they are merged, and `merged` of what is answered how it went (merge/index.js).
 */
export function mergeView(element, { base = '', ours = '', theirs = '', oursName = 'ours', theirsName = 'theirs', ...options } = {}) {
    if (typeof element === 'string') element = document.querySelector(element);
    const box = make('div');
    box.style.cssText = 'display:flex;flex-direction:column;width:100%;height:100%;gap:2px;';
    const row = make('div'), under = make('div');
    row.style.cssText = 'flex:2 1 0;min-height:0;display:flex;gap:2px;';
    under.style.cssText = 'flex:3 1 0;min-height:0;';
    box.append(row, under);
    element.append(box);
    const sides = [ours, theirs].map((text) => {
        const cell = make('div');
        cell.style.cssText = 'flex:1 1 0;min-width:0;height:100%;';
        row.append(cell);
        return new DiffView(cell, { ...options, original: base, modified: text, mode: 'inline', readOnly: true });
    });
    const merged = mergeCode(base, ours, theirs, { file: options.path || '', language: options.language || mergesAs(options.path || ''), oursName, theirsName });
    const result = codeEditor(under, { ...options, value: merged.text, minimap: false, label: 'Merged text' });
    const conflicts = showConflicts(result);
    return {
        merged,
        ours: sides[0], theirs: sides[1], result, conflicts,
        get value() { return result.value; },
        dispose() { conflicts(); for (const s of sides) s.dispose(); result.dispose(); box.remove(); },
    };
}
