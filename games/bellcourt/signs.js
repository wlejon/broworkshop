// signs.js — a small picture for each thing a door can give, drawn in the
// colours of the court: SVG as text, for the door cards.
const STONE = '#8d8494', DARK = '#1b1720', WARM = '#ffd166', GLOW = '#ffe9a8', RED = '#e0513f', PALE = '#f3ede0', BLUE = '#6fd3e8';
const picture = (inner) => `<svg viewBox="0 0 96 72" width="128" height="96" aria-hidden="true">${inner}</svg>`;
const mask = (x, y, colour, tilt = 0) => `<g transform="translate(${x} ${y}) rotate(${tilt})"><ellipse rx="13" ry="16" fill="${colour}"/><path d="M-8 -4 L-2 -1 M8 -4 L2 -1" stroke="${DARK}" stroke-width="3" stroke-linecap="round"/><path d="M-5 8 Q0 5 5 8" stroke="${DARK}" stroke-width="2.5" fill="none" stroke-linecap="round"/></g>`;
const stone = (x, y, lit = false) => `<path d="M${x} ${y} l18 0 l4 12 l-26 0 z" fill="${lit ? WARM : STONE}"/>`;
const hand = (x, y, colour) => `<g transform="translate(${x} ${y})" fill="${colour}"><rect x="-10" y="-2" width="20" height="17" rx="6"/><rect x="-10" y="-17" width="4.5" height="20" rx="2.2"/><rect x="-4.6" y="-21" width="4.5" height="24" rx="2.2"/><rect x="0.8" y="-20" width="4.5" height="23" rx="2.2"/><rect x="6" y="-15" width="4.5" height="18" rx="2.2"/><rect x="-18" y="-3" width="5" height="15" rx="2.5" transform="rotate(-32 -15 4)"/></g>`;
const lantern = (x, y) => `<g transform="translate(${x} ${y})"><circle r="24" cy="6" fill="${GLOW}" opacity="0.18"/><circle r="15" cy="6" fill="${GLOW}" opacity="0.25"/><path d="M-15 -4 L-9 -15 L9 -15 L15 -4 z" fill="#b5653a"/><rect x="-10" y="-4" width="20" height="17" fill="${GLOW}"/><path d="M0 -4 V13 M-10 4 H10" stroke="#8a4a28" stroke-width="2"/><rect x="-13" y="13" width="26" height="6" rx="1" fill="${STONE}"/></g>`;

export const SIGNS = {
    legs: picture(`${stone(6, 52)}${stone(28, 42)}${stone(50, 32)}${stone(72, 22, true)}<path d="M16 40 Q30 14 52 20 T80 12" fill="none" stroke="${BLUE}" stroke-width="4" stroke-dasharray="1 8" stroke-linecap="round"/>`),
    heavy: picture(`${mask(66, 38, PALE, 10)}<rect x="82" y="8" width="8" height="58" fill="${STONE}"/>${hand(28, 40, WARM)}<path d="M44 38 h7 m-4 -5 l5 5 l-5 5" stroke="${RED}" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`),
    spite: picture(`${mask(25, 38, PALE, 14)}${mask(71, 38, RED, -14)}<path d="M48 14 l3 13 l9 -5 l-6 11 l9 5 l-10 2 l2 13 l-7 -9 l-7 9 l2 -13 l-10 -2 l9 -5 l-6 -11 l9 5 z" fill="${WARM}"/>`),
    burst: picture(`<g transform="translate(48 37)" stroke="${WARM}" stroke-width="4" stroke-linecap="round"><path d="M0 -21 V-31 M0 21 V31 M-19 0 H-32 M19 0 H32 M-14 -14 L-22 -22 M14 -14 L22 -22 M-14 14 L-22 22 M14 14 L22 22"/></g><g transform="translate(48 37)"><path d="M-12 -14 L-2 -16 L-5 -2 L-1 6 L-6 15 Q-14 8 -13 -4 z" fill="${PALE}"/><path d="M2 -16 L12 -14 Q15 2 7 13 L-1 15 L3 6 L-1 -3 z" fill="${PALE}"/></g>`),
    third: picture(`${hand(22, 42, WARM)}${hand(50, 36, GLOW)}${hand(78, 42, WARM)}`),
    arms: picture(`${hand(20, 40, WARM)}<path d="M36 38 h14" stroke="${WARM}" stroke-width="4" stroke-dasharray="1 7" stroke-linecap="round"/>${mask(70, 38, PALE)}<path d="M52 20 A24 24 0 0 1 88 20 m1 -10 l0 11 l-11 0" fill="none" stroke="${BLUE}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`),
    feet: picture(`${stone(16, 50, true)}${stone(54, 50, true)}<path d="M21 46 V22 h9 v12 q9 2 9 12 z M59 46 V22 h9 v12 q9 2 9 12 z" fill="${BLUE}"/>`),
    shutters: picture(`${lantern(48, 34)}<path d="M20 14 h15 v44 h-15 z M61 14 h15 v44 h-15 z" fill="#b5653a"/><path d="M22 24 h11 M22 34 h11 M22 44 h11 M63 24 h11 M63 34 h11 M63 44 h11" stroke="${DARK}" stroke-width="3"/>`),
    wet: picture(`${stone(14, 50)}${stone(42, 50)}<path d="M26 40 q-9 -12 0 -24 q9 12 0 24 z M52 34 q-7 -9 0 -19 q7 10 0 19 z" fill="${BLUE}"/>${mask(78, 34, PALE, 12)}`),
    oil: picture(`${lantern(27, 36)}${lantern(69, 36)}`),
    purse: picture(`<path d="M34 24 q14 8 28 0 q20 38 -14 40 q-34 -2 -14 -40 z" fill="#b5653a"/><path d="M36 14 q12 8 24 0 l-3 10 h-18 z" fill="#b5653a"/><circle cx="48" cy="44" r="11" fill="${WARM}"/><circle cx="48" cy="44" r="6.5" fill="none" stroke="${GLOW}" stroke-width="2.5"/>`),
};
