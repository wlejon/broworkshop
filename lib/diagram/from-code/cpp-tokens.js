// lib/diagram/from-code/cpp-tokens.js — a C or C++ file as tokens like those of
// tokens.js, cut by one pattern and not by the editor's lexer: a large repository
// is mostly this, and it is read many times faster so.
//
// The preprocessor is not run. Its lines are taken out; of an #if and its #else
// both sides are read where the later one closes what it opens, and the first alone where not.

const TOKEN = /[ \t\r\f\v]+|\/\/(?:[^\n\\]|\\[\s\S])*|\/\*[\s\S]*?(?:\*\/|$)|(?:u8|[uUL])?R"([^\s()\\"]*)\([\s\S]*?\)\1"|(?:u8|[uUL])?"(?:[^"\\\n]|\\[\s\S])*"?|(?:u8|[uUL])?'(?:[^'\\\n]|\\[\s\S])*'?|\.?\d(?:[eEpP][+-]|[\w.]|'\w)*|[A-Za-z_$\u0080-\uffff][\w$\u0080-\uffff]*|->\*?|::|<=>|\.\.\.|[<>]=|&&|\|\||[-+*\/%^&|!=]=|\+\+|--|<<=?|[\s\S]/y;

/** `[{ t, k, line, col, nl }]`, `k` being word, string, number, bracket or operator. */
export function cut(text) {
    const out = [], n = text.length;
    let line = 0, start = 0, nl = true, at = 0;
    while (at < n) {
        TOKEN.lastIndex = at;
        const m = TOKEN.exec(text);
        if (!m) break;
        const t = m[0], c = t.charCodeAt(0), from = at;
        at += t.length;
        if (c === 10) { line++; nl = true; start = at; continue; }
        if (c === 32 || (c > 8 && c < 14)) continue;
        let k = 'operator', many = false;
        if (c === 47 && t.length > 1 && t[1] !== '=') { k = ''; many = true; }
        else if (c === 34 || c === 39) { k = 'string'; many = true; }
        else if ((c > 96 && c < 123) || (c > 64 && c < 91) || c === 95 || c === 36 || c > 127) {
            // u8"..." and R"(...)" begin like names.
            const last = t.charCodeAt(t.length - 1);
            if ((c === 82 || c === 76 || c === 85 || c === 117) && (last === 34 || last === 39 || /["']/.test(t))) { k = 'string'; many = true; } else k = 'word';
        } else if ((c > 47 && c < 58) || (c === 46 && t.length > 1 && t !== '...')) k = 'number';
        else if (c === 40 || c === 41 || c === 91 || c === 93 || c === 123 || c === 125) k = 'bracket';
        if (k) { out.push({ t, k, line, col: from - start, nl }); nl = false; }
        if (many) for (let i = t.indexOf('\n'); i >= 0; i = t.indexOf('\n', i + 1)) { line++; start = from + i + 1; }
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
