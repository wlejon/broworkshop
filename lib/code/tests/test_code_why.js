// Finding faults: stacks read, values followed back to where they came from, the commit and the change that did it, inputs made
// small, calls told line by line, and changes that no test notices.
import { check, eq, test, throws, done, waitRealtime } from '/lib/kit/test.js';
import { looker } from '/lib/code/js/look.js';
import { parse } from '/lib/code/js/parse.js';
import { prepare } from '/lib/code/js/scratch.js';
import { firstBad, guilty, piecesOf, withPieces } from '/lib/code/why/bisect.js';
import { alike, faultOf } from '/lib/code/why/fault.js';
import { fewest } from '/lib/code/why/fewer.js';
import { changesTo, holes, pickChanges, sayHoles } from '/lib/code/why/holes.js';
import { why } from '/lib/code/why/index.js';
import { shrink } from '/lib/code/why/shrink.js';
import { problemOf, readStack, textOfError } from '/lib/code/why/stack.js';
import { calledBy, foldValues, functionsNamed, readTrace, sayTrace, traceOf } from '/lib/code/why/trace.js';

const settle = (promise, what = 'the answer') => { let state = 0, value, error; Promise.resolve(promise).then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitRealtime(() => state, what); if (state === 2) throw error; return value; };
const text = (...lines) => lines.join('\n') + '\n';
const frames = (r) => r.frames.map((f) => [f.name, f.file, f.line]);

// ── Stacks ──────────────────────────────────────────────────────────────────

test('a stack of JavaScript', () => {
    const r = readStack("TypeError: Cannot read properties of null (reading 'c')\n    at go (C:\\p\\a.js:3:14)\n    at async Pile.add (file:///C:/p/b.js:7:5)\n    at Array.map (<anonymous>)\n    at new Foo (/app/c.js:1:2)\n    at C:/p/d.js:9:1\n");
    eq([r.message, frames(r), r.hidden], ["TypeError: Cannot read properties of null (reading 'c')", [['go', 'C:\\p\\a.js', 3], ['Pile.add', 'C:/p/b.js', 7], ['Foo', '/app/c.js', 1], ['', 'C:/p/d.js', 9]], 1]);
    eq(problemOf(r.message), { how: 'member', expr: '', prop: 'c', value: 'null' });
    const told = readStack('TypeError: b is null\n    at f (a.js:3:20)\n\na.js:3:20 in f\n  3 | go(b.c)\n             ^\n    b = null\n      written at a.js:2\n');
    eq([frames(told), told.frames[0].values], [[['f', 'a.js', 3]], [{ name: 'b', value: 'null', file: 'a.js', line: 2 }]], 'with what bronze explains');
    const cause = readStack(textOfError(Object.assign(new Error('outer'), { stack: 'Error: outer\n    at f (a.js:1:1)', cause: Object.assign(new Error('inner'), { stack: 'Error: inner\n    at g (b.js:2:2)' }) })));
    eq([cause.message, frames(cause), cause.also.map((a) => [a.title, a.frames[0].line])], ['Error: outer', [['f', 'a.js', 1]], [['Error: inner', 2]]]);
});

test('stacks of Python, Go and C++', () => {
    const py = readStack("Traceback (most recent call last):\n  File \"run.py\", line 9, in <module>\n    start()\n  File \"run.py\", line 5, in start\n    return x.y\n           ^^^\nAttributeError: 'NoneType' object has no attribute 'y'\n");
    eq([py.message, frames(py)], ["AttributeError: 'NoneType' object has no attribute 'y'", [['start', 'run.py', 5], ['<module>', 'run.py', 9]]]);
    eq([problemOf(py.message).prop, problemOf(py.message).value], ['y', 'None']);
    const go = readStack('panic: runtime error: index out of range [5] with length 3\n\ngoroutine 1 [running]:\nmain.(*T).pick(0xc000012345, 0x5)\n\t/p/main.go:12 +0x1d\nmain.main()\n\t/p/main.go:20 +0x2a\nexit status 2\n');
    eq([go.message, frames(go)], ['panic: runtime error: index out of range [5] with length 3', [['main.(*T).pick', '/p/main.go', 12], ['main.main', '/p/main.go', 20]]]);
    eq(problemOf(go.message), { how: 'index', expr: '', prop: '', value: 'too short for 5: its length is 3' });
    const gdb = readStack('Program received signal SIGSEGV, Segmentation fault.\n#0  0x0000555 in pick (list=0x0, n=5) at src/a.cpp:12\n#1  main () at src/a.cpp:20\n');
    eq([frames(gdb), gdb.frames[0].values, problemOf(gdb.message).value], [[['pick', 'src/a.cpp', 12], ['main', 'src/a.cpp', 20]], [{ name: 'list', value: '0x0' }, { name: 'n', value: '5' }], 'null']);
    const asan = readStack('==1==ERROR: AddressSanitizer: heap-use-after-free on address 0x60 at pc 0x55\nREAD of size 4 at 0x60 thread T0\n    #0 0x55 in use(int*) /p/a.cpp:9:12\n    #1 0x56 in main /p/a.cpp:20:3\n    #2 0x7f in __libc_start_main (/lib/x86/libc.so.6+0x2)\n\nfreed by thread T0 here:\n    #0 0x57 in operator delete(void*) (/p/a.out+0x1)\n    #1 0x58 in drop(int*) /p/a.cpp:5:2\n');
    eq([frames(asan), asan.also.map((a) => [a.title, a.frames[0].name]), problemOf(asan.message).value], [[['use', '/p/a.cpp', 9], ['main', '/p/a.cpp', 20]], [['freed by thread T0 here:', 'drop']], 'no longer there']);
    const none = readStack('  FAIL two: at lib.js:3:5\n');
    eq([none.told, none.frames.map((f) => [f.file, f.line])], [false, [['lib.js', 3]]]);
});

// ── Why ─────────────────────────────────────────────────────────────────────

const FILES = {
    '/p/use.js': text("import { find } from './lib.js';", '', 'export function area(shape, scale = 1) {', '    const { width } = shape.size;', '    return width * scale;', '}', '', 'export function total(list) {', "    const one = find(list, 'a');", '    const big = list.find((x) => x.big);', '    return area(big) + area(one, 2);', '}'),
    '/p/store.py': text('class Store:', '    def __init__(self, path=None):', '        self.path = path', '        self.rows = {}', '', '    def get(self, key):', '        row = self.rows.get(key)', '        return row.value'),
    '/p/a.cpp': text('int pick(Node* list, int n) {', '    return list->items[n];', '}', 'int main() {', '    Node* none = nullptr;', '    return pick(none, 5);', '}'),
};
const explain = (stack, more = {}) => settle(why(stack, { open: async (file) => (FILES[file] ? { file, text: FILES[file] } : null), ...more }));
const trail = (s) => s.trail.map((p) => [p.how, p.line]);

test('a value followed back over its callers', () => {
    const r = explain("TypeError: Cannot read properties of undefined (reading 'size')\n    at area (/p/use.js:4:29)\n    at total (/p/use.js:11:12)\n    at node:internal/main:1:1\n", {
        history: async ({ line, from, to }) => ({ line: { hash: 'abcdef0123456', time: 86400000, subject: `Lines ${from} to ${to}`, author: 'A' }, commits: [{ hash: 'fedcba9876543', time: 0, subject: `Before ${line}`, author: 'B' }] }),
        tests: async ([p]) => ({ tests: [{ file: `test_${p.line}.js`, distance: 1 }], more: false }),
    });
    eq([r.frames.map((f) => [f.name, f.line, f.declaration.line]), r.outside], [[['area', 4, 3], ['total', 11, 8]], 1]);
    const [s] = r.frames[0].suspects;
    eq([s.expr, s.checked, trail(s)], ['shape', 0, [['given', 3], ['gives', 11], ['assigned', 10]]]);
    check(/big = list\.find\(\(x\) => x\.big\), and find\(\) answers undefined when nothing fits/.test(r.text), r.text);
    check(/abcdef012, 1970-01-02: Lines 3 to 6/.test(r.text) && /Tests that reach it: test_4\.js/.test(r.text) && />\s+4 {2} {4}const \{ width \} = shape\.size;/.test(r.text), r.text);
});

test('in Python and C++, and in a file that is another by now', () => {
    const py = explain("Traceback (most recent call last):\n  File \"/p/store.py\", line 8, in get\n    return row.value\nAttributeError: 'NoneType' object has no attribute 'value'\n"), [row] = py.frames[0].suspects;
    eq([py.frames[0].declaration.name, row.expr, trail(row)], ['Store.get', 'row', [['assigned', 7]]]);
    check(/get\(\) answers None/.test(row.trail[0].nothing), JSON.stringify(row));
    const cpp = explain('Program received signal SIGSEGV, Segmentation fault.\n#0  pick (list=0x0, n=5) at /p/a.cpp:2\n#1  main () at /p/a.cpp:6\n'), [list] = cpp.frames[0].suspects;
    eq([list.expr, list.value, trail(list)], ['list', '0x0', [['given', 1], ['gives', 6], ['assigned', 5]]]);
    const old = explain('Error: x\n    at total (/p/use.js:5:1)\n');
    eq([old.frames[0].moved, old.frames[0].line], [true, 8]);
    check(/another version/.test(old.text), old.text);
    check(/None of its 1 frame is in a file of this folder/.test(explain('Error: x\n    at a (/q/z.js:1:1)\n').text), 'nothing of the folder');
});

test('two runs that fail of the same', () => {
    const a = faultOf({ code: 1, error: 'TypeError: b is null\n    at f (/tmp/a1/x.js:3:20)\n' }), b = faultOf({ code: 1, error: 'TypeError: b is null\n    at g (/tmp/b2/x.js:9:2)\n' }), c = faultOf({ code: 1, error: 'SyntaxError: no\n    at x.js:1:1\n' });
    eq([alike(a, b), alike(a, c), alike(a, faultOf({ code: 0 }))], [true, false, false]);
    const one = faultOf({ code: 1, text: '  FAIL one: 3 is not 4\n  FAIL two: x\n' }), two = faultOf({ code: 1, text: '  FAIL two: y\n' });
    eq([one.names, alike(one, two), alike(two, a)], [['one', 'two'], true, false]);
    check(faultOf({ code: 1, error: 'a.cpp:3:1: error: no such thing\n' }).broken, 'it could not be built');
});

// ── Which commit ────────────────────────────────────────────────────────────

test('the first bad commit, in a line and over a merge', () => {
    const line = Array.from({ length: 100 }, (x, i) => ({ hash: `c${i}`, parents: [i ? `c${i - 1}` : 'good'] })), number = (h) => Number(h.slice(1));
    const r = settle(firstBad(line, 'c99', async (h) => (number(h) >= 37 ? 'bad' : 'good')));
    eq([r.hash, r.others], ['c37', []]);
    check(r.tried.length <= 7, `${r.tried.length} runs`);
    const forked = [{ hash: 't', parents: ['m'] }, { hash: 'm', parents: ['a', 'b'] }, { hash: 'a', parents: ['good'] }, { hash: 'b', parents: ['good'] }];
    eq(settle(firstBad(forked, 't', async (h) => (h === 'a' ? 'good' : 'bad'))).hash, 'b');
    const unsure = settle(firstBad(line.slice(0, 10), 'c9', async (h) => (h === 'c5' ? 'skip' : number(h) >= 5 ? 'bad' : 'good')));
    eq([unsure.hash, unsure.others], ['c6', ['c5']]);
});

test('which declaration of a commit does it', () => {
    const before = text('function one() { return 1; }', 'function two() { return 2; }', 'function three() { return 3; }'), files = [{ file: 'a.js', before, after: before.replace('return 1', 'return 10').replace('return 2', 'return 20').replace('return 3', 'return 30') }, { file: 'b.js', before: null, after: 'x();\n' }];
    eq(piecesOf(files).map((p) => [p.file, p.name, p.line, p.how]), [['a.js', 'one', 1, 'changed'], ['a.js', 'two', 2, 'changed'], ['a.js', 'three', 3, 'changed'], ['b.js', '', 1, 'new']]);
    eq([...withPieces(files, [piecesOf(files)[1]])], [['a.js', before.replace('return 2', 'return 20')], ['b.js', null]]);
    const r = settle(guilty(files, async (texts) => /10/.test(texts.get('a.js')) && /30/.test(texts.get('a.js'))));
    eq([r.pieces.map((p) => p.name), r.sure], [['one', 'three'], true]);
    check(!settle(guilty(files, async () => false)).sure, 'when all of it does not fail either');
});

// ── The smallest ────────────────────────────────────────────────────────────

test('the fewest things', () => {
    let asked = 0;
    eq(settle(fewest(Array.from({ length: 64 }, (x, i) => i), async (l) => { asked++; return l.includes(3) && l.includes(50); })), [3, 50]);
    check(asked < 60, `${asked} times`);
    eq(settle(fewest([1, 2], async () => true)), []);
});

test('inputs made small', () => {
    const small = (input, re, options) => settle(shrink(input, async (t) => re.test(t), options), 'the smallest');
    const json = small('{\n  "a": [1, 2, { "b": null, "c": "long text" }],\n  "d": { "e": 5 }\n}\n', /null/, { file: 'x.json' });
    eq([json.text, json.how, json.done], ['null', 'json', true]);
    const js = small(text('// A comment.', 'function unused() { return 1; }', 'const data = [1, 2, 3];', 'for (const x of data) {', "    if (x > 1) { log('big', x); crash(x, { deep: [x, 2] }); }", '}'), /\bcrash\(/, { file: 'a.js' });
    eq([js.text, js.how, js.from.lines, js.to.lines], ['crash()', 'js', 6, 1]);
    const cpp = small(text('#include <vector>', 'int helper(int a) { return a; }', 'int main() {', '    int x = helper(3);', '    if (x) { boom(x); }', '    return 0;', '}'), /boom\(/, { file: 'a.cpp' });
    check(cpp.how === 'braces' && cpp.text === 'boom(', cpp.text);
    eq(small(text('import os', '', 'def a():', '    return 1', '', 'def b(x):', '    if x:', '        for y in x:', '            boom(y)', '    return 2'), /boom\(y\)/, { file: 'a.py' }).text, 'boom(y)');
    const lines = small(`${'nothing\n'.repeat(50)}it is BAD here\n${'nothing\n'.repeat(50)}`, /BAD/, { file: 'a.txt' });
    eq([lines.text, lines.how], ['BAD', 'lines']);
    const some = small('nothing\n'.repeat(50) + 'BAD\n', /BAD/, { file: 'a.txt', most: 3 });
    eq([some.done, some.runs], [false, 3]);
    throws(() => small('a', /b/, {}), /does not fail as it is/);
});

test('what is small is still a program', () => {
    const bodies = [], r = settle(shrink(text('class A {', '    #n = 1;', '    get(x) { try { return this.find(x ? 1 : 2); } finally { x = 0; } }', '}', 'export const a = new A(), b = async (y) => { switch (y) { case 1: await a.get(y); break; default: bad(y); } };'), async (t) => { bodies.push(t); return /bad\(/.test(t); }, { file: 'a.js' }));
    for (const t of bodies) parse(t);
    eq(r.text, 'bad()');
});

// ── Line by line ────────────────────────────────────────────────────────────

const SUM = text('const STEP = 2;', 'export function sum(list, more = 0) {', '    let all = more;', '    for (const x of list) {', '        all += x * STEP;', '    }', '    if (all > 1000) {', "        note('large');", '    }', '    return all;', '}', 'function note(t) {', '    all.push(t);', '}', 'const all = [];', 'export const twice = (n) => n * 2;', 'class Pile {', '    items = [];', '    add(one) { this.items.push(one); return this; }', '    get size() { return this.items.length; }', '}');
// Run here what bronze would run.
const traced = (call, options) => {
    const p = traceOf(SUM, call, options), { code, places } = prepare(p.text, { from: p.from, to: p.to, into: p.into, mark: '' }), events = [];
    parse(code);
    const { look, say, end } = looker('', (row) => { const [id, value, n] = JSON.parse(row), at = places[id]; if (!(at.kind === 'does' && value === 'undefined')) events.push({ ...at, text: value, n }); });
    new Function('__look', '__say', '__lookEnd', code.replace(/^import .*?; const \{.*?\} = __looker\(.*?\); /, ''))(look, say, end);
    const r = readTrace(p, { events, places });
    return { ...r, text: sayTrace(r, p) };
};
const values = (r, line) => r.lines.find((l) => l.line === line).values.map((v) => [v.name, v.value]);

test('a call told line by line', () => {
    const r = traced('sum([1, 2, 3])');
    eq([r.result, r.calls, r.given], ['12', 1, '{ list: [1, 2, 3], more: 0 }']);
    eq([3, 4, 5, 7, 10].map((l) => values(r, l)), [[['all', '0']], [['x', '1, 2, 3']], [['all', '2, 6, 12']], [['if', 'false']], [['return', '12']]]);
    eq(r.lines.filter((l) => l.ran === false).map((l) => l.line), [8], 'what was never reached');
    check(/note\('large'\);\s+\| never ran/.test(r.text) && /all \+= x \* STEP;\s+\| all = 2, 6, 12/.test(r.text), r.text);
    const long = traced('sum(Array.from({ length: 50 }, (x, i) => i))');
    eq(values(long, 4), [['x', '0, 1, 2, 3, 4 ... 49 (50 times)']]);
    eq(long.lines.find((l) => l.line === 8).ran, true);
});

test('arrow functions and methods', () => {
    const r = traced('twice(4)');
    eq([r.result, values(r, 16)], ['8', [['given', '{ n: 4 }'], ['return', '8']]]);
    const add = traced('new Pile().add(1).add(2).size', { of: 'Pile.add' });
    eq([add.result, add.calls, values(add, 19)[0]], ['2', 2, ['given', '{ one: 1 }, { one: 2 }']]);
    eq([calledBy('await load(1)'), calledBy('new Pile().add(1)'), calledBy('new Pile()'), calledBy('a + b')], ['load', 'add', 'Pile.constructor', '']);
    eq(functionsNamed(SUM, 'Pile.add').map((f) => [f.within, f.line]), [['Pile', 19]]);
    throws(() => traceOf(SUM, 'nothing()'), /There is no function nothing/);
    eq(foldValues(Array.from({ length: 10 }, (x, i) => ({ text: String(i), n: i + 1 }))), '0, 1, 2 ... 9 (10 times)');
    eq(foldValues([1, 2, 3].map((n) => ({ text: '"a"', n }))), '"a" (3 times)');
});

// ── What no test notices ────────────────────────────────────────────────────

const BIG = text('export function big(n) {', '    if (n >= 10) return true;', '    save(n);', '    return false;', '}');
test('changes that tests let pass', () => {
    const ask = async (t) => { const big = new Function('save', `${t.replace('export ', '')}; return big;`)(() => {}); return big(9) === false && big(20) === true ? 'passed' : 'noticed'; };
    const r = settle(holes(BIG, 'a.js', ask));
    eq([r.tried, r.noticed, r.broken, r.holes.map((h) => [h.line, h.kind])], [7, 4, 0, [[2, 'edge'], [2, 'value'], [3, 'left out']]]);
    const said = sayHoles(r, 'a.js');
    check(/^The tests let 3 of 7 changes to a\.js pass\./.test(said) && said.includes('big, line 2: `n >= 10` has > for >=') && said.includes('big, line 3: `save(n)` is left out'), said);
    const none = settle(holes(BIG, 'a.js', async () => 'passed', { most: 3 }));
    eq([none.tried, none.left, none.untested], [3, 4, ['big']]);
    check(/Of big they noticed nothing/.test(sayHoles(none, 'a.js')), sayHoles(none, 'a.js'));
    throws(() => settle(holes(BIG, 'a.js', ask, { name: 'small' })), /nothing to change in small/);
});

test('changes to each language', () => {
    const all = (t, file) => { const list = changesTo(t, file); return list.map((c) => t.slice(0, c.from) + c.text + t.slice(c.to)); };
    const has = (list, ...parts) => { for (const p of parts) check(list.some((t) => t.includes(p)), `${p} is in none of\n${list.join('\n--\n')}`); };
    has(all(text('def big(n):', '    if n >= 10:', '        return n + 1', '    save(n)', '    return None'), 'a.py'), 'if n > 10:', 'if True:', 'if False:', 'n - 1', '    pass\n', '        return None\n    save(n)', 'n + 2');
    const cpp = text('int big(int n) {', '    if (n >= 10) { save(n); }', '    std::vector<int> v;', '    v.push_back(n);', '    return n - 1;', '}');
    has(all(cpp, 'a.cpp'), 'if (true || (n >= 10))', 'n > 10', 'n + 1', '    ;\n    return');
    eq(changesTo(cpp, 'a.cpp').filter((c) => c.line === 3), [], 'a template is no comparison');
    has(all('package main\n\nfunc big(n int) int {\n\tif n >= 10 {\n\t\tsave(n)\n\t}\n\treturn n * 2\n}\n', 'a.go'), 'if true || (n >= 10) {', 'if false && (n >= 10) {', '\t\t\n\t}', 'n / 2');
    for (const t of all(SUM, 'a.js')) parse(t);
    const picked = pickChanges(changesTo(SUM, 'a.js'), 5);
    check(new Set(picked.map((c) => c.name)).size >= 4, `some of each: ${picked.map((c) => c.name)}`);
    throws(() => changesTo('a', 'a.txt'), /is not JavaScript/);
});

done('lib/code why');
