// refactor.js — changes to JavaScript that keep what it does, or are refused: a name
// for an expression, a function out of a selection, and either put back in its place.
// Those over several files are in modules.js.
//
// Each answers a plan, and changes nothing itself:
//   { title, changes: [{ file, edits: [{ from, to, text }], before, after, fresh }],
//     unsure: [{ file, line, column, text, why }], refused }
// `refused` says why it cannot be done safely, and then there are no changes. `unsure` are places
// that may need a change too, or may not: what could not be told from the text.

import { detectIndent } from '../structure.js';
import { Doc } from '../document.js';
import { isFunction, ParseError, RESERVED, walk } from './parse.js';
import { analyse, constant, doing, functionOf, lookup, settled, within as inScope } from './scope.js';

export class Refusal extends Error {}
export const refuse = (why) => { throw new Refusal(why); };

export const nameOfFile = (file) => file.replace(/\\/g, '/').split('/').pop();

/** The files a plan is made from, each read and understood once. */
export class Files {
    /** `read(file)` is a promise of a text, `key(file)` one form for all spellings of a path. */
    constructor({ read, key = (f) => f }) { Object.assign(this, { read, key, all: new Map() }); }

    /** { file, text, m, edits, add(from, to, text) }; refused when it cannot be read. */
    async open(file) {
        const k = this.key(file);
        let d = this.all.get(k);
        if (d) return d;
        const got = await this.read(file);
        if (typeof got !== 'string') refuse(`${nameOfFile(file)} cannot be read`);
        const text = got.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
        let m;
        try { m = analyse(text); } catch (e) { if (e instanceof ParseError) refuse(`${nameOfFile(file)} cannot be read as JavaScript: ${e.message}`); throw e; }
        if (m.evals) refuse(`${nameOfFile(file)} uses eval: what that needs is not known`);
        d = this.all.get(k);
        return d || this.put(k, file, text, m);
    }

    put(k, file, text, m, fresh = false) {
        const d = { file, text, m, fresh, edits: [], add(from, to, t) { this.edits.push({ from, to, text: t }); } };
        this.all.set(k, d);
        return d;
    }

    /** A file that is not there yet. */
    create(file) { return this.put(this.key(file), file, '', analyse(''), true); }
}

/** Do the edits, which are all in the text as it is before them. */
export function applied(text, edits) {
    let out = '', at = 0;
    for (const e of edits.slice().sort((a, b) => a.from - b.from || a.to - b.to)) {
        if (e.from < at) throw new Refusal('two of its changes are in the same place');
        out += text.slice(at, e.from) + e.text;
        at = e.to;
    }
    return out + text.slice(at);
}

/** Make a plan: fn(plan, files) puts edits into the files. What it would make is read again: one that cannot be is refused. Another language gives its own `files` and `again(text, before)`. */
export async function planned(title, project, fn, { files = new Files(project), again = null } = {}) {
    const plan = { title, changes: [], unsure: [], refused: '' };
    try {
        await fn(plan, files);
        for (const d of files.all.values()) {
            if (!d.edits.length) continue;
            const after = applied(d.text, d.edits);
            if (again) again(after, d); else try { analyse(after); } catch (e) { refuse(`${nameOfFile(d.file)} would no longer be JavaScript: ${e.message}`); }
            // Those that touch are made one, for editors that take each place once.
            const edits = [];
            for (const e of d.edits.sort((a, b) => a.from - b.from || a.to - b.to)) { const last = edits[edits.length - 1]; if (last && last.to === e.from) { last.to = e.to; last.text += e.text; } else edits.push({ ...e }); }
            plan.changes.push({ file: d.file, edits, before: d.fresh ? null : d.text, after, fresh: !!d.fresh });
        }
        if (!plan.changes.length) refuse('Nothing would change');
    } catch (e) {
        if (!(e instanceof Refusal)) throw e;
        Object.assign(plan, { refused: e.message, changes: [] });
    }
    return plan;
}

/** A place that could not be told, for plan.unsure. */
export function doubt(d, pos, why) {
    const start = lineStart(d.text, pos), stop = d.text.indexOf('\n', pos);
    return { file: d.file, line: d.text.slice(0, pos).split('\n').length, column: pos - start + 1, text: d.text.slice(start, stop < 0 ? undefined : stop).slice(0, 2000), why };
}

export function checkName(name) {
    if (!/^[A-Za-z_$\u00aa-\u1fff\u3040-\uffef][\w$\u00aa-\u1fff\u3040-\uffef]*$/.test(name || '')) refuse(`${JSON.stringify(name || '')} is not a name`);
    if (RESERVED.has(name) || name === 'arguments' || name === 'eval') refuse(`${name} is a word of the language`);
}

export const line = (d, pos) => d.text.slice(0, pos).split('\n').length;
export const lineStart = (text, pos) => (pos ? text.lastIndexOf('\n', pos - 1) + 1 : 0);
export const indentAt = (text, pos) => /^[ \t]*/.exec(text.slice(lineStart(text, pos)))[0];

/** The node, and those around it: [{ node, parent, field }], the innermost first. */
export function* around(m, node) { for (let n = node; n;) { const { parent, field } = m.parents.get(n); if (!parent) return; yield { node: n, parent, field }; n = parent; } }

export const LISTS = { Program: 'body', BlockStatement: 'body', StaticBlock: 'body', SwitchCase: 'consequent' };
/** The statement, one of a list of them, that a node is in. */
export function statementOf(m, node) { for (const a of around(m, node)) if (LISTS[a.parent.type] === a.field) return a.node; return null; }

// Why a node may not run, or run more than once, each time its statement does; '' when it runs once.
function sometimes(m, node, statement) {
    let first = true;
    for (const { node: n, parent: p, field } of around(m, node)) {
        if (n === statement) return '';
        if (isFunction(p)) return 'it is in a function that has no block';
        if (p.type === 'PropertyDefinition') return 'it is the value of a field';
        if ((p.type === 'LogicalExpression' && field === 'right') || (p.type === 'ConditionalExpression' && field !== 'test') || (p.type === 'IfStatement' && field !== 'test') || (p.type === 'AssignmentPattern' && field === 'right')
            || (p.type === 'AssignmentExpression' && field === 'right' && /^(?:&&|\|\||\?\?)=$/.test(p.operator)) || (p.type === 'SwitchCase' && field === 'test')) return 'it is only reached sometimes';
        if (/^(?:While|DoWhile)Statement$/.test(p.type) || (p.type === 'ForStatement' && field !== 'init') || (/^For(?:In|Of)Statement$/.test(p.type) && field !== 'right')) return 'it runs again each time round the loop';
        // In a?.[b] and a?.(b), b waits for what a is.
        if (first && (field === 'arguments' || (p.type === 'MemberExpression' && field === 'property')) && [...around(m, p)].some((x) => x.parent.type === 'ChainExpression') && hasOptional(p)) return 'it is only reached sometimes';
        first = p.type !== 'ChainExpression';
    }
    return '';
}
const hasOptional = (n) => { for (let e = n; e; e = e.object || e.callee) if (e.optional) return true; return false; };

// Whether a value of a node could be put in brackets anywhere without them meaning something.
const ATOMS = new Set(['Literal', 'Identifier', 'MemberExpression', 'CallExpression', 'TemplateLiteral', 'ArrayExpression', 'ThisExpression', 'MetaProperty']);
const ROOMY = { VariableDeclarator: 'init', AssignmentExpression: 'right', AssignmentPattern: 'right', CallExpression: 'arguments', NewExpression: 'arguments', ReturnStatement: 'argument', Property: 'value', PropertyDefinition: 'value', ArrayExpression: 'elements', TemplateLiteral: 'expressions', ThrowStatement: 'argument' };

/** The text of one expression to stand where another one does, in brackets when it needs them there. */
export function placed(m, node, what, text) {
    const { parent, field } = m.parents.get(node);
    if (node.outer && what.type !== 'SequenceExpression') return text;
    if (ROOMY[parent.type] === field && what.type !== 'SequenceExpression') return text;
    if (ATOMS.has(what.type) && !(parent.type === 'NewExpression' && field === 'callee') && !(what.type === 'Literal' && parent.type === 'MemberExpression' && field === 'object')) return text;
    return `(${text})`;
}

const VALUE = /^(?:Literal|Identifier|TemplateLiteral|MetaProperty|\w+Expression)$/;

// The expression that a selection is, spaces and comments beside it left out.
function selected(d, from, to) {
    const { m } = d, inside = m.ast.tokens.filter((t) => t.start >= from && t.end <= to), cut = m.ast.tokens.find((t) => t.start < to && t.end > from && !(t.start >= from && t.end <= to));
    if (cut) refuse(`The selection ends in the middle of ${JSON.stringify(cut.value.slice(0, 40))}`);
    if (!inside.length) refuse('Nothing is selected');
    const a = inside[0].start, b = inside[inside.length - 1].end;
    let hit = null;
    walk(m.ast, (n, parent, field) => {
        if (n.start > b || (n.outer ? n.outer[1] : n.end) < a) return false;
        const whole = (n.start === a && n.end === b) || (n.outer && n.outer[0] === a && n.outer[1] === b);
        if (!hit && whole && VALUE.test(n.type) && isValue(m, n, parent, field)) hit = n;
        return true;
    });
    const statements = [];
    if (!hit) walk(m.ast, (n) => {
        const list = LISTS[n.type] && n[LISTS[n.type]];
        if (list && !statements.length) { const own = list.filter((s) => s.start >= a && s.end <= b); if (own.length && own[0].start === a && own[own.length - 1].end === b) statements.push(...own); }
        return n.start <= a && n.end >= b;
    });
    return { a, b, node: hit, statements };
}

function isValue(m, n, parent, field) {
    if (!parent || field === 'id' || field === 'label' || field === 'params' || field === 'quasi' || field === 'param' || field === 'local' || field === 'imported' || field === 'exported' || field === 'source') return false;
    if (field === 'key' && !parent.computed) return false;
    if (parent.type === 'MemberExpression' && field === 'property' && !parent.computed) return false;
    if (parent.type === 'Property' && parent.shorthand) return false;
    if (/Pattern$|^RestElement$/.test(parent.type) && !(parent.type === 'AssignmentPattern' && field === 'right')) return false;
    if (parent.type === 'Property' && field === 'value' && m.parents.get(parent).parent.type === 'ObjectPattern') return false;
    return !((parent.type === 'AssignmentExpression' && field === 'left') || parent.type === 'UpdateExpression' || (/^For(?:In|Of)/.test(parent.type) && field === 'left'));
}

// An expression whose place gives it a meaning that it loses elsewhere.
function bound(m, n) {
    const { parent, field } = m.parents.get(n);
    if (n.type === 'MemberExpression' && ((parent.type === 'CallExpression' && field === 'callee') || (parent.type === 'TaggedTemplateExpression' && field === 'tag'))) refuse('It is a method that is called there: without its object it would lose `this`');
    if (parent.type === 'UnaryExpression' && (parent.operator === 'delete' || (parent.operator === 'typeof' && n.type === 'Identifier'))) refuse(`It is what ${parent.operator} is about`);
    if (parent.type !== 'ChainExpression' && hasOptional(n) && [...around(m, n)].some((x) => x.parent.type === 'ChainExpression' && x.node !== n) && (field === 'object' || field === 'callee')) refuse('It is a part of a chain with ?. that ends all of it');
    if (n.type === 'Literal' && m.parents.get(n).parent.type === 'ExpressionStatement') refuse('It stands alone');
}

// Names that a piece of code uses and does not declare itself: [{ ref, binding }], binding null for a global.
const freeNames = (m, a, b) => m.refs.filter((r) => r.node.start >= a && r.node.end <= b && !(r.binding && r.binding.decls.every((n) => n.start >= a && n.end <= b))).map((ref) => ({ ref, binding: ref.binding }));

// `this` and its like, which are another in another function.
export function own(root, found = []) {
    walk(root, (n) => {
        if (n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression' || n.type === 'PropertyDefinition' || n.type === 'StaticBlock') return n !== root ? false : true;
        if (n.type === 'ThisExpression') found.push('this');
        else if (n.type === 'Super') found.push('super');
        else if (n.type === 'MetaProperty' && n.meta === 'new') found.push('new.target');
        else if (n.type === 'Identifier' && n.name === 'arguments') found.push('arguments');
        return true;
    });
    return found;
}

// ── A name for an expression ────────────────────────────────────────────────

/** Give the selected expression a name, in a const right before the statement it is in. */
export function extractVariable(project, file, { from, to, name }) {
    return planned(`${name} for an expression`, project, async (plan, files) => {
        checkName(name);
        const d = await files.open(file), { m, text } = d, { node, a, b } = selected(d, from, to);
        if (!node) refuse('The selection is not one expression');
        bound(m, node);
        const statement = statementOf(m, node), scope = statement && m.scopeOf(statement);
        if (!statement) refuse('It is in no statement');
        if (statement.type === 'ImportDeclaration') refuse('It is a part of an import');
        const why = sometimes(m, node, statement), same = constant(m, node);
        if (why && !same) refuse(`Before the statement it would always run once, and here ${why}`);
        for (const { ref, binding } of freeNames(m, node.start, node.end)) if (binding && lookup(scope, ref.node.name) !== binding || binding && binding.decls.some((n) => n.start >= statement.start && n.end <= statement.end)) refuse(`${ref.node.name} is not there yet before the statement`);
        if (scope.names.has(name) || lookup(scope, name)) refuse(`${name} is there already, from line ${line(d, lookup(scope, name).decls[0].start)}`);
        const captured = m.refs.find((r) => r.node.name === name && !r.binding && inScope(r.scope, scope));
        if (captured) refuse(`Line ${line(d, captured.node.start)} uses another ${name}`);
        if (!same) {
            const all = doing(m, statement), mine = doing(m, node), before = (n) => n.end <= node.start;
            const act = all.acts.find(before);
            if (act && !doing(m, node).calm) refuse(`What is before it in the statement, at line ${line(d, act.start)}, may change what it is`);
            const read = mine.acts.length && all.reads.find(before);
            if (read) plan.unsure.push(doubt(d, read.start, 'this is read before the expression now, and after it then'));
        }
        const { parent } = m.parents.get(node);
        if (parent.type === 'ExpressionStatement' && node.type === 'SequenceExpression') refuse('These are several expressions');
        const value = node.type === 'SequenceExpression' ? `(${text.slice(node.start, node.end)})` : text.slice(node.start, node.end);
        if (parent.type === 'ExpressionStatement') { d.add(statement.start, statement.start, `const ${name} = `); return; }
        d.add(statement.start, statement.start, `const ${name} = ${value};\n${indentAt(text, statement.start)}`);
        // `return(a)` has nothing but the bracket between the words.
        const inner = a < node.start && /[\w$]/.test(text[a - 1] || '');
        d.add(inner ? node.start : a, inner ? node.end : b, name);
    });
}

// ── A function out of a selection ───────────────────────────────────────────

/** Make the selected expression or statements a function of the file, called where they were. */
export function extractFunction(project, file, { from, to, name }) {
    return planned(`The function ${name} out of a selection`, project, async (plan, files) => {
        checkName(name);
        const d = await files.open(file), { m, text } = d, { a, b, node, statements } = selected(d, from, to), roots = node ? [node] : statements;
        if (!roots.length) refuse('The selection is neither an expression nor whole statements');
        if (node) bound(m, node);
        const within = (n) => n.start >= a && n.end <= b, scope = m.scopeOf(roots[0]), home = functionOf(scope);
        if (lookup(scope, name) || m.top.names.has(name)) refuse(`${name} is there already`);
        if (m.globals.has(name)) refuse(`${name} is used in this file for something else`);
        let waits = false;
        for (const root of roots) {
            const [what] = own(root);
            if (what) refuse(`It uses ${what}, which would be another in a function of its own`);
            if (/^(?:Import|Export)/.test(root.type)) refuse('It has an import or an export');
            walk(root, (n) => {
                if (isFunction(n) || n.type === 'StaticBlock' || n.type === 'PropertyDefinition') return false;
                if (n.type === 'AwaitExpression' || n.await) waits = true;
                if (n.type === 'YieldExpression') refuse('It has a yield');
                if (n.type === 'ReturnStatement') refuse(`Line ${line(d, n.start)} returns from the function around it`);
                if (n.type === 'BreakStatement' || n.type === 'ContinueStatement') {
                    const target = [...around(m, n)].map((x) => x.parent).find((p) => (n.label ? p.type === 'LabeledStatement' && p.label.name === n.label.name : /^(?:For|While|DoWhile)/.test(p.type) || (n.type === 'BreakStatement' && p.type === 'SwitchStatement')));
                    if (!target || !within(target)) refuse(`Line ${line(d, n.start)} goes out of the selection`);
                }
                return true;
            });
        }
        const given = [], back = [], made = [], used = new Set(m.refs.filter((r) => within(r.node) && r.binding).map((r) => r.binding));
        for (const s of m.scopes) for (const v of s.names.values()) if (v.decls.some(within)) used.add(v);
        const outside = (v) => v.refs.filter((r) => !within(r.node)), inside = (v) => v.refs.filter((r) => within(r.node));
        const inner = (r) => functionOf(r.scope) !== home;
        for (const v of used) {
            const declared = v.decls.filter(within).length;
            if (declared && declared < v.decls.length) refuse(`${v.name} is declared in the selection and outside it`);
            if (declared) {
                if (m.exports.some((e) => e.local && v.decls.includes(e.local))) refuse(`${v.name} is exported`);
                const later = outside(v);
                if (!later.length) continue;
                if (v.kind === 'var') refuse(`${v.name} is a var that is used outside the selection`);
                if (later.some((r) => r.node.start < a)) refuse(`${v.name} is used before the selection, which declares it`);
                if (!settled(v) && (inside(v).some(inner) || later.some(inner))) refuse(`${v.name} is changed, and shared with a function in the selection or after it`);
                made.push(v);
                continue;
            }
            // What the module has, the new function has too.
            if (v.scope === m.top) continue;
            if (v.decls.some((n) => n.start > b) && v.kind !== 'function') refuse(`${v.name} is declared after the selection`);
            given.push(v);
            const writes = inside(v).some((r) => r.write);
            if (!settled(v) && inside(v).some(inner)) refuse(`A function in the selection uses ${v.name}, which changes: it would keep an old value`);
            if (!writes) continue;
            if (outside(v).some(inner)) refuse(`${v.name} is changed in the selection and used by another function too`);
            if (node) refuse(`The expression changes ${v.name}`);
            if (outside(v).some((r) => r.read)) back.push(v);
        }
        if (waits && given.some((v) => !settled(v) && v.refs.some(inner))) refuse('It waits, and what it is given may change meanwhile');
        if (made.length && back.length) refuse(`It both declares ${made[0].name} and changes ${back[0].name}, which are used after it`);
        if (back.length) for (const x of around(m, roots[0])) { if (isFunction(x.parent)) break; if (x.parent.type === 'TryStatement' && x.field === 'block') { plan.unsure.push(doubt(d, a, `when this throws, what ${back.map((v) => v.name).join(', ')} became before that is lost`)); break; } }

        const unit = unitOf(text), base = indentAt(text, a), args = given.map((v) => v.name).join(', '), call = `${waits ? 'await ' : ''}${name}(${args})`;
        const code = shifted(d, a, b, base, unit), results = made.length ? made : back;
        const bodyText = node ? `return ${node.type === 'SequenceExpression' && !(a < node.start) ? `(${code})` : code};` : code + (results.length ? `\n${unit}return ${results.length > 1 ? `{ ${results.map((v) => v.name).join(', ')} }` : results[0].name};` : '');
        const names = results.map((v) => v.name);
        let there = call;
        if (node) { if (waits && !(ROOMY[m.parents.get(node).parent.type] || m.parents.get(node).parent.type === 'ExpressionStatement')) there = `(${call})`; } else if (made.length) there = `${made.every(settled) ? 'const' : 'let'} ${names.length > 1 ? `{ ${names.join(', ')} }` : names[0]} = ${call};`;
        else if (back.length > 1) {
            const last = [...m.ast.tokens].reverse().find((t) => t.end <= a);
            there = `${last && !/^[;{}:]$/.test(last.value) ? ';' : ''}({ ${names.join(', ')} } = ${call});`;
        } else there = back.length ? `${names[0]} = ${call};` : `${call};`;
        if (node && a < node.start && /[\w$]/.test(text[a - 1] || '')) there = ` ${there}`;
        d.add(a, b, there);
        let top = node || statements[statements.length - 1];
        for (const x of around(m, top)) top = x.node;
        d.add(afterLine(text, top.end), afterLine(text, top.end), `\n\n${waits ? 'async ' : ''}function ${name}(${args}) {\n${unit}${bodyText}\n}`);
    });
}

export const unitOf = (text) => { const { tabs, size } = detectIndent(new Doc(text)); return tabs ? '\t' : ' '.repeat(size); };

/** The end of what is on a statement's last line: a comment there is about it. */
export function afterLine(text, end) {
    const stop = text.indexOf('\n', end), rest = text.slice(end, stop < 0 ? undefined : stop);
    return /^\s*(?:\/\/.*|\/\*[^*]*\*\/\s*)?$/.test(rest) ? end + rest.trimEnd().length : end;
}

// A stretch of text with the indentation `base` of its lines changed to `next`; what is in a template stays.
function shifted(d, a, b, base, next) {
    const { text, m } = d, whole = m.ast.tokens.filter((t) => t.type === 'template' && t.end > a && t.start < b && t.value.includes('\n'));
    let out = '', at = a;
    for (let nl = text.indexOf('\n', a); nl >= 0 && nl < b; nl = text.indexOf('\n', nl + 1)) {
        const start = nl + 1;
        out += text.slice(at, start);
        at = start;
        if (whole.some((t) => t.start < start && t.end > start) || text[start] === '\n') continue;
        if (text.startsWith(base, start)) at = start + base.length;
        out += next;
    }
    return out + text.slice(at, b);
}

// ── Back in its place ───────────────────────────────────────────────────────

/** Put what a variable or a small function is in place of its name, and take the declaration away. */
export function inline(project, file, { at }) {
    return planned('Inline', project, async (plan, files) => {
        const d = await files.open(file), { m } = d, hit = m.at(at), v = hit && hit.binding;
        if (!v) refuse(hit && hit.member ? `${hit.node.name} is a property: what uses it cannot be told` : 'There is no variable here');
        plan.title = `Inline ${v.name}`;
        if (v.kind === 'import') refuse(`${v.name} is imported`);
        if (v.decls.length !== 1) refuse(`${v.name} is declared more than once`);
        if (m.exports.some((e) => (e.local && v.decls.includes(e.local)) || (e.local && !e.node.source && m.bindingOf(e.local) === v))) refuse(`${v.name} is exported: other files may use it`);
        const { parent: decl, field } = m.parents.get(v.decls[0]);
        if (v.refs.some((r) => r.write)) refuse(`${v.name} gets another value at line ${line(d, v.refs.find((r) => r.write).node.start)}`);
        if (!v.refs.length) refuse(`${v.name} is not used: it can be deleted`);
        const variable = decl.type === 'VariableDeclarator' && field === 'id', fn = decl.type === 'FunctionDeclaration' ? decl : variable && decl.init && isFunction(decl.init) ? decl.init : null;
        if (!variable && !(decl.type === 'FunctionDeclaration' && field === 'id')) refuse(`${v.name} is no variable with one value`);
        const calls = v.refs.map((r) => { const p = m.parents.get(r.node); return p.parent.type === 'CallExpression' && p.field === 'callee' ? p.parent : null; });
        if (decl.type === 'FunctionDeclaration' || (fn && calls.every(Boolean))) inlineCalls(d, v, fn, calls); else inlineValue(plan, d, v, decl);
        removeDeclaration(d, variable ? decl : null, variable ? m.parents.get(decl).parent : decl);
    });
}

// Take a declaration out, or one of several in it.
function removeDeclaration(d, one, whole) {
    const { m, text } = d, { parent, field } = m.parents.get(whole);
    if (LISTS[parent.type] !== field) refuse('Its declaration is a part of another statement');
    if (one && whole.declarations.length > 1) {
        const i = whole.declarations.indexOf(one), next = whole.declarations[i + 1], last = whole.declarations[i - 1];
        if (next) d.add(one.start, next.start, ''); else d.add(last.end, one.end, '');
        return;
    }
    const start = lineStart(text, whole.start), stop = text.indexOf('\n', whole.end), alone = !text.slice(start, whole.start).trim() && !text.slice(whole.end, stop < 0 ? undefined : stop).trim();
    d.add(alone ? start : whole.start, alone ? (stop < 0 ? text.length : stop + 1) : whole.end, '');
}

const reaches = (m, a, b, scope, what) => { for (const { ref, binding } of freeNames(m, a, b)) if (lookup(scope, ref.node.name) !== binding) refuse(`${ref.node.name} means something else where ${what} is used`); };

function inlineValue(plan, d, v, decl) {
    const { m, text } = d, { init } = decl;
    if (!init) refuse(`${v.name} has no value where it is declared`);
    const same = constant(m, init);
    if (!same && v.refs.length > 1) refuse(`${v.name} is used ${v.refs.length} times, and its value may be another each time it is made`);
    for (const r of v.refs) {
        const { parent, field } = m.parents.get(r.node);
        if (r.node.start >= init.start && r.node.end <= init.end) refuse(`${v.name} uses itself`);
        if (init.type === 'MemberExpression' && ((parent.type === 'CallExpression' && field === 'callee') || (parent.type === 'TaggedTemplateExpression' && field === 'tag'))) refuse(`${v.name} is called: in place of it ${text.slice(init.start, init.end)} would be called with another \`this\``);
        reaches(m, init.start, init.end, r.scope, v.name);
        if (!same) {
            if (functionOf(r.scope) !== functionOf(v.scope)) refuse(`${v.name} is used in another function, which may run later or more than once`);
            const statement = m.parents.get(decl).parent, block = m.parents.get(statement).parent;
            const mine = doing(m, init);
            for (const x of around(m, r.node)) {
                if (x.parent === block) break;
                if (/^(?:For|While|DoWhile)/.test(x.parent.type) && !(x.parent.type === 'ForStatement' && x.field === 'init') && !(/^For(?:In|Of)/.test(x.parent.type) && x.field === 'right')) refuse(`${v.name} is used in a loop: its value would be made again each time`);
            }
            if (mine.acts.length) for (const x of around(m, r.node)) if (LISTS[x.parent.type] === x.field) { if (x.parent !== block) refuse(`${v.name} is only used sometimes, and making its value does something`); const why = sometimes(m, r.node, x.node); if (why) refuse(`Making the value of ${v.name} does something, and there ${why}`); break; }
            if (!mine.calm) {
                const all = doing(m, block), between = (n) => n.start >= statement.end && n.end <= r.node.start, act = all.acts.find(between);
                if (act) refuse(`Line ${line(d, act.start)}, which runs in between, may change its value`);
                const read = mine.acts.length && all.reads.find(between);
                if (read) plan.unsure.push(doubt(d, read.start, 'this is read after the value is made now, and before it then'));
            }
        }
        d.add(r.node.start, r.node.end, (r.short ? `${v.name}: ` : '') + placed(m, r.node, init, text.slice(init.start, init.end)));
    }
}

function inlineCalls(d, v, fn, calls) {
    const { m, text } = d;
    if (calls.some((c) => !c)) refuse(`${v.name} is not only called: line ${line(d, v.refs[calls.indexOf(null)].node.start)} uses it as a value`);
    if (fn.async || fn.generator) refuse(`${v.name} is ${fn.async ? 'async' : 'a generator'}`);
    const [only] = fn.expression ? [] : fn.body.body, body = fn.expression ? fn.body : fn.body.body.length === 1 && only.type === 'ReturnStatement' ? only.argument : null;
    if (!body) refuse(`${v.name} does more than return one expression`);
    if (fn.params.some((p) => p.type !== 'Identifier')) refuse(`A parameter of ${v.name} has a default or a pattern`);
    const [what] = own(body);
    if (what && (what !== 'this' || fn.type !== 'ArrowFunctionExpression')) refuse(`${v.name} uses ${what}`);
    const params = fn.params.map((p) => m.bindingOf(p));
    if (params.some((p) => p.refs.some((r) => r.write))) refuse(`${v.name} changes a parameter`);
    for (const call of calls) {
        const where = `the call at line ${line(d, call.start)}`, scope = m.scopeOf(call);
        if (call.start >= fn.start && call.end <= fn.end) refuse(`${v.name} calls itself`);
        if (calls.some((c) => c !== call && c.start >= call.start && c.end <= call.end)) refuse(`One call of ${v.name} is inside another`);
        if (call.optional) refuse(`${where} is one with ?.`);
        if (call.arguments.some((x) => x.type === 'SpreadElement')) refuse(`${where} has a ... in it`);
        if (what && functionOf(scope) !== functionOf(v.scope)) refuse(`${v.name} uses this, which is another at ${where}`);
        for (const { ref, binding } of freeNames(m, body.start, body.end)) if (!params.includes(binding) && lookup(scope, ref.node.name) !== binding) refuse(`${ref.node.name} means something else at ${where}`);
        const inside = [];
        let last = -1;
        for (const x of call.arguments.slice(params.length)) if (!constant(m, x)) refuse(`${where} gives more than ${v.name} takes`);
        params.forEach((p, i) => {
            const arg = call.arguments[i], same = !arg || constant(m, arg);
            if (!same) {
                if (p.refs.length !== 1) refuse(`${where} gives ${p.name} a value to be made once, and it is used ${p.refs.length} times`);
                const [r] = p.refs;
                if (functionOf(r.scope).node !== fn) refuse(`${p.name} is used in a function inside ${v.name}`);
                if (sometimes(m, r.node, fn.expression ? fn.body : only)) refuse(`${p.name} is only used sometimes`);
                if (r.node.start < last) refuse(`${where} would make its values in another order`);
                last = r.node.start;
                if (doing(m, body).acts.some((n) => n.end <= r.node.start)) refuse(`${v.name} does something before it uses ${p.name}`);
            }
            for (const r of p.refs) {
                if (arg) for (const { ref } of freeNames(m, arg.start, arg.end)) for (let s = r.scope; s && s.node !== fn; s = s.parent) if (s.names.has(ref.node.name)) refuse(`${ref.node.name} means something else inside ${v.name}`);
                const value = arg ? text.slice(arg.start, arg.end) : 'undefined';
                inside.push({ from: r.node.start - body.start, to: r.node.end - body.start, text: (r.short ? `${p.name}: ` : '') + (arg ? placed(m, r.node, arg, value) : value) });
            }
        });
        d.add(call.start, call.end, placed(m, call, body, applied(text.slice(body.start, body.end), inside)));
    }
}
