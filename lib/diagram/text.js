// lib/diagram/text.js — text measured with the engine's own shaper before
// anything is placed, and broken into lines of even length.

export const FONT = 'system-ui, "Segoe UI", "Helvetica Neue", Arial, sans-serif';
export const MONO = 'ui-monospace, Consolas, Menlo, "DejaVu Sans Mono", monospace';
export const LINE = 1.3;

/** A canvas to measure and to read colours with, on the page and in a Worker alike. */
export const pencil = () => new OffscreenCanvas(1, 1).getContext('2d');

let ctx = null, exact = false;
const widths = new Map();

// SVG text is drawn without hinting, and geometricPrecision measures it so at its own size.
// Where that changes no width, by an engine that lacks it or a font without hints, a
// large size scaled down is as true: at 100 px hinting is next to nothing.
function measurer() {
    ctx = pencil();
    const probe = (mode, font) => { ctx.textRendering = mode; ctx.font = font; return ctx.measureText('Hamburgefonstiv, illicit minimum 0123456789').width; };
    exact = [11, 12, 13].some((px) => [FONT, MONO].some((f) => Math.abs(probe('auto', `400 ${px}px ${f}`) - probe('geometricPrecision', `400 ${px}px ${f}`)) > 0.01));
    ctx.textRendering = exact ? 'geometricPrecision' : 'auto';
}

/** The width of one line in px. */
export function widthOf(text, size, weight = 400, mono = false) {
    if (!ctx) measurer();
    const at = exact ? size : 100, key = `${weight}${mono ? 'm' : ''}${at}|${text}`;
    let w = widths.get(key);
    if (w === undefined) {
        ctx.font = `${weight} ${at}px ${mono ? MONO : FONT}`;
        w = ctx.measureText(text).width / at;
        if (widths.size > 20000) widths.clear();
        widths.set(key, w);
    }
    return w * size;
}

// A word too long for a line comes apart where a reader would part it: after
// punctuation, before a capital, else between letters.
function pieces(word, max, size, weight) {
    const out = [];
    let line = '';
    for (const part of word.split(/(?<=[_/.\-:,])|(?<=[a-z0-9])(?=[A-Z])/)) {
        if (widthOf(line + part, size, weight) <= max) { line += part; continue; }
        if (line) out.push(line);
        line = '';
        for (const ch of part) { if (line && widthOf(line + ch, size, weight) > max) { out.push(line); line = ''; } line += ch; }
    }
    if (line) out.push(line);
    return out;
}

function greedy(words, max, size, weight) {
    const lines = [];
    let line = '';
    for (const word of words) {
        const more = line ? line + ' ' + word : word;
        if (widthOf(more, size, weight) <= max) { line = more; continue; }
        if (line) lines.push(line);
        if (widthOf(word, size, weight) <= max) line = word;
        else { const p = pieces(word, max, size, weight); line = p.pop() || ''; lines.push(...p); }
    }
    if (line || !lines.length) lines.push(line);
    return lines;
}

/** Text broken to fit `max` px, its lines as even as they can be. */
export function wrap(text, max, size, weight = 400) {
    const out = [];
    for (const para of String(text).split('\n')) {
        const words = para.split(/\s+/).filter(Boolean), lines = greedy(words, max, size, weight);
        if (lines.length < 2) { out.push(...lines); continue; }
        // The narrowest width that takes no more lines.
        let lo = max * 0.4, hi = max;
        for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2; if (greedy(words, m, size, weight).length <= lines.length) hi = m; else lo = m; }
        out.push(...greedy(words, hi, size, weight));
    }
    return out;
}

/**
 * A block of text as it will be drawn: `{ lines, w, h, size, weight, lead }`,
 * broken to `max` px when given.
 */
export function block(text, { size = 13, weight = 400, max = 0, mono = false } = {}) {
    const lines = max ? wrap(text, max, size, weight) : String(text).split('\n');
    let w = 0;
    for (const l of lines) w = Math.max(w, widthOf(l, size, weight, mono));
    return { lines, w: Math.ceil(w), h: Math.round(lines.length * size * LINE), size, weight, mono, lead: size * LINE };
}

/** The baseline of a block's line `i`, below the block's top. */
export const baseline = (b, i) => i * b.lead + b.lead / 2 + b.size * 0.35;
