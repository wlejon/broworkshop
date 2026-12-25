// report.js: an answer's map in a file, and a report: each question with its map, before and
// after a change, its reasons and what is unsure.

import { h } from '/lib/kit/dom.js';
import { capital } from '/lib/place/words.js';
import { titleOf } from './changes.js';
import { changeLayers } from './looks.js';

const fs = require('fs');
const WIDE = 180;           // millimetres of a page between its margins
const CSS = `.place-report { width: ${WIDE}mm; background: #fff; color: #23201c; font: 10pt/1.45 system-ui, "Segoe UI", sans-serif; }
.place-report h1 { font-size: 20pt; margin: 0 0 1mm; } .place-report h2 { font-size: 13pt; margin: 7mm 0 1mm; } .place-report h3 { font-size: 10pt; margin: 3mm 0 1mm; }
.place-report p { margin: 0 0 1.5mm; } .place-report .quiet { color: #6d655b; } .place-report ul { margin: 0; padding-left: 5mm; } .place-report li { margin: 0 0 0.6mm; }
.place-report .maps { display: flex; gap: 4mm; margin: 2mm 0 3mm; } .place-report .maps figure { margin: 0; } .place-report figcaption { font-weight: 600; margin-bottom: 1mm; }
.place-report table { border-collapse: collapse; margin: 1mm 0 3mm; } .place-report td, .place-report th { text-align: left; padding: 0.8mm 6mm 0.8mm 0; border-bottom: 0.2mm solid #d8d1c5; font-weight: 400; } .place-report th { color: #6d655b; }`;

/** The map of what was asked, as bro.geo.map: of the place now, or `before` its changes. */
export function mapOf(desk, asked, { before = false, ...options } = {}) {
    const here = before ? desk.before : desk.here, { surface } = here, answer = asked && (before ? asked.was : asked.answer), drawing = answer ? answer.drawing(asked.hearing.draw) : { title: here.name || 'The place', under: [], layers: [] };
    const height = Math.round(Math.max(480, Math.min(900, 960 * surface.high / surface.wide + 90)));
    return here.map({ height, ...drawing, layers: [...drawing.layers, ...(before ? [] : changeLayers(desk.changes))], ...options });
}
function drawn(map, k = 2) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(map.width * k);
    canvas.height = Math.round(map.height * k);
    const ctx = canvas.getContext('2d');
    ctx.scale(k, k);
    map.draw(ctx);
    return canvas;
}

/** Writes the map of what was asked: .svg, .pdf or .png. */
export function saveMap(desk, asked, file, options) {
    const map = mapOf(desk, asked, options);
    if (/\.png$/i.test(file)) {
        const canvas = drawn(map), { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
        fs.writeFileSync(file, bro.image.encodePng(data, canvas.width, canvas.height, 4));
    } else map.save(file);
    return file;
}

// One question on the page. `figure(map, millimetres)` gives the element of a map.
function part(desk, { asked, difference }, figure) {
    const { said, hearing, answer, was, numbers } = asked, unsure = [...hearing.notes, ...answer.assumed], compared = was && numbers.some((e) => e.was !== undefined);
    const maps = was ? [['Before', true], ['With the change', false]] : [['', false]], wide = was ? (WIDE - 4) / 2 : WIDE;
    return h('section', null,
        h('h2', null, capital(said || answer.drawing(hearing.draw).title)), answer.sentences.map((s) => h('p', null, s)), difference && h('p', null, h('b', null, difference)),
        h('div.maps', null, maps.map(([words, before]) => h('figure', null, words && h('figcaption', null, words), figure(mapOf(desk, asked, { before }), wide)))),
        compared && h('table', null, h('tr', null, ['', 'Before', 'With the change'].map((w) => h('th', null, w))), numbers.map((e) => h('tr', null, h('td', null, e.title), h('td', null, e.was === undefined ? '' : e.say(e.was)), h('td', null, e.say(e.value))))),
        unsure.length > 0 && [h('h3', null, 'What is unsure'), h('ul', null, unsure.map((s) => h('li', null, s)))]);
}
function pageOf(desk, list, figure) {
    const { here, changes } = desk, date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    return h('article.place-report', null,
        h('h1', null, here.name || 'A place'), h('p.quiet', null, [date, `${here.buildings.length.toLocaleString('en-US')} buildings`, `about ${here.homeCount.toLocaleString('en-US')} homes`, here.source].filter(Boolean).join('  ·  ')),
        changes.length > 0 && [h('h3', null, 'What is changed'), h('ul', null, changes.map((c) => h('li', null, titleOf(c))))],
        list.map((e) => part(desk, e, figure)));
}

/** Writes a report of what was asked, [{ asked, difference }], as .pdf or .html. */
export function saveReport(desk, list, file) {
    if (!list.length) throw new Error('ask something first: the report is of the answers');
    const title = desk.here.name || 'A place';
    if (/\.html?$/i.test(file)) {
        // The maps go in as SVG, so that they stay sharp and can be searched.
        const maps = [], page = pageOf(desk, list, (map, wide) => { maps.push(`<div style="width:${wide}mm">${map.svg().replace(/<svg /, '<svg style="width:100%;height:auto" ')}</div>`); return h('i', null, `map-${maps.length - 1}-here`); });
        const body = page.outerHTML.replace(/<i>map-(\d+)-here<\/i>/g, (_, i) => maps[Number(i)]);
        fs.writeFileSync(file, `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>${title.replace(/[&<]/g, (c) => (c === '&' ? '&amp;' : '&lt;'))}</title><style>body { margin: 12mm auto; width: ${WIDE}mm; }\n${CSS}</style></head><body>${body}</body></html>\n`);
        return file;
    }
    if (!/\.pdf$/i.test(file)) throw new Error('a report is saved as .pdf or .html');
    const style = h('style', null, CSS), page = pageOf(desk, list, (map, wide) => {
        const canvas = drawn(map, wide > 100 ? 2 : 1.5);
        canvas.style.cssText = `display:block;width:${wide}mm;height:${wide * map.height / map.width}mm;`;
        return canvas;
    });
    page.style.cssText = 'position:fixed;left:-20000px;top:0;';
    document.head.append(style);
    document.body.append(page);
    try {
        bro.pdf.print(page, { path: file, size: 'A4', margins: '15mm', dpi: 220, title });
    } finally {
        page.remove();
        style.remove();
    }
    return file;
}
