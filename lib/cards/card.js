// card.js — playing cards one can play with: the corner that is read in a fanned hand, a court with two ends, a back that tells nothing, and sheets for a printer.
//
//   import { createCards } from '/lib/cards/card.js';
//   const cards = createCards({ paper: '#f7f0e1', ink: { spades: '#1d2433', hearts: '#d5392b', ... } });
//   cards.face({ rank: '7', suit: 'hearts', inner })            // an <svg> of 630 by 880, a tenth of a millimetre each; `inner` is what is on it besides its corners
//   cards.court({ top, bottom, grounds: ['#8fb7bd', '#22344f'], wave: 14 })   // the inside of a court card: two drawings about their own middle, one of them the other way up
//   cards.back({ ground, inner })                               // `inner` half a pattern; the other half is it turned, so no back has a right way up
//   tells(await cards.canvas(back), { drift: 0.6 })             // what of a back could mark a card: { turned, cut }, 0 if nothing
//   cards.sheet([svg, ...], { bleed: 3 })                       // nine to an A4 page, their grounds over the edge, with marks to cut by
//
// A hand is held fanned, so only a strip a finger wide of each card is seen: the corner stands in that strip, both rank and suit, no wider than it, and the picture leaves it alone.
import { cut } from '/lib/draw/cut.js';
import { pip } from '/lib/cards/pips.js';
import { rank } from '/lib/cards/ranks.js';

export const W = 630, H = 880, RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'], SUITS = ['spades', 'hearts', 'clubs', 'diamonds'];
const RED = '#d5392b', INK = '#1d2433';

export function createCards({ paper = '#f7f0e1', ink = { spades: INK, clubs: INK, hearts: RED, diamonds: RED }, corner = 31, strip: wide = 104, panel = { x: 102, y: 56, r: 14 } } = {}) {
    const index = (r, suit) => { const x = wide / 2 + 1; return `<g>${rank(r, { x, y: 34, fill: ink[suit] })}${pip(suit, { x, y: 172, size: 66, fill: ink[suit] })}</g>`; };
    const both = (g) => g + `<g transform="rotate(180 ${W / 2} ${H / 2})">${g}</g>`, wrap = (inner, ground, say) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${say}"><rect width="${W}" height="${H}" fill="${ground}"/>${inner}</svg>`;
    const face = ({ rank: r, suit, inner = '', say = `${r} of ${suit}` }) => wrap(inner + both(index(r, suit)), paper, say);
    let n = 0;
    /** Two people, or one twice. The line between them goes through the middle and is the same line when the card is turned. */
    function court({ top, bottom, grounds, wave = 0, slope = 0, at = 200 }) {
        const w = W - 2 * panel.x, h = H - 2 * panel.y, x = W / 2, y = H / 2, id = `ends${++n}`, half = [-1, -0.75, -0.5, -0.25].map((u) => [u * w / 2, u * slope + wave * Math.sin(u * 2 * Math.PI)]), edge = [...half, [0, 0], ...half.map(([a, b]) => [-a, -b]).reverse()];
        const d = `${cut(edge.map(([a, b], i) => [a, b, i === 0 || i === edge.length - 1 ? 1 : 0]), { open: true })}L${w / 2} ${-h / 2}L${-w / 2} ${-h / 2}Z`, side = (inner, ground) => `<g clip-path="url(#${id})"><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" fill="${ground}"/><g transform="translate(0 ${-at})">${inner}</g></g>`;
        return `<g transform="translate(${x} ${y})"><clipPath id="${id}r"><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${panel.r}"/></clipPath><clipPath id="${id}"><path d="${d}"/></clipPath><g clip-path="url(#${id}r)">${side(top, grounds[0])}<g transform="rotate(180)">${side(bottom, grounds[1])}</g></g></g>`;
    }
    const back = ({ ground, inner, say = 'the back of a card' }) => wrap(both(inner), ground, say);
    /** A card on a canvas, `scale` px to a tenth of a millimetre, its corners round. */
    async function canvas(svg, { scale = 1, round = true } = {}) { const c = document.createElement('canvas'); c.width = Math.round(W * scale); c.height = Math.round(H * scale); const g = c.getContext('2d'), im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace('<svg ', `<svg width="${c.width}" height="${c.height}" `)); await im.decode(); if (round) { g.beginPath(); g.roundRect(0, 0, c.width, c.height, corner * scale); g.clip(); } g.drawImage(im, 0, 0, c.width, c.height); return c; }
    /** Pages for a printer: { svg, width, height } in mm, three by three. The ground of each runs `bleed` mm over its edge; cards are cut apart by the marks. */
    function sheet(list, { width = 210, height = 297, bleed = 2 } = {}) {
        const cw = W / 10, ch = H / 10, gap = 2 * bleed, across = Math.floor((width + gap) / (cw + gap)), down = Math.floor((height + gap) / (ch + gap)), per = across * down, x0 = (width - across * cw - (across - 1) * gap) / 2, y0 = (height - down * ch - (down - 1) * gap) / 2, pages = [];
        for (let p = 0; p < list.length; p += per) { let s = ''; list.slice(p, p + per).forEach((svg, i) => { const x = x0 + (i % across) * (cw + gap), y = y0 + Math.floor(i / across) * (ch + gap), ground = svg.match(/<rect width="\d+" height="\d+" fill="([^"]+)"/)[1]; s += `<rect x="${x - bleed}" y="${y - bleed}" width="${cw + gap}" height="${ch + gap}" fill="${ground}"/>` + svg.replace('<svg ', `<svg x="${x}" y="${y}" width="${cw}" height="${ch}" `); });
            let m = ''; for (let i = 0; i < across; i++) for (const x of [0, cw]) { const q = x0 + i * (cw + gap) + x; m += `M${q} ${y0 - bleed - 4}v3M${q} ${height - y0 + bleed + 1}v3`; } for (let i = 0; i < down; i++) for (const y of [0, ch]) { const q = y0 + i * (ch + gap) + y; m += `M${x0 - bleed - 4} ${q}h3M${width - x0 + bleed + 1} ${q}h3`; }
            pages.push({ width, height, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="#fff"/>${s}<path d="${m}" stroke="#000" stroke-width="0.1"/></svg>` }); }
        return pages;
    }
    return { W, H, paper, ink, strip: wide, corner, index, face, court, back, canvas, sheet };
}

/** What a back gives away. `turned`: the largest difference, 0 to 255, between the card and itself turned round. `cut`: the same between the edges, `edge` mm deep, of a card cut true and of one cut `drift` mm out of place, in any of eight directions, as they are seen when cards are fanned or stacked. Nothing near the edge, nothing told. */
export function tells(canvas, { drift = 0.6, edge = 4, wide = 63 } = {}) {
    const w = canvas.width, h = canvas.height, d = canvas.getContext('2d').getImageData(0, 0, w, h).data, k = w / wide, e = Math.round(edge * k), at = (x, y) => (Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4, off = (i, j) => Math.max(Math.abs(d[i] - d[j]), Math.abs(d[i + 1] - d[j + 1]), Math.abs(d[i + 2] - d[j + 2])), r = Math.ceil(3.2 * k); let turned = 0, cut = 0;
    const inside = (x, y) => { const a = Math.max(r - x, x - (w - 1 - r), 0), b = Math.max(r - y, y - (h - 1 - r), 0); return a * a + b * b < (r - 1) * (r - 1); };
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (inside(x, y)) turned = Math.max(turned, off(at(x, y), at(w - 1 - x, h - 1 - y)));
    const m = Math.round(drift * k); for (const [dx, dy] of [[m, 0], [-m, 0], [0, m], [0, -m], [m, m], [m, -m], [-m, m], [-m, -m]]) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { if (x >= e && x < w - e && y >= e && y < h - e) { x = w - e - 1; continue; } if (inside(x, y) && inside(x + dx, y + dy)) cut = Math.max(cut, off(at(x, y), at(x + dx, y + dy))); }
    return { turned, cut };
}
