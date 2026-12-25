// lib/diagram/from-code/lexed.js — a text as tokens like those of scan.js, cut by lib/code's
// lexer, which knows every language the editor does. sql.js and states.js read few files and
// many languages with it; what reads all files of a folder uses scan.js.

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
 * first of its line. A string is one token with its quotes, on each line it goes over.
 */
export function tokensOf(text, path) {
    const lang = path.includes('.') ? languageOf(path) : language(path), out = [], lines = text.split(/\r?\n/);
    let state = lang.start;
    for (let line = 0; line < lines.length; line++) {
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
