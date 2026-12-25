// JavaScript read as a tree, what each name means in it, and the refactorings: what they make, what
// they refuse, and what they say they could not tell.
import { check, eq, test, done, waitRealtime } from '/lib/kit/test.js';
import { parse, ParseError, walk } from '/lib/code/js/parse.js';
import { analyse } from '/lib/code/js/scope.js';
import { applied, extractFunction, extractVariable, inline } from '/lib/code/js/refactor.js';
import { changeSignature, moveSymbol, paramsIn, rename, signatureOf } from '/lib/code/js/modules.js';
import { normal, projectOf, relativeSource } from '/lib/code/js/project.js';
import { Names } from '/lib/code/names.js';

const settle = (promise, what = 'the plan') => { let state = 0, value, error; Promise.resolve(promise).then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitRealtime(() => state, what); if (state === 2) throw error; return value; };
const folder = (files) => { const names = new Names({ read: (f) => files[f] ?? null }); names.setFiles(Object.keys(files)); settle(names.whole(), 'the index'); return projectOf(names, { root: '/p', pages: async () => Object.keys(files).filter((f) => f.endsWith('.html')) }); };
const offset = (text, what, nth = 0) => { let i = text.indexOf(what); while (nth--) i = text.indexOf(what, i + 1); check(i >= 0, `${what} is in the test's text`); return i; };
const made = (plan) => { check(!plan.refused, plan.refused); return Object.fromEntries(plan.changes.map((c) => [c.file, c.after])); };
const refused = (plan, re) => { check(re.test(plan.refused) && !plan.changes.length, `refused with ${re}, not ${JSON.stringify(plan.refused)}: ${JSON.stringify(plan.changes.map((c) => c.after))}`); };
// One file, and a piece of it chosen by its text.
const chosen = (make, text, what, name = 'made') => { const from = offset(text, what); return settle(make(folder({ '/p/a.js': text }), '/p/a.js', { from, to: from + what.length, name })); };
const one = (plan) => made(plan)['/p/a.js'];

test('texts that are read, and those that are not', () => {
    for (const text of ['a = b\n/c/g', 'x = /[/]\\//g.test(a) / 2', 'for (const a of b) c()', 'for (let i = 0, n = a.length; i < n; i++);', 'for (var k in o) if (k) break; else continue', 'a?.b?.[c]?.(d) ?? 1', 'x ? .5 : 1',
        'async (a, { b = 1, ...c }, [d, , e] = []) => { await a; for await (const x of y) z() }', '({ a = 1 } = b)', '({ get a() { return 1 }, set a(v) {}, async *b() {}, get: 1, async, [c + 1]: 2, "d": 3, 4: 5 })',
        'class A extends (b, c) { static #x = 1; static { this.y = 1 } get #z() { return #x in this } static async *m() {} static = 1; get; "q"() {} }', '`a${b + `c${d}`}e` + f`g`', 'label: for (;;) { continue label }',
        'let\nx\n=\n1', 'a\n++b', 'x = function* () { const y = yield; yield* z; yield }', 'import a, { b as c, default as d } from "x"; export { c as default }; export * as e from "y"; import * as g from "z"', 'export default async function () {}',
        'new a.b(c).d(new (e())())', 'if (a) function f() {}', 'var let_ = 1, of = 2, async = 3, get = 4; of = async', 'a = b ? (c, d) : e => f', 'throw new Error(`x`)', 'do x(); while (y) z()', 'x = a ? b : c ? d : e', '#!/usr/bin/env x\na()', 'import.meta.url; import("x")', 'try {} catch {} finally {}',
        'a = { b() {}, c }\n;[1].map(x => x)', 'switch (a) { case 1: case 2: b(); default: c() }', 'x = a < b, c > (d)', 'async\nfunction f() {}', '(async) => 1; async => 2; async x => 3', 'export const { a, b: [c] } = d', 'for (const x of [1, 2]) (y)', 'a ||= b; c **= 2 ** 3 ** 2']) {
        try { parse(text); } catch (e) { check(e instanceof ParseError, `${text}: ${e.stack}`); check(false, `${text}: ${e.message}`); }
    }
    for (const text of ['a b', '(a, b', 'x = <b/>', 'if (', '`a${b', '({ a = 1 })', 'let a: number', '/* a', '"a', 'a = ', '() + 1', '1 = 2', 'import { a }', '} a']) { let e = null; try { parse(text); } catch (x) { e = x; } check(e instanceof ParseError, `${text} was read: ${e && e.stack}`); }
});

test('every token is where it says, and nodes are in one another', () => {
    const text = 'const a = `x${b /* c */}y` + /d/g.e; // f\nif (a) { g(1, "h") }', { body, tokens, comments } = parse(text);
    eq(tokens.map((t) => text.slice(t.start, t.end)), ['const', 'a', '=', '`x${', 'b', '}y`', '+', '/d/g', '.', 'e', ';', 'if', '(', 'a', ')', '{', 'g', '(', '1', ',', '"h"', ')', '}']);
    eq(comments.map((c) => text.slice(c.start, c.end)), ['/* c */', '// f']);
    for (const s of body) walk(s, (n, p) => { check(!p || (n.start >= p.start && n.end <= p.end && n.end > n.start), `${n.type} in ${p && p.type}`); });
});

test('what each name means', () => {
    const text = 'import { q } from "x"; let a = 1; function f(a, { b: c = a } = {}) { var d = a; { let a = d; a++; } return () => a + c + g; } var g; export { f as h }; class K { a = a; static k() { return K; } } o.a; ({ a });';
    const m = analyse(text), at = (what, nth) => m.at(offset(text, what, nth)).binding;
    const top = m.top.names;
    eq([...top.keys()], ['f', 'K', 'q', 'a', 'g']);
    eq(top.get('a').refs.map((r) => r.node.start), [offset(text, 'a = a;') + 4, text.lastIndexOf('a }')]);
    eq([at('a, { b').kind, at('a = d').kind, at('a++') === at('a = d'), at('c + g').kind], ['param', 'let', true, 'param']);
    eq([top.get('g').refs.length, m.exports.map((e) => [e.name, e.local.name]), [...m.globals.keys()]], [1, [['h', 'f']], ['o']]);
    eq([m.at(text.indexOf('o.a') + 2).member, m.at(text.indexOf('return ()') + 1)], [true, null]);
});

test('a name for an expression', () => {
    eq(one(chosen(extractVariable, 'function f(a) {\n    return g(a.b + 1, 2);\n}\n', 'a.b + 1')), 'function f(a) {\n    const made = a.b + 1;\n    return g(made, 2);\n}\n');
    eq(one(chosen(extractVariable, 'y((a, b));\n', '(a, b)')), 'const made = (a, b);\ny(made);\n');
    eq(one(chosen(extractVariable, 'load(a);\n', 'load(a)')), 'const made = load(a);\n');
    refused(chosen(extractVariable, 'const x = a && b.c;\n', 'b.c'), /only reached sometimes/);
    refused(chosen(extractVariable, 'while (a.next()) b();\n', 'a.next()'), /each time round/);
    refused(chosen(extractVariable, 'a.b(1);\n', 'a.b'), /lose `this`/);
    refused(chosen(extractVariable, 'f(g(), a.b);\n', 'a.b'), /may change what it is/);
    refused(chosen(extractVariable, 'const f = (x) => x * 2;\n', 'x * 2'), /no block/);
    refused(chosen(extractVariable, 'let made; f(a + 1);\n', 'a + 1'), /there already/);
    refused(chosen(extractVariable, 'f(a + b * c);\n', 'a + b'), /not one expression/);
    refused(chosen(extractVariable, 'f(abc);\n', 'ab'), /in the middle/);
    eq(one(chosen(extractVariable, 'const x = a && 1 + 2;\n', '1 + 2')), 'const made = 1 + 2;\nconst x = a && made;\n', 'what is always the same may be made always');
});

test('a function out of statements', () => {
    const text = 'function f(list) {\n    let sum = 0;\n    for (const x of list) {\n        sum += x;\n    }\n    return sum;\n}\n';
    eq(one(chosen(extractFunction, text, 'for (const x of list) {\n        sum += x;\n    }')),
        'function f(list) {\n    let sum = 0;\n    sum = made(list, sum);\n    return sum;\n}\n\nfunction made(list, sum) {\n    for (const x of list) {\n        sum += x;\n    }\n    return sum;\n}\n');
    eq(one(chosen(extractFunction, 'async function f(a) {\n    const b = await a.c();\n    const d = b + 1;\n    return b * d;\n}\n', 'const b = await a.c();\n    const d = b + 1;')),
        'async function f(a) {\n    const { b, d } = await made(a);\n    return b * d;\n}\n\nasync function made(a) {\n    const b = await a.c();\n    const d = b + 1;\n    return { b, d };\n}\n');
    eq(one(chosen(extractFunction, 'function f(a) {\n    return a.b * 2 + 1;\n}\n', 'a.b * 2')), 'function f(a) {\n    return made(a) + 1;\n}\n\nfunction made(a) {\n    return a.b * 2;\n}\n');
    const no = (body, what, re) => refused(chosen(extractFunction, `function f(a) {\n${body}\n}\n`, what), re);
    no('if (a) { return 1; }\nb();', 'if (a) { return 1; }', /returns from the function/);
    no('this.b(a);\nc();', 'this.b(a);', /uses this/);
    no('for (;;) { if (a) break; b(); }', 'if (a) break;', /goes out of the selection/);
    no('let n = 0;\nconst g = () => n;\nn++;\nreturn g;', 'n++;', /used by another function/);
});

test('back in its place', () => {
    const at = (text, what, nth) => settle(inline(folder({ '/p/a.js': text }), '/p/a.js', { at: offset(text, what, nth) }));
    eq(one(at('const k = 1 + 2;\nf(k * 3, k, { k });\n', 'k =')), 'f((1 + 2) * 3, 1 + 2, { k: 1 + 2 });\n');
    eq(one(at('function twice(x) {\n    return x * 2;\n}\n\nshow(twice(a + 1), twice(3));\n', 'twice(3')), '\nshow((a + 1) * 2, 3 * 2);\n');
    eq(one(at('const a = 1, v = o.p;\nf(v);\n', 'v)')), 'const a = 1;\nf(o.p);\n');
    refused(at('const v = o.p;\ng();\nf(v);\n', 'v)'), /in between, may change/);
    refused(at('const v = make();\nf(v, v);\n', 'v)'), /used 2 times/);
    refused(at('const v = make();\nh(() => v);\n', 'v)'), /another function/);
    refused(at('let v = 1;\nv = 2;\nf(v);\n', 'v)'), /another value/);
    refused(at('export const v = 1;\nf(v);\n', 'v)'), /exported/);
    refused(at('const o = 1, v = o;\nfunction g(o) { return v; }\n', 'v;', 0), /means something else/);
    refused(at('function g(x) { return x + x; }\ng(h());\n', 'g(h'), /used 2 times/);
});

const LIB = '// lib.js — things.\n\nimport { deep } from \'./sub/deep.js\';\n\nconst SIZE = 3;\n\n// Loads load.\nexport function load(url, how) {\n    return deep(url, how, SIZE);\n}\n\nexport const other = () => load(\'a\', 1);\n';
const FILES = {
    '/p/lib.js': LIB, '/p/sub/deep.js': 'export const deep = (...all) => all;\n', '/p/index.js': "export { load } from './lib.js';\nexport * from './sub/deep.js';\n",
    '/p/use.js': "import { load, other } from './lib.js';\nload('x', 2);\nother({ load });\n", '/p/far/use.js': "import { load as get } from '/index.js';\nimport * as lib from '../lib.js';\nget('y');\nlib.load('z', lib.other());\n",
    '/p/no.js': 'const load = 1;\nshow(load, o.load);\n',
};

test('another name, in every file that has it', () => {
    const project = folder(FILES);
    const plan = settle(rename(project, '/p/use.js', { at: offset(FILES['/p/use.js'], 'load('), to: 'fetchIt' })), after = made(plan);
    eq(Object.keys(after).sort(), ['/p/far/use.js', '/p/index.js', '/p/lib.js', '/p/use.js'], 'from an import, and through another file');
    eq(after['/p/lib.js'], LIB.replace('function load', 'function fetchIt').replace("load('a'", "fetchIt('a'"));
    eq(after['/p/index.js'], FILES['/p/index.js'].replace('load', 'fetchIt'));
    eq(after['/p/use.js'], "import { fetchIt, other } from './lib.js';\nfetchIt('x', 2);\nother({ load: fetchIt });\n");
    eq(after['/p/far/use.js'], "import { fetchIt as get } from '/index.js';\nimport * as lib from '../lib.js';\nget('y');\nlib.fetchIt('z', lib.other());\n");
    eq(plan.unsure.map((p) => [p.file, p.line, p.why]), [['/p/lib.js', 7, 'a comment names it']]);
    for (const c of plan.changes) eq(applied(c.before, c.edits), c.after, 'the edits make the text');
    refused(settle(rename(project, '/p/lib.js', { at: offset(LIB, 'load('), to: 'deep' })), /there already/);
    refused(settle(rename(project, '/p/no.js', { at: FILES['/p/no.js'].lastIndexOf('load'), to: 'x' })), /is a property/);
    refused(settle(rename(project, '/p/no.js', { at: 6, to: 'class' })), /word of the language/);
    eq(made(settle(rename(project, '/p/far/use.js', { at: offset(FILES['/p/far/use.js'], 'get'), to: 'take' })))['/p/far/use.js'].split('\n')[0], "import { load as take } from '/index.js';");
    const taken = folder({ '/p/a.js': 'export const a = 1;\n', '/p/b.js': "import { a } from './a.js';\nconst b = a;\n" });
    eq(made(settle(rename(taken, '/p/a.js', { at: 13, to: 'b' })))['/p/b.js'], "import { b as a } from './a.js';\nconst b = a;\n");
    const typed = folder({ '/p/a.js': 'export const a = 1;\n', '/p/b.ts': "import { a } from './a.js';\nconst b: number = a;\n" });
    refused(settle(rename(typed, '/p/a.js', { at: 13, to: 'b' })), /b\.ts cannot be read/);
    const loose = folder({ '/p/a.js': 'const a = 1;\n', '/p/b.js': 'show(a);\n', '/p/c.html': '<script type="module">import { a } from "./a.js"</script>' });
    eq(settle(rename(loose, '/p/a.js', { at: 6, to: 'b' })).unsure.map((p) => p.file), ['/p/b.js']);
});

test('other parameters, and the callers with them', () => {
    const project = folder(FILES), change = (params, given) => settle(changeSignature(project, '/p/lib.js', { at: offset(LIB, 'load(url'), params, given }));
    eq(settle(signatureOf(project, '/p/use.js', offset(FILES['/p/use.js'], 'load('))), { name: 'load', params: ['url', 'how'] });
    eq(paramsIn('a, { b }, c = 1, ...d'), [{ name: 'a', optional: false }, { name: '{b}', optional: false }, { name: 'c', optional: true }, { name: 'd', optional: true }]);
    refused(change('how, url'), /used as a value in use\.js, line 3/);
    const plain = { ...FILES, '/p/use.js': FILES['/p/use.js'].replace('other({ load })', 'load(load(1, 2), 3)') }, p2 = folder(plain);
    const plan = settle(changeSignature(p2, '/p/use.js', { at: offset(plain['/p/use.js'], 'load('), params: 'how, url, size = 1', given: { size: '10' } })), after = made(plan);
    check(after['/p/lib.js'].includes('function load(how, url, size = 1) {') && after['/p/lib.js'].includes("load(1, 'a', 10)"), after['/p/lib.js']);
    eq(after['/p/use.js'].split('\n').slice(1, 3), ["load(2, 'x', 10);", 'load(3, load(2, 1, 10), 10);']);
    eq(after['/p/far/use.js'].split('\n').slice(2, 4), ["get(undefined, 'y', 10);", "lib.load(lib.other(), 'z', 10);"]);
    refused(settle(changeSignature(p2, '/p/lib.js', { at: offset(LIB, 'load(url'), params: 'url' })), /how is used in it/);
    refused(settle(changeSignature(p2, '/p/lib.js', { at: offset(LIB, 'load(url'), params: 'url, how, size' })), /What do callers give for size/);
    const more = change('url, how, size = 1');
    eq([Object.keys(made(more)), more.unsure.map((u) => u.file)], [['/p/lib.js'], ['/p/use.js']], 'a default at the end leaves callers alone');
    const order = folder({ '/p/a.js': 'function f(a, b) { return a - b; }\nf(g(), h());\n' });
    refused(settle(changeSignature(order, '/p/a.js', { at: 9, params: 'b, a' })), /another order/);
});

test('to another file', () => {
    const project = folder(FILES), at = offset(LIB, 'load(url');
    refused(settle(moveSymbol(project, '/p/lib.js', { at, to: '/p/new/load.js' })), /part of all of lib\.js/);
    const files = { ...FILES, '/p/far/use.js': FILES['/p/far/use.js'].replace("lib.load('z', lib.other())", 'lib.other()') };
    const plan = settle(moveSymbol(folder(files), '/p/lib.js', { at, to: '/p/new/load.js' })), after = made(plan);
    eq(after['/p/new/load.js'], "import { deep } from '../sub/deep.js';\nimport { SIZE } from '../lib.js';\n\n// Loads load.\nexport function load(url, how) {\n    return deep(url, how, SIZE);\n}\n");
    eq(after['/p/lib.js'], "// lib.js — things.\n\nimport { load } from './new/load.js';\n\nexport const SIZE = 3;\n\nexport const other = () => load('a', 1);\n");
    eq(after['/p/use.js'].split('\n').slice(0, 3), ["import { other } from './lib.js';", "import { load } from './new/load.js';", "load('x', 2);"]);
    eq(after['/p/index.js'], "export { load } from './new/load.js';\nexport * from './sub/deep.js';\n");
    check(plan.changes.find((c) => c.file === '/p/new/load.js').fresh && plan.unsure.some((u) => /import each other/.test(u.why)), 'a new file, and a ring');
    refused(settle(moveSymbol(folder({ '/p/a.js': 'let n = 0;\nexport function up() { n++; }\n' }), '/p/a.js', { at: 28, to: '/p/b.js' })), /changes n/);
    refused(settle(moveSymbol(folder({ '/p/a.js': 'export const a = 1;\n', '/p/b.js': 'const a = 2;\n' }), '/p/a.js', { at: 13, to: '/p/b.js' })), /another a, at line 1/);
    const back = folder({ '/p/a.js': 'export const a = 1;\nexport const c = 2;\n', '/p/b.js': "import { a, c } from './a.js';\nshow(a, c);\n" });
    eq(made(settle(moveSymbol(back, '/p/a.js', { at: 13, to: '/p/b.js' }))), { '/p/a.js': 'export const c = 2;\n', '/p/b.js': "import { c } from './a.js';\nshow(a, c);\n\nexport const a = 1;\n" }, 'to a file that used it');
});

test('paths', () => {
    eq([normal('/a/./b/../c.js'), normal('D:\\a\\..\\b'), relativeSource('/p/a/b.js', '/p/c/d.js'), relativeSource('/p/b.js', '/p/c/d.js')], ['/a/c.js', 'D:/b', '../c/d.js', './c/d.js']);
});

done('lib/code refactor');
