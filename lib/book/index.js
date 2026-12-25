// lib/book — a chapter set as a book: see README.md.
import { h } from '/lib/kit/dom.js';
import { breakLines } from './lines.js';
import { reach } from './outline.js';
import { DEARER, makePages } from './pages.js';
import { createMeasure } from './words.js';

export { breakLines, createMeasure, makePages, reach };

const round = (v) => Math.round(v * 1000) / 1000;

/** The style every book has; its own type is the caller's `css`. */
const base = ({ page, lead, noteLead }) => `
@page { size: ${page.width}px ${page.height}px; margin: 0; }
.bk-page { position: relative; width: ${page.width}px; height: ${page.height}px; break-after: page; overflow: hidden; }
.bk-page:last-child { break-after: auto; }
.bk-page p, .bk-page h1, .bk-page h2, .bk-page h3, .bk-page h4 { margin: 0; padding: 0; }
.bk-text, .bk-notes, .bk-head, .bk-foot { position: absolute; }
.bk-text > *, .bk-notes > * { position: absolute; left: 0; width: 100%; }
.text { font-kerning: normal; line-height: ${lead}px; }
.note { font-kerning: normal; line-height: ${noteLead}px; }
.bk-line { display: block; white-space: pre; }
.bk-text .bk-line { height: ${lead}px; }
.bk-notes .bk-line { height: ${noteLead}px; }
.bk-set { display: inline-block; width: max-content; transform-origin: 0 0; }
.it { font-style: italic; }
.it .it { font-style: normal; }
.sc { font-feature-settings: 'smcp'; letter-spacing: 0.04em; }
.call { font-size: 0.62em; font-style: normal; font-variant-numeric: lining-nums; line-height: 0; vertical-align: 0.52em; margin-left: 0.08em; }
.num { font-variant-numeric: lining-nums; }
.bk-rule { height: 0; border-top: 0.6px solid currentColor; width: 18% !important; }
.bk-folio { text-align: center; }
`;

/**
 * Sets a chapter. All lengths are CSS px. Returns { element, pages, report, print(options) }; `element` is in the
 * document, a page after another.
 */
export function setBook({ page, rows, lead, noteLead, noteRoom = lead * 0.6, first = 1, indent = lead, css = '', blocks, head = null, lang = 'en', divide = {}, hyphen = 60, lines: prices = {}, sheet = {}, host = document.body }) {
    const style = h('style'), element = h('div.bk'), measureWide = page.width - page.inside - page.outside; style.textContent = base({ page, lead, noteLead }) + css;
    element.lang = lang; element.append(style); host.append(element);
    const measure = createMeasure(element, { lang, divide, cost: hyphen }); let count = 0; const number = () => ++count;

    // What each block is, its notes set and its text cut in pieces.
    const set = blocks.map((b, i) => {
        if (b.p === undefined) return b;
        const after = blocks[i - 1], begins = b.first ?? (!after || after.p === undefined), { pieces, notes, space } = measure.pieces(b.p, { number });
        const own = notes.map((n) => { const m = measure.pieces(n.source, { role: 'note', number, before: `${n.number}\u2002` }), ways = breakLines(m.pieces, { ...prices, widthAt: () => ({ x: 0, w: measureWide }), space: m.space }); return { ...n, pieces: m.pieces, space: m.space, lines: ways.get(ways.ideal).lines }; });
        const beside = b.beside && { from: 0, side: 'right', gap: lead * 0.7, ...b.beside }; if (beside) beside.into = beside.into ?? reach(beside.outline ?? [[0, 0], [beside.width, 0], [beside.width, beside.rows * lead], [0, beside.rows * lead]], { side: beside.side, width: beside.width, rows: beside.rows, lead, gap: beside.gap });
        return { ...b, begins, pieces, space, notes: own, beside };
    });
    const shaped = new Map();
    const paged = set.map((b, i) => {
        if (!b.pieces) return { rows: b.rows, drop: b.drop ?? 0, keep: b.keep ?? false };
        // The figure beside it: its own, or one from a paragraph before.
        const figure = b.beside ?? set.slice(0, i).reverse().find((q) => q.beside)?.beside;
        return {
            ...(b.beside ? { figure: { rows: b.beside.rows, from: b.beside.from } } : {}),
            ways(at) {
                const key = `${i} ${at}`; if (shaped.has(key)) return shaped.get(key);
                const from = b.beside ? -b.beside.from : at ?? Infinity, widthAt = (line) => {
                    const into = figure && from !== Infinity ? figure.into[line + from] ?? 0 : 0, left = b.initial && line < b.initial.rows ? b.initial.width + (b.initial.gap?.[line] ?? b.initial.gap ?? lead * 0.4) : 0;
                    return figure?.side === 'left' ? { x: Math.max(into, left), w: measureWide - Math.max(into, left) } : { x: left, w: measureWide - left - into };
                };
                const ways = breakLines(b.pieces, { ...prices, ...b.lines, widthAt, space: b.space, indent: b.begins ? 0 : indent });
                for (const way of ways.values()) way.notes = way.lines.map((l) => b.notes.reduce((s, n) => s + (n.piece >= l.from && n.piece < l.to ? n.lines.length * noteLead : 0), 0));
                shaped.set(key, ways); return ways;
            },
            way(at, n) { return this.ways(at).get(n); },
        };
    });
    const { pages, cost } = makePages(paged, { ...sheet, rows, lead, rule: noteRoom, first });

    // Drawn: every line in its row, then each made as wide as its place by what it really measures.
    const fit = [], lineOf = (b, l) => {
        // What is alike and side by side is one run, spaces and all, so that it is kerned as one.
        const runs = [], put = (cls, text) => { if (runs.length && runs.at(-1).cls === cls) runs.at(-1).text += text; else runs.push({ cls, text }); };
        for (let i = l.from; i < l.to; i++) { const { parts, space } = b.pieces[i], next = b.pieces[i + 1]?.parts[0].cls, z = parts.at(-1).cls; for (const q of parts) put(q.cls, q.text); if (space && i < l.to - 1) put(z === next && z !== 'call' ? z : '', ' '); if (l.hyphen && i === l.to - 1) put(z, '-'); }
        const el = h('span.bk-set', null, runs.map(({ cls, text }) => (cls ? h('span', { class: cls }, text) : text))); fit.push({ el, l, words: b.pieces.slice(l.from, l.to).map((p) => p.text + (p.space ? ' ' : '')).join('') + (l.hyphen ? '-' : '') }); return h('span.bk-line', { style: `padding-left: ${round(Math.max(0, l.x))}px; margin-left: ${round(Math.min(0, l.x))}px` }, el);
    };
    const base0 = baselineOf(element, 'text'), base1 = baselineOf(element, 'note'); let beside = null;
    for (const p of pages) {
        const left = p.left ? page.outside : page.inside, column = h('div.bk-text.text', { style: `left: ${left}px; top: ${page.top}px; width: ${measureWide}px; height: ${p.rows * lead}px` }), called = [];
        for (const part of p.parts) {
            const b = set[part.block], top = part.row * lead;
            if (!b.pieces) { const el = typeof b.element === 'function' ? b.element() : b.element ?? h('div'); el.style.top = `${round((part.row - (b.rows - part.rows)) * lead)}px`; el.style.height = `${b.rows * lead}px`; column.append(el); beside = null; continue; }
            const at = b.beside ? null : beside && beside.left > 0 ? beside.done : null, way = paged[part.block].way(at, part.count), rowsHere = way.lines.slice(part.from, part.to), el = h('p', { style: `top: ${round(top)}px` });
            if (b.initial && part.from === 0) { const letter = b.initial.element(); letter.style.cssText += `;position:absolute;left:${b.initial.x ?? 0}px;top:${b.initial.y ?? 0}px`; el.append(letter); }
            el.append(...rowsHere.map((l) => lineOf(b, l))); column.append(el);
            if (b.beside && part.from <= b.beside.from && b.beside.from < part.to) { const f = b.beside.element(); f.style.cssText += `;position:absolute;top:${round(top + (b.beside.from - part.from) * lead)}px;left:${b.beside.side === 'left' ? 0 : measureWide - b.beside.width}px;width:${b.beside.width}px;height:${b.beside.rows * lead}px`; column.append(f); }
            if (part.to === part.count) { if (b.beside) beside = { done: part.count - b.beside.from, left: b.beside.rows - (part.count - b.beside.from) }; else if (at !== null) beside = { done: at + part.count, left: beside.left - part.count }; }
            for (const n of b.notes) if (rowsHere.some((l) => n.piece >= l.from && n.piece < l.to)) called.push(n);
        }
        const sheetEl = h(`section.bk-page.${p.left ? 'left' : 'right'}`, { 'data-page': p.number }, column);
        if (called.length) {
            const high = called.reduce((s, n) => s + n.lines.length * noteLead, 0), top = p.rows * lead - high - (lead - base0) + (noteLead - base1), notes = h('div.bk-notes.note', { style: `left: ${left}px; top: ${round(page.top + top)}px; width: ${measureWide}px; height: ${high}px` }); let y = 0;
            notes.append(h('div.bk-rule', { style: `top: ${round(-noteRoom * 0.45)}px` })); for (const n of called) { notes.append(h('p', { style: `top: ${y}px`, role: 'note' }, n.lines.map((l) => lineOf(n, l)))); y += n.lines.length * noteLead; } sheetEl.append(notes);
        }
        const more = head?.({ number: p.number, left: p.left, first: p.number === first, rows: p.rows, x: left, width: measureWide }); if (more) sheetEl.append(...[more].flat());
        element.append(sheetEl); p.notes = called.map((n) => n.number);
    }
    for (const f of fit) f.wide = f.el.offsetWidth && f.el.getBoundingClientRect().width;
    const lines = fit.map(({ el, l, wide, words }) => {
        const gaps = (el.textContent.match(/ /g) ?? []).length, k = l.natural && l.r >= 0 ? 1 : l.scale, by = l.natural && l.r >= 0 || !gaps ? 0 : (l.w / k - wide) / gaps;
        if (by) el.style.wordSpacing = `${round(by)}px`; if (k !== 1) el.style.transform = `scaleX(${k.toFixed(5)})`;
        return { words, by, r: l.r, scale: k, hyphen: l.hyphen, last: l.last };
    });
    const report = { cost: Math.round(cost), broken: cost >= DEARER, pages: pages.map((p) => ({ number: p.number, rows: p.rows, short: p.short, notes: p.notes })), lines, divided: lines.filter((l) => l.hyphen).map((l) => l.words.split(' ').at(-1)), loosest: [...lines].filter((l) => !l.last).sort((a, b) => b.r - a.r).slice(0, 5), tightest: [...lines].sort((a, b) => a.r - b.r).slice(0, 5) };
    return { element, pages, report, print: (options = {}) => bro.pdf.print(element, { language: lang, ...options }) };
}

/** How far down a line of a role its letters stand. */
function baselineOf(element, role) {
    const mark = h('span', { style: 'display:inline-block;width:1px;height:0' }), line = h(`div.${role}`, { style: 'position:absolute;visibility:hidden' }, h('span.bk-line', null, 'x', mark)); element.append(line);
    const y = mark.getBoundingClientRect().bottom - line.getBoundingClientRect().top; line.remove(); return y;
}
