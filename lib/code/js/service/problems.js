// problems.js — what is wrong in a file: errors of syntax, names that nothing declares, imports of
// what is not there, values given to a const; and as hints what is not used. It says nothing where it is
// not sure: a wrong alarm costs more than one that is missing.
//
//   problems(f, { ws, world, defines })     // [{ code, message, start, end, severity, unused, data }]
//
// `defines(name)` says whether some script of the folder makes a global of that name; null while
// that is not known, and then nothing is said of such a name.

import { eachChild } from '../parse.js';
import { ELSEWHERE, WORKERS } from './std.js';
import { folderOf, isScript, nameOf } from './workspace.js';

export const ERROR = 1, WARNING = 2, HINT = 4;
const ONCE = new Set(['let', 'const', 'class', 'import', 'using']);

export function problems(f, { ws, world, defines = () => false }) {
    const { m } = f, { ast } = m, out = [];
    if (ast.unread) return out;
    const say = (code, message, start, end, severity = ERROR, more = {}) => out.push({ code, message, start, end, severity, ...more });
    for (const e of ast.errors) say('syntax', e.message, e.start, e.end);
    if (!ast.lost) { twice(f, say); misplaced(f, say); }
    imports(f, ws, say);
    for (const r of m.refs) if (r.write && r.binding && !ast.lost) {
        const b = r.binding;
        if (b.kind === 'const' || b.kind === 'using') say('const', `${b.name} is a const: it cannot be given another value`, r.node.start, r.node.end);
        else if (b.kind === 'import') say('const', `${b.name} is imported: only its own file can give it another value`, r.node.start, r.node.end);
    }
    if (ast.lost) return out;
    // What was passed over for an error may use or declare any name in it.
    const passed = new Set(ast.gaps.flatMap(([a, b]) => f.text.slice(a, b).match(/[A-Za-z_$][\w$]*/g) || []));
    undefinedNames(f, { ws, world, defines, passed }, say);
    // What is wrong about an import is said once.
    const wrong = out.filter((d) => d.code === 'no-export' || d.code === 'no-file');
    if (!m.evals) unused(f, passed, (code, message, start, end, ...more) => { if (code !== 'unused-import' || !wrong.some((d) => d.start >= start && d.end <= end)) say(code, message, start, end, ...more); });
    return out;
}

// A name declared twice where that is an error.
function twice(f, say) {
    const modern = f.m.imports.length + f.m.exports.length + f.m.stars.length > 0;
    for (const s of f.m.scopes) for (const b of s.names.values()) {
        if (b.decls.length < 2 || !b.name) continue;
        const kinds = b.decls.map((d) => kindAt(f, d)), at = kinds.findIndex((k, i) => i > 0 && (ONCE.has(k) || ONCE.has(kinds[0]) || (modern && s.kind !== 'function' && k === 'function' && kinds[0] === 'function')));
        if (at > 0) say('twice', `${b.name} is declared already, in line ${f.at(b.decls[0].start).line + 1}`, b.decls[at].start, b.decls[at].end);
    }
}

function kindAt(f, d) {
    for (let at = f.m.parents.get(d); at && at.parent; at = f.m.parents.get(at.parent)) {
        const { type } = at.parent;
        if (type === 'VariableDeclaration') return at.parent.kind;
        if (type === 'FunctionDeclaration') return at.field === 'id' ? 'function' : 'param';
        if (type === 'ClassDeclaration') return 'class';
        if (/^Import/.test(type)) return 'import';
        if (/Function/.test(type) || type === 'CatchClause') return 'param';
    }
    return '';
}

// Statements that are only something inside of others.
function misplaced(f, say) {
    const visit = (n, at) => {
        switch (n.type) {
            case 'ReturnStatement': if (!at.fn && f.m.imports.length + f.m.exports.length) say('syntax', 'return is only for functions', n.start, n.start + 6); break;
            case 'BreakStatement': if (!n.label && !at.loop && !at.choice) say('syntax', 'There is no loop or switch to break out of', n.start, n.start + 5); break;
            case 'ContinueStatement': if (!n.label && !at.loop) say('syntax', 'There is no loop to continue', n.start, n.start + 8); break;
            case 'VariableDeclaration': {
                const { parent, field } = f.m.parents.get(n);
                if (field === 'left' && /^For(?:In|Of)/.test(parent.type)) break;
                for (const d of n.declarations) if (!d.init && (n.kind === 'const' || d.id.type !== 'Identifier') && d.end > d.start) say('syntax', n.kind === 'const' ? 'A const needs a value' : 'What is taken apart is missing', d.start, d.end);
                break;
            }
            case 'FunctionDeclaration': case 'FunctionExpression': case 'ArrowFunctionExpression': case 'PropertyDefinition': case 'StaticBlock': at = { fn: n.type !== 'StaticBlock' || at.fn, loop: false, choice: false }; break;
            case 'ForStatement': case 'ForInStatement': case 'ForOfStatement': case 'WhileStatement': case 'DoWhileStatement': at = { ...at, loop: true }; break;
            case 'SwitchStatement': at = { ...at, choice: true }; break;
            default:
        }
        eachChild(n, (c) => visit(c, at));
    };
    visit(f.m.ast, { fn: false, loop: false, choice: false });
}

// ── Imports ─────────────────────────────────────────────────────────────────

const called = (n) => n.name ?? n.value;

function imports(f, ws, say) {
    const { m } = f;
    const source = (n) => {
        const r = ws.resolve(f, n.value);
        if (r.missing) {
            let near = r.near && n.value + r.near.slice(r.missing.length);
            // Or one beside it that is written nearly so.
            if (!near) { const name = nameOf(r.missing), dir = folderOf(r.missing), [bare, end] = /^(.*?)(\.[cm]?js)?$/.exec(name).slice(1), other = nearest(bare, ws.scripts.filter((p) => folderOf(p) === dir && p.endsWith(end || '.js')).map((p) => nameOf(p).replace(/\.[cm]?js$/, ''))); if (other) near = n.value.slice(0, n.value.length - name.length) + other + (end || '.js'); }
            say('no-file', `There is no ${n.value}${near ? `; there is ${near}` : ''}`, n.start, n.end, ERROR, near ? { data: { near } } : {});
        }
        return r.file && isScript(r.file) ? ws.file(r.file) : null;
    };
    const wants = (g, id, from) => {
        const name = called(id);
        if (!name || !g) return;
        if (ws.exported(g, name) === null) { const near = nearest(name, [...ws.allExports(g).keys()]); say('no-export', `${nameOf(g.path)} exports no ${name}${near ? `; it has ${near}` : ''}`, from.start, from.end, ERROR, near ? { data: { near } } : {}); }
    };
    for (const n of m.imports) {
        const g = source(n.source);
        for (const s of n.specifiers) {
            if (s.type === 'ImportSpecifier') wants(g, s.imported, s.imported);
            else if (s.type === 'ImportDefaultSpecifier') { if (g && ws.exported(g, 'default') === null) say('no-export', `${nameOf(g.path)} has no default export`, s.local.start, s.local.end); } else if (g) {
                // Of `import * as x`, x.name is as sure.
                const b = m.bindingOf(s.local);
                for (const r of b ? b.refs : []) { const { parent: e, field } = m.parents.get(r.node); if (e.type === 'MemberExpression' && field === 'object' && !e.computed && e.property.name && !e.optional && m.parents.get(e).parent.type !== 'UnaryExpression' && !asked(f, e)) wants(g, e.property, e.property); }
            }
        }
    }
    const from = new Map();
    for (const e of m.exports) if (e.node.source) { if (!from.has(e.node)) from.set(e.node, source(e.node.source)); if (e.spec) wants(from.get(e.node), e.spec.local, e.spec.local); }
    for (const n of m.stars) source(n.source);
    for (const n of m.dynamic) if (n.source && n.source.type === 'Literal' && typeof n.source.value === 'string' && !tried(f, n)) source(n.source);
}

// Whether a thing is only looked for: `a.b ? …`, `if (a.b)`, `a.b || …`, `a.b && …`.
function asked(f, n) {
    const { parent: p, field } = f.m.parents.get(n);
    return (field === 'test') || (p.type === 'LogicalExpression' && field === 'left') || (p.type === 'BinaryExpression' && (p.operator === 'in' || /undefined|null/.test(f.text.slice(p.start, p.end))));
}

// Whether a file that is loaded may be missing and that is seen to: in a try, or with a catch of its own.
function tried(f, n) {
    for (let at = f.m.parents.get(n); at && at.parent; at = f.m.parents.get(at.parent)) {
        const { parent: p, field } = at;
        if (p.type === 'TryStatement' && field === 'block' && p.handler) return true;
        if (p.type === 'MemberExpression' && field === 'object' && (p.property.name === 'catch' || (p.property.name === 'then' && (f.m.parents.get(p).parent.arguments || []).length > 1))) return true;
    }
    return false;
}

// Whether a name is only tried: in a try whose catch does not ask what went wrong.
function dared(f, n) {
    for (let at = f.m.parents.get(n); at && at.parent && !/Function/.test(at.parent.type); at = f.m.parents.get(at.parent)) {
        const { parent: p, field } = at;
        if (p.type === 'TryStatement' && field === 'block' && p.handler) return !p.handler.param || !p.handler.body.body.length;
    }
    return false;
}

/** The name that another was probably to be, or ''. */
export function nearest(name, names) {
    let best = '', least = Math.min(3, Math.floor(name.length / 3)) + 1;
    for (const x of names) {
        if (Math.abs(x.length - name.length) >= least) continue;
        const d = x.toLowerCase() === name.toLowerCase() ? 0.5 : distance(name, x);
        if (d < least) { least = d; best = x; }
    }
    return best;
}

function distance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const next = [i];
        for (let k = 1; k <= b.length; k++) next[k] = Math.min(row[k] + 1, next[k - 1] + 1, row[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1));
        row = next;
    }
    return row[b.length];
}

// ── Names ───────────────────────────────────────────────────────────────────

function undefinedNames(f, { ws, world, defines, passed }, say) {
    const { m } = f, modern = m.imports.length + m.exports.length + m.stars.length > 0, app = ws.app(f.path);
    const node = !modern && (m.globals.has('module') || m.globals.has('exports') || m.globals.has('require'));
    for (const [name, refs] of m.globals) {
        if (!name || name[0] === '#' || passed.has(name) || world.has(name) || world.headless.has(name) || WORKERS.has(name)) continue;
        if (!app && ELSEWHERE.has(name)) continue;
        if (node && /^(?:module|exports|__dirname|__filename)$/.test(name)) continue;
        // A script that gives a name a value without declaring it makes a global; and who asks whether there is one knows that there may be none.
        if (!modern && refs.some((r) => r.write)) continue;
        if (refs.some((r) => looked(f, r.node)) || new RegExp(`(?:globalThis|window|self)\\.${name.replace(/\$/g, '\\$&')}\\b|/\\*\\s*globals?\\b[^*]*\\b${name.replace(/\$/g, '\\$&')}\\b`).test(f.text)) continue;
        const real = refs.filter((r) => !(name === 'arguments' && r.scope) && !(m.evals && r.scope !== m.top) && !dared(f, r.node));
        if (!real.length) continue;
        const known = defines(name);
        if (known || known === null) continue;
        for (const r of real.slice(0, 50)) say('no-name', `${name} is not defined`, r.node.start, r.node.end, ERROR, { data: { name } });
    }
}

// typeof x, or `x in …`.
const looked = (f, n) => { const { parent: p } = f.m.parents.get(n); return p.type === 'UnaryExpression' && p.operator === 'typeof'; };

/** The names a script gives to all others: what it puts on the global object, and what it declares when it is no module. */
export function globalsOf(f) {
    const out = new Set();
    for (const m of f.text.matchAll(/\b(?:globalThis|window|self|global)\.([A-Za-z_$][\w$]*)\s*(?:=(?!=)|\|\|=|\?\?=)/g)) out.add(m[1]);
    for (const m of f.text.matchAll(/defineProperty\(\s*(?:globalThis|window|self)\s*,\s*['"]([A-Za-z_$][\w$]*)/g)) out.add(m[1]);
    for (const m of f.text.matchAll(/Object\.assign\(\s*(?:globalThis|window|self)\s*,\s*\{([^}]*)\}/g)) for (const n of m[1].matchAll(/([A-Za-z_$][\w$]*)\s*(?:[,:]|$)/g)) out.add(n[1]);
    if (!/^\s*(?:import|export)\b/m.test(f.text)) for (const m of f.text.matchAll(/^(?:var|let|const|class|(?:async\s+)?function\*?)\s+([A-Za-z_$][\w$]*)|^([A-Za-z_$][\w$]*)\s*=(?!=)/gm)) out.add(m[1] || m[2]);
    return out;
}

// ── What is not used ────────────────────────────────────────────────────────

function unused(f, passed, say) {
    const { m } = f, modern = m.imports.length + m.exports.length + m.stars.length > 0, given = new Set(m.exports.filter((e) => e.local && !e.node.source).map((e) => m.bindingOf(e.local)));
    const hint = (code, message, a, b, data = null) => say(code, message, a, b, HINT, { unused: true, data });
    for (const n of m.imports) {
        if (!n.specifiers.length) continue;
        const free = n.specifiers.filter((s) => { const b = m.bindingOf(s.local); return b && !b.refs.length && !passed.has(b.name); });
        if (free.length === n.specifiers.length) hint('unused-import', free.length === 1 ? `${free[0].local.name} is imported and not used` : 'Nothing of this import is used', n.start, n.end, { names: free.map((s) => s.local.name) });
        else for (const s of free) hint('unused-import', `${s.local.name} is imported and not used`, s.start, s.end, { names: [s.local.name] });
    }
    for (const s of m.scopes) {
        if (s.kind === 'module' && !modern) continue;
        for (const b of s.names.values()) {
            if (!/^(?:var|let|const|function|class)$/.test(b.kind) || b.name[0] === '_' || !b.name || given.has(b) || passed.has(b.name)) continue;
            // A function that only calls itself is not used either.
            if (b.refs.some((r) => r.read && !(b.kind === 'function' && inside(m, r.node, m.parents.get(b.decls[0]).parent)))) continue;
            const { parent: p, field } = m.parents.get(b.decls[0]);
            if (left(m, b.decls[0], p)) continue;
            const text = b.refs.some((r) => r.write) ? `${b.name} is given a value that nothing reads` : `${b.name} is not used`;
            if (p.type === 'FunctionDeclaration' || field === 'id' || p.type !== 'Program') hint('unused', text, b.decls[0].start, b.decls[0].end, { names: [b.name] });
        }
    }
}

// Whether a node is somewhere in another.
const inside = (m, n, outer) => { for (let at = m.parents.get(n); at && at.parent; at = m.parents.get(at.parent)) if (at.parent === outer) return true; return false; };

// What is there for its place: the variable of a loop, a part that a rest is without, one before another in a list.
function left(m, id, p) {
    for (let n = id, q = p; q; n = q, { parent: q } = m.parents.get(q) || {}) {
        if (q.type === 'ObjectPattern' && q.properties.some((x) => x.type === 'RestElement') && n.type !== 'RestElement') return true;
        if (q.type === 'ArrayPattern' && q.elements.indexOf(n) < q.elements.length - 1) return true;
        if (q.type === 'VariableDeclaration') { const { parent: loop, field } = m.parents.get(q); return field === 'left' && /^For/.test(loop.type); }
        if (/Function|Class/.test(q.type)) return false;
    }
    return false;
}
