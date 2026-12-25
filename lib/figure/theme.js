// lib/figure/theme.js — the inks of light and dark, and the sizes a figure is
// made for. Lengths are CSS px, 96 to the inch: a column is 3.35 in of paper.

const LIGHT = {
    dark: false, bg: '#ffffff', ink: '#16181d', muted: '#565b66', grid: '#e4e6ea', axis: '#8a8f9a', frame: '#c9cdd4',
    mark: '#0072b2', accent: '#d55e00', unknown: '#c8ccd2', land: '#e7e8ea', sea: '#ffffff', sequential: 'blues',
};
const DARK = {
    dark: true, bg: '#14161b', ink: '#eceef2', muted: '#a9afbb', grid: '#2a2e37', axis: '#7b8290', frame: '#3b404b',
    mark: '#4da3e0', accent: '#ff8a3d', unknown: '#4a505c', land: '#262a32', sea: '#14161b', sequential: 'blues',
};

/** width, height, the text's size, what a dot's radius and a line's width go by, and the least text that reads there. */
export const SIZES = {
    column: { width: 322, height: 230, text: 9.6, size: 2.4, line: 1.2, least: 8 },
    page: { width: 672, height: 400, text: 10.7, size: 2.8, line: 1.4, least: 8 },
    screen: { width: 760, height: 470, text: 13, size: 3.4, line: 2, least: 9 },
    slide: { width: 1280, height: 720, text: 23, size: 6, line: 3.6, least: 16 },
};

/** A theme from 'light', 'dark', or an object over either (`{ base: 'dark', bg: '#000' }`), at a size. */
export function themeOf(theme, size) {
    const named = typeof theme === 'string' ? theme : (theme && theme.base) || 'light';
    if (named !== 'light' && named !== 'dark') throw new Error(`figure: no theme "${named}"; there are light and dark`);
    return { ...(named === 'dark' ? DARK : LIGHT), text: size.text, size: size.size, line: size.line, least: size.least, ...(typeof theme === 'object' ? theme : {}) };
}

export function sizeOf(spec) {
    const named = spec.size || 'screen', s = typeof named === 'string' ? SIZES[named] : { ...SIZES.screen, ...named };
    if (!s) throw new Error(`figure: no size "${named}"; there are ${Object.keys(SIZES).join(', ')}, or { width, height, text }`);
    return { ...s, name: typeof named === 'string' ? named : 'own', width: spec.width || s.width, height: spec.height || (spec.width ? Math.round((spec.width * s.height) / s.width) : s.height), text: spec.text || s.text };
}
