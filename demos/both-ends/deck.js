// deck.js — Both Ends: fifty-two cards and their back.
import { createCards, RANKS, SUITS } from '/lib/cards/card.js';
import { cut, disc, paint as P, put, strip } from '/lib/draw/cut.js';
import { COURTS, INK, OCHRE, PAPER, PINK, RED, SKY, SUIT, WHITE } from './courts.js';
import { NUMBERS, number } from './numbers.js';
export { RANKS, SUITS };
export const cards = createCards({ paper: PAPER, ink: SUIT });
const LINE = { spades: { wave: 15, slope: 34 }, hearts: { wave: -20, slope: -10 }, diamonds: { slope: 62 }, clubs: { wave: 26, slope: 0 } };
/** What is said under a court card, by which end is up. */
export const ENDS = { spades: { K: ['in session', 'in recess'], Q: ['assembly', 'after four'], J: ['ten o’clock', 'three o’clock'] }, hearts: { K: ['the second encore', 'she has only just gone off'], Q: ['at the opera', 'home from the opera'], J: ['Friday', 'Sunday'] }, diamonds: { K: ['by appointment', 'not at his desk'], Q: ['no photographs', 'no, really, no photographs'], J: ['nothing up his sleeve', 'nor in the hat'] }, clubs: { K: ['matinee and evening', 'it is for his niece'], Q: ['force nine', 'flat calm'], J: ['in front of her aunt', 'behind her aunt'] } };
export const nameOf =(rank, suit) => (COURTS[suit][rank]?.name ?? NUMBERS[suit][rank].say);
/** `Seven of hearts`. */
export const COURT = (rank, suit) => `${{ A: 'Ace', 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven', 8: 'Eight', 9: 'Nine', 10: 'Ten', J: 'Jack', Q: 'Queen', K: 'King' }[rank]} of ${suit}`;
const done = new Map();
export function card(rank, suit) {
    const id = rank + suit; if (done.has(id)) return done.get(id); const c = COURTS[suit], who = c[rank], say = `${{ A: 'Ace', J: 'Jack', Q: 'Queen', K: 'King' }[rank] ?? rank} of ${suit}: ${nameOf(rank, suit)}`;
    const svg = cards.face({ rank, suit, say, inner: who ? cards.court({ top: who.seen(), bottom: put(who.alone(), { y: who.low ?? 0 }), grounds: [c.seen, c.alone], ...LINE[suit] }) : number(suit, rank) }); done.set(id, svg); return svg;
}
export const all = () => SUITS.flatMap((s) => RANKS.map((r) => ({ rank: r, suit: s })));

// The back: an eye for either end, among leaves. All the drawing keeps clear of the edge, where cutting would tell on it.
const leaf = (x, y, turn, c, s = 1) => put(P(c, cut([[0, 0, 1], [15, -26], [0, -62, 1], [-15, -26]])), { x, y, turn, scale: s });
const sprig = (x, y, turn, c, n = 4, s = 1) => put(P(c, strip([[0, 0], [0, -n * 34 - 6]], 4)) + Array.from({ length: n }, (_, i) => leaf(0, -i * 34 - 4, 48, c, 0.86 - i * 0.06) + leaf(0, -i * 34 - 4, -48, c, 0.86 - i * 0.06)).join('') + leaf(0, -n * 34 + 6, 0, c, 0.8), { x, y, turn, scale: s });
export const back = cards.back({ ground: '#22344f', say: 'The back: an eye for either end', inner: (() => {
    const eye = P(WHITE, cut([[-128, 0, 1], [-60, -58], [0, -72], [60, -58], [128, 0, 1], [60, 48], [0, 60], [-60, 48]])) + P(OCHRE, disc(0, -6, 56)) + P(INK, disc(0, -6, 27)) + P(WHITE, disc(11, -18, 8)) + P(INK, strip([[-140, 6], [-62, -62], [0, -77], [62, -62], [140, 6]], [3, 13, 15, 13, 3])) + [-2, -1, 0, 1, 2].map((i) => P(INK, strip([[i * 44, -74 + i * i * 9], [i * 54, -104 + i * i * 10]], [10, 3]))).join('');
    let s = ''; s += P(RED, disc(315, 266, 166)) + P(PINK, disc(315, 266, 146)) + put(eye, { x: 315, y: 268 }) + [-54, -27, 0, 27, 54].map((a) => put(leaf(0, -174, 0, OCHRE, 0.66), { x: 315, y: 266, turn: a })).join('');
    s += sprig(140, 428, -9, SKY, 4, 0.95) + sprig(490, 428, 9, SKY, 4, 0.95) + leaf(206, 436, -26, RED, 0.7) + leaf(424, 436, 26, RED, 0.7) + P(OCHRE, disc(315, 440, 6), disc(100, 440, 7), disc(530, 440, 7)) + P(PINK, disc(98, 104, 9), disc(532, 104, 9)) + sprig(118, 236, 16, '#4a6a83', 3, 0.7) + sprig(512, 236, -16, '#4a6a83', 3, 0.7); return s; })() });
