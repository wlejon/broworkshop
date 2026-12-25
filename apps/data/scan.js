// apps/data/scan.js — a program looked at as text: where its data.step(...) and the
// like stand, what each is made from, and the text changed at one of them.
//
//   const p = scan("const a = data.open('a.csv');\n// Without the tests\nconst b = data.step('real', a, (t) => t.filter('not test'));");
//   p.calls[1]    // { kind: 'step', variable: 'b', line: 3, note: 'Without the tests', deps: [0], ... }

const VERBS = 'open|step|figure|compare|related|model|check|accept|note';
const AFTER = /(^|[(,=:[!&|?{};~^+\-*%<>\n]|\b(?:return|typeof|case|in|of|delete|void|throw|new|else|do))$/;

/** The code with its texts, comments and regular expressions blanked, each character where it was; and where the comments are. */
export function mask(code) {
    const out = code.split(''), n = code.length, comments = [], open = [];
    let depth = 0, i = 0, said = '';
    const blank = (a, b) => { for (let k = a; k < Math.min(b, n); k++) if (out[k] !== '\n') out[k] = ' '; };
    // From inside a template's text to where it ends or a ${ begins.
    const template = (from) => {
        let k = from;
        while (k < n && code[k] !== '`' && !(code[k] === '$' && code[k + 1] === '{')) k += code[k] === '\\' ? 2 : 1;
        blank(from, k + 1);
        if (code[k] === '$') open.push(depth);
        return k + 1;
    };
    while (i < n) {
        const c = code[i], d = code[i + 1];
        if (c === '/' && d === '/') { let k = code.indexOf('\n', i); if (k < 0) k = n; comments.push([i, k]); blank(i, k); i = k; continue; }
        if (c === '/' && d === '*') { let k = code.indexOf('*/', i + 2); k = k < 0 ? n : k + 2; comments.push([i, k]); blank(i, k); i = k; continue; }
        if (c === '"' || c === "'") { let k = i + 1; while (k < n && code[k] !== c && code[k] !== '\n') k += code[k] === '\\' ? 2 : 1; blank(i, k + 1); i = k + 1; said = 'x'; continue; }
        if (c === '`') { out[i] = ' '; i = template(i + 1); said = 'x'; continue; }
        if (c === '/' && AFTER.test(said)) {
            let k = i + 1, set = false;
            while (k < n && code[k] !== '\n' && (set || code[k] !== '/')) { if (code[k] === '\\') k++; else if (code[k] === '[') set = true; else if (code[k] === ']') set = false; k++; }
            k++; while (/[a-z]/.test(code[k] || '')) k++;
            blank(i, k); i = k; said = 'x'; continue;
        }
        if (c === '{') depth++;
        if (c === '}') { depth--; if (open.length && open[open.length - 1] === depth) { open.pop(); i = template(i + 1); said = 'x'; continue; } }
        if (!/\s/.test(c)) said = (said + c).slice(-7);
        else if (/[\w$]$/.test(said)) said = (said + ' ').slice(-7).replace(/ +$/, '');
        i++;
    }
    return { code: out.join(''), comments };
}

/** 53 bits of a text, as text. */
export function hash(s) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** Where a variable is used in masked code; the key of an object that happens to be named so is no use of it. */
function uses(m, name) {
    const re = new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}(?![\\w$])`, 'g');
    return [...m.matchAll(re)].map((r) => r.index).filter((i) => !/^\s*:/.test(m.slice(i + name.length, i + name.length + 40)) || !/[{,]\s*$/.test(m.slice(Math.max(0, i - 200), i)));
}

/**
 * What a program is made of: `{ code, mask, calls }`. A call has
 *   kind      open, step, figure, compare, related, model, check, accept or note
 *   at, end   from its `data` to past its `)`;  from, to   its whole statement
 *   line      counted from 1;  top   whether it stands outside every bracket
 *   variable  what its answer is named;  note   the comment right above it
 *   deps      the calls whose variables it uses;  key   the same as long as its answer must be
 *   loose     its answer may hang on more tables than `deps` says
 */
export function scan(code) {
    const { code: m, comments } = mask(code), calls = [], re = new RegExp(`(?<![\\w$.])data\\s*\\.\\s*(${VERBS})\\s*\\(`, 'g');
    const opens = new Int32Array(m.length + 1);
    for (let i = 0, d = 0; i < m.length; i++) { const c = m[i]; if (c === ')' || c === ']' || c === '}') d--; opens[i] = d; if (c === '(' || c === '[' || c === '{') d++; opens[i + 1] = d; }
    for (let r = re.exec(m); r; r = re.exec(m)) {
        const at = r.index, paren = at + r[0].length - 1, level = opens[at];
        let end = paren + 1;
        while (end < m.length && opens[end] > level) end++;
        end = Math.min(m.length, end + 1);
        const start = m.lastIndexOf('\n', at - 1) + 1, lead = /^\s*(?:(?:const|let|var)\s+)?(?:([\w$]+)\s*=\s*)?$/.exec(m.slice(start, at)), top = level === 0;
        let to = end;
        while (/[ \t]/.test(m[to] || '')) to++;
        if (m[to] === ';') to++; else to = end;
        const from = lead ? start : at;
        calls.push({ kind: r[1], at, end, from, to, top, line: lineOf(code, at), variable: (lead && lead[1]) || null, plain: !!lead, note: lead ? noteAbove(code, start) : '', deps: [] });
    }
    // Texts keep their place in what decides whether an answer still holds; comments do not.
    let bare = code;
    for (const [a, b] of comments) bare = bare.slice(0, a) + ' '.repeat(b - a) + bare.slice(b);
    const made = calls.filter((c) => c.top && (c.kind === 'open' || c.kind === 'step'));
    let rest = '', restMask = '', at = 0;
    for (const c of calls.filter((x) => x.top)) { if (c.from < at) continue; rest += bare.slice(at, c.from); restMask += m.slice(at, c.from); at = c.to; }
    rest += bare.slice(at); restMask += m.slice(at);
    // A table used outside of the calls may come into any of them.
    const tangled = /\bdata\s*\.\s*(table|items|describe)\b/.test(m) || made.some((c) => !c.plain || (c.variable && uses(restMask, c.variable).length > 0)), base = hash(rest.replace(/\s+/g, ' ')), whole = hash(bare.replace(/\s+/g, ' '));
    for (const c of calls) { c.loose = tangled || !made.includes(c); if (!made.includes(c)) c.key = whole; }
    for (const c of calls) {
        const text = m.slice(c.at, c.end);
        // The last with a name before it is the one it means.
        const names = new Map();
        calls.forEach((o, i) => { if (o.variable && o.end <= c.at && (o.kind === 'open' || o.kind === 'step')) names.set(o.variable, i); });
        c.deps = [...names].filter(([v]) => uses(text, v).length > 0).map(([, i]) => i).sort((a, b) => a - b);
    }
    made.reduce((before, c) => {
        const own = bare.slice(c.at, c.end);
        c.key = hash([base, own, tangled ? before : c.deps.map((i) => calls[i].key).join()].join('\u0000'));
        return tangled ? hash(before + own) : before;
    }, '');
    return { code, mask: m, calls };
}
const lineOf = (code, at) => { let n = 1; for (let i = code.indexOf('\n'); i >= 0 && i < at; i = code.indexOf('\n', i + 1)) n++; return n; };
function noteAbove(code, start) {
    const out = [];
    for (let end = start - 1; end > 0;) { const a = code.lastIndexOf('\n', end - 1) + 1, l = /^\s*\/\/\s?(.*)$/.exec(code.slice(a, end)); if (!l) break; out.unshift(l[1].trim()); end = a - 1; }
    return out.join(' ').trim();
}

/** The program with each call told which it is: `data.step(` becomes `data.at_(3).step(`. Its lines stay where they are. */
export function instrument(p) {
    let out = p.code;
    for (let i = p.calls.length - 1; i >= 0; i--) out = `${out.slice(0, p.calls[i].at)}data.at_(${i})${out.slice(p.calls[i].at + 4)}`;
    return out;
}

// --- changing it --------------------------------------------------------------------------------------

/** 'Paid orders, 2024' as a name for a variable: paidOrders2024. */
export function nameFor(title, taken = []) {
    const words = String(title).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').match(/[A-Za-z0-9]+/g) || ['table'];
    let s = words.slice(0, 4).map((w, i) => (i ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join('');
    if (/^\d/.test(s) || RESERVED.has(s)) s = 't' + s[0].toUpperCase() + s.slice(1);
    return fresh(s, taken);
}
/** A name, with a number after it when it is taken. */
export function fresh(s, taken) {
    const used = new Set(taken);
    if (!used.has(s)) return s;
    let k = 2;
    while (used.has(s + k)) k++;
    return s + k;
}
const RESERVED = new Set('data break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof let new null return static super switch this throw true try typeof var void while with yield await'.split(' '));

/** Every name a program uses. */
export const namesIn = (p) => [...new Set(p.mask.match(/[A-Za-z_$][\w$]*/g) || [])];
export const quote = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;
/** A column's name as an object's key. */
export const keyText = (k) => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : quote(k));
/** A column's name in an expression of lib/frame. */
export const inExpr = (k) => (/^[\p{L}_$][\p{L}\p{N}_$.]*$/u.test(k) && !/^(and|or|not|in|is|like|between|null|true|false)$/i.test(k) ? k : '`' + k + '`');

/** Text at the end of a program, with a line between. */
export const append = (code, text) => `${code.replace(/\s+$/, '')}${code.trim() ? '\n\n' : ''}${text}\n`;

/**
 * Text put right after a call's statement. With `use`, [was, now], what comes
 * after it takes the new variable for the old one.
 */
export function insertAfter(code, index, text, use = null) {
    const p = scan(code), c = p.calls[index];
    // Of `const a = ..., b = ...;` the whole is one statement.
    const over = /^\s*,/.test(p.mask.slice(c.end)) ? p.mask.indexOf(';', c.end) : -1, line = code.indexOf('\n', Math.max(c.to, over)), at = line < 0 ? code.length : line;
    let after = code.slice(at);
    if (use) {
        for (const i of uses(p.mask.slice(at), use[0]).reverse()) after = after.slice(0, i) + use[1] + after.slice(i + use[0].length);
    }
    return { code: `${code.slice(0, at)}\n${text}${after || '\n'}`, at: at + 1 };
}
