// lib/diagram/from-code/tokens.js — a text as a list of tokens without space and
// comments, cut by lib/code's lexer, with each bracket knowing its partner.

import { language, languageOf, lexLine, TYPES } from '/lib/code/lexer.js';
import '/lib/code/languages/index.js';

// The lexer colours runs; here each sign stands alone, but for those that mean something together.
const PIECES = {
    operator: /=>|\.{2,3}|\?\?=?|[!<>]=+|[-+*\/%&|^]+=|=+|[?:@<>!]|[-+*\/%&|^~$]+/g,
    punctuation: /->|::|\?\.|./g,
    bracket: /[()[\]{}]/g,
    tag: /<\/[\w$.:-]*\s*>?|\/>|[<>]|[\w$.:-]+/g,
};

/**
 * `[{ t, k, line, col, nl }]`: text, lib/code's type, place, and whether it is the
 * first of its line. A string is one token with its quotes. Stops after line `last`.
 */
export function tokensOf(text, path, last = Infinity) {
    const lang = path.includes('.') ? languageOf(path) : language(path), out = [], lines = text.split(/\r?\n/);
    let state = lang.start;
    for (let line = 0; line < lines.length && line <= last; line++) {
        const s = lines[line], { tokens, end } = lexLine(lang, s, state);
        let nl = true;
        const add = (t, k, col) => { out.push({ t, k, line, col, nl }); nl = false; };
        for (let i = 0; i < tokens.length; i += 2) {
            const a = tokens[i], b = i + 2 < tokens.length ? tokens[i + 2] : s.length, k = TYPES[tokens[i + 1]];
            // A decorator and a tag in a comment are of one type; neither says anything here.
            if (k === 'comment' || k === 'doc' || k === 'meta') continue;
            const t = s.slice(a, b);
            if (k === 'string' || k === 'escape') {
                const p = out[out.length - 1];
                if (p && p.k === 'string' && p.line === line && p.col + p.t.length === a) p.t += t; else add(t, 'string', a);
            } else if (PIECES[k]) for (const m of t.matchAll(PIECES[k])) add(m[0], k, a + m.index);
            else if (t.trim()) add(t.trim(), k, a + t.search(/\S/));
        }
        state = end;
    }
    return out;
}

/** For each bracket the index of its partner; an opening one that is never closed has the end, others -1. */
export function partners(toks) {
    const to = new Int32Array(toks.length).fill(-1), stack = [], CLOSES = { ')': '(', ']': '[', '}': '{' };
    toks.forEach(({ t, k }, i) => {
        if (k !== 'bracket') return;
        if (!CLOSES[t]) { stack.push(i); return; }
        let j = stack.length - 1;
        while (j >= 0 && toks[stack[j]].t !== CLOSES[t]) j--;
        if (j < 0) return;
        to[i] = stack[j]; to[stack[j]] = i;
        for (const lost of stack.splice(j).slice(1)) to[lost] = i;
    });
    for (const i of stack) to[i] = toks.length;
    return to;
}

/** What a string token says. */
export const quoted = (t) => { const s = t.t; return s.slice(1, s.length > 1 && s[s.length - 1] === s[0] ? -1 : undefined); };

export const isWord = (t) => !!t && /^#?[A-Za-z_$\u0080-\uffff]/.test(t.t) && t.k !== 'string' && t.k !== 'text';

/** Tokens as a reader would write them, no longer than `most` signs. */
export function said(toks, lo, hi, most = 28) {
    let s = '';
    for (let i = lo; i < hi && s.length <= most; i++) {
        const { t, k } = toks[i], p = toks[i - 1];
        const apart = i > lo && ((isWord(p) && isWord(toks[i])) || p.t === ',' || (k === 'operator' && !/^(?:[!~?:<>&]|\.+)$/.test(t)) || (p.k === 'operator' && !/^(?:[!~<>&]|\.+)$/.test(p.t)));
        s += (apart ? ' ' : '') + t;
    }
    return s.length > most ? s.slice(0, most - 1).trimEnd() + '…' : s;
}
