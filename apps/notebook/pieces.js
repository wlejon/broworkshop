// pieces.js: results as pieces, which the page, the PDF, the HTML file, Word and .ipynb
// are all made from.
//
//     { type: 'text', text }                            { type: 'figure', figure }
//     { type: 'math', tex, check, note, steps }         { type: 'canvas', canvas, width, height, alt, redraw(scale) }
//     { type: 'table', name, columns, rows, right, total }   { type: 'sound', sound }
//     { type: 'prose', doc }                            { type: 'html', html }
//     { type: 'geometry', g, claims, done }             a figure of lib/geometry; the verdicts are all there when `done` is kept
//
// A table's rows are the text of its cells, only as many as are shown; `total` says of how many.

import { toTex, texToMathML } from '/lib/algebra/index.js';
import { Expr } from '/lib/algebra/core.js';
import { Doc, Highlighter, TYPES, language, theme } from '/lib/code/index.js';
import { Figure } from '/lib/figure/index.js';
import { toCanvas } from '/lib/figure/output.js';
import { Frame } from '/lib/frame/index.js';
import { GeometryView, describe, layout, measureText, saidElement, toCanvas as geometryCanvas } from '/lib/geometry/index.js';
import { h } from '/lib/kit/dom.js';
import { toHTML } from '/lib/prose/index.js';
import { Made } from './maths.js';
import { Sound, base64, drawWave, soundElement } from './sound.js';

const SHOWN = 12;   // rows of a table
const isFigure = (v) => v instanceof Figure || (!!v && typeof v === 'object' && !!v.prepared && typeof v.svg === 'function');

/** A number as it is read: whole as it is, else to `digits` significant ones. */
export function numberText(x, digits = 6) {
    if (typeof x === 'bigint' || !Number.isFinite(x)) return String(x);
    if (Number.isInteger(x) && Math.abs(x) < 1e15) return String(x);
    const s = Number(x.toPrecision(digits)), a = Math.abs(s);
    if (a >= 1e-4 && a < 1e15) return String(s);
    return s.toExponential().replace('e+', 'e');
}

/** Any value as one short text. */
export function valueText(v, deep = 0) {
    if (v === null || v === undefined || typeof v === 'boolean') return String(v);
    if (typeof v === 'number' || typeof v === 'bigint') return numberText(v);
    if (typeof v === 'string') return deep ? JSON.stringify(v) : v;
    if (typeof v === 'function') return v.expr ? String(v.expr) : `function ${v.name || ''}`.trim();
    if (v instanceof Date) return Number.isNaN(+v) ? 'no date' : v.toISOString().replace(/T00:00:00\.000Z$/, '');
    if (v instanceof Expr || v instanceof Made || v instanceof Error) return String(v);
    if (deep > 3) return '\u2026';
    if (Array.isArray(v) || ArrayBuffer.isView(v)) {
        if (v.length === undefined) return `${v.byteLength} bytes`;
        const n = v.length, some = Array.from(v.slice(0, n > 14 ? 10 : n), (x) => valueText(x, deep + 1));
        return `[${some.join(', ')}${n > 14 ? `, \u2026 (${n})` : ''}]`;
    }
    if (v instanceof Map) return `Map { ${[...v].slice(0, 12).map(([k, x]) => `${valueText(k, deep + 1)}: ${valueText(x, deep + 1)}`).join(', ')}${v.size > 12 ? ', \u2026' : ''} }`;
    if (v instanceof Set) return `Set ${valueText([...v], deep)}`;
    if (typeof v.text === 'string' && !deep) return v.text;
    const keys = Object.keys(v), name = v.constructor && v.constructor !== Object ? `${v.constructor.name} ` : '';
    return `${name}{ ${keys.slice(0, 16).map((k) => `${k}: ${valueText(v[k], deep + 1)}`).join(', ')}${keys.length > 16 ? ', \u2026' : ''} }`;
}

/** A table of `lib/frame`, or rows of plain objects, as a piece. */
export function tablePiece(v, name = '', most = SHOWN) {
    const frame = v instanceof Frame, rows = frame ? v.rows(most) : v.slice(0, most), columns = frame ? v.names : [...new Set(rows.flatMap((r) => Object.keys(r)))];
    const right = columns.map((c) => rows.some((r) => typeof r[c] === 'number' || typeof r[c] === 'bigint') && rows.every((r) => r[c] === null || r[c] === undefined || ['number', 'bigint'].includes(typeof r[c])));
    return { type: 'table', name, columns, rows: rows.map((r) => columns.map((c) => (r[c] === null || r[c] === undefined ? '' : valueText(r[c])))), right, total: frame ? v.rowCount : v.length };
}
const plainRows = (v) => Array.isArray(v) && v.length > 0 && v.every((r) => r && typeof r === 'object' && Object.getPrototypeOf(r) === Object.prototype && Object.values(r).every((x) => x === null || typeof x !== 'object' || x instanceof Date));

/** What an `html` call gives. */
export class Html { constructor(html) { this.html = html; } }
/** What a `tex` call gives. */
export class Tex { constructor(tex) { this.tex = tex; } }

/** A canvas as a piece; `paint(g, width, height, t)` draws it again at another scale. */
export function canvasPiece(canvas, width, height, paint = null, state = { t: 0 }) {
    return {
        type: 'canvas', canvas, width, height,
        redraw(scale) {
            if (!paint) return canvas;
            const c = document.createElement('canvas'), g = c.getContext('2d');
            c.width = Math.round(width * scale); c.height = Math.round(height * scale);
            g.setTransform(scale, 0, 0, scale, 0, 0);
            paint(g, width, height, state.t);
            return c;
        },
    };
}

/** A value of JavaScript as pieces; `name` where it is a single name's. */
export function piecesOf(v, name = '') {
    if (v === undefined) return [];
    if (v && v.type && (v.type === 'canvas' ? v.redraw : v.piece)) return [v];
    if (isFigure(v)) return [{ type: 'figure', figure: v }];
    if (v instanceof Sound) return [{ type: 'sound', sound: v }];
    if (v instanceof Html) return [{ type: 'html', html: v.html }];
    if (v instanceof Tex) return [{ type: 'math', tex: v.tex, check: null, note: '', steps: null }];
    if (v instanceof Frame) return [tablePiece(v, name)];
    if (v instanceof HTMLCanvasElement) return [canvasPiece(v, parseFloat(v.style.width) || v.width, parseFloat(v.style.height) || v.height)];
    if (v instanceof Element) return [{ type: 'html', html: v.outerHTML }];
    if (plainRows(v)) return [tablePiece(v, name)];
    if (Array.isArray(v) && v.length && v.length <= 24 && v.every((x) => isFigure(x) || x instanceof Sound || x instanceof Frame || (x && x.type === 'canvas'))) return v.flatMap((x) => piecesOf(x));
    const left = name ? `${/^[A-Za-z]$/.test(name) ? name : `\\mathrm{${name.replace(/[_$]/g, '\\$&')}}`}` : '';
    if (v instanceof Expr) return [{ type: 'math', tex: `${left && `${left} = `}${toTex(v)}`, check: null, note: '', steps: null }];
    if (typeof v === 'function' && v.tex) return [{ type: 'math', tex: `${left && `${left} : `}${v.tex}`, check: null, note: '', steps: null }];
    if (v && typeof v.toTex === 'function') return [{ type: 'math', tex: `${left && `${left} = `}${v.toTex()}`, check: null, note: '', steps: null }];
    return [{ type: 'text', text: `${name ? `${name} = ` : ''}${valueText(v)}` }];
}

// ---- As elements ----

export const CHECKS = { proved: ['\u2713', 'proved'], sampled: ['\u2248', 'tested'], unchecked: ['?', 'not checked'], refuted: ['\u2717', 'false'] };
export const mathML = (tex, display = true) => texToMathML(tex, { display, recover: true }).mathml;

function mathElement(p) {
    const el = h('div.formula'), math = h('span.tex'), side = h('span.side');
    math.innerHTML = mathML(p.tex);
    if (p.note) side.append(h('span.note', null, p.note));
    if (p.check) { const [sign, said] = CHECKS[p.check.status]; side.append(h(`span.check.${p.check.status}`, { title: `${said}${p.check.how ? `: ${p.check.how}` : ''}` }, h('b', null, sign), ` ${said}`)); }
    el.append(math, side);
    if (!p.steps) return el;
    return h('div.worked', null, h('ol.steps', null, p.steps.map((s) => {
        const m = h('span.tex'), sign = s.check && CHECKS[s.check.status];
        m.innerHTML = mathML(s.tex);
        return h('li', null, h('span.why', null, s.why, sign ? h(`span.check.${s.check.status}`, { title: `${sign[1]}: ${s.check.how || ''}` }, ` ${sign[0]}`) : null), m);
    })), el);
}

export function tableElement(p) {
    const right = (j) => (p.right[j] ? 'text-align: right' : null);
    return h('div.table', null, h('table', null, h('thead', null, h('tr', null, p.columns.map((c, j) => h('th', { style: right(j) }, c)))), h('tbody', null, p.rows.map((r) => h('tr', null, r.map((c, j) => h('td', { style: right(j) }, c)))))),
        p.total > p.rows.length ? h('p.dim', null, `the first ${p.rows.length} of ${p.total.toLocaleString('en')} rows`) : null);
}

/** A construction as { width, height, alt, canvas }, the canvas with `scale` pixels to one of the page (none for 0). */
function geometryPicture(p, scale) {
    const drawing = layout(p.g), { width, height } = drawing.window;
    return { width, height, alt: describe(p.g), canvas: scale ? geometryCanvas(drawing, scale) : null };
}

/** A picture in the markup itself, its size as attributes. */
function pictureElement(tag, src, width, height, alt = '') {
    const img = h(tag, { src });
    for (const [k, v] of Object.entries({ width, height, alt })) img.setAttribute(k, String(v));
    return img;
}

/**
 * A piece as an element. `to`: 'page' (live: figures answer the pointer, sounds play), 'print' (canvases
 * fine enough for paper) or 'file' (pictures and sounds in the markup itself).
 */
export function draw(p, to = 'page') {
    switch (p.type) {
    case 'text': return h(`pre.out${p.error ? '.wrong' : ''}`, null, p.text);
    case 'math': return mathElement(p);
    case 'table': return tableElement(p);
    case 'html': { const el = h('div.html'); el.innerHTML = p.html; return el; }
    case 'prose': { const el = h('div.prose'); el.innerHTML = toHTML(p.doc); return el; }
    case 'figure': {
        if (to === 'page') { const host = h('div.fig'); host.append(p.figure.element); return host; }
        const { width, height } = p.figure.drawn;
        if (to === 'file') return pictureElement('img.fig', p.figure.canvas(2).toDataURL('image/png'), width, height, p.figure.spec.alt || p.figure.describe().short);
        const c = toCanvas(p.figure.drawn, 1, '#ffffff', 300 / 96);
        c.style.cssText = `display:block;width:${width}px;height:${height}px;`;
        return h('div.fig', null, c);
    }
    case 'canvas': {
        if (to === 'page') return h('div.fig', null, p.canvas);
        if (to === 'file') return pictureElement('img.fig', p.redraw(2).toDataURL('image/png'), p.width, p.height, p.alt);
        const c = h('canvas'), from = p.redraw(3);
        c.width = from.width; c.height = from.height;
        c.getContext('2d').drawImage(from, 0, 0);
        c.style.cssText = `display:block;width:${p.width}px;height:${p.height}px;`;
        return h('div.fig', null, c);
    }
    case 'geometry': {
        if (to === 'page') return new GeometryView({ g: p.g }).element;
        const { width, height, alt } = geometryPicture(p, 0), said = saidElement(p.g, p.claims, p.g.place());
        if (to === 'file') return h('div.geometry-figure', null, pictureElement('img', geometryPicture(p, 2).canvas.toDataURL('image/png'), width, height, alt), said);
        const c = geometryPicture(p, 3).canvas;
        c.style.cssText = `display:block;width:${width}px;height:${height}px;`;
        return h('div.geometry-figure', null, c, said);
    }
    case 'sound': {
        if (to === 'page') return soundElement(p.sound);
        if (to === 'file') return h('audio', { controls: true, src: `data:audio/wav;base64,${base64(p.sound.wav())}` });
        return h('div.sound', null, drawWave(document.createElement('canvas'), p.sound, 420, 0, 3), h('span.dim', null, `sound, ${numberText(p.sound.seconds, 3)} s`));
    }
    default: throw new TypeError(`there is no piece "${p.type}"`);
    }
}

/** A piece as one picture, for what holds no other: `{ dataURL, width, height, alt }`, or null. */
export function pictureOf(p) {
    if (p.type === 'figure') { const { width, height } = p.figure.drawn; return { dataURL: p.figure.canvas(2).toDataURL('image/png'), width, height, alt: p.figure.spec.alt || p.figure.describe().short }; }
    if (p.type === 'canvas') return { dataURL: p.redraw(2).toDataURL('image/png'), width: p.width, height: p.height, alt: p.alt || '' };
    if (p.type === 'geometry') { const { canvas, ...rest } = geometryPicture(p, 2); return { dataURL: canvas.toDataURL('image/png'), ...rest }; }
    if (p.type === 'sound') return { dataURL: drawWave(document.createElement('canvas'), p.sound, 420, 0, 2).toDataURL('image/png'), width: 420, height: 44, alt: `a sound of ${numberText(p.sound.seconds, 3)} seconds` };
    return null;
}

/** A piece in words, for what holds text only. */
export function wordsOf(p) {
    switch (p.type) {
    case 'text': return p.text;
    case 'math': return [...(p.steps || []).map((s) => `$$${s.tex}$$ ${s.why}`), `$$${p.tex}$$${p.check ? ` (${CHECKS[p.check.status][1]})` : ''}${p.note ? ` ${p.note}` : ''}`].join('\n');
    case 'table': return [p.columns, ...p.rows].map((r) => r.join('\t')).join('\n');
    case 'figure': return p.figure.describe().text;
    case 'geometry': return [describe(p.g), ...p.g.shows.map((s) => measureText(s, p.g.place())), ...p.claims.map((c) => `${c.says}: ${c.verdict === 'false' ? `false, ${c.how}` : c.verdict}`)].join('\n');
    case 'sound': return `a sound of ${numberText(p.sound.seconds, 3)} seconds`;
    case 'canvas': return p.alt || `a drawing, ${p.width} by ${p.height}`;
    case 'html': { const d = document.createElement('div'); d.innerHTML = p.html; return d.textContent.trim(); }
    default: return '';
    }
}

// ---- Source, coloured ----

const LANGUAGES = { js: 'javascript', prose: 'markdown' };

/** Lines of source as a <pre> with its colours; `errorLine` (from 1) is marked. */
export function sourceElement(kind, source, errorLine = 0) {
    const pre = h('pre.source'), doc = new Doc(source), name = LANGUAGES[kind], look = theme('light');
    if (!name) { source.split('\n').forEach((s, i) => pre.append(h(`span.line${i + 1 === errorLine ? '.wrong' : ''}`, null, `${s}\n`))); return pre; }
    const hl = new Highlighter(doc, language(name));
    hl.work(5000);
    for (let i = 0; i < doc.lines; i++) {
        const s = doc.line(i), t = hl.tokens(i), line = h(`span.line${i + 1 === errorLine ? '.wrong' : ''}`);
        for (let k = 0; k < t.length; k += 2) {
            const part = s.slice(t[k], t[k + 2] ?? s.length);
            line.append(TYPES[t[k + 1]] === 'text' ? part : h('span', { style: `color: ${look.types[t[k + 1]]}` }, part));
        }
        if (!t.length) line.append(s);
        line.append('\n');
        pre.append(line);
    }
    return pre;
}
