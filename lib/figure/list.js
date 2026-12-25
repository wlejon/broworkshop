// lib/figure/list.js — the drawing between a figure and its outputs: a list of
// plain items, painted on a 2D canvas (screen, PNG, PDF) or written as SVG.
//
//   { k: 'path', d: Path, fill, stroke, width, dash, alpha, cap }
//   { k: 'rect', x, y, w, h, r, fill, stroke, width, alpha }
//   { k: 'line', pts: Float64Array of x, y (NaN lifts the pen), stroke, width, dash, alpha }
//   { k: 'dots', x, y, r (one or a list), fill, stroke (one or a list), symbol, width, alpha }
//   { k: 'text', x, y, text, size, weight, italic, fill, anchor, base, rotate, halo }
//   { k: 'image', x, y, w, h, make(scale) -> canvas, smooth }
//   { k: 'group', items, clip: [x, y, w, h], dx, dy }
//
// `role` says what an item is ('mark', 'axis', 'grid', 'label', 'title',
// 'legend'), for check.js. `layer` with `i` (its mark) or `key` (its series), or
// `tick` (an axis and a value), say which one it is, for view.js and tween.js.

import { FONT, textLines } from "./text.js";

// --- paths ------------------------------------------------------------------------------

/** A path as numbers: 0 x y (move), 1 x y (line), 2 and three points (curve), 3 (close). */
export class Path {
    constructor() { this.d = []; this.open = false; }
    M(x, y) { this.d.push(0, x, y); this.open = true; return this; }
    L(x, y) { this.d.push(1, x, y); return this; }
    C(a, b, c, d, x, y) { this.d.push(2, a, b, c, d, x, y); return this; }
    Z() { this.d.push(3); this.open = false; return this; }
    /** An arc of a circle, joined by a line to what is there. */
    arc(cx, cy, r, a0, a1) {
        const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 2) - 1e-9)), s = (a1 - a0) / n, k = (4 / 3) * Math.tan(s / 4) * r;
        let x = cx + r * Math.cos(a0), y = cy + r * Math.sin(a0);
        if (this.open) this.L(x, y); else this.M(x, y);
        for (let i = 0; i < n; i++) {
            const a = a0 + i * s, b = a + s, u = cx + r * Math.cos(b), v = cy + r * Math.sin(b);
            this.C(x - k * Math.sin(a), y + k * Math.cos(a), u + k * Math.sin(b), v - k * Math.cos(b), u, v);
            x = u; y = v;
        }
        return this;
    }
    circle(cx, cy, r) { this.M(cx + r, cy); this._ring(cx, cy, r); return this.Z(); }
    _ring(cx, cy, r) {
        const k = 0.5522847498 * r;
        this.C(cx + r, cy + k, cx + k, cy + r, cx, cy + r).C(cx - k, cy + r, cx - r, cy + k, cx - r, cy)
            .C(cx - r, cy - k, cx - k, cy - r, cx, cy - r).C(cx + k, cy - r, cx + r, cy - k, cx + r, cy);
    }
    /** A sector of a ring from angle a0 to a1 (0 is up, clockwise). */
    sector(cx, cy, r0, r1, a0, a1) {
        const q = Math.PI / 2;
        if (a1 - a0 >= 2 * Math.PI - 1e-6) {
            this.circle(cx, cy, r1);
            if (r0 > 0) { this.M(cx + r0, cy); this.arcBack(cx, cy, r0); this.Z(); }
            return this;
        }
        this.M(cx + r1 * Math.cos(a0 - q), cy + r1 * Math.sin(a0 - q)).arc(cx, cy, r1, a0 - q, a1 - q);
        if (r0 > 0) this.arc(cx, cy, r0, a1 - q, a0 - q); else this.L(cx, cy);
        return this.Z();
    }
    arcBack(cx, cy, r) { for (let i = 0; i < 4; i++) { const a = -i * Math.PI / 2, b = a - Math.PI / 2, k = 0.5522847498 * r; this.C(cx + r * Math.cos(a) + k * Math.sin(a), cy + r * Math.sin(a) - k * Math.cos(a), cx + r * Math.cos(b) - k * Math.sin(b), cy + r * Math.sin(b) + k * Math.cos(b), cx + r * Math.cos(b), cy + r * Math.sin(b)); } return this; }
    /** Straight lines through a flat list of points. */
    poly(pts, close = true) {
        for (let i = 0; i < pts.length; i += 2) if (i) this.L(pts[i], pts[i + 1]); else this.M(pts[0], pts[1]);
        return close ? this.Z() : this;
    }
    /** The corners and curve ends as rings of points, curves cut in eight. */
    rings() {
        const out = [], d = this.d;
        let ring = null, x = 0, y = 0;
        for (let i = 0; i < d.length;) {
            const op = d[i++];
            if (op === 0) { out.push(ring = [x = d[i++], y = d[i++]]); }
            else if (op === 1) ring.push(x = d[i++], y = d[i++]);
            else if (op === 2) {
                const [a, b, c, e, u, v] = d.slice(i, i += 6);
                for (let k = 1; k <= 8; k++) { const t = k / 8, s = 1 - t; ring.push(s * s * s * x + 3 * s * s * t * a + 3 * s * t * t * c + t * t * t * u, s * s * s * y + 3 * s * s * t * b + 3 * s * t * t * e + t * t * t * v); }
                x = u; y = v;
            }
        }
        return out;
    }
    box() {
        let a = Infinity, b = Infinity, c = -Infinity, e = -Infinity;
        for (const r of this.rings()) for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); c = Math.max(c, r[i]); b = Math.min(b, r[i + 1]); e = Math.max(e, r[i + 1]); }
        return [a, b, c - a, e - b];
    }
    /** Whether a point is inside, holes left out. */
    contains(px, py) {
        let inside = false;
        for (const r of this._rings || (this._rings = this.rings())) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
            if ((r[i + 1] > py) !== (r[j + 1] > py) && px < ((r[j] - r[i]) * (py - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) inside = !inside;
        }
        return inside;
    }
}

function trace(ctx, d) {
    ctx.beginPath();
    for (let i = 0; i < d.length;) {
        const op = d[i++];
        if (op === 0) { ctx.moveTo(d[i], d[i + 1]); i += 2; }
        else if (op === 1) { ctx.lineTo(d[i], d[i + 1]); i += 2; }
        else if (op === 2) { ctx.bezierCurveTo(d[i], d[i + 1], d[i + 2], d[i + 3], d[i + 4], d[i + 5]); i += 6; }
        else ctx.closePath();
    }
}

/** The outline of one symbol (scales.js SYMBOLS), its area a circle's of radius r. */
export function symbol(p, kind, x, y, r) {
    if (kind === 1) { const a = r * 0.886; p.M(x - a, y - a).L(x + a, y - a).L(x + a, y + a).L(x - a, y + a).Z(); }
    else if (kind === 2 || kind === 5) { const s = kind === 2 ? 1 : -1, a = r * 1.555; p.M(x, y - s * a).L(x + a * 0.866, y + s * a * 0.5).L(x - a * 0.866, y + s * a * 0.5).Z(); }
    else if (kind === 3) { const a = r * 1.253; p.M(x, y - a).L(x + a, y).L(x, y + a).L(x - a, y).Z(); }
    else if (kind === 4) { const a = r * 1.19, b = a / 3; p.poly([x - b, y - a, x + b, y - a, x + b, y - b, x + a, y - b, x + a, y + b, x + b, y + b, x + b, y + a, x - b, y + a, x - b, y + b, x - a, y + b, x - a, y - b, x - b, y - b]); }
    else if (kind === 6) { const pts = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.64 : r * 1.55; pts.push(x + q * Math.cos(a), y + q * Math.sin(a)); } p.poly(pts); }
    else p.circle(x, y, r);
    return p;
}

// --- walking ------------------------------------------------------------------------------

/** Calls fn(item, dx, dy, clip) for every item, groups opened, in drawing order. */
export function walk(items, fn, dx = 0, dy = 0, clip = null) {
    for (const it of items) {
        if (it.k !== 'group') { fn(it, dx, dy, clip); continue; }
        const x = dx + (it.dx || 0), y = dy + (it.dy || 0);
        walk(it.items, fn, x, y, it.clip ? [it.clip[0] + x, it.clip[1] + y, it.clip[2], it.clip[3]] : clip);
    }
}

// --- canvas ---------------------------------------------------------------------------------

export function fontOf(it) { return `${it.italic ? 'italic ' : ''}${it.weight || 400} ${it.size}px ${FONT}`; }

/** Paints items on a 2D context whose transform already has `scale` pixels to a unit. */
export function paint(ctx, items, scale = 1, skip = null) {
    for (const it of items) {
        if (skip && skip(it)) continue;
        if (it.k === 'group') {
            ctx.save();
            if (it.dx || it.dy) ctx.translate(it.dx || 0, it.dy || 0);
            if (it.clip) { ctx.beginPath(); ctx.rect(...it.clip); ctx.clip(); }
            paint(ctx, it.items, scale, skip);
            ctx.restore();
            continue;
        }
        ctx.globalAlpha = it.alpha == null ? 1 : it.alpha;
        if (it.k === 'text') paintText(ctx, it);
        else if (it.k === 'dots') paintDots(ctx, it);
        else if (it.k === 'image') { ctx.imageSmoothingEnabled = !!it.smooth; const c = it.make(scale); if (c) ctx.drawImage(c, it.x, it.y, it.w, it.h); ctx.imageSmoothingEnabled = true; }
        else if (it.k === 'rect' && !it.r) {
            if (it.fill) { ctx.fillStyle = it.fill; ctx.fillRect(it.x, it.y, it.w, it.h); }
            if (it.stroke) { pen(ctx, it); ctx.strokeRect(it.x, it.y, it.w, it.h); }
        } else {
            if (it.k === 'rect') { ctx.beginPath(); ctx.roundRect(it.x, it.y, it.w, it.h, it.r); }
            else if (it.k === 'line') {
                ctx.beginPath();
                const p = it.pts;
                let up = true;
                for (let i = 0; i < p.length; i += 2) { if (p[i] !== p[i] || p[i + 1] !== p[i + 1]) { up = true; continue; } if (up) ctx.moveTo(p[i], p[i + 1]); else ctx.lineTo(p[i], p[i + 1]); up = false; }
            } else trace(ctx, it.d.d);
            if (it.fill) { ctx.fillStyle = it.fill; ctx.fill('evenodd'); }
            if (it.stroke) { pen(ctx, it); ctx.stroke(); }
        }
    }
    ctx.globalAlpha = 1;
}

function pen(ctx, it) {
    ctx.strokeStyle = it.stroke; ctx.lineWidth = it.width == null ? 1 : it.width;
    ctx.setLineDash(it.dash || []); ctx.lineJoin = it.join || 'round'; ctx.lineCap = it.cap || 'butt';
}

const of = (v, i) => (typeof v === 'object' && v ? v[i] : v);

function paintDots(ctx, it) {
    const { x, y, r, fill, stroke } = it, n = x.length, plain = it.symbol == null || it.symbol === 0;
    ctx.setLineDash([]); ctx.lineWidth = it.width || 1;
    // Opaque dots of one look are one path; the others lie on each other one by one.
    const one = plain && typeof fill !== 'object' && typeof stroke !== 'object' && !stroke && (it.alpha == null || it.alpha === 1);
    if (one) ctx.beginPath();
    for (let i = 0; i < n; i++) {
        const q = of(r, i);
        if (!(q > 0) || x[i] !== x[i] || y[i] !== y[i]) continue;
        if (one) { ctx.moveTo(x[i] + q, y[i]); ctx.arc(x[i], y[i], q, 0, 2 * Math.PI); continue; }
        const s = plain ? 0 : of(it.symbol, i);
        if (s) trace(ctx, symbol(new Path(), s, x[i], y[i], q).d); else { ctx.beginPath(); ctx.arc(x[i], y[i], q, 0, 2 * Math.PI); }
        const f = of(fill, i), k = of(stroke, i);
        if (f) { ctx.fillStyle = f; ctx.fill(); }
        if (k) { ctx.strokeStyle = k; ctx.stroke(); }
    }
    if (one && fill) { ctx.fillStyle = fill; ctx.fill('nonzero'); }
}

function paintText(ctx, it) {
    ctx.save();
    ctx.font = fontOf(it); ctx.textBaseline = 'alphabetic';
    ctx.textAlign = it.anchor === 'middle' ? 'center' : it.anchor === 'end' ? 'right' : 'left';
    ctx.translate(it.x, it.y);
    if (it.rotate) ctx.rotate((it.rotate * Math.PI) / 180);
    for (const [line, dy] of textLines(it)) {
        if (it.halo) { ctx.strokeStyle = it.halo; ctx.lineWidth = it.size * 0.28; ctx.lineJoin = 'round'; ctx.setLineDash([]); ctx.strokeText(line, 0, dy); }
        ctx.fillStyle = it.fill; ctx.fillText(line, 0, dy);
    }
    ctx.restore();
}

// --- SVG --------------------------------------------------------------------------------------

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const num = (v) => { const s = v.toFixed(2); return s.includes('.') ? s.replace(/\.?0+$/, '') : s; };

export function pathText(d) {
    let s = '';
    for (let i = 0; i < d.length;) {
        const op = d[i++], n = [2, 2, 6, 0][op];
        s += 'MLCZ'[op];
        for (let k = 0; k < n; k++) s += (k ? ' ' : '') + num(d[i + k]);
        i += n;
    }
    return s;
}

/** The items as an SVG document. `title` and `desc` are for screen readers. */
export function toSVG(items, width, height, { background, title, desc, imageScale = 2 } = {}) {
    const out = [], ids = { n: 0 };
    out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${num(width)}" height="${num(height)}" viewBox="0 0 ${num(width)} ${num(height)}" role="img" font-family="${esc(FONT)}">`);
    if (title) out.push(`<title>${esc(title)}</title>`);
    if (desc) out.push(`<desc>${esc(desc)}</desc>`);
    if (background) out.push(`<rect width="100%" height="100%" fill="${esc(background)}"/>`);
    write(items, out, ids, imageScale);
    out.push('</svg>');
    return out.join('\n');
}

function look(it, f = it.fill, k = it.stroke) {
    let s = ` fill="${f ? esc(f) : 'none'}"`;
    if (k) s += ` stroke="${esc(k)}" stroke-width="${num(it.width == null ? 1 : it.width)}" stroke-linejoin="${it.join || 'round'}"` + (it.cap ? ` stroke-linecap="${it.cap}"` : '') + (it.dash && it.dash.length ? ` stroke-dasharray="${it.dash.join(' ')}"` : '');
    return s + seen(it);
}
const seen = (it) => (it.alpha != null && it.alpha < 1 ? ` opacity="${num(it.alpha)}"` : '');

function write(items, out, ids, scale) {
    for (const it of items) {
        if (it.k === 'group') {
            let a = it.dx || it.dy ? ` transform="translate(${num(it.dx || 0)} ${num(it.dy || 0)})"` : '';
            if (it.clip) { const id = 'clip' + ++ids.n, [x, y, w, h] = it.clip; out.push(`<clipPath id="${id}"><rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}"/></clipPath>`); a += ` clip-path="url(#${id})"`; }
            out.push(`<g${a}>`); write(it.items, out, ids, scale); out.push('</g>');
        } else if (it.k === 'path') out.push(`<path d="${pathText(it.d.d)}" fill-rule="evenodd"${look(it)}/>`);
        else if (it.k === 'rect') out.push(`<rect x="${num(it.x)}" y="${num(it.y)}" width="${num(it.w)}" height="${num(it.h)}"${it.r ? ` rx="${num(typeof it.r === 'number' ? it.r : Math.max(...it.r))}"` : ''}${look(it)}/>`);
        else if (it.k === 'line') {
            let d = '', up = true;
            for (let i = 0; i < it.pts.length; i += 2) { const x = it.pts[i], y = it.pts[i + 1]; if (x !== x || y !== y) { up = true; continue; } d += (up ? 'M' : 'L') + num(x) + ' ' + num(y); up = false; }
            out.push(`<path d="${d}"${look(it, it.fill || null)}/>`);
        } else if (it.k === 'dots') {
            for (let i = 0; i < it.x.length; i++) {
                const r = of(it.r, i), s = it.symbol == null ? 0 : of(it.symbol, i), x = it.x[i], y = it.y[i];
                if (!(r > 0) || x !== x || y !== y) continue;
                const l = look(it, of(it.fill, i), of(it.stroke, i));
                out.push(s ? `<path d="${pathText(symbol(new Path(), s, x, y, r).d)}"${l}/>` : `<circle cx="${num(x)}" cy="${num(y)}" r="${num(r)}"${l}/>`);
            }
        } else if (it.k === 'image') {
            const c = it.make(scale);
            if (c) out.push(`<image x="${num(it.x)}" y="${num(it.y)}" width="${num(it.w)}" height="${num(it.h)}" preserveAspectRatio="none"${seen(it)}${it.smooth ? '' : ' style="image-rendering:pixelated"'} href="${c.toDataURL('image/png')}"/>`);
        } else if (it.k === 'text') {
            const a = `font-size="${num(it.size)}"${it.weight && it.weight !== 400 ? ` font-weight="${it.weight}"` : ''}${it.italic ? ' font-style="italic"' : ''} text-anchor="${it.anchor || 'start'}"`;
            const halo = it.halo ? ` stroke="${esc(it.halo)}" stroke-width="${num(it.size * 0.28)}" stroke-linejoin="round" paint-order="stroke"` : '';
            const t = ` transform="translate(${num(it.x)} ${num(it.y)})${it.rotate ? ` rotate(${num(it.rotate)})` : ''}"`;
            out.push(`<text ${a} fill="${esc(it.fill)}"${seen(it)}${halo}${t}>` + textLines(it).map(([line, dy]) => `<tspan x="0" y="${num(dy)}">${esc(line)}</tspan>`).join('') + '</text>');
        }
    }
}
