// pattern.js — looking for code by its form, and putting other code in its place.
//
//   await search(project, 'foo($a, $b)');
//   await replace(project, 'foo($a, $b)', 'bar({ $a, $b })', { where: { a: 'string' } });
//
// A pattern is an expression, or statements (`foo($a);`). $name stands for one thing, and for
// the same one wherever it is written again; $_ for anything; $...name for any number of things in a list:
// what is given, elements, properties, parameters, statements. { $a } is a property called a with
// $a as its value, in the pattern and in what replaces it. Spaces, comments, brackets that
// change nothing and the kind of quotes do not matter.
//
// What is replaced keeps its layout: only what differs between the two patterns is
// written, and the text of what a name stands for goes along with its comments. The answer
// is a plan, as in refactor.js.

import { clock } from '../lexer.js';
import { nameOfFile, applied, doubt, indentAt, LISTS, line, lineStart, placed, planned, refuse, Refusal, Files } from './refactor.js';
import { Lists, sourceIn } from './modules.js';
import { isFunction, walk } from './parse.js';
import { analyse, constant, doing, lookup } from './scope.js';

const SKIP = new Set(['start', 'end', 'outer', 'alone', 'shorthand', 'loose', 'raw', 'tokens', 'comments']);
const isStatement = (n) => /(?:Statement|Declaration)$/.test(n.type);
const whole = (n) => n.outer || [n.start, n.end];
/** From the first to the last of some nodes, with their brackets; null for none. */
const rangeOf = (nodes) => (nodes.length && nodes[0] ? [whole(nodes[0])[0], whole(nodes[nodes.length - 1])[1]] : null);

// ── Patterns ────────────────────────────────────────────────────────────────

const metaOf = (n) => { const m = n && n.type === 'Identifier' && /^\$(\$\$)?([A-Za-z_]\w*)$/.exec(n.name); return m ? { name: m[2], list: !!m[1] } : null; };
// What a place in a pattern stands for: a statement and a property that are nothing but a name stand for one.
const slotOf = (p) => (!p ? null : p.type === 'ExpressionStatement' ? metaOf(p.expression) : p.type === 'Property' && p.shorthand ? metaOf(p.value) : metaOf(p));

/** A pattern read: { text, m, node or null, body, from, to, names: Map name → whether it is a list, words }. */
export function readPattern(pattern, { statements = false } = {}) {
    let text = String(pattern).trim().replace(/\$\.\.\.(?=[A-Za-z_])/g, () => '$$$');
    if (!text) throw new Error('The pattern is empty');
    if (statements && !/[;}]$/.test(text)) text += ';';
    const tries = text[0] === '{' ? [`(${text})`, text] : [text, `(${text})`];
    let m = null, why = null;
    for (const t of tries) { try { m = analyse(t); text = t; break; } catch (e) { why ||= e; } }
    if (!m) throw new Error(`The pattern cannot be read: ${why.message}`);
    const { body } = m.ast, [first] = body, node = body.length === 1 && first.type === 'ExpressionStatement' && !text.endsWith(';') ? first.expression : null;
    if (!body.length) throw new Error('The pattern is only a comment');
    const names = new Map(), words = new Set();
    walk(m.ast, (n) => {
        const meta = metaOf(n);
        if (!meta) { if (n.type === 'Identifier') words.add(n.name); return; }
        if (names.has(meta.name) && names.get(meta.name) !== meta.list) throw new Error(`${meta.name} is one thing and a list`);
        names.set(meta.name, meta.list);
    });
    return { text, m, node, body, names, words, from: node ? node.start : first.start, to: node ? node.end : body[body.length - 1].end };
}

// Whether a node is what the pattern says: an env { names, spots } with what the names stand for, or null.
// `spots` has every place of a name in the text, also for $_ and for one that is written twice.
function fit(p, n, env, c) {
    if (!p || !n || typeof p !== 'object' || typeof n !== 'object') return (p ?? null) === (n ?? null) ? env : null;
    if (Array.isArray(p)) return Array.isArray(n) ? fitList(p, n, env, c) : null;
    const meta = c.open ? slotOf(p) : null;
    if (meta && !meta.list) {
        if (p.type === 'Property') return n.type === 'Property' && !n.computed && n.kind === 'init' && !n.method && String(n.key.name ?? n.key.value) === meta.name ? bind(env, meta, [n.value], c) : null;
        if (p.type === 'ExpressionStatement' ? !isStatement(n) : isStatement(n) || /^(?:Spread|Rest)Element$|^Property$/.test(n.type)) return null;
        return bind(env, meta, [n], c);
    }
    if (p.type !== n.type) return null;
    if (p.type === 'Identifier') return n.name === ((c.alias && c.alias.get(p)) || p.name) ? env : null;
    if (p.type === 'Literal') return (p.regex || n.regex ? p.raw === n.raw : p.value === n.value && /^\d.*n$/.test(p.raw) === /^\d.*n$/.test(n.raw)) ? env : null;
    if (p.type === 'TemplateElement') return c.pt.slice(p.start, p.end) === c.nt.slice(n.start, n.end) ? env : null;
    for (const key of new Set([...Object.keys(p), ...Object.keys(n)])) if (!SKIP.has(key)) { env = fit(p[key], n[key], env, c); if (!env) return null; }
    return env;
}

function fitList(ps, ns, env, c) {
    if (!ps.length) return ns.length ? null : env;
    const [p, ...rest] = ps, meta = c.open ? slotOf(p) : null;
    if (!meta || !meta.list) {
        if (!ns.length) return null;
        const next = fit(p, ns[0], env, c);
        return next && fitList(rest, ns.slice(1), next, c);
    }
    for (let k = rest.length ? 0 : ns.length; k <= ns.length; k++) {
        const own = bind(env, meta, ns.slice(0, k), c), all = own && fitList(rest, ns.slice(k), own, c);
        if (all) return all;
    }
    return null;
}

function bind(env, { name }, nodes, c) {
    const spots = [...env.spots, { name, nodes }], had = env.names.get(name);
    if (name === '_') return { names: env.names, spots };
    if (!had) return { names: new Map(env.names).set(name, nodes), spots };
    const same = had.length === nodes.length && had.every((n, i) => fit(n, nodes[i], { names: new Map(), spots: [] }, { open: false, pt: c.nt, nt: c.nt }));
    return same ? { names: env.names, spots } : null;
}

// ── Conditions ──────────────────────────────────────────────────────────────

const KINDS = {
    string: (n) => n.type === 'TemplateLiteral' || (n.type === 'Literal' && typeof n.value === 'string'),
    number: (n) => n.type === 'Literal' && typeof n.value === 'number',
    literal: (n) => n.type === 'Literal',
    name: (n) => n.type === 'Identifier',
    member: (n) => n.type === 'MemberExpression',
    call: (n) => n.type === 'CallExpression' || n.type === 'NewExpression',
    function: (n) => isFunction(n),
    object: (n) => n.type === 'ObjectExpression',
    array: (n) => n.type === 'ArrayExpression',
    await: (n) => n.type === 'AwaitExpression',
    constant: (n, m) => constant(m, n),
    calm: (n, m) => doing(m, n).calm,
};

function holds(test, nodes, d) {
    if (Array.isArray(test)) return test.some((t) => holds(t, nodes, d));
    const range = rangeOf(nodes), text = range ? d.text.slice(...range) : '';
    if (typeof test === 'function') return !!test({ text, type: nodes[0] ? nodes[0].type : '', count: nodes.length, nodes });
    if (test instanceof RegExp) { test.lastIndex = 0; return test.test(text); }
    if (typeof test === 'number') return nodes.length === test;
    const not = String(test)[0] === '!', kind = KINDS[not ? test.slice(1) : test];
    if (!kind) throw new Error(`${JSON.stringify(test)} is not a condition: a function, a RegExp, a number of things, or one of ${Object.keys(KINDS).join(', ')}, with ! before it for the opposite`);
    return nodes.every((n) => !!n && kind(n, d.m)) !== not;
}

// The names of a pattern that must be those of a file, by what they are called in this one: Map node → name; null when one is not here.
function aliases(d, pat, from, project) {
    const out = new Map(), named = (file, want) => { const f = file.replace(/\\/g, '/'), w = want.replace(/\\/g, '/').replace(/^(?:\.?\/)+/, ''); return f === w || f.endsWith(`/${w}`); };
    for (const [name, want] of Object.entries(from)) {
        if (!pat.words.has(name)) throw new Error(`The pattern has no ${name}`);
        let here = '';
        for (const n of d.m.imports) {
            const { value } = n.source, file = project.resolve(d.file, value);
            if (value !== want && !named(file || value, want)) continue;
            for (const s of n.specifiers) if (s.type === 'ImportSpecifier' ? (s.imported.name ?? s.imported.value) === name : s.type === 'ImportDefaultSpecifier' && s.local.name === name) here = s.local.name;
        }
        const own = d.m.top.names.get(name);
        if (!here && own && own.kind !== 'import' && named(d.file, want)) here = name;
        if (!here) return null;
        for (const r of pat.m.refs) if (r.node.name === name) out.set(r.node, here);
    }
    return out;
}

// ── Finding ─────────────────────────────────────────────────────────────────

const within = (h, a) => h.from >= a[0] && h.to <= a[1];

/** Where a pattern fits in a file that is read: [{ from, to, nodes, env }], in the order of the text; one may be in another. */
function matchesIn(d, pat, { where = {}, inside = null, outside = null, from = null }, project) {
    const { m, text } = d, alias = from ? aliases(d, pat, from, project) : null, out = [];
    if (from && !alias) return out;
    const c = { open: true, pt: pat.text, nt: text, alias }, none = () => ({ names: new Map(), spots: [] });
    const add = (nodes, env) => { if (env) out.push({ from: nodes[0].start, to: nodes[nodes.length - 1].end, nodes, env }); };
    const one = pat.node || (pat.body.length === 1 && !(slotOf(pat.body[0]) || {}).list ? pat.body[0] : null);
    if (one && slotOf(one)) throw new Error('This pattern fits everything');
    if (one && one.type === 'Identifier') { for (const r of m.refs) if (!r.spec) { add([r.node], fit(one, r.node, none(), c)); if (r.short && out.length && out[out.length - 1].nodes[0] === r.node) out[out.length - 1].short = r.node.name; } } else if (one) walk(m.ast, (n) => { if (n.type === one.type) add([n], fit(one, n, none(), c)); });
    else {
        const lists = pat.body.map((p) => !!(slotOf(p) || {}).list), least = lists.filter((l) => !l).length;
        if (!least) throw new Error('This pattern fits everything');
        walk(m.ast, (n) => {
            const all = LISTS[n.type] ? n[LISTS[n.type]] : [];
            for (let i = 0; i + least <= all.length; i++) {
                const ends = lists[lists.length - 1] ? [all.length] : lists.includes(true) ? all.map((_, k) => k + 1).slice(i + least - 1) : [i + least];
                for (const end of ends) { const nodes = all.slice(i, end), env = fitList(pat.body, nodes, none(), c); if (env) { add(nodes, env); break; } }
            }
        });
    }
    const ranges = (p) => matchesIn(d, readPattern(p), {}, project).map((h) => [h.from, h.to]), around = inside ? ranges(inside) : null, not = outside ? ranges(outside) : null;
    return out.filter((h) => Object.entries(where).every(([name, test]) => holds(test, h.env.names.get(name), d))
        && (!around || around.some((a) => within(h, a) && a[1] - a[0] > h.to - h.from)) && (!not || !not.some((a) => within(h, a) && a[1] - a[0] > h.to - h.from)))
        .sort((a, b) => a.from - b.from || b.to - a.to);
}

const checkWhere = (pat, { where = {} }) => { for (const name of Object.keys(where)) if (!pat.names.has(name) || name === '_') throw new Error(`The pattern has no $${name}`); };

// The files that may have it, each read: visit(d) for those, unread(file, why) for the ones the parser cannot read.
async function each(project, files, pat, only, visit, unread) {
    const key = (f) => project.key(f);
    let list = only || project.files();
    if (!project.alone && pat.words.size) {
        const sets = [...pat.words].map((w) => new Set(project.having(w).map(key)));
        // A file that the index does not know may have it all the same.
        list = list.filter((f) => !project.has(f) || sets.every((s) => s.has(key(f))));
    }
    let until = clock() + 25;
    for (const file of list.slice().sort()) {
        let d;
        try { d = await files.open(file); } catch (e) { if (!(e instanceof Refusal)) throw e; unread(file, e.message); continue; }
        await visit(d);
        if (clock() > until) { await new Promise((r) => { setTimeout(r, 0); }); until = clock() + 25; }
    }
}

/**
 * Where code of a form is: { places: [{ file, line, column, end, text, names }], unread: [{ file, why }], more }, `end` the last
 * line of it and `names` the text of what each name stands for. Options: `where` conditions on names, { a: 'string', b: '!function', c: /^on/, rest: 2,
 * d: ({ text, type, count }) => ... }; `inside` and `outside`, patterns that it is or is not in; `from` { foo: 'lib/foo.js' }, the
 * file whose foo it has to be; `files`, else all of the project; `limit`.
 */
export async function search(project, pattern, { files: only = null, limit = 1000, ...options } = {}) {
    const pat = readPattern(pattern), places = [], unread = [], open = new Files(project);
    let more = false;
    checkWhere(pat, options);
    await each(project, open, pat, only, (d) => {
        for (const h of matchesIn(d, pat, options, project)) {
            if (places.length >= limit) { more = true; return; }
            const p = doubt(d, h.from, ''), names = {};
            for (const [name, nodes] of h.env.names) { const r = rangeOf(nodes); names[name] = r ? d.text.slice(...r) : ''; }
            places.push({ file: d.file, line: p.line, column: p.column, end: line(d, h.to), text: d.text.slice(h.from, h.to), names });
        }
    }, (file, why) => unread.push({ file, why }));
    return { places, unread, more };
}

// ── Replacing ───────────────────────────────────────────────────────────────

// Where the names of a pattern are in its text and what goes there: { parts: [{ from, to, name, pre, post, range }], cuts: [[from, to]] }.
// `range` is where in the file its text is; `cuts` are lists that are empty, with a comma beside them.
function filled(pat, env, d) {
    const parts = [], cuts = [];
    const missing = (p) => { const s = slotOf(p); return !!s && s.list && !(env.names.get(s.name) || []).length; };
    walk(pat.m.ast, (n, parent, field) => {
        for (const key in n) {
            const all = n[key];
            if (SKIP.has(key) || !Array.isArray(all) || !all.some(missing)) continue;
            let last = null;
            for (let i = 0; i < all.length; i++) {
                if (!missing(all[i])) { last = all[i] || last; continue; }
                const more = all.slice(i + 1).some((x) => !missing(x));
                cuts.push(more ? [all[i].start, all[i + 1] ? all[i + 1].start : all[i].end] : [last ? whole(last)[1] : all[i].start, whole(all[all.length - 1])[1]]);
                if (!more) break;
            }
        }
        const s = slotOf(n);
        if (!s || missing(n)) return !s;
        const nodes = env.names.get(s.name) || [], [first] = nodes, range = rangeOf(nodes), part = { from: n.start, to: n.end, name: s.name, pre: '', post: '', range, node: n };
        if (s.list || !first) { parts.push(part); return false; }
        if (n.type === 'ExpressionStatement') { if (!isStatement(first)) return true; parts.push(part); return false; }
        if (isStatement(first)) refuse(`$${s.name} is a statement, and is to stand where a value does`);
        if (n.type === 'Property') { if (d.text.slice(...range) !== s.name) part.pre = `${s.name}: `; } else if (!first.outer && !/(?:Pattern|Element|Declarator|Property|Case)$/.test(first.type)) {
            const text = d.text.slice(...range), opens = !pat.node && parent.type === 'ExpressionStatement' && /^(?:\{|(?:async\s+)?function\b|class\b|let\s*\[)/.test(text);
            if (opens || (parent.type !== 'ExpressionStatement' && placed(pat.m, n, first, '') === '()')) Object.assign(part, { pre: '(', post: ')' });
        }
        parts.push(part);
        return false;
    });
    const by = (a, b) => a - b;
    return { parts: parts.sort((a, b) => by(a.from, b.from)), cuts: cuts.sort((a, b) => by(a[0], b[0])) };
}

const keyOf = (t) => (t.type === 'string' ? `'${t.value.slice(1, -1)}` : t.value), CLOSES = new Set([')', ']', '}']), OPENS = new Set(['(', '[', '{']);

// The tokens of a pattern, what a name stands for being one: [{ key, from, to, part }].
function unitsOf(pat, { parts, cuts }) {
    const out = [];
    for (const t of pat.m.ast.tokens) {
        if (t.start < pat.from || t.end > pat.to || cuts.some(([a, b]) => t.start >= a && t.end <= b)) continue;
        const part = parts.find((p) => t.start >= p.from && t.end <= p.to);
        if (!part) out.push({ key: keyOf(t), from: t.start, to: t.end }); else if (!out.length || out[out.length - 1].part !== part) out.push({ key: `\0${part.name}`, from: part.from, to: part.to, part });
    }
    return out;
}

// Those of the code that fits it, one for each of the pattern's; null when it is written in another way.
function unitsIn(d, h, units) {
    const spots = h.env.spots.map((s) => ({ name: s.name, range: rangeOf(s.nodes) })).filter((s) => s.range), all = [];
    for (const t of d.m.ast.tokens) {
        if (t.end > h.to) break;
        if (t.start < h.from) continue;
        const spot = spots.find((s) => within({ from: t.start, to: t.end }, s.range));
        if (!spot) all.push({ key: keyOf(t), from: t.start, to: t.end }); else if (!all.length || all[all.length - 1].spot !== spot) all.push({ key: `\0${spot.name}`, from: spot.range[0], to: spot.range[1], spot });
    }
    const out = [];
    let i = 0;
    for (const u of all) {
        // A comma after the last of a list means nothing.
        if (u.key === ',' && units[i] && CLOSES.has(units[i].key)) continue;
        if (!units[i] || units[i].key !== u.key) return null;
        out.push(u);
        i++;
    }
    return i === units.length ? out : null;
}

// Which of one list stay in the other: pairs of indices.
function align(a, b) {
    if (a.length === b.length) return a.map((x, i) => [i, i]).filter(([i]) => a[i] === b[i]);
    const best = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0)), out = [];
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) best[i][j] = a[i] === b[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
    for (let i = 0, j = 0; i < a.length && j < b.length;) if (a[i] === b[j]) out.push([i++, j++]); else if (best[i + 1][j] >= best[i][j + 1]) i++; else j++;
    return out;
}

// The edits that put a replacement where a pattern fits. `works` are those inside it, done before: { from, to, edits, gone }.
function put(d, h, pat, rep, works) {
    const base = indentAt(d.text, h.from), old = filled(pat, h.env, d), next = filled(rep, h.env, d), P = unitsOf(pat, old), R = unitsOf(rep, next), S = h.loose ? null : unitsIn(d, h, P);
    const inside = ([a, b]) => works.filter((w) => !w.gone && w.from >= a && w.to <= b);
    const textOf = ([a, b]) => applied(d.text.slice(a, b), editsOf(inside([a, b])).map((e) => ({ ...e, from: e.from - a, to: e.to - a })));
    // A stretch of the replacement, with what its names stand for.
    const render = (from, to) => {
        let out = '', at = from;
        const plain = (end) => { if (end > at) out += rep.text.slice(at, end).replace(/\n/g, `\n${base}`); at = Math.max(at, end); };
        for (const x of [...next.parts, ...next.cuts.map(([a, b]) => ({ from: a, to: b, cut: true }))].filter((x) => x.from >= from && x.to <= to).sort((a, b) => a.from - b.from)) { plain(x.from); if (!x.cut) out += x.pre + textOf(x.range) + x.post; at = Math.max(at, x.to); }
        plain(to);
        return out;
    };
    const edits = [], lost = [], kept = new Set(), spots = h.env.spots.map((s) => rangeOf(s.nodes)).filter(Boolean);
    const losing = (a, b) => { for (const c of d.m.ast.comments) if (c.start >= a && c.end <= b && !spots.some((s) => within({ from: c.start, to: c.end }, s))) lost.push(c); };
    let i0 = -1, j0 = -1, s0 = h.from, r0 = rep.from;
    for (const [i, j] of [...(S ? align(P.map((u) => u.key), R.map((u) => u.key)) : []), [P.length, R.length]]) {
        const last = i === P.length, s1 = last ? h.to : S[i].from, r1 = last ? rep.to : R[j].from, gone = !S || i - i0 > 1, come = j - j0 > 1;
        if (gone || come) {
            const text = render(r0, r1), end = R[j - 1], tall = !gone && d.text.slice(s0, s1).includes('\n');
            // Brackets put round something that has lines of its own leave those as they are.
            if (tall && j0 >= 0 && OPENS.has(end.key) && OPENS.has(R[j0].key)) edits.push({ from: s0, to: s0, text: text.trim() });
            else if (tall && !last && CLOSES.has(R[j].key) && R.slice(j0 + 1, j).every((u) => CLOSES.has(u.key))) edits.push({ from: s1, to: s1, text: text.trim() });
            else { losing(s0, s1); edits.push({ from: s0, to: s1, text }); }
        }
        if (last) break;
        const { spot } = S[i], { part } = R[j];
        if (spot) {
            kept.add(spot.range);
            const works1 = inside(spot.range), edge = works1.some((w) => w.from === spot.range[0] || w.to === spot.range[1]);
            // One that begins or ends where this does: both at once, so that they stand in the right order.
            if ((part.pre || part.post) && edge) { edits.push({ from: spot.range[0], to: spot.range[1], text: part.pre + textOf(spot.range) + part.post }); for (const w of works1) w.gone = true; } else {
                if (part.pre) edits.push({ from: spot.range[0], to: spot.range[0], text: part.pre });
                if (part.post) edits.push({ from: spot.range[1], to: spot.range[1], text: part.post });
            }
        }
        [i0, j0, s0, r0] = [i, j, S[i].to, R[j].to];
    }
    // What was written again elsewhere, or is no longer there, has been changed with it.
    for (const s of spots) if (![...kept].some((k) => k[0] === s[0] && k[1] === s[1])) for (const w of inside(s)) w.gone = true;
    // What stands there now may need brackets in its place: `$a` alone is what it stands for.
    const [node] = h.nodes, own = rep.node && metaOf(rep.node), what = own ? h.env.names.get(own.name)[0] : rep.node;
    if (h.short) edits.unshift({ from: h.from, to: h.from, text: `${h.short}: ` });
    if (pat.node && what && !(own && what.outer) && !(node.type === what.type && node.operator === what.operator) && placed(d.m, node, what, '') === '()') { edits.unshift({ from: h.from, to: h.from, text: '(' }); edits.push({ from: h.to, to: h.to, text: ')' }); }
    if (lost.length) {
        const above = !d.text.slice(lineStart(d.text, h.from), h.from).trim(), text = lost.map((c) => { const own = d.text.slice(c.start, c.end); return above ? `${own}\n${base}` : `${c.block ? own : `/* ${own.slice(2).trim().replace(/\*\//g, '* /')} */`} `; }).join('');
        edits.unshift({ from: h.from, to: h.from, text });
    }
    return { edits, moved: lost.length };
}

// The edits of several works, those of outer ones before those of inner ones where they begin at one place.
const editsOf = (works) => works.slice().sort((a, b) => (b.to - b.from) - (a.to - a.from)).flatMap((w) => w.edits);

// Taken out: a statement with its lines.
function takenOut(d, h) {
    const { text } = d, start = lineStart(text, h.from), nl = text.indexOf('\n', h.to), stop = nl < 0 ? text.length : nl, alone = !text.slice(start, h.from).trim() && !text.slice(h.to, stop).trim();
    return alone ? { from: start, to: Math.min(text.length, stop + 1), text: '' } : { from: h.from, to: h.to, text: '' };
}

// What one replacement may change that its form does not show.
function doubts(d, h, pat, rep, say) {
    const { m } = d, uses = (p, name) => p.m.refs.filter((r) => { const s = metaOf(r.node); return s && s.name === name; }), late = (p, r) => { for (let n = r.node; n; n = (p.m.parents.get(n) || {}).parent) if (isFunction(n)) return true; return false; };
    let last = -1;
    for (const [name, nodes] of h.env.names) {
        const acts = nodes.flatMap((n) => (n && !isFunction(n) && !isStatement(n) ? doing(m, n).acts : [])), there = rep ? uses(rep, name) : [];
        const text = nodes.length ? d.text.slice(...rangeOf(nodes)).slice(0, 60) : '';
        if (nodes.length && rep && nodes.some((n) => n && !isStatement(n))) for (const r of there) for (let s = r.scope; s && s !== rep.m.top; s = s.parent) for (const own of s.names.keys()) if (m.refs.some((x) => x.node.name === own && nodes.some((n) => n && x.node.start >= n.start && x.node.end <= n.end) && !(x.binding && nodes.some((n) => n && x.binding.decls[0].start >= n.start && x.binding.decls[0].end <= n.end)))) refuse(`${own}, which the replacement declares, is another ${own} in ${nameOfFile(d.file)}, line ${line(d, h.from)}`);
        if (!acts.length) continue;
        if (!there.length) say(`${text} does something, and is no longer done`);
        else if (there.length > uses(pat, name).length) say(`${text} does something, and is now done ${there.length} times`);
        else if (there.some((r) => late(rep, r)) && !uses(pat, name).some((r) => late(pat, r))) say(`${text} is now done when the function round it is called`);
        else { if (there[0].node.start < last) say(`${text} is now done before what it was done after`); last = there[0].node.start; }
    }
}

/**
 * A plan that puts `to` wherever a pattern fits, in every file of the project or in `files`. The options are those of
 * search(), and `imports` { bar: file or package }: where a name comes from that the replacement brings in, for the files that do not have it yet.
 * '' for `to` takes statements out. An import that nothing uses afterwards goes too.
 */
export async function replace(project, pattern, to, { files: only = null, imports = {}, ...options } = {}) {
    const pat = readPattern(pattern), rep = String(to).trim() ? readPattern(to, { statements: !pat.node }) : null;
    checkWhere(pat, options);
    if (rep) for (const [name, list] of rep.names) { if (!pat.names.has(name) || name === '_') throw new Error(`What replaces it has $${name}, which the pattern has not`); if (pat.names.get(name) !== list) throw new Error(`$${list ? '...' : ''}${name} is not the same in both`); }
    return planned(`${pattern} becomes ${to || 'nothing'}`, project, async (plan, files) => {
        let count = 0;
        const lists = [];
        await each(project, files, pat, only, (d) => {
            const { m } = d, taken = [], works = [];
            // Of two that lie over each other the outer one counts, unless the inner one is in what a name stands for.
            for (const h of matchesIn(d, pat, options, project)) if (taken.every((a) => h.from >= a.to || h.to <= a.from || a.env.spots.some((s) => { const r = rangeOf(s.nodes); return r && within(h, r); }))) taken.push(h);
            if (!taken.length) return;
            for (const h of taken.sort((a, b) => (a.to - a.from) - (b.to - b.from))) {
                const say = (why) => plan.unsure.push(doubt(d, h.from, why)), [node] = h.nodes, { parent } = m.parents.get(node);
                if (pat.node && (!rep || !rep.node)) {
                    if (parent.type !== 'ExpressionStatement') { say(rep ? 'left as it is: statements cannot stand here' : 'left as it is: something has to stand here'); continue; }
                    Object.assign(h, { from: parent.start, to: parent.end, loose: true });
                }
                count++;
                doubts(d, h, pat, rep, say);
                if (!rep) { works.push({ from: h.from, to: h.to, edits: [takenOut(d, h)] }); continue; }
                const { edits, moved } = put(d, h, pat, rep, works);
                if (moved) say('a comment stood between what was changed: it is before it now');
                works.push({ from: h.from, to: h.to, edits });
                const scope = m.scopeOf(node);
                for (const name of rep.m.globals.keys()) {
                    if (metaOf({ type: 'Identifier', name }) || lookup(scope, name)) continue;
                    if (imports[name]) { if (!lists.some((l) => l.d === d && l.name === name)) lists.push({ d, name, source: imports[name] }); } else if (!(name in globalThis) && !pat.words.has(name) && !plan.unsure.some((u) => u.file === d.file && u.name === name)) plan.unsure.push({ ...doubt(d, h.from, `${name} is not known in this file: it needs an import`), name });
                }
            }
            const edits = editsOf(works.filter((w) => !w.gone));
            for (const e of edits) d.add(e.from, e.to, e.text);
            const l = new Lists(d, project);
            for (const x of lists) if (x.d === d) l.add(x.name, sourceIn(project, d.file, x.source));
            // Imports that were only for what is gone.
            let after = null;
            try { after = analyse(applied(d.text, edits)); } catch { /* planned() says so */ }
            if (after) for (const word of pat.words) {
                const was = m.top.names.get(word), now = after.top.names.get(word);
                if (was && was.kind === 'import' && was.refs.length && now && !now.refs.length && was.from.node.specifiers.length) l.remove(was.from.node, was.from.spec);
            }
            l.done();
        }, (file, why) => plan.unsure.push({ file, line: 1, column: 1, text: '', why: `not looked at: ${why}` }));
        if (!count) refuse(plan.unsure.length ? `Nothing was changed; ${plan.unsure.length} places could not be told, the first: ${plan.unsure[0].why}` : 'Nothing fits this pattern');
        plan.title = `${pattern} becomes ${to || 'nothing'}, ${count} times`;
        if (project.left) plan.unsure.push({ file: '', line: 0, column: 0, text: '', why: `${project.left} files are not in the index` });
    });
}
