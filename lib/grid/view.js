// lib/grid/view.js — the grid on the page: a canvas with the cells that can be
// seen, the scroll position, and where on the screen a cell is.
//
// Cells are drawn, not made of elements: a scroll draws some hundred texts and
// restyles and lays out nothing, however many rows there are. What reads the page
// rather than looks at it has the elements of mirror.js.

export const BAR = 13, PAD = 7;

export class View {
    constructor(grid, host) {
        this.grid = grid;
        const mk = (tag, cls) => { const e = document.createElement(tag); e.className = cls; return e; };
        this.root = mk('div', 'gr-root'); this.canvas = mk('canvas', 'gr-canvas'); this.area = mk('textarea', 'gr-area');
        for (const [k, v] of Object.entries({ spellcheck: 'false', autocomplete: 'off', rows: '1' })) this.area.setAttribute(k, v);
        this.root.append(this.canvas, this.area);
        host.append(this.root);
        this.ctx = this.canvas.getContext('2d'); this.ruler = document.createElement('canvas').getContext('2d');
        this.width = this.height = 0; this.sx = this.sy = 0; this.frame = 0; this.focused = false; this.hover = null; this.widths = new Map();
        this.observer = new ResizeObserver(() => this.resize());
        this.observer.observe(this.root);
    }

    dispose() { this.gone = true; cancelAnimationFrame(this.frame); this.observer.disconnect(); this.root.remove(); }

    // --- sizes ---
    font(bold, italic, size) { const o = this.grid.options; return `${italic ? 'italic ' : ''}${bold ? '600 ' : ''}${size || o.fontSize}px ${o.fontFamily}`; }
    measure(text, font) {
        const k = font + '|' + text;
        let w = this.widths.get(k);
        if (w === undefined) { if (this.widths.size > 30000) this.widths.clear(); if (this.ruled !== font) { this.ruler.font = font; this.ruled = font; } this.widths.set(k, w = this.ruler.measureText(text).width); }
        return w;
    }
    resize() {
        const w = this.root.clientWidth, h = this.root.clientHeight, d = globalThis.devicePixelRatio || 1;
        if (w === this.width && h === this.height && d === this.dpr) return;
        Object.assign(this, { width: w, height: h, dpr: d });
        this.canvas.width = Math.max(1, Math.round(w * d)); this.canvas.height = Math.max(1, Math.round(h * d));
        this.scrollTo(this.sx, this.sy); this.invalidate();
        this.grid.emit('resize');
    }
    /** What is measured anew when rows, columns or options change. */
    layout() {
        const { grid } = this, { options: o, X, Y } = grid;
        this.head = o.header === false ? 0 : o.headerHeight; this.foot = grid.hasFooter ? o.rowHeight : 0;
        this.gutter = !o.rowNumbers ? 0 : Math.ceil(this.measure('0'.repeat(Math.max(3, String(Y.count).length)), this.font()) + 16);
        this.fx = X.offset(grid.frozenCols); this.fy = Y.offset(grid.frozenRows);
        this.left = this.gutter + this.fx; this.top = this.head + this.fy;
        this.right = this.width - BAR; this.bottom = this.height - this.foot - (X.total + this.gutter > this.right ? BAR : 0);
    }
    get bodyW() { return Math.max(20, this.right - this.left); }
    get bodyH() { return Math.max(20, this.bottom - this.top); }
    get maxX() { return Math.max(0, this.grid.X.total - this.fx - this.bodyW); }
    get maxY() { return Math.max(0, this.grid.Y.total - this.fy - this.bodyH); }

    scrollTo(x, y) {
        if (!this.width) { this.sx = x; this.sy = y; return false; }
        this.layout();
        const ox = this.sx, oy = this.sy;
        this.sx = Math.round(Math.max(0, Math.min(this.maxX, x))); this.sy = Math.round(Math.max(0, Math.min(this.maxY, y)));
        if (ox === this.sx && oy === this.sy) return false;
        this.invalidate(); this.grid.emit('scroll', { x: this.sx, y: this.sy });
        return true;
    }
    /** Scrolls the least that shows a cell. */
    reveal(row, col) {
        const { X, Y, frozenCols, frozenRows } = this.grid;
        if (!this.width) this.resize();
        this.layout();
        // Out of sight there is no place to scroll to.
        if (this.bodyH <= 0 || this.bodyW <= 0) return;
        let { sx, sy } = this;
        if (col >= frozenCols) { const a = X.offset(col) - this.fx, w = X.get(col); if (a < sx || w > this.bodyW) sx = a; else if (a + w > sx + this.bodyW) sx = a + w - this.bodyW; }
        if (row >= frozenRows) { const a = Y.offset(row) - this.fy, h = Y.get(row); if (a < sy) sy = a; else if (a + h > sy + this.bodyH) sy = a + h - this.bodyH; }
        this.scrollTo(sx, sy);
    }
    get pageRows() { return Math.max(1, Math.floor(this.bodyH / this.grid.options.rowHeight) - 1); }

    // --- places ---
    colX(c) { return this.gutter + this.grid.X.offset(c) - (c < this.grid.frozenCols ? 0 : this.sx); }
    rowY(r) { return this.head + this.grid.Y.offset(r) - (r < this.grid.frozenRows ? 0 : this.sy); }
    /** Where a cell is, from the grid's corner, a merged one whole; `seen` is false when nothing of it can be seen. */
    rect(row, col) {
        const { X, Y } = this.grid, m = this.grid.mergeAt(row, col) || { r0: row, r1: row, c0: col, c1: col };
        const x = this.colX(m.c0), y = this.rowY(m.r0), w = X.offset(m.c1 + 1) - X.offset(m.c0), h = Y.offset(m.r1 + 1) - Y.offset(m.r0);
        return { x, y, w, h, seen: w > 0 && h > 0 && x < this.right && y < this.bottom && x + w > (m.c0 < this.grid.frozenCols ? this.gutter : this.left) && y + h > (m.r0 < this.grid.frozenRows ? this.head : this.top) };
    }
    /** What is at a point of the window: `{ zone, row, col, x, y, edge, button }`. */
    at(clientX, clientY) {
        const b = this.root.getBoundingClientRect(), x = clientX - b.left, y = clientY - b.top, { X, Y, frozenCols } = this.grid;
        const colAt = (px) => X.at(px < this.left ? px - this.gutter : px - this.gutter + this.sx), rowAt = (py) => Y.at(py < this.top ? py - this.head : py - this.head + this.sy);
        const col = colAt(x), row = rowAt(y), out = { zone: 'cell', x, y, row, col, past: !Y.count || !X.count || this.rowY(row) + Y.get(row) < y || this.colX(col) + X.get(col) < x };
        if (x >= this.right) out.zone = 'bar';
        else if (y >= this.height - this.foot) out.zone = 'foot';
        else if (y >= this.bottom) out.zone = 'barX';
        else if (y < this.head) {
            out.zone = x < this.gutter ? 'corner' : 'head';
            const start = this.colX(col), end = start + X.get(col), wide = end < x;
            if (out.zone === 'head') {
                if (Math.abs(x - end) <= 4) out.edge = col; else if (x - start <= 4 && col > 0 && col !== frozenCols) { const p = X.next(col, -1); if (p >= 0) out.edge = p; }
                if (wide) out.zone = 'none'; else if (this.grid.canFilter && out.edge === undefined && x > end - 22) out.button = 'filter';
            }
        } else if (x < this.gutter) { out.zone = 'gutter'; const end = this.rowY(row) + Y.get(row); if (this.grid.options.resizeRows && Math.abs(y - end) <= 3) out.edge = row; }
        else if (this.grid.handle && Math.abs(x - this.grid.handle.x) <= 5 && Math.abs(y - this.grid.handle.y) <= 5) out.zone = 'handle';
        return out;
    }

    // --- drawing ---
    invalidate() {
        if (this.frame || this.gone) return;
        this.frame = requestAnimationFrame(() => { this.frame = 0; if (!this.width) this.resize(); if (this.width && this.height) this.paint(); });
    }

    /** Those of an axis that are seen between two places: [{ i, at, size }], `at` on the screen. */
    seen(axis, from, end, start, scroll, stop) {
        const out = [];
        let i = Math.max(from, axis.at(start)), at = axis.offset(i) + scroll;
        for (; i < end && at < stop; i++) { const size = axis.get(i); if (size > 0) out.push({ i, at, size }); at += size; }
        return out;
    }

    paint() {
        const { grid, ctx } = this, { theme: th, X, Y } = grid;
        this.layout();
        this.sx = Math.max(0, Math.min(this.maxX, this.sx)); this.sy = Math.max(0, Math.min(this.maxY, this.sy));
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.fillStyle = th.bg; ctx.fillRect(0, 0, this.width, this.height);
        ctx.textBaseline = 'middle';
        const g = this.gutter, h = this.head;
        this.cols = [this.seen(X, 0, grid.frozenCols, 0, g, this.right), this.seen(X, grid.frozenCols, X.count, this.fx + this.sx, g - this.sx, this.right)];
        this.rows = [this.seen(Y, 0, grid.frozenRows, 0, h, this.bottom), this.seen(Y, grid.frozenRows, Y.count, this.fy + this.sy, h - this.sy, this.bottom)];
        grid.handle = null; this.counting = 0;
        for (const i of [1, 0]) for (const k of [1, 0]) {
            const cols = this.cols[k], rows = this.rows[i];
            if (!cols.length || !rows.length) continue;
            const x = k ? this.left : g, y = i ? this.top : h, wide = (k ? this.right : Math.min(this.right, this.left)) - x, high = (i ? this.bottom : Math.min(this.bottom, this.top)) - y;
            let texts = [];
            this.clipped(x, y, wide, high, () => {
                texts = this.pane(rows, cols, x);
                // Where the frozen part ends, under the texts that go on over it.
                ctx.fillStyle = th.frozen;
                if (!k && this.left < this.right) ctx.fillRect(this.left - 1, y, 1, rows.at(-1).at + rows.at(-1).size - y);
                if (!i && this.top < this.bottom) ctx.fillRect(x, this.top - 1, cols.at(-1).at + cols.at(-1).size - x, 1);            });
            // While the columns beside the frozen ones are not scrolled away, a text goes on over those too.
            this.clipped(x, y, k || this.sx ? wide : this.right - x, high, () => { for (const t of texts) this.cell(...t); });
            this.clipped(x, y, wide, high, () => this.selection(rows, cols, x));
        }
        if (h) this.header();
        if (g) this.numbers();
        if (this.foot) this.footer();
        this.scrollbars();
        grid.emit('paint', { ctx, view: this });
        grid.editor.place();
        grid.mirror.later();
    }
    clipped(x, y, w, h, fn) { if (w <= 0 || h <= 0) return; const { ctx } = this; ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); fn(); ctx.restore(); }

    pane(rows, cols, left) {
        const { grid, ctx } = this, { theme: th, options: o } = grid, right = cols[cols.length - 1].at + cols[cols.length - 1].size, bottom = rows[rows.length - 1].at + rows[rows.length - 1].size;
        if (o.lines !== false) {
            ctx.fillStyle = th.line;
            for (const r of rows) ctx.fillRect(left, r.at + r.size - 1, right - left, 1);
            for (const c of cols) ctx.fillRect(c.at + c.size - 1, rows[0].at, 1, bottom - rows[0].at);
        }
        // Fills first, so that a text may reach over the cell beside it.
        const texts = [], merged = new Set(), all = cols === this.cols[0] && !this.sx ? [...cols, ...this.cols[1]] : cols;
        for (const r of rows) {
            const group = grid.source.group(r.i);
            if (group) { this.group(r, cols, group); continue; }
            for (let k = 0; k < cols.length; k++) {
                const c = cols[k], m = grid.mergeAt(r.i, c.i);
                let box = { x: c.at, y: r.at, w: c.size, h: r.size }, row = r.i, col = c.i;
                if (m) { if (merged.has(m)) continue; merged.add(m); row = m.r0; col = m.c0; box = this.rect(row, col); ctx.fillStyle = th.bg; ctx.fillRect(box.x, box.y, box.w - 1, box.h - 1); }
                const column = grid.cols[col], v = grid.source.value(row, column.key), look = o.look ? o.look(row, column, v) : null;
                if (look && look.fill) { ctx.fillStyle = look.fill; ctx.fillRect(box.x, box.y, box.w, box.h); }
                if (look && look.bar) { const b = look.bar, w = box.w - 5; ctx.fillStyle = b.color; ctx.fillRect(box.x + 2 + w * b.at, box.y + 2, Math.max(1, w * b.size), box.h - 5); }
                if (v === undefined) { ctx.fillStyle = th.wait; ctx.fillRect(box.x + PAD, box.y + box.h / 2 - 4, Math.max(8, box.w * 0.5), 8); continue; }
                if (v === null && !(look && (look.text || look.icon || look.border || look.corner))) continue;
                // Text that is too long goes on over empty cells, where the grid says so.
                let room = 0;
                const ends = [];
                if (o.overflow && !m && typeof v === 'string' && !(look && (look.wrap || look.align))) for (let q = k + 1; q < all.length && !grid.mergeAt(r.i, all[q].i) && grid.source.value(r.i, grid.cols[all[q].i].key) === null; q++) { ends.push(all[q].at - 1); room += all[q].size; }
                texts.push([box, column, v, look, room, ends]);
            }
        }
        return texts;
    }

    /** A text cut to a width, or for numbers signs that say it does not fit: a number cut short is another number. */
    fit(text, w, font, number, loose) {
        if (this.measure(text, font) <= w) return text;
        // A number without a format of its own is shown with as many decimals as there is room for.
        const point = number && loose && /^-?\d+\.\d+$/.test(text) ? text.length - text.indexOf('.') - 1 : 0;
        for (let d = point - 1; d >= 0; d--) { const t = Number(text).toFixed(d); if (this.measure(t, font) <= w) return t; }
        if (number) return '#'.repeat(Math.max(1, Math.floor(w / this.measure('#', font))));
        let a = 0, b = text.length;
        while (a < b) { const m = (a + b + 1) >> 1; if (this.measure(text.slice(0, m) + '\u2026', font) <= w) a = m; else b = m - 1; }
        return a ? text.slice(0, a) + '\u2026' : '';
    }

    /** `room` is how far a text may go on past its cell, `ends` where the lines between the cells there are. */
    cell(box, column, v, look, room, ends = []) {
        const { ctx, grid } = this, { theme: th } = grid, l = look || {}, number = typeof v === 'number' || v instanceof Date, font = this.font(l.bold, l.italic, l.size);
        let text = l.text ?? grid.write(column, v), x = box.x + PAD, w = box.w - 2 * PAD;
        if (l.border) this.border(box, l.border);
        if (l.corner) { ctx.fillStyle = l.corner; ctx.beginPath(); ctx.moveTo(box.x + box.w - 7, box.y); ctx.lineTo(box.x + box.w - 1, box.y); ctx.lineTo(box.x + box.w - 1, box.y + 6); ctx.fill(); }
        if (l.icon) { l.icon(ctx, box.x + 4, box.y + box.h / 2 - 6, 12); x += 13; w -= 13; }
        if (l.indent) { x += l.indent * 9; w -= l.indent * 9; }
        if (!text || w < 4 || l.only) return;
        const align = l.align || column.align || (number ? 'right' : typeof v === 'boolean' ? 'center' : 'left');
        ctx.font = font; ctx.fillStyle = l.color || th.ink;
        const lines = l.wrap ? this.wrap(text, w, font) : [String(text).includes('\n') ? text.replace(/\s*\n\s*/g, ' ') : text], lh = Math.round((l.size || grid.options.fontSize) * 1.35);
        const all = lines.length * lh, top = l.valign === 'top' ? box.y + 3 : l.valign === 'bottom' ? box.y + box.h - 3 - all : box.y + (box.h - all) / 2;
        lines.forEach((s, i) => {
            const y = top + i * lh;
            if (l.wrap && (y < box.y - 2 || y + lh > box.y + box.h + 3)) return;
            const t = l.wrap ? s : this.fit(s, align === 'left' ? w + room : w, font, number, l.loose), tw = this.measure(t, font), at = align === 'right' ? x + w - tw : align === 'center' ? x + (w - tw) / 2 : x;
            // No line goes through a text that stands over two cells.
            if (!l.fill && !l.border) for (const e of ends) if (e < at + tw + 2) { ctx.fillStyle = th.bg; ctx.fillRect(e, box.y, 1, box.h - 1); ctx.fillStyle = l.color || th.ink; }
            ctx.fillText(t, at, y + lh / 2);
            if (l.underline) ctx.fillRect(at, y + lh - 3, tw, 1);
            if (l.strike) ctx.fillRect(at, y + lh / 2, tw, 1);
        });
    }
    wrap(text, w, font) {
        const out = [];
        for (const part of String(text).split('\n')) {
            let line = '';
            for (const word of part.match(/\S+\s*|\s+/g) || []) { if (line && this.measure((line + word).trimEnd(), font) > w) { out.push(line.trimEnd()); line = word; } else line += word; }
            out.push(line);
        }
        return out;
    }
    /** `{ left, right, top, bottom }` of `{ width, color, dash }`. */
    border(b, sides) {
        const { ctx } = this;
        for (const k in sides) {
            const s = sides[k];
            if (!s) continue;
            const w = s.width || 1, x = k === 'right' ? b.x + b.w - w : b.x - (k === 'left' ? 1 : 0), y = k === 'bottom' ? b.y + b.h - w : b.y - (k === 'top' ? 1 : 0), flat = k === 'top' || k === 'bottom';
            ctx.fillStyle = s.color || this.grid.theme.ink;
            if (s.dash) { for (let q = 0; q < (flat ? b.w : b.h); q += 6) ctx.fillRect(flat ? x + q : x, flat ? y : y + q, flat ? 3 : w, flat ? w : 3); } else ctx.fillRect(x, y, flat ? b.w : w, flat ? w : b.h);
        }
    }

    group(r, cols, group) {
        const { ctx, grid } = this, { theme: th } = grid, x0 = cols[0].at, x1 = cols[cols.length - 1].at + cols[cols.length - 1].size;
        ctx.fillStyle = th.group; ctx.fillRect(x0, r.at, x1 - x0, r.size - 1);
        const bold = this.font(true), mid = r.at + r.size / 2, all = [...this.cols[0], ...this.cols[1]], last = all[all.length - 1];
        let limit = last.at + last.size;
        for (const c of all) {
            const column = grid.cols[c.i], t = grid.totalText(group, column);
            if (!t || c.i === 0) continue;
            limit = Math.min(limit, c.at);
            const s = this.fit(t, c.size - 2 * PAD, bold, true);
            ctx.font = bold; ctx.fillStyle = th.ink; ctx.fillText(s, c.at + c.size - PAD - this.measure(s, bold), mid);
        }
        // The heading stays at the left however far the columns are scrolled.
        const x = this.gutter + PAD + group.level * 16, open = grid.source.isOpen(group);
        ctx.fillStyle = th.muted; ctx.beginPath();
        if (open) { ctx.moveTo(x, mid - 3); ctx.lineTo(x + 9, mid - 3); ctx.lineTo(x + 4.5, mid + 3); } else { ctx.moveTo(x + 1, mid - 4.5); ctx.lineTo(x + 7, mid); ctx.lineTo(x + 1, mid + 4.5); }
        ctx.fill();
        const w = limit - x - 16, name = this.fit(grid.groupText(group), w - 40, bold), nw = this.measure(name, bold);
        ctx.font = bold; ctx.fillStyle = th.ink; ctx.fillText(name, x + 15, mid);
        ctx.font = this.font(); ctx.fillStyle = th.muted; ctx.fillText(this.fit(group.count.toLocaleString('en-US'), w - nw - 8, this.font()), x + 15 + nw + 8, mid);
    }

    selection(rows, cols, left) {
        const { ctx, grid } = this, { theme: th } = grid, s = grid.selection;
        const clip = (list, a, b) => { const from = list.find((q) => q.i >= a), k = list.findIndex((q) => q.i > b), to = k < 0 ? list[list.length - 1] : list[k - 1]; return from && to && from.i <= b && to.i >= a ? [from.at, to.at + to.size] : null; };
        const several = s.ranges.length > 1 || s.count > 1;
        s.ranges.forEach((r, i) => {
            const h = clip(cols, r.c0, r.c1), v = clip(rows, r.r0, r.r1);
            if (!h || !v) return;
            if (several) { ctx.fillStyle = th.select; ctx.fillRect(h[0], v[0], h[1] - h[0] - 1, v[1] - v[0] - 1); }
            if (i !== s.ranges.length - 1) return;
            const { x, y, w, h: hh } = this.outline(r);
            ctx.strokeStyle = this.focused || grid.editor.on ? th.active : th.muted; ctx.lineWidth = several ? 1 : 2;
            const d = several ? 0.5 : 0;
            // What is scrolled away is cut near the edge: a border a million rows long is no path to draw.
            const y0 = Math.max(-50, y), y1 = Math.min(this.height + 50, y + hh), x0 = Math.max(-50, x), x1 = Math.min(this.width + 50, x + w);
            ctx.strokeRect(x0 + d, y0 + d, x1 - x0 - 1, y1 - y0 - 1);
            if (grid.canFill && !grid.editor.on && r.c1 >= cols[0].i && r.c1 <= cols[cols.length - 1].i && r.r1 >= rows[0].i && r.r1 <= rows[rows.length - 1].i) {
                grid.handle = { x: x + w - 1, y: y + hh - 1 };
                ctx.fillStyle = th.bg; ctx.fillRect(x + w - 5, y + hh - 5, 7, 7); ctx.fillStyle = th.active; ctx.fillRect(x + w - 4, y + hh - 4, 6, 6);
            }
        });
        if (several) { const b = this.rect(s.row, s.col); ctx.strokeStyle = th.active; ctx.lineWidth = 2; ctx.strokeRect(b.x, b.y, b.w - 1, b.h - 1); }
        if (grid.filling) { const f = this.outline(grid.filling); ctx.strokeStyle = th.active; ctx.lineWidth = 1; ctx.setLineDash([4, 3]); ctx.strokeRect(f.x + 0.5, f.y + 0.5, f.w - 1, f.h - 1); ctx.setLineDash([]); }
    }
    /** Where a range is on the screen: what is under the pinned columns and rows is no part of it. */
    outline(r) {
        const { X, Y, frozenCols, frozenRows } = this.grid, x = this.colX(r.c0), y = this.rowY(r.r0);
        let x1 = this.colX(r.c1) + X.get(r.c1), y1 = this.rowY(r.r1) + Y.get(r.r1);
        if (r.c0 < frozenCols && r.c1 >= frozenCols) x1 = Math.max(x1, this.left);
        if (r.r0 < frozenRows && r.r1 >= frozenRows) y1 = Math.max(y1, this.top);
        return { x, y, w: x1 - x, h: y1 - y };
    }

    header() {
        const { ctx, grid } = this, { theme: th, options: o } = grid, s = grid.selection, h = this.head, right = Math.min(this.right, this.gutter + grid.X.total);
        ctx.fillStyle = th.head; ctx.fillRect(0, 0, this.width, h);
        const more = o.headDetail, strip = more ? more.height : o.distributions ? 22 : 0, line = h - strip;
        for (const k of [1, 0]) {
            const x0 = k ? this.left : this.gutter;
            this.clipped(x0, 0, (k ? right : Math.min(right, this.left)) - x0, h, () => {
                for (const c of this.cols[k]) {
                    const column = grid.cols[c.i], on = s.ranges.some((r) => c.i >= r.c0 && c.i <= r.c1);
                    if (on) { ctx.fillStyle = th.headOn; ctx.fillRect(c.at, 0, c.size, h); }
                    if (more) more.paint(this, column, { x: c.at + PAD, y: line, w: c.size - 2 * PAD, h: strip - 4 }); else if (strip) this.spark(column, c.at + 4, line, c.size - 9, strip - 3);
                    const sorted = grid.sorts.findIndex((q) => q.key === column.key), filtered = grid.filters.has(column.key), font = this.font(true);
                    let end = c.at + c.size - 7;
                    if (grid.canFilter && (filtered || (this.hover && this.hover.zone === 'head' && this.hover.col === c.i))) {
                        const fx = end - 9, fy = line / 2 - 4;
                        ctx.fillStyle = filtered ? th.active : th.muted; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx + 10, fy); ctx.lineTo(fx + 6, fy + 4.5); ctx.lineTo(fx + 6, fy + 9); ctx.lineTo(fx + 4, fy + 7.5); ctx.lineTo(fx + 4, fy + 4.5); ctx.fill();
                        end -= 15;
                    }
                    if (sorted >= 0) {
                        const up = !grid.sorts[sorted].desc, ax = end - 7, ay = line / 2;
                        ctx.fillStyle = th.active; ctx.beginPath();
                        if (up) { ctx.moveTo(ax, ay + 2.5); ctx.lineTo(ax + 7, ay + 2.5); ctx.lineTo(ax + 3.5, ay - 3); } else { ctx.moveTo(ax, ay - 2.5); ctx.lineTo(ax + 7, ay - 2.5); ctx.lineTo(ax + 3.5, ay + 3); }
                        ctx.fill(); end -= 11;
                        if (grid.sorts.length > 1) { ctx.font = this.font(false, false, 10); ctx.fillText(String(sorted + 1), end - 5, ay); end -= 9; }
                    }
                    ctx.font = font; ctx.fillStyle = th.headInk;
                    const label = this.fit(column.label, end - c.at - PAD, font), number = o.header === 'letters';
                    ctx.fillText(label, number ? c.at + (c.size - this.measure(label, font)) / 2 : c.at + PAD, line / 2);
                    ctx.fillStyle = th.headLine; ctx.fillRect(c.at + c.size - 1, 0, 1, h);
                }
            });
        }
        ctx.fillStyle = th.headLine; ctx.fillRect(0, h - 1, this.width, 1);
        if (this.gutter) ctx.fillRect(this.gutter - 1, 0, 1, h);
    }

    /** A column's distribution under its name: pale all rows, full those that are left. */
    spark(column, x, y, w, h) {
        const d = this.grid.distributionOf(column.key);
        if (!d || w < 12) return;
        const list = d.kind === 'bins' ? d.bins : d.values.slice(0, Math.floor(w / 5)), most = Math.max(1, ...list.map((b) => b.all)), bw = Math.min(14, w / Math.max(1, list.length)), { ctx } = this, { theme: th } = this.grid;
        list.forEach((b, i) => {
            const bar = (n, fill) => { if (!n) return; const t = Math.max(1, (h * n) / most); ctx.fillStyle = fill; ctx.fillRect(x + i * bw, y + h - t, Math.max(1, bw - 1), t); };
            bar(b.all, th.barPale); bar(b.left, th.bar);
        });
    }

    numbers() {
        const { ctx, grid } = this, { theme: th, options: o } = grid, g = this.gutter, font = this.font(false, false, o.fontSize - 1);
        const end = Math.min(this.bottom, this.head + grid.Y.total);
        ctx.fillStyle = th.head; ctx.fillRect(0, this.head, g, end - this.head);
        for (const i of [1, 0]) this.clipped(0, i ? this.top : this.head, g, (i ? end : Math.min(end, this.top)) - (i ? this.top : this.head), () => {
            for (const r of this.rows[i]) {
                if (grid.selection.ranges.some((q) => r.i >= q.r0 && r.i <= q.r1)) { ctx.fillStyle = th.headOn; ctx.fillRect(0, r.at, g, r.size); }
                const t = grid.rowLabel(r.i), w = this.measure(t, font);
                ctx.font = font; ctx.fillStyle = th.muted; ctx.fillText(t, g - 8 - w, r.at + r.size / 2);
                ctx.fillStyle = th.headLine; ctx.fillRect(0, r.at + r.size - 1, g, 1);
            }
        });
        ctx.fillStyle = th.headLine; ctx.fillRect(g - 1, this.head, 1, end - this.head);
    }

    footer() {
        const { ctx, grid } = this, { theme: th } = grid, y = this.height - this.foot, bold = this.font(true);
        ctx.fillStyle = th.foot; ctx.fillRect(0, y, this.width, this.foot);
        ctx.fillStyle = th.headLine; ctx.fillRect(0, y, this.width, 1);
        for (const k of [1, 0]) {
            const x0 = k ? this.left : this.gutter;
            this.clipped(x0, y, (k ? this.right : Math.min(this.right, this.left)) - x0, this.foot, () => {
                for (const c of this.cols[k]) {
                    const t = grid.totalText(null, grid.cols[c.i], true);
                    if (!t) continue;
                    const s = this.fit(t, c.size - 2 * PAD, bold, true);
                    ctx.font = bold; ctx.fillStyle = th.ink; ctx.fillText(s, c.at + c.size - PAD - this.measure(s, bold), y + this.foot / 2);
                }
            });
        }
    }

    /** The thumbs: `{ y, h, x, w }`. */
    thumbs() {
        const th = this.bodyH, allY = this.maxY + th, h = Math.max(26, (th * th) / allY), tw = this.bodyW, allX = this.maxX + tw, w = Math.max(26, (tw * tw) / allX);
        return { h, y: this.top + (this.maxY ? ((th - h) * this.sy) / this.maxY : 0), w, x: this.left + (this.maxX ? ((tw - w) * this.sx) / this.maxX : 0) };
    }
    scrollbars() {
        const { ctx } = this, { theme: th } = this.grid, t = this.thumbs(), zone = this.hover && this.hover.zone;
        ctx.fillStyle = th.head; ctx.fillRect(this.right, this.head, BAR, this.height);
        if (this.height - this.foot > this.bottom) ctx.fillRect(0, this.bottom, this.right, BAR);
        if (this.maxY > 0) { ctx.fillStyle = zone === 'bar' ? th.scrollHover : th.scroll; ctx.fillRect(this.right + 2, t.y, BAR - 4, t.h); }
        if (this.maxX > 0) { ctx.fillStyle = zone === 'barX' ? th.scrollHover : th.scroll; ctx.fillRect(t.x, this.bottom + 2, t.w, BAR - 4); }
    }
}
