// lib/diagram/from-code/cpp-tokens.js — a C or C++ file as tokens like those of
// scan.js, cut by a loop over its letters: a large repository is mostly this.
//
// The preprocessor is not run. Its lines are taken out; of an #if and its #else
// both sides are read where the later one closes what it opens, and the first alone where not.

import { BRACKET, CLASS, DIGIT, ONE, QUOTE, SPACE, WORD, wordEnd } from './scan.js';

const RAW = /^(?:u8|[uUL])?R$/, WIDE = /^(?:u8|[uUL])$/;

/** Where a string or letter in quotes ends whose first quote is at i: after the other one, or with its line. */
function quotedEnd(text, i) {
    const q = text.charCodeAt(i), n = text.length;
    for (let j = i + 1; j < n; j++) { const c = text.charCodeAt(j); if (c === 92) j++; else if (c === q) return j + 1; else if (c === 10) return j; }
    return n;
}
/** Where `R"x(...)x"` ends, its first quote being at i, or -1 when it is none. */
function rawEnd(text, i) {
    const open = text.indexOf('(', i);
    if (open < 0 || open - i > 17) return -1;
    const close = `)${text.slice(i + 1, open)}"`, e = text.indexOf(close, open);
    return e < 0 ? -1 : e + close.length;
}
/** Where a sign ends; >> is two, for it closes brackets. */
function signEnd(text, i, c) {
    const d = text.charCodeAt(i + 1);
    if (c === 45 && d === 62) return text.charCodeAt(i + 2) === 42 ? i + 3 : i + 2;
    if (c === 58) return d === 58 ? i + 2 : i + 1;
    if (c === 60) return d === 61 ? (text.charCodeAt(i + 2) === 62 ? i + 3 : i + 2) : d === 60 ? (text.charCodeAt(i + 2) === 61 ? i + 3 : i + 2) : i + 1;
    if (c === 62) return d === 61 ? i + 2 : i + 1;
    if (c === 46) return d === 46 && text.charCodeAt(i + 2) === 46 ? i + 3 : i + 1;
    if (c === 38 || c === 124 || c === 43 || c === 45) return d === c || d === 61 ? i + 2 : i + 1;
    if (c === 42 || c === 47 || c === 37 || c === 94 || c === 33 || c === 61) return d === 61 ? i + 2 : i + 1;
    return i + 1;
}

/** `[{ t, k, line, col, nl }]`, `k` being word, string, number, bracket or operator. */
export function cut(text) {
    const out = [], n = text.length;
    let line = 0, start = 0, nl = true, i = 0;
    while (i < n) {
        const c = text.charCodeAt(i);
        if (c === 10) { line++; nl = true; start = ++i; continue; }
        const kind = c < 128 ? CLASS[c] : WORD;
        if (kind === SPACE) { i++; continue; }
        const from = i;
        let j = i + 1, k = 'operator', many = false;
        if (kind === WORD) {
            j = wordEnd(text, j); k = 'word';
            // u8"..." and R"(...)" begin like names.
            const q = j - i < 4 ? text.charCodeAt(j) : 0;
            if (q === 34 || q === 39) {
                const t = text.slice(i, j), e = q === 34 && RAW.test(t) ? rawEnd(text, j) : WIDE.test(t) ? quotedEnd(text, j) : -1;
                if (e > 0) { j = e; k = 'string'; many = true; }
            }
        } else if (kind === QUOTE) { j = quotedEnd(text, i); k = 'string'; many = true; } else if (kind === BRACKET) k = 'bracket';
        else if (kind === DIGIT || (c === 46 && CLASS[text.charCodeAt(j)] === DIGIT)) {
            // 1'000u, 0x1.8p-3, 1e+5
            k = 'number';
            for (;;) {
                const d = text.charCodeAt(j);
                if (d === 43 || d === 45) { const e = text.charCodeAt(j - 1) | 32; if (e !== 101 && e !== 112) break; j++; } else if (d === 46) j++; else if (d === 39) { const e = wordEnd(text, j + 1); if (e === j + 1) break; j = e; } else { const e = wordEnd(text, j); if (e === j) break; j = e; }
            }
        } else if (c === 47) {
            const d = text.charCodeAt(j);
            if (d === 47) { for (j = i; ;) { j = text.indexOf('\n', j); if (j < 0) { j = n; break; } if (text.charCodeAt(j - 1) !== 92) break; j++; } k = ''; many = true; } else if (d === 42) { j = text.indexOf('*/', i + 2); j = j < 0 ? n : j + 2; k = ''; many = true; } else j = signEnd(text, i, c);
        } else j = signEnd(text, i, c);
        if (k) { out.push({ t: j === from + 1 && c < 128 ? ONE[c] : text.slice(from, j), k, line, col: from - start, nl }); nl = false; }
        if (many) for (let q = text.indexOf('\n', from); q >= 0 && q < j; q = text.indexOf('\n', q + 1)) { line++; start = q + 1; }
        i = j;
    }
    return out;
}

const DIRECTIVE = /^[ \t]*#[ \t]*([a-z_]*)(.*)/;
/** How many brackets some lines leave open; strings and comments do not count. */
function level(lines, lo, hi) {
    let n = 0;
    for (let i = lo; i < hi; i++) {
        if (!/[{}]/.test(lines[i])) continue;
        for (const c of lines[i].replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\/\/.*/g, '')) if (c === '{') n++; else if (c === '}') n--;
    }
    return n;
}

/** The text without its directives, line for line as it was, and what it includes: `[{ from, line }]`, `from` with its < > where it had them. */
export function directives(text) {
    const includes = [];
    if (!text.includes('#')) return { text, includes };
    const lines = text.split('\n'), open = [], drop = (lo, hi) => { for (let i = lo; i < hi; i++) lines[i] = ''; };
    const shut = (i) => { const o = open[open.length - 1]; if (!o) return; if (o.off || (o.kept && level(lines, o.at, i))) drop(o.at, i); else o.kept = true; };
    for (let i = 0; i < lines.length; i++) {
        const s = lines[i], m = s.includes('#') ? DIRECTIVE.exec(s) : null;
        if (!m) continue;
        const [, word, rest] = m;
        if (word === 'include' || word === 'import') { const f = /^\s*(?:"([^"]+)"|(<[^>]+>))/.exec(rest); if (f && !open.some((o) => o.off)) includes.push({ from: f[1] || f[2], line: i }); }
        else if (word === 'if' || word === 'ifdef' || word === 'ifndef') open.push({ at: i + 1, off: word === 'if' && /^\s*(?:0|false)\s*(?:\/|$)/.test(rest), kept: false });
        else if (word === 'elif' || word === 'else') { shut(i); const o = open[open.length - 1]; if (o) { o.at = i + 1; o.off = false; } } else if (word === 'endif') { shut(i); open.pop(); }
        // A #define goes on for as long as its lines end with a backslash.
        while (/\\\r?$/.test(lines[i]) && i + 1 < lines.length) lines[i++] = '';
        lines[i] = '';
    }
    return { text: lines.join('\n'), includes };
}
