// A piece of a file as a program: what goes along, what is looked at, and what comes back.
import { check, eq, test, throws, done, waitRealtime } from '/lib/kit/test.js';
import { parse } from '/lib/code/js/parse.js';
import { looker, show } from '/lib/code/js/look.js';
import { beside, gather, placeOf, prepare, readRun } from '/lib/code/js/scratch.js';

const settle = (promise) => { let state = 0, value, error; Promise.resolve(promise).then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitRealtime(() => state, 'the files'); if (state === 2) throw error; return value; };
// Run here what a scratch run would run elsewhere, and answer [line, name, value].
const values = (text, piece = {}) => {
    const { code, places } = prepare(text, { ...piece, mark: '' }), out = [];
    parse(code);
    const { look, say, end } = looker('', (row) => { const [id, value, n] = JSON.parse(row); out.push([places[id].line, places[id].name, value, n]); });
    new Function('__look', '__say', '__lookEnd', code.replace(/^import .*?; const \{.*?\} = __looker\(.*?\); /, ''))(look, say, end);
    return out.map(([line, name, value]) => [line, name, value]);
};
const at = (text, piece) => ({ from: text.indexOf(piece), to: text.indexOf(piece) + piece.length });

test('values in one line', () => {
    class Point { constructor() { this.x = 1; } get y() { throw new Error('ran'); } }
    const ring = { a: 1 };
    ring.self = ring;
    const cases = [[1, '1'], [-0, '-0'], ['a"b', '"a\\"b"'], [null, 'null'], [undefined, 'undefined'], [[1, , 3], '[1, , 3]'], [{ a: { b: 1 }, 'c-d': 2 }, '{ a: { b: 1 }, "c-d": 2 }'], [new Map([['a', 1]]), 'Map(1) {"a" => 1}'], [new Set([1, 2]), 'Set(2) {1, 2}'], [new Point(), 'Point { x: 1 }'], [ring, '{ a: 1, self: (itself) }'], [new TypeError('no'), 'TypeError: no'], [new Uint8Array([1, 2]), 'Uint8Array(2) [1, 2]'], [{ get a() { throw new Error('ran'); } }, '{ a: (getter) }'], [[], '[]'], [{}, '{}'], [10n, '10n']];
    for (const [value, text] of cases) eq(show(value), text);
    check(show(Array.from({ length: 1e5 }, (x, i) => i)).length < 700 && /100000 in all/.test(show(Array.from({ length: 1e5 }, (x, i) => i))), 'a long one is cut');
});

test('what is looked at', () => {
    eq(values('const a = 2;\nlet b = a * 3\nb += 1;\n(a, b)\nb++;\nif (b > 3) b = 0;\n'), [[1, 'a', '2'], [2, 'b', '6'], [3, 'b', '7'], [4, '(a, b)', '7'], [5, 'b', '8'], [6, 'if', 'true'], [6, 'b', '0']]);
    eq(values('function f(x) {\n  return x + 1\n}\nconst g = () => 1, { c } = { c: 5 };\nf(1) + f(2)\n').map((v) => v[2]), ['{ c: 5 }', '2', '3', '5']);
    eq(values('for (const x of [1, 2]) { x * 2; }\n'), [[1, 'x', '1'], [1, 'x * 2', '2'], [1, 'x', '2'], [1, 'x * 2', '4']]);
    eq(values('console.log("a", { b: 1 });\n'), [[1, 'log', 'a { b: 1 }']]);
    eq(values('{ a: 1, b: [2] }'), [[1, '', '{ a: 1, b: [2] }']], 'an object, not a block');
    eq(values('export const a = 1;\nexport default a + 1;\nexport { a as b };\n').map((v) => v[2]), ['1', '2']);
    const many = values('let n = 0;\nwhile (n < 1000) n += 1;\n');
    check(many.length < 40 && many[many.length - 1][2] === '1000', `${many.length} of a thousand, and the last one`);
});

test('what a piece takes along', () => {
    const text = 'import { x } from "./x.js";\nimport y from "./y.js";\nconst one = 1;\nexport const two = one + 1;\nunasked();\nexport function add(a, b) {\n    const sum = a + b;\n    return sum;\n}\nadd(two, 3);\n';
    const p = prepare(text, at(text, 'add(two, 3);'));
    eq([p.taken.sort(), p.lost], [['add', 'one', 'two'], []]);
    check(!/unasked|\.\/x\.js|export/.test(p.code), p.code);
    eq(p.places, [{ line: 10, kind: 'does', name: 'add(two, 3)' }]);
    eq(p.code.split('\n').findIndex((l) => l.includes('add(two')), 9, 'the line it was');
    eq(values(text, at(text, 'add(two, 3);')), [[10, 'add(two, 3)', '5']]);
    const inner = at(text, 'const sum = a + b;');
    eq(prepare(text, inner).lost.map((l) => [l.name, l.line]), [['a', 6], ['b', 6]]);
    eq(values(text, { ...inner, given: { a: '2', b: 'two' } }).slice(-1), [[7, 'sum', '4']]);
    eq(prepare('x = = 1;\nconst a = 1;', { from: 9, to: 21 }).places.length, 1, 'beside something that is not finished');
    throws(() => prepare('const a = 1;\nlet = = 2;', { from: 13, to: 23 }), /^line 2/, 'the line is the file\'s');
});

test('the files that go along', () => {
    const files = { 'D:/p/a/x.js': 'import "/lib/z.js";\nimport "pack";', 'D:/p/lib/z.js': 'export { x } from "../a/x.js";' };
    const r = settle(gather('D:/p/a/run.js', 'import "./x.js"; import "./none.js";', { read: (f) => files[f] ?? null, resolve: (from, s) => `D:/p${s}` }));
    eq([...r.files], [['D/p/a/run.js', 'import "./x.js"; import "./none.js";'], ['D/p/a/x.js', 'import "../lib/z.js";\nimport "pack";'], ['D/p/lib/z.js', files['D:/p/lib/z.js']]]);
    eq([r.missing, placeOf('/home/a.js')], [['D:/p/a/none.js'], 'home/a.js']);
});

test('what a run said', () => {
    const places = [{ line: 2, kind: 'value', name: 'a' }, { line: 3, kind: 'does', name: 'go()' }, { line: 3, kind: 'said', name: 'log' }];
    const err = 'TypeError: b is null\n    at f (C:\\Temp\\bro-7\\D\\p\\a.x.js:3:20)\n\nC:/Temp/bro-7/D/p/a.x.js:3:20 in f\n  3 | __look(1,(go(b.c)))\n               ^\n    b = null\n      written at C:/Temp/bro-7/D/p/a.x.js:2\n';
    const r = readRun('@[0,"1",1]\n@[0,"2",2]\n@[1,"undefined",1]\nfrom elsewhere\n@[2,"hello",1]\n@[0,"cut', err, { mark: '@', places, folder: 'bro-7', entry: 'D/p/a.x.js', file: 'a.js', code: 1 });
    eq(r.events.map((e) => [e.line, e.kind, e.text, e.n]), [[2, 'value', '1', 1], [2, 'value', '2', 2], [0, 'printed', 'from elsewhere', 1], [3, 'said', 'hello', 1]]);
    eq(r.error, { message: 'TypeError: b is null', line: 3, notes: ['b = null', '  written at a.js:2'] });
    eq([...beside(r.events, r.error)], [[2, 'a = 2 (2 times)'], [3, 'hello   TypeError: b is null']]);
    eq(readRun('', '', { mark: '@', places, folder: 'x', entry: 'e', file: 'f' }), { events: [], error: null });
});

done('lib/code scratch');
