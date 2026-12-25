// parse.js — JavaScript as a tree, in the form of ESTree with `start` and `end` offsets:
// what a refactoring has to be sure of, the lexer's colours do not say. Also the tokens
// and the comments, each with where it is.
//
//   const { body, tokens, comments } = parse(text);     // throws a ParseError with `pos`
//
// It reads modules of today's JavaScript, and is lenient: what it accepts may still be an
// error. JSX, types and decorators it does not read, and says so by throwing. An expression in
// brackets has `outer`, [start, end] with them.

export class ParseError extends Error {
    constructor(message, pos, line) { super(`line ${line}: ${message}`); this.pos = pos; this.line = line; }
}

const SPACE = /[\s\ufeff]+/y, LETTERS = 'A-Za-z_$\\u00aa-\\u1fff\\u2070-\\u2fff\\u3040-\\uffef';
const NAME = new RegExp(`#?[${LETTERS}][${LETTERS}\\d\\u200c\\u200d]*`, 'y');
const NUMBER = /0[xX][\da-fA-F_]+n?|0[oO][0-7_]+n?|0[bB][01_]+n?|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?[\d_]+)?n?/y;
const STRING = /"(?:[^"\\\n]|\\(?:\r\n|[\s\S]))*"|'(?:[^'\\\n]|\\(?:\r\n|[\s\S]))*'/y;
const MARK = /\.\.\.|=>|===|!==|\*\*=|>>>=|<<=|>>=|&&=|\|\|=|\?\?=|>>>|\?\.(?!\d)|==|!=|\*\*|\*=|\+\+|\+=|--|-=|>>|>=|<<|<=|&&|&=|\|\||\|=|\?\?|\^=|%=|\/=|[{}()[\];,.=!*+\-><&|?:^~%/@]/y;
const REGEXP = /\/(?![*/])(?:[^\\/[\n]|\\[^\n]|\[(?:[^\]\\\n]|\\[^\n])*\])+\/[A-Za-z]*/y;

/** Words that cannot be a name. */
export const RESERVED = new Set(('break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super '
    + 'switch this throw true try typeof var void while with yield let static implements interface package private protected public await').split(' '));
// Those that are never one where a value is read.
const NEVER = new Set('break case catch const continue debugger default do else enum export extends finally for if in instanceof return switch throw try var while with'.split(' '));

const BINARY = { '??': 1, '||': 2, '&&': 3, '|': 4, '^': 5, '&': 6, '==': 7, '!=': 7, '===': 7, '!==': 7, '<': 8, '>': 8, '<=': 8, '>=': 8, instanceof: 8, in: 8, '<<': 9, '>>': 9, '>>>': 9, '+': 10, '-': 10, '*': 11, '/': 11, '%': 11, '**': 12 };
const ASSIGN = new Set(['=', '+=', '-=', '*=', '/=', '%=', '**=', '<<=', '>>=', '>>>=', '&=', '|=', '^=', '&&=', '||=', '??=']);
const UNARY = new Set(['!', '~', '+', '-', 'typeof', 'void', 'delete']);

/** A text as a Program node: { type, start, end, body, tokens: [{ type, value, start, end, nl }], comments: [{ start, end, block }] }. */
export function parse(text) { return new Parser(text).program(); }

/** What reads it. service/tolerant.js goes on where this one throws. */
export class Parser {
    constructor(text, more = {}) {
        Object.assign(this, { text, pos: 0, last: 0, tokens: [], comments: [], fn: { async: true, gen: false }, noIn: false, ...more });
        if (text.startsWith('#!')) { const end = text.indexOf('\n'); this.pos = end < 0 ? text.length : end; this.comments.push({ start: 0, end: this.pos, block: false }); }
        this.scan();
    }

    fail(message, pos = this.t.start) { throw new ParseError(message, pos, this.text.slice(0, pos).split('\n').length); }

    // ── Tokens ──────────────────────────────────────────────────────────────

    match(re) { re.lastIndex = this.pos; const m = re.exec(this.text); return m ? m[0] : ''; }

    // Read the token at `pos` into `t`: { type, value, start, end, nl }, `nl` for a line end before it.
    scan() {
        const { text } = this;
        let nl = this.pos === 0;
        for (;;) {
            const space = this.match(SPACE);
            if (space) { this.pos += space.length; nl ||= /[\n\r\u2028\u2029]/.test(space); }
            if (text[this.pos] !== '/' || (text[this.pos + 1] !== '/' && text[this.pos + 1] !== '*')) break;
            const block = text[this.pos + 1] === '*', start = this.pos;
            let end = text.indexOf(block ? '*/' : '\n', start + 2);
            if (end < 0) { if (block) this.unended(start); end = text.length; } else if (block) end += 2;
            this.comments.push({ start, end, block });
            if (block && text.slice(start, end).includes('\n')) nl = true;
            this.pos = end;
        }
        const start = this.pos, c = text[start];
        let type = 'mark', value = '';
        if (c === undefined) type = 'end';
        else if (c === '`') value = c;
        else if (c === '"' || c === "'") { type = 'string'; value = this.match(STRING); } else if (/\d/.test(c) || (c === '.' && /\d/.test(text[start + 1] || ''))) { type = 'number'; value = this.match(NUMBER); } else {
            value = this.match(NAME);
            if (value) type = 'name'; else value = this.match(MARK);
        }
        this.t = { type, value, start, end: start + value.length, nl };
        if (!value && type !== 'end') this.unknown(c);
        this.pos = this.t.end;
        this.tokens.push(this.t);
    }

    unended(start) { this.t = { start }; this.fail('a comment that does not end'); }
    unknown(c) { this.fail(`${JSON.stringify(c)} is not understood`); }
    // Whether there is no more of something that a } ends.
    over() { return this.t.type === 'end'; }

    next() { const { t } = this; this.last = t.end; this.scan(); return t; }

    // The token after this one, without going to it.
    peek() {
        const { pos, last, t, tokens, comments } = this, n = tokens.length, k = comments.length;
        this.scan();
        const after = this.t;
        Object.assign(this, { pos, last, t });
        tokens.length = n;
        comments.length = k;
        return after;
    }

    is(value) { return this.t.value === value && (this.t.type === 'mark' || this.t.type === 'name'); }
    eat(value) { if (!this.is(value)) return false; this.next(); return true; }
    want(value) { if (!this.is(value)) this.fail(`${value} is missing before ${this.t.value ? JSON.stringify(this.t.value.slice(0, 30)) : 'the end'}`); return this.next(); }
    semi() { if (!this.eat(';') && !this.is('}') && this.t.type !== 'end' && !this.t.nl) this.fail(`${JSON.stringify(this.t.value.slice(0, 30))} was not expected`); }

    node(type, start, props) { return { type, start, end: this.last, ...props }; }

    // Something between brackets, where `in` is an operator again.
    free(fn) { const { noIn } = this; this.noIn = false; const r = fn(); this.noIn = noIn; return r; }

    // ── Statements ──────────────────────────────────────────────────────────

    program() {
        const body = [];
        while (this.t.type !== 'end') body.push(this.statement(true));
        this.tokens.pop();
        return { type: 'Program', start: 0, end: this.text.length, body, tokens: this.tokens, comments: this.comments };
    }

    block() {
        const { start } = this.want('{'), body = [];
        while (!this.is('}') && !this.over(start)) body.push(this.statement());
        this.want('}');
        return this.node('BlockStatement', start, { body });
    }

    statement(top = false) {
        const { t } = this, { start } = t;
        if (t.type === 'name') {
            switch (t.value) {
                case 'var': case 'const': return this.declaration(true);
                case 'let': { const p = this.peek(); if (p.type === 'name' || p.value === '[' || p.value === '{') return this.declaration(true); break; }
                case 'using': case 'await': if (this.disposes()) return this.declaration(true); break;
                case 'function': return this.fun(start, { statement: true });
                case 'async': { const p = this.peek(); if (p.value === 'function' && p.type === 'name' && !p.nl) { this.next(); return this.fun(start, { statement: true, async: true }); } break; }
                case 'class': return this.klass(true);
                case 'import': { const p = this.peek(); if (p.value === '(' || p.value === '.') break; if (!top) this.fail('import inside a block'); return this.importing(); }
                case 'export': if (!top) this.fail('export inside a block'); return this.exporting();
                case 'if': {
                    this.next();
                    const test = this.condition(), consequent = this.statement(), alternate = this.eat('else') ? this.statement() : null;
                    return this.node('IfStatement', start, { test, consequent, alternate });
                }
                case 'for': return this.loop();
                case 'while': { this.next(); const test = this.condition(), body = this.statement(); return this.node('WhileStatement', start, { test, body }); }
                case 'do': {
                    this.next();
                    const body = this.statement();
                    this.want('while');
                    const test = this.condition();
                    this.eat(';');
                    return this.node('DoWhileStatement', start, { body, test });
                }
                case 'return': case 'throw': {
                    this.next();
                    const argument = this.is(';') || this.is('}') || this.t.type === 'end' || this.t.nl ? null : this.expression();
                    this.semi();
                    return this.node(t.value === 'return' ? 'ReturnStatement' : 'ThrowStatement', start, { argument });
                }
                case 'break': case 'continue': {
                    this.next();
                    const label = this.t.type === 'name' && !this.t.nl ? this.name() : null;
                    this.semi();
                    return this.node(t.value === 'break' ? 'BreakStatement' : 'ContinueStatement', start, { label });
                }
                case 'switch': return this.choice();
                case 'try': {
                    this.next();
                    const block = this.block();
                    let handler = null, finalizer = null;
                    if (this.is('catch')) {
                        const from = this.next().start;
                        let param = null;
                        if (this.eat('(')) { param = this.pattern(); this.want(')'); }
                        const body = this.block();
                        handler = this.node('CatchClause', from, { param, body });
                    }
                    if (this.eat('finally')) finalizer = this.block();
                    if (!handler && !finalizer) this.fail('try without catch or finally');
                    return this.node('TryStatement', start, { block, handler, finalizer });
                }
                case 'debugger': this.next(); this.semi(); return this.node('DebuggerStatement', start, {});
                case 'with': this.fail('with is not read'); break;
                default:
            }
            if (!RESERVED.has(t.value) && this.peek().value === ':') {
                const label = this.name();
                this.next();
                const body = this.statement();
                return this.node('LabeledStatement', start, { label, body });
            }
        }
        if (this.is('{')) return this.block();
        if (this.eat(';')) return this.node('EmptyStatement', start, {});
        if (this.is('@')) this.fail('decorators are not read');
        const expression = this.expression();
        this.semi();
        return this.node('ExpressionStatement', start, { expression });
    }

    condition() { this.want('('); const e = this.free(() => this.expression()); this.want(')'); return e; }

    // Whether `using x` or `await using x` begins here; goes to the `using`.
    disposes() {
        const named = (p) => p.type === 'name' && !p.nl && !NEVER.has(p.value) && p.value !== 'of';
        if (this.is('using')) return named(this.peek());
        if (!this.fn.async) return false;
        const p = this.peek();
        if (p.value !== 'using' || p.nl || !/^\s+[A-Za-z_$][\w$]*\s*(?:=|of\b)/.test(this.text.slice(p.end, p.end + 200))) return false;
        this.next();
        return true;
    }

    declaration(ends) {
        const { start, value: kind } = this.next(), declarations = [];
        do {
            const from = this.t.start, id = this.pattern(), init = this.eat('=') ? this.assign() : null;
            declarations.push(this.node('VariableDeclarator', from, { id, init }));
        } while (this.eat(','));
        if (ends) this.semi();
        return this.node('VariableDeclaration', start, { kind, declarations });
    }

    loop() {
        const { start } = this.next(), wait = this.eat('await');
        this.want('(');
        let init = null;
        if (!this.is(';')) {
            this.noIn = true;
            const p = this.is('let') && this.peek();
            init = this.is('var') || this.is('const') || this.disposes() || (p && (p.type === 'name' || p.value === '[' || p.value === '{')) ? this.declaration(false) : this.expression();
            this.noIn = false;
        }
        const each = this.is('of') ? 'ForOfStatement' : this.is('in') ? 'ForInStatement' : '';
        if (each) {
            this.next();
            const left = init.type === 'VariableDeclaration' ? init : this.toPattern(init), right = each === 'ForOfStatement' ? this.assign() : this.expression();
            this.want(')');
            const body = this.statement();
            return this.node(each, start, { left, right, body, await: wait });
        }
        this.want(';');
        const test = this.is(';') ? null : this.expression();
        this.want(';');
        const update = this.is(')') ? null : this.expression();
        this.want(')');
        const body = this.statement();
        return this.node('ForStatement', start, { init, test, update, body });
    }

    choice() {
        const { start } = this.next(), discriminant = this.condition(), cases = [];
        const { start: open } = this.want('{');
        while (!this.is('}') && !this.over(open)) {
            const from = this.t.start, test = this.eat('default') ? null : (this.want('case'), this.expression()), consequent = [];
            this.want(':');
            while (!this.is('case') && !this.is('default') && !this.is('}') && !this.over(open)) consequent.push(this.statement());
            cases.push(this.node('SwitchCase', from, { test, consequent }));
        }
        this.want('}');
        return this.node('SwitchStatement', start, { discriminant, cases });
    }

    // ── Modules ─────────────────────────────────────────────────────────────

    literal() { if (this.t.type !== 'string') this.fail('a module\'s name is missing'); const { value: raw, start } = this.next(); return this.node('Literal', start, { raw, value: raw.slice(1, -1) }); }
    named() { return this.t.type === 'string' ? this.literal() : this.name(true); }
    source() { this.want('from'); const s = this.literal(); if (this.is('with') && !this.t.nl) { this.next(); this.object(); } return s; }

    // { a, b as c }: `make(first, second or null, start)` for each.
    list(make) {
        const out = [];
        this.want('{');
        while (!this.is('}')) {
            const { start } = this.t, a = this.named(), b = this.eat('as') ? this.named() : null;
            out.push(make(a, b, start));
            if (!this.eat(',')) break;
        }
        this.want('}');
        return out;
    }

    importing() {
        const { start } = this.next(), specifiers = [];
        if (this.t.type === 'string') {
            const source = this.literal();
            if (this.is('with') && !this.t.nl) { this.next(); this.object(); }
            this.semi();
            return this.node('ImportDeclaration', start, { specifiers, source });
        }
        if (this.t.type === 'name') { const local = this.name(); specifiers.push(this.node('ImportDefaultSpecifier', local.start, { local })); if (this.eat(',') && !this.is('{') && !this.is('*')) this.fail('names to import are missing'); }
        if (this.is('*')) { const from = this.next().start; this.want('as'); const local = this.name(); specifiers.push(this.node('ImportNamespaceSpecifier', from, { local })); } else if (this.is('{')) {
            specifiers.push(...this.list((imported, local, from) => this.node('ImportSpecifier', from, { imported, local: local || imported, alone: !local })));
        }
        const source = this.source();
        this.semi();
        return this.node('ImportDeclaration', start, { specifiers, source });
    }

    exporting() {
        const { start } = this.next();
        if (this.eat('*')) {
            const exported = this.eat('as') ? this.named() : null, source = this.source();
            this.semi();
            return this.node('ExportAllDeclaration', start, { exported, source });
        }
        if (this.is('{')) {
            const specifiers = this.list((local, exported, from) => this.node('ExportSpecifier', from, { local, exported: exported || local, alone: !exported })), source = this.is('from') ? this.source() : null;
            this.semi();
            return this.node('ExportNamedDeclaration', start, { declaration: null, specifiers, source });
        }
        if (this.eat('default')) {
            const { t } = this, p = t.value === 'async' ? this.peek() : null, async = !!p && p.value === 'function' && !p.nl;
            let declaration;
            if (async) this.next();
            if (async || this.is('function')) declaration = this.fun(t.start, { statement: true, async, unnamed: true });
            else if (this.is('class')) declaration = this.klass(true, true);
            else { declaration = this.assign(); this.semi(); }
            return this.node('ExportDefaultDeclaration', start, { declaration });
        }
        if (!/^(?:var|let|const|function|async|class)$/.test(this.t.value)) this.fail(`export ${this.t.value} is not read`);
        const declaration = this.statement();
        return this.node('ExportNamedDeclaration', start, { declaration, specifiers: [], source: null });
    }

    // ── Functions and classes ───────────────────────────────────────────────

    // `any` is for the name of a property, which may be a keyword.
    name(any = false) {
        if (this.t.type !== 'name' || (!any && (NEVER.has(this.t.value) || this.t.value[0] === '#'))) this.fail(`a name is missing before ${JSON.stringify(this.t.value.slice(0, 30))}`);
        const { start, value: name } = this.next();
        return this.node('Identifier', start, { name });
    }

    fun(start, { statement = false, async = false, unnamed = false } = {}) {
        this.want('function');
        const generator = this.eat('*'), id = this.is('(') && (!statement || unnamed) ? null : this.name();
        return this.rest(statement ? 'FunctionDeclaration' : 'FunctionExpression', start, { id, async, generator });
    }

    // The parameters and the body.
    rest(type, start, { async = false, generator = false, ...props }) {
        const { fn } = this;
        this.fn = { async, gen: generator };
        const params = this.free(() => this.params()), body = this.free(() => this.block());
        this.fn = fn;
        return this.node(type, start, { ...props, async, generator, params, body });
    }

    params() {
        const out = [];
        this.want('(');
        while (!this.is(')')) { out.push(this.element()); if (!this.eat(',')) break; }
        this.want(')');
        return out;
    }

    // One of a list in a pattern: with a default, or the rest of them.
    element() {
        const { start } = this.t;
        if (this.eat('...')) { const argument = this.pattern(); return this.node('RestElement', start, { argument }); }
        const left = this.pattern();
        if (!this.eat('=')) return left;
        const right = this.assign();
        return this.node('AssignmentPattern', start, { left, right });
    }

    pattern() {
        const { start } = this.t;
        if (this.is('[')) {
            const elements = [];
            this.next();
            this.free(() => { while (!this.is(']')) { if (this.eat(',')) { elements.push(null); continue; } elements.push(this.element()); if (!this.eat(',')) break; } });
            this.want(']');
            return this.node('ArrayPattern', start, { elements });
        }
        if (!this.is('{')) return this.name();
        const properties = [];
        this.next();
        this.free(() => {
            while (!this.is('}')) {
                const from = this.t.start;
                if (this.is('...')) properties.push(this.element());
                else {
                    const { key, computed } = this.key(), short = !this.is(':');
                    let value = key;
                    if (!short) { this.next(); value = this.element(); } else {
                        if (key.type !== 'Identifier' || computed) this.fail(': is missing');
                        if (this.eat('=')) { const right = this.assign(); value = this.node('AssignmentPattern', from, { left: key, right }); }
                    }
                    properties.push(this.node('Property', from, { key, value, computed, shorthand: short, kind: 'init', method: false }));
                }
                if (!this.eat(',')) break;
            }
        });
        this.want('}');
        return this.node('ObjectPattern', start, { properties });
    }

    // The name of a property.
    key() {
        const { t } = this;
        if (this.eat('[')) { const key = this.free(() => this.assign()); this.want(']'); return { key, computed: true }; }
        if (t.type === 'string' || t.type === 'number') { this.next(); return { key: this.node('Literal', t.start, { raw: t.value, value: t.type === 'string' ? t.value.slice(1, -1) : Number(t.value) }), computed: false }; }
        return { key: this.name(true), computed: false };
    }

    // get, set, async, static and * before a property's name, which any of them may be itself.
    before(words) {
        const had = {};
        for (;;) {
            if (this.is('*')) { this.next(); had.generator = true; return had; }
            if (this.t.type !== 'name' || !words.includes(this.t.value) || had[this.t.value]) return had;
            const p = this.peek();
            if (p.type === 'end' || (p.type === 'mark' && p.value !== '[' && p.value !== '*' && !(this.t.value === 'static' && p.value === '{')) || (p.nl && this.t.value !== 'static')) return had;
            had[this.next().value] = true;
            if (had.static && this.is('{')) return had;
        }
    }

    method(start, had) { return this.rest('FunctionExpression', start, { id: null, async: !!had.async, generator: !!had.generator }); }

    klass(statement, unnamed = false) {
        const { start } = this.want('class'), body = [];
        const id = this.t.type === 'name' && !this.is('extends') ? this.name() : null;
        if (statement && !unnamed && !id) this.fail('a class without a name');
        const superClass = this.eat('extends') ? this.subscripts(this.t.start, this.primary()) : null;
        const { start: open } = this.want('{');
        while (!this.is('}') && !this.over(open)) if (!this.eat(';')) body.push(this.member());
        this.want('}');
        return this.node(statement ? 'ClassDeclaration' : 'ClassExpression', start, { id, superClass, body });
    }

    // One thing in a class.
    member() {
        const from = this.t.start, had = this.before(['static', 'get', 'set', 'async', 'accessor']), { fn } = this;
        if (had.static && this.is('{')) {
            this.fn = { async: false, gen: false };
            const { body: list } = this.free(() => this.block());
            this.fn = fn;
            return this.node('StaticBlock', from, { body: list });
        }
        const { key, computed } = this.key(), shared = { key, computed, static: !!had.static };
        if (this.is('(')) { const value = this.method(this.t.start, had); return this.node('MethodDefinition', from, { ...shared, value, kind: had.get ? 'get' : had.set ? 'set' : 'method' }); }
        this.fn = { async: false, gen: false };
        const value = this.eat('=') ? this.free(() => this.assign()) : null;
        this.fn = fn;
        this.semi();
        return this.node('PropertyDefinition', from, { ...shared, value });
    }

    // ── Expressions ─────────────────────────────────────────────────────────

    expression() {
        const { start } = this.t, first = this.assign();
        if (!this.is(',')) return first;
        const expressions = [first];
        while (this.eat(',')) expressions.push(this.assign());
        return this.node('SequenceExpression', start, { expressions });
    }

    assign() {
        const { start, value: word, type } = this.t;
        if (type === 'name' && word === 'yield' && this.fn.gen) {
            this.next();
            const delegate = !this.t.nl && this.eat('*'), none = this.t.nl || this.t.type === 'end' || /^[)\]},;:]$/.test(this.t.value) || this.is('in') || this.is('of');
            const argument = none && !delegate ? null : this.assign();
            return this.node('YieldExpression', start, { argument, delegate });
        }
        const left = this.conditional();
        if (isArrow(left) || this.t.type !== 'mark' || !ASSIGN.has(this.t.value)) return left;
        const operator = this.next().value, target = operator === '=' ? this.toPattern(left) : left;
        if (operator !== '=' && !isTarget(left)) this.fail('this cannot be assigned to', start);
        const right = this.assign();
        return this.node('AssignmentExpression', start, { operator, left: target, right });
    }

    conditional() {
        const { start } = this.t, test = this.binary(this.unary(), start, 0);
        if (isArrow(test) || !this.is('?')) return test;
        this.next();
        const consequent = this.free(() => this.assign());
        this.want(':');
        const alternate = this.assign();
        return this.node('ConditionalExpression', start, { test, consequent, alternate });
    }

    binary(left, start, least) {
        for (;;) {
            const operator = this.t.value, power = this.t.type === 'mark' || operator === 'in' || operator === 'instanceof' ? BINARY[operator] : 0;
            if (isArrow(left) || !power || power <= least || (operator === 'in' && this.noIn)) return left;
            this.next();
            const from = this.t.start, one = this.unary(), right = this.binary(one, from, operator === '**' ? power - 1 : power);
            left = this.node(power <= 3 ? 'LogicalExpression' : 'BinaryExpression', start, { operator, left, right });
        }
    }

    unary() {
        const { start, value: operator, type } = this.t;
        if (type === 'name' && operator[0] === '#') return this.name(true);        // #x in y
        if (type === 'mark' && (operator === '++' || operator === '--')) { this.next(); const argument = this.unary(); return this.node('UpdateExpression', start, { operator, prefix: true, argument }); }
        if (type !== 'string' && UNARY.has(operator)) { this.next(); const argument = this.unary(); return this.node('UnaryExpression', start, { operator, argument }); }
        if (type === 'name' && operator === 'await' && this.fn.async) { this.next(); const argument = this.unary(); return this.node('AwaitExpression', start, { argument }); }
        const e = this.subscripts(start, this.primary());
        if (!isArrow(e) && !this.t.nl && (this.is('++') || this.is('--'))) { const { value } = this.next(); return this.node('UpdateExpression', start, { operator: value, prefix: false, argument: e }); }
        return e;
    }

    // What follows a value: .a, [a], (a), ?.a and `a`. A chain with ?. in it has a ChainExpression around it.
    subscripts(start, e, { calls = true } = {}) {
        let chained = false;
        if (isArrow(e)) return e;
        for (;;) {
            const optional = calls && this.eat('?.');
            chained ||= optional;
            if (this.is('[')) { this.next(); const property = this.free(() => this.expression()); this.want(']'); e = this.node('MemberExpression', start, { object: e, property, computed: true, optional }); } else if (calls && this.is('(')) {
                const args = this.args();
                e = this.node('CallExpression', start, { callee: e, arguments: args, optional });
            } else if (this.is('`')) { const quasi = this.template(); e = this.node('TaggedTemplateExpression', start, { tag: e, quasi }); } else if (optional || this.is('.')) {
                if (!optional) this.next();
                const property = this.name(true);
                e = this.node('MemberExpression', start, { object: e, property, computed: false, optional });
            } else return chained ? this.node('ChainExpression', start, { expression: e }) : e;
        }
    }

    args() {
        const out = [];
        this.want('(');
        this.free(() => { while (!this.is(')')) { out.push(this.spread()); if (!this.eat(',')) break; } });
        this.want(')');
        return out;
    }

    spread() { const { start } = this.t; if (!this.eat('...')) return this.assign(); const argument = this.assign(); return this.node('SpreadElement', start, { argument }); }

    primary() {
        const { t } = this, { start, value, type } = t;
        if (type === 'number' || type === 'string') { this.next(); return this.node('Literal', start, { raw: value, value: type === 'string' ? value.slice(1, -1) : Number(value.replace(/[_n]/g, '')) }); }
        if (type === 'name') {
            switch (value) {
                case 'function': return this.fun(start);
                case 'class': return this.klass(false);
                case 'null': case 'true': case 'false': this.next(); return this.node('Literal', start, { raw: value, value: value === 'null' ? null : value === 'true' });
                case 'this': this.next(); return this.node('ThisExpression', start, {});
                case 'super': this.next(); return this.node('Super', start, {});
                case 'new': return this.making();
                case 'import': {
                    this.next();
                    if (this.eat('.')) { const property = this.name(true); return this.node('MetaProperty', start, { meta: 'import', property }); }
                    const args = this.args();
                    return this.node('ImportExpression', start, { source: args[0] || null, options: args[1] || null });
                }
                case 'async': {
                    const p = this.peek();
                    if (p.nl || (p.type !== 'name' && p.value !== '(') || p.value === 'in' || p.value === 'of' || p.value === 'instanceof') break;
                    this.next();
                    if (this.is('function')) return this.fun(start, { async: true });
                    if (this.t.type === 'name') { const one = this.name(); if (!this.is('=>')) this.fail('=> is missing'); return this.arrow(start, [one], true); }
                    const args = this.args();
                    if (this.is('=>') && !this.t.nl) return this.arrow(start, args.map((a) => this.toPattern(a)), true);
                    return this.node('CallExpression', start, { callee: { type: 'Identifier', name: 'async', start, end: start + 5 }, arguments: args, optional: false });
                }
                default:
            }
            const id = this.name();
            return this.is('=>') && !this.t.nl ? this.arrow(start, [id], false) : id;
        }
        if (value === '(') return this.group();
        if (value === '[') {
            const elements = [];
            this.next();
            this.free(() => { while (!this.is(']')) { if (this.eat(',')) { elements.push(null); continue; } elements.push(this.spread()); if (!this.eat(',')) break; } });
            this.want(']');
            return this.node('ArrayExpression', start, { elements });
        }
        if (value === '{') return this.object();
        if (value === '`') return this.template();
        if (value === '/' || value === '/=') {
            this.pos = start;
            const raw = this.match(REGEXP);
            if (!raw) this.fail('a regular expression that does not end');
            Object.assign(t, { type: 'regexp', value: raw, end: start + raw.length });
            this.pos = t.end;
            this.next();
            return this.node('Literal', start, { raw, regex: true });
        }
        if (value === '<') this.fail('JSX is not read');
        if (value === '@') this.fail('decorators are not read');
        return this.fail(type === 'end' ? 'the text ends too early' : `${JSON.stringify(value)} was not expected`);
    }

    // ( ... ): a value, or the parameters of an arrow function, which only what follows tells.
    group() {
        const { start } = this.next(), list = [];
        let ended = false;
        this.free(() => {
            while (!this.is(')')) {
                const from = this.t.start;
                ended = false;
                if (this.eat('...')) { const argument = this.pattern(); list.push(this.node('RestElement', from, { argument })); } else list.push(this.assign());
                if (!this.eat(',')) break;
                ended = true;
            }
        });
        this.want(')');
        const end = this.last;
        if (this.is('=>') && !this.t.nl) return this.arrow(start, list.map((e) => this.toPattern(e)), false);
        if (!list.length || ended || list.some((e) => e.type === 'RestElement')) this.fail('=> is missing');
        const e = list.length === 1 ? list[0] : { type: 'SequenceExpression', start: list[0].start, end: list[list.length - 1].end, expressions: list };
        this.settled(e);
        e.outer = [start, end];
        return e;
    }

    arrow(start, params, async) {
        const { fn } = this;
        this.want('=>');
        // `yield` is the outer function's no longer.
        this.fn = { async, gen: false };
        const block = this.is('{'), body = block ? this.free(() => this.block()) : this.assign();
        this.fn = fn;
        return this.node('ArrowFunctionExpression', start, { params, body, async, generator: false, expression: !block });
    }

    // `new a.b(c)`: the first brackets are its own.
    making() {
        const { start } = this.next();
        if (this.eat('.')) { const property = this.name(true); return this.node('MetaProperty', start, { meta: 'new', property }); }
        const from = this.t.start, callee = this.subscripts(from, this.primary(), { calls: false }), args = this.is('(') ? this.args() : [];
        return this.node('NewExpression', start, { callee, arguments: args });
    }

    template() {
        const { t, text } = this, { start } = t, quasis = [], expressions = [];
        // The token ` is read again as pieces of text: up to ${, and from } on.
        let from = start, at = start + 1;
        for (;;) {
            while (at < text.length && text[at] !== '`' && !(text[at] === '$' && text[at + 1] === '{')) at += text[at] === '\\' ? 2 : 1;
            if (at >= text.length) this.fail('a template that does not end', start);
            const ends = text[at] === '`', end = at + (ends ? 1 : 2);
            Object.assign(this.t, { type: 'template', value: text.slice(from, end), start: from, end });
            quasis.push({ type: 'TemplateElement', start: from + 1, end: at });
            this.pos = end;
            this.next();
            if (ends) return this.node('TemplateLiteral', start, { quasis, expressions });
            expressions.push(this.free(() => this.expression()));
            if (!this.is('}')) this.fail('} is missing');
            // What follows the bracket is text, whatever it was read as.
            from = this.t.start;
            at = this.t.end;
        }
    }

    object() {
        const { start } = this.want('{'), properties = [];
        let loose = -1;
        this.free(() => {
            while (!this.is('}') && !this.over(start)) {
                const p = this.property();
                properties.push(p);
                if (p.loose >= 0 && loose < 0) ({ loose } = p);
                if (!this.eat(',')) break;
            }
        });
        this.want('}');
        return this.node('ObjectExpression', start, { properties, loose });
    }

    // One thing in an object.
    property() {
        const from = this.t.start;
        if (this.is('...')) return this.spread();
        const had = this.before(['get', 'set', 'async']), { key, computed } = this.key();
        if (this.is('(')) { const value = this.method(this.t.start, had); return this.node('Property', from, { key, computed, value, kind: had.get ? 'get' : had.set ? 'set' : 'init', method: !had.get && !had.set, shorthand: false }); }
        if (this.eat(':')) return this.node('Property', from, { key, computed, value: this.assign(), kind: 'init', method: false, shorthand: false });
        if (key.type !== 'Identifier' || computed) this.fail(': is missing');
        const plain = { key, computed, value: key, kind: 'init', method: false, shorthand: true };
        if (!this.is('=')) return this.node('Property', from, plain);
        // { a = 1 } is only right when this turns out to be a pattern.
        const loose = this.t.start;
        this.next();
        const right = this.assign(), value = this.node('AssignmentPattern', from, { left: key, right });
        return this.node('Property', from, { ...plain, value, loose });
    }

    settled(e) { if (e.type === 'ObjectExpression' && e.loose >= 0) this.fail('= was not expected', e.loose); }

    // What was read as a value, as what is assigned to.
    toPattern(e) {
        switch (e && e.type) {
            case 'Identifier': case 'MemberExpression': case 'ObjectPattern': case 'ArrayPattern': case 'AssignmentPattern': case 'RestElement': return e;
            case 'ObjectExpression': return Object.assign(e, { type: 'ObjectPattern', properties: e.properties.map((p) => (p.type === 'SpreadElement' ? this.toPattern(p) : Object.assign(p, { value: this.toPattern(p.value) }))) });
            case 'ArrayExpression': return Object.assign(e, { type: 'ArrayPattern', elements: e.elements.map((x) => x && this.toPattern(x)) });
            case 'SpreadElement': return Object.assign(e, { type: 'RestElement', argument: this.toPattern(e.argument) });
            case 'AssignmentExpression': if (e.operator === '=') return Object.assign(e, { type: 'AssignmentPattern' });
            // falls through
            default: return this.fail('this cannot be assigned to', e ? e.start : undefined);
        }
    }
}

const isArrow = (e) => e.type === 'ArrowFunctionExpression' && !e.outer;
const isTarget = (e) => e.type === 'Identifier' || e.type === 'MemberExpression';

// ── Going through a tree ────────────────────────────────────────────────────

const NOT_CHILDREN = new Set(['tokens', 'comments', 'outer', 'start', 'end', 'type', 'loose']);

/** The nodes right inside a node, in the order of the text: fn(child, name of the field). `{ a }` has its name once, as the value. */
export function eachChild(node, fn) {
    for (const field in node) {
        if (NOT_CHILDREN.has(field)) continue;
        const v = node[field];
        if (!v || typeof v !== 'object') continue;
        if (Array.isArray(v)) { for (const x of v) if (x && x.type) fn(x, field); } else if (v.type) { if (field === 'key' && node.shorthand) continue; if ((field === 'imported' || field === 'exported') && node.alone) continue; fn(v, field); }
    }
}

/** Every node, outer ones first: visit(node, parent, field); false leaves out what is in it. */
export function walk(node, visit, parent = null, field = '') {
    if (visit(node, parent, field) === false) return;
    eachChild(node, (child, name) => walk(child, visit, node, name));
}

export const isFunction = (n) => n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression' || n.type === 'ArrowFunctionExpression';
