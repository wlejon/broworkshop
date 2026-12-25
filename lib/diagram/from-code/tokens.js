// lib/diagram/from-code/tokens.js — what is asked of a list of tokens, whether scan.js,
// cpp-tokens.js or lexed.js made it: the partner of each bracket, words, strings.

import { begins } from './scan.js';

/** For each bracket the index of its partner; an opening one that is never closed has the end, others -1. */
export function partners(toks) {
    const n = toks.length, to = new Int32Array(n).fill(-1), stack = [];
    for (let i = 0; i < n; i++) {
        const { t, k } = toks[i];
        if (k !== 'bracket') continue;
        if (t === '(' || t === '{' || t === '[') { stack.push(i); continue; }
        const open = t === ')' ? '(' : t === '}' ? '{' : '[';
        let j = stack.length - 1;
        while (j >= 0 && toks[stack[j]].t !== open) j--;
        if (j < 0) continue;
        to[i] = stack[j]; to[stack[j]] = i;
        for (let q = j + 1; q < stack.length; q++) to[stack[q]] = i;
        stack.length = j;
    }
    for (const i of stack) to[i] = n;
    return to;
}

/** What a string token says. */
export const quoted = (t) => { const s = t.t; return s.slice(1, s.length > 1 && s[s.length - 1] === s[0] ? -1 : undefined); };

/** Whether a token is a word: a name, or one that means something to the language. */
export function isWord(t) {
    if (!t) return false;
    const { k } = t;
    if (k === 'word') return true;
    if (k === 'string' || k === 'text' || k === 'bracket' || k === 'punctuation') return false;
    const c = t.t.charCodeAt(0);
    return begins(c) || (c === 35 && begins(t.t.charCodeAt(1)));
}

/** Tokens as a reader would write them, no longer than `most` signs. */
export function said(toks, lo, hi, most = 28) {
    let s = '';
    for (let i = lo; i < hi && s.length <= most; i++) {
        const { t, k } = toks[i], p = toks[i - 1];
        const apart = i > lo && ((isWord(p) && isWord(toks[i])) || p.t === ',' || (k === 'operator' && !/^(?:[!~?:<>&]|\.+)$/.test(t)) || (p.k === 'operator' && !/^(?:[!~<>&]|\.+)$/.test(p.t)));
        s += (apart ? ' ' : '') + (k === 'string' ? t.replace(/\s+/g, ' ') : t);
    }
    return s.length > most ? s.slice(0, most - 1).trimEnd() + '…' : s;
}
