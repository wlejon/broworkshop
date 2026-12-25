// lib/diagram/from-code/scan.js — JavaScript, TypeScript, Python and Rust cut into tokens
// by hand-written loops over the letters: words, strings, numbers, brackets and signs,
// comments left out. It knows what the readers beside it ask of a token and no more, which
// is why it is many times faster than the editor's lexer that lexed.js uses.
//
// A token is { t, k, line, col, nl }: text, kind, place, and whether it is the first of its
// line. A string is one token with its quotes, over however many lines; one with holes in it
// (`a${b}c`, f"a{b}c") is a string for each part, with what is in the holes between brackets.
// Kinds: word, type (begins with a capital), keyword, control, property (after a dot), string,
// number, regexp, bracket, operator, punctuation, and tag and attribute in JSX.

/** What a letter below 128 can begin; all above are parts of words. */
export const WORD = 1, DIGIT = 2, SPACE = 3, BRACKET = 4, QUOTE = 5;
export const CLASS = new Uint8Array(128);
for (let c = 0; c < 128; c++) {
    const s = String.fromCharCode(c);
    CLASS[c] = /[A-Za-z_$]/.test(s) ? WORD : /\d/.test(s) ? DIGIT : c === 32 || (c > 8 && c < 14 && c !== 10) ? SPACE : '()[]{}'.includes(s) ? BRACKET : s === '"' || s === "'" ? QUOTE : 0;
}
/** Each letter below 128 as a text of its own. */
export const ONE = Array.from({ length: 128 }, (_, c) => String.fromCharCode(c));
const LF = 10, OPEN = 123, SHUT = 125, BACK = 92;

export const begins = (c) => c > 127 || CLASS[c] === WORD;
const digit = (c) => c > 47 && c < 58;
/** Where the word that begins before i ends. */
export function wordEnd(text, i) { for (;;) { const c = text.charCodeAt(i); if (c > 127 || CLASS[c] === WORD || CLASS[c] === DIGIT) i++; else return i; } }
const lineEnd = (text, i) => { const j = text.indexOf('\n', i); return j < 0 ? text.length : j; };
/** The next letter on the line that is no space, or 10. */
function after(text, i) { for (;; i++) { const c = text.charCodeAt(i); if (c === 32 || c === 9) continue; return c === 13 || c !== c ? LF : c; } }

/** Where a number ends. `0..5` and `1.max(2)` end before the dot. */
function numberEnd(text, i) {
    let j = i;
    const second = text.charCodeAt(i + 1) | 32;
    if (text.charCodeAt(i) === 48 && (second === 120 || second === 98 || second === 111)) return wordEnd(text, i + 2);
    const digits = (k) => { while (digit(text.charCodeAt(k)) || text.charCodeAt(k) === 95) k++; return k; };
    j = digits(j);
    if (text.charCodeAt(j) === 46) { const c = text.charCodeAt(j + 1); if (digit(c)) j = digits(j + 1); else if (c !== 46 && !begins(c)) j++; }
    if ((text.charCodeAt(j) | 32) === 101) { const s = text.charCodeAt(j + 1), k = s === 43 || s === 45 ? j + 2 : j + 1; if (digit(text.charCodeAt(k))) j = digits(k); }
    return wordEnd(text, j);
}

// + - * % & | ^ ~, which stand together as one sign.
const RUN = new Uint8Array(128);
for (const s of '+-*%&|^~') RUN[s.charCodeAt(0)] = 1;
/** Where the sign that begins here ends: `===`, `=>`, `??=`, `&&`, `+=`; < and > stand alone, for they are brackets too. */
function signEnd(text, i, c) {
    let j = i + 1, d = text.charCodeAt(j);
    if (c === 61) { if (d === 62) return j + 1; while (text.charCodeAt(j) === 61) j++; return j; }
    if (c === 33 || c === 60 || c === 62) { while (text.charCodeAt(j) === 61) j++; return j; }
    if (c === 58 || c === 64) return j;
    if (c === 63) { if (d !== 63) return j; return text.charCodeAt(j + 1) === 61 ? j + 2 : j + 1; }
    if (c === 47 && d === 47) d = text.charCodeAt(++j);
    while (RUN[d] === 1) d = text.charCodeAt(++j);
    return d === 61 ? j + 1 : j;
}
const SIGNS = new Uint8Array(128);
for (const s of '=!<>:@?+-*/%&|^~') SIGNS[s.charCodeAt(0)] = 1;

const kinds = (sets) => { const m = new Map(); for (const [k, list] of Object.entries(sets)) for (const w of list.split(' ')) m.set(w, k); return m; };

// --- JavaScript and TypeScript -------------------------------------------------------------------

const JS = { keyword: 'const let var function class extends new delete typeof instanceof in of void static get set async import export from as default debugger with', control: 'if else for while do switch case break continue return throw try catch finally await yield' };
const JS_WORDS = kinds(JS), TS_WORDS = kinds({ type: 'string number boolean any unknown never object symbol bigint', ...JS, keyword: `${JS.keyword} interface type enum namespace module declare abstract implements private public protected readonly keyof infer is satisfies override asserts unique` });
/** Words that are names where one is used. */
const PLACED = new Set('get set of from as type async static is module namespace declare abstract readonly default asserts unique infer override public private protected'.split(' '));
const ENDS_NAME = new Uint8Array(128);
for (const s of '\n=.,;)]:?+-*/<>&|') ENDS_NAME[s.charCodeAt(0)] = 1;

// Where one is: in code, in { } within something else, in a template string, in the tag of an element, between its tags.
const CODE = 0, BRACE = 1, TEXT = 2, TAG = 3, INSIDE = 4;
const GENERIC = /<[\w$]+(?:\s*,|\s+extends\b)/y;

/** Whether a value can come next, so that / begins a pattern and < an element. */
function expects(p) {
    if (!p) return true;
    const { k } = p;
    if (k === 'keyword' || k === 'control' || k === 'punctuation') return true;
    if (k === 'operator') return p.t !== '++' && p.t !== '--';
    return k === 'bracket' && (p.t === '(' || p.t === '[' || p.t === '{');
}
/** Where the pattern that begins with this / ends, or -1 when it is none. */
function patternEnd(text, i) {
    for (let j = i + 1, set = false; ; j++) {
        const c = text.charCodeAt(j);
        if (c === LF || c !== c) return -1;
        if (c === BACK) j++; else if (c === 91) set = true; else if (c === 93) set = false; else if (c === 47 && !set) return wordEnd(text, j + 1);
    }
}

/** `ts` knows TypeScript's words, `jsx` elements. Stops after line `last`. */
export function scanJs(text, { ts = false, jsx = true } = {}, last = Infinity) {
    const out = [], n = text.length, outer = [], known = ts ? TS_WORDS : JS_WORDS;
    let i = text.startsWith('#!') ? lineEnd(text, 0) : 0, line = 0, start = 0, nl = true, mode = CODE, prev = null;
    while (i < n) {
        const c = text.charCodeAt(i);
        if (mode === TEXT || (c === 96 && mode <= BRACE)) {
            const from = i, at = line, col = i - start;
            let j = mode === TEXT ? i : i + 1, how = 0;
            for (; j < n; j++) {
                const q = text.charCodeAt(j);
                if (q === LF) { line++; start = j + 1; } else if (q === BACK) { j++; if (text.charCodeAt(j) === LF) { line++; start = j + 1; } } else if (q === 96) { j++; how = 1; break; } else if (q === 36 && text.charCodeAt(j + 1) === OPEN) { how = 2; break; }
            }
            if (j > from) { out.push(prev = { t: text.slice(from, j), k: 'string', line: at, col, nl }); nl = false; }
            if (how === 2) {
                if (mode !== TEXT) outer.push(mode);
                outer.push(TEXT); mode = BRACE;
                out.push(prev = { t: '{', k: 'bracket', line, col: j + 1 - start, nl: false });
                i = j + 2;
            } else { if (mode === TEXT) mode = outer.pop(); i = j; }
            continue;
        }
        if (c === LF) { if (++line > last) break; start = ++i; if (mode <= BRACE) nl = true; continue; }
        const kind = c < 128 ? CLASS[c] : WORD;
        if (kind === SPACE) { i++; continue; }
        const col = i - start;
        if (mode > TEXT) {
            // In a tag, or between two: only { } leads back to code.
            if (c === OPEN) { out.push(prev = { t: '{', k: 'bracket', line, col, nl: false }); outer.push(mode); mode = BRACE; i++; continue; }
            if (mode === INSIDE) {
                if (c !== 60) { i++; continue; }
                if (text.charCodeAt(i + 1) !== 47) { out.push(prev = { t: '<', k: 'tag', line, col, nl: false }); outer.push(INSIDE); mode = TAG; i++; continue; }
                let j = text.indexOf('>', i);
                j = j < 0 ? n : j + 1;
                out.push(prev = { t: text.slice(i, j), k: 'tag', line, col, nl: false }); mode = outer.pop(); i = j; continue;
            }
            if (c === 62) { out.push(prev = { t: '>', k: 'tag', line, col, nl: false }); mode = INSIDE; i++; continue; }
            if (c === 47 && text.charCodeAt(i + 1) === 62) { out.push(prev = { t: '/>', k: 'tag', line, col, nl: false }); mode = outer.pop(); i += 2; continue; }
            if (kind === QUOTE) {
                let j = text.indexOf(ONE[c], i + 1);
                j = j < 0 ? n : j + 1;
                out.push(prev = { t: text.slice(i, j), k: 'string', line, col, nl: false });
                for (let q = text.indexOf('\n', i); q >= 0 && q < j; q = text.indexOf('\n', q + 1)) { line++; start = q + 1; }
                i = j; continue;
            }
            if (kind === WORD) {
                let j = wordEnd(text, i);
                for (let q = text.charCodeAt(j); q === 45 || q === 46 || q === 58; q = text.charCodeAt(j)) j = wordEnd(text, j + 1);
                out.push(prev = { t: text.slice(i, j), k: prev.t !== '<' ? 'attribute' : c > 64 && c < 91 ? 'type' : 'tag', line, col, nl: false }); i = j; continue;
            }
            if (c === 61) out.push(prev = { t: '=', k: 'operator', line, col, nl: false });
            i++; continue;
        }
        let j = i + 1, k = '';
        if (kind === WORD || (c === 35 && begins(text.charCodeAt(j)))) {
            j = wordEnd(text, j);
            const t = text.slice(i, j), big = c > 64 && c < 91;
            if (prev && (prev.t === '.' || prev.t === '?.')) k = big ? 'type' : 'property';
            else {
                k = known.get(t) || (big ? 'type' : 'word');
                if (k === 'keyword' && PLACED.has(t)) { const d = after(text, j); if (d === 40 ? t !== 'async' : ENDS_NAME[d] === 1 && !(t === 'default' && d === 58)) k = 'word'; }
            }
            out.push(prev = { t, k, line, col, nl }); nl = false; i = j; continue;
        }
        if (kind === BRACKET) {
            if (c === OPEN) { outer.push(mode); mode = BRACE; } else if (c === SHUT && mode === BRACE) mode = outer.pop();
            k = 'bracket';
        } else if (kind === QUOTE) {
            const at = line;
            for (; j < n; j++) { const q = text.charCodeAt(j); if (q === c) { j++; break; } if (q === LF) break; if (q === BACK) { j++; if (text.charCodeAt(j) === 13) j++; if (text.charCodeAt(j) === LF) { line++; start = j + 1; } } }
            out.push(prev = { t: text.slice(i, j), k: 'string', line: at, col, nl }); nl = false; i = j; continue;
        } else if (kind === DIGIT || (c === 46 && digit(text.charCodeAt(j)))) { j = numberEnd(text, i); k = 'number'; } else if (c === 47) {
            const d = text.charCodeAt(j);
            if (d === 47) { i = lineEnd(text, j); continue; }
            if (d === 42) {
                j = text.indexOf('*/', i + 2);
                j = j < 0 ? n : j + 2;
                for (let q = text.indexOf('\n', i); q >= 0 && q < j; q = text.indexOf('\n', q + 1)) { line++; start = q + 1; nl = true; }
                i = j; continue;
            }
            const e = expects(prev) ? patternEnd(text, i) : -1;
            if (e > 0) { j = e; k = 'regexp'; } else { if (d === 61) j++; k = 'operator'; }
        } else if (c === 60 && jsx && (begins(text.charCodeAt(j)) || text.charCodeAt(j) === 62) && expects(prev) && !generic(text, i)) { k = 'tag'; outer.push(mode); mode = TAG; } else if (c === 46) {
            if (text.charCodeAt(j) === 46) { while (j < i + 3 && text.charCodeAt(j) === 46) j++; k = 'operator'; } else k = 'punctuation';
        } else if (c === 63 && text.charCodeAt(j) === 46 && !digit(text.charCodeAt(j + 1))) { j++; k = 'punctuation'; } else if (c === 44 || c === 59) k = 'punctuation';
        else if (c === 64 && begins(text.charCodeAt(j))) { j = wordEnd(text, j); while (text.charCodeAt(j) === 46) j = wordEnd(text, j + 1); i = j; continue; } else if (c < 128 && SIGNS[c] === 1) { j = signEnd(text, i, c); k = 'operator'; } else { i++; continue; }
        out.push(prev = { t: j === i + 1 ? ONE[c] : text.slice(i, j), k, line, col, nl }); nl = false; i = j;
    }
    return out;
}
/** `<T,>(x) => x` and `<T extends A>` of TypeScript are no elements. */
function generic(text, i) { GENERIC.lastIndex = i; return GENERIC.test(text); }

// --- Python ------------------------------------------------------------------------------------------

const PY_WORDS = kinds({ keyword: 'and as class def del from global import in is lambda nonlocal not or', control: 'assert async await break case continue elif else except finally for if match pass raise return try while with yield' });
const PREFIX = /^(?:[rR]?[bB]|[bB][rR]|[uUrR]|[rR]?[fFtT]|[fFtT][rR])$/;

export function scanPython(text, last = Infinity) {
    const out = [], n = text.length, outer = [], strings = [];
    // `f` is the string with holes one is in: { q, close, long, deep }.
    let i = 0, line = 0, start = 0, nl = true, mode = CODE, prev = null, f = null, lead = -1;
    while (i < n) {
        const c = text.charCodeAt(i);
        if (mode === TEXT) {
            const from = lead < 0 ? i : lead, at = line, col = from - start;
            let j = i, how = 0;
            lead = -1;
            for (; j < n; j++) {
                const q = text.charCodeAt(j);
                if (q === BACK) { j++; if (text.charCodeAt(j) === LF) { line++; start = j + 1; } } else if (q === LF) { if (!f.long) break; line++; start = j + 1; } else if (q === f.q && (!f.long || text.startsWith(f.close, j))) { j += f.close.length; break; } else if (q === OPEN) { if (text.charCodeAt(j + 1) !== OPEN) { how = 1; break; } j++; }
            }
            if (j > from) { out.push(prev = { t: text.slice(from, j), k: 'string', line: at, col, nl }); nl = false; }
            if (how) { out.push(prev = { t: '{', k: 'bracket', line, col: j - start, nl: false }); outer.push(TEXT); mode = BRACE; f.deep = 0; i = j + 1; } else { mode = outer.pop(); f = strings.pop(); i = j; }
            continue;
        }
        if (c === LF) {
            if (++line > last) break;
            start = ++i; nl = true;
            // A hole that is not closed ends with its string.
            while (f && !f.long) { while (mode !== TEXT) mode = outer.pop(); mode = outer.pop(); f = strings.pop(); }
            continue;
        }
        const kind = c < 128 ? CLASS[c] : WORD;
        if (kind === SPACE) { i++; continue; }
        const col = i - start;
        let j = i + 1, k = '', quote = kind === QUOTE ? i : -1;
        if (kind === WORD) {
            j = wordEnd(text, j);
            const t = text.slice(i, j), d = text.charCodeAt(j);
            if (j - i < 3 && (d === 34 || d === 39) && PREFIX.test(t)) quote = j;
            else {
                k = prev && prev.t === '.' ? 'word' : PY_WORDS.get(t) || 'word';
                if (k === 'control' && (t === 'match' || t === 'case')) { const q = after(text, j); if (q === 61 || q === 46 || q === 44 || q === 41) k = 'word'; }
                out.push(prev = { t, k, line, col, nl }); nl = false; i = j; continue;
            }
        }
        if (quote >= 0) {
            const q = text.charCodeAt(quote), long = text.charCodeAt(quote + 1) === q && text.charCodeAt(quote + 2) === q, close = long ? ONE[q] + ONE[q] + ONE[q] : ONE[q];
            j = quote + close.length;
            if (quote > i && /[fFtT]/.test(text.slice(i, quote))) { outer.push(mode); strings.push(f); f = { q, close, long, deep: 0 }; mode = TEXT; lead = i; i = j; if (j >= n) out.push(prev = { t: text.slice(lead), k: 'string', line, col, nl }); continue; }
            const at = line;
            for (; j < n; j++) { const e = text.charCodeAt(j); if (e === BACK) { j++; if (text.charCodeAt(j) === 13) j++; if (text.charCodeAt(j) === LF) { line++; start = j + 1; } } else if (e === LF) { if (!long) break; line++; start = j + 1; } else if (e === q && (!long || text.startsWith(close, j))) { j += close.length; break; } }
            out.push(prev = { t: text.slice(i, j), k: 'string', line: at, col, nl }); nl = false; i = j; continue;
        }
        if (c === 35) { i = lineEnd(text, i); continue; }
        if (kind === BRACKET) {
            if (c === OPEN) { outer.push(mode); mode = BRACE; } else if (c === SHUT) { if (mode === BRACE) mode = outer.pop(); } else if (f) f.deep += c === 40 || c === 91 ? 1 : -1;
            k = 'bracket';
        } else if (kind === DIGIT || (c === 46 && digit(text.charCodeAt(j)))) { j = numberEnd(text, i); k = 'number'; } else if (c === 46) {
            if (text.charCodeAt(j) === 46) { while (j < i + 3 && text.charCodeAt(j) === 46) j++; k = 'operator'; } else k = 'punctuation';
        } else if (c === 44 || c === 59) k = 'punctuation';
        else if (c === 45 && text.charCodeAt(j) === 62) { j++; k = 'punctuation'; } else if (c === 64 && nl && begins(text.charCodeAt(j))) { j = wordEnd(text, j); while (text.charCodeAt(j) === 46) j = wordEnd(text, j + 1); i = j; continue; } else if (c === 58 && f && !f.deep && mode === BRACE && outer[outer.length - 1] === TEXT) {
            // How what is in the hole is to be written: no code.
            for (let deep = 0; j < n; j++) { const q = text.charCodeAt(j); if (q === LF || q === f.q) break; if (q === OPEN) deep++; else if (q === SHUT && !deep--) break; }
            i = j; continue;
        } else if (c === BACK) { if (text.charCodeAt(j) === 13) j++; if (text.charCodeAt(j) === LF) { line++; start = ++j; } i = j; continue; } else if (c < 128 && SIGNS[c] === 1) { j = signEnd(text, i, c); k = 'operator'; } else { i++; continue; }
        out.push(prev = { t: j === i + 1 ? ONE[c] : text.slice(i, j), k, line, col, nl }); nl = false; i = j;
    }
    return out;
}

// --- Rust ----------------------------------------------------------------------------------------------

/** Lifetimes and attributes are left out like comments. */
export function scanRust(text) {
    const out = [], n = text.length;
    let i = 0, line = 0, start = 0, nl = true;
    // Past what ends at j, counting its lines.
    const past = (j) => { for (let q = text.indexOf('\n', i); q >= 0 && q < j; q = text.indexOf('\n', q + 1)) { line++; start = q + 1; } i = j; };
    const string = (from, j) => { out.push({ t: text.slice(from, j), k: 'string', line, col: from - start, nl }); nl = false; past(j); };
    const closing = (j) => { for (; j < n; j++) { const q = text.charCodeAt(j); if (q === BACK) j++; else if (q === 34) return j + 1; } return n; };
    while (i < n) {
        const c = text.charCodeAt(i);
        if (c === LF) { line++; start = ++i; nl = true; continue; }
        const kind = c < 128 ? CLASS[c] : WORD;
        if (kind === SPACE) { i++; continue; }
        const col = i - start;
        let j = i + 1, k = '';
        if (kind === WORD) {
            j = wordEnd(text, j);
            const d = text.charCodeAt(j);
            if ((d === 34 || d === 35 || d === 39) && j - i < 3) {
                const t = text.slice(i, j);
                if (d === 34 && (t === 'b' || t === 'c')) { string(i, closing(j + 1)); continue; }
                if (d === 39 && t === 'b') { const e = text.indexOf("'", text.charCodeAt(j + 1) === BACK ? j + 3 : j + 2); string(i, e < 0 ? n : e + 1); continue; }
                if (d !== 39 && (t === 'r' || t === 'br' || t === 'cr')) {
                    let q = j;
                    while (text.charCodeAt(q) === 35) q++;
                    if (text.charCodeAt(q) === 34) { const close = `"${text.slice(j, q)}`, e = text.indexOf(close, q + 1); string(i, e < 0 ? n : e + close.length); continue; }
                    // r#type is a name.
                    if (d === 35) { i = j + 1; continue; }
                }
            }
            out.push({ t: text.slice(i, j), k: 'word', line, col, nl }); nl = false; i = j; continue;
        }
        if (c === 34) { string(i, closing(j)); continue; }
        if (c === 39) {
            if (text.charCodeAt(j) === BACK) { const e = text.indexOf("'", j + 2); string(i, e < 0 ? n : e + 1); continue; }
            const wide = text.charCodeAt(j) >= 0xd800 && text.charCodeAt(j) < 0xdc00 ? 1 : 0;
            if (text.charCodeAt(j + 1 + wide) === 39) { string(i, j + 2 + wide); continue; }
            i = wordEnd(text, j); continue;
        }
        if (c === 47) {
            const d = text.charCodeAt(j);
            if (d === 47) { i = lineEnd(text, j); continue; }
            if (d === 42) {
                let deep = 1;
                for (j++; j < n && deep; j++) { const q = text.charCodeAt(j); if (q === 42 && text.charCodeAt(j + 1) === 47) { deep--; j++; } else if (q === 47 && text.charCodeAt(j + 1) === 42) { deep++; j++; } }
                const was = line;
                past(j);
                if (line > was) nl = true;
                continue;
            }
        }
        if (c === 35) {
            if (text.charCodeAt(j) === 33) j++;
            if (text.charCodeAt(j) !== 91) { i++; continue; }
            let deep = 0;
            for (; j < n; j++) { const q = text.charCodeAt(j); if (q === 34) j = closing(j + 1) - 1; else if (q === 91) deep++; else if (q === 93 && !--deep) { j++; break; } }
            past(j); continue;
        }
        if (kind === BRACKET) k = 'bracket';
        else if (kind === DIGIT) { j = numberEnd(text, i); k = 'number'; } else if (c === 46) { if (text.charCodeAt(j) === 46) { while (j < i + 3 && text.charCodeAt(j) === 46) j++; k = 'operator'; } else k = 'punctuation'; } else if (c === 44 || c === 59) k = 'punctuation';
        else if ((c === 45 && text.charCodeAt(j) === 62) || (c === 58 && text.charCodeAt(j) === 58)) { j++; k = 'punctuation'; } else if (c < 128 && SIGNS[c] === 1) { j = signEnd(text, i, c); k = 'operator'; } else { i++; continue; }
        out.push({ t: j === i + 1 ? ONE[c] : text.slice(i, j), k, line, col, nl }); nl = false; i = j;
    }
    return out;
}
