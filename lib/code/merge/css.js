// css.js — CSS as lists for three.js: rules by what they select, and in each its properties by their names.

import { tokensOf } from '../format/tokens.js';
import { between, lineList, named, sepList, Tokens } from './items.js';

const spaced = (s) => s.replace(/\s+/g, ' ').trim();

export function readCss(text) {
    const all = tokensOf(text, 'css'), T = new Tokens(text, all.filter((t) => t.type !== 'comment' && t.type !== 'line'), all.filter((t) => t.type === 'comment' || t.type === 'line'));
    return lineList(T, 0, text.length, rules(T, 0, T.t.length));
}

function rules(T, a, b) {
    const out = [];
    for (let i = a; i < b;) {
        let j = i;
        while (j < b && T.v(j) !== ';' && T.v(j) !== '{') j = T.next(j);
        const from = i, open = T.v(j) === '{' && j < b ? j : -1, e = open >= 0 ? T.next(open) : Math.min(b, j + 1), said = spaced(T.slice(i, Math.max(i + 1, open >= 0 ? open : e)));
        // `a: b;` among rules, and @import.
        const property = open < 0 && T.v(i + 1) === ':' && T.v(i)[0] !== '@';
        out.push({ start: T.t[i].start, end: T.t[e - 1].end, kind: open >= 0 ? 'rule' : 'property', key: property ? T.v(i) : said, name: property ? T.v(i) : named(said), weak: open < 0 && !property, holes: () => (open > from ? body(T, open) : []) });
        i = e;
    }
    return out;
}

function body(T, open) {
    const b = T.to[open], from = T.t[open].end, to = T.t[b].start;
    let nested = false;
    for (let i = open + 1; i < b; i++) if (T.v(i) === '{') nested = true;
    let list;
    // Among rules a last property without its ; cannot have another after it.
    if (nested) list = /^[;}]$/.test(T.v(b - 1)) ? lineList(T, from, to, rules(T, open + 1, b)) : null;
    else {
        const ranges = between(T, open + 1, b, ';');
        list = ranges && sepList(T, from, to, ranges.map(([x, y]) => { const key = T.t[x].value; return { start: T.t[x].start, end: T.t[y - 1].end, kind: 'property', key, id: key, name: key }; }), ';');
    }
    return list ? [{ key: 'body', from, to, list }] : [];
}
