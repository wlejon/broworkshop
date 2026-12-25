// types.js — what is known of a value from the text alone: what it was made from, what a function
// returns, what its callers give it, what a comment says. Where nothing tells, it is null, and nobody guesses.
//
//   const types = new Types(ws, world);
//   types.begin();                        // before each question: files may have changed
//   const t = types.of(f, node);          // of an expression
//   types.members(t)                      // Map name → { name, kind, type(), defs: [{ f, start, end }], id, ... }
//
// A type is { k, ... }: 'inst' name, args — what a class of the language, the page or bro makes; 'cls' name — such a class
// itself; 'host' path — a thing like Math or bro.app; 'method' w, on — one of their functions; 'class' and 'this' f, node — a class
// of a file and what it makes; 'fn', 'obj' f, node; 'ns' f — a module; 'mod' name — one of the runtime's; 'doc' props, f — as a
// comment describes it; 'sig' t, f — a function as a comment has it; 'union' list; 'nil' — null or undefined.

import { eachChild, isFunction } from '../parse.js';
import { commentBefore, parseDoc } from './jsdoc.js';
import { EVENTS, GIVES, HOLDS, TAGS } from './std.js';

const NIL = { k: 'nil' }, inst = (name, ...args) => ({ k: 'inst', name, args });
export const STRING = inst('String'), NUMBER = inst('Number'), BOOLEAN = inst('Boolean');
const PRIMITIVE = { string: STRING, String: STRING, number: NUMBER, Number: NUMBER, boolean: BOOLEAN, Boolean: BOOLEAN, bool: BOOLEAN, int: NUMBER, float: NUMBER, integer: NUMBER, bigint: inst('BigInt'), symbol: inst('Symbol'), undefined: NIL, null: NIL, void: NIL };
const NOTHING = new Set(['any', 'unknown', 'object', 'Object', 'never', 'Function', 'function', 'mixed', 'this']);
const MATHS = new Set(['-', '*', '/', '%', '**', '&', '|', '^', '<<', '>>', '>>>']);

const same = (a, b) => a === b || (a.k === b.k && a.name === b.name && a.node === b.node && a.path === b.path && a.f === b.f && a.w === b.w && a.props === b.props && (!a.args || !b.args || (a.args.length === b.args.length && a.args.every((x, i) => x === b.args[i] || (x && b.args[i] && same(x, b.args[i]))))));

/** One of several, without what is null or undefined; null where nothing is known. */
export function union(list) {
    const out = [];
    for (const t of list) for (const x of !t ? [] : t.k === 'union' ? t.list : [t]) if (x.k !== 'nil' && !out.some((y) => same(x, y)) && out.length < 8) out.push(x);
    // An empty list and one of something are the latter.
    const full = out.filter((x) => !(x.k === 'inst' && x.args.length && !x.args[0] && out.some((y) => y !== x && y.k === 'inst' && y.name === x.name && y.args[0])));
    return full.length > 1 ? { k: 'union', list: full } : full[0] || (list.some((t) => t && t.k === 'nil') ? NIL : null);
}

export const keyName = (p) => (p.computed ? (p.key.type === 'Literal' ? String(p.key.value) : '') : p.key.name ?? String(p.key.value));

export class Types {
    constructor(ws, world) { Object.assign(this, { ws, world, epoch: -1, busy: new Set(), cut: 0, left: 0, loads: 0 }); this.reset(); }

    reset() { this.memo = new Map(); this.kept = new Map(); this.epoch = this.ws.epoch; }

    begin(left = 8000, loads = 6) { if (this.epoch !== this.ws.epoch) this.reset(); this.left = left; this.loads = loads; this.busy.clear(); }

    // An answer that is kept, unless it was cut short: by a circle, or because it took too long.
    once(key, make) {
        const { memo, busy } = this;
        if (memo.has(key)) return memo.get(key);
        if (busy.has(key) || this.left < 0) { this.cut++; return null; }
        this.left--;
        const { cut } = this;
        busy.add(key);
        const r = make();
        busy.delete(key);
        if (r || cut === this.cut) memo.set(key, r);
        return r;
    }

    of(f, n) { return n ? this.once(n, () => this.value(f, n)) : null; }

    value(f, n) {
        switch (n.type) {
            case 'Literal': return n.regex ? inst('RegExp') : n.value === null ? NIL : typeof n.value === 'string' ? STRING : typeof n.value === 'number' ? (/n$/.test(n.raw) ? PRIMITIVE.bigint : NUMBER) : BOOLEAN;
            case 'TemplateLiteral': return STRING;
            case 'ArrayExpression': return { k: 'inst', name: 'Array', args: [n.elements.length ? union(n.elements.slice(0, 8).map((e) => (e && e.type === 'SpreadElement' ? this.each(this.of(f, e.argument)) : this.of(f, e)))) : this.filled(f, n, 'push')], f, node: n };
            case 'ObjectExpression': return { k: 'obj', f, node: n };
            case 'FunctionExpression': case 'ArrowFunctionExpression': case 'FunctionDeclaration': return { k: 'fn', f, node: n };
            case 'ClassExpression': case 'ClassDeclaration': return { k: 'class', f, node: n };
            case 'Identifier': { const b = f.m.bindingOf(n); return b ? this.binding(f, b) : n.name === 'undefined' ? NIL : this.global(n.name); }
            case 'ThisExpression': return this.self(f, n);
            case 'Super': { const t = this.self(f, n); return t && (t.k === 'this' || t.k === 'class') ? this.base(t.f, t.node, t.k === 'this') : null; }
            case 'NewExpression': return this.made(this.of(f, n.callee), f, n);
            case 'CallExpression': return this.called(f, n);
            case 'TaggedTemplateExpression': return this.returns(this.of(f, n.tag), f, { arguments: [] });
            case 'MemberExpression': return n.computed ? this.at(this.of(f, n.object), f, n.property) : this.member(this.of(f, n.object), n.property.name);
            case 'ChainExpression': return this.of(f, n.expression);
            case 'AwaitExpression': return this.awaited(this.of(f, n.argument));
            case 'AssignmentExpression': return n.operator === '=' ? this.of(f, n.right) : /^(?:\|\||&&|\?\?)=$/.test(n.operator) ? union([this.of(f, n.left), this.of(f, n.right)]) : n.operator === '+=' ? this.sum(this.of(f, n.left), this.of(f, n.right)) : NUMBER;
            case 'AssignmentPattern': return this.of(f, n.right);
            case 'ConditionalExpression': return union([this.of(f, n.consequent), this.of(f, n.alternate)]);
            case 'LogicalExpression': return n.operator === '&&' ? this.of(f, n.right) : union([this.of(f, n.left), this.of(f, n.right)]);
            case 'BinaryExpression': return n.operator === '+' ? this.sum(this.of(f, n.left), this.of(f, n.right)) : MATHS.has(n.operator) ? NUMBER : BOOLEAN;
            case 'UnaryExpression': return n.operator === '!' || n.operator === 'delete' ? BOOLEAN : n.operator === 'typeof' ? STRING : n.operator === 'void' ? NIL : NUMBER;
            case 'UpdateExpression': return NUMBER;
            case 'SequenceExpression': return this.of(f, n.expressions[n.expressions.length - 1]);
            case 'ImportExpression': { const g = n.source && n.source.type === 'Literal' && this.ws.from(f, String(n.source.value)); return inst('Promise', g ? { k: 'ns', f: g } : null); }
            default: return null;
        }
    }

    sum(a, b) { return a === STRING || b === STRING ? STRING : a === NUMBER && b === NUMBER ? NUMBER : null; }

    /** What a promise gives; anything else is itself. */
    awaited(t) { return !t ? null : t.k === 'union' ? union(t.list.map((x) => this.awaited(x))) : t.k === 'inst' && t.name === 'Promise' ? this.awaited(t.args[0]) : t; }

    /** What going through something gives, or [n] of it. */
    each(t, i = -1) {
        if (!t) return null;
        if (t.k === 'union') return union(t.list.map((x) => this.each(x, i)));
        if (t.k !== 'inst') return null;
        if (i >= 0 && t.list) return t.list[i] || null;
        if (i >= 0 && t.node && t.node.elements.length && !t.node.elements.slice(0, i + 1).some((e) => !e || e.type === 'SpreadElement')) return this.of(t.f, t.node.elements[i]);
        if (t.name === 'Map' && i < 0) return { k: 'inst', name: 'Array', args: [union(t.args)], list: t.args };
        if (t.name === 'Promise') return null;
        return t.args[0] || this.held(t.name);
    }

    held(name) { const what = HOLDS[name]; return !what ? null : PRIMITIVE[what] || inst(what); }

    at(t, f, property) {
        if (!t) return null;
        if (property.type === 'Literal' && typeof property.value === 'number') return this.each(t, property.value);
        if (property.type === 'Literal') return this.member(t, String(property.value));
        return t.k === 'inst' || t.k === 'union' ? this.each(t) : null;
    }

    // ── Names ───────────────────────────────────────────────────────────────

    binding(f, b) {
        return this.once(b, () => {
            if (b.kind === 'import') return this.exported(this.ws.imported(f, b));
            const list = b.decls.slice(0, 3).map((d) => this.placed(f, d));
            const told = list.find((t) => t && t.told);
            if (told) return told.told;
            // A parameter that its callers give something is that, whatever is put in it later.
            const writes = b.refs.filter((r) => r.write).slice(0, 6).map((r) => { const { parent: p } = f.m.parents.get(r.node); return p.type === 'AssignmentExpression' && p.left === r.node ? (/^(?:=|\|\|=|\?\?=)$/.test(p.operator) ? this.of(f, p.right) : p.operator === '+=' ? null : NUMBER) : p.type === 'UpdateExpression' ? NUMBER : this.placed(f, r.node); });
            return union([...list, ...writes]);
        });
    }

    exported(r) {
        if (!r || r.unknown) return null;
        if (r.builtin) return r.name && r.name !== 'default' ? this.member({ k: 'mod', name: r.builtin }, r.name) : { k: 'mod', name: r.builtin };
        return r.all ? { k: 'ns', f: r.f } : r.b ? this.binding(r.f, r.b) : this.of(r.f, r.node);
    }

    global(name) {
        const { world } = this;
        if (name === 'window' || name === 'globalThis' || name === 'self') return { k: 'host', path: '' };
        if (world.isClass(name)) return { k: 'cls', name };
        if (!world.has(name)) return null;
        const e = world.api.find(name);
        if (world.globals[name] === 'function' || (e && e.kind === 'function')) return { k: 'method', w: world.one(name, 0, e, null), on: null };
        return PRIMITIVE[world.globals[name]] || (world.shapes[name] || e ? { k: 'host', path: name } : null);
    }

    // What a name is by where it is declared: a pattern's parts are parts of the value.
    placed(f, p) {
        const at = f.m.parents.get(p);
        if (!at) return null;
        const { parent: q, field } = at;
        switch (q.type) {
            case 'FunctionDeclaration': case 'FunctionExpression': case 'ArrowFunctionExpression': if (field === 'id') return this.of(f, q); return this.param(f, q, q.params.indexOf(p));
            case 'ClassDeclaration': case 'ClassExpression': return this.of(f, q);
            case 'VariableDeclarator': {
                const said = p.type === 'Identifier' && this.said(f, q);
                if (said) return { k: 'told', told: said };
                const { parent: list } = f.m.parents.get(q), { parent: loop, field: as } = f.m.parents.get(list) || {};
                if (loop && as === 'left') return loop.type === 'ForInStatement' ? STRING : loop.await ? this.awaited(this.each(this.of(f, loop.right))) : this.each(this.of(f, loop.right));
                return this.of(f, q.init);
            }
            case 'AssignmentPattern': return field === 'left' ? union([this.placed(f, q), this.of(f, q.right)]) : null;
            case 'AssignmentExpression': return field === 'left' ? this.of(f, q.right) : null;
            case 'RestElement': { const { parent: o } = f.m.parents.get(q); return o.type === 'ObjectPattern' ? this.placed(f, o) : inst('Array', o.type === 'ArrayPattern' ? this.each(this.placed(f, o)) : null); }
            case 'ArrayPattern': return this.each(this.placed(f, q), q.elements.indexOf(p));
            case 'Property': { const { parent: o } = f.m.parents.get(q), name = keyName(q); return o.type === 'ObjectPattern' && name ? this.member(this.placed(f, o), name) : null; }
            case 'CatchClause': return inst('Error');
            case 'ForOfStatement': return this.each(this.of(f, q.right));
            default: return null;
        }
    }

    // The type that a comment before a declaration says.
    said(f, declarator) {
        const { parent: list } = f.m.parents.get(declarator);
        if (list.type !== 'VariableDeclaration' || list.declarations[0] !== declarator) return null;
        const c = this.comment(f, declarator);
        return c && c.includes('@type') ? this.told(parseDoc(c).type, f) : null;
    }

    /** The comment about a function, a class, a declaration or a member. */
    comment(f, n) {
        const { parents, ast } = f.m;
        let at = n;
        for (let p = parents.get(at); p && p.parent; p = parents.get(at)) {
            const q = p.parent;
            if (q.type === 'VariableDeclaration' ? q.declarations[0] === at : /^(?:VariableDeclarator|MethodDefinition|PropertyDefinition|Property|ExportNamedDeclaration|ExportDefaultDeclaration)$/.test(q.type) ? p.field !== 'id' : (q.type === 'AssignmentExpression' && p.field === 'right') || (q.type === 'ExpressionStatement' && at.type === 'AssignmentExpression')) at = q; else break;
            if (at.type === 'MethodDefinition' || at.type === 'PropertyDefinition' || at.type === 'Property') break;
        }
        return commentBefore(f.text, ast.comments, at.start);
    }

    doc(f, n) { const c = this.comment(f, n); return c && c[1] === '*' ? parseDoc(c) : null; }

    // ── Parameters ──────────────────────────────────────────────────────────

    param(f, fn, i) {
        const p = fn.params[i];
        if (!p) return null;
        return this.once(p.type === 'Identifier' ? `${f.key}:${p.start}` : p, () => {
            const d = this.doc(f, fn), name = p.type === 'AssignmentPattern' ? p.left.name : p.type === 'RestElement' ? p.argument.name : p.name;
            const own = d && (d.params.find((x) => x.name === name) || (!name && d.params.filter((x) => !x.name.includes('.'))[i]));
            if (own) {
                const parts = d.params.filter((x) => x.name.startsWith(`${own.name}.`) && !x.name.slice(own.name.length + 1).includes('.'));
                const t = parts.length ? { k: 'doc', props: parts.map((x) => ({ name: x.name.slice(own.name.length + 1), type: x.type, optional: x.optional, text: x.text })), f } : this.told(own.type, f);
                if (t) return t;
            }
            const rest = p.type === 'RestElement';
            // A default is what the callers do not give.
            const given = [p.type === 'AssignmentPattern' ? this.of(f, p.right) : null, this.byPlace(f, fn, i)];
            if (!given[1]) for (const [g, call] of this.callers(f, fn)) { if (call.arguments.slice(0, i + 1).some((a) => a.type === 'SpreadElement')) continue; given.push(rest ? union(call.arguments.slice(i).map((a) => this.of(g, a))) : this.of(g, call.arguments[i])); }
            const t = union(given);
            return rest ? inst('Array', t) : t && t.k === 'nil' ? null : t;
        });
    }

    // What a function is given that is itself given to another.
    byPlace(f, fn, i) {
        const { parent: q, field } = f.m.parents.get(fn);
        if (q.type === 'AssignmentExpression' && field === 'right' && q.left.type === 'MemberExpression' && /^on[a-z]+$/.test(q.left.property.name || '')) return i ? null : EVENTS[q.left.property.name.slice(2)] ? inst(EVENTS[q.left.property.name.slice(2)]) : null;
        if ((q.type !== 'CallExpression' && q.type !== 'NewExpression') || field !== 'arguments') return null;
        const n = q.arguments.indexOf(fn), c = this.of(f, q.callee);
        if (!c) return null;
        if (c.k === 'method' && c.w.name === 'addEventListener') { const type = q.arguments[0]; return i ? null : inst(type.type === 'Literal' && EVENTS[type.value] ? EVENTS[type.value] : 'Event'); }
        if (c.k === 'method' && c.on && c.on.k === 'inst') {
            let codes = null;
            for (let name = c.on.name; name && !codes; name = this.world.base(name)) codes = GIVES[name] && GIVES[name][c.w.name];
            if (codes) {
                switch (codes[i]) {
                    case 'T': case 'K': return c.on.args[0] || (c.on.name === 'Promise' ? null : this.held(c.on.name));
                    case 'V': return c.on.args[1] || null;
                    case 'N': return NUMBER;
                    case 'S': return c.on;
                    case 'E': return inst('Error');
                    case 'B': return q.arguments[1] ? this.of(f, q.arguments[1]) : c.on.args[0];
                    default: return null;
                }
            }
        }
        const said = c.k === 'method' && c.w.entry && c.w.entry.params ? parseDoc(c.w.entry.comment).params.filter((x) => !x.name.includes('.'))[n] : c.k === 'fn' ? (this.doc(c.f, c.node) || { params: [] }).params.filter((x) => !x.name.includes('.'))[n] : null;
        const as = said && said.type && (said.type.t === 'union' ? said.type.list.find((x) => x.t === 'fn') : said.type);
        if (as && as.t === 'fn') return as.params[i] ? this.told(as.params[i].type, c.k === 'fn' ? c.f : null) : null;
        // What the function that takes it calls it with.
        if (c.k !== 'fn' || !c.node.params[n] || c.node.params[n].type !== 'Identifier') return null;
        const b = c.f.m.bindingOf(c.node.params[n]);
        return !b ? null : union(b.refs.slice(0, 8).map((r) => { const { parent: call, field: as_ } = c.f.m.parents.get(r.node); return call.type === 'CallExpression' && as_ === 'callee' && call.arguments[i] ? this.of(c.f, call.arguments[i]) : null; }));
    }

    /** The calls of a file by the name of what is called. */
    calls(f) {
        const { m } = f;
        if (!m.calls) {
            m.calls = new Map();
            const visit = (n) => {
                if (n.type === 'CallExpression' || n.type === 'NewExpression') { const c = n.callee, name = c.type === 'Identifier' ? c.name : c.type === 'MemberExpression' && !c.computed ? c.property.name : ''; if (name) if (m.calls.has(name)) m.calls.get(name).push(n); else m.calls.set(name, [n]); }
                eachChild(n, visit);
            };
            visit(m.ast);
        }
        return m.calls;
    }

    /** Who calls a function: [[file, call]], a few of them. */
    callers(f, fn, most = 6) {
        const { parent: q, field } = f.m.parents.get(fn), out = [];
        const sites = (b) => {
            const from = (g, x) => { for (const r of x.refs) { const { parent: call, field: as } = g.m.parents.get(r.node); if (as === 'callee' && (call.type === 'CallExpression' || call.type === 'NewExpression') && out.length < most) out.push([g, call]); } };
            from(f, b);
            if (out.length >= 3 || b.scope !== f.m.top || !f.m.exports.some((e) => e.local && !e.node.source && f.m.bindingOf(e.local) === b)) return;
            for (const g of this.ws.usersOf(f)) {
                if (out.length >= most) return;
                if (!g.text.includes(b.name)) continue;
                if (!g.m_ && --this.loads < 0) { this.cut++; return; }
                for (const x of g.m.top.names.values()) if (x.kind === 'import') { const r = this.ws.imported(g, x); if (r && r.b === b) from(g, x); else if (r && r.all) for (const s of x.refs) { const { parent: e } = g.m.parents.get(s.node), up = g.m.parents.get(e); if (e.type === 'MemberExpression' && e.property.name === b.name && up.field === 'callee' && this.ws.exported(r.f, b.name)?.b === b) out.push([g, up.parent]); } }
            }
        };
        if (fn.type === 'FunctionDeclaration' && fn.id) sites(f.m.bindingOf(fn.id));
        else if (q.type === 'VariableDeclarator' && field === 'init' && q.id.type === 'Identifier') sites(f.m.bindingOf(q.id));
        else if (q.type === 'MethodDefinition' && keyName(q) === 'constructor') {
            const { parent: c } = f.m.parents.get(q), at = f.m.parents.get(c).parent, id = c.id || (at.type === 'VariableDeclarator' ? at.id : null), b = id && f.m.bindingOf(id);
            if (b) sites(b);
        } else if (((q.type === 'MethodDefinition' && q.kind === 'method') || (q.type === 'Property' && field === 'value')) && !q.computed) {
            const name = keyName(q), { parent: c } = f.m.parents.get(q);
            for (const call of this.calls(f).get(name) || []) {
                if (out.length >= most) break;
                if (call.callee.type !== 'MemberExpression') continue;
                const o = this.of(f, call.callee.object);
                if (o && this.owns(o, c, name)) out.push([f, call]);
            }
        }
        return out;
    }

    // Whether a type is of a class or an object, so that its member of a name is the one there.
    owns(t, node, name) { return t.k === 'union' ? t.list.some((x) => this.owns(x, node, name)) : (t.k === 'this' || t.k === 'class' || t.k === 'obj') && (t.node === node || (this.find(t, name)?.defs || []).some((d) => d.start >= node.start && d.end <= node.end)); }

    // ── Calls ───────────────────────────────────────────────────────────────

    called(f, n) {
        const c = n.callee, a = n.arguments[0];
        if (c.type === 'Identifier' && c.name === 'require' && !f.m.bindingOf(c) && a && a.type === 'Literal') { const r = this.ws.resolve(f, String(a.value)); return r.builtin ? { k: 'mod', name: r.builtin } : null; }
        return this.returns(this.of(f, c), f, n);
    }

    returns(t, f, n) {
        if (!t) return null;
        switch (t.k) {
            case 'union': return union(t.list.map((x) => this.returns(x, f, n)));
            case 'fn': return this.result(t.f, t.node);
            case 'sig': return this.told(t.t.returns, t.f);
            case 'method': return this.told(t.w.doc, null, t.w.entry && !t.w.std ? null : { on: t.on, f, n });
            default: return null;
        }
    }

    /** What a function of a file gives back. */
    result(f, fn) {
        // Its body may be an expression, which is asked for by itself.
        return this.once(fn.params, () => {
            const d = this.doc(f, fn), said = d && d.returns && this.told(d.returns.type, f);
            if (said) return said;
            const out = [], yields = [];
            if (fn.expression) out.push(this.of(f, fn.body));
            else {
                const visit = (n) => {
                    if (isFunction(n) || n.type === 'ClassDeclaration' || n.type === 'ClassExpression') return;
                    if (n.type === 'ReturnStatement') out.push(n.argument ? this.of(f, n.argument) : NIL); else if (n.type === 'YieldExpression') yields.push(n.delegate ? this.each(this.of(f, n.argument)) : this.of(f, n.argument));
                    eachChild(n, visit);
                };
                visit(fn.body);
            }
            if (fn.generator) return inst('Iterator', union(yields));
            const t = out.length ? union(out) : NIL;
            return fn.async ? inst('Promise', this.awaited(t)) : t;
        });
    }

    /** What `new` makes of it. */
    made(t, f, n) {
        if (!t) return null;
        if (t.k === 'class') return { k: 'this', f: t.f, node: t.node };
        if (t.k === 'union') return union(t.list.map((x) => this.made(x, f, n)));
        if (t.k !== 'cls') return null;
        const from = n.arguments[0] && (t.name === 'Map' || t.name === 'Set' || t.name === 'WeakRef') ? this.of(f, n.arguments[0]) : null;
        if (t.name === 'Map') { const e = this.each(from), filled = from ? null : this.filled(f, n, 'set'); return inst('Map', ...(filled || [this.each(e, 0), this.each(e, 1)])); }
        if (t.name === 'Set') return inst('Set', from ? this.each(from) : this.filled(f, n, 'add'));
        if (t.name === 'WeakRef') return inst('WeakRef', from);
        if (t.name === 'Array') return inst('Array', this.filled(f, n, 'push'));
        return inst(t.name);
    }

    // What is put into a list, a set or a map that begins empty: by the calls on the name it has.
    filled(f, n, how) {
        const { parent: q, field } = f.m.parents.get(n) || {};
        if (!q) return null;
        const uses = [], calls = this.calls(f).get(how) || [];
        if (q.type === 'VariableDeclarator' && q.id.type === 'Identifier') {
            const b = f.m.bindingOf(q.id);
            for (const c of calls) if (c.callee.type === 'MemberExpression' && c.callee.object.type === 'Identifier' && f.m.bindingOf(c.callee.object) === b) uses.push(c);
        } else {
            const name = field === 'value' && !q.computed && q.key ? keyName(q) : q.type === 'AssignmentExpression' && field === 'right' && q.left.type === 'MemberExpression' && !q.left.computed ? q.left.property.name : '';
            if (name) for (const c of calls) if (c.callee.type === 'MemberExpression' && c.callee.object.type === 'MemberExpression' && c.callee.object.property.name === name) uses.push(c);
        }
        const arg = (i) => union(uses.slice(0, 4).map((c) => (c.arguments[i] && c.arguments[i].type !== 'SpreadElement' ? this.of(f, c.arguments[i]) : null)));
        return how === 'set' ? [arg(0), arg(1)] : arg(0);
    }

    // ── What comments say ───────────────────────────────────────────────────

    /** A type as it is written, in a file's comment, in the docs (`f` null), or in std.js, whose letters `env` gives. */
    told(t, f, env = null) {
        if (!t) return null;
        switch (t.t) {
            case 'union': return union(t.list.map((x) => this.told(x, f, env)));
            case 'array': return inst('Array', this.told(t.of, f, env));
            case 'tuple': { const list = t.list.map((x) => this.told(x, f, env)); return { k: 'inst', name: 'Array', args: [union(list)], list }; }
            case 'object': return { k: 'doc', props: t.props, f };
            case 'fn': return { k: 'sig', t, f };
            case 'literal': return /^['"`]/.test(t.value) ? STRING : NUMBER;
            case 'typeof': return t.of.t === 'name' ? this.named(t.of.name, f) : null;
            case 'import': { const g = f && this.ws.from(f, t.from), r = g && t.name && this.ws.exported(g, t.name); return this.instance(this.exported(r)); }
            case 'name': {
                if (env && t.name.length === 1) return this.letter(t.name, env);
                if (t.name in PRIMITIVE) return PRIMITIVE[t.name];
                if (NOTHING.has(t.name)) return null;
                const args = t.args.map((x) => this.told(x, f, env));
                if (t.name === 'Record') return null;
                if (/^(?:Iterable|IterableIterator|AsyncIterable|Generator|AsyncGenerator|ArrayLike|ReadonlyArray)$/.test(t.name)) return inst(t.name === 'ReadonlyArray' || t.name === 'ArrayLike' ? 'Array' : 'Iterator', args[0]);
                const def = f && this.typedef(f, t.name);
                if (def) return def.props.length ? { k: 'doc', props: def.props, f } : this.told(def.type, f);
                const own = f && this.instance(this.named(t.name, f));
                if (own) return own;
                const api = this.world.api.typedefs.get(t.name);
                if (api && !this.world.isClass(t.name)) return api.props.length ? { k: 'doc', props: api.props, f: null } : this.told(api.type, null);
                return this.world.isClass(t.name) ? { k: 'inst', name: t.name, args } : null;
            }
            default: return null;
        }
    }

    // What a class makes, told by the class.
    instance(t) { return !t ? null : t.k === 'class' ? { k: 'this', f: t.f, node: t.node } : t.k === 'cls' ? inst(t.name) : null; }

    named(name, f) { const [first, ...rest] = name.split('.'), b = f && f.m.top.names.get(first); let t = b ? this.binding(f, b) : this.global(first); for (const part of rest) t = this.member(t, part); return t; }

    typedef(f, name) {
        const { m } = f;
        if (!m.typedefs) { m.typedefs = new Map(); for (const c of m.ast.comments) if (c.block) { const text = f.text.slice(c.start, c.end); if (/@(?:typedef|callback)/.test(text)) for (const t of parseDoc(text).typedefs) m.typedefs.set(t.name, t); } }
        return m.typedefs.get(name) || null;
    }

    letter(name, { on, f, n }) {
        const arg = (i) => (n.arguments[i] ? this.of(f, n.arguments[i]) : null), held = (i = 0) => (on && on.k === 'inst' ? on.args[i] || (i ? null : this.held(on.name)) : null);
        const result = () => { const t = arg(0); return t ? this.returns(t, f, { arguments: [] }) : null; };
        switch (name) {
            case 'T': case 'K': return held();
            case 'V': return held(on && on.name === 'Map' ? 1 : 0);
            case 'R': return result();
            case 'E': { const t = result(); return this.each(t) || t; }
            case 'A': return arg(0);
            case 'B': return n.arguments[1] ? arg(1) : held();
            case 'P': return inst('Promise', union([this.awaited(result()), n.arguments[1] ? this.awaited(this.returns(arg(1), f, { arguments: [] })) : null]));
            case 'Q': return inst('Promise', this.awaited(arg(0)));
            case 'F': return inst('Array', n.arguments[1] ? this.returns(arg(1), f, { arguments: [] }) : this.each(arg(0)));
            case 'L': { const t = arg(0), node = t && t.node && t.node.type === 'ArrayExpression' ? t.node : null, list = node && !node.elements.some((e) => !e || e.type === 'SpreadElement') ? node.elements.map((e) => this.awaited(this.of(t.f, e))) : null, one = this.awaited(this.each(t)); return inst('Promise', { k: 'inst', name: 'Array', args: [one], ...(list ? { list } : {}) }); }
            case 'X': { const a = n.arguments[0]; return inst(a && a.type === 'Literal' && TAGS[a.value] ? `HTML${TAGS[a.value]}Element` : 'HTMLElement'); }
            default: return null;
        }
    }

    // ── Members ─────────────────────────────────────────────────────────────

    /** What `this` is at a place. */
    self(f, n) {
        const { parents } = f.m;
        for (let at = parents.get(n), child = n; at && at.parent; child = at.parent, at = parents.get(at.parent)) {
            const p = at.parent;
            if (p.type === 'PropertyDefinition' || p.type === 'StaticBlock') return { k: p.static || p.type === 'StaticBlock' ? 'class' : 'this', f, node: parents.get(p).parent };
            if (p.type !== 'FunctionExpression' && p.type !== 'FunctionDeclaration') continue;
            if (child === p.id) continue;
            const { parent: q } = parents.get(p);
            if (q.type === 'MethodDefinition') return { k: q.static ? 'class' : 'this', f, node: parents.get(q).parent };
            if (q.type === 'Property' && parents.get(q).parent.type === 'ObjectExpression') return this.of(f, parents.get(q).parent);
            if (q.type === 'AssignmentExpression' && q.left.type === 'MemberExpression') { const o = q.left.object; return o.type === 'MemberExpression' && o.property.name === 'prototype' ? this.instance(this.of(f, o.object)) : this.of(f, o); }
            return null;
        }
        return null;
    }

    // What a class is made from, as the class or what it makes.
    base(f, node, instance) { const t = this.of(f, node.superClass); return !t ? null : instance ? this.instance(t) : t.k === 'class' || t.k === 'cls' ? t : null; }

    member(t, name) { const p = t && name ? this.find(t, name) : null; return p ? p.type() : null; }

    /** One member of a type, or null. */
    find(t, name) {
        if (t.k === 'union') { const all = t.list.map((x) => this.find(x, name)).filter(Boolean); return all.length > 1 ? { ...all[0], all, type: () => union(all.map((p) => p.type())), defs: all.flatMap((p) => p.defs) } : all[0] || null; }
        if (t.k === 'ns') { const r = this.ws.exported(t.f, name); return r && !r.unknown ? this.ofExport(name, r) : null; }
        const { world } = this, map = t.k === 'inst' ? world.members(t.name) : t.k === 'cls' ? world.statics(t.name) : t.k === 'host' && t.path ? world.statics(t.path) : t.k === 'mod' ? world.module(t.name) : null;
        if (!map) return this.members(t).get(name) || null;
        const w = map.get(name);
        return w ? this.foreign(name, w, t) : null;
    }

    ofExport(name, r) {
        const type = () => this.exported(r), at = r.b ? r.b.decls[0] : r.all ? { start: 0, end: 0 } : r.at || r.node;
        return { name, kind: r.b && /^(?:function|class)$/.test(r.b.kind) ? r.b.kind : r.all ? 'module' : 'variable', type, defs: r.f ? [{ f: r.f, start: at.start, end: r.b ? at.end : at.start }] : [], id: r.f ? `${r.f.key}:${at.start}` : '', r };
    }

    members(t) {
        if (!t) return new Map();
        switch (t.k) {
            case 'inst': return this.outside(this.world.members(t.name), t);
            case 'cls': return this.outside(this.world.statics(t.name), t);
            case 'host': return t.path ? this.outside(this.world.statics(t.path), t) : this.everything();
            case 'mod': return this.outside(this.world.module(t.name), t);
            case 'union': { const out = new Map(); for (const x of t.list) for (const [name] of this.members(x)) if (!out.has(name)) out.set(name, this.find(t, name)); return out; }
            case 'ns': { const out = new Map(); for (const [name] of this.ws.allExports(t.f)) { const p = this.find(t, name); if (p) out.set(name, p); } return out; }
            case 'doc': return new Map(t.props.map((p) => [p.name, { name: p.name, kind: p.type && p.type.t === 'fn' ? 'method' : 'property', type: () => this.told(p.type, t.f), defs: [], id: '', text: p.text || '', said: p }]));
            case 'obj': return this.object(t);
            case 'class': return this.inherited(t, 'statics');
            case 'this': return this.inherited(t, 'members');
            case 'fn': return this.kept.get(t.node) || this.keep(t.node, this.extras(t.f, t.node, new Map()));
            default: return new Map();
        }
    }

    keep(key, map) { this.kept.set(key, map); return map; }

    everything() { const { world } = this, out = new Map(); for (const name of Object.keys(world.globals)) out.set(name, { name, kind: world.isClass(name) ? 'class' : world.globals[name] === 'function' ? 'function' : 'variable', type: () => this.global(name), defs: [], id: name, w: null }); return out; }

    // Members of what no file of the folder makes.
    outside(map, on) { const out = new Map(); for (const [name, w] of map) out.set(name, this.foreign(name, w, on)); return out; }
    foreign(name, w, on) { return { name, kind: w.kind, defs: w.entry && w.entry.file ? [{ path: w.entry.file, start: w.entry.start }] : [], id: w.path || `${w.of}#${name}`, w, type: () => this.asMember(w, on) }; }

    asMember(w, on) {
        if (w.kind === 'class') return { k: 'cls', name: w.name };
        if (w.kind === 'method') return { k: 'method', w, on };
        const t = this.told(w.doc, null, w.doc && w.doc.t === 'name' && w.doc.name.length === 1 ? { on, f: null, n: { arguments: [] } } : null);
        return t || (w.path && (this.world.shapes[w.path] || (w.entry && w.entry.members.size)) ? { k: 'host', path: w.path } : null);
    }

    object({ f, node }) {
        const there = this.kept.get(node);
        if (there) return there;
        const out = this.keep(node, new Map());
        for (const p of node.properties) {
            if (p.type === 'SpreadElement') { const t = this.of(f, p.argument); if (t && t.node !== node) for (const [name, m] of this.members(t)) if (t.k !== 'inst') out.set(name, m); continue; }
            if (p.type !== 'Property') continue;
            const name = keyName(p);
            if (!name) continue;
            const fn = isFunction(p.value), value = p.value.type === 'AssignmentPattern' ? p.value.left : p.value;
            // A getter and a setter are one.
            if (p.kind === 'set' && out.has(name)) continue;
            out.set(name, this.own(f, name, p.key, fn && p.kind === 'init' ? 'method' : 'property', () => (p.kind === 'get' ? this.result(f, p.value) : p.kind === 'set' ? null : this.of(f, value)), p));
        }
        return this.extras(f, node, out);
    }

    own(f, name, key, kind, type, at) { return { name, kind, type, defs: [{ f, start: key.start, end: key.end }], id: `${f.key}:${key.start}`, f, at }; }

    // What is put on something after it was made: x.a = ...
    extras(f, node, out) {
        const { parents } = f.m, at = parents.get(node), id = node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration' ? node.id : at && at.parent.type === 'VariableDeclarator' && at.field === 'init' ? at.parent.id : null, b = id && id.type === 'Identifier' && f.m.bindingOf(id);
        if (b) for (const r of b.refs) {
            const { parent: e, field } = parents.get(r.node), up = e.type === 'MemberExpression' && field === 'object' && !e.computed ? parents.get(e) : null;
            if (up && up.parent.type === 'AssignmentExpression' && up.field === 'left' && up.parent.operator === '=' && !out.has(e.property.name)) out.set(e.property.name, this.own(f, e.property.name, e.property, isFunction(up.parent.right) ? 'method' : 'property', () => this.of(f, up.parent.right), up.parent));
        }
        return out;
    }

    inherited(t, which) {
        const own = this.klass(t.f, t.node)[which], b = this.base(t.f, t.node, which === 'members');
        if (!b || b.node === t.node) return own;
        const key = `${t.f.key}:${t.node.start}:${which}`;
        return this.kept.get(key) || this.keep(key, new Map([...this.members(b), ...own]));
    }

    /** What a class of a file says of itself: { members, statics }. */
    klass(f, node) {
        const there = this.kept.get(node);
        if (there) return there;
        const c = { members: new Map(), statics: new Map() }, later = [];
        this.kept.set(node, c);
        for (const e of node.body) {
            if (!e.key) continue;
            const name = keyName(e), map = e.static ? c.statics : c.members, had = map.get(name);
            if (!name || name === 'constructor') continue;
            if (e.type === 'PropertyDefinition') {
                const said = () => { const d = this.doc(f, e); return d && d.type ? this.told(d.type, f) : null; };
                map.set(name, this.own(f, name, e.key, e.value && isFunction(e.value) ? 'method' : 'property', () => said() || (e.value ? union([this.of(f, e.value), ...this.puts(f, node, name)]) : union(this.puts(f, node, name))), e));
            } else if (e.kind === 'method') map.set(name, this.own(f, name, e.key, 'method', () => this.of(f, e.value), e));
            else if (had && e.kind === 'set') had.defs.push({ f, start: e.key.start, end: e.key.end });
            else map.set(name, { ...this.own(f, name, e.key, 'property', () => (e.kind === 'get' ? this.result(f, e.value) : null), e), defs: [{ f, start: e.key.start, end: e.key.end }, ...(had ? had.defs : [])] });
        }
        const puts = new Map(), put = (name, key, value, isStatic, at) => {
            const map = isStatic ? c.statics : c.members;
            if (!isStatic) { if (!puts.has(name)) puts.set(name, []); if (value) puts.get(name).push(value); }
            if (map.has(name)) return;
            map.set(name, this.own(f, name, key, value && isFunction(value) ? 'method' : 'property', () => {
                const text = at && commentBefore(f.text, f.m.ast.comments, at.start), d = text && text.includes('@type') ? parseDoc(text) : null;
                return (d && d.type && this.told(d.type, f)) || (isStatic ? this.of(f, value) : union(this.puts(f, node, name)));
            }, at || key));
        };
        c.puts = puts;
        const visit = (n, isStatic) => {
            if (n.type === 'ClassExpression' || n.type === 'ClassDeclaration' || n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression') return;
            if (n.type === 'AssignmentExpression') { const targets = n.left.type === 'MemberExpression' ? [[n.left, n.right]] : n.left.type === 'ArrayPattern' ? n.left.elements.map((e) => [e, null]) : []; for (const [l, value] of targets) if (l && l.type === 'MemberExpression' && l.object.type === 'ThisExpression' && !l.computed) put(l.property.name, l.property, n.operator === '=' || n.operator.length === 3 ? value : null, isStatic, f.m.parents.get(n).parent.type === 'ExpressionStatement' ? f.m.parents.get(n).parent : null); }
            if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && n.callee.object.name === 'Object' && n.callee.property.name === 'assign' && n.arguments[0] && n.arguments[0].type === 'ThisExpression') for (const a of n.arguments.slice(1)) {
                if (a.type === 'ObjectExpression') { for (const p of a.properties) if (p.type === 'Property' && !p.computed) put(keyName(p), p.key, p.value, isStatic, null); else if (p.type === 'SpreadElement') later.push(p.argument); } else later.push(a);
            }
            eachChild(n, (x) => visit(x, isStatic));
        };
        for (const e of node.body) if (e.type === 'StaticBlock') for (const s of e.body) visit(s, true); else if (e.value) { if (isFunction(e.value) && e.value.type !== 'ArrowFunctionExpression') { for (const p of e.value.params) visit(p, !!e.static); visit(e.value.body, !!e.static); } else visit(e.value, !!e.static); }
        for (const a of later) { const t = this.of(f, a); if (t && t.k !== 'inst') for (const [name, m] of this.members(t)) if (!c.members.has(name)) c.members.set(name, m); }
        if (node.type === 'ClassDeclaration') this.extras(f, node, c.statics);
        for (const map of [c.members, c.statics]) for (const m of map.values()) if (m.f === f && m.at && m.at.start >= node.start && m.at.end <= node.end && !m.owner) { m.owner = node; m.isStatic = map === c.statics; }
        return c;
    }

    puts(f, node, name) { return (this.klass(f, node).puts?.get(name) || []).slice(0, 6).map((v) => this.of(f, v)); }

    /** What is the member that a name after a dot, or a key, is of: a member of types.members(), or { unknown: true }. */
    memberAt(f, id) {
        const { parent: p, field } = f.m.parents.get(id) || {};
        if (!p) return null;
        if (p.type === 'MemberExpression' && field === 'property' && !p.computed) { const t = this.of(f, p.object); return t && t.k !== 'nil' ? this.find(t, id.name) || { unknown: true, on: t } : { unknown: true }; }
        if (p.type === 'Property' && (field === 'key' || p.shorthand) && !p.computed) {
            const { parent: o } = f.m.parents.get(p);
            const t = o.type === 'ObjectPattern' ? this.placed(f, o) : this.expected(f, o) || { k: 'obj', f, node: o };
            return t ? this.find(t, id.name) || (o.type === 'ObjectExpression' ? this.find({ k: 'obj', f, node: o }, id.name) : null) || { unknown: true, on: t } : { unknown: true };
        }
        if ((p.type === 'MethodDefinition' || p.type === 'PropertyDefinition') && field === 'key' && !p.computed) return this.find({ k: p.static ? 'class' : 'this', f, node: f.m.parents.get(p).parent }, id.name);
        return null;
    }

    /** What an object that is given to a function is to be, as the function's comment has it: a type, or null. */
    expected(f, node) {
        const { parent: q, field } = f.m.parents.get(node) || {};
        if (!q || field !== 'arguments') return null;
        const i = q.arguments.indexOf(node), p = this.takes(this.of(f, q.callee), i);
        return p && p.k === 'union' ? p.list.find((x) => x.k === 'doc') || null : p && p.k === 'doc' ? p : null;
    }

    /** What a function takes as its i-th argument, as its comment or its pattern says. */
    takes(t, i) {
        if (!t) return null;
        const from = (d, f, name) => {
            const own = d && (d.params.find((x) => x.name === name) || d.params.filter((x) => !x.name.includes('.'))[i]);
            if (!own) return null;
            const parts = d.params.filter((x) => x.name.startsWith(`${own.name}.`) && !x.name.slice(own.name.length + 1).includes('.'));
            return parts.length ? { k: 'doc', props: parts.map((x) => ({ name: x.name.slice(own.name.length + 1), type: x.type, optional: x.optional, text: x.text })), f } : this.told(own.type, f);
        };
        if (t.k === 'method' && t.w.entry && t.w.entry.params) return from(parseDoc(t.w.entry.comment), null, (t.w.entry.params[i] || '').replace(/^\.\.\.|\s*=.*$/g, ''));
        if (t.k === 'cls') { const e = this.world.api.classes.get(t.name); return e && e.made ? from(parseDoc(e.made), null, ((e.params || [])[i] || '').replace(/\s*=.*$/, '')) : null; }
        const fn = t.k === 'fn' ? t.node : t.k === 'class' ? (t.node.body.find((e) => e.type === 'MethodDefinition' && keyName(e) === 'constructor') || {}).value : null;
        if (!fn || !fn.params[i]) return null;
        const p = fn.params[i].type === 'AssignmentPattern' ? fn.params[i].left : fn.params[i], said = from(this.doc(t.f, fn), t.f, p.name);
        if (said) return said;
        // { how = 'fast', url } in the function itself says as much.
        if (p.type !== 'ObjectPattern') return null;
        return { k: 'doc', f: t.f, props: p.properties.filter((x) => x.type === 'Property' && !x.computed).map((x) => ({ name: keyName(x), type: null, optional: x.value.type === 'AssignmentPattern', text: '', at: { f: t.f, start: x.key.start, end: x.key.end } })) };
    }
}
