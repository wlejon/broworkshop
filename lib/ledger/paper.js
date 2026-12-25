// lib/ledger/paper.js: reports on the page and as PDF, with their figures.

import { toCanvas } from '/lib/figure/output.js';
import { figureOf } from './figures.js';
import { pageElement, printed } from './page.js';
import { escape } from './xml.js';

/** A report's table and notes as HTML; `figure` says whether there is a place for one. */
function reportHtml(r, figure) {
    const cells = (row) => r.columns.map((_, i) => `<td class="n">${escape(r.say(row.values[i]))}</td>`).join(''), small = r.columns.length > 5 ? ' style="font-size:10.5px"' : '';
    return `<h1>${escape(r.title)}</h1><p class="dim">${escape(r.period[0].toUpperCase() + r.period.slice(1))}, in ${escape(r.currency)}</p>${figure ? '<figure></figure>' : ''}
<table${small}><thead><tr><th></th>${r.columns.map((c) => `<th class="n">${escape(c.label)}</th>`).join('')}</tr></thead><tbody>
${r.rows.map((row) => `<tr class="${row.kind === 'total' ? 'total' : row.kind === 'root' ? 'head' : ''}"><td style="padding-left:${row.depth * 14}px">${escape(row.label)}</td>${cells(row)}</tr>`).join('\n')}
</tbody></table>${r.notes.map((n) => `<p class="small dim" style="margin-top:8px">${escape(n)}</p>`).join('')}`;
}

/** The report on the page, its figure live. */
export function reportElement(report) {
    const fig = figureOf(report, { under: true }), el = pageElement(reportHtml(report, !!fig));
    if (fig) el.querySelector('figure').append(fig.element);
    return el;
}

/** Reports in one PDF, each on a page of its own; `more` are lib/figure figures or elements after them. Bytes, or with `path` the file. */
export function reportPdf(reports, { path, title, figures = true, more = [], dpi = 300, ...options } = {}) {
    const el = pageElement(''), draw = (fig, name) => { const { width, height } = fig.drawn, c = toCanvas(fig.drawn, 1, '#ffffff', dpi / 96); c.style.cssText = `display:block;width:${width}px;height:${height}px;`; c.setAttribute('aria-label', fig.spec.title || name || 'Figure'); return c; };
    reports.forEach((r, i) => {
        const fig = figures ? figureOf(r, { under: true }) : null, s = document.createElement('section');
        s.innerHTML = reportHtml(r, !!fig);
        if (i) s.style.breakBefore = 'page';
        if (fig) s.querySelector('figure').append(draw(fig, r.title));
        el.append(s);
    });
    for (const m of more) { const f = document.createElement('figure'); f.append(m.drawn ? draw(m) : m); el.append(f); }
    const book = reports[0] && reports[0].book, name = title || (reports.length === 1 ? `${reports[0].title}, ${reports[0].period}` : `${(book && book.title) || 'Book'}: reports`);
    return printed(el, { ...options, path, title: name, author: book && book.owner ? book.owner.name : undefined });
}
