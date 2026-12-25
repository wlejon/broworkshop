// awaited.js — a function that goes on in callbacks or in .then() made one that waits: `await`, with
// try and catch where there was .catch() or an error to look at. A plan, as in refactor.js.
//
// Only what comes to the same is changed: a chain that is returned, awaited, or the last
// thing the function does. A callback is taken for one that is called once.

import { editsBetween } from '../patch.js';
import { applied, around, doubt, indentAt, line, own, planned, refuse, Refusal, unitOf } from './refactor.js';
import { isFunction, walk } from './parse.js';
import { analyse, constant, doing, within as inScope } from './scope.js';

// Functions that call what they are given many times, or not at once in any case.
const MANY = /^(?:on|once|off|addEventListener|addListener|forEach|map|flatMap|filter|reduce\w*|some|every|find\w*|sort|replace\w*|from|setInterval|watch\w*|subscribe|observe|define|test|it|describe)$/;
const FAILED = /^_?(?:e|er|err|error|ex|exception)\d?$/i;
const ATOMS = new Set(['Identifier', 'MemberExpression', 'CallExpression', 'NewExpression', 'ThisExpression', 'TemplateLiteral', 'ImportExpression', 'Literal', 'ChainExpression', 'TaggedTemplateExpression']);
const NO_PROMISE = new Set(['Literal', 'TemplateLiteral', 'ObjectExpression', 'ArrayExpression', 'BinaryExpression', 'UnaryExpression', 'UpdateExpression', 'ArrowFunctionExpression', 'FunctionExpression', 'ClassExpression']);
const range = (n) => n.outer || [n.start, n.end];

// ── Which function, and what in it goes on elsewhere ────────────────────────

const functionsOf = (m) => { const out = []; walk(m.ast, (n) => { if (isFunction(n)) out.push(n); }); return out; };

// The functions that an offset may mean, the likeliest first: the one of that name, else those round it.
function functionsAt(m, at) {
    const hit = m.at(at), out = [];
    if (hit) {
        const decl = hit.binding ? hit.binding.decls[0] : hit.node, { parent, field } = m.parents.get(decl);
        const fn = parent.type === 'FunctionDeclaration' && field === 'id' ? parent : field === 'id' && parent.init ? parent.init : field === 'key' ? parent.value : null;
        if (fn && isFunction(fn)) return [fn];
    }
    walk(m.ast, (n) => { if (n.start > at || n.end < at) return false; if (isFunction(n)) out.unshift(n); return true; });
    return out;
}

// p.then(a).catch(b) as { base: p, steps: [{ how, args, call }] }.
function chainOf(e) {
    const steps = [];
    let base = e;
    while (base.type === 'CallExpression' && !base.optional && base.callee.type === 'MemberExpression' && !base.callee.computed && !base.callee.optional && /^(?:then|catch|finally)$/.test(base.callee.property.name)) { steps.unshift({ how: base.callee.property.name, args: base.arguments, call: base }); base = base.callee.object; }
    return steps.length ? { e, base, steps } : null;
}

const nameOf = (callee) => (callee.type === 'Identifier' ? callee.name : callee.type === 'MemberExpression' && !callee.computed ? callee.property.name : '');

// load(x, (err, y) => { ... }) as { e, fn, index }.
function callbackOf(e) {
    if (e.type !== 'CallExpression' || MANY.test(nameOf(e.callee))) return null;
    const index = e.arguments.map((a) => isFunction(a)).lastIndexOf(true);
    return index < 0 ? null : { e, fn: e.arguments[index], index };
}

// The places in a function where a chain or a callback stands: { chain or back, sink, statement, waits }. A sink says
// what becomes of the value: { kind: 'ret' | 'tail' | 'drop' | 'declare' | 'assign', name, verb }.
function placesIn(d, fn) {
    const { text } = d, out = [], waited = (e) => e && e.type === 'AwaitExpression';
    const add = (e, sink, statement, waits) => { const inner = waits ? e.argument : e, chain = chainOf(inner), back = chain || waits ? null : callbackOf(inner); if (chain || back) out.push({ chain, back, sink, statement, waits }); };
    if (fn.expression) { add(fn.body, { kind: 'ret' }, null, waited(fn.body)); return out; }
    const last = fn.body.body[fn.body.body.length - 1];
    walk(fn.body, (n) => {
        if (isFunction(n) || n.type === 'PropertyDefinition' || n.type === 'StaticBlock') return false;
        if (n.type === 'ReturnStatement' && n.argument) add(n.argument, { kind: 'ret', close: n !== last }, n, waited(n.argument));
        else if (n.type === 'ExpressionStatement') {
            const { expression: e } = n;
            if (waited(e)) add(e, { kind: 'drop' }, n, true);
            else if (e.type === 'AssignmentExpression' && e.operator === '=' && waited(e.right)) add(e.right, { kind: 'assign', name: text.slice(e.left.start, e.left.end) }, n, true);
            else if (n === last) add(e, { kind: 'tail' }, n, false);
            else if (chainOf(e)) out.push({ statement: n, why: 'something is done after it, which now does not wait for it' });
        } else if (n.type === 'VariableDeclaration' && n.declarations.length === 1 && waited(n.declarations[0].init)) { const [x] = n.declarations; add(x.init, { kind: 'declare', name: text.slice(x.id.start, x.id.end), verb: n.kind }, n, true); }
        return true;
    });
    return out;
}

const returnsIn = (root) => { const out = []; walk(root, (n) => { if (isFunction(n)) return false; if (n.type === 'ReturnStatement') out.push(n); return true; }); return out; };
const ends = (s) => !!s && (s.type === 'ReturnStatement' || s.type === 'ThrowStatement' || (s.type === 'BlockStatement' && ends(s.body[s.body.length - 1])) || (s.type === 'IfStatement' && ends(s.consequent) && ends(s.alternate)));

// ── One of them written another way ─────────────────────────────────────────

class Rewriting {
    constructor(d, fn, place, promises) {
        const { m, text } = d;
        Object.assign(this, { d, m, text, fn, place, promises, unit: unitOf(text), edits: [], used: new Set(), doubts: [] });
        this.scope = place.statement ? m.scopeOf(place.statement) : m.scopes.find((s) => s.node === fn && s.kind === 'function');
        this.all = new Set(m.refs.map((r) => r.node.name));
        for (const s of m.scopes) for (const n of s.names.keys()) this.all.add(n);
    }

    say(node, why) { this.doubts.push(doubt(this.d, node.start, why)); }
    fresh(name) { let k = 1, n = name; while (this.all.has(n)) n = `${name}${++k}`; this.all.add(n); return n; }

    /** Names of callbacks come to stand beside each other: one that is there already gets another. */
    bring(fns) {
        const moved = fns.flatMap((f) => [...this.m.scopes.find((s) => s.node === f && s.kind === 'function').names.values()]), set = new Set(moved);
        for (const v of moved) {
            const taken = this.used.has(v.name) || this.scope.names.has(v.name) || this.m.refs.some((r) => r.node.name === v.name && r.binding !== v && !set.has(r.binding) && inScope(r.scope, this.scope));
            if (!taken) { this.used.add(v.name); continue; }
            const next = this.fresh(v.name);
            this.used.add(next);
            for (const n of v.decls) this.edits.push({ from: n.start, to: n.end, text: v.shorts && v.shorts.has(n) ? `${v.name}: ${next}` : next });
            for (const r of v.refs) this.edits.push({ from: r.node.start, to: r.node.end, text: r.short ? `${v.name}: ${next}` : next });
        }
    }

    /** A stretch of the text with the names it now has, its lines set in by `ind` in place of what they were. */
    piece(a, b, ind = null) {
        const edits = this.edits.filter((e) => e.from >= a && e.to <= b);
        if (ind !== null) {
            const base = indentAt(this.text, a), held = this.m.ast.tokens.filter((t) => t.type === 'template' && t.start < b && t.end > a && t.value.includes('\n'));
            for (let nl = this.text.indexOf('\n', a); nl >= 0 && nl < b; nl = this.text.indexOf('\n', nl + 1)) {
                const at = nl + 1;
                if (this.text[at] === '\n' || held.some((t) => t.start < at && t.end > at)) continue;
                edits.push({ from: at, to: this.text.startsWith(base, at) ? at + base.length : at, text: ind });
            }
        }
        return applied(this.text.slice(a, b), edits.map((e) => ({ ...e, from: e.from - a, to: e.to - a })));
    }

    of(n, ind) { return this.piece(...range(n), ind); }

    // What an expression, or a text that is one already, becomes for what is done with its value.
    value(node, sink, { ind, held, code = '' }) {
        const given = !!code;
        if (!given) code = this.of(node, ind);
        const plain = !given && (NO_PROMISE.has(node.type) || constant(this.m, node)), wait = plain || /^await\b/.test(code) ? code : `await ${given || node.outer || ATOMS.has(node.type) ? code : `(${code})`}`;
        switch (sink.kind) {
            case 'ret': return [`return ${held ? wait : code};`];
            case 'declare': return [`${sink.verb || 'const'} ${sink.name} = ${wait};`];
            case 'assign': return [`${sink.name} = ${wait};`];
            default: return !given && !doing(this.m, node).acts.length ? [] : [/^(?:\{|function\b|class\b)/.test(wait) ? `(${wait});` : `${wait};`];
        }
    }

    // Statements from one to another, with the comments between `from` and `to`.
    lines(from, to, ind) {
        const a = from + /^\s*/.exec(this.text.slice(from, to))[0].length, b = from + this.text.slice(from, to).trimEnd().length;
        return b > a ? [this.piece(a, b, ind)] : [];
    }

    // What a callback does, with its value given to a sink. `from` leaves out what is before it.
    body(f, sink, o, from = null) {
        if (f.generator) refuse('A callback is a generator');
        if (f.type !== 'ArrowFunctionExpression') { const [what] = own(f.body); if (what) refuse(`A callback at line ${line(this.d, f.start)} uses ${what}, which is its own`); }
        if (f.expression) return this.value(f.body, sink, o);
        const { body: list } = f.body, start = from ?? f.body.start + 1, stop = f.body.end - 1, last = list[list.length - 1], returns = returnsIn(f.body).filter((r) => r.start >= start);
        if (sink.kind === 'ret' || sink.kind === 'tail') {
            if (o.held) for (const r of returns) if (r.argument && r.argument.type !== 'AwaitExpression' && !NO_PROMISE.has(r.argument.type) && !constant(this.m, r.argument)) { const [a, b] = range(r.argument), open = !r.argument.outer && !ATOMS.has(r.argument.type); this.edits.push({ from: a, to: a, text: open ? 'await (' : 'await ' }); if (open) this.edits.push({ from: b, to: b, text: ')' }); }
            return [...this.lines(start, stop, o.ind), ...(sink.close && !ends(last) ? ['return;'] : [])];
        }
        const [only] = returns;
        if (returns.length > 1 || (only && (only !== last || sink.never))) refuse(`Line ${line(this.d, (returns.find((r) => r !== last) || only).start)} returns from the middle of a callback whose value goes on`);
        if (!only) return [...this.lines(start, stop, o.ind), ...(sink.name ? [`${sink.kind === 'declare' ? `${sink.verb || 'const'} ` : ''}${sink.name} = undefined;`] : [])];
        return [...this.lines(start, only.start, o.ind), ...(only.argument ? this.value(only.argument, sink, o) : [])];
    }

    // A name for what a step gives to the next.
    into(f) {
        const [p, more] = f.params;
        if (more) refuse(`A callback at line ${line(this.d, f.start)} takes more than one thing`);
        if (!p) return { kind: 'drop' };
        if (p.type === 'AssignmentPattern' || p.type === 'RestElement') refuse(`The parameter of the callback at line ${line(this.d, f.start)} has a default or a ...`);
        const v = p.type === 'Identifier' ? this.m.bindingOf(p) : null;
        if (v && !v.refs.length) return { kind: 'drop' };
        const names = [...this.m.scopes.find((s) => s.node === f && s.kind === 'function').names.values()].filter((b) => b.decls.some((n) => n.start >= p.start && n.end <= p.end));
        return { kind: 'declare', name: this.piece(p.start, p.end), verb: names.some((b) => b.refs.some((r) => r.write)) ? 'let' : 'const' };
    }

    // What is given to then() where it is no function that is written there: it is called with the value.
    handler(node) {
        if (node.type !== 'Identifier' && node.type !== 'MemberExpression') refuse(`What ${this.of(node).slice(0, 40)} is at line ${line(this.d, node.start)} is not known`);
        if (node.type === 'MemberExpression') this.say(node, 'it is called with its object as `this` now, and without before');
        return this.of(node);
    }

    // try { ... } with what comes after it; a name that is declared in it has to be there after it.
    guarded(sink, o, inner, after) {
        const deeper = { ...o, ind: o.ind + this.unit, held: true }, lead = [];
        let own1 = sink;
        if (sink.kind === 'declare') { if (/^[[{]/.test(sink.name)) refuse('What the chain gives is taken apart where it is declared: give it a name first'); lead.push(`let ${sink.name};`); own1 = { kind: 'assign', name: sink.name }; }
        const block = (list) => (list.length ? `{\n${deeper.ind}${list.join(`\n${deeper.ind}`)}\n${o.ind}}` : '{}');
        return [...lead, `try ${block(inner(own1, deeper))} ${after(own1, { ...deeper, held: o.held }, block)}`];
    }

    steps(base, list, sink, o) {
        if (!list.length) return this.value(base, sink, { ...o, code: `await ${base.outer || ATOMS.has(base.type) ? this.of(base, o.ind) : `(${this.of(base, o.ind)})`}` });
        const { how, args } = list[list.length - 1], rest = list.slice(0, -1), [f] = args;
        if (args.length !== 1) refuse(`${how}() is given ${args.length || 'no'} things at line ${line(this.d, list[list.length - 1].call.callee.property.start)}`);
        if (how === 'then') {
            if (isFunction(f)) return [...this.steps(base, rest, this.into(f), o), ...this.body(f, sink, o)];
            const h = this.handler(f), name = this.fresh('value');
            return [...this.steps(base, rest, { kind: 'declare', name }, o), ...this.value(null, sink, { ...o, code: `${h}(${name})` })];
        }
        if (how === 'catch') {
            return this.guarded(sink, o, (s, deeper) => this.steps(base, rest, s, deeper), (s, deeper, block) => {
                if (!isFunction(f)) { const h = this.handler(f), name = this.fresh('error'); return `catch (${name}) ${block(this.value(null, s, { ...deeper, code: `${h}(${name})` }))}`; }
                const [p, more] = f.params;
                if (more) refuse('What catch() is given takes more than one thing');
                return `catch ${p ? `(${this.of(p)}) ` : ''}${block(this.body(f, s, deeper))}`;
            });
        }
        const last = (deeper, block) => { const drop = { kind: 'drop', never: true }; return `finally ${block(isFunction(f) ? this.body(f, drop, deeper) : this.value(null, drop, { ...deeper, code: `${this.handler(f)}()` }))}`; };
        // After a catch it belongs to the same try.
        if (rest.length && rest[rest.length - 1].how === 'catch') {
            const all = this.steps(base, rest, sink, { ...o, held: true }), ind = o.ind + this.unit;
            all[all.length - 1] += ` ${last({ ...o, ind }, (list) => (list.length ? `{\n${ind}${list.join(`\n${ind}`)}\n${o.ind}}` : '{}'))}`;
            return all;
        }
        return this.guarded(sink, o, (s, deeper) => this.steps(base, rest, s, deeper), (s, deeper, block) => last(deeper, block));
    }

    callback({ e, fn: f, index }, sink, o) {
        const { d, m } = this, called = nameOf(e.callee), where = `line ${line(d, e.start)}`, [first, second, more] = f.params;
        if (!called) refuse(`What ${this.of(e.callee).slice(0, 40)} is given at ${where} may be called more than once`);
        if (e.arguments.some((a, i) => i !== index && isFunction(a))) refuse(`${called} is given several functions at ${where}`);
        const failing = !!first && first.type === 'Identifier' && (!!second || FAILED.test(first.name)), value = failing ? second : first;
        if (more || (second && !FAILED.test(first.name || ''))) refuse(`The callback at ${where} takes more than an error and one thing`);
        if ([first, second].some((p) => p && (p.type === 'AssignmentPattern' || p.type === 'RestElement'))) refuse(`A parameter of the callback at ${where} has a default or a ...`);

        // What gives the promise: another function that was named, or one made here.
        const name = this.of(e.callee), other = this.promises[name];
        let given;
        if (other) given = `${other}(${e.arguments.filter((a, i) => i !== index).map((a) => this.of(a, o.ind)).join(', ')})`;
        else {
            const yes = this.fresh('resolve'), no = failing ? this.fresh('reject') : '', v = value && value.type === 'Identifier' ? value.name : 'value';
            const back = failing ? `(${first.name}${value ? `, ${v}` : ''}) => (${first.name} ? ${no}(${first.name}) : ${yes}(${value ? v : ''}))` : yes;
            given = `new Promise((${yes}${no ? `, ${no}` : ''}) => { ${this.piece(e.start, range(f)[0], o.ind)}${back}${this.piece(range(f)[1], e.end, o.ind)}; })`;
            if (failing) this.say(e, `the callback of ${called} is taken for one that is called once`);
        }
        const bound = value ? m.scopes.find((s) => s.node === f && s.kind === 'function') : null, names = bound ? [...bound.names.values()].filter((b) => b.decls.some((n) => n.start >= value.start && n.end <= value.end)) : [];
        const into = !value || !names.some((b) => b.refs.length) ? { kind: 'drop' } : { kind: 'declare', name: this.piece(value.start, value.end), verb: names.some((b) => b.refs.some((r) => r.write)) ? 'let' : 'const' };
        const make = (s, at) => this.value(null, s, { ...at, code: `await ${given}` });
        if (!failing) return [...make(into, o), ...this.body(f, sink, o)];

        const err = m.bindingOf(first), looked = f.expression ? null : f.body.body[0];
        if (!err.refs.length) { this.say(first, `${first.name} was not looked at: an error now ends the function here`); return [...make(into, o), ...this.body(f, sink, o)]; }
        const { test } = looked && looked.type === 'IfStatement' ? looked : {}, asks = test && (test === err.refs[0].node || (test.type === 'BinaryExpression' && /^!==?$/.test(test.operator) && test.left === err.refs[0].node && test.right.type === 'Literal'));
        if (!asks || err.refs.some((r) => r.node.start >= looked.consequent.end)) refuse(`The callback at ${where} does not begin with a look at ${first.name}, or looks at it again later`);
        const { consequent, alternate } = looked, done = f.body.body.length === 1;
        if (alternate && !done && !ends(consequent) && !ends(alternate)) refuse(`What is done after the error at ${where} is not only for one case`);
        if (!alternate && !done && !ends(consequent)) refuse(`After an error the callback at ${where} goes on`);
        const only = consequent.type === 'BlockStatement' ? consequent.body[0] : consequent, passed = (consequent.type !== 'BlockStatement' || consequent.body.length === 1) && only.type === 'ThrowStatement' && only.argument.type === 'Identifier' && m.bindingOf(only.argument) === err;
        const inner = (s, at) => (s.type === 'BlockStatement' ? this.lines(s.start + 1, s.end - 1, at.ind) : this.lines(s.start, s.end, at.ind));
        const head = passed ? make(into, o) : this.guarded(into, o, make, (s, deeper, block) => `catch (${this.of(first)}) ${block([...inner(consequent, deeper), ...(!ends(consequent) && alternate ? ['return;'] : [])])}`);
        return [...head, ...(alternate ? inner(alternate, o) : []), ...(done ? [] : this.body(f, sink, o, looked.end)), ...(done && sink.close && !(alternate && ends(alternate)) ? ['return;'] : [])];
    }

    /** The text of the file with this place in its new form. */
    done() {
        const { d, m, text, fn, place } = this, { chain, back, sink, statement, waits } = place, e = chain ? chain.e : back.e, { parent } = m.parents.get(fn);
        if (fn.generator) refuse('It is a generator');
        if ((parent.type === 'MethodDefinition' || parent.type === 'Property') && parent.value === fn && (parent.kind === 'get' || parent.kind === 'set')) refuse('A getter or a setter cannot wait');
        if (parent.type === 'MethodDefinition' && !parent.static && (parent.key.name ?? parent.key.value) === 'constructor') refuse('A constructor cannot wait');
        if (statement && !waits) for (const x of around(m, statement)) { if (x.parent === fn) break; if (x.parent.type === 'TryStatement' && x.field !== 'finalizer') refuse(`Line ${line(d, statement.start)} is inside a try, which does not hear of its errors now and then would`); }
        if (back && sink.kind === 'ret') this.say(e, `what ${this.of(e.callee)} itself gives was returned here`);

        const ind = statement ? indentAt(text, statement.start) : indentAt(text, fn.start) + this.unit, handlers = chain ? chain.steps.filter((s) => s.how === 'then').map((s) => s.args[0]).filter((f) => f && isFunction(f)) : [back.fn];
        this.bring(handlers);
        const lost = chain ? m.ast.comments.filter((c) => c.start > range(chain.base)[1] && c.end <= e.end && !chain.steps.some((s) => s.args.some((a) => c.start >= a.start && c.end <= a.end))).map((c) => text.slice(c.start, c.end)) : [];
        const o = { ind, held: false }, list = [...lost, ...(chain ? this.steps(chain.base, chain.steps, sink, o) : this.callback(back, sink, o))];
        const out = [];
        if (statement) out.push({ from: statement.start, to: statement.end, text: list.join(`\n${ind}`) || ';' }); else { const [a, b] = range(fn.body); out.push({ from: a, to: b, text: `{\n${ind}${list.join(`\n${ind}`)}\n${indentAt(text, fn.start)}}` }); }
        if (!fn.async) {
            const method = (parent.type === 'MethodDefinition' || (parent.type === 'Property' && parent.method)) && parent.value === fn;
            const at = !method ? fn.start : parent.computed ? m.ast.tokens.filter((t) => t.end <= parent.key.start && t.value === '[').pop().start : parent.key.start;
            out.push({ from: at, to: at, text: 'async ' });
            const others = fn.expression ? [] : returnsIn(fn.body).filter((r) => r !== statement && r.argument && !chainOf(r.argument));
            for (const r of others) this.say(r, 'this gave its value at once: now all that it answers is a promise');
            if (!fn.expression) walk(fn.body, (n) => { if (isFunction(n)) return false; if (n.type === 'ThrowStatement') this.say(n, 'this threw where it is called: now the promise it answers fails'); return true; });
        }
        return applied(text, out);
    }
}

/**
 * The function at an offset with `await` in place of .then(), .catch(), .finally() and of callbacks. A function
 * that takes a callback is given one that settles a promise, unless `promises` names what gives a promise itself:
 * { 'fs.readFile': 'fs.promises.readFile' }. What cannot be done so stays, and is among the unsure.
 */
export function toAsync(project, file, { at, promises = {} }) {
    return planned('Wait with await', project, async (plan, files) => {
        const d = await files.open(file), all = functionsOf(d.m);
        let why = '', text = d.text, index = -1, was = false;
        // What is inside has the callbacks: the first function round the place that has some.
        for (const fn of functionsAt(d.m, at)) if (placesIn(d, fn).length) { index = all.indexOf(fn); was = fn.async; break; }
        if (index < 0) refuse('There is no function here with a .then() or a callback that it ends with');
        for (let turn = 0; turn < 100; turn++) {
            const now = { file: d.file, text, m: turn ? analyse(text) : d.m }, fn = functionsOf(now.m)[index];
            let next = null;
            why = [];
            for (const place of placesIn(now, fn)) {
                if (place.why) { why.push(doubt(now, place.statement.start, `left as it is: ${place.why}`)); continue; }
                const r = new Rewriting(now, fn, place, promises);
                try { next = r.done(); analyse(next); } catch (e) { next = null; if (!(e instanceof Refusal)) throw e; why.push(doubt(now, (place.statement || fn).start, `left as it is: ${e.message}`)); continue; }
                plan.unsure.push(...r.doubts);
                break;
            }
            if (next === null) break;
            text = next;
        }
        if (text === d.text) refuse(why.length ? why[0].why.replace(/^left as it is: /, '') : 'Nothing here waits');
        plan.unsure.push(...why);
        for (const e of editsBetween(d.text, text)) d.add(e.from, e.to, e.text);
        const fn = all[index], { parent } = d.m.parents.get(fn);
        plan.title = `${(fn.id || parent.id || parent.key || {}).name || 'A function'} waits with await`;
        if (!was && !fn.expression && !returnsIn(fn.body).some((r) => r.argument)) plan.unsure.push(doubt(d, fn.start, 'it now answers a promise: who calls it may want to wait for it'));
    });
}
