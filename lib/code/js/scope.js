// scope.js — which name means what in a JavaScript text: every binding with where it is
// declared and used, what is imported and exported, and what a piece of code does when it
// runs. From the tree of parse.js.
//
//   const m = analyse(text);
//   const { binding } = m.at(offset);      // of the name there
//   binding.refs                           // [{ node, scope, write, ... }]

import { eachChild, isFunction, parse, walk } from './parse.js';

/**
 * { ast, text, parents, top, scopes, refs, globals, imports, exports, stars, dynamic, evals, at(pos), bindingOf(node), scopeOf(node) }.
 * A scope is { kind, node, parent, names: Map name → binding }, a binding { name, kind, scope, decls: [node],
 * refs }, `kind` 'var', 'let', 'const', 'function', 'class', 'param', 'catch', 'import' or 'self' (the name a
 * function expression has inside itself). A ref is { node, scope, read, write, short }, `short` for `{ a }`, where another name
 * needs `{ a: b }`. `globals` has the refs of names that nothing here declares.
 */
export function analyse(text) { return analyseTree(parse(text), text); }

/** The same of a text whose tree was read already. */
export function analyseTree(ast, text) {
    const parents = new Map(), scopes = [], refs = [], byNode = new Map(), globals = new Map();
    const m = { ast, text, parents, scopes, refs, globals, imports: [], exports: [], stars: [], dynamic: [], evals: false };
    walk(ast, (n, parent, field) => { parents.set(n, { parent, field }); });

    const open = (kind, node, parent) => { const s = { kind, node, parent, names: new Map() }; scopes.push(s); return s; };
    const declare = (scope, id, kind) => {
        let b = scope.names.get(id.name);
        if (!b) scope.names.set(id.name, b = { name: id.name, kind, scope, decls: [], refs: [] });
        b.decls.push(id);
        byNode.set(id, b);
        return b;
    };
    const outer = (scope) => { while (scope.kind !== 'function' && scope.kind !== 'module') scope = scope.parent; return scope; };
    const refer = (node, scope, more) => refs.push({ node, scope, read: false, write: false, short: false, ...more });

    // What a pattern names: declared as `kind`, or with '' written to.
    const pattern = (p, scope, kind, short = false) => {
        if (!p) return;
        switch (p.type) {
            case 'Identifier':
                if (kind) { const b = declare(kind === 'var' ? outer(scope) : scope, p, kind); if (short) (b.shorts ||= new Set()).add(p); } else refer(p, scope, { write: true, short });
                break;
            case 'AssignmentPattern': pattern(p.left, scope, kind, short); visit(p.right, scope); break;
            case 'RestElement': pattern(p.argument, scope, kind); break;
            case 'ArrayPattern': for (const e of p.elements) pattern(e, scope, kind); break;
            case 'ObjectPattern': for (const q of p.properties) { if (q.type === 'RestElement') { pattern(q.argument, scope, kind); continue; } if (q.type === 'Broken') continue; if (q.computed) visit(q.key, scope); pattern(q.value, scope, kind, q.shorthand); } break;
            default: visit(p, scope);
        }
    };
    const functionOf = (n, scope) => {
        if (n.type === 'FunctionExpression' && n.id) { scope = open('self', n, scope); declare(scope, n.id, 'self'); }
        const own = open('function', n, scope);
        for (const p of n.params) pattern(p, own, 'param');
        if (n.expression) visit(n.body, own); else list(n.body.body, own);
    };
    const classOf = (n, scope) => {
        const own = open('class', n, scope);
        if (n.id && n.type === 'ClassExpression') declare(own, n.id, 'self');
        visit(n.superClass, own);
        for (const e of n.body) {
            // What a tolerant reading could make nothing of.
            if (e.type === 'Broken') continue;
            if (e.type === 'StaticBlock') { list(e.body, open('function', e, own)); continue; }
            if (e.computed) visit(e.key, own);
            // A field's value runs as a function of its own does.
            if (e.type === 'PropertyDefinition') { if (e.value) visit(e.value, open('function', e, own)); } else functionOf(e.value, own);
        }
    };
    // Statements that share a scope: functions, classes and let are known in all of it.
    const list = (body, scope) => { for (const s of body) hoist(s, scope); for (const s of body) visit(s, scope); };
    const hoist = (s, scope) => {
        const d = s.type === 'ExportNamedDeclaration' || s.type === 'ExportDefaultDeclaration' ? s.declaration : s;
        if (!d) return;
        if ((d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration') && d.id) declare(scope, d.id, d.type === 'ClassDeclaration' ? 'class' : 'function');
    };
    const visit = (n, scope) => {
        if (!n) return;
        switch (n.type) {
            case 'Identifier': refer(n, scope, { read: true }); if (n.name === 'eval') m.evals = true; return;
            case 'FunctionDeclaration': case 'FunctionExpression': case 'ArrowFunctionExpression': functionOf(n, scope); return;
            case 'ClassDeclaration': case 'ClassExpression': classOf(n, scope); return;
            case 'BlockStatement': list(n.body, open('block', n, scope)); return;
            case 'VariableDeclaration': for (const d of n.declarations) { pattern(d.id, scope, n.kind); visit(d.init, scope); } return;
            case 'ForStatement': { const own = open('block', n, scope); for (const x of [n.init, n.test, n.update, n.body]) visit(x, own); return; }
            case 'ForInStatement': case 'ForOfStatement': {
                const own = open('block', n, scope);
                if (n.left.type === 'VariableDeclaration') visit(n.left, own); else pattern(n.left, own, '');
                visit(n.right, own);
                visit(n.body, own);
                return;
            }
            case 'SwitchStatement': {
                visit(n.discriminant, scope);
                const own = open('block', n, scope), all = n.cases.flatMap((c) => c.consequent);
                for (const s of all) hoist(s, own);
                for (const c of n.cases) { visit(c.test, own); for (const s of c.consequent) visit(s, own); }
                return;
            }
            case 'CatchClause': { const own = open('block', n, scope); pattern(n.param, own, 'catch'); visit(n.body, own); return; }
            case 'AssignmentExpression': {
                if (n.left.type === 'Identifier') refer(n.left, scope, { write: true, read: n.operator !== '=' }); else pattern(n.left, scope, '');
                visit(n.right, scope);
                return;
            }
            case 'UpdateExpression': if (n.argument.type === 'Identifier') refer(n.argument, scope, { write: true, read: true }); else visit(n.argument, scope); return;
            case 'MemberExpression': visit(n.object, scope); if (n.computed) visit(n.property, scope); return;
            case 'Property': if (n.computed) visit(n.key, scope); if (n.value.type === 'Identifier') { refer(n.value, scope, { read: true, short: n.shorthand }); } else visit(n.value, scope); return;
            case 'LabeledStatement': visit(n.body, scope); return;
            case 'BreakStatement': case 'ContinueStatement': case 'MetaProperty': return;
            case 'ImportExpression': m.dynamic.push(n); visit(n.source, scope); visit(n.options, scope); return;
            case 'ImportDeclaration': m.imports.push(n); for (const s of n.specifiers) declare(scope, s.local, 'import').from = { node: n, spec: s }; return;
            case 'ExportAllDeclaration': m.stars.push(n); return;
            case 'ExportNamedDeclaration':
                if (n.declaration) {
                    visit(n.declaration, scope);
                    for (const id of declared(n.declaration)) m.exports.push({ name: id.name, local: id, node: n, spec: null });
                } else for (const s of n.specifiers) { if (!n.source) refer(s.local, scope, { read: true, spec: s }); m.exports.push({ name: s.exported.name ?? s.exported.value, local: s.local, node: n, spec: s }); }
                return;
            case 'ExportDefaultDeclaration': m.exports.push({ name: 'default', local: n.declaration.id || null, node: n, spec: null }); visit(n.declaration, scope); return;
            default: eachChild(n, (c) => visit(c, scope));
        }
    };
    m.top = open('module', ast, null);
    list(ast.body, m.top);

    for (const r of refs) {
        const b = lookup(r.scope, r.node.name);
        r.binding = b;
        byNode.set(r.node, b);
        if (b) b.refs.push(r); else if (globals.has(r.node.name)) globals.get(r.node.name).push(r); else globals.set(r.node.name, [r]);
    }

    /** The name at an offset: { node, binding, member }, `binding` null for one that is of no variable; null where no name is. */
    m.at = (pos) => {
        let hit = null;
        walk(ast, (n) => { if (n.start > pos || n.end < pos) return false; if (n.type === 'Identifier') hit = n; return true; });
        if (!hit) return null;
        const { parent, field } = parents.get(hit) || {};
        const member = !!parent && ((parent.type === 'MemberExpression' && field === 'property' && !parent.computed) || (field === 'key' && !parent.computed));
        return { node: hit, binding: member ? null : byNode.get(hit) || null, member };
    };
    m.bindingOf = (node) => byNode.get(node) || null;
    // A function expression with a name has two scopes: the later one is the inner one.
    const byScope = new Map(scopes.map((s) => [s.node, s]));
    /** The scope that a node stands in. */
    m.scopeOf = (node) => { for (let p = parents.get(node).parent; p; p = parents.get(p).parent) if (byScope.has(p)) return byScope.get(p); return m.top; };
    return m;
}

/** What a name means in a scope, or null. */
export function lookup(scope, name) { for (let s = scope; s; s = s.parent) if (s.names.has(name)) return s.names.get(name); return null; }

/** Whether a scope is another one or inside it. */
export function within(scope, outer) { for (let s = scope; s; s = s.parent) if (s === outer) return true; return false; }

/** The names a declaration declares. */
export function declared(d) {
    if (d.type !== 'VariableDeclaration') return d.id ? [d.id] : [];
    const out = [], add = (p) => {
        if (!p) return;
        if (p.type === 'Identifier') out.push(p);
        else if (p.type === 'AssignmentPattern') add(p.left);
        else if (p.type === 'RestElement') add(p.argument);
        else if (p.type === 'ArrayPattern') p.elements.forEach(add);
        else if (p.type === 'ObjectPattern') for (const q of p.properties) add(q.type === 'RestElement' ? q : q.value);
    };
    for (const x of d.declarations) add(x.id);
    return out;
}

/** The function (or what runs like one, a field say) that a scope is of, or the module. */
export function functionOf(scope) { while (scope.kind !== 'function' && scope.kind !== 'module') scope = scope.parent; return scope; }

/** Whether a binding never gets another value after its declaration. */
export const settled = (b) => b.decls.length === 1 && !b.refs.some((r) => r.write) && b.kind !== 'import';

/**
 * Whether an expression is always the same value wherever it stands, and does nothing: literals, names that
 * never change, and operators on those. An object or a function is not: each time it is made it is another.
 */
export function constant(m, n) {
    switch (n.type) {
        case 'Literal': return !n.regex;
        case 'Identifier': { const b = m.bindingOf(n); return b ? settled(b) && b.kind !== 'var' : n.name === 'undefined' || n.name === 'NaN' || n.name === 'Infinity'; }
        case 'UnaryExpression': return n.operator !== 'delete' && constant(m, n.argument) && (n.operator === '!' || n.operator === 'typeof' || n.operator === 'void' || plainValue(m, n.argument));
        // Adding objects calls their valueOf.
        case 'BinaryExpression': return constant(m, n.left) && constant(m, n.right) && (/^[!=]==$/.test(n.operator) || (n.operator !== 'in' && n.operator !== 'instanceof' && plainValue(m, n.left) && plainValue(m, n.right)));
        case 'LogicalExpression': return constant(m, n.left) && constant(m, n.right);
        case 'ConditionalExpression': return constant(m, n.test) && constant(m, n.consequent) && constant(m, n.alternate);
        case 'TemplateLiteral': return n.expressions.every((e) => constant(m, e) && plainValue(m, e));
        default: return false;
    }
}

// A value that is surely no object.
function plainValue(m, n, depth = 0) {
    if (n.type === 'Literal') return !n.regex;
    if (n.type === 'TemplateLiteral' || n.type === 'BinaryExpression' || n.type === 'UnaryExpression') return true;
    if (n.type !== 'Identifier') return false;
    const b = m.bindingOf(n);
    if (!b) return true;
    const d = m.parents.get(b.decls[0]).parent;
    return b.kind === 'const' && d.type === 'VariableDeclarator' && d.id === b.decls[0] && !!d.init && depth < 20 && plainValue(m, d.init, depth + 1);
}

/**
 * What a piece of code does when it runs, without the functions it only makes: { acts: [node], reads: [node], calm }.
 * `acts` are calls, changes and waits, `reads` what may be another value at another time (members, changing names).
 */
export function doing(m, root) {
    const acts = [], reads = [];
    walk(root, (n) => {
        if (isFunction(n)) return false;
        switch (n.type) {
            case 'CallExpression': case 'NewExpression': case 'TaggedTemplateExpression': case 'ImportExpression': case 'AssignmentExpression': case 'UpdateExpression':
            case 'AwaitExpression': case 'YieldExpression': case 'SpreadElement': acts.push(n); break;
            case 'UnaryExpression': if (n.operator === 'delete') acts.push(n); break;
            case 'ClassExpression': case 'ClassDeclaration': acts.push(n); return false;
            case 'MemberExpression': reads.push(n); break;
            case 'Identifier': { const b = m.bindingOf(n); if (b && !settled(b) && b.kind !== 'import') reads.push(n); break; }
            default:
        }
        return true;
    });
    return { acts, reads, calm: !acts.length && !reads.length };
}
