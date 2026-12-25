// print.js — the document as a PDF that keeps for good: PDF/A with its headings,
// lists, tables, figures and reading order as tags, bookmarks, and links.
//
// bro lays the text out on the pages itself, from CSS for paper: `@page` with the
// margins, the head and the foot, notes as `float: footnote`, page numbers as
// `target-counter`. The window's pages (pages.js) follow the same rules on the
// same measures, so a line is on the same page in both. A figure that floats to
// the next page there does so here: it is shifted to room that is made for it
// where that page begins, and is still read where it stands.

import { h } from '/lib/kit/dom.js';
import { nodeAt, text, toHTML } from '/lib/prose/index.js';
import { headline } from './paper.js';

const MARK = '\uE000';         // stands in the markup where a page begins in a line of text, until there is room for a figure

const string = (s) => `"${s.replace(/["\\]/g, '\\$&').replace(/\n/g, '\\a ')}"`;

/** One part of a head or foot, as a page's margin says it. */
function contentOf(part) {
    const live = { page: 'counter(page)', pages: 'counter(pages)', chapter: 'string(chapter)' };
    return part.split(/(\{(?:page|pages|chapter)\})/).filter(Boolean).map((s) => live[s.slice(1, -1)] || string(s)).join(' ') || '""';
}

/** The boxes of a head (`top`) or foot (`bottom`): one part is in the middle, two are at the sides. */
function edgeOf(side, text, title) {
    // The tokens only paper can fill stay as they are.
    const parts = headline(text, { page: '{page}', pages: '{pages}', chapter: '{chapter}', title }), last = parts.length - 1;
    const at = last ? { left: parts[0], center: parts.slice(1, last).join(' '), right: parts[last] } : { center: parts[0] };
    return Object.keys(at).filter((k) => at[k]).map((k) => `@${side}-${k} { content: ${contentOf(at[k])}; font: 9pt/1.3 'Segoe UI', system-ui, sans-serif; color: #6e6e73; white-space: pre; }`).join('\n');
}

/** The style sheet of the paper. */
export function paperCss({ header, footer, firstPage, title, looks }, size) {
    const begins = Object.keys(looks).filter((name) => looks[name].page).map((name) => (/^Heading [1-6]$/.test(name) ? `#print h${name.at(-1)}:not([data-style])` : `#print [data-style=${string(name)}]`));
    const boxes = ['top', 'bottom'].flatMap((s) => ['left', 'center', 'right'].map((k) => `@${s}-${k} { content: none; }`)).join(' ');
    return `@media print {
@page { size: ${size.width}px ${size.height}px; margin: ${size.top}px ${size.right}px ${size.bottom}px ${size.left}px;
${edgeOf('top', header, title)}
${edgeOf('bottom', footer, title)}
@footnote { margin-top: 8px; border-top: 1px solid #d5d5da; padding-top: 6px; } }
${firstPage ? '' : `@page :first { ${boxes} }`}
body > :not(#print) { display: none !important; }
#print h1 { string-set: chapter content(); }
#print h1, #print h2, #print h3, #print h4, #print h5, #print h6 { bookmark-label: attr(data-number) content(); }
${begins.length ? `${begins.join(', ')} { break-before: page; }` : ''}
}`;
}

/** What is only white space of the markup would be lines of its own here. */
function tighten(root) {
    for (const el of [root, ...root.querySelectorAll('blockquote, ul, ol, li, table, thead, tbody, tr, td, th, figure')]) {
        for (const c of [...el.childNodes]) if (c.nodeType === 3 && !c.data.trim()) c.remove();
    }
}

/** A block with `MARK` in its text at `offset` from where its content starts, or as it is when that is not in a line of text. */
function marked(n, offset) {
    const [i, at] = n.childAt(offset), c = n.children[i], put = (...kids) => n.copy([...n.children.slice(0, i), ...kids, ...n.children.slice(i + 1)]);
    if (!c) return n;
    if (!n.isTextblock) return at === offset || !c.children.length ? n : put(marked(c, offset - at - 1));
    const sign = text(MARK, c.marks);
    return c.isText && offset > at ? put(c.cutText(0, offset - at), sign, c.cutText(offset - at, c.text.length)) : put(sign, c);
}

/** The element of the node that begins `offset` into a block, whose element is `el`. */
function elementIn(n, el, offset) {
    while (offset > 0) {
        const [i, at] = n.childAt(offset - 1);
        [n, el, offset] = [n.children[i], el.children[i], offset - 1 - at];
    }
    return el;
}

/** Shift the figures that float (pages.js) to the page after, and make room where its text begins. */
function float(blocks, doc, floats) {
    for (const f of floats) Object.assign(blocks[f.block].style, { position: 'relative', top: `${f.down}px`, marginBottom: `${-f.height}px` });
    for (const end of new Set(floats.map((f) => f.end))) {
        const el = blocks[end.block], range = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let words = range.nextNode();
        while (words && !words.data.includes(MARK)) words = range.nextNode();
        if (words) {
            const after = words.splitText(words.data.indexOf(MARK));
            after.data = after.data.slice(1);
            after.before(h('span.room', { style: `height: ${end.room}px` }));
        } else elementIn(doc.children[end.block], el, end.offset).before(h('div', { style: `height: ${end.room}px` }));
    }
}

/** The document as one element that `bro.pdf.print` lays out. It is only drawn on paper. */
export function printRoot(app) {
    const { ed, pages, settings } = app, { doc } = ed.session, root = h('div#print.prose', { lang: settings.language }), floats = pages.floats();
    const begins = new Map(floats.filter((f) => f.end.offset).map((f) => [f.end.block, f.end.offset]));
    const said = begins.size ? doc.copy(doc.children.map((c, i) => (begins.has(i) ? marked(c, begins.get(i) - 1) : c))) : doc;
    root.innerHTML = toHTML(said, { say: app.book().sayer({ paper: true, pageOf: (pos) => pages.pageOf(pos) }) });
    tighten(root);
    if (floats.length) float([...root.children], doc, floats);
    // What a formula is known by to who does not see it.
    for (const el of root.querySelectorAll('[data-latex] > math')) el.setAttribute('aria-label', el.parentNode.dataset.latex || el.getAttribute('alttext') || el.textContent);
    for (const el of root.querySelectorAll('p, h1, h2, h3, h4, h5, h6, figcaption')) if (!el.firstChild) el.append(document.createElement('br'));
    for (const el of root.querySelectorAll('div[data-latex]')) el.classList.add('prose-formula');
    for (const el of root.querySelectorAll('span[data-latex]')) el.classList.add('prose-math');
    for (const sup of root.querySelectorAll('sup[data-note]')) sup.replaceWith(h('span.fn', null, sup.dataset.note || ' '));
    for (const table of root.querySelectorAll('table')) rows(table);
    code(ed.view, root);
    // A page with nothing on it is one all the same.
    for (const el of root.querySelectorAll('[data-page-break]')) {
        const before = el.previousElementSibling;
        if (!before || before.hasAttribute('data-page-break')) el.append(h('div.nothing', null, '\u00a0'));
    }
    return root;
}

/** The first row that is a header is shown again on each page, and rows that a cell joins stay together. */
function rows(table) {
    const body = [...table.children].find((c) => c.tagName === 'TBODY'), list = [...body.children];
    list.forEach((row, y) => {
        const reach = Math.max(1, ...[...row.children].map((c) => c.rowSpan));
        for (let k = y; k < y + reach - 1 && k < list.length - 1; k++) list[k].style.breakAfter = 'avoid';
    });
    const cells = [...list[0].children];
    if (list.length < 2 || !cells.length || !cells.every((c) => c.tagName === 'TH' && c.rowSpan === 1)) return;
    const head = document.createElement('thead');
    body.before(head);
    head.append(list[0]);
}

/** Code blocks are canvases in the window; on paper they are their text, as high as there. */
function code(view, root) {
    const at = [];
    view.session.doc.walk((n, pos) => {
        if (n.type === 'code') at.push(pos);
        return !n.isTextblock;
    });
    [...root.querySelectorAll('pre')].forEach((el, i) => {
        const { height } = view.partAt(at[i]).dom.getBoundingClientRect();
        el.replaceWith(h('pre.code', { style: `height: ${height}px` }, nodeAt(view.session.doc, at[i]).textContent));
    });
}

/** How many pictures say nothing to who does not see them. */
export function unsaid(doc) {
    let n = 0;
    doc.walk((c) => {
        if ((c.type === 'figure' || c.type === 'image') && !c.attrs.alt && !c.attrs.source) n++;
        return true;
    });
    return n;
}

/** Print to `path`, or give the bytes. */
export function printPDF(app, path = null) {
    app.pages.settle();
    const { title, author, language } = app.settings, root = printRoot(app), sheet = h('style', null, paperCss(app.settings, app.pages.size));
    document.head.append(sheet);
    document.body.append(root);
    try {
        return bro.pdf.print(document, { archive: true, title: title || app.name, language, creator: 'Write', ...(author ? { author } : {}), ...(path ? { path } : {}) });
    } finally {
        root.remove();
        sheet.remove();
    }
}
