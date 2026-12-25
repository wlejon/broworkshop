// describe.js — what is said of a name: how it is called or what it holds, and its comment. And of the
// call that is being written: its parameters, and which one is next.
//
//   hover(ctx, f, pos)          // { text: Markdown, start, end } or null
//   signature(ctx, f, pos)      // { label, params: [{ from, to, text }], active, text } or null

import { eachChild, isFunction, walk } from '../parse.js';
import { definitions, symbolAt } from './find.js';
import { commentBefore, parseDoc, typeText } from './jsdoc.js';
import { keyName } from './types.js';
import { markdown, World } from './world.js';
import { nameOf } from './workspace.js';

const LOWER = { String: 'string', Number: 'number', Boolean: 'boolean', BigInt: 'bigint', Symbol: 'symbol' };

/** A type in a few words; '' where nothing is known. */
export function typeLabel(types, t, deep = 0) {
    if (!t) return '';
    switch (t.k) {
        case 'nil': return 'undefined';
        case 'union': return [...new Set(t.list.map((x) => typeLabel(types, x, deep + 1)).filter(Boolean))].slice(0, 5).join(' | ');
        case 'inst': {
            if (LOWER[t.name]) return LOWER[t.name];
            const args = deep > 3 ? [] : t.args.map((a) => typeLabel(types, a, deep + 1));
            if (t.name === 'Array') return args[0] ? (/[ |>]/.test(args[0]) ? `(${args[0]})[]` : `${args[0]}[]`) : 'Array';
            return args.some(Boolean) ? `${t.name}<${args.map((a) => a || 'any').join(', ')}>` : t.name;
        }
        case 'cls': case 'class': return `class ${t.name || className(t)}`;
        case 'this': return className(t);
        case 'host': return t.path || 'window';
        case 'mod': return `module '${t.name}'`;
        case 'ns': return `module '${nameOf(t.f.path)}'`;
        case 'doc': case 'obj': {
            const names = [...types.members(t).keys()];
            if (!names.length) return 'object';
            const most = deep > 2 ? 3 : 8;
            return `{ ${names.slice(0, most).join(', ')}${names.length > most ? ', …' : ''} }`;
        }
        case 'fn': { if (deep) return 'function'; const { params, async } = t.node; return `${async ? 'async ' : ''}(${params.map((p) => short(t.f, p)).join(', ')}) => ${typeLabel(types, types.result(t.f, t.node), 2) || 'any'}`; }
        case 'method': case 'sig': return 'function';
        default: return '';
    }
}

const className = (t) => (t.node.id ? t.node.id.name : (() => { const { parent: p } = t.f.m.parents.get(t.node) || {}; return p && p.type === 'VariableDeclarator' && p.id.name ? p.id.name : 'class'; })());

// A parameter as it stands, on one line and not for ever.
const short = (f, p) => { const text = f.text.slice(p.start, p.end).replace(/\s+/g, ' '); return text.length > 160 ? `${text.slice(0, 158)} …` : text; };

/** Something of a file that can be called, in the form of the entries of api.js. */
function entryOf(types, f, node, name) {
    const isClass = node.type === 'ClassDeclaration' || node.type === 'ClassExpression';
    let fn = node;
    for (let c = node, at = f; isClass; ) {
        const own = c.body.find((e) => e.type === 'MethodDefinition' && keyName(e) === 'constructor');
        fn = own ? own.value : null;
        const b = own ? null : types.base(at, c, false);
        if (!b || b.k !== 'class' || b.node === c) { if (own) f = at; break; }
        ({ f: at, node: c } = b);
    }
    const comment = types.comment(isClass ? f : f, isClass && fn ? fn : node) || '';
    return { name, kind: isClass ? 'class' : 'function', params: fn ? fn.params.map((p) => short(f, p)) : [], comment: comment || (isClass ? types.comment(f, node) || '' : ''), made: '', fn };
}

const signed = (types, f, node, name) => { const e = entryOf(types, f, node, name), text = World.signature(e), d = parseDoc(e.comment); if (e.kind === 'class' || (d.returns && d.returns.type)) return text; const r = typeLabel(types, types.result(f, node), 1); return r && !/^(?:Promise<)?undefined>?$/.test(r) ? `${text}: ${r}` : text; };

const block = (code, text = '', more = '') => ['```js\n' + code + '\n```', text, more].filter(Boolean).join('\n\n');

/** The Markdown about a binding of a file. */
export function aboutBinding(types, f, b, { short: brief = false } = {}) {
    const [d] = b.decls, { parent: p } = f.m.parents.get(d), doc = markdown(types.comment(f, p.type === 'VariableDeclarator' || /Function|Class/.test(p.type) ? p : d) || '', { short: brief });
    if (p.type === 'FunctionDeclaration' && p.id === d) return block(`${p.async ? 'async ' : ''}function${p.generator ? '*' : ''} ${signed(types, f, p, b.name)}`, doc);
    if (p.type === 'ClassDeclaration') return block(`class ${signed(types, f, p, b.name)}`, doc || markdown(types.comment(f, p) || '', { short: brief }));
    if (p.type === 'VariableDeclarator' && p.init && isFunction(p.init) && p.id === d) return block(`${b.kind} ${p.init.async ? 'async ' : ''}${signed(types, f, p.init, b.name)}`, doc);
    const label = typeLabel(types, types.binding(f, b)), plain = p.type === 'VariableDeclarator' && p.id === d && b.kind === 'const' && p.init && p.init.type === 'Literal' && !p.init.regex ? ` = ${f.text.slice(p.init.start, p.init.end).slice(0, 80)}` : '';
    const word = b.kind === 'param' ? '(parameter) ' : b.kind === 'catch' ? '(error) ' : b.kind === 'self' ? '' : b.kind === 'import' ? 'import ' : `${b.kind} `;
    let said = b.kind === 'param' ? paramText(types, f, d) : doc;
    if (!label && !plain && !said && b.kind === 'param') said = '';
    return block(`${word}${b.name}${label ? `: ${label}` : ''}${plain}`, said);
}

// What the comment of its function says of a parameter, or of a part of one that is taken apart.
function paramText(types, f, d) {
    for (let at = f.m.parents.get(d); at && at.parent; at = f.m.parents.get(at.parent)) if (isFunction(at.parent)) {
        const doc = types.doc(f, at.parent), own = doc && doc.params.find((x) => x.name === d.name || x.name.endsWith(`.${d.name}`));
        return own ? own.text : '';
    }
    return '';
}

/** The Markdown about a member. */
export function aboutMember(types, p, { short: brief = false } = {}) {
    if (p.w) return aboutWorld(types, p.w, brief);
    if (p.r) return p.r.b ? aboutBinding(types, p.r.f, p.r.b, { short: brief }) : block(p.name);
    if (p.said) return block(`${p.name}${p.optional || p.said.optional ? '?' : ''}${p.said.type ? `: ${typeText(p.said.type)}` : ''}`, p.said.text || '');
    const { f, at } = p, value = at && (at.type === 'ExpressionStatement' ? at.expression.right : at.type === 'AssignmentExpression' ? at.right : at.value), owner = p.owner ? className({ f, node: p.owner }) : '';
    const doc = f && at ? markdown((at.type === 'ExpressionStatement' ? commentBefore(f.text, f.m.ast.comments, at.start) : types.comment(f, at)) || '', { short: brief }) : '', name = `${owner && owner !== 'class' ? `${owner}.` : ''}${p.name}`;
    if (value && isFunction(value) && at.kind !== 'get' && at.kind !== 'set') return block(`${value.async ? 'async ' : ''}${signed(types, f, value, name)}`, doc);
    const label = typeLabel(types, p.type());
    return block(`${name}${label ? `: ${label}` : ''}`, doc);
}

function aboutWorld(types, w, brief) {
    const { entry: e } = w, name = w.path || `${w.of}.${w.name}`;
    if (e && (e.comment || e.params)) return block(World.signature(e, name), markdown(e.comment || '', { short: brief }));
    const type = w.doc && !(w.doc.t === 'name' && w.doc.name.length === 1) ? `: ${typeText(w.doc)}` : '';
    return block(w.kind === 'method' ? `${name}()${type}` : w.kind === 'class' ? `class ${name}` : `${name}${type}`);
}

/** The Markdown about a name that every script has. */
export function aboutGlobal(types, name, options = {}) {
    const { world } = types, e = world.api.find(name) || world.api.classes.get(name);
    if (e && e.kind === 'class') return block(`class ${World.signature(e, name)}`, markdown(e.comment || e.made || '', options));
    if (e && (e.comment || e.params)) return block(e.params ? World.signature(e, name) : `${name}`, markdown(e.comment, options));
    if (world.isClass(name)) return block(`class ${name}`);
    if (!(name in world.globals)) return world.headless.has(name) ? block(name, 'Only in scripts that `bro-headless` runs.') : '';
    const label = typeLabel(types, types.global(name));
    return block(world.globals[name] === 'function' ? `${name}()` : `${name}${label && label !== name ? `: ${label}` : ''}`);
}

export function hover(ctx, f, pos) {
    const { types } = ctx, s = symbolAt(ctx, f, pos);
    if (!s) return null;
    const { node } = s, out = (text) => (text ? { text, start: node.start, end: node.end } : null);
    // What a name is here: where a member is only given a type by its place, that says more than where it is made.
    if (s.k === 'path') return out(`\`${s.path}\``);
    if (s.k === 'file') { const c = s.f.m.ast.comments[0], head = c && !s.f.text.slice(0, c.start).trim() ? firstLines(s.f) : ''; return out(block(`module '${nameOf(s.f.path)}'`, head)); }
    if (s.k === 'value') { const t = types.of(s.f, s.at.declaration || s.at), { declaration: d } = s.at; return out(d && (isFunction(d) || /^Class/.test(d.type)) ? block(signed(types, s.f, d, s.name), markdown(types.comment(s.f, d) || '')) : block(`${s.name}${t ? `: ${typeLabel(types, t)}` : ''}`)); }
    if (s.k === 'binding') { const text = aboutBinding(types, s.f, s.b); return out(s.via && s.f !== f ? `${text}\n\nfrom \`${nameOf(s.f.path)}\`` : text); }
    if (s.k === 'global') return out(s.name === 'arguments' ? '' : aboutGlobal(types, s.name));
    if (s.unknown) { const [one, ...rest] = definitions(ctx, s); if (!one || rest.length) return null; types.begin(); const { parent } = one.f.m.parents.get(one.f.m.at(one.start).node), p = types.find({ k: parent.static ? 'class' : 'this', f: one.f, node: one.f.m.parents.get(parent).parent }, s.name); return p ? out(`${aboutMember(types, p)}\n\nProbably: whose it is cannot be told here`) : null; }
    return out(aboutMember(types, s.p));
}

// The comment that a file begins with, to its first empty line.
function firstLines(f) {
    const out = [];
    for (const l of f.text.split('\n', 30)) { const m = /^\s*(?:\/\/|\/?\*+)\s?(.*?)(?:\*\/)?$/.exec(l); if (!m || (!m[1].trim() && out.length)) break; if (m[1].trim()) out.push(m[1].trim()); }
    return out.join(' ');
}

// ── The call that is written ────────────────────────────────────────────────

/** The innermost call whose arguments hold an offset: { node, index }. */
export function callAt(f, pos) {
    let hit = null;
    const visit = (n) => {
        if (n.start > pos || n.end < pos) return;
        if ((n.type === 'CallExpression' || n.type === 'NewExpression') && n.callee) {
            const open = f.text.indexOf('(', n.callee.end);
            if (open >= 0 && open < pos && (pos < n.end || f.text[n.end - 1] !== ')')) hit = { node: n, open };
        } else if (hit && (isFunction(n) || n.type === 'ClassExpression') && n.start < pos && (n.body.start ?? n.start) < pos) hit = null;
        eachChild(n, visit);
    };
    visit(f.m.ast);
    if (!hit) return null;
    let index = 0, deep = 0;
    for (const t of f.m.ast.tokens) {
        if (t.start <= hit.open) continue;
        if (t.start >= pos) break;
        if (t.type !== 'mark') continue;
        if (/^[([{]$/.test(t.value)) deep++; else if (/^[)\]}]$/.test(t.value)) deep--; else if (t.value === ',' && !deep) index++;
    }
    return { node: hit.node, index };
}

export function signature(ctx, f, pos) {
    const { types } = ctx, at = callAt(f, pos);
    if (!at) return null;
    types.begin();
    const { callee } = at.node, t = types.of(f, callee), one = t && t.k === 'union' ? t.list.find((x) => /^(?:fn|method|class|cls)$/.test(x.k)) : t;
    if (!one) return null;
    const name = callee.type === 'MemberExpression' ? callee.property.name || 'call' : callee.name || 'call';
    let e = null;
    if (one.k === 'fn' || one.k === 'class') e = entryOf(types, one.f, one.node, name);
    else if (one.k === 'method') e = one.w.entry;
    else if (one.k === 'cls') { const c = ctx.world.api.classes.get(one.name); e = c && c.params ? { ...c, comment: c.made || c.comment } : null; }
    if (!e || !e.params) return null;
    const label = World.signature(e, name), d = parseDoc(e.comment || ''), params = [];
    let from = name.length + 1;
    // The parameters stand in the label one after another, each with what the comment said of its type.
    for (const p of e.params) {
        const a = label.indexOf(p, from);
        if (a < 0) break;
        const key = p.replace(/^\.\.\.|\s*=.*$/g, ''), said = d.params.find((x) => x.name === key), parts = d.params.filter((x) => x.name.startsWith(`${key}.`));
        const next = e.params[params.length + 1], b = next === undefined ? label.lastIndexOf(')') : label.indexOf(`, ${next}`, a + p.length);
        params.push({ from: a, to: b < a ? a + p.length : b, text: [said ? said.text : '', ...parts.map((x) => `- \`${x.name.slice(key.length + 1)}\` ${x.text}`)].filter(Boolean).join('\n') });
        from = params[params.length - 1].to;
    }
    const last = e.params.length - 1, active = last >= 0 && /^\.\.\./.test(e.params[last]) ? Math.min(at.index, last) : at.index;
    return { label, params, active, text: markdown(e.comment || '', { short: true }) };
}

/** What a file declares, for an outline: [{ name, kind, start, end, from, to, children }], `from` and `to` of the name. */
export function outline(f) {
    const { m } = f;
    const item = (name, kind, n, id, children = []) => ({ name, kind, start: n.start, end: Math.max(n.end, id.end), from: id.start, to: id.end, children });
    const members = (c) => c.body.filter((e) => e.key).map((e) => item(`${e.key.type === 'PrivateName' && !/^#/.test(keyName(e)) ? '#' : ''}${keyName(e) || '[…]'}`, e.type === 'PropertyDefinition' ? (e.value && isFunction(e.value) ? 'method' : 'field') : keyName(e) === 'constructor' ? 'constructor' : e.kind === 'method' ? 'method' : 'property', e, e.key, e.value && isFunction(e.value) ? inner(e.value) : []));
    const inner = (fn) => (fn.body && fn.body.type === 'BlockStatement' ? named(fn.body.body, false) : []);
    const named = (list, top) => {
        const out = [];
        for (let s of list) {
            if (s.type === 'ExportNamedDeclaration' && s.declaration) s = s.declaration; else if (s.type === 'ExportDefaultDeclaration') { const d = s.declaration; if (d.id) s = d; else { out.push(item('default', isFunction(d) ? 'function' : /^Class/.test(d.type) ? 'class' : 'variable', s, { start: s.start, end: s.start + 6 }, /^Class/.test(d.type) ? members(d) : isFunction(d) ? inner(d) : [])); continue; } }
            if (s.type === 'FunctionDeclaration' && s.id) out.push(item(s.id.name, 'function', s, s.id, inner(s)));
            else if (s.type === 'ClassDeclaration' && s.id) out.push(item(s.id.name, 'class', s, s.id, members(s)));
            else if (s.type === 'VariableDeclaration') for (const d of s.declarations) {
                const { id, init } = d;
                if (id.type !== 'Identifier') { if (top) walk(id, (n, p, field) => { if (n.type === 'Identifier' && m.bindingOf(n) && field !== 'right') out.push(item(n.name, 'variable', d, n)); }); continue; }
                if (init && isFunction(init)) out.push(item(id.name, 'function', d, id, inner(init)));
                else if (init && init.type === 'ClassExpression') out.push(item(id.name, 'class', d, id, members(init)));
                else if (top) out.push(item(id.name, s.kind === 'const' ? 'constant' : 'variable', d, id));
            }
        }
        return out;
    };
    return named(m.ast.body, true).filter((x) => x.name);
}
