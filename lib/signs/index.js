// index.js — signs put into a page.
//
//   import { sign, signs } from '/lib/signs/index.js';
//   button.append(sign('undo'));                          // an <svg>, 24 px, sharp at the page's own density
//   button.append(sign('bookmark', { size: 16, on: true, say: 'Kept' }));
//   signs(document.body);                                 // fills every <i data-sign="undo" data-size="16"> that is empty, and those that change
//
// A sign takes the colour of the text about it, and its drop of ink the colour `--drop`, if there is one:
//   .chosen { --drop: #c8452f }
// Up to 19 px it is the small drawing, from there on the big one. `on` fills a sign that can be marked (heart, star, bookmark).
// `say` is what a screen reader says of it; without it the sign is an ornament beside words, and nothing is said.
// Signs that point along a line of text turn round where the page is written from right to left.
import { createHand } from '/lib/signs/hand.js';
import { SIGNS } from '/lib/signs/hundred.js';

const NS = 'http://www.w3.org/2000/svg', hand = createHand(), made = new Map();
const TURNS = new Set(['back', 'forward', 'undo', 'redo', 'send', 'outside', 'list', 'sidebar', 'leave', 'next', 'previous']);

/** A sign's two paths at a size: { line, ink }, in CSS px. */
export function drawn(name, { size = 24, density = globalThis.devicePixelRatio || 1, on = false, turned = false } = {}) {
    const of = Object.hasOwn(SIGNS, name) ? SIGNS[name] : null; if (!of) throw new Error(`no sign is called '${name}': ${Object.keys(SIGNS).join(', ')}`);
    const key = [name, size, density, on, turned].join(); if (!made.has(key)) { const small = size < 20, d = small ? of.small : of.big; made.set(key, hand.draw(d, { box: small ? 16 : 24, size, density, on: on && !!of.marks, flip: !!d.flip !== (turned && TURNS.has(name)) })); }
    return made.get(key);
}

export function sign(name, { size = 24, on = false, say = null, turned = globalThis.document?.documentElement?.dir === 'rtl', density } = {}) {
    const o = drawn(name, { size, on, turned, density }), svg = document.createElementNS(NS, 'svg'); for (const [k, v] of Object.entries({ viewBox: `0 0 ${size} ${size}`, width: size, height: size, class: 'sign', 'data-of': name, ...(say ? { role: 'img', 'aria-label': say } : { 'aria-hidden': 'true' }) })) svg.setAttribute(k, v);
    for (const [d, fill] of [[o.line, 'currentColor'], [o.ink, 'var(--drop, currentColor)']]) if (d) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.style.fill = fill; svg.append(p); }
    return svg;
}

/** Fills the `data-sign` elements in `root`; called again, it draws anew those whose sign, size or mark has changed. */
export function signs(root = document.body) {
    for (const e of root.querySelectorAll('[data-sign]')) {
        const { sign: name, size = '24', say = '' } = e.dataset, on = e.hasAttribute('data-on'), was = [name, size, on, say].join(); if (e.dataset.drawn === was) continue;
        e.replaceChildren(sign(name, { size: +size, on, say: say || null })); e.dataset.drawn = was;
    }
}
export { SIGNS };
