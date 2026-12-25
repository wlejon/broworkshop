// What a change does, by structure: moved, renamed, asked for in another way, acting differently, left behind; and the text that says it.
import { check, eq, test, done, waitRealtime } from '/lib/kit/test.js';
import { reviewChange } from '/lib/code/changes/index.js';
import { moveSymbol, rename } from '/lib/code/js/modules.js';
import { projectOf } from '/lib/code/js/project.js';
import { Names } from '/lib/code/names.js';

const settle = (promise, what = 'the review') => { let state = 0, value, error; Promise.resolve(promise).then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitRealtime(() => state, what); if (state === 2) throw error; return value; };
const text = (...lines) => lines.join('\n') + '\n';
const index = (files) => { const names = new Names({ read: (f) => files[f] ?? null }); names.setFiles(Object.keys(files)); settle(names.whole(), 'the index'); return names; };
// Two states of a folder; a file that only one has is new or gone.
const review = (before, after, more = {}) => settle(reviewChange({ files: [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((f) => before[f] !== after[f]).map((file) => ({ file, before: before[file] ?? null, after: after[file] ?? null })), names: index(after), root: '/p', ...more }));
const nothing = (r, ...but) => { for (const k of ['moved', 'renamed', 'signatures', 'behaviour', 'added', 'removed', 'exports', 'stale']) if (!but.includes(k)) eq(r[k], [], k); };
const places = (r) => r.stale.map((s) => [s.name, s.sure, s.places.map((p) => `${p.file}:${p.line}`)]);

const LIB = text('import { join } from "./join.js";', '', '// Loads.', 'export function load(url, how = 1) {', '    const parts = join(url, how);', '    if (!parts.length) throw new Error("nothing");', '    return parts.map((p) => p.trim());', '}', '', 'export const LIMIT = 10;', '', 'export class Pile {', '    #all = [];', '    add(one) { this.#all.push(one); return this; }', '    count() { return this.#all.length; }', '}');
const FOLDER = { '/p/lib.js': LIB, '/p/join.js': text('export const join = (a, b) => [a, b].filter(Boolean);'), '/p/use.js': text("import { load, LIMIT, Pile } from './lib.js';", '', 'export function start(url) {', '    const pile = new Pile();', '    for (const x of load(url)) pile.add(x);', '    return pile.count() < LIMIT;', '}'), '/p/tests/test_use.js': text("import { start } from '../use.js';", 'start("a");') };
const changed = (over) => { const out = { ...FOLDER }; for (const [f, v] of Object.entries(over)) if (v === null) delete out[f]; else out[f] = typeof v === 'function' ? v(FOLDER[f]) : v; return out; };

test('spaces, comments, quotes and names of parameters change nothing', () => {
    const r = review(FOLDER, changed({ '/p/lib.js': (t) => t.replace('// Loads.', '// Loads it.').replace('"nothing"', "'nothing'").replace('const parts = join(url, how);', 'const parts = join(\n        url,\n        how,\n    );').replace('add(one) { this.#all.push(one);', 'add(it) { this.#all.push(it);') }));
    nothing(r);
    eq(r.quiet, { comments: 2, follows: 0, adapts: 0 });
    check(/Nothing that is declared acts differently/.test(r.text), r.text);
});

test('what moves in its file, and what moves to another', () => {
    const cut = LIB.indexOf('export const LIMIT'), pile = LIB.indexOf('export class'), order = LIB.slice(0, LIB.indexOf('// Loads.')) + LIB.slice(pile) + '\n' + LIB.slice(LIB.indexOf('// Loads.'), pile);
    nothing(review(FOLDER, changed({ '/p/lib.js': order })));
    const to = changed({ '/p/lib.js': LIB.slice(0, pile), '/p/pile.js': LIB.slice(pile), '/p/use.js': (t) => t.replace(', Pile }', ' }').replace('\n\n', "\nimport { Pile } from './pile.js';\n\n") }), r = review(FOLDER, to);
    eq(r.moved, [{ name: 'Pile', kind: 'class', from: { file: '/p/lib.js', line: 12 }, to: { file: '/p/pile.js', line: 1 }, changed: false }]);
    nothing(r, 'moved', 'exports');
    eq(r.exports, [{ file: '/p/lib.js', removed: ['Pile'], added: [] }]);
    const forgot = review(FOLDER, { ...to, '/p/use.js': FOLDER['/p/use.js'] });
    eq(places(forgot), [['Pile', true, ['/p/use.js:1']]]);
    check(/To settle first\n {2}Pile is in pile\.js now, and is still used in use\.js:1/.test(forgot.text), forgot.text);
    check(cut > 0, 'the text has it');
});

test('another name, and who only follows it', () => {
    const to = changed({ '/p/lib.js': (t) => t.replace('function load', 'function fetchAll'), '/p/use.js': (t) => t.replace('{ load,', '{ fetchAll,').replace('load(url)', 'fetchAll(url)') }), r = review(FOLDER, to);
    eq(r.renamed, [{ kind: 'function', from: 'load', to: 'fetchAll', file: '/p/lib.js', line: 4 }]);
    nothing(r, 'renamed', 'exports');
    eq(r.quiet.follows, 1);
    const forgot = review(FOLDER, { ...to, '/p/use.js': FOLDER['/p/use.js'] });
    eq(places(forgot), [['load', true, ['/p/use.js:1']]]);
    const method = review(FOLDER, changed({ '/p/lib.js': (t) => t.replace('count()', 'size()') }));
    eq([method.renamed.map((x) => [x.from, x.to]), places(method)], [[['Pile.count', 'size']], [['Pile.count', false, ['/p/use.js:6']]]]);
});

test('what is asked for in another way', () => {
    const to = changed({ '/p/lib.js': (t) => t.replace('load(url, how = 1)', 'load(url, name, how = 1)').replace('join(url, how)', 'join(url + name, how)') }), r = review(FOLDER, to), [s] = r.signatures;
    eq([s.before, s.after, s.calls.count, s.calls.wrong.map((p) => p.line), s.calls.sure], ['load(url, how = 1)', 'load(url, name, how = 1)', 1, [5], true]);
    eq(r.behaviour.map((b) => b.name), ['load']);
    const along = review(FOLDER, { ...to, '/p/use.js': FOLDER['/p/use.js'].replace('load(url)', 'load(url, "x")') });
    eq([along.stale, along.quiet.adapts, along.behaviour.map((b) => b.name)], [[], 1, ['load']]);
    const waits = review(FOLDER, changed({ '/p/lib.js': (t) => t.replace('export function load', 'export async function load') }));
    eq(waits.signatures.map((x) => x.note), ['now async']);
});

test('what acts differently, and how', () => {
    const r = review(FOLDER, changed({ '/p/lib.js': (t) => t.replace('    if (!parts.length) throw new Error("nothing");\n', '').replace('p.trim()', 'clean(p)').replace('= 10', '= 20') }));
    eq(r.behaviour.map((b) => [b.name, b.line]), [['load', 4], ['LIMIT', 9]]);
    const [load, limit] = r.behaviour.map((b) => b.what.join(', '));
    check(/calls clean/.test(load) && /no longer calls .*trim/.test(load) && /no longer fails by itself/.test(load), load);
    eq(limit, 'was const LIMIT = 10');
    eq(r.risks.map((x) => x.kind).sort(), ['check', 'value']);
    nothing(r, 'behaviour');
    check(/^1 file, \+2 -3\. 2 things act differently\./.test(r.text) && /Worth a second look/.test(r.text), r.text);
    const top = review({ '/p/a.js': text('const a = 1;', 'go(a);') }, { '/p/a.js': text('const a = 1;', 'go(a, 2);') });
    eq(top.behaviour.map((b) => [b.name, b.kind]), [['', 'file']]);
});

test('what is gone and still used', () => {
    const r = review(FOLDER, changed({ '/p/lib.js': (t) => t.replace('export const LIMIT = 10;\n\n', '').replace('export class', 'class'), '/p/join.js': null }));
    eq(r.removed.map((d) => d.name).sort(), ['LIMIT', 'join']);
    eq(places(r), [['LIMIT', true, ['/p/use.js:1']], ['join', true, ['/p/lib.js:1']], ['Pile', true, ['/p/use.js:1']]]);
    const space = { '/p/a.js': text('export const one = 1;', 'export const two = 2;'), '/p/b.js': text("import * as a from './a.js';", 'go(a.one,', '    a.two);') };
    eq(places(review(space, { ...space, '/p/a.js': text('export const two = 2;') })), [['one', true, ['/p/b.js:2']]]);
});

test('tests by themselves, a file that is moved whole, and no index', () => {
    const tests = review(FOLDER, changed({ '/p/tests/test_use.js': (t) => t.replace('"a"', '"b"') }));
    nothing(tests);
    check(/1 of them a test\. Only tests change/.test(tests.text), tests.text);
    const after = changed({ '/p/lib.js': null, '/p/core.js': LIB, '/p/use.js': (t) => t.replace('./lib.js', './core.js') }), files = [{ file: '/p/core.js', from: '/p/lib.js', before: LIB, after: LIB }, { file: '/p/use.js', before: FOLDER['/p/use.js'], after: after['/p/use.js'] }];
    nothing(settle(reviewChange({ files, names: index(after), root: '/p' })));
    const forgot = settle(reviewChange({ files: files.slice(0, 1), names: index({ ...after, '/p/use.js': FOLDER['/p/use.js'] }), root: '/p' }));
    eq(places(forgot).map(([name, sure]) => [name, sure]).sort(), [['LIMIT', true], ['Pile', true], ['load', true]]);
    const alone = settle(reviewChange({ files: [{ file: '/p/lib.js', before: LIB, after: LIB.replace('= 10', '= 20') }] }));
    check(/There is no index/.test(alone.text) && alone.stale.length === 0, alone.text);
    const reached = settle(reviewChange({ files: [{ file: '/p/lib.js', before: LIB, after: LIB.replace('= 10', '= 20') }], names: index(FOLDER), root: '/p', reach: () => Promise.resolve({ tests: [{ file: 'tests/test_use.js', distance: 2 }], more: false }) }));
    check(/Tests that reach it: tests\/test_use\.js\.\nNo test names LIMIT\./.test(reached.text), reached.text);
});

test('what the refactorings of the library do is seen as that and nothing else', () => {
    const project = projectOf(index(FOLDER), { root: '/p' }), apply = (plan) => { check(!plan.refused, plan.refused); const out = { ...FOLDER }; for (const c of plan.changes) out[c.file] = c.after; return out; };
    const r = review(FOLDER, apply(settle(rename(project, '/p/lib.js', { at: LIB.indexOf('load('), to: 'read' }), 'the plan')));
    eq([r.renamed.map((x) => [x.from, x.to]), r.behaviour, r.stale, r.signatures], [[['load', 'read']], [], [], []]);
    const m = review(FOLDER, apply(settle(moveSymbol(project, '/p/lib.js', { at: LIB.indexOf('Pile {'), to: '/p/pile.js' }), 'the plan')));
    eq([m.moved.map((x) => [x.name, x.to.file, x.changed]), m.behaviour, m.stale, m.signatures, m.renamed], [[['Pile', '/p/pile.js', false]], [], [], [], []]);
});

test('Python', () => {
    const before = { '/p/a.py': text('import os', '', 'LIMIT = 3', '', 'def clean(x, deep=False):', '    """Cleans."""', '    if deep:', '        x = x.strip()', '    return x', '', 'class Box:', '    def put(self, item): return item'), '/p/b.py': text('from a import clean, Box', 'import a', '', 'def go(x):', '    clean(x, deep=True)', '    return Box().put(a.LIMIT)') };
    const swap = (from, to) => ({ ...before, '/p/a.py': before['/p/a.py'].replace(from, to) });
    nothing(review(before, swap('"""Cleans."""', '"""Cleans it."""  # yes')));
    eq(review(before, swap('    return x\n', '        return x\n')).behaviour.map((b) => b.name), ['clean'], 'how far a line is in');
    const r = review(before, { ...before, '/p/a.py': before['/p/a.py'].replace('deep=False', 'far=False').replace('if deep', 'if far') });
    eq([r.signatures.map((s) => s.after), places(r)], [['clean(x, far=False)'], [['clean', true, ['/p/b.py:5']]]]);
    eq(places(review(before, swap('LIMIT = 3\n', ''))), [['LIMIT', true, ['/p/b.py:6']]]);
    eq(places(review(before, swap('class Box', 'class Case'))), [['Box', true, ['/p/b.py:1']]]);
});

test('Go and C++', () => {
    const go = { '/p/a.go': text('package p', '', 'type Pile struct {', '\tall []int', '}', '', 'func (p *Pile) Add(n int) { p.all = append(p.all, n) }', '', 'func Sum(p *Pile, from int) int {', '\ttotal := from', '\tfor _, n := range p.all {', '\t\ttotal += n', '\t}', '\treturn total', '}'), '/p/b.go': text('package p', '', 'func use() int { return Sum(&Pile{}, 0) }') };
    const g = review(go, { '/p/a.go': go['/p/a.go'].slice(0, go['/p/a.go'].indexOf('func Sum')).replace('Add(n int)', 'Add(n int64)'), '/p/b.go': go['/p/b.go'], '/p/c.go': `package p\n\n${go['/p/a.go'].slice(go['/p/a.go'].indexOf('func Sum'))}` });
    eq([g.moved.map((m) => [m.name, m.to.file]), g.signatures.map((s) => [s.before, s.after]), g.stale, g.behaviour], [[['Sum', '/p/c.go']], [['Pile.Add(n int)', 'Pile.Add(n int64)']], [], []]);
    const cpp = { '/p/pile.h': text('#pragma once', '#define MOST 10', 'class Pile {', 'public:', '    void add(int n);', '    int count() const { return n_; }', 'private:', '    int n_ = 0;', '};', 'int total(const Pile& p, int from = 0);'), '/p/pile.cpp': text('#include "pile.h"', 'void Pile::add(int n) { n_ += n; }', 'int total(const Pile& p, int from) { return p.count() + from; }'), '/p/main.cpp': text('#include "pile.h"', 'int main() { Pile p; p.add(1); return total(p); }') };
    const c = review(cpp, { ...cpp, '/p/pile.h': cpp['/p/pile.h'].replace('add(int n)', 'add(long n)').replace('MOST 10', 'MOST 20'), '/p/pile.cpp': cpp['/p/pile.cpp'].replace('add(int n) { n_ += n; }', 'add(long n) { if (n > 0) n_ += n; }') });
    eq([c.signatures.map((s) => s.name), c.behaviour.map((b) => b.name).sort(), c.added, c.removed], [['Pile::add'], ['MOST', 'Pile::add'], [], []]);
    const gone = review(cpp, { ...cpp, '/p/pile.h': cpp['/p/pile.h'].replace('int total(const Pile& p, int from = 0);\n', ''), '/p/pile.cpp': cpp['/p/pile.cpp'].replace(/int total.*\n/, '') });
    check(gone.stale.some((s) => s.name === 'total' && s.sure && s.places.some((p) => p.file === '/p/main.cpp')), JSON.stringify(gone.stale));
});

test('other files are counted, and one that cannot be read goes by names', () => {
    const r = review({ '/p/a.css': 'a { color: red }\n', '/p/b.ts': 'export function f(a: number): number {\n    return a;\n}\n' }, { '/p/a.css': 'a { color: blue }\n', '/p/b.ts': 'export function f(a: number): number {\n    return a + 1;\n}\n' });
    eq([r.files.map((f) => [f.file, f.added, f.removed]), r.behaviour.map((b) => b.name)], [[['/p/a.css', 1, 1], ['/p/b.ts', 1, 1]], ['f']]);
    const broken = review({ '/p/a.js': text('function f() {', '    return 1;', '}', 'function g() {', '    return 2;', '}') }, { '/p/a.js': text('function f() {', '    return 1;', '}', 'function g() {', '    return (2;', '}') });
    eq(broken.behaviour.map((b) => b.name), ['g']);
});

done('lib/code changes');
