// apps/figures/call.js — the figure(...) call in a text of code: what its
// options are, and the text with one of them changed. All else stays letter for
// letter, so that the controls and the hand work on one and the same code.
//
//   const c = new Call('return figure(rows, { x: "mass" });');
//   c.get('x');                         // '"mass"'
//   c.set(['x', 'label'], '"Mass"');    // return figure(rows, { x: { value: "mass", label: "Mass" } });

const OPEN = { '(': ')', '[': ']', '{': '}' };

/** Where what starts at `i` ends, if it is a string, a comment or a bracket with all in it; else i + 1. */
function past(s, i) {
    const c = s[i];
    if (c === '"' || c === "'" || c === '`') {
        for (let j = i + 1; j < s.length; j++) {
            if (s[j] === '\\') j++;
            else if (c === '`' && s[j] === '$' && s[j + 1] === '{') j = past(s, j + 1) - 1;
            else if (s[j] === c) return j + 1;
        }
        return s.length;
    }
    if (c === '/' && s[i + 1] === '/') { const j = s.indexOf('\n', i); return j < 0 ? s.length : j; }
    if (c === '/' && s[i + 1] === '*') { const j = s.indexOf('*/', i); return j < 0 ? s.length : j + 2; }
    if (!OPEN[c]) return i + 1;
    let j = i + 1;
    while (j < s.length && s[j] !== OPEN[c]) j = past(s, j);
    return Math.min(s.length, j + 1);
}

/** The parts between commas from `i` to `end`, as [from, to] without the blanks and comments round them. */
function parts(s, i, end) {
    const out = [];
    let from = i;
    const put = (to) => {
        let a = from, b = to;
        while (a < b && (/\s/.test(s[a]) || (s[a] === '/' && (s[a + 1] === '/' || s[a + 1] === '*')))) a = /\s/.test(s[a]) ? a + 1 : past(s, a);
        while (b > a && /\s/.test(s[b - 1])) b--;
        if (b > a) out.push([a, b]);
        from = to + 1;
    };
    for (let j = i; j < end;) { if (s[j] === ',') { put(j); j++; } else j = past(s, j); }
    put(end);
    return out;
}

/** The options of an object literal: `{ key, from, to, value }`, the value beginning at `value`. */
function options(s) {
    return parts(s, 1, s.length - 1).map(([from, to]) => {
        const m = /^(?:([A-Za-z_$][\w$]*)|'([^']*)'|"([^"]*)")\s*:\s*/.exec(s.slice(from, to));
        if (m) return { key: m[1] ?? m[2] ?? m[3], from, to, value: from + m[0].length };
        const short = s.slice(from, to);
        return { key: /^[\w$]+$/.test(short) ? short : null, from, to, value: from };
    });
}

const isObject = (s) => s[0] === '{' && past(s, 0) === s.length;

export function getIn(s, [key, ...rest]) {
    // A plain value of x is the same as { value: that }.
    if (!isObject(s)) return key === 'value' && !rest.length ? s : null;
    const p = options(s).filter((q) => q.key === key).pop();
    if (!p) return null;
    const v = s.slice(p.value, p.to);
    return rest.length ? getIn(v, rest) : v;
}

export function setIn(s, [key, ...rest], text) {
    if (!isObject(s)) s = `{ value: ${s} }`;
    const all = options(s), p = all.filter((q) => q.key === key).pop();
    if (p && rest.length) text = setIn(s.slice(p.value, p.to), rest, text);
    else if (rest.length) { if (text === null) return s; text = setIn('{}', rest, text); }
    if (p && text !== null) return s.slice(0, p.from) + `${key}: ${text}` + s.slice(p.to);
    if (p) {
        // Gone, with its comma and the line it stood on.
        const i = all.indexOf(p), next = all[i + 1], before = all[i - 1];
        if (next) return s.slice(0, p.from) + s.slice(next.from);
        return before ? s.slice(0, before.to) + s.slice(p.to) : '{}';
    }
    if (text === null) return s;
    const last = all[all.length - 1], line = /\n([ \t]*)[^\n]*$/.exec(s.slice(0, last ? last.from + 1 : 0));
    if (!last) return `{ ${key}: ${text} }`;
    return s.slice(0, last.to) + (line ? `,\n${line[1]}` : ', ') + `${key}: ${text}` + s.slice(last.to);
}

export class Call {
    constructor(code) {
        this.code = code; this.ok = false;
        for (let i = 0; i < code.length;) {
            if (/^figure\s*\(/.test(code.slice(i, i + 12)) && !/[\w$.]/.test(code[i - 1] || ' ')) {
                const open = code.indexOf('(', i), args = parts(code, open + 1, past(code, open) - 1), spec = args[args.length - 1];
                if (spec && isObject(code.slice(...spec))) { this.ok = true; this.spec = spec; }
                return;
            }
            // Into brackets, over strings and comments.
            i = OPEN[code[i]] ? i + 1 : past(code, i);
        }
    }
    get text() { return this.ok ? this.code.slice(...this.spec) : '{}'; }
    /** The text of an option, as 'x' or ['x', 'label'], or null. */
    get(path) { return getIn(this.text, [].concat(path)); }
    /** The same if it is a plain text, number, true or false; else undefined. */
    plain(path) {
        const t = this.get(path);
        if (t === null || !/^(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|-?[\d.]+(?:e-?\d+)?|true|false)$/i.test(t)) return undefined;
        return /^['"]/.test(t) ? new Function(`return ${t}`)() : JSON.parse(t);
    }
    /** The columns an option names, one or a list of them: [] when it is none, undefined when it is something else. */
    names(key) {
        const t = this.get([key, 'value']);
        if (t === null) return [];
        const one = this.plain([key, 'value']);
        if (typeof one === 'string') return [one];
        if (t[0] !== '[' || past(t, 0) !== t.length) return undefined;
        const list = parts(t, 1, t.length - 1).map(([a, b]) => t.slice(a, b));
        return list.every((s) => /^(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")$/.test(s)) ? list.map((s) => new Function(`return ${s}`)()) : undefined;
    }
    /** The marks as `{ name, opts }`, their options as text; what is no plain call of a mark has no name. */
    get marks() {
        const t = this.get('marks');
        if (t === null) { const m = this.plain('mark'); return m ? [{ name: m, opts: '{}' }] : []; }
        return (t[0] === '[' ? parts(t, 1, t.length - 1).map(([a, b]) => t.slice(a, b)) : [t]).map((text) => {
            const m = /^(\w+)\s*\(/.exec(text), args = m && past(text, m[0].length - 1) === text.length ? parts(text, m[0].length, text.length - 1).map(([a, b]) => text.slice(a, b)) : null;
            return args && (!args.length || (args.length === 1 && isObject(args[0]))) ? { name: m[1], opts: args[0] || '{}', text } : { name: m?.[1] ?? null, opts: null, text };
        });
    }
    /** The code with these marks. */
    setMarks(list) { return this.set('marks', `[${list.map((m) => (m.opts === null ? m.text : `${m.name}(${/^\{\s*\}$/.test(m.opts) ? '' : m.opts})`)).join(', ')}]`); }
    /** The code with an option changed; `text` null takes it away. */
    set(path, text) { return this.ok ? this.code.slice(0, this.spec[0]) + setIn(this.text, [].concat(path), text) + this.code.slice(this.spec[1]) : this.code; }
}

/** A value as it is written in code, in the quotes the gallery has. */
export const written = (v) => (Array.isArray(v) ? `[${v.map(written).join(', ')}]` : typeof v === 'string' ? `'${JSON.stringify(v).slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'")}'` : String(v));
