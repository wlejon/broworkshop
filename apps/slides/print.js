// print.js — the slides as a PDF, a page each, with all their builds done. Text
// is text in it, and charts and diagrams are lines and not pictures.

import { h } from '/lib/kit/dom.js';
import { H, W, drawSlide } from '/lib/deck/index.js';

/** The PDF's bytes. Slides that are left out are not in it. */
export function printPDF(deck, title = '') {
    const root = h('div#print');
    deck.slides.forEach((s, i) => { if (!s.hidden) root.append(drawSlide(deck, s, { number: i + 1 })); });
    document.body.append(root);
    try {
        return bro.pdf.print(root, { size: { width: W, height: H }, margins: 0, title: deck.title || title, ...(deck.author ? { author: deck.author } : {}), creator: 'Slides' });
    } finally { root.remove(); }
}
