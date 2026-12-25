// view.js — the editor on the page: a canvas with the rows that can be seen, the
// scroll position, and where on the screen a place in the text is.
//
// The text is on a canvas and not in elements because a canvas is a layer of
// its own in bro: scrolling and typing draw it again and restyle, lay out and
// record nothing of the page. Elements (widgets between lines, popups) lie over
// it. Everything that changes what is seen calls invalidate(); one frame draws.

import { clock, CLOSE, indentOf, OPEN, T } from './lexer.js';
import { Layout } from './layout.js';
import { Minimap } from './minimap.js';
import { depthAt } from './structure.js';

export const SCROLLBAR = 13;

export class View {
    constructor(editor, host) {
        this.editor = editor;
        this.root = document.createElement('div');
        this.root.className = 'ce-root';
        this.canvas = document.createElement('canvas');
        this.canvas.className = 'ce-canvas';
        this.minimap = new Minimap(this);
        this.area = document.createElement('textarea');
        this.area.className = 'ce-area';
        for (const [k, v] of Object.entries({ spellcheck: 'false', autocomplete: 'off', role: 'textbox', 'aria-multiline': 'true', 'aria-label': editor.options.label || 'Code editor' })) this.area.setAttribute(k, v);
        this.overlay = document.createElement('div');
        this.overlay.className = 'ce-overlay';
        this.root.append(this.canvas, this.minimap.canvas, this.area, this.overlay);
        host.append(this.root);
        this.ctx = this.canvas.getContext('2d');
        this.ruler = document.createElement('canvas').getContext('2d');
        this.setFont();
        this.width = this.height = 0;
        this.scrollX = this.scrollY = 0;
        this.maxWidth = 0;
        this.hover = null;        // what the pointer is over: 'gutter', 'bar', 'barX'
        this.blink = true;
        this.focused = false;
        this.frame = 0;
        this.later = 0;
        this.layout = null;
        this.observer = new ResizeObserver(() => this.resize());
        this.observer.observe(this.root);
        this.blinker = setInterval(() => { if (this.focused) { this.blink = !this.blink; this.invalidate(); } }, 530);
    }

    // ── Sizes ───────────────────────────────────────────────────────────────

    font(bold = false, italic = false) {
        const { fontSize, fontFamily } = this.editor.options;
        return `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${fontSize}px ${fontFamily}`;
    }

    // On a canvas of its own: measuring while drawing leaves the drawing's font alone.
    measure = (text) => {
        let w = this.widths.get(text);
        if (w === undefined) {
            if (this.widths.size > 20000) this.widths.clear();
            this.widths.set(text, w = this.ruler.measureText(text).width);
        }
        return w;
    };

    setFont() {
        this.widths = new Map();
        this.ruler.font = this.font();
    }

    attach(doc) {
        if (this.layout) {
            this.layout.dispose();
            for (const b of this.layout.blocks) if (b.el) b.el.remove();
        }
        this.layout = new Layout(doc, this.measure, (line) => this.editor.hl.tokens(line));
        this.scrollX = this.scrollY = this.maxWidth = 0;
        this.minimap.reset();
        this.configure();
    }

    configure() {
        const { options, theme } = this.editor;
        const { fontSize, lineHeight } = options;
        this.lineHeight = Math.round(lineHeight < 4 ? fontSize * lineHeight : lineHeight);
        this.setFont();
        const m = this.ruler.measureText('Mgx');
        const up = m.fontBoundingBoxAscent || fontSize * 0.9, down = m.fontBoundingBoxDescent || fontSize * 0.25;
        this.baseline = Math.round((this.lineHeight - up - down) / 2 + up);
        // Widths of other letters may differ with the same width of a digit.
        if (!this.layout.setMetrics({ charWidth: this.measure('0'.repeat(64)) / 64, tabSize: this.editor.indent.size })) this.layout.reset();
        const s = this.area.style;
        s.font = this.font();
        s.height = s.lineHeight = this.lineHeight + 'px';
        this.root.classList.toggle('ce-light', !theme.dark);
        for (const [k, v] of Object.entries({ popup: theme.popup, text: theme.popupText, muted: theme.popupMuted, border: theme.popupBorder, selected: theme.popupSelected, input: theme.input, accent: theme.accent, error: theme.error, warning: theme.warning })) this.root.style.setProperty('--ce-' + k, v);
        this.root.style.setProperty('--ce-font', options.fontFamily);
        this.minimap.reset();
        this.measureArea();
    }

    resize() {
        const w = this.root.clientWidth, h = this.root.clientHeight;
        const dpr = window.devicePixelRatio || 1;
        if (w === this.width && h === this.height && dpr === this.dpr) return;
        const top = this.anchor();
        Object.assign(this, { width: w, height: h, dpr });
        this.canvas.width = Math.max(1, Math.round(w * dpr));
        this.canvas.height = Math.max(1, Math.round(h * dpr));
        this.measureArea();
        this.restore(top);
        this.editor.emit('resize');
    }

    // Where the text is between the gutter and the minimap, and what it wraps at.
    measureArea() {
        const { options, doc } = this.editor;
        const cw = this.layout.charWidth;
        const digits = Math.max(3, String(doc.lines).length);
        this.numbers = options.lineNumbers ? digits * cw : 0;
        const { column } = this.editor;
        this.column = column ? Math.round(column.width * cw) + 14 : 0;
        this.gutter = this.column + (options.gutter === false ? 8 : Math.round(16 + this.numbers + 24));
        this.minimap.width = options.minimap && this.width > 420 ? Math.min(110, Math.round(this.width * 0.12)) : 0;
        this.textWidth = Math.max(40, this.width - this.gutter - this.minimap.width - SCROLLBAR);
        const wrapWidth = !options.wrap ? 0 : Math.max(cw * 10, typeof options.wrap === 'number' ? Math.min(options.wrap * cw, this.textWidth - cw) : this.textWidth - cw);
        this.layout.setMetrics({ wrapWidth });
        this.minimap.place();
        this.invalidate();
    }

    // The place at the top of the view, to come back to when rows above it change.
    anchor() {
        if (!this.lineHeight) return null;
        const row = Math.floor(this.scrollY / this.lineHeight);
        const { line, row: first } = this.layout.atRow(row);
        return { line, rows: row - first, rest: this.scrollY - row * this.lineHeight };
    }

    restore(a) {
        if (a) this.scrollY = (this.layout.rowOf(a.line) + Math.min(a.rows, Math.max(0, (this.layout.rows.get(a.line) || 1) - 1))) * this.lineHeight + a.rest;
        this.clampScroll();
        this.invalidate();
    }

    get maxY() {
        const all = this.layout.totalRows * this.lineHeight;
        if (this.editor.options.scrollBeyond) return Math.max(0, all - this.lineHeight);
        return Math.max(0, all + (this.maxX > 0 ? SCROLLBAR : 0) - this.height);
    }

    get maxX() { return this.layout.wrapWidth ? 0 : Math.max(0, this.maxWidth + 4 * this.layout.charWidth - this.textWidth); }

    clampScroll() {
        this.scrollY = Math.max(0, Math.min(this.maxY, this.scrollY));
        this.scrollX = Math.max(0, Math.min(this.maxX, this.scrollX));
    }

    scrollTo(x, y) {
        const ox = this.scrollX, oy = this.scrollY;
        this.scrollX = x;
        this.scrollY = y;
        this.clampScroll();
        if (ox === this.scrollX && oy === this.scrollY) return false;
        this.invalidate();
        this.editor.emit('scroll', { x: this.scrollX, y: this.scrollY });
        return true;
    }

    /** Scroll the least that shows an offset; `center` puts it in the middle when it was out of sight. */
    reveal(pos, { center = false, end = false } = {}) {
        const { doc } = this.editor;
        const { line, col } = doc.at(pos);
        // Before the first frame, or while not shown, there is no height to go by.
        if (!this.height) this.resize();
        if (!this.height) return;
        if (this.layout.hidden(line)) { this.layout.unfold(this.layout.foldOver(line)); this.editor.emit('fold'); }
        const p = this.layout.place(line, col, end), lh = this.lineHeight, y = p.row * lh;
        let sy = this.scrollY, sx = this.scrollX;
        const seen = y >= sy && y + lh <= sy + this.height;
        const room = Math.min(center ? 0 : 2 * lh, Math.max(0, (this.height - lh) / 2));
        if (center && !seen) sy = y - (this.height - lh) / 2;
        else if (y < sy + room) sy = y - room;
        else if (y + lh > sy + this.height - room) sy = y + lh + room - this.height;
        const margin = 4 * this.layout.charWidth;
        this.maxWidth = Math.max(this.maxWidth, this.layout.line(line).width);
        if (p.x < sx) sx = Math.max(0, p.x - margin);
        else if (p.x > sx + this.textWidth - margin) sx = p.x - this.textWidth + margin * 2;
        this.scrollTo(sx, sy);
    }

    // ── Places ──────────────────────────────────────────────────────────────

    /** Where an offset is, in pixels from the editor's corner: { x, y, height }. */
    rect(pos, end = false) {
        const { line, col } = this.editor.doc.at(pos);
        const p = this.layout.place(line, col, end);
        return { x: this.gutter + p.x - this.scrollX, y: p.row * this.lineHeight - this.scrollY, height: this.lineHeight };
    }

    /** What is at a point of the window: { zone, line, col, pos, end, x, y }. */
    at(clientX, clientY) {
        const box = this.root.getBoundingClientRect();
        const x = clientX - box.left, y = clientY - box.top;
        const row = Math.floor((y + this.scrollY) / this.lineHeight);
        const hit = this.layout.hit(row, x - this.gutter + this.scrollX);
        let zone = 'text';
        if (x >= this.width - SCROLLBAR) zone = 'bar';
        else if (y >= this.height - SCROLLBAR && this.maxX > 0 && x >= this.gutter) zone = 'barX';
        else if (x >= this.width - SCROLLBAR - this.minimap.width) zone = 'minimap';
        else if (x < this.gutter) zone = x >= this.gutter - 20 ? 'fold' : 'gutter';
        // Past the end of the text of a folded line is the box that opens it.
        const past = x - this.gutter + this.scrollX - this.layout.line(hit.line).width;
        if (zone === 'text' && past > 2 && past < 30 && this.layout.foldAt(hit.line)) zone = 'folded';
        return { ...hit, zone, x, y, past, pos: this.editor.doc.pos(hit.line, hit.col) };
    }

    /** The column a point is over as if every line were endless: for selecting a block. */
    virtualCol(x) { return Math.max(0, Math.round((x - this.gutter + this.scrollX) / this.layout.charWidth)); }

    get pageRows() { return Math.max(1, Math.floor(this.height / this.lineHeight) - 1); }

    // ── Drawing ─────────────────────────────────────────────────────────────

    invalidate() {
        if (this.frame || this.gone) return;
        this.frame = requestAnimationFrame(() => {
            this.frame = 0;
            if (!this.width) this.resize();
            if (this.width && this.height) this.paint();
        });
    }

    /** The lines that are seen, top to bottom: [{ line, l, y, rows, above }], `y` that of its text. */
    visible() {
        const { layout, lineHeight: lh } = this;
        const lines = this.editor.doc.lines, out = [];
        let { line, row } = layout.atRow(Math.floor(this.scrollY / lh));
        let y = row * lh - this.scrollY;
        while (line < lines && y < this.height) {
            const rows = layout.rows.get(line);
            if (!rows) { const f = layout.foldOver(line); line = f ? f.end + 1 : line + 1; continue; }
            const above = layout.blocks.length ? layout.blockRows(line, true) : 0;
            out.push({ line, l: layout.line(line), y: y + above * lh, rows, above });
            y += rows * lh;
            line++;
        }
        return out;
    }

    paint() {
        const { editor, ctx, layout, lineHeight: lh } = this;
        const { theme, doc, hl, options } = editor;
        if (String(doc.lines).length !== this.digits) { this.digits = String(doc.lines).length; this.measureArea(); }
        this.clampScroll();
        const probe = layout.atRow(Math.floor((this.scrollY + this.height) / lh)).line, was = hl.ready;
        hl.work(6, probe);
        if (layout.mixed && hl.ready !== was) layout.cache.clear();
        let list = this.visible();
        // Lines seen for the first time may need more rows than was thought.
        if (layout.wrapWidth) {
            let grew = false;
            for (const v of list) grew = layout.refresh(v.line) || grew;
            if (grew) list = this.visible();
        }
        this.list = list;
        const right = this.gutter + this.textWidth;
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.fillStyle = theme.background;
        ctx.fillRect(0, 0, this.width, this.height);
        ctx.textBaseline = 'alphabetic';
        ctx.textAlign = 'left';
        if (!list.length) return;
        for (const v of list) {
            this.maxWidth = Math.max(this.maxWidth, v.l.width);
            v.start = doc.lineStart(v.line);
            v.end = v.start + v.l.text.length;
            v.style = editor.styleOf(v.line);
        }
        const from = list[0].start, to = list[list.length - 1].end;
        const heads = new Set(editor.selections.map((s) => doc.lineOf(s.head)));

        for (const v of list) {
            const h = v.l.starts.length * lh;
            if (v.style && v.style.fill) { ctx.fillStyle = theme[v.style.fill] || v.style.fill; ctx.fillRect(0, v.y, right, h); }
            else if (this.focused && options.highlightLine && heads.has(v.line) && editor.selections.length === 1 && editor.selections[0].anchor === editor.selections[0].head) {
                ctx.fillStyle = theme.line;
                ctx.fillRect(this.gutter - 4, v.y, right - this.gutter + 4, h);
            }
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(this.gutter - 2, 0, this.textWidth + 2, this.height);
        ctx.clip();
        if (options.indentGuides) this.guides(list);
        const marks = [...editor.marksIn(from, to)];
        for (const m of marks) if (m.fill) this.fillRange(m.from, m.to, theme[m.fill] || m.fill, m.box && (theme[m.box] || m.box));
        const color = this.focused ? theme.selection : theme.selectionIdle;
        for (const s of editor.selections) if (s.anchor !== s.head) this.fillRange(Math.min(s.anchor, s.head), Math.max(s.anchor, s.head), color);
        this.text(list);
        for (const m of marks) if (m.underline) this.squiggle(m.from, m.to, theme[m.underline] || m.underline);
        if (this.focused && this.blink || editor.dropAt >= 0) this.carets();
        ctx.restore();
        this.gutters(list, heads);
        this.blocksIn(list);
        this.minimap.paint(list);
        this.scrollbars();
        this.placeArea();
        editor.emit('paint', { from, to });
        if (!hl.done || !layout.work(clock, 0)) this.idle();
    }

    // Lex and measure what is out of sight, between frames.
    idle() {
        if (this.later || this.gone) return;
        this.later = setTimeout(() => {
            this.later = 0;
            if (this.gone) return;
            const { hl } = this.editor, was = hl.ready;
            const lexed = hl.work(6);
            // Right-to-left text is ordered by tokens, and they may have been a guess.
            if (this.layout.mixed && hl.ready !== was) this.layout.cache.clear();
            const top = this.anchor(), rows = this.layout.totalRows;
            const measured = this.layout.work(clock, 4);
            if (this.layout.totalRows !== rows) this.restore(top);
            const last = this.list && this.list.length ? this.list[this.list.length - 1].line : 0;
            if (was <= last || (lexed && measured)) this.invalidate();
            if (lexed) this.editor.emit('lexed');
            if (!lexed || !measured) this.idle();
        }, 4);
    }

    // Call fn(x, y, width) for the part of a range on each visible row.
    spans(from, to, fn) {
        const { layout, lineHeight: lh } = this;
        for (const v of this.list) {
            if (v.end < from) continue;
            if (v.start > to) break;
            const a = Math.max(0, from - v.start), b = Math.min(v.l.text.length, to - v.start), { starts, indent } = v.l;
            for (let s = layout.segmentOf(v.l, a); s < starts.length; s++) {
                const y = v.y + s * lh;
                if (y > this.height || (starts[s] >= b && s && starts[s] > a)) break;
                if (y + lh < 0) continue;
                const base = this.gutter - this.scrollX + (s ? indent - layout.rowStart(v.l, s) : 0);
                const stop = s + 1 < starts.length ? starts[s + 1] : v.l.text.length;
                const boxes = layout.boxes(v.l, s, a, b);
                // A line end that is in the range is shown as half a letter.
                if (to > v.end && stop === v.l.text.length) {
                    if (v.l.rowX) boxes.push([v.l.width, layout.charWidth / 2]); else boxes[0][1] += layout.charWidth / 2;
                }
                for (const [x, w] of boxes) if (w > 0) fn(base + x, y, w);
            }
        }
    }

    fillRange(from, to, fill, box) {
        const { ctx, lineHeight: lh } = this;
        ctx.fillStyle = fill;
        this.spans(from, to, (x, y, w) => {
            ctx.fillRect(x, y, w, lh);
            if (box) { ctx.strokeStyle = box; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, lh - 1); }
        });
    }

    squiggle(from, to, stroke) {
        const { ctx, lineHeight: lh } = this;
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        this.spans(from, Math.max(to, from + 1), (x, y, w) => {
            const base = y + Math.min(lh - 1, this.baseline + 4), end = Math.min(x + Math.max(w, 6), this.width);
            let up = false;
            ctx.moveTo(x, base);
            for (let i = Math.max(x, 0) + 2; i <= end; i += 2) { up = !up; ctx.lineTo(i, base - (up ? 2.5 : 0)); }
        });
        ctx.stroke();
    }

    guides(list) {
        const { ctx, layout, editor, lineHeight: lh } = this;
        const size = editor.indent.size, cw = layout.charWidth;
        const depth = [];
        let last = 0;
        for (const v of list) { if (v.l.text.trim()) last = indentOf(v.l.text, size); depth.push(v.l.text.trim() ? last : -1); }
        // An empty line has the guides of the line below it, or above when that is less.
        for (let i = depth.length - 1, below = 0; i >= 0; i--) { if (depth[i] >= 0) below = depth[i]; else depth[i] = below; }
        const at = editor.doc.lineOf(editor.main.head), own = list.findIndex((v) => v.line === at);
        let active = -1, a = 0, b = -1;
        if (own >= 0 && depth[own] > 0) {
            active = Math.floor((depth[own] - 1) / size) * size;
            for (a = own; a > 0 && depth[a - 1] > active; a--);
            for (b = own; b < depth.length - 1 && depth[b + 1] > active; b++);
        }
        list.forEach((v, i) => {
            for (let c = 0; c < depth[i]; c += size) {
                ctx.fillStyle = c === active && i >= a && i <= b ? editor.theme.guideActive : editor.theme.guide;
                ctx.fillRect(Math.round(this.gutter + c * cw - this.scrollX), v.y, 1, v.l.starts.length * lh);
            }
        });
    }

    text(list) {
        const { ctx, layout, editor, lineHeight: lh } = this;
        const { theme, hl, options } = editor;
        const normal = this.font(), left = this.scrollX, right = left + this.textWidth;
        ctx.font = normal;
        let depth = depthAt(hl, list[0].line), next = list[0].line;
        for (const v of list) {
            if (v.line !== next) depth = depthAt(hl, v.line);
            next = v.line + 1;
            const { l } = v, { text, starts } = l;
            const tokens = editor.tokens(v.line);
            let t = 0, bold = false;
            for (let s = 0; s < starts.length; s++) {
                const y = v.y + s * lh, stop = s + 1 < starts.length ? starts[s + 1] : text.length;
                if (y > this.height) break;
                const shift = s ? l.indent - layout.rowStart(l, s) : 0;
                const seen = y + lh >= 0;
                // The columns in sight; in a line with right-to-left text they need not be neighbours.
                const a = l.rowX ? starts[s] : Math.max(starts[s], layout.colIn(l, left - shift, true) - 1);
                const b = !seen ? a : l.rowX ? stop : Math.min(stop, layout.colIn(l, right - shift, true) + 2);
                const base = this.gutter - left + shift, by = y + this.baseline;
                for (; t < tokens.length; t += 2) {
                    const from = tokens[t], to = t + 2 < tokens.length ? tokens[t + 2] : text.length, type = tokens[t + 1];
                    if (from >= stop && stop < text.length) break;
                    if (type === T.bracket) {
                        for (let i = Math.max(from, starts[s]); i < Math.min(to, stop); i++) {
                            const o = OPEN.indexOf(text[i]), c = CLOSE.indexOf(text[i]);
                            if (c >= 0) depth = Math.max(0, depth - 1);
                            if (i >= a && i < b) this.span(l, i, i + 1, base, by, o < 0 && c < 0 ? theme.bracket : theme.depth[depth % theme.depth.length]);
                            if (o >= 0) depth++;
                        }
                    } else {
                        const p = Math.max(from, a), q = Math.min(to, b);
                        if (p < q) {
                            const heavy = type === T.heading || type === T.strong;
                            if (heavy !== bold) { ctx.font = heavy ? this.font(true) : normal; bold = heavy; }
                            this.span(l, p, q, base, by, theme.types[type]);
                        }
                    }
                    if (to > stop) break;
                }
                if (bold) { ctx.font = normal; bold = false; }
                if (seen && l.runs) this.inlays(l, starts[s], stop, s + 1 === starts.length, base, y);
                if (seen && options.whitespace) this.spaces(l, s, a, b, base, y);
            }
            const fold = layout.foldAt(v.line);
            if (fold) {
                const x = this.gutter + l.width - left + 6;
                ctx.fillStyle = theme.selectionIdle;
                ctx.fillRect(x, v.y + 4, 22, lh - 8);
                ctx.fillStyle = theme.gutterActive;
                for (let i = 0; i < 3; i++) ctx.fillRect(x + 5 + i * 5, v.y + lh / 2 - 1, 2, 2);
            }
        }
    }

    // One colour's text, at its own x: a font's rounding cannot add up along a line.
    span(l, from, to, base, y, fill) {
        const { ctx, layout } = this;
        const { text, runs } = l;
        ctx.fillStyle = fill;
        if (!runs) {
            while (from < to && text.charCodeAt(from) === 32) from++;
            if (from < to) ctx.fillText(text.slice(from, to), base + from * layout.charWidth, y);
            return;
        }
        for (let a = layout.runFor(l, from); a < runs.length && runs[a].from < to; a++) {
            const r = runs[a];
            if (r.kind === 1 || r.kind === 3) continue;
            const p = Math.max(from, r.from), q = Math.min(to, r.to), turned = r.level & 1;
            if (p >= q) continue;
            // Its direction is said, for signs by themselves: a bracket is mirrored.
            if (turned) ctx.direction = 'rtl';
            ctx.fillText(text.slice(p, q), base + layout.xOf(r, turned ? q : p), y);
            if (turned) ctx.direction = 'ltr';
        }
    }

    inlays(l, from, to, last, base, y) {
        const { ctx, lineHeight: lh } = this, { theme } = this.editor;
        for (const r of l.runs) {
            if (r.kind !== 3 || r.from < from || (last ? r.from > to : r.from >= to)) continue;
            const { kind } = r.inlay;
            if (kind === 'hint') { ctx.fillStyle = theme.line; ctx.fillRect(base + r.x, y + 2, r.w, lh - 4); }
            ctx.fillStyle = kind === 'compose' ? theme.text : theme.ghost;
            ctx.fillText(r.text, base + r.x, y + this.baseline);
            if (kind === 'compose') ctx.fillRect(base + r.x, y + this.baseline + 3, r.w, 1);
        }
    }

    spaces(l, row, a, b, base, y) {
        const { ctx, layout, lineHeight: lh } = this;
        ctx.fillStyle = this.editor.theme.whitespace;
        for (let i = a; i < b; i++) {
            const c = l.text.charCodeAt(i);
            if (c !== 32 && c !== 9) continue;
            const [box] = layout.boxes(l, row, i, i + 1);
            if (!box) continue;
            if (c === 32) ctx.fillRect(base + box[0] + box[1] / 2 - 1, y + lh / 2 - 1, 2, 2);
            else ctx.fillRect(base + box[0] + 2, y + lh / 2, box[1] - 4, 1);
        }
    }

    carets() {
        const { ctx, editor, lineHeight: lh } = this;
        ctx.fillStyle = editor.theme.caret;
        const from = this.list[0].start, to = this.list[this.list.length - 1].end;
        const draw = (pos, end) => {
            if (pos < from || pos > to) return;
            const r = this.rect(pos, end);
            ctx.fillRect(Math.round(r.x) - 1, r.y + 1, 2, lh - 2);
        };
        if (editor.dropAt >= 0) draw(editor.dropAt);
        if (this.focused && this.blink) for (const s of editor.selections) draw(s.head, s.end);
    }

    gutters(list, heads) {
        const { ctx, editor, lineHeight: lh } = this;
        const { theme, options, column } = editor;
        ctx.font = this.font();
        if (column) {
            ctx.fillStyle = theme.gutter;
            for (const v of list) { const text = column.text(v.line); if (text) ctx.fillText(text.slice(0, column.width), 6, v.y + this.baseline); }
        }
        if (options.gutter === false) return;
        const left = this.column;
        for (const v of list) {
            const s = v.style, y = v.y + this.baseline;
            if (options.lineNumbers) {
                const number = s && s.number !== undefined ? String(s.number) : String(v.line + 1);
                ctx.fillStyle = heads.has(v.line) ? theme.gutterActive : theme.gutter;
                ctx.fillText(number, left + 16 + this.numbers - number.length * this.layout.charWidth, y);
            }
            if (s && s.sign) { ctx.fillStyle = theme[s.signColor] || s.signColor || theme.accent; ctx.fillText(s.sign, left + 3, y); }
            if (s && s.bar) { ctx.fillStyle = theme[s.bar] || s.bar; ctx.fillRect(this.gutter - 6, v.y, 3, v.l.starts.length * lh); }
            const folded = this.layout.foldAt(v.line);
            if (folded || (this.hover === 'gutter' && editor.foldable(v.line))) {
                const x = this.gutter - 16, m = v.y + lh / 2;
                ctx.strokeStyle = theme.gutterActive;
                ctx.lineWidth = 1.3;
                ctx.beginPath();
                if (folded) { ctx.moveTo(x, m - 4); ctx.lineTo(x + 4, m); ctx.lineTo(x, m + 4); }
                else { ctx.moveTo(x - 2, m - 2); ctx.lineTo(x + 2, m + 2); ctx.lineTo(x + 6, m - 2); }
                ctx.stroke();
            }
        }
    }

    // Widgets between lines, and suggestions of several lines.
    blocksIn(list) {
        const { layout, ctx, lineHeight: lh } = this;
        if (!layout.blocks.length) return;
        const at = new Map(list.map((v) => [v.line, v]));
        for (const b of layout.blocks) {
            const v = at.get(this.editor.doc.lineOf(b.pos));
            if (!v) { if (b.el) b.el.style.display = 'none'; continue; }
            let y = b.above ? v.y - v.above * lh : v.y + v.l.starts.length * lh;
            for (const o of layout.blocks) {
                if (o === b) break;
                if (o.above === b.above && at.get(this.editor.doc.lineOf(o.pos)) === v) y += o.rows * lh;
            }
            if (b.el) {
                const s = b.el.style;
                s.display = '';
                s.top = y + 'px';
                s.left = this.gutter + 'px';
                s.width = this.textWidth + 'px';
                s.height = b.rows * lh + 'px';
            } else this.drawBlock(b, y);
        }
    }

    // Rows that are drawn: a `fill`, `lines` of text over it, and `spans` [line, from, to] of it in `spanFill`.
    drawBlock(b, y) {
        const { ctx, layout, lineHeight: lh } = this, { theme } = this.editor;
        ctx.save();
        ctx.beginPath();
        ctx.rect(this.gutter - 2, y, this.textWidth + 2, b.rows * lh);
        ctx.clip();
        if (b.fill) { ctx.fillStyle = theme[b.fill] || b.fill; ctx.fillRect(this.gutter - 2, y, this.textWidth + 2, b.rows * lh); }
        if (b.lines) {
            const left = this.gutter - this.scrollX, tab = ' '.repeat(layout.tabSize);
            const wide = (t) => this.measure(t.replace(/\t/g, tab));
            ctx.fillStyle = theme[b.spanFill] || theme.word;
            for (const [i, from, to] of b.spans || []) ctx.fillRect(left + wide(b.lines[i].slice(0, from)), y + i * lh, wide(b.lines[i].slice(from, to)), lh);
            ctx.font = this.font();
            ctx.fillStyle = theme[b.color] || theme.ghost;
            for (let i = Math.max(0, Math.floor(-y / lh)); i < b.lines.length && y + i * lh < this.height; i++) ctx.fillText(b.lines[i].slice(0, 2000).replace(/\t/g, tab), left, y + i * lh + this.baseline);
        }
        ctx.restore();
    }

    /** The thumbs of the scrollbars: { y, h, x, w }. */
    thumbs() {
        const all = this.maxY + this.height, h = Math.max(24, this.height * this.height / all);
        const wide = this.maxX + this.textWidth, w = Math.max(24, this.textWidth * this.textWidth / wide);
        return { h, y: this.maxY ? (this.height - h) * this.scrollY / this.maxY : 0, w, x: this.gutter + (this.maxX ? (this.textWidth - w) * this.scrollX / this.maxX : 0) };
    }

    scrollbars() {
        const { ctx, editor } = this, { theme } = editor;
        const left = this.width - SCROLLBAR, t = this.thumbs();
        // One that is as tall as its text has no bar, nor marks on it of what is in sight.
        const bar = this.maxY > 0 || editor.options.scrollBeyond;
        if (bar) { ctx.fillStyle = theme.edge; ctx.fillRect(left, 0, 1, this.height); }
        for (const r of bar ? editor.rulers() : []) {
            ctx.fillStyle = theme[r.color] || r.color;
            ctx.fillRect(left + (r.side ? 1 : 4), Math.round(r.at * this.height), r.side ? 3 : 7, 2);
        }
        if (this.maxY > 0) { ctx.fillStyle = this.hover === 'bar' ? theme.scrollHover : theme.scroll; ctx.fillRect(left + 1, t.y, SCROLLBAR - 1, t.h); }
        if (this.maxX > 0) { ctx.fillStyle = this.hover === 'barX' ? theme.scrollHover : theme.scroll; ctx.fillRect(t.x, this.height - 10, t.w, 10); }
    }

    // The input field is where the caret is: an input method puts its list there.
    placeArea() {
        const r = this.rect(this.editor.main.head);
        const x = Math.round(Math.max(0, Math.min(this.width - 20, r.x))), y = Math.round(Math.max(0, Math.min(this.height - this.lineHeight, r.y)));
        if (x === this.areaX && y === this.areaY) return;
        this.areaX = x;
        this.areaY = y;
        this.area.style.left = x + 'px';
        this.area.style.top = y + 'px';
    }

    dispose() {
        this.gone = true;
        cancelAnimationFrame(this.frame);
        clearTimeout(this.later);
        clearInterval(this.blinker);
        this.observer.disconnect();
        if (this.layout) this.layout.dispose();
        this.root.remove();
    }
}
