// modules.js — refactorings that go over files: another name for something everywhere it is
// imported, a function with other parameters and its callers, and something moved to another file.
// Plans and refusals are those of refactor.js; `project` is what project.js makes.

import { isFunction, parse, walk } from './parse.js';
import { analyse, constant, declared, doing, functionOf, lookup, settled, within } from './scope.js';
import { afterLine, applied, checkName, doubt, Files, line, lineStart, nameOfFile, own, planned, Refusal, refuse } from './refactor.js';
import { folderOf, normal, relativeSource } from './project.js';

const called = (n) => n.name ?? n.value;
const word = (name) => new RegExp(`(?<![\\w$])${name.replace(/\$/g, '\\$&')}(?![\\w$])`, 'g');

// ── Who uses what a file exports ────────────────────────────────────────────

/** What is exported of a binding: [{ name, node, spec }]. */
export function exportsOf(m, v) {
    const out = m.exports.filter((e) => e.local && !e.node.source && m.bindingOf(e.local) === v);
    for (const r of v.refs) { const { parent } = m.parents.get(r.node); if (parent.type === 'ExportDefaultDeclaration') out.push({ name: 'default', node: parent, spec: null }); }
    return out;
}

/**
 * The places in other files that take `name` from a file: [{ kind, d, node, spec, binding, whole }], `kind`
 * 'import', 'member' (of `import * as`), 'reexport' or 'star'. What cannot be followed goes to plan.unsure.
 */
export async function direct(plan, project, files, file, name) {
    const out = [], base = nameOfFile(file);
    for (const g of await project.importers(file)) {
        const d = await files.open(g), { m } = d, hits = (source) => { const f = project.resolve(d.file, source); return !!f && project.key(f) === project.key(file); };
        const unsure = (n, why) => plan.unsure.push(doubt(d, n.start, why));
        for (const node of m.imports.filter((n) => hits(n.source.value))) for (const spec of node.specifiers) {
            const binding = m.bindingOf(spec.local);
            if (spec.type !== 'ImportNamespaceSpecifier') { if ((spec.type === 'ImportDefaultSpecifier' ? 'default' : called(spec.imported)) === name) out.push({ kind: 'import', d, node, spec, binding }); continue; }
            for (const r of binding.refs) {
                const { parent: p, field } = m.parents.get(r.node);
                if (p.type === 'MemberExpression' && field === 'object' && !p.computed) { if (p.property.name === name) out.push({ kind: 'member', d, node: p.property, whole: p, binding }); } else unsure(r.node, `all of ${base} is used here as one thing: ${name} may be too`);
            }
        }
        for (const e of m.exports) if (e.node.source && e.spec && called(e.spec.local) === name && hits(e.node.source.value)) out.push({ kind: 'reexport', d, node: e.node, spec: e.spec, name: e.name });
        for (const n of m.stars) if (hits(n.source.value)) { if (n.exported) unsure(n, `all of ${base} is exported here as one thing`); else if (name !== 'default') out.push({ kind: 'star', d, node: n }); }
        for (const n of m.dynamic) if (n.source && n.source.type === 'Literal' && hits(n.source.value)) unsure(n, `${base} is loaded here while the program runs`);
        for (const r of m.globals.get('require') || []) { const { parent: p } = m.parents.get(r.node), [a] = p.arguments || []; if (a && a.type === 'Literal' && !a.regex && hits(String(a.value))) unsure(p, `${base} is loaded here with require`); }
    }
    for (const page of await project.pages()) {
        const text = await Promise.resolve(project.read(page)).catch(() => null);
        if (typeof text !== 'string' || !text.includes(base)) continue;
        const at = text.search(word(name));
        if (at >= 0) plan.unsure.push(doubt({ file: page, text }, at, `a page that names ${base} may use ${name} in a script`));
    }
    return out;
}

/** What a file exports as `name`, followed to where it is declared: { d, v }. */
async function origin(project, files, file, name, seen = new Set()) {
    if (seen.has(project.key(file))) return null;
    seen.add(project.key(file));
    const d = await files.open(file), { m } = d, to = (n) => project.resolve(d.file, n.source.value);
    const e = m.exports.find((x) => x.name === name);
    if (!e) {
        for (const n of m.stars) { const next = !n.exported && to(n), hit = next && await origin(project, files, next, name, seen); if (hit) return hit; }
        return null;
    }
    const v = !e.node.source && e.local && m.bindingOf(e.local), spec = v && v.kind === 'import' ? v.from.spec : e.node.source ? e.spec : null;
    if (!spec) return v && v.name === name ? { d, v } : refuse(`${nameOfFile(file)} exports it under another name than it has there: ${v ? v.name : 'none'}`);
    const from = v ? v.from.node : e.node, next = to(from), inner = v ? spec.type === 'ImportSpecifier' && called(spec.imported) : called(spec.local);
    if (!next || inner !== name) refuse(`${nameOfFile(file)} has ${name} from ${from.source.value}${inner && inner !== name ? `, where it is ${inner}` : ''}`);
    return origin(project, files, next, name, seen);
}

// A file without imports and exports gives its names to all the scripts of a page.
async function strangers(plan, project, files, d, v) {
    const { m } = d;
    if (v.scope !== m.top || m.imports.length || m.exports.length) return;
    for (const file of (await project.having(v.name)).slice(0, 200)) {
        if (project.key(file) === project.key(d.file)) continue;
        const text = await project.read(file);
        let other;
        try { other = analyse(text.replace(/\r\n?/g, '\n')); } catch { continue; }
        const [r] = other.globals.get(v.name) || [];
        if (r) plan.unsure.push(doubt({ file, text: other.text }, r.node.start, `this may be the ${v.name} of ${nameOfFile(d.file)}`));
    }
}

export const left = (plan, project) => { if (project.alone) plan.unsure.push({ file: '', line: 0, column: 0, text: '', why: 'only this file was looked at: others may import it' }); if (project.left) plan.unsure.push({ file: '', line: 0, column: 0, text: '', why: `${project.left} files are not in the index` }); };

// ── Another name ────────────────────────────────────────────────────────────

// The line that keeps a binding from having another name, or 0.
function clash(d, v, to) {
    const { m } = d, there = v.scope.names.get(to);
    if (there) return line(d, there.decls[0].start);
    for (const r of v.refs) for (let s = r.scope; s && s !== v.scope; s = s.parent) if (s.names.has(to)) return line(d, s.names.get(to).decls[0].start);
    const r = m.refs.find((x) => x.node.name === to && within(x.scope, v.scope) && (!x.binding || !within(x.binding.scope, v.scope)));
    return r ? line(d, r.node.start) : 0;
}

/** Another name for the variable, function, class or import at an offset, in every file that has it. */
export function rename(project, file, { at, to }) {
    return planned(`Rename to ${to}`, project, async (plan, files) => {
        checkName(to);
        const d = await files.open(file), { m } = d, hit = m.at(at), done = new Set(), spread = new Set();
        if (!hit) refuse('There is no name here');
        const old = hit.node.name, { parent, field } = m.parents.get(hit.node);
        plan.title = `Rename ${old} to ${to}`;
        if (old === to) refuse(`It is ${to} already`);

        const bind = async (x, v, how) => {
            if (done.has(v)) return;
            done.add(v);
            const other = clash(x, v, to);
            if (other) refuse(`${to} is there already in ${nameOfFile(x.file)}, line ${other}`);
            const outward = how !== 'here' && exportsOf(x.m, v).some((e) => e.name === old);
            for (const n of v.decls) {
                const spec = x.m.parents.get(n).parent;
                x.add(n.start, n.end, v.shorts && v.shorts.has(n) ? `${old}: ${to}` : spec.type === 'ImportSpecifier' && spec.alone && how === 'here' ? `${old} as ${to}` : to);
            }
            for (const r of v.refs) x.add(r.node.start, r.node.end, r.short ? `${old}: ${to}` : r.spec && r.spec.alone && how === 'here' ? `${to} as ${old}` : to);
            if (outward) await out(x);
        };
        // All that take it from this file.
        const out = async (x) => {
            if (spread.has(x)) return;
            spread.add(x);
            if (x.m.exports.some((e) => e.name === to)) refuse(`${nameOfFile(x.file)} exports another ${to}`);
            for (const u of await direct(plan, project, files, x.file, old)) {
                if (u.kind === 'member') u.d.add(u.node.start, u.node.end, to);
                else if (u.kind === 'star') await out(u.d);
                else if (u.kind === 'reexport') { u.d.add(u.spec.local.start, u.spec.local.end, to); if (u.spec.alone) await out(u.d); } else if (!u.spec.alone) u.d.add(u.spec.imported.start, u.spec.imported.end, to);
                else if (clash(u.d, u.binding, to)) u.d.add(u.spec.start, u.spec.end, `${to} as ${old}`);
                else await bind(u.d, u.binding, 'import');
            }
        };

        const v = hit.binding, spec = v && v.kind === 'import' ? v.from.spec : /^(?:Im|Ex)portSpecifier$/.test(parent.type) ? parent : null;
        const statement = v && v.kind === 'import' ? v.from.node : spec ? m.parents.get(spec).parent : null;
        if (spec && spec.type === 'ExportSpecifier' && field === 'exported') refuse('This is only the name it is exported under');
        if (spec && statement.source && (spec.alone || (parent === spec && field === 'imported'))) {
            const next = project.resolve(d.file, statement.source.value), from = next && await origin(project, files, next, old);
            if (from) { await bind(from.d, from.v, 'all'); await strangers(plan, project, files, from.d, from.v); } else if (v) await bind(d, v, 'here');
            else refuse(`${old} is from ${statement.source.value}, which is not of this folder`);
        } else if (v) {
            await bind(d, v, v.kind === 'import' ? 'here' : 'all');
            await strangers(plan, project, files, d, v);
        } else refuse(hit.member ? `${old} is a property: which things have it is not known without types. A rename by name shows every place` : `Nothing here declares ${old}`);

        // Words about it that are no code.
        if ([...done].some((b) => !b.scope.parent)) for (const x of files.all.values()) if (x.edits.length) {
            for (const c of x.m.ast.comments) { const i = x.text.slice(c.start, c.end).search(word(old)); if (i >= 0 && plan.unsure.length < 300) plan.unsure.push(doubt(x, c.start + i, 'a comment names it')); }
            for (const t of x.m.ast.tokens) if (t.type === 'string' && t.value.slice(1, -1) === old && plan.unsure.length < 300) plan.unsure.push(doubt(x, t.start, 'a text is the same word'));
        }
        left(plan, project);
    });
}

// ── Other parameters ────────────────────────────────────────────────────────

const outer = (n) => n.outer || [n.start, n.end];

// What a parameter is known by: its name, or the text of its pattern.
function keyOfParam(p, text) {
    const n = p.type === 'AssignmentPattern' ? p.left : p.type === 'RestElement' ? p.argument : p;
    return n.type === 'Identifier' ? n.name : text.slice(n.start, n.end).replace(/\s+/g, '');
}

// The binding at an offset, or for an import the one in the file it is from: { d, v, hit }.
async function meant(project, files, file, at) {
    const d = await files.open(file), hit = d.m.at(at), v = hit && hit.binding;
    if (!v || v.kind !== 'import') return { d, v, hit };
    const { node, spec } = v.from, next = spec.type === 'ImportSpecifier' && project.resolve(d.file, node.source.value), from = next && await origin(project, files, next, called(spec.imported));
    return from ? { ...from, hit } : refuse(`${v.name} is from ${node.source.value}`);
}

/** The parameters of the function that the name at an offset is of: { name, params: [text] }, or { refused }. */
export async function signatureOf(project, file, at) {
    try {
        const { d, v } = await meant(project, new Files(project), file, at), fn = v && functionFor(d.m, v);
        return fn ? { name: v.name, params: fn.params.map((p) => d.text.slice(p.start, p.end)) } : refuse('There is no function here whose callers can be known');
    } catch (e) { if (e instanceof Refusal) return { refused: e.message }; throw e; }
}

/** The names in a list of parameters: [{ name, optional }]; throws when it is not one. */
export function paramsIn(text) {
    const wrapped = `(${text}) => 0`;
    return parse(wrapped).body[0].expression.params.map((p) => ({ name: keyOfParam(p, wrapped), optional: p.type === 'AssignmentPattern' || p.type === 'RestElement' }));
}

function functionFor(m, v) {
    const { parent, field } = m.parents.get(v.decls[0]);
    if (parent.type === 'FunctionDeclaration' && field === 'id') return parent;
    return parent.type === 'VariableDeclarator' && field === 'id' && parent.init && isFunction(parent.init) ? parent.init : null;
}

/**
 * Other parameters for the function at an offset, and what its callers give changed with them.
 * `params` is the new list as it is to stand there ('b, a, size = 1'): those of an old name keep what they
 * are given. `given` has for a new one the text that callers give for it: { size: '10' }.
 */
export function changeSignature(project, file, { at, params, given = {} }) {
    return planned('Change the parameters', project, async (plan, files) => {
        const { d, v, hit } = await meant(project, files, file, at);
        if (!v) refuse(hit && hit.member ? `${hit.node.name} is a property or a method: who calls it is not known without types` : 'There is no function here');
        const { m, text } = d, fn = functionFor(m, v);
        plan.title = `Change the parameters of ${v.name}`;
        if (!fn || !settled(v)) refuse(`${v.name} is not one function that stays the same`);
        if (own(fn.body).includes('arguments') && fn.type !== 'ArrowFunctionExpression') refuse(`${v.name} uses arguments`);

        // The new list, read as one.
        const wrapped = `(${params}) => 0`;
        let next;
        try { next = parse(wrapped).body[0].expression.params; } catch (e) { refuse(`These are not parameters: ${e.message}`); }
        const olds = fn.params.map((p) => keyOfParam(p, text)), news = next.map((p) => keyOfParam(p, wrapped)), from = news.map((k) => olds.indexOf(k));
        if (new Set(news).size < news.length) refuse('Two parameters have one name');
        const rest = (p) => !!p && p.type === 'RestElement', oldRest = rest(fn.params[fn.params.length - 1]), newRest = rest(next[next.length - 1]);
        if (next.slice(0, -1).some(rest)) refuse('... is only for the last parameter');
        next.forEach((p, i) => { if (from[i] >= 0 && rest(p) !== rest(fn.params[from[i]])) refuse(`${news[i]} would no longer be ${rest(p) ? 'one value' : 'a list of the rest'}`); });
        if (newRest && from[from.length - 1] < 0) refuse(`What callers give for ...${news[news.length - 1]} is not known`);

        // In the function itself.
        const scope = m.scopes.find((s) => s.node === fn && s.kind === 'function');
        fn.params.forEach((p, i) => {
            if (news.includes(olds[i])) return;
            for (const b of scope.names.values()) if (b.decls.some((n) => n.start >= p.start && n.end <= p.end)) { const r = b.refs.find((x) => x.node.start < p.start || x.node.end > p.end); if (r) refuse(`${b.name} is used in it, at line ${line(d, r.node.start)}`); if (b.decls.length > 1) refuse(`${b.name} is declared in it again`); }
        });
        next.forEach((p, i) => {
            if (from[i] >= 0) return;
            const made = declared({ type: 'VariableDeclaration', declarations: [{ id: p }] });
            for (const { name } of made) if (scope.names.has(name) || m.refs.some((r) => r.node.name === name && within(r.scope, scope) && (!r.binding || !within(r.binding.scope, scope)))) refuse(`${v.name} has another ${name} in it`);
        });
        // A default may only use what is before it.
        const seen = new Set(), all = new Set(next.flatMap((p) => declared({ type: 'VariableDeclaration', declarations: [{ id: p }] }).map((n) => n.name)));
        for (const p of next) {
            const names = declared({ type: 'VariableDeclaration', declarations: [{ id: p }] }).map((n) => n.name);
            if (p.type === 'AssignmentPattern') walk(p.right, (n) => { if (n.type === 'Identifier' && all.has(n.name) && !seen.has(n.name)) refuse(`The default of ${names[0]} uses ${n.name}, which is not there yet`); });
            names.forEach((n) => seen.add(n));
        }
        const list = brackets(m, fn), [a, b] = list || outer(fn.params[0]);
        if (m.ast.comments.some((c) => c.start >= a && c.end <= b)) refuse(`There is a comment among the parameters of ${v.name}`);
        if (text.slice(a, b).trim() !== params.trim()) d.add(a, b, list ? params.trim() : `(${params.trim()})`);

        // And everywhere it is called. What is only added at the end changes nothing for a call that leaves it out.
        const same = olds.every((k, i) => from[i] === i) && !oldRest, calls = new Map();
        const use = (x, node, whole) => {
            const { parent, field } = x.m.parents.get(whole);
            if (parent.type === 'CallExpression' && field === 'callee') { if (calls.has(x)) calls.get(x).push(parent); else calls.set(x, [parent]); return; }
            const where = `${nameOfFile(x.file)}, line ${line(x, node.start)}`;
            if (!same) refuse(`${v.name} is used as a value in ${where}: what it is given there is not known`);
            plan.unsure.push(doubt(x, node.start, 'it is used as a value here: whoever calls it does not give what is new'));
        };
        const been = new Set();
        const uses = async (x, w) => {
            if (been.has(w)) return;
            been.add(w);
            for (const r of w.refs) if (!r.spec && x.m.parents.get(r.node).parent.type !== 'ExportDefaultDeclaration') use(x, r.node, r.node);
            for (const e of exportsOf(x.m, w)) await out(x, e.name);
        };
        const out = async (x, name) => {
            const k = `${project.key(x.file)}\0${name}`;
            if (been.has(k)) return;
            been.add(k);
            for (const u of await direct(plan, project, files, x.file, name)) if (u.kind === 'import') await uses(u.d, u.binding); else if (u.kind === 'member') use(u.d, u.node, u.whole); else await out(u.d, u.kind === 'star' ? name : u.name);
        };
        await uses(d, v);
        await strangers(plan, project, files, d, v);
        left(plan, project);

        for (const [i, k] of news.entries()) if (from[i] < 0) {
            const value = given[k];
            if (value === undefined || value === '') { if (calls.size && next[i].type !== 'AssignmentPattern') refuse(`What do callers give for ${k}?`); } else try { const p = parse(`(${value}\n)`); if (p.body.length !== 1 || p.body[0].expression.type === 'SequenceExpression') throw new Error('it is more than one'); } catch (e) { refuse(`What callers give for ${k} is not an expression: ${e.message}`); }
        }
        for (const [x, found] of calls) {
            const edits = [];
            // The inner ones first: a call may be in what another is given.
            for (const call of found.sort((p, q) => (p.end - p.start) - (q.end - q.start))) {
                const e = callEdit(x, call, { v, olds, news, from, given, oldRest, newRest, next });
                if (!e) continue;
                e.text = e.make((lo, hi) => {
                    const inside = edits.filter((y) => !y.used && y.from >= lo && y.to <= hi);
                    for (const y of inside) y.used = true;
                    return applied(x.text.slice(lo, hi), inside.map((y) => ({ from: y.from - lo, to: y.to - lo, text: y.text })));
                });
                // Those in what is no longer given are gone with it.
                for (const y of edits) if (y.from >= e.from && y.to <= e.to) y.used = true;
                edits.push(e);
            }
            for (const e of edits) if (!e.used) x.add(e.from, e.to, e.text);
        }
    });
}

// From after ( to ) of a function's parameters; null for `x => x`.
function brackets(m, fn) {
    const { tokens } = m.ast;
    let i = tokens.findIndex((t) => t.start >= fn.start);
    if (fn.type === 'ArrowFunctionExpression') { if (fn.async) i++; if (tokens[i].value !== '(') return null; } else while (tokens[i].value !== '(') i++;
    let depth = 0;
    for (let k = i; ; k++) if (tokens[k].type === 'mark') { if (tokens[k].value === '(') depth++; else if (tokens[k].value === ')' && !--depth) return [tokens[i].end, tokens[k].start]; }
}

// How one call changes: { from, to, make(textOf) }, or null when it stays.
function callEdit(x, call, { v, olds, news, from, given, oldRest, newRest, next }) {
    const { m, text } = x, args = call.arguments, where = `${nameOfFile(x.file)}, line ${line(x, call.start)}`, fixed = oldRest ? olds.length - 1 : olds.length;
    const kept = [], more = args.slice(fixed);
    news.forEach((k, i) => {
        if (newRest && i === news.length - 1) return;
        if (from[i] >= 0) { kept.push(args[from[i]] && from[i] < fixed ? { arg: args[from[i]] } : { none: true }); return; }
        const value = given[k];
        if (value === undefined || value === '') { kept.push({ none: true }); return; }
        const free = analyse(`(${value}\n)`).globals, scope = m.scopeOf(call);
        for (const name of free.keys()) if (!lookup(scope, name) && !(name in globalThis) && name !== 'undefined') refuse(`${name}, for ${k}, means nothing in ${where}`);
        kept.push({ text: value });
    });
    // Beyond its parameters: the rest of them, or what it never looked at.
    if (newRest) { if (more.length) kept.push(...more.map((arg) => ({ arg }))); } else if (more.some((n) => !constant(m, n))) refuse(`${where} gives more than ${v.name} takes`);
    while (kept.length && kept[kept.length - 1].none) kept.pop();
    const now = kept.map((k) => k.arg);
    if (now.length === args.length && now.every((n, i) => n === args[i])) return null;
    if (args.some((n) => n.type === 'SpreadElement')) refuse(`${where} has ... in it: which parameter gets what is not known`);
    const does = new Map(args.map((n) => [n, doing(m, n)]));
    for (const n of args) if (!now.includes(n) && does.get(n).acts.length) refuse(`${where} would no longer do ${text.slice(n.start, n.end).slice(0, 60)}`);
    const order = now.filter(Boolean);
    for (let i = 0; i < order.length; i++) for (let k = i + 1; k < order.length; k++) if (order[k].start < order[i].start) { const p = does.get(order[i]), q = does.get(order[k]); if ((p.acts.length && !q.calm) || (q.acts.length && !p.calm)) refuse(`${where} would do what it gives in another order`); }
    const texts = (textOf) => kept.map((k) => (k.arg ? textOf(...outer(k.arg)) : k.none ? 'undefined' : k.text));
    if (!args.length) return { from: call.end - 1, to: call.end - 1, make: (textOf) => texts(textOf).join(', ') };
    const [lo] = outer(args[0]), [, hi] = outer(args[args.length - 1]);
    if (m.ast.comments.some((c) => c.start >= lo && c.end <= hi && !args.some((n) => outer(n)[0] <= c.start && outer(n)[1] >= c.end))) refuse(`${where} has a comment between what it gives`);
    const gap = args.length > 1 ? text.slice(outer(args[0])[1], outer(args[1])[0]) : ', ', open = m.ast.tokens.filter((t) => t.end <= lo && t.value === '(').pop();
    return kept.length ? { from: lo, to: hi, make: (textOf) => texts(textOf).join(gap) } : { from: open.end, to: call.end - 1, make: () => '' };
}

// ── To another file ─────────────────────────────────────────────────────────

// The names in a file's import and export lists, changed together at the end.
export class Lists {
    constructor(d, project) { Object.assign(this, { d, project, all: new Map(), fresh: new Map() }); }

    of(node) {
        let l = this.all.get(node);
        if (!l) this.all.set(node, l = { specs: node.specifiers.slice(), added: [] });
        return l;
    }

    remove(node, spec) { const l = this.of(node); l.specs = l.specs.filter((s) => s !== spec); }

    /** One more name from a file: `text` as in the brackets, `source` as this file would name it. */
    add(text, source, verb = 'import') {
        const target = this.project.resolve(this.d.file, source), same = (n) => (target ? this.project.resolve(this.d.file, n.source.value) === target : n.source.value === source);
        const node = verb === 'import' && this.d.m.imports.find((n) => same(n) && n.specifiers.length && !n.specifiers.some((s) => s.type === 'ImportNamespaceSpecifier'));
        if (node) { this.of(node).added.push(text); return; }
        const k = `${verb} ${source}`;
        if (this.fresh.has(k)) this.fresh.get(k).push(text); else this.fresh.set(k, [text]);
    }

    /** A whole statement of its own: `import * as x from 'x'`. */
    line(text) { this.fresh.set(text, null); }

    done() {
        const { d } = this, { text, m } = d;
        let lines = [...this.fresh].map(([k, list]) => { const [verb, source] = k.split(' '); return list ? `${verb} { ${list.join(', ')} } from '${source}';` : k; });
        for (const [node, { specs, added }] of this.all) {
            if (m.ast.comments.some((c) => c.start >= node.start && c.end <= node.end)) refuse(`${nameOfFile(d.file)}, line ${line(d, node.start)} has a comment in it`);
            const own = (s) => text.slice(s.start, s.end), names = specs.filter((s) => /^(?:Im|Ex)portSpecifier$/.test(s.type)).map(own).concat(added), first = specs.filter((s) => !/^(?:Im|Ex)portSpecifier$/.test(s.type)).map(own);
            if (!names.length && !first.length) {
                // What is new goes in its place.
                const start = lineStart(text, node.start), end = afterLine(text, node.end);
                if (lines.length) d.add(node.start, node.end, lines.join('\n')); else d.add(start, Math.min(text.length, end + 1), '');
                lines = [];
                continue;
            }
            const was = text.slice(node.start, node.end), wide = /\{\s*\n(\s*)/.exec(was);
            const list = !names.length ? '' : wide ? `{\n${wide[1]}${names.join(`,\n${wide[1]}`)},\n}` : `{ ${names.join(', ')} }`;
            d.add(node.start, node.end, `${node.type === 'ImportDeclaration' ? 'import' : 'export'} ${[...first, list].filter(Boolean).join(', ')}${node.source ? ` from ${node.source.raw}` : ''}${was.endsWith(';') ? ';' : ''}`);
        }
        if (!lines.length) return;
        const last = m.imports[m.imports.length - 1];
        if (last) { const at = afterLine(text, last.end); d.add(at, at, `\n${lines.join('\n')}`); return; }
        const at = headEnd(d);
        d.add(at, at, at ? `\n\n${lines.join('\n')}` : `${lines.join('\n')}\n\n`);
    }
}

// Where the comment that a file begins with ends, when it is not about what follows it.
function headEnd({ text, m }) {
    let end = 0;
    for (const c of m.ast.comments) { if (!/^\n?[ \t]*$/.test(text.slice(end, c.start))) break; end = c.end; }
    if (end && !/^[ \t]*(?:\n[ \t]*\n|\n?$)/.test(text.slice(end))) end = text.startsWith('#!') ? m.ast.comments[0].end : 0;
    return end;
}

// Where a statement begins with the comments right above it, but not with that of the file.
export function leadOf({ text, m, file }, statement) {
    let at = lineStart(text, statement.start);
    if (text.slice(at, statement.start).trim()) return statement.start;
    for (const c of m.ast.comments.slice().reverse()) {
        const start = lineStart(text, c.start);
        if (c.end > at) continue;
        if (!/^[ \t]*\n$/.test(text.slice(c.end, at)) || text.slice(start, c.start).trim() || text.startsWith('#!', c.start) || (!start && text.slice(c.start, c.end).includes(nameOfFile(file)))) break;
        at = start;
    }
    return at;
}

// A file as another names it, in the way that `like` named `target` before.
export function sourceFor(project, from, to, like = '', target = '') {
    const a = normal(target), b = normal(to);
    if (like[0] === '/' && a.endsWith(like) && b.startsWith(a.slice(0, a.length - like.length) + '/')) return b.slice(a.length - like.length);
    return relativeSource(from, to);
}

/** What a file writes to import from `source`, a file of the project or a package. */
export const sourceIn = (project, from, source) => (project.has(source) ? relativeSource(from, source) : source);

const needs = (project, a, b) => {
    const seen = new Set([project.key(a)]), queue = [a];
    while (queue.length) for (const f of project.imports(queue.pop())) { const k = project.key(f); if (k === project.key(b)) return true; if (!seen.has(k)) { seen.add(k); queue.push(f); } }
    return false;
};

/** Move the function, class or variable at an offset to another file, which may be new, and change who imports it. */
export function moveSymbol(project, file, { at, to }) {
    return planned(`Move to ${nameOfFile(to)}`, project, async (plan, files) => {
        const d = await files.open(file), { m, text } = d, hit = m.at(at), v = hit && hit.binding, key = (f) => project.key(f);
        if (!v || v.scope !== m.top || v.kind === 'import') refuse('What is moved has to be declared in this file, and not inside something');
        plan.title = `Move ${v.name} to ${nameOfFile(to)}`;
        if (!/\.m?js$/.test(to)) refuse(`${nameOfFile(to)} is not a JavaScript file`);
        if (key(to) === key(file)) refuse('It is there already');
        let [s] = v.decls;
        while (m.parents.get(s).parent !== m.ast) s = m.parents.get(s).parent;
        const inner = s.type === 'ExportNamedDeclaration' ? s.declaration : s;
        if (v.decls.length > 1) refuse(`${v.name} is declared more than once`);
        if (!/^(?:Function|Class|Variable)Declaration$/.test(inner.type)) refuse(s.type === 'ExportDefaultDeclaration' ? `${v.name} is what the file exports by default` : `${v.name} is declared inside another statement`);
        if (declared(inner).length !== 1) refuse(`${declared(inner).map((n) => n.name).join(', ')} are declared together`);
        const inside = (n) => n.start >= s.start && n.end <= s.end, there = await Promise.resolve(project.read(to)).catch(() => null);
        const d2 = typeof there === 'string' ? await files.open(to) : files.create(to), m2 = d2.m;
        const writes = v.refs.find((r) => r.write && !inside(r.node));
        if (writes) refuse(`Line ${line(d, writes.node.start)} gives ${v.name} another value, which an import cannot`);

        const lists = new Map(), of = (x) => { if (!lists.has(x)) lists.set(x, new Lists(x, project)); return lists.get(x); };
        const edits = [], from = leadOf(d, s), end = afterLine(text, s.end), put = (a, b, t) => edits.push({ from: a - from, to: b - from, text: t });

        // What it is used by here and elsewhere.
        const stays = v.refs.filter((r) => !inside(r.node) && !r.spec), was = exportsOf(m, v);
        if (was.some((e) => e.name !== v.name)) refuse(`${v.name} is exported as ${was.find((e) => e.name !== v.name).name}`);
        const dropped = new Set();
        for (const e of was) if (e.spec) of(d).remove(e.node, e.spec);
        if (was.length) for (const u of await direct(plan, project, files, d.file, v.name)) {
            const x = u.d;
            if (u.kind === 'member') refuse(`${nameOfFile(x.file)}, line ${line(x, u.node.start)} uses it as a part of all of ${nameOfFile(file)}`);
            if (x === d2) {
                if (u.kind === 'star') continue;
                if (u.kind === 'import' && u.spec.local.name !== v.name) refuse(`${nameOfFile(to)} has it as ${u.spec.local.name}`);
                if (u.kind === 'reexport' && u.name !== v.name) refuse(`${nameOfFile(to)} exports it as ${u.name}`);
                of(x).remove(u.node, u.spec);
                dropped.add(u.kind === 'import' ? u.binding : u.spec);
                continue;
            }
            const source = sourceFor(project, x.file, to, u.node.source.value, d.file);
            if (u.kind === 'star') { of(x).add(v.name, source, 'export'); continue; }
            of(x).remove(u.node, u.spec);
            of(x).add(x.text.slice(u.spec.start, u.spec.end), source, u.kind === 'import' ? 'import' : 'export');
            if (u.kind === 'import' && u.node.specifiers.length === 1 && m.ast.body.some((n) => n.type === 'ExpressionStatement')) plan.unsure.push(doubt(x, u.node.start, `this no longer loads ${nameOfFile(file)}, which does something when it is loaded`));
        }
        const taken = m2.top.names.get(v.name);
        if (taken && !dropped.has(taken)) refuse(`${nameOfFile(to)} has another ${v.name}, at line ${line(d2, taken.decls[0].start)}`);
        if (m2.globals.has(v.name)) refuse(`${nameOfFile(to)} uses another ${v.name}`);
        if (m2.exports.some((e) => e.name === v.name && !dropped.has(e.spec))) refuse(`${nameOfFile(to)} exports another ${v.name}`);
        if (stays.length) of(d).add(v.name, sourceFor(project, d.file, to));

        // What it uses itself.
        const used = new Set();
        for (const r of m.refs) if (inside(r.node)) { if (!r.binding) { if (m2.top.names.has(r.node.name)) refuse(`${r.node.name} means something else in ${nameOfFile(to)}`); } else if (r.binding.scope === m.top && r.binding !== v) used.add(r.binding); }
        let back = false, atLoad = stays.some((r) => functionOf(r.scope).kind === 'module');
        for (const b of used) {
            const mine = m2.top.names.get(b.name), free = () => { if (mine) refuse(`${nameOfFile(to)} has another ${b.name}, at line ${line(d2, mine.decls[0].start)}`); if (m2.globals.has(b.name)) refuse(`${nameOfFile(to)} uses another ${b.name}`); };
            const kindOf = (spec) => (spec.type === 'ImportSpecifier' ? called(spec.imported) : spec.type);
            if (b.kind === 'import') {
                const { node, spec } = b.from, source = node.source.value, target = project.resolve(d.file, source), next = target || !/^[./]/.test(source) ? target ? sourceFor(project, d2.file, target, source, target) : source : refuse(`${source}, which it needs, was not found`);
                if (b.refs.every((r) => inside(r.node))) of(d).remove(node, spec);
                if (target && key(target) === key(to)) {
                    const e = m2.exports.find((x) => x.name === kindOf(spec));
                    if (!e || !e.local || e.node.source || e.local.name !== b.name) refuse(`${b.name} is not the name it has in ${nameOfFile(to)}`);
                    continue;
                }
                if (mine && mine.kind === 'import' && kindOf(mine.from.spec) === kindOf(spec) && (project.resolve(d2.file, mine.from.node.source.value) || mine.from.node.source.value) === (target || source)) continue;
                free();
                if (spec.type === 'ImportSpecifier') of(d2).add(text.slice(spec.start, spec.end), next); else of(d2).line(`import ${text.slice(spec.start, spec.end)} from '${next}';`);
                continue;
            }
            if (b.refs.some((r) => r.write && inside(r.node))) refuse(`It changes ${b.name}, which stays in ${nameOfFile(file)}`);
            const e = exportsOf(m, b).find((x) => x.name !== 'default');
            back = true;
            atLoad ||= b.refs.some((r) => inside(r.node) && functionOf(r.scope).kind === 'module');
            if (mine && mine.kind === 'import' && e && kindOf(mine.from.spec) === e.name && key(project.resolve(d2.file, mine.from.node.source.value) || '') === key(file)) continue;
            free();
            of(d2).add(e && e.name !== b.name ? `${e.name} as ${b.name}` : b.name, sourceFor(project, d2.file, d.file));
            if (e) continue;
            let own = b.decls[0];
            while (m.parents.get(own).parent !== m.ast) own = m.parents.get(own).parent;
            if (own.type === 'ExportDefaultDeclaration' || !/Declaration$/.test(own.type) || b.decls.length > 1) refuse(`${b.name}, which it uses, cannot be exported from ${nameOfFile(file)}`);
            if (!d.edits.some((x) => x.from === own.start && x.text === 'export ')) d.add(own.start, own.start, 'export ');
        }
        const ring = (back && (stays.length > 0 || needs(project, d.file, to))) || (stays.length > 0 && needs(project, to, d.file));
        if (ring && atLoad) refuse(`${nameOfFile(file)} and ${nameOfFile(to)} would need each other while they are loaded`);
        if (ring) plan.unsure.push(doubt(d, s.start, `${nameOfFile(file)} and ${nameOfFile(to)} then import each other`));
        if (doing(m, inner).acts.length && inner.type === 'VariableDeclaration') plan.unsure.push(doubt(d, s.start, `this then runs when ${nameOfFile(to)} is loaded`));

        // Its own text, with what goes by where it stands.
        walk(s, (n) => {
            if (n.type === 'MetaProperty' && n.meta === 'import') refuse('It uses import.meta, which is another in another file');
            if (n.type !== 'ImportExpression') return;
            const target = n.source && n.source.type === 'Literal' && project.resolve(d.file, n.source.value);
            if (!n.source || n.source.type !== 'Literal' || (!target && /^\./.test(n.source.value))) refuse('It loads a file while it runs, and which one is not known');
            if (target && n.source.value[0] === '.' && folderOf(d.file) !== folderOf(to)) put(n.source.start, n.source.end, `'${relativeSource(to, target)}'`);
        });
        const wanted = stays.length > 0 || was.length > 0;
        if (s !== inner && !wanted) put(s.start, inner.start, ''); else if (s === inner && wanted) put(s.start, s.start, 'export ');
        const code = applied(text.slice(from, end), edits);
        for (const l of lists.values()) l.done();
        const stop = d2.text.trimEnd().length;
        d2.add(stop, d2.text.length, `${stop ? '\n\n' : ''}${code}\n`);
        let a = from, b = end + (text[end] === '\n' ? 1 : 0);
        if ((!a || text.slice(a - 2, a) === '\n\n') && text[b] === '\n') b++;
        if (b >= text.length && a > 1 && text.slice(a - 2, a) === '\n\n') a--;
        d.add(a, b, '');
        left(plan, project);
    });
}
