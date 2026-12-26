// corners.js — which cards of a fanned hand are taken for one another in one look.
//
//   import { mistaken } from '/lib/cards/corners.js';
//   const { pairs, worst } = await mistaken(cards, { from: 0.45, away: 0.05 });     // pairs: [{ a: '6 of spades', b: '8 of spades', apart: 0.08 }], the nearest first
//
// Each card's strip is looked at from `from` metres while the eye rests `away` metres beside it, and set against every other's, as `alike()` in glance.js does.
import { alike } from '/lib/glance.js';
import { H, RANKS, SUITS } from '/lib/cards/card.js';

export async function mistaken(cards, { scale = 0.5, from = 0.45, away = 0.05, ...o } = {}) {
    const w = Math.round(cards.strip * scale), h = Math.round(222 * scale), pictures = [];
    for (const suit of SUITS) for (const rank of RANKS) { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(await cards.canvas(cards.face({ rank, suit }), { scale, round: false }), 0, 0); pictures.push({ name: `${rank} of ${suit}`, canvas: c }); }
    const said = alike(pictures, { wide: w / scale / 10000, from, away, ...o }); return { ...said, blur: said.blur / scale / 10 };
}
export { H };
