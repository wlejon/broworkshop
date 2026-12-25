// lib/algebra/tex/reader.js: TeX's tokens, and macros put in their place.
//
// A token is { t, v, from, to }: t one of 'cmd' (v the name), 'char', 'space', or the
// character itself for { } ^ _ & ~ # $, 'end' after the last. `from` and `to` are places in the
// text as it was written: what a macro makes stands where the macro was called.

/** What could not be read: `from` and `to` in the text, `line` and `column` from 1. */
export class TexError extends Error {
    constructor(reason, source, from, to = from) {
        const before = source.slice(0, from), line = before.split('\n').length, column = from - before.lastIndexOf('\n');
        super(`${reason} at ${line}:${column}${from < source.length ? `: ${source.slice(Math.max(0, from - 20), from)}»${source.slice(from, from + 20)}` : ''}`);
        this.name = 'TexError';
        Object.assign(this, { reason, from, to, line, column });
    }
}

const SPECIAL = '{}^_&~#$';
export function tokenize(source) {
    const out = [];
    let at = 0;
    while (at < source.length) {
        const from = at, c = String.fromCodePoint(source.codePointAt(at));
        if (c === '%') { while (at < source.length && source[at] !== '\n') at++; at++; while (/[ \t]/.test(source[at] || '')) at++; continue; }
        if (/\s/.test(c)) { while (at < source.length && /\s/.test(source[at])) at++; out.push({ t: 'space', v: ' ', from, to: at }); continue; }
        at += c.length;
        if (c !== '\\') { out.push({ t: SPECIAL.includes(c) ? c : 'char', v: c, from, to: at }); continue; }
        if (at >= source.length) throw new TexError('a backslash with nothing after it', source, from, at);
        const word = /^[A-Za-z]+/.exec(source.slice(at, at + 64));
        if (word) {
            at += word[0].length;
            const star = source[at] === '*' && STARRED.has(word[0]);
            if (star) at++;
            out.push({ t: 'cmd', v: word[0] + (star ? '*' : ''), from, to: at });
            const end = at;
            while (at < source.length && /\s/.test(source[at])) at++;
            if (at > end) out.push({ t: 'space', v: ' ', from: end, to: at, after: true });   // none in TeX, but text may ask
        } else {
            const ch = String.fromCodePoint(source.codePointAt(at));
            at += ch.length;
            out.push({ t: 'cmd', v: /\s/.test(ch) ? ' ' : ch, from, to: at });
        }
    }
    return out;
}
const STARRED = new Set(['operatorname', 'hspace', 'DeclareMathOperator', 'newcommand', 'renewcommand', 'providecommand', 'tag']);

export class Reader {
    /** `macros`: a Map kept from text to text, name -> { n, first, body, pattern }. */
    constructor(source, macros = new Map()) {
        this.source = source;
        this.stack = tokenize(source).reverse();
        this.macros = macros;
        this.expansions = 0;
        this.last = { from: 0, to: 0 };
    }
    fail(reason, token = this.last, end = token) { throw new TexError(reason, this.source, token.from, Math.max(end.to, token.to)); }
    /** The next token as it stands, no macro looked at. */
    raw() {
        const t = this.stack.pop();
        return t ? this.last = t : { t: 'end', v: 'the end', from: this.source.length, to: this.source.length };
    }
    back(t) { if (t.t !== 'end') this.stack.push(t); }
    /** The next token with macros gone. */
    next(spaces = false) {
        for (;;) {
            const t = this.raw();
            if (t.t === 'space' && !spaces) continue;
            if (t.t !== 'cmd') return t;
            const m = t.own ? null : this.macros.get(t.v);
            if (!m) { if (DEFINING[t.v]) { DEFINING[t.v](this, t); continue; } return t; }
            this.expand(m, t);
        }
    }
    peek(spaces = false) { const t = this.next(spaces); this.back(t); return t; }
    skipSpace() { let t; do t = this.raw(); while (t.t === 'space'); this.back(t); }

    expand(m, call) {
        if (++this.expansions > 10000) this.fail(`\\${call.v} goes on for ever`, call);
        const args = [];
        if (m.first) args.push(this.optional() || m.first);
        if (m.pattern) {
            for (const part of m.pattern) {   // what stands between the parameters of a \def
                if (part.param && !part.until.length) args.push(this.argument(`\\${call.v}`, call));
                else if (part.param) args.push(this.upTo(part.until, call));
                else for (const want of part.until) { const t = this.raw(); if (t.t !== want.t || t.v !== want.v) this.fail(`\\${call.v} is to be followed by ${want.v}`, t); }
            }
        } else while (args.length < m.n) args.push(this.argument(`\\${call.v}`, call));
        const out = [];
        for (const t of m.body) {
            if (t.arg) for (const a of args[t.arg - 1]) out.push(a);
            else out.push({ ...t, from: call.from, to: call.to });
        }
        for (let i = out.length - 1; i >= 0; i--) this.stack.push(out[i]);
        this.last = call;
    }
    /** An argument as its tokens: a group without its braces, or one token. */
    argument(what, call = this.last) {
        this.skipSpace();
        const t = this.raw();
        if (t.t === 'end') this.fail(`${what} is missing an argument`, call);
        if (t.t === '}') { this.back(t); this.fail(`${what} is missing an argument`, call); }
        if (t.t !== '{') return [t];
        const out = [];
        for (let depth = 1; ;) {
            const u = this.raw();
            if (u.t === 'end') this.fail('this { is never closed', t);
            if (u.t === '{') depth++;
            if (u.t === '}' && --depth === 0) return out;
            out.push(u);
        }
    }
    /** The tokens in [...], or null when there is none. */
    optional() {
        this.skipSpace();
        const t = this.raw();
        if (t.t !== 'char' || t.v !== '[') { this.back(t); return null; }
        return this.upTo([{ t: 'char', v: ']' }], t);
    }
    upTo(until, open) {
        const out = [];
        for (let depth = 0; ;) {
            const u = this.raw();
            if (u.t === 'end') this.fail(`nothing closes this: "${until.map((x) => x.v).join('')}" is missing`, open);
            if (u.t === '{') depth++;
            if (u.t === '}') depth--;
            out.push(u);
            const n = until.length, tail = out.slice(-n);
            if (depth === 0 && tail.length === n && tail.every((x, i) => x.t === until[i].t && x.v === until[i].v)) return out.slice(0, -n);
        }
    }
    /** An argument as plain text: a colour, a length, a name. */
    words(what, optional = false) {
        const list = optional ? this.optional() : this.argument(what);
        return list && list.map((t) => (t.t === 'cmd' ? `\\${t.v}` : t.v)).join('').trim();
    }
}

// ---- Definitions ----

const RESERVED = new Set(['begin', 'end', 'left', 'right', 'def', 'newcommand']);
const toBody = (r, tokens, n) => {
    const out = [];
    for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i];
        if (t.t !== '#') { out.push(t); continue; }
        const d = tokens[++i];
        if (!d || !/^[1-9]$/.test(d.v) || Number(d.v) > n) r.fail(`no such parameter here: there ${n === 1 ? 'is 1' : `are ${n}`}`, t, d || t);
        out.push({ arg: Number(d.v) });
    }
    return out;
};
const nameOf = (r, call) => {
    const list = r.argument(`\\${call.v}`, call).filter((t) => t.t !== 'space');
    if (list.length !== 1 || list[0].t !== 'cmd') r.fail(`\\${call.v} needs the name of a command`, list[0] || call);
    if (RESERVED.has(list[0].v)) r.fail(`\\${list[0].v} cannot be given another meaning`, list[0]);
    return list[0];
};
const command = (rule) => (r, call) => {
    const name = nameOf(r, call), count = r.words('', true), n = count === null ? 0 : Number(count);
    if (!Number.isInteger(n) || n < 0 || n > 9) r.fail(`"${count}" is no number of arguments`, call);
    const first = n ? r.optional() : null, body = r.argument(`\\${call.v}`, call), known = r.macros.has(name.v) || r.known?.(name.v);
    if (rule === 'new' && known) r.fail(`\\${name.v} has a meaning already: \\renewcommand gives it another`, name);
    if (rule === 'renew' && !known) r.fail(`\\${name.v} has no meaning yet: \\newcommand gives it one`, name);
    if (rule === 'provide' && known) return;
    r.macros.set(name.v, { n, first, body: toBody(r, body, n) });
};
const operator = (star) => (r, call) => {
    const name = nameOf(r, call), body = r.argument(`\\${call.v}`, call), as = { from: call.from, to: call.to };
    r.macros.set(name.v, { n: 0, first: null, body: [{ t: 'cmd', v: `operatorname${star}`, ...as }, { t: '{', v: '{', ...as }, ...body, { t: '}', v: '}', ...as }] });
};
const DEFINING = {
    newcommand: command('new'), renewcommand: command('renew'), providecommand: command('provide'),
    'newcommand*': command('new'), 'renewcommand*': command('renew'), 'providecommand*': command('provide'),
    DeclareMathOperator: operator(''), 'DeclareMathOperator*': operator('*'),
    def(r, call) {
        r.skipSpace();
        const name = r.raw(), pattern = [];
        if (name.t !== 'cmd') r.fail('\\def needs the name of a command', name);
        if (RESERVED.has(name.v)) r.fail(`\\${name.v} cannot be given another meaning`, name);
        let n = 0, part = { param: false, until: [] };
        for (;;) {
            const t = r.raw();
            if (t.t === 'end') r.fail('\\def has no body', call);
            if (t.t === '{') { r.back(t); break; }
            if (t.t === '#') {
                const d = r.raw();
                if (d.v !== String(n + 1)) r.fail(`parameter ${n + 1} was to come here`, d);
                if (part.param || part.until.length) pattern.push(part);
                part = { param: true, until: [] }; n++;
            } else if (!t.after) part.until.push(t);
        }
        if (part.param || part.until.length) pattern.push(part);
        r.macros.set(name.v, { n, first: null, pattern: pattern.some((p) => p.until.length) ? pattern : null, body: toBody(r, r.argument('\\def', call), n) });
    },
    let(r, call) {
        r.skipSpace();
        const name = r.raw();
        r.skipSpace();
        let to = r.raw();
        if (to.t === 'char' && to.v === '=') { r.skipSpace(); to = r.raw(); }
        if (name.t !== 'cmd' || to.t === 'end') r.fail('\\let needs a command and what it is to be', call);
        r.macros.set(name.v, (to.t === 'cmd' && r.macros.get(to.v)) || { n: 0, first: null, body: [{ ...to, own: true }] });   // what it means now, whatever comes later
    },
};
/** Macros from an object: { R: '\\mathbb{R}', norm: ['\\lVert #1\\rVert', 1], pair: ['(#1, #2)', 2, 'x'] }. */
export function macrosFrom(given) {
    if (given instanceof Map) return given;
    const out = new Map();
    for (const [key, v] of Object.entries(given || {})) {
        const [text, n = 0, first] = Array.isArray(v) ? v : [String(v)], r = new Reader('', out), name = key.replace(/^\\/, '');
        r.source = text;
        const count = n || Math.max(0, ...[...text.matchAll(/#([1-9])/g)].map((m) => Number(m[1])));
        out.set(name, { n: count, first: first === undefined ? null : tokenize(first), body: toBody(r, tokenize(text), count) });
    }
    return out;
}
