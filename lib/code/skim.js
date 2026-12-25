// skim.js — a file read quickly for its names: the words that are code and not in a
// comment or a string, what is defined where, and what each call is given. For an
// index of many files (names.js), where the lexer, which colours, does too much.
//
// It reads the text and not a program: which of two things of one name is meant it
// does not know. Words inside a Python f-string are not seen.

import { nameAt } from './structure.js';

const C_LIKE = ['c', 'cpp', 'glsl', 'wgsl', 'brokernel', 'java', 'csharp', 'rust', 'go'], JS = ['javascript', 'typescript', 'tsx'];

/** The languages that can be skimmed, by name. */
export const SKIMMED = new Set([...JS, ...C_LIKE, 'python']);

const DQ = '"(?:[^"\\\\\\n]|\\\\[\\s\\S])*"?', SQ = "'(?:[^'\\\\\\n]|\\\\[\\s\\S])*'?", CHAR = "'(?:[^'\\\\\\n]|\\\\[^\\n]{1,9}?)'";
const SLASHES = '//[^\\n]*|/\\*[\\s\\S]*?(?:\\*/|$)', TRIPLE = '"""[\\s\\S]*?(?:"""|$)';
const STRINGS = {
    python: `[rRbBuUfFtT]{0,2}(?:${TRIPLE}|'''[\\s\\S]*?(?:'''|$)|${DQ}|${SQ})`,
    rust: `b?r(?:"[^"]*"?|#"[\\s\\S]*?(?:"#|$)|##"[\\s\\S]*?(?:"##|$))|b?${DQ}|b?${CHAR}`,
    go: `${DQ}|\`[^\`]*\`?|${CHAR}`, java: `${TRIPLE}|${DQ}|${CHAR}`, csharp: `[$@]*@[$@]*"(?:[^"]|"")*"?|${TRIPLE}|${DQ}|${CHAR}`,
};
const WORD = '[A-Za-z_$\\u0080-\\uffff][\\w$\\u0080-\\uffff]*';

const specs = new Map();

// Groups: 1 a comment, 2 a string, 3 a word, 4 a number, 5 how a raw string of C++ begins, 6 a mark.
function specOf(name) {
    let spec = specs.get(name);
    if (spec) return spec;
    const js = JS.includes(name), strings = js ? `${DQ}|${SQ}` : STRINGS[name] || `${DQ}|${CHAR}`;
    const parts = [name === 'python' ? '#[^\\n]*' : SLASHES, strings, js ? '#?' + WORD : WORD, "\\d(?:'?[\\w.])*", '(?:u8|[uUL])?R"[^\\s()\\\\"]{0,16}\\(', js ? '[(){}\\[\\],`/]' : '[(){}\\[\\],]'];
    // The raw string before the word, or its R would be one.
    const order = [0, 4, 1, 2, 3, 5], group = [0, 4, 1, 2, 3, 5].map((k) => k + 1);
    specs.set(name, spec = { js, re: new RegExp(order.map((k) => `(${name === 'cpp' || k !== 4 ? parts[k] : '(?!)'})`).join('|'), 'g'), group });
    return spec;
}

const REGEXP = /\/(?![*/])(?:[^\\/[\n]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[a-z]*/y;
const BEFORE_REGEXP = /^(?:return|typeof|case|in|of|delete|void|throw|new|else|do|yield|await|instanceof)$/;
const TEMPLATE = /`|\$\{|\\[\s\S]/g;

/**
 * The words and brackets of a text: { text, at, end, kind }, three lists with where each
 * begins and ends, and 0 for a word or the character code of a mark: one of ( ) [ ] { } ,
 * It is a generator, which yields now and then so that a long file can be read in pieces.
 */
export function* skim(text, language) {
    const { js, re, group } = specOf(language), at = [], end = [], kind = [], held = [];
    const add = (a, b, k) => { at.push(a); end.push(b); kind.push(k); };
    let pos = 0, depth = 0, n = 0;
    // Past the text of a template string: to its end, or into the next ${.
    const template = (from) => {
        TEMPLATE.lastIndex = from;
        for (let m = TEMPLATE.exec(text); m; m = TEMPLATE.exec(text)) {
            if (m[0] === '`') return m.index + 1;
            if (m[0] !== '${') continue;
            held.push(depth);
            depth = 0;
            add(m.index + 1, m.index + 2, 123);
            return m.index + 2;
        }
        return text.length;
    };
    const wantsValue = (a) => {
        let i = a - 1;
        while (i >= 0 && (text[i] === ' ' || text[i] === '\t' || text[i] === '\n')) i--;
        // Not after <: that is the end of an element far more often than a comparison.
        if (i < 0 || '([{,;=:!&|?+-*%>~^'.includes(text[i])) return true;
        const last = at.length - 1;
        return last >= 0 && end[last] === i + 1 && !kind[last] && BEFORE_REGEXP.test(text.slice(at[last], end[last]));
    };
    for (;;) {
        // Other texts may be skimmed between two pieces of this one.
        re.lastIndex = pos;
        const m = re.exec(text);
        if (!m) break;
        const a = m.index, b = pos = a + m[0].length;
        if ((++n & 511) === 0) yield;
        let g = 1;
        while (m[g] === undefined) g++;
        g = group[g - 1];
        if (g === 3) add(a, b, 0);
        else if (g === 5) {
            const close = ')' + m[0].slice(m[0].indexOf('"') + 1, -1) + '"', e = text.indexOf(close, b);
            pos = e < 0 ? text.length : e + close.length;
        } else if (g === 6) {
            const c = m[0];
            if (c === '`') pos = template(b);
            else if (c === '/') {
                if (!wantsValue(a)) continue;
                REGEXP.lastIndex = a;
                const r = REGEXP.exec(text);
                if (r) pos = a + r[0].length;
            } else {
                add(a, b, c.charCodeAt(0));
                if (c === '{') depth++;
                else if (c === '}') {
                    if (!depth && held.length) { depth = held.pop(); pos = template(b); } else if (depth) depth--;
                }
            }
        }
    }
    return { text, at, end, kind };
}

const isOpen = (k) => k === 40 || k === 91 || k === 123, isClose = (k) => k === 41 || k === 93 || k === 125;

/** The token that closes the bracket at token i, or -1; `comma(k)` hears of the commas right inside it. */
export function closing(s, i, comma = null) {
    let depth = 0;
    for (let k = i; k < s.kind.length; k++) {
        const c = s.kind[k];
        if (isOpen(c)) depth++;
        else if (isClose(c)) { if (!--depth) return k; } else if (c === 44 && depth === 1 && comma) comma(k);
    }
    return -1;
}

/** The first token at or after an offset. */
export function tokenAt(s, pos) {
    let a = 0, b = s.at.length;
    while (a < b) { const mid = (a + b) >> 1; if (s.at[mid] < pos) a = mid + 1; else b = mid; }
    return a;
}

const BRACES = new Set([...JS, 'c', 'cpp', 'java', 'csharp', 'glsl']);
const BODY = /\s*(?:\{|:|=>|->|const\b|noexcept\b|override\b|final\b|requires\b|where\b|throws\b|try\b|$)/y;
const LABEL = /^\s*(?:#\s*(?:if|ifdef|ifndef|else|elif|endif|define|undef|include|pragma|region|endregion|error|line)\b|(?:public|private|protected|default|case\b[^:]*|\w+)\s*:\s*$)/;

// A line that looks like the start of a function may be a call with a function in it: what
// comes after its closing bracket tells.
function isBody(s, name) {
    const open = name + 1;
    if (s.kind[open] !== 40) return true;
    const close = closing(s, open);
    if (close < 0) return false;
    BODY.lastIndex = s.end[close];
    return BODY.test(s.text);
}

/**
 * What a skimmed text defines, by its language's outline patterns: [{ name, kind, line,
 * col, end, within }], lines from 0, `end` the last line of it, `within` the name of what
 * it is in. A generator, as skim() is.
 */
export function* definitions(s, lang) {
    const { text, at } = s, out = [], stack = [], python = lang.name === 'python', count = at.length;
    let i = 0, line = 0, last = 0;
    for (let from = 0; from <= text.length; line++) {
        let to = text.indexOf('\n', from);
        if (to < 0) to = text.length;
        if ((line & 255) === 255) yield;
        while (i < count && at[i] < from) i++;
        // Lines without code, those of comments say, begin and end nothing.
        if (i < count && at[i] < to) {
            let indent = 0, p = from;
            for (; text[p] === ' ' || text[p] === '\t'; p++) indent += text[p] === '\t' ? 4 - (indent % 4) : 1;
            const c = text[p], row = text.slice(from, Math.min(to, from + 2000)).trimEnd();
            while (stack.length) {
                const top = stack[stack.length - 1];
                if (indent > top.indent || c === ')' || c === ']' || c === '{' || (!python && LABEL.test(row))) break;
                top.end = c === '}' && indent === top.indent ? line : last;
                stack.pop();
            }
            last = line;
            for (const [re, kind] of lang.outline || []) {
                const m = re.exec(row);
                if (!m || !m[1]) continue;
                let name = m[1].trim(), col = nameAt(m), within = stack.length ? stack[stack.length - 1].name : '', what = kind;
                if (name.includes('::')) { const cut = name.lastIndexOf('::'); within = name.slice(0, cut); col += cut + 2; name = name.slice(cut + 2); }
                if (/^\s*(?:unsafe\s+)?impl\b/.test(row)) {
                    // What it is of: `impl<T> Trait for Name<T>`.
                    const of = /(?:.*\bfor\s+)?&?\s*(?:mut\s+)?(?:\w+::)*(\w+)/.exec(name);
                    if (!of) break;
                    col += of.index + of[0].length - of[1].length;
                    name = of[1];
                    what = 'impl';
                    within = '';
                }
                if (name[0] === '~') { name = name.slice(1); col++; }
                const t = tokenAt(s, from + col);
                // A comment or a string looks like it.
                if (at[t] !== from + col || s.kind[t]) break;
                if (BRACES.has(lang.name) && (kind === 'method' || kind === 'function') && !isBody(s, t)) continue;
                const d = { name, kind: what, line, col, end: line, within, indent };
                out.push(d);
                stack.push(d);
                break;
            }
        }
        from = to + 1;
    }
    for (const d of stack) d.end = Math.max(d.end, last);
    return out;
}

const FUNCTIONS = new Set(['function', 'method']);

/** What a line is in: the innermost function, else the innermost of anything, or null. */
export function ownerOf(defs, line) {
    let best = null;
    for (const d of defs) {
        if (d.line > line) break;
        if (d.end >= line && (FUNCTIONS.has(d.kind) || !best || !FUNCTIONS.has(best.kind))) best = d;
    }
    return best;
}

const GENERIC = /(?:::)?<[\w\s,.<>[\]|&:*]*>\s*\(/y;
const WRITTEN = /\s*(?:(?:[-+*/%&|^]|\|\||&&|\?\?|<<|>>>?|\*\*)?=(?![=>])|\+\+|--)/y;

/**
 * The places where a skimmed text has a name: [{ line, col, text, kind, member, args }]:
 * kind 'definition', 'call', 'import', 'write' or 'read', `member` when it is one of
 * something (`a.name`), `args` the texts of what a call is given.
 */
export function sites(s, name, defs) {
    const { text, at, end, kind } = s, out = [];
    const defined = new Set(defs.filter((d) => d.name === name).map((d) => `${d.line}:${d.col}`));
    let line = 0, start = 0;
    for (let i = 0; i < at.length; i++) {
        if (kind[i] || end[i] - at[i] !== name.length || !text.startsWith(name, at[i])) continue;
        const pos = at[i];
        for (let next = text.indexOf('\n', start); next >= 0 && next < pos; next = text.indexOf('\n', start)) { start = next + 1; line++; }
        let stop = text.indexOf('\n', pos);
        if (stop < 0) stop = text.length;
        const row = text.slice(start, Math.min(stop, start + 2000)), before = text.slice(Math.max(start, pos - 60), pos).trimEnd();
        const site = { line, col: pos - start, text: row, kind: 'read', member: /(?:\.|->|::)$/.test(before) && !before.endsWith('...'), args: null };
        out.push(site);
        if (defined.has(`${line}:${site.col}`)) { site.kind = 'definition'; continue; }
        if (/^\s*(?:import\b|from\b|export\s*[{*]|using\b|use\b)/.test(row)) { site.kind = 'import'; continue; }
        let open = -1;
        if (kind[i + 1] === 40 && /^\s*!?\s*(?:\?\.)?\s*$/.test(text.slice(end[i], at[i + 1]))) open = i + 1;
        else if (text[end[i]] === '<' || text[end[i]] === ':') {
            GENERIC.lastIndex = end[i];
            const m = GENERIC.exec(text);
            if (m) open = tokenAt(s, end[i] + m[0].length - 1);
        }
        if (open >= 0) {
            site.kind = 'call';
            const cuts = [at[open] + 1], close = closing(s, open, (k) => cuts.push(at[k] + 1));
            cuts.push((close < 0 ? stop : at[close]) + 1);
            site.args = cuts.slice(0, -1).map((a, k) => text.slice(a, cuts[k + 1] - 1).trim());
            // A comma after the last, or nothing at all.
            if (!site.args[site.args.length - 1]) site.args.pop();
            continue;
        }
        WRITTEN.lastIndex = end[i];
        if (WRITTEN.test(text) || /(?:\+\+|--)$/.test(before)) site.kind = 'write';
    }
    return out;
}

const NOTHING = new Set(['null', 'undefined', 'nullptr', 'NULL', 'None', 'nil', 'void 0', 'std::nullopt', 'nullopt']);
const spellings = (want) => (NOTHING.has(want) ? NOTHING : new Set([want]));

/** Whether what a call is given is a value: 'yes', 'maybe' for one side of a choice (`a || null`), or ''. */
export function isGiven(arg, want) {
    const wanted = spellings(want), bare = arg.replace(/^\(+|\)+$/g, '').trim();
    if (wanted.has(arg) || wanted.has(bare)) return 'yes';
    return /\|\||\?/.test(arg) && arg.split(/\|\||\?\?|[?:]/).some((p) => wanted.has(p.replace(/^[\s(]+|[\s)]+$/g, ''))) ? 'maybe' : '';
}

/** Where, in some lines, a variable is given a value: the line (from 0) of the last such place, or -1. */
export function givenIn(lines, variable, want) {
    const all = [...spellings(want)].map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    const re = new RegExp(`(?<![\\w$.])${variable.replace(/\$/g, '\\$&')}\\s*(?::[^=,()]*)?=\\s*(?:${all})(?![\\w$.(])`);
    for (let i = lines.length - 1; i >= 0; i--) if (re.test(lines[i])) return i;
    return -1;
}

/** `load(null)`, `load(_, null)` or `load(..., null)` as { name, args, anywhere }: _ is anything, ... any place; null when it is no such thing. */
export function parseCall(text) {
    const m = /^\s*(?:[\w$]+(?:\.|::|->))*(#?[\w$]+)\s*\(([\s\S]*?)\)?\s*$/.exec(text);
    if (!m) return null;
    let args = m[2].trim() ? m[2].split(',').map((a) => a.trim()) : [];
    const anywhere = args[0] === '...';
    if (anywhere) args = args.slice(1);
    return { name: m[1], args, anywhere };
}
