// Code looked for by its form, and other code put in its place: what fits, what stays of the layout and
// the comments, and what is said when a change may do more than it looks. And plans as patches.
import { check, eq, test, throws, done, waitRealtime } from '/lib/kit/test.js';
import { readPattern, replace, search } from '/lib/code/js/pattern.js';
import { projectOf } from '/lib/code/js/project.js';
import { applied } from '/lib/code/js/refactor.js';
import { Names } from '/lib/code/names.js';
import { editsBetween, patchOf, patchText } from '/lib/code/patch.js';

const settle = (promise, what = 'the plan') => { let state = 0, value, error; Promise.resolve(promise).then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitRealtime(() => state, what); if (state === 2) throw error; return value; };
const folder = (files) => { const names = new Names({ read: (f) => files[f] ?? null }); names.setFiles(Object.keys(files)); settle(names.whole(), 'the index'); return projectOf(names, { root: '/p' }); };
const found = (text, pattern, options) => settle(search(folder({ '/p/a.js': text }), pattern, options)).places;
const plan = (text, pattern, to, options) => settle(replace(folder({ '/p/a.js': text }), pattern, to, options));
const after = (text, pattern, to, options) => { const p = plan(text, pattern, to, options); check(!p.refused, `${pattern} in ${text}: ${p.refused}`); return p.changes[0].after; };
const becomes = (text, pattern, to, want, options) => eq(after(text, pattern, to, options), want, `${pattern} to ${to}`);

test('what fits a pattern', () => {
    const texts = (text, pattern, options) => found(text, pattern, options).map((p) => p.text);
    eq(texts('foo(1, 2); foo(a, b + 1); foo(1); bar.foo(1, 2); new foo(1, 2);', 'foo($a, $b)'), ['foo(1, 2)', 'foo(a, b + 1)']);
    eq(found('foo( x /* c */ , "y")', 'foo($a, $b)')[0].names, { a: 'x', b: '"y"' });
    eq(texts('a.b === a.b; a.b === a.c; (a.b) === a . b', '$x === $x').length, 2, 'one name is one thing');
    eq(texts('f(); f(1); f(1, 2, 3)', 'f($...all)').length, 3);
    eq(found('f(1, 2, g(3))', 'f($first, $...rest)')[0].names, { first: '1', rest: '2, g(3)' });
    eq(texts("say('x'); say(\"x\"); say('y'); say(`x`)", "say('x')").length, 2, 'quotes do not matter');
    eq(texts('x = { a: 1, b: 2 }; y = { a: 1 }', '{ a: $a, $...more }').length, 2);
    eq(texts('if (a) return; if (b) { return; } if (c) return 1;', 'if ($c) return;'), ['if (a) return;']);
    eq(texts('function f() { const a = g(); use(1); return a; }', 'const $a = $v; $...between; return $a;'), ['const a = g(); use(1); return a;']);
    eq(texts('list.map((x) => x.id); list.map((x) => y.id); list.map(function (x) { return x.id; })', '$l.map(($x) => $x.$key)').length, 1);
    eq(texts('foo; o.foo; ({ foo: 1 }); foo()', 'foo').length, 2, 'a name, and not a property');
    eq(texts('a = $(b); $el.c', '$($x)').length, 1, '$ alone is a name like others');
    for (const [pattern, re] of [['$x', /fits everything/], ['foo(', /cannot be read/], ['', /is empty/], ['f($a, $...a)', /one thing and a list/]]) throws(() => found('foo(1)', pattern), re, pattern);
    eq([...readPattern('foo({ $a, b: $...c })').names], [['a', false], ['c', true]]);
});

test('with conditions', () => {
    const text = "on('a', f); on(name, () => 1); on('b', g()); on(`c`, null, true);", kinds = (where) => found(text, 'on($what, $fn, $...more)', { where }).map((p) => p.names.what);
    eq(kinds({ what: 'string' }), ["'a'", "'b'", '`c`']);
    eq(kinds({ what: '!string' }), ['name']);
    eq(kinds({ fn: 'function' }), ['name']);
    eq(kinds({ fn: ['call', /null/] }), ["'b'", '`c`']);
    eq(kinds({ more: 1 }), ['`c`']);
    eq(kinds({ what: ({ type, text: t }) => type === 'Literal' && t.includes('a') }), ["'a'"]);
    throws(() => kinds({ what: 'strange' }), /not a condition/, 'an unknown one');
    throws(() => kinds({ other: 'string' }), /has no \$other/, 'an unknown name');
    const nest = 'function a() { load(1); } class B { m() { load(2); } } if (x) load(3);';
    eq(found(nest, 'load($n)', { inside: 'function $f($...p) { $...body }' }).map((p) => p.names.n), ['1']);
    eq(found(nest, 'load($n)', { outside: 'if ($c) $s;' }).map((p) => p.names.n), ['1', '2']);
    const files = { '/p/lib/x.js': 'export function go(a) {}\ngo(0);\n', '/p/a.js': "import { go } from './lib/x.js';\ngo(1);\n", '/p/b.js': "import { go as run } from '/lib/x.js';\nrun(2); go(3);\n", '/p/c.js': 'function go() {}\ngo(4);\n' };
    eq(settle(search(folder(files), 'go($n)', { from: { go: 'lib/x.js' } })).places.map((p) => p.names.n), ['1', '2', '0'], 'the one of a file, whatever it is called');
    eq(settle(search(folder({ ...files, '/p/d.ts': 'let a: number = go(5);' }), 'go($n)')).unread.map((u) => u.file), ['/p/d.ts']);
});

test('what replaces it', () => {
    becomes('foo(a, 1 + 2);\nfoo(b, c);\n', 'foo($a, $b)', 'bar({ $a, $b })', 'bar({ a, b: 1 + 2 });\nbar({ a: b, b: c });\n');
    becomes('x = foo(foo(1, 2), 3);', 'foo($a, $b)', 'bar($b, $a)', 'x = bar(3, bar(2, 1));');
    becomes('x = foo(foo(1, 2), 3);', 'foo($a, $b)', 'bar({ $a, $b })', 'x = bar({ a: bar({ a: 1, b: 2 }), b: 3 });');
    becomes('f(1); f(); f(1, 2)', 'f($...all)', 'g(o, $...all)', 'g(o, 1); g(o); g(o, 1, 2)');
    becomes('x = mul(a + b, c);', 'mul($a, $b)', '$a * $b', 'x = (a + b) * c;');
    becomes('x = add(a, b) * 2;', 'add($a, $b)', '$a + $b', 'x = (a + b) * 2;');
    becomes('x = id(a + b) * 2; y = id(c);', 'id($a)', '$a', 'x = (a + b) * 2; y = c;');
    becomes('if (a) { go(1); }\nstop();\n', 'if ($c) { $...body }', 'when($c, () => { $...body });', 'when(a, () => { go(1); });\nstop();\n');
    becomes('log(1);\nrun();\n    log(2);\n', 'log($x)', '', 'run();\n');
    becomes('show(size, { size, o: o.size });', 'size', 'width', 'show(width, { size: width, o: o.size });');
    becomes('for (const x of a) f(x);', 'f($x)', 'g($x);', 'for (const x of a) g(x);');
    check(plan('x = f(1);', 'f($x)', 'g($x); h();').refused, 'statements where a value stands');
    throws(() => plan('f(1)', 'f($x)', 'g($y)'), /which the pattern has not/, 'a name that is not there');
    check(/Nothing fits/.test(plan('f(1)', 'g($x)', 'h($x)').refused), 'nothing to change');
});

test('the layout and the comments stay', () => {
    becomes('foo(\n    a, // the first\n    b,\n);\n', 'foo($a, $b)', 'bar($a, $b)', 'bar(\n    a, // the first\n    b,\n);\n');
    becomes('foo(\n    a, // the first\n    b,\n);\n', 'foo($a, $b)', 'bar({ $a, $b })', 'bar({\n    a, // the first\n    b,\n});\n');
    becomes('get(u, (x) => {\n    // Use it.\n    use(x);\n});\n', 'get($u, $fn)', 'load($u).then($fn)', 'load(u).then((x) => {\n    // Use it.\n    use(x);\n});\n');
    const lost = plan('    foo(/* why */ a);\n', 'foo($x)', '$x.foo()');
    check(lost.changes[0].after.includes('/* why */') && lost.changes[0].after.includes('a.foo();') && lost.unsure.some((u) => /comment/.test(u.why)), JSON.stringify(lost));
});

test('imports, and what a change may do besides', () => {
    const files = { '/p/old.js': 'export const foo = 1;\n', '/p/new.js': 'export const bar = 1;\n', '/p/a.js': "import { foo } from './old.js';\nfoo(1);\n", '/p/sub/b.js': "import { foo, more } from '../old.js';\nfoo(2);\nmore(foo);\n" };
    const p = settle(replace(folder(files), 'foo($x)', 'bar($x)', { imports: { bar: '/p/new.js' } })), made = Object.fromEntries(p.changes.map((c) => [c.file, c.after]));
    eq(made['/p/a.js'], "import { bar } from './new.js';\nbar(1);\n", 'one import for another');
    eq(made['/p/sub/b.js'], "import { foo, more } from '../old.js';\nimport { bar } from '../new.js';\nbar(2);\nmore(foo);\n", 'one that is still used stays');
    const why = (text, pattern, to) => plan(text, pattern, to).unsure.map((u) => u.why).join('; ');
    check(/zork is not known/.test(why('f(1)', 'f($x)', 'zork($x)')), 'a name that is not there');
    check(/no longer done/.test(why('f(g(), 1)', 'f($a, $b)', 'f($b)')), 'a call that is left out');
    check(/done 2 times/.test(why('f(g())', 'f($a)', 'f($a, $a)')), 'one that is done twice');
    check(/when the function round it/.test(why('f(g())', 'f($a)', 'f(() => $a)')), 'one that is done later');
    check(/before what it was done after/.test(why('f(g(), h())', 'f($a, $b)', 'f($b, $a)')), 'another order');
    eq(why('f(a, b)', 'f($a, $b)', 'f($b, $a)'), '', 'names in another order are the same');
    check(/declares, is another x/.test(plan('const x = 1; f(x);', 'f($a)', 'f((x) => $a)').refused), 'a name that would mean something else');
});

test('as a patch', () => {
    const before = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join('\n') + '\n', next = before.replace('line 3\n', 'line three\n').replace('line 18\n', '');
    eq(patchText('a.txt', before, next), '--- a/a.txt\n+++ b/a.txt\n@@ -1,6 +1,6 @@\n line 1\n line 2\n-line 3\n+line three\n line 4\n line 5\n line 6\n@@ -15,6 +15,5 @@\n line 15\n line 16\n line 17\n-line 18\n line 19\n line 20\n');
    eq(patchText('b.txt', null, 'x\n'), '--- /dev/null\n+++ b/b.txt\n@@ -0,0 +1 @@\n+x\n');
    eq(patchText('b.txt', 'x', 'x\n'), '--- a/b.txt\n+++ b/b.txt\n@@ -1 +1 @@\n-x\n\\ No newline at end of file\n+x\n');
    eq(patchText('b.txt', 'x\n', 'x\n'), '');
    check(patchOf(plan('foo(1);\n', 'foo($a)', 'bar($a)'), (f) => f.slice(3)).startsWith('--- a/a.js\n+++ b/a.js\n@@ -1 +1 @@\n-foo(1);\n+bar(1);\n'), 'a plan');
    for (const [a, b] of [[before, next], ['', 'x'], ['a\nb', 'a'], ['a', 'a\nb\n'], ['a\nb\nc', 'c'], ['x\ny\n', '']]) eq(applied(a, editsBetween(a, b)), b, 'edits that make one of the other');
});

done('lib/code pattern');
