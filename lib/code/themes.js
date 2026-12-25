// themes.js — the colours of the editor: a dark theme and a light one, and how
// another is made from them: defineTheme('mine', 'dark', { keyword: '#f0f' }).

import { TYPES } from './lexer.js';

const dark = {
    dark: true,
    background: '#16181d', text: '#d7dae0', gutter: '#5b616e', gutterActive: '#c3c8d2',
    line: '#ffffff0a', selection: '#3d5a8c99', selectionIdle: '#4a51606e', caret: '#f2f4f8',
    word: '#8fa3c42e', find: '#c9a22755', findCurrent: '#e0912fb0', bracketMatch: '#8fa3c44d', guide: '#ffffff12', guideActive: '#ffffff38',
    whitespace: '#ffffff30', ghost: '#7d8492', wrap: '#5b616e', scroll: '#ffffff26', scrollHover: '#ffffff45', edge: '#00000055',
    popup: '#1f2229', popupText: '#d7dae0', popupMuted: '#8b919e', popupBorder: '#343943', popupSelected: '#2f4469', input: '#14161a', accent: '#6ea3ff',
    error: '#f2707a', warning: '#dba53c', info: '#6ea3ff', hint: '#8b919e',
    added: '#3fa35a30', addedText: '#3fa35a66', removed: '#d9505a2c', removedText: '#d9505a66', changed: '#6ea3ff24', blank: '#ffffff08',
    addedMark: '#4fb56c', removedMark: '#e0606a', changedMark: '#5b8fe8', breakpoint: '#e5534b', stopped: '#c9a2273d', called: '#4fb56c26',
    depth: ['#dcb862', '#c58be0', '#66b0ea'],
    keyword: '#b99bf5', control: '#e58fc0', type: '#6fcfc0', function: '#82b4f8', variable: '#d7dae0', constant: '#eba66c', property: '#a5cde8',
    string: '#a9ce82', escape: '#d8c06c', regexp: '#e08c78', number: '#eba66c', comment: '#737b8a', doc: '#7f93a0', operator: '#a7afbd',
    punctuation: '#959dab', bracket: '#b9bfca', tag: '#82b4f8', attribute: '#a5cde8', meta: '#d0a8d8', heading: '#82b4f8', emphasis: '#d8c06c',
    strong: '#eba66c', link: '#6fcfc0', code: '#a9ce82', invalid: '#f2707a', builtin: '#66c4e4', inserted: '#7cc98f', deleted: '#ee8a92',
};

const light = {
    ...dark,
    dark: false,
    background: '#fcfcfb', text: '#25282e', gutter: '#a0a4ab', gutterActive: '#4a4f58',
    line: '#0000000a', selection: '#a9c8f799', selectionIdle: '#c9ced67a', caret: '#15171b',
    word: '#5b7fb528', find: '#f0c94080', findCurrent: '#f09a3aa8', bracketMatch: '#5b7fb545', guide: '#00000014', guideActive: '#0000003c',
    whitespace: '#00000038', ghost: '#9a9fa8', wrap: '#a0a4ab', scroll: '#00000026', scrollHover: '#00000045', edge: '#00000018',
    popup: '#ffffff', popupText: '#25282e', popupMuted: '#747a84', popupBorder: '#d4d7dc', popupSelected: '#d9e6fb', input: '#ffffff', accent: '#2563c9',
    error: '#c93440', warning: '#a87010', info: '#2563c9', hint: '#747a84',
    added: '#3fa35a26', addedText: '#3fa35a55', removed: '#d9505a22', removedText: '#d9505a4d', changed: '#2563c91a', blank: '#00000008',
    addedMark: '#35924f', removedMark: '#c93440', changedMark: '#3a72d0', breakpoint: '#d1342b', stopped: '#f0c94066', called: '#35924f26',
    depth: ['#9a7410', '#8b40b0', '#1f72b0'],
    keyword: '#7440c4', control: '#b0307c', type: '#0f7d70', function: '#2358b8', variable: '#25282e', constant: '#a8560c', property: '#1e6488',
    string: '#487a18', escape: '#8f6c00', regexp: '#ad4630', number: '#a8560c', comment: '#7f858f', doc: '#66788a', operator: '#525a68',
    punctuation: '#636a77', bracket: '#4a505c', tag: '#2358b8', attribute: '#1e6488', meta: '#8a4298', heading: '#2358b8', emphasis: '#8f6c00',
    strong: '#a8560c', link: '#0f7d70', code: '#487a18', invalid: '#c93440', builtin: '#0b76a0', inserted: '#257a3e', deleted: '#b52d38',
};

const themes = new Map();

/** Make a theme known: the colours of `base` with some of its own. */
export function defineTheme(name, base, colors) {
    const theme = { ...(themes.get(base) || dark), ...colors, name };
    theme.types = TYPES.map((t) => (t === 'text' ? theme.text : theme[t] || theme.text));
    themes.set(name, theme);
    return theme;
}

defineTheme('dark', '', dark);
defineTheme('light', '', light);

export const themeNames = () => [...themes.keys()];

/** A theme by name; 'auto' is the desktop's choice of dark or light. */
export function theme(name = 'auto') {
    if (typeof name === 'object') return name.types ? name : defineTheme(name.name || 'own', name.dark === false ? 'light' : 'dark', name);
    if (name === 'auto') name = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    return themes.get(name) || themes.get('dark');
}
