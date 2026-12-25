// lib/report/page.js — a report as a lib/prose document, and from it the page,
// the HTML file and the PDF.

import { PROSE_CSS, mark, node, text, toHTML } from '/lib/prose/index.js';
import { toCanvas } from '/lib/figure/output.js';

export const REPORT_CSS = `
.report { white-space: normal; background: #ffffff; max-width: 672px; box-sizing: content-box; }
.report figure, .report table { break-inside: avoid; }
.report figure > .figure, .report figure > canvas { margin: 0 auto; text-align: start; }
.report td, .report th { font-size: 0.88em; }
.report [data-style="Asked"] { color: var(--prose-dim); font-style: italic; margin-bottom: 0.4em; }
.report [data-style="Caution"] { border-inline-start: 3px solid #c77700; padding-inline-start: 0.7em; font-size: 0.92em; }
.report [data-style="Refused"] { border-inline-start: 3px solid var(--prose-delete); padding-inline-start: 0.7em; font-size: 0.92em; color: var(--prose-delete); }
.report [data-style="Small"] { font-size: 0.88em; color: var(--prose-dim); }
`;

const styled = (style, ...children) => node('paragraph', { style }, ...children);
const h = (level, words) => node('heading', { level }, words);
const strong = (s) => text(s, [mark('strong')]), struck = (s) => text(s, [mark('strike')]);
const bullets = (items) => node('list', { kind: 'bullet' }, items.map((i) => node('item', null, i)));

/** A table of the document: names to the left, numbers to the right. */
export function tableNode({ columns, rows }) {
    const right = columns.map((_, j) => rows.every((r) => /^[\s$\u20ac\u00a3\u2212\d]/.test(String(r[j])))), cell = (s, j, header) => node('cell', { header }, node('paragraph', { align: right[j] ? 'right' : null }, String(s)));
    return node('table', null, node('row', null, columns.map((c, j) => cell(c, j, true))), rows.map((r) => node('row', null, r.map((v, j) => cell(v, j, false)))));
}

/**
 * The whole report as a document. `src(finding)` gives a figure's picture;
 * without it the figures are places to put them in.
 */
export function documentOf(report, { src = () => '' } = {}) {
    const { options: o, findings, claims } = report, out = [styled('Title', o.title || 'Report')];
    if (o.subtitle) out.push(styled('Subtitle', o.subtitle));
    const by = [o.author, o.date instanceof Date ? o.date.toISOString().slice(0, 10) : o.date].filter(Boolean).join(', ');
    if (by) out.push(styled('Small', by));
    for (const p of report.intro) out.push(node('paragraph', null, p));

    out.push(h(1, 'In short'));
    out.push(bullets(claims.length ? claims.map((c) => {
        const bad = c.faults.filter((f) => f.severity === 'error');
        return bad.length ? [node('paragraph', null, struck(c.text)), ...bad.map((f) => styled('Refused', `Not carried by the numbers. ${f.what}`))] : [node('paragraph', null, c.text)];
    }) : findings.map((f) => [node('paragraph', null, `${f.headline}.`)])));

    findings.forEach((f, i) => {
        out.push(h(1, f.headline), styled('Asked', f.question), node('paragraph', null, f.sentence));
        const { width, height } = f.figure.prepared.size;
        out.push(node('figure', { src: src(f), alt: f.sentence, width, height }, strong(`Figure ${i + 1}. `), f.caption));
        for (const c of f.cautions) if (c.severity !== 'note') out.push(styled('Caution', c.text));
        out.push(tableNode(f.table));
    });

    out.push(h(1, 'The data'));
    for (const p of report.about) out.push(node('paragraph', null, p));
    out.push(node('paragraph', null, report.dataWords));
    out.push(h(1, 'How it was worked out'));
    out.push(bullets([...report.methodWords, ...findings.map((f) => [strong(`${f.headline}. `), [...f.method, ...f.cautions.filter((c) => c.severity === 'note').map((c) => c.text)].join(' ')])].map((p) => [node('paragraph', null, p)])));
    return node('doc', null, out);
}

/** The document as an article whose figures `draw(finding)` gives. */
function article(report, draw) {
    const el = document.createElement('article');
    el.className = 'prose report';
    el.innerHTML = toHTML(report.document());
    const pictures = el.querySelectorAll('figure > img');
    report.findings.forEach((f, i) => pictures[i].replaceWith(draw(f)));
    return el;
}

function install() {
    if (document.getElementById('report-style')) return;
    const s = document.createElement('style');
    s.id = 'report-style'; s.textContent = PROSE_CSS + REPORT_CSS;
    document.head.append(s);
}

/** The report on the page, its figures live. */
export function elementOf(report) {
    install();
    return article(report, (f) => f.figure.element);
}

const picture = (f) => f.figure.canvas(2).toDataURL('image/png');

/** One HTML file with its pictures in it. */
export function htmlOf(report) {
    return toHTML(report.document({ src: picture }), { page: true, title: report.options.title || 'Report', css: `${PROSE_CSS}${REPORT_CSS}body { margin: 0; } .page { padding: 40px 20px; }` })
        .replace('<body>', '<body>\n<article class="prose report page" style="margin: 0 auto">').replace('</body>', '</article>\n</body>');
}

/** PDF bytes, or the path written to. Lines and letters of the figures stay vectors. */
export function pdfOf(report, { path, size = 'A4', margins = '16mm', dpi = 300 } = {}) {
    install();
    const el = article(report, (f) => {
        const { width, height } = f.figure.drawn, c = toCanvas(f.figure.drawn, 1, '#ffffff', dpi / 96);
        c.style.cssText = `display:block;width:${width}px;height:${height}px;`;
        return c;
    }), foot = document.createElement('style');
    foot.textContent = '@page { @bottom-center { content: counter(page) " / " counter(pages); font: 9pt system-ui, sans-serif; color: #6e6e73; } }';
    el.style.cssText = 'position:absolute;left:-10000px;top:0;width:672px;';
    document.head.append(foot);
    document.body.append(el);
    const { options: o } = report;
    try {
        return bro.pdf.print(el, { size, margins, dpi, title: o.title || 'Report', ...(o.author ? { author: o.author } : {}), ...(o.date instanceof Date ? { date: o.date } : {}), ...(path ? { path } : {}) });
    } finally { el.remove(); foot.remove(); }
}
