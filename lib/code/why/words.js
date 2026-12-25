// words.js — a text of any language that is read here as words, numbers, strings and marks, and the few things that
// can be said of an expression from those alone.

import { tokensOf as native } from '../cpp/read.js';
import { tokensOf as script } from '../format/tokens.js';
import { tokensOf as go } from '../go/read.js';
import { parse } from '../js/parse.js';
import { tokensOf as python } from '../python/read.js';
import { kindOf } from '../source.js';

const TYPES = { name: 'word', word: 'word', number: 'number', string: 'string', template: 'string', regexp: 'string', mark: 'mark' };

// C++ is read with every > by itself, as templates end with it: here >= is one mark.
function whole(tokens) {
    const out = [];
    for (const t of tokens) { const last = out[out.length - 1]; if (t.value === '=' && last && last.value === '>' && last.end === t.start) out[out.length - 1] = { type: 'mark', value: '>=', start: last.start, end: t.end }; else out.push(t); }
    return out;
}

/** [{ type, value, start, end }], type 'word', 'number', 'string' or 'mark', without comments. */
export function wordsOf(text, file) {
    const kind = kindOf(file);
    if (kind === 'python') return python(text).tokens;
    if (kind === 'go') return go(text).tokens.filter((t) => !t.auto);
    if (kind === 'cpp') return whole(native(text).tokens);
    let all = null;
    if (kind === 'js') try { all = parse(text).tokens; } catch { /* half written, or types */ }
    if (!all) try { all = script(text, 'typescript').filter((t) => t.type !== 'comment' && t.type !== 'line'); } catch { return whole(native(text).tokens); }
    return all.map((t) => ({ type: TYPES[t.type] || 'string', value: t.value, start: t.start, end: t.end }));
}

/** The line, from 1, of an offset; and where a line begins. */
export function linesOf(text) {
    const starts = [0];
    for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
    return {
        count: starts.length,
        start: (line) => starts[line - 1] ?? text.length,
        end: (line) => (line < starts.length ? starts[line] - 1 : text.length),
        at(pos) { let a = 0, b = starts.length; while (b - a > 1) { const mid = (a + b) >> 1; if (starts[mid] <= pos) a = mid; else b = mid; } return a + 1; },
    };
}

export const spaced = (s) => s.replace(/\s+/g, ' ').trim();
export const cut = (s, most = 100) => (s.length > most ? `${s.slice(0, most - 3)}...` : s);
export const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

const OPEN = { '(': ')', '[': ']', '{': '}' };
/** The token that closes the bracket at `i`, or the last one. */
export function closing(t, i) {
    let depth = 0;
    for (let k = i; k < t.length; k++) if (t[k].type === 'mark') { if (OPEN[t[k].value]) depth++; else if (/^[)\]}]$/.test(t[k].value) && !--depth) return k; }
    return t.length - 1;
}

/** What stands between the bracket at `i` and its other half, taken apart at the commas: [[from, to)] in tokens. */
export function between(t, i) {
    const last = closing(t, i), out = [];
    let from = i + 1;
    for (let k = i + 1; k <= last; k++) {
        if (k === last || t[k].value === ',') { if (k > from) out.push([from, k]); from = k + 1; } else if (t[k].type === 'mark' && OPEN[t[k].value]) k = closing(t, k);
    }
    return out;
}

const NEVER = /^(?:await|async|break|case|catch|class|const|continue|def|defer|del|delete|do|elif|else|except|export|extends|final|finally|for|from|func|function|go|if|import|in|instanceof|is|lambda|let|new|not|and|or|of|pass|raise|range|return|static|struct|switch|throw|try|typeof|using|var|void|while|with|yield|null|undefined|true|false|None|True|False|nil|nullptr|NULL|int|char|bool|float|double|long|unsigned|auto|sizeof|static_cast|dynamic_cast|reinterpret_cast|const_cast)$/;
/** Whether a word can be the name of something. */
export const isName = (t) => !!t && t.type === 'word' && !NEVER.test(t.value);
/** Whether a token goes on with what stands before it: a.b, a->b, a::b, a?.b. */
export const joins = (t) => !!t && t.type === 'mark' && /^(?:\.|->|::|\?\.)$/.test(t.value);

/**
 * How the names between two tokens are used: [{ expr, names, how, prop, inner, optional, start }] for each .member, [index] and (call), `expr` what stands
 * before it and `names` the names of that when it is made of names alone, else null; and with `how` '' each name that nothing is done to.
 */
export function usesIn(text, t, from, to) {
    const out = [];
    for (let i = from; i < to; i++) {
        if (!isName(t[i]) && !(t[i].type === 'word' && /^(?:this|self|super)$/.test(t[i].value)) || joins(t[i - 1])) continue;
        let names = [t[i].value], end = t[i].end, k = i + 1, any = false;
        const add = (how, more) => { out.push({ expr: spaced(text.slice(t[i].start, end)), names: names && names.slice(), how, prop: '', inner: '', optional: false, start: t[i].start, ...more }); any = true; };
        while (k < t.length) {
            const optional = t[k].value === '?.';
            if (joins(t[k]) && t[k + 1] && t[k + 1].type === 'word') { add('member', { prop: t[k + 1].value, optional }); if (names) names.push(t[k + 1].value); end = t[k + 1].end; k += 2; continue; }
            if (optional) k++;
            const v = t[k] && t[k].type === 'mark' ? t[k].value : '';
            if (v !== '(' && v !== '[') break;
            // In a language where a line ends a statement a bracket on the next one is not of this.
            if (text.slice(end, t[k].start).includes('\n')) break;
            const last = closing(t, k);
            add(v === '(' ? 'call' : 'index', { inner: spaced(text.slice(t[k].end, t[last].start)), optional, open: k });
            names = null;
            end = t[last].end;
            k = last + 1;
        }
        if (!any) add('', {});
    }
    return out;
}

// What gives nothing at times, by how it is written, and for which languages.
const NOTHING = [
    [/^(?:null|undefined|None|nil|nullptr|NULL)$/, '', (m) => `that is ${m[0]}`],
    [/\b(?:querySelector|getElementById|closest)\s*\(/, 'js', () => 'which is null when no element fits'],
    [/\.find(?:Last)?\s*\([^]*\)$/, 'js', () => 'and find() answers undefined when nothing fits'],
    [/\.(?:match|exec)\s*\([^]*\)$/, 'js', () => 'which is null when the pattern does not fit'],
    [/\.get\s*\([^]*\)$/, 'js', () => 'and get() answers undefined for what is not there'],
    [/\.(?:pop|shift)\s*\(\)$/, 'js', () => 'which is undefined when the list is empty'],
    [/\?\.[\w$[(]/, 'js', () => 'and ?. gives undefined where there is nothing'],
    [/\bJSON\.parse\s*\(/, 'js', () => 'which is what the text says, also null'],
    [/[\w$)\]]\s*\[[^\]]*\]$/, 'js', () => 'which is undefined where there is no such place'],
    [/\.get\s*\([^,]*\)$/, 'python', () => 'and get() answers None for what is not there'],
    [/\bre\.(?:match|search|fullmatch)\s*\(|\.(?:match|search|fullmatch)\s*\([^]*\)$/, 'python', () => 'which is None when the pattern does not fit'],
    [/\bdynamic_cast\s*</, 'cpp', () => 'which is null when it is of another class'],
    [/\b(?:malloc|calloc|realloc|fopen|getenv|strchr|strstr)\s*\(/, 'cpp', () => 'which is null when it fails'],
    [/(?:\.|->)find\s*\([^]*\)$/, 'cpp', () => 'which is end() when it is not there'],
    [/(?:\.|->)lock\s*\(\)$/, 'cpp', () => 'which is empty when nothing holds it any more'],
];
/** Why an expression can be nothing, in words that go on with a sentence; '' when its form does not say so. */
export function canBeNothing(expr, kind) {
    const e = expr.replace(/^await\s+/, '').replace(/;$/, '');
    for (const [re, of, say] of NOTHING) if (!of || of === kind) { const m = re.exec(e); if (m) return say(m); }
    return '';
}
