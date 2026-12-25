// The index of names, what test runners print, and the parts an agent's calls are made of.
import { check, eq, test, throws, done, waitRealtime } from '/lib/kit/test.js';
import { Agent, editsOf, hunksOf, offsetOf } from '/lib/code/agent.js';
import { Doc } from '/lib/code/document.js';
import { language } from '/lib/code/lexer.js';
import { Names } from '/lib/code/names.js';
import { definitions, givenIn, isGiven, ownerOf, parseCall, sites, skim } from '/lib/code/skim.js';
import { readReport } from '/lib/code/testreport.js';

const settle = (promise, what) => { let state = 0, value, error; Promise.resolve(promise).then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitRealtime(() => state, what); if (state === 2) throw error; return value; };
const all = (generator) => { for (;;) { const r = generator.next(); if (r.done) return r.value; } };
const read = (text, name) => { const s = all(skim(text, name)); return { s, defs: all(definitions(s, language(name))) }; };

const JS = [
    'import { load } from "./x.js";', '// load(null) in a comment', 'const s = "load(null)";', 'function start(url) {', '    load(null, url);', '    let what = null;', '    load(what);',
    '    return `${load(url || null)} load(null)`;', '}', 'class Reader {', '    read(a, b) { return load(a); }', '    again() {', '        this.load = load;', '    }', '}', 'load = 3;', '',
].join('\n');
const PY = ['def save(path, mode=None):', '    """save(None)"""', '    return open(path)', 'def main():', '    save("x", None)', '    save(*parts)', ''].join('\n');

test('what a file defines, and where', () => {
    const { defs } = read(JS, 'javascript');
    eq(defs.map((d) => [d.name, d.kind, d.line, d.end, d.within]), [['s', 'variable', 2, 2, ''], ['start', 'function', 3, 8, ''], ['Reader', 'class', 9, 14, ''], ['read', 'method', 10, 10, 'Reader'], ['again', 'method', 11, 13, 'Reader']]);
    eq([ownerOf(defs, 6).name, ownerOf(defs, 10).name, ownerOf(defs, 15)], ['start', 'read', null]);
    eq(read(PY, 'python').defs.map((d) => [d.name, d.line, d.end]), [['save', 0, 2], ['main', 3, 5]]);
});

test('uses are code, and not comments or strings', () => {
    const { s, defs } = read(JS, 'javascript'), list = sites(s, 'load', defs);
    eq(list.map((p) => [p.line, p.kind]), [[0, 'import'], [4, 'call'], [6, 'call'], [7, 'call'], [10, 'call'], [12, 'write'], [12, 'read'], [15, 'write']]);
    eq(list.filter((p) => p.args).map((p) => p.args), [['null', 'url'], ['what'], ['url || null'], ['a']]);
    check(list[5].member && !list[6].member, 'one of this');
    const re = read('a = b / c; d(/x"y/, 1); e(f(1, 2), [3, 4]);', 'javascript').s;
    eq([sites(re, 'd', [])[0].args, sites(re, 'e', [])[0].args], [['/x"y/', '1'], ['f(1, 2)', '[3, 4]']]);
});

test('what a call is given', () => {
    eq([isGiven('null', 'null'), isGiven('nullptr', 'null'), isGiven('a || null', 'null'), isGiven('nullable', 'null'), isGiven('0', '0')], ['yes', 'yes', 'maybe', '', 'yes']);
    eq([givenIn(['x = 1', 'x = null;', 'y'], 'x', 'null'), givenIn(['o.x = null'], 'x', 'null')], [1, -1]);
    eq([parseCall('load(_, null)'), parseCall('a.load(..., 1)'), parseCall('load')], [{ name: 'load', args: ['_', 'null'], anywhere: false }, { name: 'load', args: ['1'], anywhere: true }, null]);
});

test('an index of files, kept as they change', () => {
    const files = { '/a.js': JS, '/b.py': PY, '/c.txt': 'load' }, names = new Names({ read: (file) => files[file] ?? null });
    names.setFiles(Object.keys(files));
    settle(names.whole(), 'the index');
    eq(names.files.size, 2, 'only what can be read as code');
    eq(names.definitions('start'), [{ name: 'start', kind: 'function', file: '/a.js', line: 4, column: 10, end: 9, within: '' }]);
    eq(names.find('start')[0].name, 'start');
    eq(names.outline('/b.py').map((d) => d.name), ['save', 'main']);
    eq(settle(names.uses('load', { kind: 'write' }), 'uses').places.map((p) => [p.line, p.in]), [[13, 'Reader.again'], [16, '']]);
    const calls = (text) => settle(names.calls(text), 'calls').places.map((p) => [p.line, p.given, p.why]);
    eq(calls('load(null)'), [[5, 'yes', ''], [7, 'maybe', 'what is given it at line 6'], [8, 'maybe', 'one side of url || null']]);
    eq(calls('load(_, null)').map(([line, , why]) => [line, why]), [[7, 'it is left out'], [8, 'it is left out'], [11, 'it is left out']]);
    eq(calls('load').length, 4);
    eq(calls('save(_, null)'), [[5, 'yes', ''], [6, 'maybe', 'it may be in *parts']]);

    files['/a.js'] = 'function begin() { load(1); }\n';
    names.touch(['/a.js', '/not-there.js']);
    settle(names.whole(), 'the change');
    eq([names.definitions('start').length, names.definitions('begin').length, calls('load').length], [0, 1, 1]);
    names.setFiles(['/b.py']);
    eq([names.definitions('begin'), settle(names.uses('load'), 'uses').places], [[], []]);
    names.dispose();
});

test('what runners and compilers print', () => {
    const kit = readReport('  ok   one\n  FAIL two: check failed: at a.js:12:3\n  ok   three\nlib/code: 2/3 passed\n');
    eq([kit.passed, kit.failed, kit.failures], [2, 1, [{ name: 'two', message: 'check failed: at a.js:12:3', places: [{ file: 'a.js', line: 12, column: 3 }] }]]);
    const py = readReport('____________ test_add ____________\n>       assert add(1, 2) == 4\nE       assert 3 == 4\n\ntests/test_a.py:5: AssertionError\nFAILED tests/test_a.py::test_add - assert 3 == 4\n1 failed, 2 passed in 0.02s\n');
    eq([py.passed, py.failed, py.failures.map((f) => [f.name, f.places])], [2, 1, [['test_add', [{ file: 'tests/test_a.py', line: 5, column: 0 }]]]]);
    const go = readReport('--- FAIL: TestAdd (0.00s)\n    add_test.go:9: got 3\nFAIL\nFAIL\texample/a\t0.01s\n');
    eq(go.failures.map((f) => [f.name, f.places]), [['TestAdd', [{ file: 'add_test.go', line: 9, column: 0 }]]]);
    const cc = readReport("src/a.cpp:10:5: error: 'x' was not declared\nC:\\p\\b.cpp(7,2): warning C4100: unused\n");
    eq(cc.problems.map((p) => [p.file, p.line, p.column, p.severity]), [['src/a.cpp', 10, 5, 'error'], ['C:\\p\\b.cpp', 7, 2, 'warning']]);
});

test('edits as an agent gives them', () => {
    const edit = (list) => { const d = new Doc('a\nb\na\nc'); d.edit(editsOf(d, list)); return d.toString(); };
    eq(edit({ old: 'b', new: 'B' }), 'a\nB\na\nc');
    eq(edit({ old: 'a', new: 'x', all: true }), 'x\nb\nx\nc');
    throws(() => edit({ old: 'a', new: 'x' }), /2 times, at lines 1, 3/);
    throws(() => edit({ old: 'zz', new: 'x' }), /Not found/);
    eq(edit([{ from: 2, to: 1, text: 'new' }, { from: 4 }]), 'a\nnew\nb\na');
    eq(edit({ from: 2, to: 3, text: 'one\n' }), 'a\none\nc');
    throws(() => edit([{ from: 1, to: 2, text: 'x' }, { old: 'b', new: 'y' }]), /same text/);
    const d = new Doc('loader load\nload');
    eq([offsetOf(d, { name: 'load' }), offsetOf(d, { line: 2, name: 'load' }), offsetOf(d, { line: 1, column: 3 })], [7, 12, 2]);
    throws(() => offsetOf(d, { line: 2, name: 'loader' }), /Line 2 does not have loader/);
});

test('a hunk has its name for as long as it is there', () => {
    const [one, two] = hunksOf('a\nb\nc', 'a\nB\nc\nd');
    eq([one.line, one.removed, one.added, two.line, two.added], [2, ['b'], ['B'], 4, ['d']]);
    eq(hunksOf('a\nB\nc', 'a\nB\nc\nd').map((x) => x.id), [two.id], 'with the first one staged');
});

test('a job that needs the user answers at once', () => {
    let answer = null;
    const agent = new Agent({ ask: (question, { signal }) => new Promise((resolve) => { answer = resolve; signal.addEventListener('abort', () => resolve(false)); }) });
    agent.define('send()', 'Sends.', () => agent.job('send', async ({ agree }) => (await agree('Send it?') ? { sent: true } : false)));
    check(/send\(\): Sends\./.test(agent.calls.help()), 'listed');
    const first = settle(agent.calls.send(), 'the question');
    eq([first.state, first.question], ['waiting', 'Send it?']);
    answer(true);
    eq(settle(agent.calls.job(first.job), 'the answer'), { sent: true });
    const second = settle(agent.calls.send(), 'the question');
    eq(settle(agent.calls.job(second.job, { cancel: true }), 'giving up'), { done: false, why: 'The user said no' });
    throws(() => agent.calls.job(99), /no job 99/);
});

done('lib/code names');
