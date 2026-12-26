// pips.js — the four suits as shapes about 0, 0, 100 high, and where they stand on a card of 630 by 880 (a tenth of a millimetre each).
//
//   import { PIP, pip, PLACES } from '/lib/cards/pips.js';
//   pip('spades', { x: 315, y: 440, size: 120, turn: 180, fill: '#1d2433' })        // SVG
//   PLACES[7]                                                                        // [[x, y], ...] as cards have always had them
//
// What tells them apart when they are small and beside the eye is their outline, so each has one that no other has: one point down, points all round, one point up, no point.
import { cut, disc } from '/lib/draw/cut.js';
const foot = (y, w = 21) => cut([[-3.6, y, 1], [3.6, y, 1], [6, 33], [w, 50, 1], [-w, 50, 1], [-6, 33]]);
export const PIP = {
    hearts: ['M0 50C-14 28 -47 8 -47 -20C-47 -38 -35 -49 -22 -49C-11 -49 -3 -42 0 -31C3 -42 11 -49 22 -49C35 -49 47 -38 47 -20C47 8 14 28 0 50Z'],
    diamonds: ['M0 -52C9 -32 23 -14 39 0C23 14 9 32 0 52C-9 32 -23 14 -39 0C-23 -14 -9 -32 0 -52Z'],
    spades: ['M0 -51C12 -29 46 -9 46 16C46 31 35 39 24 39C14 39 6 34 2 26L-2 26C-6 34 -14 39 -24 39C-35 39 -46 31 -46 16C-46 -9 -12 -29 0 -51Z', foot(10)],
    clubs: [disc(0, -26, 23.5), disc(-25, 11, 23.5), disc(25, 11, 23.5), 'M-16 -14L-22 30L22 30L16 -14Z', foot(0)],
};
export const pip = (suit, { x = 0, y = 0, size = 100, turn = 0, fill }) => `<path fill="${fill}" transform="translate(${x} ${y}) rotate(${turn}) scale(${size / 100})" d="${PIP[suit].join('')}"/>`;

const L = 205, M = 315, R = 425, top = 165, low = 715, col = (x, n) => Array.from({ length: n }, (_, i) => [x, top + (low - top) * i / (n - 1)]), third = (low - top) / 3;
export const PLACES = {
    1: [[M, 440]], 2: [[M, top], [M, low]], 3: [[M, top], [M, 440], [M, low]], 4: [...col(L, 2), ...col(R, 2)], 5: [...col(L, 2), ...col(R, 2), [M, 440]], 6: [...col(L, 3), ...col(R, 3)], 7: [...col(L, 3), ...col(R, 3), [M, (top + 440) / 2]],
    8: [...col(L, 3), ...col(R, 3), [M, (top + 440) / 2], [M, (low + 440) / 2]], 9: [...col(L, 4), ...col(R, 4), [M, 440]], 10: [...col(L, 4), ...col(R, 4), [M, top + third / 2], [M, low - third / 2]],
};
