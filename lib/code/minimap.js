// minimap.js — the whole text small beside it, two pixels a line. Lines are drawn
// once into tiles of 128 and the tiles are what a frame draws, so scrolling costs
// a few pictures however long the text is.

const TILE = 128, ROW = 2;

export class Minimap {
    constructor(view) {
        this.view = view;
        this.canvas = document.createElement('canvas');
        this.canvas.className = 'ce-minimap';
        this.ctx = this.canvas.getContext('2d');
        this.width = 0;
        this.tiles = new Map();
        this.last = '';
    }

    reset() { this.tiles.clear(); this.last = ''; }

    /** Lines changed: { line, removed, added } in the old text. */
    changed(lines) {
        for (const { line, removed, added } of lines) {
            const first = Math.floor(line / TILE), last = removed === added ? Math.floor((line + removed) / TILE) : Infinity;
            for (const key of [...this.tiles.keys()]) if (key >= first && key <= last) this.tiles.delete(key);
        }
        this.last = '';
    }

    place() {
        const { view } = this, dpr = view.dpr || 1, s = this.canvas.style;
        s.display = this.width ? '' : 'none';
        s.width = this.width + 'px';
        this.canvas.width = Math.max(1, Math.round(this.width * dpr));
        this.canvas.height = Math.max(1, Math.round(view.height * dpr));
        this.reset();
    }

    tile(index) {
        const { hl, doc } = this.view.editor;
        const first = index * TILE, end = Math.min(doc.lines, first + TILE);
        let t = this.tiles.get(index);
        if (t && (t.done || hl.ready < end)) return t.canvas;
        const dpr = this.view.dpr || 1;
        const canvas = t ? t.canvas : document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(this.width * dpr));
        canvas.height = Math.round(TILE * ROW * dpr);
        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const { types } = this.view.editor.theme;
        for (let line = first; line < end; line++) {
            const text = doc.line(line), tokens = hl.tokens(line);
            const y = (line - first) * ROW;
            for (let k = 0; k < tokens.length; k += 2) {
                const a = tokens[k];
                if (a > this.width) break;
                const b = Math.min(this.width, k + 2 < tokens.length ? tokens[k + 2] : text.length);
                const part = text.slice(a, b), body = part.trim();
                if (!body) continue;
                ctx.fillStyle = types[tokens[k + 1]];
                ctx.fillRect(a + part.indexOf(body[0]), y, body.length, ROW - 0.6);
            }
        }
        if (this.tiles.size > 48) this.tiles.clear();
        this.tiles.set(index, { canvas, done: hl.ready >= end });
        return canvas;
    }

    /** The first line shown, as a number that may have a fraction. */
    top() {
        const { view } = this, lines = view.editor.doc.lines, room = view.height / ROW;
        return lines <= room || !view.maxY ? 0 : (lines - room) * view.scrollY / view.maxY;
    }

    /** The line at a height in the map. */
    lineAt(y) { return Math.max(0, Math.min(this.view.editor.doc.lines - 1, Math.floor(this.top() + y / ROW))); }

    paint(list) {
        if (!this.width) return;
        const { view, ctx } = this, { theme, doc, hl } = view.editor, dpr = view.dpr || 1;
        const top = this.top(), first = list[0].line, last = list[list.length - 1].line;
        const state = [top, first, last, doc.version, hl.ready >= doc.lines || hl.ready >> 7, theme.name].join();
        if (state === this.last) return;
        this.last = state;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.globalAlpha = 1;
        ctx.fillStyle = theme.background;
        ctx.fillRect(0, 0, this.width, view.height);
        ctx.fillStyle = theme.edge;
        ctx.fillRect(0, 0, 1, view.height);
        ctx.globalAlpha = 0.6;
        const end = Math.min(doc.lines, top + view.height / ROW + 1);
        for (let i = Math.floor(top / TILE); i * TILE < end; i++) ctx.drawImage(this.tile(i), 4, (i * TILE - top) * ROW, this.width, TILE * ROW);
        ctx.globalAlpha = 1;
        ctx.fillStyle = theme.scroll;
        ctx.fillRect(0, (first - top) * ROW, this.width, Math.max(8, (last - first + 1) * ROW));
    }
}
