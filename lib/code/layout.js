// layout.js — which row of the page each line is on, and where in it a column is.
//
// A line takes as many rows as wrapping needs, none when a fold hides it, and
// more when a block (a widget, a hint of several lines) sits above or below it.
// Only lines that are looked at are measured. A line of plain ASCII needs no
// measuring at all: column times character width; others are cut into runs.

import { hasRtl, levels, reorder } from './bidi.js';
import { mapPos } from './document.js';
import { indentOf, LINE_LIMIT } from './lexer.js';
import { LineList } from './linelist.js';

const PLAIN = /^[\x20-\x7e]*$/;
const RUNS = /[\x20-\x7e]+|\t|(?:[\ud800-\udbff][\udc00-\udfff]|[^\x20-\x7e\t]){1,200}/g;
const BREAK = /[\s\-,;.)\]}>/|&+=]/;

export class Layout {
    /**
     * `measure(text)` is a text's width in pixels. `tokens(line)` is a line's
     * tokens: in a line with right-to-left text each is ordered by itself, so that
     * two such strings with an operator between them do not change places.
     */
    constructor(doc, measure, tokens = () => [0, 0]) {
        this.doc = doc;
        this.measure = measure;
        this.tokens = tokens;
        this.mixed = false;      // a line with right-to-left text was laid out
        this.charWidth = measure('0'.repeat(64)) / 64;
        this.tabSize = 4;
        this.wrapWidth = 0;      // 0: lines are not wrapped
        this.folds = [];         // { line, end }: lines line+1..end are hidden; in order, none in another
        this.blocks = [];        // { pos, rows, above, el | lines }
        this.inlaySets = new Map(); // see setInlays
        this.inlays = new Map(); // line → [{ col, text, kind }]
        this.rows = new LineList({ zero: 0, of: (v) => v });
        this.cache = new Map();
        this.measured = 0;       // with wrapping, lines before this have their true row count
        this.reset();
        this.off = doc.on('change', (e) => this.changed(e));
    }

    reset() {
        this.cache.clear();
        this.rows.reset(this.doc.lines, 1);
        this.measured = 0;
        for (const f of this.folds) this.hide(f);
        for (const b of this.blocks) this.refresh(this.doc.lineOf(b.pos));
    }

    setMetrics({ charWidth = this.charWidth, tabSize = this.tabSize, wrapWidth = this.wrapWidth }) {
        if (charWidth === this.charWidth && tabSize === this.tabSize && wrapWidth === this.wrapWidth) return false;
        Object.assign(this, { charWidth, tabSize, wrapWidth });
        this.reset();
        return true;
    }

    changed({ edits, lines }) {
        const { doc, rows } = this;
        this.cache.clear();
        for (let i = lines.length - 1; i >= 0; i--) {
            const { line, removed, added } = lines[i];
            rows.splice(line, removed + 1, new Array(added + 1).fill(1));
            this.measured = this.measured > line + removed ? this.measured + added - removed : Math.min(this.measured, line);
            const shift = added - removed;
            for (const f of this.folds) {
                if (f.line > line + removed) { f.line += shift; f.end += shift; }
                else if (f.end >= line && !(f.line === line && !removed && !added)) {
                    // An edit in what a fold hides opens it.
                    f.broken = true;
                    f.line = Math.min(f.line, line);
                    f.end = Math.max(f.end, line + removed) + shift;
                }
            }
        }
        for (const f of this.folds) if (f.broken) this.show(f);
        this.folds = this.folds.filter((f) => !f.broken);
        for (const b of this.blocks) b.pos = mapPos(b.pos, edits, -1);
        if (this.inlaySets.size) {
            for (const list of this.inlaySets.values()) for (const i of list) i.pos = mapPos(i.pos, edits);
            this.placeInlays();
        }
        if (this.wrapWidth) {
            // Lines are now in the new text's numbers.
            let shift = 0;
            for (const { line, removed, added } of lines) {
                const first = line + shift;
                if (added > 200) this.measured = Math.min(this.measured, first);
                else for (let l = first; l <= first + added; l++) this.refresh(l);
                shift += added - removed;
            }
        }
        for (const b of this.blocks) this.refresh(doc.lineOf(b.pos));
    }

    /**
     * Show text that is not in the document: [{ pos, text, kind, after }], kind
     * 'ghost', 'hint' or 'compose'; `after` keeps a caret at pos in front of it.
     * Each `name` is a set of its own that this replaces.
     */
    setInlays(name, list) {
        const old = [...this.inlays.keys()];
        if (list.length) this.inlaySets.set(name, list.map((i) => ({ ...i })));
        else if (!this.inlaySets.delete(name)) return;
        this.placeInlays();
        if (this.wrapWidth) for (const line of new Set([...old, ...this.inlays.keys()])) this.refresh(line);
    }

    placeInlays() {
        this.inlays = new Map();
        this.cache.clear();
        for (const list of this.inlaySets.values()) {
            for (const i of list) {
                const { line, col } = this.doc.at(i.pos);
                i.col = col;
                const there = this.inlays.get(line);
                if (there) there.push(i); else this.inlays.set(line, [i]);
            }
        }
        for (const list of this.inlays.values()) list.sort((a, b) => a.col - b.col);
    }

    // ── Rows ────────────────────────────────────────────────────────────────

    blockRows(line, above) {
        let n = 0;
        for (const b of this.blocks) if (b.above === above && this.doc.lineOf(b.pos) === line) n += b.rows;
        return n;
    }

    /** Give a line its true number of rows; answers whether it changed. */
    refresh(line) {
        const old = this.rows.get(line);
        if (!old) return false;
        const rows = (this.wrapWidth ? this.line(line).starts.length : 1) + (this.blocks.length ? this.blockRows(line, true) + this.blockRows(line, false) : 0);
        if (rows === old) return false;
        this.rows.set(line, rows);
        return true;
    }

    /** Count rows of lines not looked at yet, for up to `ms`; true when there is none left. */
    work(clock, ms) {
        if (!this.wrapWidth) return true;
        const { doc } = this, until = clock() + ms;
        while (this.measured < doc.lines && clock() < until) {
            const stop = Math.min(doc.lines, this.measured + 500);
            const cols = Math.floor(this.wrapWidth / this.charWidth);
            let line = this.measured;
            for (const text of doc.slice(doc.lineStart(line), doc.lineEnd(stop - 1)).split('\n')) {
                // A line that surely fits has the one row it was given.
                if (text.length > cols / 2 && (text.length > cols || !PLAIN.test(text))) this.refresh(line);
                line++;
            }
            this.measured = stop;
        }
        return this.measured >= doc.lines;
    }

    get totalRows() { return this.rows.total; }

    /** The first row of a line, a block above it included. */
    rowOf(line) { return this.rows.before(line); }

    /** The line at a row: { line, row: its first row }. */
    atRow(row) {
        const hit = this.rows.seek(0, 0, (sum, v) => sum + v > row, (sum, chunk) => sum + chunk <= row);
        if (hit) return { line: hit.line, row: hit.sum };
        let line = this.doc.lines - 1;
        while (line > 0 && !this.rows.get(line)) line--;
        return { line, row: this.rowOf(line) };
    }

    hidden(line) { return this.rows.get(line) === 0; }

    // ── Folds ───────────────────────────────────────────────────────────────

    hide(fold) {
        const n = fold.end - fold.line;
        this.rows.splice(fold.line + 1, n, new Array(n).fill(0));
    }

    show(fold) {
        const first = Math.max(0, fold.line + 1), n = Math.min(fold.end, this.doc.lines - 1) - first + 1;
        if (n <= 0) return;
        this.rows.splice(first, n, new Array(n).fill(1));
        this.measured = Math.min(this.measured, first);
        for (const b of this.blocks) this.refresh(this.doc.lineOf(b.pos));
    }

    foldAt(line) { return this.folds.find((f) => f.line === line) || null; }
    foldOver(line) { return this.folds.find((f) => f.line < line && f.end >= line) || null; }

    fold(line, end) {
        if (end <= line || this.foldAt(line)) return false;
        // One fold holds the ones that were made inside it.
        this.folds = this.folds.filter((f) => !(f.line > line && f.line <= end));
        const fold = { line, end };
        this.folds.push(fold);
        this.folds.sort((a, b) => a.line - b.line);
        this.hide(fold);
        return true;
    }

    unfold(fold) {
        if (!fold) return false;
        this.folds = this.folds.filter((f) => f !== fold);
        this.show(fold);
        return true;
    }

    // ── A line ──────────────────────────────────────────────────────────────

    /**
     * { text, runs (null for plain text), width, starts, indent }. In a line with
     * right-to-left text also `rowX`, the x at which each of its rows begins, and
     * `seen`, the runs as they stand from left to right; `runs` are as written.
     */
    line(line) {
        let l = this.cache.get(line);
        if (l) return l;
        const text = this.doc.line(line), inlays = this.inlays.get(line);
        l = { text, runs: null, width: text.length * this.charWidth, starts: [0], indent: 0, rowX: null, seen: null };
        if (inlays || !PLAIN.test(text)) {
            const order = text.length <= LINE_LIMIT && hasRtl(text) ? this.levelsOf(line, text) : null;
            this.cut(l, inlays, order);
            if (this.wrapWidth && l.width > this.wrapWidth) this.wrap(l);
            if (order) this.arrange(l, order);
        } else if (this.wrapWidth && l.width > this.wrapWidth) this.wrap(l);
        if (this.cache.size > 400) this.cache.clear();
        this.cache.set(line, l);
        return l;
    }

    levelsOf(line, text) {
        this.mixed = true;
        const out = new Array(text.length).fill(0), tokens = this.tokens(line);
        for (let t = 0; t < tokens.length; t += 2) levels(text, tokens[t], t + 2 < tokens.length ? tokens[t + 2] : text.length, out);
        return out;
    }

    // Put the runs of each row in the order they are seen, and give them their x. Until
    // then they have no `level` and stand as written: wrapping counts on that.
    arrange(l, order) {
        const { starts } = l, rows = starts.map(() => []), runs = [];
        let s = 0;
        const add = (r) => {
            r.level = order[Math.min(r.from, order.length - 1)];
            while (s + 1 < starts.length && r.from >= starts[s + 1]) s++;
            rows[s].push(r);
            runs.push(r);
        };
        for (let r of l.runs) {
            // A run that goes on in the next row is cut there.
            for (const stop of starts) {
                if (stop <= r.from || stop >= r.to) continue;
                const w = this.widthTo(r, stop - r.from), n = stop - r.from;
                add({ ...r, to: stop, w, text: r.text.slice(0, n) });
                r = { ...r, from: stop, w: r.w - w, text: r.text.slice(n) };
            }
            add(r);
        }
        l.runs = runs;
        l.rowX = [];
        l.seen = [];
        let x = 0;
        for (const row of rows) {
            l.rowX.push(x);
            for (const r of reorder(row)) { r.x = x; x += r.w; l.seen.push(r); }
        }
        l.width = x;
    }

    // Runs: { from, to, x, w, text, kind }, kind 0 plain, 1 a tab, 2 measured, 3 an inlay. `order`: levels to cut at.
    cut(l, inlays, order = null) {
        const runs = [], cw = this.charWidth, tab = this.tabSize * cw;
        let x = 0, col = 0, k = 0;
        const add = (from, to, w, text, kind, inlay) => { runs.push({ from, to, x, w, text, kind, inlay }); x += w; };
        const put = (upTo) => {
            while (inlays && k < inlays.length && inlays[k].col <= upTo) {
                const i = inlays[k++];
                add(col, col, this.measure(i.text), i.text, 3, i);
            }
        };
        RUNS.lastIndex = 0;
        for (let m = RUNS.exec(l.text); m; m = RUNS.exec(l.text)) {
            let part = m[0], c = part.charCodeAt(0);
            const end = m.index + part.length;
            while (part) {
                put(col);
                // An inlay inside a run cuts it in two.
                let next = inlays && k < inlays.length && inlays[k].col < end ? inlays[k].col - col : part.length;
                if (order) { let same = 1; while (same < next && order[col + same] === order[col]) same++; next = same; }
                const piece = part.slice(0, next);
                if (c === 9) add(col, col + 1, tab - (x % tab) || tab, '', 1);
                else if (c >= 0x20 && c <= 0x7e) add(col, col + piece.length, piece.length * cw, piece, 0);
                else add(col, col + piece.length, this.measure(piece), piece, 2);
                col += piece.length;
                part = part.slice(piece.length);
                c = part.charCodeAt(0);
            }
        }
        put(Infinity);
        l.runs = runs;
        l.width = x;
    }

    wrap(l) {
        const { text } = l, W = this.wrapWidth;
        l.indent = Math.min(indentOf(text, this.tabSize) * this.charWidth, W / 2);
        let start = 0, room = W;
        for (;;) {
            const x0 = this.xIn(l, start);
            if (l.width - x0 <= room) break;
            let end = Math.max(start + 1, this.colIn(l, x0 + room, true));
            if (end >= text.length) break;
            const c = text.charCodeAt(end);
            if (c >= 0xdc00 && c < 0xe000 && end - 1 > start) end--;
            for (let i = end; i > start + (end - start) / 3; i--) if (BREAK.test(text[i - 1])) { end = i; break; }
            l.starts.push(end);
            start = end;
            room = W - l.indent;
        }
    }

    // The run that holds a column.
    runAt(l, col) {
        const { runs } = l;
        let a = 0, b = runs.length - 1;
        while (a < b) {
            const mid = (a + b + 1) >> 1;
            if (runs[mid].from <= col) a = mid; else b = mid - 1;
        }
        // Before a suggestion that is shown at the column, not behind it.
        while (a > 0 && runs[a].from === col && runs[a - 1].kind === 3 && runs[a - 1].inlay.after) a--;
        return runs[a];
    }

    /** The run (its index) that holds the character after a column. */
    runFor(l, col) {
        const { runs } = l;
        let a = 0, b = runs.length - 1;
        while (a < b) { const mid = (a + b) >> 1; if (runs[mid].to <= col) a = mid + 1; else b = mid; }
        return a;
    }

    // How wide the first `n` characters of a run are.
    widthTo(r, n) { return n <= 0 ? 0 : n >= r.to - r.from ? r.w : r.kind === 0 ? n * this.charWidth : this.measure(r.text.slice(0, n)); }

    /** The x of a column that is in a run or at its ends. */
    xOf(r, col) { const w = this.widthTo(r, col - r.from); return r.level & 1 ? r.x + r.w - w : r.x + w; }

    /** The x at which a row of a line begins. */
    rowStart(l, row) { return l.rowX ? l.rowX[row] : this.xIn(l, l.starts[row]); }

    /**
     * The x of a column in a line that is not wrapped. Where the direction of the
     * text changes that is beside the letter after it, with `end` the one before it.
     */
    xIn(l, col, end = false) {
        if (!l.runs) return Math.min(col, l.text.length) * this.charWidth;
        if (!l.runs.length) return 0;
        if (l.rowX && end && col > 0) return this.xOf(l.runs[this.runFor(l, col - 1)], col);
        const r = this.runAt(l, col);
        if (r.kind === 3 && r.inlay.after) return r.level & 1 ? r.x + r.w : r.x;
        if (r.kind === 3) return r.level & 1 ? r.x : r.x + r.w;
        return this.xOf(r, col);
    }

    /** Where columns a to b of a row are, in the x of xIn: [[x, width]], more than one where the direction changes. */
    boxes(l, row, a, b) {
        const stop = l.starts[row + 1] ?? l.text.length;
        a = Math.max(a, l.starts[row]);
        b = Math.min(b, stop);
        if (!l.rowX) { const x = this.xIn(l, a); return [[x, this.xIn(l, b) - x]]; }
        const out = [];
        for (const r of l.runs) {
            if (r.kind === 3 || r.to <= a || r.from >= b) continue;
            const x1 = this.xOf(r, Math.max(a, r.from)), x2 = this.xOf(r, Math.min(b, r.to));
            out.push([Math.min(x1, x2), Math.abs(x2 - x1)]);
        }
        return out;
    }

    // The column at an x of a line with right-to-left text, and which side of it: { col, end }.
    colAt(l, x) {
        const { seen } = l;
        if (!seen.length) return { col: 0, end: false };
        let a = 0, b = seen.length - 1;
        while (a < b) { const mid = (a + b + 1) >> 1; if (seen[mid].x <= x) a = mid; else b = mid - 1; }
        const r = seen[a], dx = Math.max(0, Math.min(r.w, x - r.x));
        if (r.kind === 3) return { col: r.from, end: false };
        const col = r.from + this.nearest(r, r.level & 1 ? r.w - dx : dx, false);
        return { col, end: col === r.to && Math.abs(this.xIn(l, col) - this.xOf(r, col)) > 0.5 };
    }

    // The character of a run at a distance from its beginning, or the nearest gap.
    nearest(r, dx, floor) {
        const n = r.to - r.from;
        if (dx >= r.w) return n;
        if (r.kind === 0) return Math.min(n, Math.floor(dx / this.charWidth + (floor ? 0 : 0.5)));
        if (r.kind === 1) return !floor && dx > r.w / 2 ? n : 0;
        // Halve the run until the character is found.
        let lo = 0, hi = n;
        while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if (this.measure(r.text.slice(0, mid)) <= dx) lo = mid; else hi = mid - 1;
        }
        let c = r.text.charCodeAt(lo);
        if (c >= 0xdc00 && c < 0xe000 && lo) lo--;
        if (floor || lo >= n) return lo;
        c = r.text.charCodeAt(lo);
        const next = lo + (c >= 0xd800 && c < 0xdc00 ? 2 : 1);
        const w0 = this.measure(r.text.slice(0, lo)), w1 = this.measure(r.text.slice(0, next));
        return dx - w0 > (w1 - w0) / 2 ? next : lo;
    }

    /** The column at an x; with `floor` the one whose character is there, else the nearest gap. */
    colIn(l, x, floor = false) {
        if (l.rowX) return this.colAt(l, x).col;
        if (x <= 0) return 0;
        if (!l.runs) return Math.min(l.text.length, Math.floor(x / this.charWidth + (floor ? 0 : 0.5)));
        const { runs } = l;
        if (!runs.length) return 0;
        let a = 0, b = runs.length - 1;
        while (a < b) {
            const mid = (a + b + 1) >> 1;
            if (runs[mid].x <= x) a = mid; else b = mid - 1;
        }
        const r = runs[a];
        return r.kind === 3 ? r.from : r.from + this.nearest(r, x - r.x, floor);
    }

    /** Which of a line's rows a column is on. A column where a row breaks is on the later one, unless `end`. */
    segmentOf(l, col, end = false) {
        const { starts } = l;
        let a = 0, b = starts.length - 1;
        while (a < b) {
            const mid = (a + b + 1) >> 1;
            if (end ? starts[mid] < col : starts[mid] <= col) a = mid; else b = mid - 1;
        }
        return a;
    }

    /** { row, x } of a line and column, `row` counted from the top of the text. */
    place(line, col, end = false) {
        const fold = this.hidden(line) ? this.foldOver(line) : null;
        if (fold) { line = fold.line; col = Infinity; }
        const l = this.line(line);
        col = Math.min(col, l.text.length);
        const s = this.segmentOf(l, col, end);
        const x = this.xIn(l, col, end) - (s ? this.rowStart(l, s) - l.indent : 0);
        return { row: this.rowOf(line) + (this.blocks.length ? this.blockRows(line, true) : 0) + s, x };
    }

    /** The line and column at a row and x: { line, col, end } (`end`: at the end of a row that wraps). */
    hit(row, x) {
        const at = this.atRow(Math.max(0, row));
        const l = this.line(at.line);
        const s = Math.max(0, Math.min(l.starts.length - 1, row - at.row - (this.blocks.length ? this.blockRows(at.line, true) : 0)));
        const start = l.starts[s], stop = s + 1 < l.starts.length ? l.starts[s + 1] : l.text.length;
        const at0 = s ? x - l.indent + this.rowStart(l, s) : x;
        if (l.rowX) {
            const right = l.rowX[s + 1] ?? l.width;
            const p = this.colAt(l, Math.max(l.rowX[s], Math.min(right - 0.01, at0)));
            return { line: at.line, col: p.col, end: p.end || (s + 1 < l.starts.length && p.col === stop) };
        }
        const col = Math.max(start, Math.min(stop, this.colIn(l, at0)));
        return { line: at.line, col, end: s + 1 < l.starts.length && col === stop };
    }

    dispose() { this.off(); }
}
