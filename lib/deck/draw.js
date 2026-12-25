// draw.js — a slide as an element of 1280 by 720 px, the same for the editor, the
// small pictures at its side, the screen and paper. Text is text, and charts and
// diagrams are SVG, so all of it is sharp at any scale.

import { h } from '/lib/kit/dom.js';
import { language, theme as codeTheme } from '/lib/code/index.js';
import { lexLine } from '/lib/code/lexer.js';
import { diagram } from '/lib/diagram/index.js';
import { figure, marks } from '/lib/figure/index.js';
import { PROSE_CSS, toHTML } from '/lib/prose/index.js';
import { H, W, boxOf, color, isEmpty, nodeOf, placed } from './deck.js';
import { ROOM, pathOf } from './shapes.js';

const CSS = `
.slide { position: relative; width: ${W}px; height: ${H}px; overflow: hidden; background: var(--ground); color: var(--ink); flex: none; text-align: left; }
.slide > .item { position: absolute; box-sizing: border-box; }
.slide .hold { position: absolute; inset: 0; display: flex; flex-direction: column; }
.slide .hold[data-valign="middle"] { justify-content: center; }
.slide .hold[data-valign="bottom"] { justify-content: flex-end; }
.slide .prose { --prose-ink: inherit; --prose-dim: var(--dim); --prose-line: var(--line); --prose-soft: var(--soft); --prose-accent: var(--accent); color: inherit; font: inherit; min-width: 0; }
.slide .prose.still { white-space: normal; }
.slide .prose p { margin: 0 0 0.42em; }
.slide .prose > :last-child, .slide .prose li:last-child > :last-child { margin-bottom: 0; }
.slide .prose ul, .slide .prose ol { margin: 0 0 0.42em; padding-left: 1.15em; }
.slide .prose li > p, .slide .prose li > ul, .slide .prose li > ol { margin-bottom: 0.36em; }
.slide .prose td > p, .slide .prose th > p { margin-bottom: 0; }
.slide .prose li::marker { color: var(--accent); }
.slide .prose h1, .slide .prose h2, .slide .prose h3 { font-family: inherit; padding-top: 0.2em; }
.slide .prose blockquote { color: inherit; }
.slide .hint { opacity: 0.45; }
.slide > .object { display: flex; align-items: center; justify-content: center; border: 2px dashed var(--line); border-radius: 6px; color: var(--dim); font-size: 20px; }
.slide svg { display: block; overflow: visible; }
.slide .drawn, .slide .drawn > svg { width: 100%; height: 100%; }
.slide .item > img { width: 100%; height: 100%; display: block; }
.slide .code { box-sizing: border-box; width: 100%; height: 100%; padding: 14px 18px; border-radius: 8px; background: var(--soft); overflow: hidden; white-space: pre; tab-size: 4; line-height: 1.45; }
.slide .code > div { transition: opacity 0.25s; min-height: 1.45em; }
.slide .code > .away { opacity: 0.28; }
.slide .foot { position: absolute; bottom: 20px; font-size: 15px; color: var(--dim); }
.slide .wrong { display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; border: 2px dashed #b3261e; color: #b3261e; font: 18px/1.4 system-ui, sans-serif; text-align: center; padding: 20px; box-sizing: border-box; background: #fff; }
`;

export function installStyle() {
    if (document.getElementById('deck-style')) return;
    document.head.append(h('style#deck-style', { text: PROSE_CSS + CSS }));
}

const PT = 4 / 3;

/** Whether a colour is a dark one. */
export function isDark(c) {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(c || '');
    return !!m && 0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16) < 128;
}

/** Rows of a comma- or tab-separated text, whose first line names the columns; what is a number is one. */
export function rowsOf(data) {
    if (typeof data !== 'string') return data || [];
    const lines = data.split(/\r?\n/).filter((l) => l.trim()), cut = (line) => {
        const out = [], by = lines[0].includes('\t') ? '\t' : ',';
        let cell = '', quoted = false;
        for (let i = 0; i < line.length; i++) {
            const c = line[i];
            if (c === '"') {
                if (quoted && line[i + 1] === '"') cell += line[++i];
                else quoted = !quoted;
            } else if (c === by && !quoted) {
                out.push(cell);
                cell = '';
            } else cell += c;
        }
        return [...out, cell].map((s) => s.trim());
    };
    if (!lines.length) return [];
    const names = cut(lines[0]);
    return lines.slice(1).map((l) => Object.fromEntries(cut(l).map((v, i) => [names[i] || `column ${i + 1}`, v !== '' && Number.isFinite(Number(v)) ? Number(v) : v === '' ? null : v])));
}

/** A spec of lib/figure from one that is data: `layers`, `[[mark, options], ...]`, are its marks. */
export function specOf({ layers, ...spec } = {}) {
    if (!layers) return spec;
    return { ...spec, marks: layers.map(([name, options]) => {
        if (!marks[name]) throw new Error(`there is no mark "${name}"`);
        return marks[name](options || {});
    }) };
}

/** The figure of an item (lib/figure), at the size it has on the slide. */
export function figureOf(deck, item) {
    const c = deck.master.colors, size = (item.look?.size || 15) * PT;
    return figure(rowsOf(item.data), {
        ...specOf(item.spec || {}),
        size: { width: Math.round(item.w), height: Math.round(item.h), text: size, size: size / 4, line: size / 6.4, least: 12 },
        theme: { base: isDark(c.ground) ? 'dark' : 'light', bg: c.ground, ink: c.ink, muted: c.dim, mark: c.accent, accent: c.second },
    });
}

export function diagramOf(deck, item) {
    const c = deck.master.colors;
    return diagram(item.text || ' ', { ...(item.options || {}), theme: { base: isDark(c.ground) ? 'dark' : 'light', bg: c.ground, ink: c.ink, muted: c.dim, accent: c.accent }, transparent: true });
}

let svgs = 0;

/** An SVG's text whose ids are its own on this page. */
export function own(svg) {
    const mine = `d${++svgs}-`;
    return svg.replace(/<\?xml[^>]*>|<!DOCTYPE[^>]*>/g, '').replace(/\bid="([^"]+)"/g, `id="${mine}$1"`).replace(/url\((["']?)#([^)"']+)\1\)/g, `url(#${mine}$2)`).replace(/href="#([^"]+)"/g, `href="#${mine}$1"`);
}

const kept = new Map(), MOST = 120;

/** What is worked out of a chart or a diagram, kept by all it depends on. The one longest not asked for goes first. */
function keep(key, make) {
    const made = kept.get(key) || make();
    kept.delete(key);
    kept.set(key, made);
    if (kept.size > MOST) kept.delete(kept.keys().next().value);
    return made;
}

const htmls = new WeakMap();
function htmlOf(doc) {
    let html = htmls.get(doc);
    if (html === undefined) htmls.set(doc, html = toHTML(nodeOf(doc)));
    return html;
}

// ── Items ──────────────────────────────────────────────────────

/** Tokens of code as lines: `[[text, colour], ...]` each. */
export function codeLines(string, name, dark) {
    const lang = language(name), { types } = codeTheme(dark ? 'dark' : 'light');
    let state = lang.start;
    return String(string).split('\n').map((line) => {
        const { tokens, end } = lexLine(lang, line, state), out = [];
        state = end;
        for (let i = 0; i < tokens.length; i += 2) out.push([line.slice(tokens[i], tokens[i + 2] ?? line.length), types[tokens[i + 1]]]);
        return out;
    });
}

/** The lines '2-4,7' speaks of, as a set of numbers from 1. */
export function linesOf(focus) {
    const out = new Set();
    for (const part of String(focus).split(',')) {
        const [a, b] = part.split('-').map((n) => parseInt(n, 10));
        for (let i = a; i <= (b || a) && i < a + 10000; i++) out.add(i);
    }
    return out;
}

/** The style of an item's text; the editor (stage.js) has it as well. */
export function textStyle(deck, item) {
    const l = item.look || {}, { fonts } = deck.master;
    const filled = item.kind === 'shape' && item.fill && item.fill !== 'none' ? color(deck, item.fill) : null;
    return {
        fontFamily: fonts[l.font] || l.font || (item.kind === 'code' ? fonts.code : fonts.text), fontSize: `${l.size || (item.kind === 'code' ? 16 : 18)}pt`, lineHeight: item.kind === 'code' ? '1.45' : String(l.line || 1.3),
        fontWeight: l.bold ? '600' : '400', fontStyle: l.italic ? 'italic' : 'normal', textAlign: l.align || (item.kind === 'shape' ? 'center' : 'left'),
        color: color(deck, l.color) || (filled ? (isDark(filled) ? '#ffffff' : '#1d1d1f') : 'var(--ink)'),
    };
}

/** The inset of the text in an item, `[left, top, right, bottom]` px. */
export function roomOf(item) {
    const pad = item.pad ?? (item.kind === 'shape' || item.fill || item.line ? 10 : 0), r = item.kind === 'shape' && ROOM[item.shape];
    if (!r) return [pad, pad, pad, pad];
    const [l, t, right = l, b = t] = r;
    return [l * item.w + 4, t * item.h + 4, right * item.w + 4, b * item.h + 4];
}

const dashOf = (line) => ({ dash: [4, 3], dot: [1, 2], none: null }[line.dash] || null)?.map((v) => v * (line.width || 2)).join(' ');

function shapeSVG(deck, item) {
    const line = item.line && (typeof item.line === 'string' ? { color: item.line } : item.line);
    return `<svg width="${item.w}" height="${item.h}" style="position: absolute; left: 0; top: 0"><path d="${pathOf(item.kind === 'shape' ? item.shape : 'rect', item.w, item.h)}" fill="${color(deck, item.fill) || 'none'}"`
        + `${line ? ` stroke="${color(deck, line.color || 'ink')}" stroke-width="${line.width || 2}"${dashOf(line) ? ` stroke-dasharray="${dashOf(line)}"` : ''} stroke-linejoin="round"` : ''}/></svg>`;
}

function lineSVG(deck, item) {
    const b = boxOf(item), w = item.width || 3, ink = color(deck, item.color || 'ink'), a = [item.x - b.x, item.y - b.y], z = [item.x2 - b.x, item.y2 - b.y];
    const angle = Math.atan2(z[1] - a[1], z[0] - a[0]), long = 4 * w + 6, heads = [];
    const head = (p, way) => {
        const at = (d, s) => `${p[0] - Math.cos(way) * d + Math.sin(way) * s} ${p[1] - Math.sin(way) * d - Math.cos(way) * s}`;
        heads.push(`<path d="M${p[0]} ${p[1]}L${at(long, long * 0.42)}L${at(long, -long * 0.42)}Z" fill="${ink}"/>`);
        // The line ends in its head, not at the tip.
        return [p[0] - Math.cos(way) * long * 0.8, p[1] - Math.sin(way) * long * 0.8];
    };
    const to = item.end ? head(z, angle) : z, from = item.start ? head(a, angle + Math.PI) : a;
    return `<svg width="${Math.max(1, b.w)}" height="${Math.max(1, b.h)}"><path d="M${from.join(' ')}L${to.join(' ')}" stroke="${ink}" stroke-width="${w}"${dashOf(item) ? ` stroke-dasharray="${dashOf(item)}"` : ''} fill="none"/>${heads.join('')}</svg>`;
}

function textHold(deck, item, hint) {
    const [l, t, r, b] = roomOf(item), empty = isEmpty({ ...item, kind: 'text' });
    const hold = h('div.hold', { dataset: { valign: item.look?.valign || (item.kind === 'shape' ? 'middle' : 'top') }, style: { ...textStyle(deck, item), padding: `${t}px ${r}px ${b}px ${l}px`, boxSizing: 'border-box' } });
    const text = h('div.prose.still');
    if (empty) {
        if (hint) text.append(h('p.hint', null, hint));
    } else text.innerHTML = htmlOf(item.doc);
    hold.append(text);
    return hold;
}

const said = (alt, el) => {
    el.setAttribute('role', 'img');
    if (alt) el.setAttribute('aria-label', alt);
    return el;
};

const DRAW = {
    text: (deck, i, o) => [i.fill || i.line ? h('div', { style: 'position: absolute; inset: 0' }) : null, textHold(deck, i, o.hints && i.hint)],
    shape: (deck, i) => [h('div', { style: 'position: absolute; inset: 0' }), i.doc ? textHold(deck, i) : null],
    line: () => [h('div')],
    image: (deck, i) => [h('img', { src: i.src, alt: i.alt || '', draggable: false, style: `object-fit: ${i.fit || 'contain'}` })],
    figure: (deck, i) => {
        const el = h('div.drawn'), [svg, alt] = keep(JSON.stringify([i.w, i.h, deck.master.colors, i.data, i.spec, i.look, i.alt]), () => { const f = figureOf(deck, i); return [f.svg(), i.alt || f.describe().short]; });
        el.innerHTML = own(svg);
        return [said(alt, el)];
    },
    diagram: (deck, i) => {
        const el = h('div.drawn'), [svg, alt] = keep(JSON.stringify([deck.master.colors, i.text, i.options, i.alt]), () => { const d = diagramOf(deck, i); return [d.svg(), i.alt || d.said()]; });
        el.innerHTML = own(svg);
        const { firstElementChild: s } = el;
        s.setAttribute('width', '100%');
        s.setAttribute('height', '100%');
        return [said(alt, el)];
    },
    code: (deck, i) => [h('div.code', { style: textStyle(deck, i) }, codeLines(i.text || '', i.language, isDark(deck.master.colors.soft)).map((line) => h('div', null, line.map(([t, c]) => h('span', { style: `color: ${c}` }, t)))))],
    object: (deck, i, o) => [o.hints ? i.hint : ''],
};

/** Why it cannot be drawn, for who made it by choosing and typing. */
const wrongOf = (e) => (/needs "x" or "y"$/.test(e.message) ? 'Choose what goes across and up' : e.message.replace(/^figure: /, ''));

/** The element of one item, its layout already in it (`placed`). One that cannot be drawn says why. */
export function drawItem(deck, item, options = {}) {
    const b = boxOf(item), el = h('div.item', { dataset: { id: item.id, kind: item.kind }, class: item.kind === 'object' ? 'object' : '' });
    Object.assign(el.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px`, transform: item.rotate ? `rotate(${item.rotate}deg)` : '' });
    let kids;
    try { kids = DRAW[item.kind](deck, item, options); } catch (e) { kids = [h('div.wrong', null, wrongOf(e))]; }
    el.append(...kids.filter((k) => k !== null && k !== ''));
    if (item.kind === 'line') el.firstChild.innerHTML = lineSVG(deck, item);
    else if (item.kind === 'shape' || (item.kind === 'text' && (item.fill || item.line))) el.firstChild.innerHTML = shapeSVG(deck, item);
    return el;
}

/** What the slide has from its master and layout, below its own items. */
const behind = (deck, slide) => [...deck.master.items, ...(deck.layouts[slide.layout]?.items || []).filter((i) => !i.role)];

/** The colours and type of a deck on an element that holds a slide. */
export function dress(el, deck, slide) {
    const c = deck.master.colors, ground = color(deck, slide?.background) || c.ground;
    for (const k of ['ink', 'dim', 'accent', 'second', 'soft']) el.style.setProperty(`--${k}`, c[k]);
    el.style.setProperty('--ground', ground);
    el.style.setProperty('--line', isDark(ground) ? '#ffffff40' : '#00000030');
    el.style.fontFamily = deck.master.fonts.text;
    return el;
}

/**
 * A slide as an element. `number` is its place, from 1; `hints` shows what an
 * empty place is for, as the editor does.
 */
export function drawSlide(deck, slide, { number = null, hints = false } = {}) {
    installStyle();
    const el = dress(h('div.slide', { dataset: { slide: slide.id || '' } }), deck, slide), { master } = deck;
    for (const i of behind(deck, slide)) el.append(drawItem(deck, i));
    for (const i of slide.items) {
        const p = placed(deck, slide, i);
        if (hints || !isEmpty(p)) el.append(drawItem(deck, p, { hints }));
    }
    if (hints) for (const s of deck.layouts[slide.layout]?.items || []) if (s.kind === 'object' && !slide.items.some((i) => i.role === s.role)) el.append(drawItem(deck, s, { hints }));
    if (slide.layout !== 'Title') {
        if (master.footer) el.append(h('div.foot', { style: 'left: 80px' }, master.footer));
        if (master.number && number) el.append(h('div.foot', { style: 'right: 80px' }, String(number)));
    }
    return el;
}

/** The elements of a drawn item that its builds bring one after the other (deck.js, `partsOf`). */
export function partElements(el) {
    const prose = el.querySelector('.prose');
    if (!prose) return [...el.querySelectorAll('.code > div')];
    return [...prose.children].flatMap((c) => (c.tagName === 'UL' || c.tagName === 'OL' ? [...c.children] : [c]));
}
