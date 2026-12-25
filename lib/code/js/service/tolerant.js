// tolerant.js — JavaScript as a tree while it is being written: the reader of parse.js that
// does not stop at an error but says what is wrong and goes on with the next thing.
//
//   const ast = readLoosely(text);
//   ast.errors       // [{ message, start, end }]
//   ast.unread       // '' or why this is not JavaScript as this reads it: 'JSX', 'decorators', 'with'
//   ast.lost         // brackets, a comment or a template do not end where they should: scopes are a guess
//   ast.gaps         // [[from, to]] of what was passed over; it is in no node of the tree
//
// What is missing in the middle of something is a node too, so that what is around it stays:
// { type: 'Missing' } for a value, an Identifier with the name '' for a name after a dot.

import { ParseError, Parser } from '../parse.js';

const STARTS = /^(?:const|let|var|function|class|if|for|while|do|return|import|export|try|switch|throw|break|continue|async)$/;
const CLOSERS = new Set([')', ']', '}', ',', ';', ':']);
// After these a / divides.
const VALUE = /^(?:[)\]}]|this|super|null|true|false)$/;
const LATE = 'await is only for async functions';
const quoted = (t) => (t.value ? JSON.stringify(t.value.slice(0, 30)) : 'the end');

export function readLoosely(text) {
    const p = new Tolerant(text, { errors: [], gaps: [], lost: false, unread: '', askew: null, words: null }), ast = p.program();
    return Object.assign(ast, { errors: p.unread ? [] : p.errors, unread: p.unread, lost: p.lost, gaps: p.gaps });
}

class Tolerant extends Parser {
    // Of several complaints about one place the first is the right one.
    report(message, start = this.t.start, end = 0) {
        if (this.lost || this.errors.length > 100 || this.errors.some((e) => e.start === start)) return;
        this.errors.push({ message: message[0].toUpperCase() + message.slice(1), start, end: end || Math.max(start + 1, this.t && this.t.start === start ? this.t.end : 0) });
    }

    fail(message, pos = this.t.start) {
        // A / that was read again as a regular expression, and is none, was read once.
        if (this.pos < this.t.end) this.pos = this.t.end;
        const other = /^(JSX|decorators|with) (?:is|are) not read$/.exec(message);
        if (other && (other[1] !== 'JSX' || /^<[A-Za-z>]/.test(this.text.slice(pos, pos + 2)))) this.unread ||= other[1];
        this.report(this.awaited() ? LATE : other ? `${quoted(this.t)} was not expected` : message, this.awaited() ? this.words.start : pos, this.awaited() ? this.words.end : 0);
        throw new ParseError(message, pos, 0);
    }

    // Whether what stands here follows an `await` that was read as a name, since no function here is async.
    awaited() { const { t, words, tokens } = this; return !!words && tokens[tokens.length - 1] === t && tokens[tokens.length - 2] === words && !t.nl && t.type !== 'mark' && t.type !== 'end'; }

    unended(start) { this.t = { start, value: '' }; this.report('This comment does not end', start, start + 2); this.lost = true; }

    unknown(c) {
        const { t, text } = this;
        if (c === '"' || c === "'") {
            const line = text.indexOf('\n', t.start);
            t.end = line < 0 ? text.length : line;
            t.value = text.slice(t.start, t.end);
            this.report('This string does not end', t.start, t.end);
            return;
        }
        Object.assign(t, { type: 'mark', value: c, end: t.start + 1 });
        this.report(`${JSON.stringify(c)} was not expected`, t.start);
    }

    want(value) {
        if (this.is(value)) return this.next();
        const { t } = this;
        if (this.awaited()) this.fail(LATE);
        if (t.type === 'end' && value === '}') {
            const at = this.askew;
            if (at) this.report('This { is not closed', at.start, at.start + 1); else this.report('} is missing at the end', Math.max(0, this.last - 1), this.last);
            this.lost = true;
        } else this.report(`${value} is missing before ${quoted(t)}`);
        if (value === '}') this.lost = true;
        if (value === '=>' || value === '{') throw new ParseError('', t.start, 0);
        return { start: t.start, value: '' };
    }

    // An export is never inside of anything: what is open there was not closed.
    over(open) {
        const { t } = this;
        if (t.type === 'end') return true;
        if (!t.nl || t.type !== 'name' || (t.value !== 'export' && t.value !== 'import') || this.column(t.start) > 0) return false;
        const p = this.peek();
        if (t.value === 'import' && (p.value === '(' || p.value === '.')) return false;
        const { start } = this.askew || { start: open };
        this.report('This { is not closed', start, start + 1);
        this.lost = true;
        return true;
    }

    column(pos) { return pos - this.text.lastIndexOf('\n', pos - 1) - 1; }
    // How far in the line of a place begins.
    indent(pos) { const from = this.text.lastIndexOf('\n', pos - 1) + 1; let i = from; while (this.text[i] === ' ' || this.text[i] === '\t') i++; return i - from; }

    block() {
        const open = this.t, b = super.block(), end = b.end - 1;
        // The first } that stands further out than the line of its { is another's: this { has none.
        if (!this.askew && this.text[end] === '}' && this.column(end) < this.indent(open.start) && this.indent(end) === this.column(end)) this.askew = open;
        return b;
    }

    // Read something; after an error go on by `resume`, with the state and the place that it began with.
    guard(read, resume) {
        const { t, noIn, fn } = this, n = this.tokens.length - 1;
        try {
            const node = read();
            if (this.t !== t || t.type === 'end') return node;
            this.report(`${quoted(t)} was not expected`);
        } catch (e) { if (!(e instanceof ParseError)) throw e; }
        Object.assign(this, { noIn, fn });
        const stopped = this.t.start;
        resume(t, this.depth(n));
        const end = Math.max(this.last, stopped);
        this.gaps.push([t.start, end]);
        return { type: 'Broken', start: t.start, end };
    }

    statement(top = false) {
        if (top && this.is('}')) { this.report('There is no { for this }'); this.lost = true; }
        return this.guard(() => super.statement(top), (first, deep) => this.resume(first, deep, top));
    }

    member() { return this.guard(() => super.member(), (first, deep) => this.resume(first, deep, false)); }

    // One thing in an object ends at its comma.
    property() {
        return this.guard(() => super.property(), (first, deep) => {
            const column = this.indent(first.start);
            if (this.t === first && first.value !== ',') { deep += turn(first); this.pass(); }
            for (; this.t.type !== 'end'; this.pass()) {
                const { t } = this;
                if (t.nl && this.column(t.start) < column) return;
                if (deep <= 0 && t.type === 'mark' && (t.value === ',' || t.value === '}')) return;
                deep += turn(t);
            }
        });
    }

    // How many brackets are open since a token.
    depth(n) { let deep = 0; for (let i = n; i < this.tokens.length - 1; i++) deep += turn(this.tokens[i]); return Math.max(0, deep); }

    // To where a statement can begin: after a ; or on a line that is no further in than this one was.
    resume(first, deep, top) {
        const column = this.indent(first.start);
        if (this.t === first) { deep += turn(first); this.pass(); if (deep < 0) return; }
        for (; this.t.type !== 'end'; this.pass()) {
            const { t } = this, by = turn(t);
            if (deep <= 0 && by < 0 && t.value === '}') { if (top) this.pass(); return; }
            if (deep <= 0 && t.type === 'mark' && t.value === ';') { this.next(); return; }
            if (t.nl && by >= 0 && (this.column(t.start) <= column ? !/^[.?:,=|&+*]/.test(t.value) : deep <= 0 && t.type === 'name' && STARTS.test(t.value))) return;
            deep += by;
        }
    }

    // Over a token, which may be the start of a template or of a regular expression.
    pass() {
        const { t, errors, tokens } = this, before = tokens[tokens.length - 2];
        const divides = before && (before.type === 'name' ? !/^(?:return|typeof|case|in|of)$/.test(before.value) : before.type !== 'mark' || VALUE.test(before.value));
        if (t.type !== 'mark' || (t.value !== '`' && (t.value[0] !== '/' || divides))) { this.next(); return; }
        this.errors = [];
        try { if (t.value === '`') this.template(); else super.primary(); } catch (e) { if (!(e instanceof ParseError)) throw e; if (this.t === t) this.next(); }
        this.errors = errors;
    }

    template() {
        try { return super.template(); } catch (e) {
            if (e.message.includes('a template that does not end')) this.lost = true;
            throw e;
        }
    }

    name(any = false) {
        const { t } = this;
        if (t.type === 'name' && t.value === 'await' && !any && !this.fn.async) this.words = t;
        // a. with nothing after it yet: what begins a statement on another line is not its name.
        const before = this.tokens[this.tokens.length - 2], begins = t.nl && STARTS.test(t.value) && before && /^\??\.$/.test(before.value);
        if (!any || (t.type === 'name' && !begins)) return super.name(any);
        this.report(`A name is missing before ${quoted(t)}`);
        return { type: 'Identifier', name: '', start: this.last, end: this.last };
    }

    primary() {
        const { t } = this;
        if (t.type !== 'end' && (t.type !== 'mark' || !CLOSERS.has(t.value))) return super.primary();
        this.report(`A value is missing before ${quoted(t)}`);
        return { type: 'Missing', start: this.last, end: this.last };
    }

    semi() { if (this.awaited()) this.fail(LATE); super.semi(); }
}

const turn = (t) => (t.type !== 'mark' ? 0 : t.value === '{' || t.value === '(' || t.value === '[' ? 1 : t.value === '}' || t.value === ')' || t.value === ']' ? -1 : 0);
