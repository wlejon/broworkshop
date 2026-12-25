// export.js: a notebook as an article, and from it one HTML file or a PDF. What is
// there is what the page shows now: the values the sliders have, code that is not
// folded away, results with their checks.

import { h } from '/lib/kit/dom.js';
import { escape } from '/lib/prose/html.js';
import { readNotebook, readSliders, titleOf, writeNotebook } from './cells.js';
import { CONTENT_CSS } from './look.js';
import { draw, numberText, sourceElement } from './pieces.js';

/** The sliders of a cell as they are set, in words. */
export function settingsOf(cell) {
    let list;
    try { list = readSliders(cell.source); } catch { return []; }
    return list.map((s) => ({ label: s.label || s.name, value: s.type === 'switch' ? (s.value ? 'yes' : 'no') : s.type === 'choice' ? s.value : `${numberText(s.value)}${s.unit ? (s.unit === '\u00b0' || s.unit === '%' ? s.unit : ` ${s.unit}`) : ''}` }));
}

/** The cells as an <article>; `to` as in `draw` (pieces.js). */
export function articleOf(nb, to) {
    const el = h('article.notebook');
    for (const cell of nb.cells) {
        const s = nb.of(cell), box = h(`section.cell.${cell.kind}`, { style: 'margin: 0 0 16px' }), result = h('div.result');
        if (cell.kind === 'js' && !cell.folded && cell.source.trim()) box.append(sourceElement('js', cell.source));
        if (cell.kind === 'slider') result.append(...settingsOf(cell).map((v) => h('div.set', null, h('span.dim', null, v.label), h('b', null, v.value))));
        else for (const p of s.outputs) result.append(draw(p, to));
        if (s.state === 'error' && cell.source.trim()) result.append(h('div.why', null, s.why));
        if (box.firstChild && result.firstChild) result.style.marginTop = '8px';
        if (result.firstChild) box.append(result);
        if (box.firstChild) el.append(box);
    }
    return el;
}

const TYPES = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', gif: 'gif', webp: 'webp', bmp: 'bmp', svg: 'svg+xml', avif: 'avif' };
/** Pictures that are files beside the notebook, put into the page itself. */
function embed(el) {
    const fs = require('fs');
    for (const img of el.querySelectorAll('img')) {
        const src = img.getAttribute('src') || '', type = TYPES[src.split('.').pop().toLowerCase()];
        if (/^(data|https?):/i.test(src) || !type) continue;
        try { img.setAttribute('src', `data:image/${type};base64,${fs.readFileSync(src).toString('base64')}`); } catch { /* it stays as a name */ }
    }
}

const KEPT = /<script type="application\/json" id="notebook-source">([\s\S]*?)<\/script>/;

/** One HTML file that needs nothing else. The notebook itself is in it, and `fromPage` finds it. */
export function htmlOf(nb) {
    const el = articleOf(nb, 'file'), title = titleOf(nb) || 'Notebook', kept = JSON.stringify(writeNotebook(nb)).replace(/</g, '\\u003c');
    embed(el);
    return `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width">\n<title>${escape(title)}</title>\n<style>${CONTENT_CSS}body { margin: 0; padding: 40px 20px; background: #fff; }\n.notebook { margin: 0 auto; }\n</style>\n`
        + `<script type="application/json" id="notebook-source">${kept}</script>\n</head>\n<body>\n${el.outerHTML}\n</body>\n</html>\n`;
}
/** The notebook in a page that `htmlOf` made, or null. */
export function fromPage(html) {
    const m = KEPT.exec(html);
    if (!m) return null;
    try { return readNotebook(JSON.parse(m[1])); } catch { return null; }
}

/** PDF bytes. Formulas, lines and letters stay vectors. */
export function pdfOf(nb, { size = 'A4' } = {}) {
    const el = articleOf(nb, 'print'), style = h('style');
    style.textContent = `${CONTENT_CSS}@page { @bottom-center { content: counter(page) " / " counter(pages); font: 9pt system-ui, sans-serif; color: #6e6e73; } }`;
    el.style.cssText = 'position:absolute;left:-10000px;top:0;width:672px;max-width:none;background:#fff;';
    document.head.append(style);
    document.body.append(el);
    try { return bro.pdf.print(el, { size, margins: '16mm', dpi: 300, title: titleOf(nb) || 'Notebook', creator: 'Notebook' }); } finally { el.remove(); style.remove(); }
}
