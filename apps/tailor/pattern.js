// apps/tailor/pattern.js: the pieces of the pattern beside each other on paper, with the print of the cloth on them. Seams,
// corners, the points of darts and a pocket are dragged where they are; what is sewn to them follows, and so does the garment.

import { clear, h, trackDrag } from '/lib/kit/dom.js';
import { localPoint } from '/lib/kit/viewport3d.js';
import { along, box, cm, dist, inside, lengthOf, nearest } from '/lib/tailor/curve.js';
import { drawPiece } from '/lib/tailor/paper.js';
import { fillOf } from './prints.js';

const ACCENT = '#1f6feb', BAD = '#c8372d', GAP = 5, HEAD = 3;
const PEN = { cut: ['#1d2330', 1.5], sew: ['#1d2330', 0.8, [5, 3]], fold: ['#1a5fa8', 1.4, [9, 3, 2, 3]], grain: ['#1d2330', 1], notch: ['#1d2330', 1.4], mark: ['#1a5fa8', 1, [4, 3]], thin: ['#8a93a0', 0.8] };
export const same = (a, b) => !!a && !!b && ['piece', 'edge', 'corner', 'dart', 'pocket'].every((k) => a[k] === b[k]);
/** From cm on the cloth, as lib/tailor's onCloth gives them, back to a point of the piece. */
const fromCloth = (q) => { const a = (q.grain + (q.bias ? 45 : 0)) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), [mx, my] = q.match || [0, 0]; return ([u, v]) => [mx + u * c - v * s, my + u * s + v * c]; };

export class PatternView {
    /** `hooks`: commit(garment, said), follow(garment or null), note(text). */
    constructor(root, hooks) {
        Object.assign(this, { root, hooks, garment: null, lie: null, over: null, picked: null, pulling: null });
        this.canvas = h('canvas.paper');
        this.top = h('canvas.top');
        this.names = h('div.names');
        root.append(this.canvas, this.names, this.top);
        root.tabIndex = 0;
        this.top.addEventListener('mousedown', (e) => this.down(e));
        this.top.addEventListener('mousemove', (e) => { if (!this.pulling && !e.buttons) this.hover(this.pick(...localPoint(this.top, e))); });
        this.top.addEventListener('mouseleave', () => { if (!this.pulling) this.hover(null); });
        root.addEventListener('keydown', (e) => this.key(e));
        new ResizeObserver(() => { if (this.garment && !this.pulling) { this.lie = null; this.draw(); } }).observe(root);
    }
    show(garment) {
        this.garment = garment;
        this.grips = garment.grips;
        if (this.picked && !this.grips.some((g) => same(g, this.picked))) this.picked = null;
        this.over = null;
        this.draw();
    }

    // ---- Where the pieces lie ----

    ringsOf(p) { return p.real.map((q) => ({ q, b: box(q.cut(p.allow)) })); }
    /** Rows of pieces, as large as the pane allows: { k (pixels to a cm), at: name -> [x, y] in cm of a piece's own zero }. */
    arrange(p) {
        const all = this.ringsOf(p), w = this.root.clientWidth, H = this.root.clientHeight, widest = Math.max(...all.map((r) => r.b.size[0])), sum = all.reduce((n, r) => n + r.b.size[0] + GAP, 0);
        let best = null;
        for (let i = 0; i <= 40; i++) {
            const W = widest + GAP + (sum - widest) * i / 40, rows = [[]];
            let x = 0;
            for (const r of all) { if (x && x + r.b.size[0] > W) { rows.push([]); x = 0; } rows[rows.length - 1].push({ ...r, x }); x += r.b.size[0] + GAP; }
            const wide = Math.max(...rows.map((l) => l[l.length - 1].x + l[l.length - 1].b.size[0])), high = rows.reduce((n, l) => n + Math.max(...l.map((r) => r.b.size[1])) + HEAD + GAP * 0.6, 0), k = Math.min((w - 36) / wide, (H - 30) / high);
            if (!best || k > best.k) best = { k, rows, wide, high };
        }
        const { k, rows, wide, high } = best, at = new Map();
        let y = (H / k - high) / 2 + HEAD;
        for (const l of rows) { const tall = Math.max(...l.map((r) => r.b.size[1])); for (const r of l) at.set(r.q.name, [(w / k - wide) / 2 + r.x - r.b.lo[0], y + r.b.hi[1]]); y += tall + HEAD + GAP * 0.6; }
        return { k, at, block: this.garment.plan.block };
    }
    // The paper lies still as long as all of it is seen and no piece grew into another.
    fits(p) {
        const { lie } = this;
        if (!lie || lie.block !== this.garment.plan.block || lie.at.size !== p.real.length || p.real.some((q) => !lie.at.has(q.name))) return false;
        const w = this.root.clientWidth / lie.k, H = this.root.clientHeight / lie.k, all = this.ringsOf(p).map(({ q, b }) => { const [x, y] = lie.at.get(q.name); return [x + b.lo[0], y - b.hi[1], x + b.hi[0], y - b.lo[1]]; });
        return all.every(([a, b, c, d], i) => a > 0 && b > 1 && c < w && d < H && all.slice(0, i).every(([e, f, g, j]) => a > g || e > c || b > j || f > d));
    }
    pixels(piece, [x, y]) { const [a, b] = this.lie.at.get(piece), { k } = this.lie; return [(a + x) * k, (b - y) * k]; }
    /** Cm of a piece under a pixel. */
    cm(piece, [x, y]) { const [a, b] = this.lie.at.get(piece), { k } = this.lie; return [x / k - a, b - y / k]; }

    // ---- Drawing ----

    draw(garment = this.garment) {
        const w = this.root.clientWidth, H = this.root.clientHeight, dpr = devicePixelRatio || 1;
        if (!w || !H || !garment) return;
        for (const c of [this.canvas, this.top]) if (c.width !== Math.round(w * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(H * dpr); }
        const p = garment.pattern, c = this.canvas.getContext('2d');
        this.shown = garment;
        if (!this.pulling && !this.fits(p)) this.lie = this.arrange(p);
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.fillStyle = '#ffffff';
        c.fillRect(0, 0, w, H);
        const path = (points, close) => { c.beginPath(); points.forEach((v, i) => { if (i) c.lineTo(...v); else c.moveTo(...v); }); if (close) c.closePath(); };
        for (const q of p.real) {
            const px = (v) => this.pixels(q.name, v), back = fromCloth(q), k = this.lie.k, shapes = drawPiece(q, { allow: p.allow, words: false }).filter((s) => s.points);
            for (const s of shapes) {
                // A drawing goes down where a piece goes up.
                const points = s.points.map(([x, y]) => px([x, -y])), [colour, wide, dash] = PEN[s.pen] || PEN.thin;
                path(points, s.close);
                if (s.pen === 'cut') { c.fillStyle = q.cuts.main ? fillOf(c, p.fabric, (v) => px(back(v))) : '#dfe3e8'; c.globalAlpha = 0.5; c.fill(); c.globalAlpha = 1; }
                c.setLineDash(dash && k > 1.2 ? dash : []);
                c.strokeStyle = colour;
                c.lineWidth = wide;
                c.stroke();
            }
            c.setLineDash([]);
        }
        // What cannot be sewn to each other as it is.
        for (const s of garment.walked) if (!s.ok) for (const e of [s.one, s.other]) { const i = e.indexOf('.'), q = p.pieces.get(e.slice(0, i)); if (!q || !this.lie.at.has(q.name)) continue; path(q.edge(e.slice(i + 1)).line.map((v) => this.pixels(q.name, v))); c.strokeStyle = BAD; c.lineWidth = 3; c.stroke(); }
        this.label(p);
        this.drawTop();
    }
    label(p) {
        clear(this.names);
        for (const { q, b } of this.ringsOf(p)) {
            const [x, y] = this.pixels(q.name, [b.lo[0], b.hi[1]]), many = Object.values(q.cuts).reduce((n, v) => n + v, 0);
            this.names.append(h('span', { style: { left: `${Math.max(2, x)}px`, top: `${y - 17}px`, maxWidth: `${Math.max(46, (b.size[0] + GAP * 0.8) * this.lie.k)}px` } }, h('b', null, q.name), ` ${many}×`));
        }
    }
    lineOf(grip, p = this.shown.pattern) { const q = p.pieces.get(grip.piece); return !q ? null : grip.pocket ? (p.pockets ? p.pockets.ring : null) : grip.edge ? (q.edges.has(grip.edge) ? q.edge(grip.edge).line : null) : null; }
    spotOf(grip, p = this.shown.pattern) { const q = p.pieces.get(grip.piece); return !q ? null : grip.dart !== undefined ? q.takes[grip.dart] && q.takes[grip.dart].tip : grip.corner && q.edges.has(grip.corner) ? q.edge(grip.corner).line[0] : null; }
    drawTop() {
        const c = this.top.getContext('2d'), dpr = devicePixelRatio || 1;
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.clearRect(0, 0, this.top.width / dpr, this.top.height / dpr);
        if (!this.lie || !this.shown) return;
        const dot = (g, r, fill) => { const v = this.spotOf(g); if (!v) return; c.beginPath(); c.arc(...this.pixels(g.piece, v), r, 0, 7); c.fillStyle = fill; c.fill(); c.strokeStyle = ACCENT; c.lineWidth = 1.3; c.stroke(); };
        for (const g of this.grips) if (g.at) dot(g, 3, '#fff');
        const strong = (g, wide) => { const l = this.lineOf(g); if (!l) { dot(g, 6, ACCENT); return; } c.beginPath(); l.forEach((v, i) => { const q = this.pixels(g.piece, v); if (i) c.lineTo(...q); else c.moveTo(...q); }); c.strokeStyle = ACCENT; c.lineWidth = wide; c.stroke(); };
        if (this.over) strong(this.over, 3);
        if (this.picked && !same(this.picked, this.over)) strong(this.picked, 2.4);
        const tag = this.pulling && this.pulling.tag;
        if (tag) {
            c.font = '600 13px system-ui, "Segoe UI", sans-serif';
            const wide = Math.min(this.root.clientWidth - 8, c.measureText(tag.text).width + 16), X = Math.max(4, Math.min(this.root.clientWidth - wide - 4, tag.at[0] + 14)), Y = Math.max(4, tag.at[1] - 36);
            c.fillStyle = tag.bad ? BAD : ACCENT; c.fillRect(X, Y, wide, 24); c.fillStyle = '#fff'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(tag.text, X + 8, Y + 12.5, wide - 16);
        }
    }

    // ---- Under the hand ----

    pick(x, y) {
        if (!this.lie || !this.garment) return null;
        let best = null, least = 9;
        for (const g of this.grips) if (g.at) { const d = dist(this.pixels(g.piece, g.at), [x, y]); if (d < least) { least = d; best = g; } }
        if (best) return best;
        least = 8;
        for (const g of this.grips) if (g.edge) { const d = nearest(g.line, this.cm(g.piece, [x, y])).off * this.lie.k; if (d < least) { least = d; best = g; } }
        return best || this.grips.find((g) => g.pocket && inside(g.line, this.cm(g.piece, [x, y]))) || null;
    }
    hover(g) {
        if (same(g, this.over) || (!g && !this.over)) return;
        this.over = g;
        this.top.style.cursor = g ? 'grab' : 'default';
        this.hooks.note(g ? this.words(g) : '');
        this.drawTop();
    }
    words(g) {
        const p = this.garment.pattern;
        if (g.pocket) return 'The pocket: drag it';
        if (g.dart !== undefined) return `The dart of the ${g.piece}, ${cm(p.get(g.piece).takes[g.dart].width)} cm wide and ${cm(p.get(g.piece).takes[g.dart].depth)} deep: drag its point`;
        if (g.corner) return `The corner of ${g.beside} and ${g.corner} on the ${g.piece}`;
        const s = p.seams.find((k) => [k.a, k.b].some((r) => r.piece === g.piece && r.edge === g.edge)), o = s && (s.a.piece === g.piece && s.a.edge === g.edge ? s.b : s.a);
        return `The ${g.edge} of the ${g.piece}, ${cm(lengthOf(p.get(g.piece).edge(g.edge).line))} cm${s ? (s.mirror ? ', sewn to its other half' : `, sewn to the ${o.piece}`) : ''}: drag it`;
    }
    down(e) {
        if (e.button !== 0 || !this.garment) return;
        e.preventDefault();
        this.root.focus();
        const start = localPoint(this.top, e), grip = this.pick(...start);
        this.picked = grip;
        this.drawTop();
        if (!grip) return;
        const from = this.cm(grip.piece, start);
        let last = null, moved = false;
        const cancel = (k) => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); stop(); done(null); } };
        const done = (r) => { window.removeEventListener('keydown', cancel, true); this.pulling = null; this.top.style.cursor = 'default'; if (r) this.hooks.commit(r.garment, r.said); else { this.draw(); if (moved) this.hooks.follow(null); } };
        window.addEventListener('keydown', cancel, true);
        const stop = trackDrag((m) => {
            const at = localPoint(this.top, m);
            if (!moved && dist(at, start) < 3) return;
            moved = true;
            this.pulling = this.pulling || { grip };
            const to = this.cm(grip.piece, at), by = [0, 1].map((i) => Math.round((to[i] - from[i]) * 10) / 10);
            try { last = this.garment.pull(grip, by); this.pulling.tag = { at, text: last.said }; } catch (x) { this.pulling.tag = { at, text: plain(x), bad: true }; }
            this.draw(last ? last.garment : this.garment);
            if (last && !this.pulling.tag.bad) this.hooks.follow(last.garment);
        }, () => done(moved ? last : null));
    }
    key(e) {
        if (e.target !== this.root || !this.picked) return;
        const n = e.shiftKey ? 2 : 0.5, by = { ArrowLeft: [-n, 0], ArrowRight: [n, 0], ArrowUp: [0, n], ArrowDown: [0, -n] }[e.key];
        if (e.key === 'Escape') { this.picked = null; this.drawTop(); return; }
        if (!by) return;
        e.preventDefault();
        try { const r = this.garment.pull(this.picked, by); this.hooks.commit(r.garment, r.said); } catch (x) { this.hooks.note(plain(x)); }
    }
    /** The pixel of the page where a grip is taken hold of, for the tests. */
    place(grip) { const r = this.top.getBoundingClientRect(), l = this.lineOf(grip, this.garment.pattern), v = l ? along(l, lengthOf(l) / 2).p : this.spotOf(grip, this.garment.pattern), [x, y] = this.pixels(grip.piece, v); return [r.left + x, r.top + y]; }
}
/** What went wrong, as a sentence for a person. */
export const plain = (e) => { const s = String((e && e.message) || e).replace(/^(?:tailor|[A-Za-z]*Error): /, ''); return s[0].toUpperCase() + s.slice(1); };
