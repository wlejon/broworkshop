// ranks.js — thirteen figures for the corner of a card, each as wide as the others, so that a strip a finger wide holds any of them.
//
//   import { rank } from '/lib/cards/ranks.js';
//   rank('10', { x: 52, y: 34, fill: '#d5392b' })       // SVG: 66 wide and 88 high, its top at y, its middle at x
//
// They are the ways of a pen 15 wide, cut off level at top and bottom. What is often mistaken is kept apart: 6 and 9 have straight stalks, 3 has short ends and nothing at its left where 8 is shut, 5 has a flat roof, the Q's tail leaves the ring.
const ring = (x, y, rx, ry) => `M${x - rx} ${y}A${rx} ${ry} 0 1 1 ${x + rx} ${y}A${rx} ${ry} 0 1 1 ${x - rx} ${y}Z`;
const WAYS = {
    A: 'M-28 96L-4.5 7.5L4.5 7.5L28 96M-19 61H19',
    2: 'M-24.5 28C-24.5 15 -14 7.5 0 7.5C15 7.5 24.5 16 24.5 28C24.5 39 18 46 8 55L-34 92M-33 80.5H31',
    3: 'M-18 13C-13 9 -7 7.5 0 7.5C14 7.5 22.5 14 22.5 25C22.5 36 14 42 4 42H0M3 42C17 42 25.5 49 25.5 61C25.5 73 15 80.5 0 80.5C-8 80.5 -15 78.5 -20 74',
    4: 'M13 -4V92M15 -8L-20 60.5H33',
    5: 'M27 7.5H-17.5L-19 37.5C-12 34.5 -5 33.5 2 33.5C17 33.5 25.5 43 25.5 57C25.5 71 16 80.5 0 80.5C-13 80.5 -22 75 -26 64',
    6: `${ring(0, 57, 25.5, 23.5)}M12 -8L-20 41.9`,
    7: 'M-32 7.5H23L-10 96',
    8: `${ring(0, 24.25, 21, 16.75)}${ring(0, 60.75, 25.5, 19.75)}`,
    9: `${ring(0, 31, 25.5, 23.5)}M-12 96L20 46.1`,
    10: 'M-18.5 -4V92M-40 26L-20 9M-0.5 26C-0.5 14 4 7.5 13 7.5C22 7.5 26.5 14 26.5 26V62C26.5 74 22 80.5 13 80.5C4 80.5 -0.5 74 -0.5 62Z',
    J: 'M16 -4V55C16 72 7 80.5 -5 80.5C-16 80.5 -22 74 -24 62',
    Q: `${ring(0, 43, 25.5, 35.5)}M5 58L32 94`,
    K: 'M-24.5 -4V92M31 -8L-24.5 56M-1.5 29.5L31 97',
};
let n = 0;
export function rank(r, { x = 0, y = 0, fill = '#1d2433', wide = 66, tall = 88 } = {}) {
    if (!WAYS[r]) throw new Error(`rank('${r}'): one of ${Object.keys(WAYS).join(' ')}`); const id = `rank${++n}`;
    return `<g transform="translate(${x} ${y}) scale(${wide / 66} ${tall / 88})"><clipPath id="${id}"><rect x="-34" y="0" width="68" height="88"/></clipPath><path clip-path="url(#${id})" fill="none" stroke="${fill}" stroke-width="15" stroke-linejoin="miter" d="${WAYS[r]}"/></g>`;
}
