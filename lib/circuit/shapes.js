// lib/circuit/shapes.js — a drawing as a list of shapes, put on a canvas or written as SVG or PNG. The
// schematic and the picture of the board are both such lists.
//
//   { t: 'path', d: [[x, y], ...], close, stroke, width, dash, fill }
//   { t: 'circle', x, y, r, stroke, width, fill }
//   { t: 'text', x, y, text, size, anchor: 'start' | 'middle' | 'end', fill, bold, turn }
//
// A Picture is { width, height, paper, shapes, title }, in pixels.

const FONT = "'Segoe UI', 'Helvetica Neue', Arial, 'DejaVu Sans', sans-serif";
/** How wide a text is, about: this is what the layout keeps free for it. */
export const wide = (text, size) => [...String(text)].reduce((s, c) => s + (/[A-Z\u03a9mwMW@%]/.test(c) ? 0.68 : /[ilj.,:;'|\s]/.test(c) ? 0.3 : 0.56), 0) * size;

export class Picture {
    constructor(width, height, shapes, { paper = '#ffffff', title = '' } = {}) { Object.assign(this, { width: Math.ceil(width), height: Math.ceil(height), shapes, paper, title }); }

    /** Draws it on a 2D context, whose units are the picture's pixels. */
    paint(c) {
        if (this.paper) { c.fillStyle = this.paper; c.fillRect(0, 0, this.width, this.height); }
        c.lineCap = 'round'; c.lineJoin = 'round'; c.textBaseline = 'alphabetic';
        for (const s of this.shapes) {
            if (s.t === 'text') {
                c.font = `${s.bold ? '600 ' : ''}${s.size}px ${FONT}`; c.fillStyle = s.fill; c.textAlign = { start: 'left', middle: 'center', end: 'right' }[s.anchor || 'start'];
                if (s.turn) { c.save(); c.translate(s.x, s.y); c.rotate(s.turn * Math.PI / 180); c.fillText(s.text, 0, 0); c.restore(); } else c.fillText(s.text, s.x, s.y);
                continue;
            }
            c.beginPath();
            if (s.t === 'path') { s.d.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); if (s.close) c.closePath(); } else c.arc(s.x, s.y, s.r, 0, 2 * Math.PI);
            if (s.fill) { c.fillStyle = s.fill; c.fill(); }
            if (s.stroke) { c.strokeStyle = s.stroke; c.lineWidth = s.width || 1; c.setLineDash(s.dash || []); c.stroke(); }
        }
        c.setLineDash([]);
    }
    /** A canvas with it, `scale` pixels to each of its own. */
    canvas(scale = 1, canvas = document.createElement('canvas')) {
        canvas.width = Math.round(this.width * scale); canvas.height = Math.round(this.height * scale);
        const c = canvas.getContext('2d');
        c.setTransform(scale, 0, 0, scale, 0, 0);
        this.paint(c);
        return canvas;
    }

    /** The text of an SVG file, `scale` times as large. */
    svg(scale = 1) {
        const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'), n = (x) => String(Number(x.toFixed(2)));
        const out = this.shapes.map((s) => {
            if (s.t === 'text') return `<text x="${n(s.x)}" y="${n(s.y)}" font-size="${s.size}" fill="${s.fill}"${s.anchor && s.anchor !== 'start' ? ` text-anchor="${s.anchor}"` : ''}${s.bold ? ' font-weight="600"' : ''}${s.turn ? ` transform="rotate(${s.turn} ${n(s.x)} ${n(s.y)})"` : ''}>${esc(s.text)}</text>`;
            const pen = `fill="${s.fill || 'none'}"${s.stroke ? ` stroke="${s.stroke}" stroke-width="${s.width || 1}"${s.dash ? ` stroke-dasharray="${s.dash.join(' ')}"` : ''}` : ''}`;
            return s.t === 'path' ? `<path d="M${s.d.map((p) => `${n(p[0])} ${n(p[1])}`).join('L')}${s.close ? 'Z' : ''}" ${pen}/>` : `<circle cx="${n(s.x)}" cy="${n(s.y)}" r="${n(s.r)}" ${pen}/>`;
        });
        return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.width * scale}" height="${this.height * scale}" viewBox="0 0 ${this.width} ${this.height}" role="img" font-family="${esc(FONT)}" stroke-linecap="round" stroke-linejoin="round">${this.title ? `<title>${esc(this.title)}</title>` : ''}${this.paper ? `<rect width="${this.width}" height="${this.height}" fill="${this.paper}"/>` : ''}${out.join('')}</svg>`;
    }
    /** Writes a .svg or a .png; `scale` is 2 for a PNG unless said. */
    save(path, { scale } = {}) {
        const kind = String(path).split('.').pop().toLowerCase(), fs = require('fs');
        if (kind === 'svg') fs.writeFileSync(path, this.svg(scale || 1)); else if (kind === 'png') {
            const p = bro.image.decodeOriented(new TextEncoder().encode(this.svg(scale || 2)));
            if (!p.width) throw new Error(`circuit: the picture could not be drawn: ${p.error || 'no reason given'}`);
            fs.writeFileSync(path, bro.image.encodePng(p.pixels, p.width, p.height, 4));
        } else throw new Error(`circuit: a picture is saved as .svg or .png, not .${kind}`);
        return path;
    }
}

/** Pictures beside each other, with room between. */
export function beside(pictures, gap = 24) {
    let x = 0;
    const shapes = [];
    for (const p of pictures) { for (const s of p.shapes) shapes.push(s.t === 'path' ? { ...s, d: s.d.map(([a, b]) => [a + x, b]) } : { ...s, x: s.x + x }); x += p.width + gap; }
    return new Picture(x - gap, Math.max(...pictures.map((p) => p.height)), shapes, { paper: pictures[0].paper, title: pictures[0].title });
}
