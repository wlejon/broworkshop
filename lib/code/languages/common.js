// common.js — rules that many languages share, for lexer.js.

import { words } from '../lexer.js';

export const IDENT = '[A-Za-z_\\u0080-\\uffff][\\w\\u0080-\\uffff]*';
export const NUMBER = "0[xX][\\da-fA-F_']+(?:\\.[\\da-fA-F_]*)?(?:[pP][+-]?\\d+)?\\w*|0[bB][01_']+\\w*|0[oO][0-7_]+\\w*"
    + "|(?:\\d[\\d_']*(?:\\.(?![.\\w])|\\.\\d[\\d_]*)?|\\.\\d[\\d_]*)(?:[eE][+-]?[\\d_]+)?\\w*";

/** An action: the line's end does not close what is open. */
export const goOn = (lx) => { lx.goesOn = true; };

/** The next character after the token that is no space. */
export function after(lx) {
    const { line } = lx;
    let i = lx.end;
    while (line[i] === ' ' || line[i] === '\t') i++;
    return line[i] || '';
}

export const ESCAPE = '\\\\(?:u\\{[\\da-fA-F]*\\}|u[\\da-fA-F]{4}|U[\\da-fA-F]{8}|x[\\da-fA-F]{1,2}|[0-7]{1,3}|.)';

/** The inside of a string that ends with `quote`: `multi` over lines, `escapes` false for raw ones, `extra` rules first. */
export function string(quote, { multi = false, escapes = true, extra = [], type = 'string' } = {}) {
    const q = quote.replace(/[^\w]/g, '\\$&'), first = '\\' + quote[0];
    const stops = first + (escapes ? '\\\\' : '') + (extra.length ? '${}%#' : '');
    return {
        base: type,
        eol: multi ? null : 'pop',
        rules: [...extra, escapes && [ESCAPE, 'escape'], escapes && ['\\\\$', 'escape', goOn], [q, type, 'pop'], ['[^' + stops + ']+', type]],
    };
}

/** A block comment: `nested` ones count their openings. */
export const comment = (type = 'comment', nested = false) => ({
    base: type,
    rules: [['\\*+/', type, 'pop'], nested && ['/\\*', type, 'push comment'], type === 'doc' && ['@\\w+', 'meta'],
        [nested ? '[^*/]+' : type === 'doc' ? '[^*@]+' : '[^*]+', type], ['[*/@]', type]],
});

export const SPACE = ['\\s+', 'text'];
export const BRACKET = ['[()\\[\\]{}]', 'bracket'];

const AFTER_DOT = new Set(['.', '->', '::', '?.', '!!.']);

/** What an identifier is, where a language does not say otherwise. */
export function identifier(sets, { types = '', constants = true, capitals = true, macro = false } = {}) {
    const known = words(sets, '');
    const naming = new Set(types.split(' '));
    return (text, lx) => {
        const member = AFTER_DOT.has(lx.prev);
        if (!member || lx.prev === '::') { const type = known(text, lx); if (type) return type; }
        if (naming.has(lx.prev)) return 'type';
        const next = after(lx);
        if (macro && lx.line[lx.end] === '!' && lx.line[lx.end + 1] !== '=') return 'builtin';
        if (next === '(') return capitals && !member && /^[A-Z][a-z]/.test(text) ? 'type' : 'function';
        if (constants && text.length > 1 && /^[A-Z][A-Z\d_]*$/.test(text)) return 'constant';
        if (capitals && /^[A-Z]/.test(text)) return 'type';
        return member ? 'property' : 'variable';
    };
}

/** The code mode of a language like C. `first` are rules before the usual ones. */
export const code = (ident, first = [], { hash = false, operators = '[+\\-*/%&|^!~<>=?:@$]+' } = {}) => [
    SPACE,
    ...first,
    hash ? ['#.*', 'comment'] : ['///.*|//!.*', 'doc'],
    !hash && ['//.*', 'comment'],
    !hash && ['/\\*[*!](?![*/])', 'doc', 'push doc'],
    !hash && ['/\\*', 'comment', 'push comment'],
    [IDENT, ident],
    [NUMBER, 'number'],
    BRACKET,
    ['->|::|\\?\\.|\\.{2,3}=?', (t) => (t[0] === '.' && t[1] === '.' ? 'operator' : 'punctuation')],
    ['[.,;]', 'punctuation'],
    [operators, 'operator'],
].filter(Boolean);

export const C_COMMENTS = { line: '//', block: ['/*', '*/'] };
