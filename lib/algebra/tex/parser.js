// lib/algebra/tex/parser.js: TeX mathematics into MathML elements.

import {
    ACCENTS, BIG, CHARS, DELIMITERS, DELIMITER_NAMES, FUNCTION_NAMES, FUNCTION_TEXT, LETTERS, LONG_ARROWS, SIZES, SPACES, SYMBOLS, UNDER_ACCENTS, VARIANTS, inAlphabet,
} from './symbols.js';
import { Reader, TexError } from './reader.js';
import { coreOf, el, leaf, mo, row, space, spaced } from './tree.js';
import { ENVIRONMENTS, tableOf } from './tables.js';

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const NEGATED = { '=': '≠', '∈': '∉', '∋': '∌', '<': '≮', '>': '≯', '≤': '≰', '≥': '≱', '≡': '≢', '∼': '≁', '≈': '≉', '≅': '≇', '⊂': '⊄', '⊃': '⊅', '⊆': '⊈', '⊇': '⊉', '∣': '∤', '∥': '∦', '∃': '∄', '⊢': '⊬', '⊨': '⊭', '→': '↛', '←': '↚', '⇒': '⇏' };
const STYLES = { displaystyle: [true, 0], textstyle: [false, 0], scriptstyle: [false, 1], scriptscriptstyle: [false, 2] };
const INFIX = { over: {}, above: { line: true }, atop: { linethickness: '0' }, choose: { linethickness: '0', open: '(', close: ')' }, brack: { linethickness: '0', open: '[', close: ']' }, brace: { linethickness: '0', open: '{', close: '}' } };
const CLASSES = { mathord: 'ord', mathop: 'op', mathbin: 'bin', mathrel: 'rel', mathopen: 'open', mathclose: 'close', mathpunct: 'punct', mathinner: 'inner' };
const STRIKES = { cancel: 'updiagonalstrike', bcancel: 'downdiagonalstrike', xcancel: 'updiagonalstrike downdiagonalstrike', sout: 'horizontalstrike' };
const TEXTS = { text: null, textrm: null, textnormal: null, mbox: null, hbox: null, textup: null, textbf: 'bold', textit: 'italic', emph: 'italic', textsl: 'italic', textsf: 'sans', texttt: 'mono', textsc: null };
const EM = { em: 1, ex: 0.43, mu: 1 / 18, pt: 0.1, bp: 0.1004, mm: 0.2845, cm: 2.845, in: 7.227, pc: 1.2, px: 0.0625 };

export class Parser {
    constructor(source, { display = false, macros = new Map(), recover = false } = {}) {
        this.source = source;
        this.recover = recover;
        this.errors = [];
        this.r = new Reader(source, macros);
        this.r.known = (name) => isKnown(name);
        /** What holds where we are: display style, how deep in scripts, the alphabet. */
        this.now = { display, level: 0, variant: null };
    }
    fail(reason, token, end) { return this.r.fail(reason, token, end); }
    within(change, f) { const old = this.now; this.now = { ...old, ...change }; try { return f(); } finally { this.now = old; } }
    get script() { return this.now.level > 0; }

    all() {
        const out = [];
        for (;;) {
            out.push(...this.list(() => false));
            const t = this.r.next();
            if (t.t === 'end') return row(out, false);
            const why = t.t === '}' ? 'this } closes nothing' : t.t === '&' ? '& stands outside a table' : t.v === '\\' ? null : `\\${t.v} has nothing it belongs to`;
            if (why === null) return this.lines(out);
            this.wrong(new TexError(why, this.source, t.from, t.to), out);
        }
    }
    /** Lines broken by \\ outside any environment. */
    lines(first) {
        const rows = [[first]];
        for (;;) {
            rows.push([this.list(() => false)]);
            const t = this.r.next();
            if (t.t === 'end') return tableOf(rows, { align: 'l', display: this.now.display, script: this.script });
            if (t.v !== '\\') this.wrong(new TexError(`"${t.v}" has nothing it belongs to`, this.source, t.from, t.to), rows[rows.length - 1][0]);
        }
    }
    wrong(error, out) {
        if (!this.recover || !(error instanceof TexError)) throw error;
        this.errors.push(error);
        out.push(el('merror', [leaf('mtext', this.source.slice(error.from, Math.max(error.to, error.from + 1)) || '?')], { title: error.reason }));
    }

    /** Atoms up to what ends a list: } & \\ \right \middle \end, or what `stop` knows. */
    list(stop) {
        const out = [];
        for (;;) {
            const t = this.r.next();
            if (t.t === 'end' || t.t === '}' || t.t === '&' || (t.t === 'cmd' && ENDING.has(t.v)) || stop(t)) { this.r.back(t); return out; }
            if (t.t === 'cmd' && has(INFIX, t.v)) return [this.infix(t, out, stop)];
            // A change of style, colour or alphabet holds for the rest of the list.
            if (t.t === 'cmd' && has(STYLES, t.v)) {
                const [display, level] = STYLES[t.v], kids = this.within({ display, level }, () => this.list(stop));
                out.push(...asOne(el('mstyle', spaced(kids, level > 0), { displaystyle: String(display), scriptlevel: String(level) }), kids));
                return out;
            }
            if (t.t === 'cmd' && has(SIZES, t.v)) { const kids = this.list(stop); out.push(...asOne(el('mstyle', spaced(kids, this.script), { mathsize: `${Math.round(SIZES[t.v] * 100)}%` }), kids)); return out; }
            if (t.t === 'cmd' && t.v === 'color') { const mathcolor = this.colour(t), kids = this.list(stop); out.push(...asOne(el('mstyle', spaced(kids, this.script), { mathcolor }), kids)); return out; }
            if (t.t === 'cmd' && OLD_FONTS.has(t.v)) { out.push(...this.within({ variant: VARIANTS[t.v] }, () => this.list(stop))); return out; }
            const count = this.r.stack.length;
            try { const a = this.scripted(t); if (a) out.push(...a); } catch (error) {
                this.wrong(error, out);
                if (this.r.stack.length > count) this.r.raw();   // always onwards
            }
        }
    }
    /** a {b \over c}: what stood before and what comes after. */
    infix(t, before, stop) {
        const kind = INFIX[t.v], thickness = kind.line ? this.width(`\\${t.v}`) : null;
        const after = this.list((u) => stop(u) || false), attrs = {};
        if (kind.linethickness) attrs.linethickness = kind.linethickness;
        if (thickness !== null) attrs.linethickness = `${thickness}em`;
        const f = el('mfrac', [row(before, true), row(after, true)], attrs, 'inner');
        return kind.open ? this.fenced(kind.open, f, kind.close) : f;
    }

    /** A group {...} as one element. */
    group(open) {
        const kids = this.within({}, () => this.list(() => false)), t = this.r.next();
        if (t.t !== '}') {
            if (t.t === 'end') this.fail('this { is never closed', open);
            this.fail(t.t === '&' ? '& stands outside a table' : `\\${t.v} comes before the } that is missing`, t);
        }
        return kids.length === 1 && kids[0].cls === 'op' ? { ...kids[0], cls: 'ord', limits: false } : row(kids, this.script);
    }
    /** An argument, {...} or one atom, as an element. */
    argument(what, change = {}) {
        const t = this.r.next();
        if (t.t === 'end' || t.t === '}' || t.t === '&') { this.r.back(t); this.fail(`${what} is missing an argument`, t.t === 'end' ? this.r.last : t); }
        // Without braces one token is the argument: \frac12 is a half.
        return this.within(change, () => (t.t === '{' ? this.group(t) : row(t.t === 'char' ? [this.character(t, true)] : this.atom(t), this.script)));
    }
    /** What stands in [...], read as mathematics; null when there is none. */
    optional(change = {}) {
        const t = this.r.next();
        if (t.t !== 'char' || t.v !== '[') { this.r.back(t); return null; }
        const kids = this.within(change, () => this.list((u) => u.t === 'char' && u.v === ']')), end = this.r.next();
        if (end.v !== ']') this.fail('this [ is never closed', t);
        return row(kids, true);
    }
    scriptStyle() { return { display: false, level: this.now.level + 1 }; }
    numeratorStyle() { return this.now.display ? { display: false } : this.scriptStyle(); }

    // ---- Scripts ----

    scripted(t) {
        const started = t.t === '^' || t.t === '_' || (t.t === 'char' && t.v === "'");
        if (started) this.r.back(t);
        const atoms = started ? [el('mrow', [])] : this.atom(t);
        if (!atoms || !atoms.length || atoms[atoms.length - 1].cls === null) return atoms;
        const base = atoms[atoms.length - 1];
        let sup = null, sub = null, primes = 0, limits = base.limits || false;
        for (;;) {
            const u = this.r.next();
            if (u.t === 'cmd' && (u.v === 'limits' || u.v === 'nolimits' || u.v === 'displaylimits')) {
                if (base.cls !== 'op') this.fail(`\\${u.v} belongs after an operator`, u);
                limits = u.v === 'limits' ? 'always' : u.v === 'displaylimits' ? 'display' : false;
            } else if (u.t === 'char' && u.v === "'") { if (sup) this.fail('two exponents on one thing', u); primes++; } else if (u.t === '^') {
                if (sup) this.fail('two exponents on one thing: braces say which is meant', u);
                sup = this.argument('^', this.scriptStyle());
            } else if (u.t === '_') {
                if (sub) this.fail('two indices on one thing: braces say which is meant', u);
                sub = this.argument('_', this.scriptStyle());
            } else { this.r.back(u); break; }
        }
        if (primes) {
            const p = mo(['', '′', '″', '‴', '⁗'][primes] || '′'.repeat(primes), 'ord');
            sup = sup ? el('mrow', [p, sup]) : p;
        }
        if (!sup && !sub) return atoms;
        const over = limits === 'always' || (limits === 'display' && this.now.display), core = over && coreOf(base);
        if (core) core.attrs.movablelimits = 'false';
        const tag = over ? (sup && sub ? 'munderover' : sup ? 'mover' : 'munder') : sup && sub ? 'msubsup' : sup ? 'msup' : 'msub';
        atoms[atoms.length - 1] = el(tag, [base, sub, sup].filter(Boolean), {}, base.cls);
        return atoms;
    }

    // ---- Atoms ----

    /** What begins with a token, as a list of elements (none for what makes nothing). */
    atom(t) {
        switch (t.t) {
        case '{': return [this.group(t)];
        case '~': return [space(0.25)];
        case 'char': return [this.character(t)];
        case 'cmd': return this.command(t);
        case '#': return this.fail('# stands outside a macro', t);
        case '$': return this.fail('$ inside mathematics', t);
        default: return this.fail(`${t.v} cannot stand here`, t);
        }
    }
    character(t, alone = false) {
        const c = t.v;
        if (/[0-9]/.test(c)) {   // a whole number at once
            let s = c;
            while (!alone) {
                const u = this.r.raw();
                if (u.t === 'char' && (/[0-9]/.test(u.v) || (u.v === '.' && !s.includes('.') && this.digitNext()))) s += u.v; else { this.r.back(u); break; }
            }
            const v = this.now.variant;
            return leaf('mn', v && v !== 'upright' && v !== 'italic' ? [...s].map((d) => inAlphabet(d, v === 'bold-italic' ? 'bold' : v)).join('') : s);
        }
        const known = CHARS.get(c);
        if (known) return this.symbol(known[0], known[1]);
        return this.letter(c);
    }
    digitNext() { const u = this.r.raw(); this.r.back(u); return u.t === 'char' && /[0-9]/.test(u.v); }
    letter(c, upright = false) {
        const v = this.now.variant;
        if (v === null) return leaf('mi', c, upright ? { mathvariant: 'normal' } : {});
        if (v === 'upright') return leaf('mi', c, { mathvariant: 'normal' });
        if (v === 'bold-italic' && upright) return leaf('mi', inAlphabet(c, 'bold'));
        const m = inAlphabet(c, v);
        return leaf('mi', m, m === c && v !== 'italic' ? { mathvariant: 'normal' } : {});
    }
    symbol(ch, cls) {
        if (cls === 'op') {
            const e = mo(ch, 'op');
            e.limits = /[∫-∰⨌]/.test(ch) ? false : 'display';
            return e;
        }
        if (cls === 'ord' && !/[|‖\/@"'‘′‵√╱╲¬∀∃∄]/.test(ch)) return leaf('mi', ch, { mathvariant: 'normal' });
        return mo(ch, cls, cls === 'open' || cls === 'close' || /[|‖\/╱╲↑↓↕⇑⇓⇕]/.test(ch) ? { stretchy: 'false' } : {});
    }
    named(name, limits) { const e = leaf('mi', name, [...name].length === 1 ? { mathvariant: 'normal' } : {}, 'op'); e.limits = limits ? 'display' : false; return e; }

    command(t) {
        const n = t.v;
        if (LETTERS.has(n)) return [this.letter(LETTERS.get(n), /^[A-Z]/.test(n))];
        if (has(SPACES, n)) return [space(SPACES[n])];
        if (FUNCTION_NAMES.has(n)) return [this.named(FUNCTION_TEXT[n] || n, FUNCTION_NAMES.get(n))];
        if (n === 'dots') { const u = this.r.peek(), k = u.t === 'cmd' ? SYMBOLS.get(u.v) : CHARS.get(u.v); return [mo(k && (k[1] === 'bin' || k[1] === 'rel' || k[1] === 'op') ? '⋯' : '…', 'inner')]; }
        if (SYMBOLS.has(n)) return [this.symbol(...SYMBOLS.get(n))];
        if (has(ACCENTS, n)) return [this.accent(t, ...ACCENTS[n])];
        if (has(UNDER_ACCENTS, n)) {
            const e = el('munder', [this.argument(`\\${n}`), mo(UNDER_ACCENTS[n], 'ord', { stretchy: 'true' })], { accentunder: 'true' });
            return [n === 'underbrace' || n === 'underbracket' ? Object.assign(e, { cls: 'op', limits: 'always' }) : e];
        }
        if (has(LONG_ARROWS, n)) {
            const below = this.optional(this.scriptStyle()), above = this.argument(`\\${n}`, this.scriptStyle()), wide = (e) => el('mpadded', [e], { lspace: '0.5em', width: '+1em' });
            const arrow = mo(LONG_ARROWS[n], 'rel', { stretchy: 'true', minsize: null });
            return [el(below ? 'munderover' : 'mover', [arrow, ...(below ? [wide(below)] : []), wide(above)], {}, 'rel')];
        }
        if (has(VARIANTS, n)) return [this.within({ variant: VARIANTS[n] }, () => { const e = this.argument(`\\${n}`); return VARIANTS[n] === 'upright' ? joined(e) : e; })];
        if (has(TEXTS, n)) return [this.text(t, TEXTS[n])];
        if (has(CLASSES, n)) { const e = this.argument(`\\${n}`), cls = CLASSES[n], out = { ...e, cls }; if (cls === 'op') out.limits = 'display'; return [out]; }
        if (has(STRIKES, n)) return [el('menclose', [this.argument(`\\${n}`)], { notation: STRIKES[n] })];
        const size = /^([bB]igg?)([lrm]?)$/.exec(n);
        if (size) {
            const { ch } = this.delimiter(t), h = `${BIG[size[1]]}em`;
            return [mo(ch, { l: 'open', r: 'close', m: 'rel' }[size[2]] || 'ord', { stretchy: 'true', symmetric: 'true', minsize: h, maxsize: h })];
        }
        if (has(COMMANDS, n)) return COMMANDS[n].call(this, t);
        return this.fail(`\\${n} is not known`, t);
    }
    accent(t, ch, stretchy) {
        const base = this.argument(`\\${t.v}`), e = el('mover', [base, mo(ch, 'ord', { stretchy: String(stretchy) })], { accent: 'true' });
        return t.v === 'overbrace' || t.v === 'overbracket' ? Object.assign(e, { cls: 'op', limits: 'always' }) : e;
    }

    // ---- Delimiters ----

    delimiter(call) {
        const t = this.r.next(), name = t.t === 'cmd' ? t.v : null;
        if (name !== null ? DELIMITER_NAMES.has(name) : t.t === 'char' && DELIMITERS.has(t.v)) {
            const ch = name === null ? DELIMITERS.get(t.v) : name === '{' || name === '}' ? name : SYMBOLS.get(name)[0];
            return { ch, t };
        }
        return this.fail(`\\${call.v} needs a delimiter after it, not "${t.v}"`, t);
    }
    fenced(open, inner, close) {
        const side = (ch, cls) => (ch ? [mo(ch, cls, { stretchy: 'true', symmetric: 'true', fence: 'true' })] : []);
        return el('mrow', [...side(open, 'open'), ...(Array.isArray(inner) ? inner : [inner]), ...side(close, 'close')], {}, 'inner');
    }
    left(t) {
        const { ch: open } = this.delimiter(t), kids = [];
        for (;;) {
            const part = this.within({}, () => this.list(() => false)), u = this.r.next();
            kids.push(...spaced(part, this.script));
            if (u.t === 'cmd' && u.v === 'right') return [this.fenced(open, kids, this.delimiter(u).ch)];
            if (u.t !== 'cmd' || u.v !== 'middle') { this.r.back(u); this.fail(u.t === 'end' ? 'this \\left has no \\right' : `\\left has no \\right before this ${u.t === 'cmd' ? `\\${u.v}` : u.v}`, u.t === 'end' ? t : u); }
            const { ch } = this.delimiter(u);
            if (ch) kids.push(mo(ch, 'rel', { stretchy: 'true', symmetric: 'true', fence: 'true', lspace: '0.05em', rspace: '0.05em' }));
        }
    }

    // ---- Text, colours, lengths ----

    text(call, face, tokens = null) {
        const list = tokens || this.r.argument(`\\${call.v}`, call), out = [];
        let s = '';
        const flush = () => { if (s) out.push(leaf('mtext', (face ? [...s].map((c) => inAlphabet(c, face)).join('') : s).replace(/^ | $/g, '\u00a0').replace(/ {2,}/g, ' '))); s = ''; };
        for (let i = 0; i < list.length; i++) {
            const t = list[i];
            if (t.t === '$') {
                const end = list.findIndex((u, j) => j > i && u.t === '$');
                if (end < 0) this.fail('this $ is never closed', t);
                flush();
                out.push(this.nested(list.slice(i + 1, end), t));
                i = end;
            } else if (t.t === 'cmd' && has(TEXTS, t.v)) {
                flush();
                const [inner, next] = braced(list, i + 1);
                if (!inner) this.fail(`\\${t.v} is missing an argument`, t);
                out.push(this.text(t, TEXTS[t.v] || face, inner));
                i = next - 1;
            } else if (t.t === 'cmd') {
                const known = LETTERS.get(t.v) || (SYMBOLS.get(t.v) || [])[0] || (has(SPACES, t.v) ? '\u00a0' : t.v === '\\' ? ' ' : null);
                if (known === null) this.fail(`\\${t.v} has no meaning inside text`, t);
                s += known;
            } else if (t.t === '~') s += '\u00a0'; else if (t.t !== '{' && t.t !== '}' && !t.after) s += t.v; else if (t.after && list[i - 1] && list[i - 1].t !== 'cmd') s += ' ';
        }
        flush();
        return out.length === 1 ? out[0] : el('mrow', out);
    }
    /** Tokens read as mathematics of their own. */
    nested(tokens, at) {
        const kept = this.r.stack;
        this.r.stack = tokens.slice().reverse();
        try {
            const kids = this.within({ display: false, level: 0, variant: null }, () => this.list(() => false)), t = this.r.next();
            if (t.t !== 'end') this.fail(`"${t.v}" has nothing it belongs to`, t);
            return row(kids, false);
        } catch (error) { if (error instanceof TexError && error.from >= this.source.length) this.fail(error.reason, at); throw error; } finally { this.r.stack = kept; }
    }
    colour(call) {
        const model = this.r.words(`\\${call.v}`, true), v = this.r.words(`\\${call.v}`), list = v.split(',').map(Number);
        if (model === 'HTML' && /^[0-9a-fA-F]{6}$/.test(v)) return `#${v}`;
        if (model === 'rgb' && list.length === 3 && list.every((x) => x >= 0 && x <= 1)) return `#${list.map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('')}`;
        if (model === 'RGB' && list.length === 3 && list.every((x) => x >= 0 && x <= 255)) return `#${list.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;
        if (model === 'gray' && list[0] >= 0 && list[0] <= 1) return `#${Math.round(list[0] * 255).toString(16).padStart(2, '0').repeat(3)}`;
        if ((model === null || model === 'named') && (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v) || /^[A-Za-z]+$/.test(v))) return v.startsWith('#') ? v : v.toLowerCase();
        return this.fail(`"${v}" is no colour${model ? ` of the model ${model}` : ''}`, call, this.r.last);
    }
    length(text, call) {
        const m = /^([+-]?(?:\d+\.?\d*|\.\d+))\s*([a-z]{2})$/.exec(text.trim());
        if (!m || !has(EM, m[2])) this.fail(`"${text}" is no length (such as 2em or 5pt)`, call, this.r.last);
        return Number(m[1]) * EM[m[2]];
    }
    /** A length without braces, as \kern takes it. */
    width(what) {
        const call = this.r.last;
        this.r.skipSpace();
        const t = this.r.raw();
        this.r.back(t);
        if (t.t === '{') return this.length(this.r.words(what), call);
        let s = '';
        for (;;) {
            const u = this.r.raw();
            if (u.t === 'space' && !/[a-z]$/.test(s)) continue;
            if (u.t !== 'char' || !/[-+.0-9a-z]/.test(u.v)) { this.r.back(u); break; }
            s += u.v;
            if (/[a-z]{2}$/.test(s)) break;
        }
        return Number(this.length(s, call).toFixed(4));
    }

    fraction(t, attrs = {}, style = null) {
        const change = style ? (style[0] ? { display: false, level: 0 } : { display: false, level: Math.max(1, this.now.level + 1) }) : this.numeratorStyle();
        const a = this.argument(`\\${t.v}`, change), b = this.argument(`\\${t.v}`, change), f = el('mfrac', [a, b], attrs, 'inner');
        return style ? el('mstyle', [f], { displaystyle: String(style[0]), scriptlevel: String(style[1]) }, 'inner') : f;
    }

    // ---- Environments ----

    begin(t) {
        const name = this.r.words('\\begin'), env = ENVIRONMENTS[name];
        if (!has(ENVIRONMENTS, name)) this.fail(`there is no environment "${name}"`, t, this.r.last);
        const spec = env.columns ? this.r.words(`\\begin{${name}}`) : null, position = env.position ? this.r.words('', true) : null;
        const cell = env.style ? { display: env.style === 'display', level: env.style === 'script' ? 1 : this.now.level } : { display: false };
        const rows = [], marks = { lines: [], gaps: [], tags: [], text: [] };
        const hlines = () => { for (;;) { const u = this.r.next(); if (u.t === 'cmd' && (u.v === 'hline' || u.v === 'hdashline')) marks.lines.push([rows.length, u.v === 'hline' ? 'solid' : 'dashed']); else { this.r.back(u); return; } } };
        this.within(cell, () => {
            for (let current = []; ;) {
                if (!current.length) hlines();
                current.push(this.cell(marks, rows.length));
                const u = this.r.next();
                if (u.t === '&') continue;
                if (u.t === 'cmd' && u.v === '\\') {
                    const gap = this.gap();
                    if (gap) marks.gaps[rows.length] = gap;
                    rows.push(current); current = [];
                    continue;
                }
                if (u.t === 'cmd' && u.v === 'end') {
                    const closing = this.r.words('\\end');
                    if (closing !== name) this.fail(`\\end{${closing}} closes \\begin{${name}}`, u, this.r.last);
                    if (current.length > 1 || current[0].length) rows.push(current);
                    return;
                }
                this.fail(u.t === 'end' ? `\\begin{${name}} has no \\end{${name}}` : `"${u.t === 'cmd' ? '\\' : ''}${u.v}" comes before \\end{${name}}`, u.t === 'end' ? t : u);
            }
        });
        const table = tableOf(rows, { ...env, spec, position, marks, script: cell.level > 0, wrong: (why) => this.fail(why, t) });
        return [env.open !== undefined ? this.fenced(env.open, table, env.close) : table];
    }
    cell(marks, r) {
        const out = [];
        for (;;) {
            out.push(...this.list((u) => u.t === 'cmd' && CELL.has(u.v)));
            const u = this.r.next();
            if (u.t !== 'cmd' || !CELL.has(u.v)) { this.r.back(u); return out; }
            if (u.v === 'tag' || u.v === 'tag*') { const words = this.text(u, null); marks.tags[r] = u.v === 'tag' ? el('mrow', [leaf('mtext', '('), words, leaf('mtext', ')')]) : words; } else if (u.v === 'label') this.r.words('\\label');
            else if (u.v === 'hdotsfor') { const n = Number(this.r.words('\\hdotsfor')); if (!(n > 0)) this.fail('\\hdotsfor needs a number of columns', u); out.push(Object.assign(mo('…', 'inner'), { span: n })); } else if (u.v === 'intertext' || u.v === 'shortintertext') marks.text.push([r, this.text(u, null)]);
        }
    }
    gap() {
        const t = this.r.raw();
        if (t.t === 'char' && t.v === '[') { const words = this.r.upTo([{ t: 'char', v: ']' }], t).map((u) => u.v).join(''); return this.length(words, t); }
        if (!(t.t === 'char' && t.v === '*')) this.r.back(t);
        return 0;
    }
}
const ENDING = new Set(['\\', 'right', 'middle', 'end']);
const CELL = new Set(['tag', 'tag*', 'label', 'notag', 'nonumber', 'hdotsfor', 'intertext', 'shortintertext']);
const OLD_FONTS = new Set(['rm', 'bf', 'it', 'cal', 'frak', 'Bbb', 'sf', 'tt']);
/** What a style holds: as one element, whose space to its neighbours is that of what is in it. */
const asOne = (e, kids) => { const real = kids.filter((k) => k.cls !== null); if (real.length === 1) e.cls = real[0].cls; return [e]; };
/** Upright letters side by side as one word. */
function joined(e) {
    const list = e.tag === 'mrow' ? e.kids : [e];
    if (list.length < 2 || !list.every((k) => (k.tag === 'mi' && k.text !== null) || k.tag === 'mn')) return e;
    return leaf('mi', list.map((k) => k.text).join(''), {});
}
/** [tokens inside, where to go on] of a group or of one token. */
function braced(list, i) {
    while (list[i] && list[i].t === 'space') i++;
    if (!list[i]) return [null, i];
    if (list[i].t !== '{') return [[list[i]], i + 1];
    for (let j = i, depth = 0; j < list.length; j++) {
        if (list[j].t === '{') depth++;
        if (list[j].t === '}' && --depth === 0) return [list.slice(i + 1, j), j + 1];
    }
    return [null, list.length];
}

const phantom = (keep) => function phantomOf(t) {
    const e = el('mphantom', [this.argument(`\\${t.v}`)]);
    return [keep === 'both' ? e : el('mpadded', [e], keep === 'width' ? { height: '0', depth: '0' } : { width: '0' })];
};
const stacked = (under) => function stack(t) {
    const script = this.argument(`\\${t.v}`, this.scriptStyle()), base = this.argument(`\\${t.v}`), cls = t.v === 'stackrel' ? 'rel' : coreOf(base) ? classOf(coreOf(base).text) : 'ord';
    if (coreOf(base)) coreOf(base).attrs.movablelimits = 'false';
    return [el(under ? 'munder' : 'mover', [base, script], {}, cls)];
};
const classOf = (ch) => { const k = CHARS.get(ch) || [...SYMBOLS.values()].find(([c]) => c === ch); return k ? k[1] : 'ord'; };
const lap = (lspace) => function lapped(t) { return [el('mpadded', [this.argument(`\\${t.v}`)], { width: '0', lspace })]; };
const skip = function skip() { return [space(this.width('a space'))]; };
const COMMANDS = {
    frac(t) { return [this.fraction(t)]; },
    dfrac(t) { return [this.fraction(t, {}, [true, 0])]; },
    tfrac(t) { return [this.fraction(t, {}, [false, 0])]; },
    cfrac(t) {
        const side = this.r.words('', true), a = this.argument('\\cfrac', { display: true, level: 0 }), b = this.argument('\\cfrac', { display: true, level: 0 });
        const full = (e) => el('mstyle', [e], { displaystyle: 'true', scriptlevel: '0' });
        return [el('mfrac', [el('mpadded', [full(a)], { height: '+0.15em', style: side ? `text-align:${side === 'l' ? 'left' : 'right'}` : null }), full(b)], {}, 'inner')];
    },
    binom(t) { return [this.fenced('(', this.fraction(t, { linethickness: '0' }), ')')]; },
    dbinom(t) { return [this.fenced('(', this.fraction(t, { linethickness: '0' }, [true, 0]), ')')]; },
    tbinom(t) { return [this.fenced('(', this.fraction(t, { linethickness: '0' }, [false, 0]), ')')]; },
    genfrac(t) {
        const side = () => { const list = this.r.argument('\\genfrac', t).filter((u) => u.t !== 'space'); if (!list.length) return ''; this.r.back(list[0]); return this.delimiter(t).ch; };
        const open = side(), close = side(), line = this.r.words('\\genfrac'), style = this.r.words('\\genfrac');
        if (style && !/^[0-3]$/.test(style)) this.fail('the style in \\genfrac is a number from 0 to 3', t);
        const f = this.fraction(t, line ? { linethickness: `${Number(this.length(line, t).toFixed(4))}em` } : {}, style ? [style === '0', Math.max(0, Number(style) - 1)] : null);
        return [open || close ? this.fenced(open, f, close) : f];
    },
    sqrt() {
        const n = this.optional({ display: false, level: this.now.level + 2 }), x = this.argument('\\sqrt');
        return [n ? el('mroot', [x, n]) : el('msqrt', [x])];
    },
    left(t) { return this.left(t); },
    begin(t) { return this.begin(t); },
    operatorname(t) { return this.operator(t, false); },
    'operatorname*'(t) { return this.operator(t, true); },
    not(t) {
        const e = this.argument('\\not'), core = coreOf(e);
        if (!core) { if (e.text === null) this.fail('\\not strikes out one sign', t); return [{ ...e, text: `${e.text}\u0338` }]; }
        const cls = classOf(core.text);
        core.text = NEGATED[core.text] || `${core.text}\u0338`;
        return [{ ...e, cls }];
    },
    overset: stacked(false), stackrel: stacked(false), underset: stacked(true),
    textcolor(t) { const c = this.colour(t), e = this.argument('\\textcolor'); return [el('mstyle', [e], { mathcolor: c }, e.cls)]; },
    colorbox(t) { const c = this.colour(t); return [el('mpadded', [this.text(t, null)], { mathbackground: c, lspace: '0.3em', width: '+0.6em', height: '+0.3em', depth: '+0.3em' })]; },
    fcolorbox(t) { const line = this.colour(t), c = this.colour(t); return [el('menclose', [el('mstyle', [this.text(t, null)], { mathcolor: 'currentcolor' })], { notation: 'box', mathcolor: line, mathbackground: c })]; },
    boxed() { return [el('menclose', [el('mstyle', [this.argument('\\boxed', { display: true, level: 0 })], { displaystyle: 'true', scriptlevel: '0' })], { notation: 'box' })]; },
    fbox(t) { return [el('menclose', [this.text(t, null)], { notation: 'box' })]; },
    phantom: phantom('both'), hphantom: phantom('width'), vphantom: phantom('height'),
    mathstrut() { return [el('mpadded', [el('mphantom', [mo('(', 'ord', { stretchy: 'false' })])], { width: '0' })]; },
    smash(t) { const o = this.r.words('', true), e = this.argument(`\\${t.v}`); return [el('mpadded', [e], { ...(o !== 'b' ? { height: '0' } : {}), ...(o !== 't' ? { depth: '0' } : {}) })]; },
    mathllap: lap('-1width'), mathrlap: lap('0'), mathclap: lap('-0.5width'), llap: lap('-1width'), rlap: lap('0'),
    kern: skip, mkern: skip, mskip: skip, hskip: skip, hspace: skip, 'hspace*': skip, mspace: skip,
    raisebox(t) { const v = this.length(this.r.words('\\raisebox'), t); return [el('mpadded', [this.text(t, null)], { voffset: `${v}em`, height: `${v < 0 ? '' : '+'}${v}em`, depth: `${v < 0 ? '+' : '-'}${Math.abs(v)}em` })]; },
    bmod() { return [mo('mod', 'bin')]; },
    mod() { const e = this.argument('\\mod'); return [space(1), leaf('mi', 'mod'), space(1 / 3), e]; },
    pmod() { const e = this.argument('\\pmod'); return [space(this.now.display ? 1 : 0.4444), el('mrow', [mo('(', 'open', { stretchy: 'false' }), leaf('mi', 'mod'), space(1 / 3), e, mo(')', 'close', { stretchy: 'false' })])]; },
    pod() { const e = this.argument('\\pod'); return [space(this.now.display ? 1 : 0.4444), el('mrow', [mo('(', 'open', { stretchy: 'false' }), e, mo(')', 'close', { stretchy: 'false' })])]; },
    substack(t) {
        const tokens = this.r.argument('\\substack', t), rows = [[]];
        let depth = 0;
        for (const u of tokens) { if (u.t === '{') depth++; if (u.t === '}') depth--; if (depth === 0 && u.t === 'cmd' && u.v === '\\') rows.push([]); else rows[rows.length - 1].push(u); }
        const level = this.now.level;
        return [tableOf(rows.map((l) => [[this.nested(l, t)]]), { align: 'c', gap: 0, high: 0, script: level > 0 })];
    },
    nonumber() { return []; }, notag() { return []; }, allowbreak() { return []; }, nobreak() { return []; }, relax() { return []; }, strut() { return COMMANDS.mathstrut.call(this); },
    label() { this.r.words('\\label'); return []; },
    tag(t) { return [space(2), leaf('mtext', '('), this.text(t, null), leaf('mtext', ')')]; },
    mathchoice() {
        const all = [[true, 0], [false, 0], [false, 1], [false, 2]].map(([display, level]) => this.argument('\\mathchoice', { display, level }));
        return [all[this.now.display ? 0 : Math.min(3, this.now.level + 1)]];
    },
    TeX() { return [leaf('mtext', 'TeX')]; }, LaTeX() { return [leaf('mtext', 'LaTeX')]; },
};
Parser.prototype.operator = function operator(t, limits) {
    const e = this.within({ variant: 'upright' }, () => this.argument(`\\${t.v}`)), word = joined(e), one = word.tag === 'mi' ? this.named(word.text, limits) : { ...word, cls: 'op', limits: limits ? 'display' : false };
    return [one];
};
/** Whether a command has a meaning of its own. */
export function isKnown(name) {
    return LETTERS.has(name) || SYMBOLS.has(name) || FUNCTION_NAMES.has(name) || CELL.has(name) || ENDING.has(name) || /^[bB]igg?[lrm]?$/.test(name)
        || [SPACES, ACCENTS, UNDER_ACCENTS, LONG_ARROWS, VARIANTS, TEXTS, CLASSES, STRIKES, COMMANDS, STYLES, SIZES, INFIX].some((o) => has(o, name)) || name === 'color' || name === 'dots';
}
