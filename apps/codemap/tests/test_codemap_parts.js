// What Codemap says of code, without its page: names and places, uses, what a
// change reaches, circles and what ends them, two versions, history, words.
//
// Run: scripts/validate.sh --tests apps/codemap

import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { diagram } from '/lib/diagram/index.js';
import { Atlas } from '/app/atlas.js';
import { breaksOf, cutsOf, wayTo } from '/app/breaks.js';
import { compare, comparison, same } from '/app/compare.js';
import { parseLog } from '/app/git.js';
import { ago, History } from '/app/history.js';
import { dressed, reached } from '/app/look.js';
import { circlesText, compareText, overviewText, touchText, written } from '/app/report.js';
import { crumbs, inside, named, outside, round, Walk } from '/app/walk.js';

const FILES = {
    'src/main.js': "import { load } from './store/load.js';\nimport { Box } from './box.js';\nexport function start() {\n    const b = new Box();\n    b.open(load());\n}\nstart();\n",
    'src/box.js': 'export class Box {\n    open(x) { return this.turn(x); }\n    turn(x) { return x; }\n}\n',
    'src/store/load.js': "import { save, keep } from './save.js';\nexport function load() {\n    return save(1);\n}\n",
    'src/store/save.js': "import { load } from './load.js';\nexport function save(x) {\n    return x || load();\n}\nexport const keep = 1;\n",
    'tests/test_main.js': "import { start } from '../src/main.js';\nstart();\n",
};
const atlas = new Atlas(FILES), drawn = (spec, name) => { const f = diagram(spec).check().filter((q) => q.severity === 'error'); check(!f.length, `${name}: ${f.slice(0, 3).map((q) => q.what).join(' | ')}`); };
const node = (s, id) => s.nodes.find((n) => n.id === id);

test('the pictures there are, and where things in them are', () => {
    eq(atlas.kinds, ['modules', 'classes', 'calls', 'states']);
    eq(atlas.placeOf('modules', 'src/box.js'), { file: 'src/box.js', line: 1 });
    eq(atlas.placeOf('calls', 'src/box.js/Box/turn'), { file: 'src/box.js', line: 3 });
    eq(atlas.placeOf('calls', 'src/store/load.js/'), { file: 'src/store/load.js', line: 1 }, 'a closed file is a place'); eq(atlas.placeOf('modules', 'src/store/'), null, 'a folder is none');
    eq(atlas.filesOf('modules', { id: 'src/store/' }), ['src/store/load.js', 'src/store/save.js']);
    eq(atlas.filesOf('modules', { id: 'src/*', rest: ['src/box.js', 'src/store'] }), ['src/box.js', 'src/store/load.js', 'src/store/save.js']);
    eq(atlas.lines(atlas.filesOf('modules', { id: 'src/store/' })), 9);
    eq([atlas.span(atlas.one('Box')), atlas.span(atlas.one('src/store/load.js/load')), atlas.span(atlas.one('Box.turn'))], [4, 3, 1]);
    throws(() => atlas.spec({ kind: 'nothing' }), /no picture "nothing"/);
});
test('finding: the name itself before those that have it in them', () => {
    const f = atlas.find('load');
    eq([f[0].id, f[1].id], ['src/store/load.js/load', 'src/store/load.js']);
    eq(atlas.find('box tu')[0].id, 'src/box.js/Box/turn', 'two words'); eq(atlas.find('  '), []); eq(atlas.find('zzz'), []);
    throws(() => atlas.one('lod'), /Nothing here is called "lod"/);
});
test('uses, with the line they are written in', () => {
    eq(atlas.uses(atlas.one('src/store/load.js/load')).map((u) => `${u.id}:${u.line}`), ['src/main.js/start:5', 'src/store/save.js/save:3']);
    eq(atlas.needs(atlas.one('src/main.js')).map((u) => `${u.id}:${u.line} ${u.what}`), ['src/box.js:2 imports', 'src/store/load.js:1 imports']);
    eq(atlas.uses(atlas.one('Box')).map((u) => u.what).sort(), ['calls new', 'calls open']);
    eq(atlas.between('modules', { id: 'src/main.js' }, { id: 'src/store/' }).map((l) => `${l.file}:${l.line} ${l.to}`), ['src/main.js:1 src/store/load.js']);
});
test('what a change reaches: back along the uses, tests among it', () => {
    const t = atlas.touch(atlas.one('src/store/save.js'));
    eq(t.rows.map((r) => `${r.distance} ${r.id}`), ['1 src/store/load.js', '2 src/main.js', '3 tests/test_main.js']);
    eq(t.tests, ['tests/test_main.js']); eq(t.files, ['src/store/load.js', 'src/main.js']);
    const f = atlas.touch(atlas.one('save'));
    check(f.distance.get('src/store/load.js/load') === 1 && f.distance.get('src/main.js/start') === 2, JSON.stringify([...f.distance])); eq(f.tests, ['tests/test_main.js']);
    const b = atlas.touch(atlas.one('Box'));
    eq(b.rows[0].id, 'src/main.js/start', 'its own methods are not told of');
    const s = reached(t);
    eq(node(s, 'src/store/save.js').tone, 'solid'); check(node(s, 'src/store/load.js').fill !== node(s, 'tests/test_main.js').fill, 'nearer is stronger'); check(/would touch/.test(s.title), s.title); drawn(s, 'reached'); drawn(reached(f), 'reached functions');
    check(/Uses it:\n- src\/store\/load\.js/.test(touchText(t)) && /Tests that reach it:\n- tests\/test_main\.js/.test(touchText(t)), touchText(t));
});
test('circles: the import that ends each, the lighter of two', () => {
    const [c, ...more] = breaksOf(atlas);
    eq(more.length, 0); eq(c.files, ['src/store/load.js', 'src/store/save.js']);
    eq(c.cuts, [{ from: 'src/store/save.js', to: 'src/store/load.js', line: 1, names: ['load'], way: ['src/store/save.js', 'src/store/load.js', 'src/store/save.js'] }]); eq(c.rest, 0);
    check(/ends without src\/store\/save\.js:1, which imports load from/.test(circlesText([c]).join('\n')), 'in words');
    // Two rounds that share a thing need two cuts; three through one link need one.
    const links = (s) => s.split(' ').map((l) => ({ from: l[0], to: l[1] }));
    eq(cutsOf(['a', 'b', 'c'], links('ab ba bc cb')).cuts.length, 2); eq(cutsOf(['a', 'b', 'c', 'd'], links('ab bc ca bd da')).cuts.map((k) => k.link.from + k.link.to), ['ab']);
    eq(wayTo('a', 'd', links('ab bc cd bd')), ['a', 'b', 'd']); eq(wayTo('d', 'a', links('ab')), null);
});
test('sizes and colours', () => {
    const spec = atlas.spec({ kind: 'modules' }), view = { kind: 'modules' }, big = dressed(spec, { atlas, view, size: true });
    check(node(big, 'src/main.js').height > node(big, 'src/box.js').height, 'more lines, larger'); check(/7 lines/.test(node(big, 'src/main.js').detail), node(big, 'src/main.js').detail); drawn(big, 'sized');
    const day = 86400000, now = 1000 * day, h = new History([{ hash: 'b', author: 'A', time: now - day, subject: 'x', files: [{ status: 'M', path: 'src/box.js', from: '' }] }, { hash: 'a', author: 'A', time: now - 500 * day, subject: 'y', files: ['src/box.js', 'src/main.js'].map((path) => ({ status: 'A', path, from: '' })) }], now);
    const age = dressed(spec, { atlas, view, colour: 'age', history: h });
    check(node(age, 'src/box.js').fill !== node(age, 'src/main.js').fill && node(age, 'src/store/load.js').dashed, 'new, old, unknown'); check(/yesterday|1 day ago/.test(node(age, 'src/box.js').detail), node(age, 'src/box.js').detail);
    eq(age.legend.filter((l) => l.fill).length, 2); drawn(age, 'coloured');
    const with2 = dressed(spec, { atlas, view, colour: 'together', history: h, chosen: ['src/box.js'], theme: 'light' });
    eq(node(with2, 'src/box.js').tone, 'solid'); check(/with it 50%/.test(node(with2, 'src/main.js').detail), node(with2, 'src/main.js').detail);
});

// --- git ----------------------------------------------------------------------------------------------

test('the log: renames followed, a sign in a subject, commits without files', () => {
    const log = parseLog('\x1eh4\x1fAnn\x1f400\x1fNothing\0\x1eh3\x1fAnn\x1f300\x1fThird\0\nM\0b.js\0M\0c d.js\0\x1eh2\x1fAnn\x1f200\x1fMove\0\nR100\0a.js\0b.js\0\x1eh1\x1fBob\x1f100\x1fFirst: \x1f odd\0\nA\0a.js\0A\0c d.js\0');
    eq(log.map((c) => `${c.hash} ${c.files.length}`), ['h4 0', 'h3 2', 'h2 1', 'h1 2']); eq(log[3].subject, 'First: \x1f odd'); eq(log[2].files, [{ status: 'R', path: 'b.js', from: 'a.js' }]);
    const h = new History(log, 300000 + 2 * 86400000);
    eq(h.of(['b.js']).count, 3, 'under both names'); eq(h.age(['b.js']), 0); eq(h.age(['no.js']), -1);
    const [t] = h.together(['b.js']);
    eq([t.path, t.both, t.of], ['c d.js', 2, 3]); near(t.share, 2 / 3, 1e-9);
    eq([ago(0, 3 * 86400000), ago(0, 40 * 86400000), ago(0, 800 * 86400000)], ['3 days ago', '5 weeks ago', '2 years ago']);
});

// --- versions ---------------------------------------------------------------------------------------------

const LATER = {
    ...FILES, 'src/box.js': undefined, 'src/ui/box.js': FILES['src/box.js'], 'src/main.js': FILES['src/main.js'].replace('./box.js', './ui/box.js'),
    'src/store/load.js': FILES['src/store/load.js'].replace(', keep', ''), 'src/store/save.js': 'export function save(x) {\n    return x;\n}\n', 'src/extra.js': "import { save } from './store/save.js';\nexport function extra() { return save(2); }\n",
};
delete LATER['src/box.js'];
test('two versions: new, moved, changed, and circles that ended', () => {
    const c = compare(atlas, new Atlas(LATER));
    eq(c.files, { added: ['src/extra.js'], gone: [], changed: ['src/main.js', 'src/store/load.js', 'src/store/save.js'], moved: [{ from: 'src/box.js', to: 'src/ui/box.js', same: 1 }] });
    eq(c.links.added.map((l) => `${l.from} ${l.to}`), ['src/extra.js src/store/save.js'], 'the import of what was moved is no new one'); eq(c.links.gone.map((l) => `${l.from} ${l.to}`), ['src/store/save.js src/store/load.js']);
    eq([c.names.added.map((s) => s.name), c.names.gone, c.names.moved], [['extra'], [], []]); eq([c.circles.made.length, c.circles.ended.length], [0, 1]);
    const s = comparison(c), tone = (id) => node(s, id).tone;
    eq(['src/extra.js', 'src/ui/box.js', 'src/store/save.js'].map(tone), ['green', 'purple', 'amber']);
    eq(s.edges.find((e) => e.tone === 'red').line, 'dashed'); eq(s.edges.filter((e) => e.tone === 'green').length, 1); drawn(s, 'comparison');
    const small = comparison(c, { max: 4 });
    check(small.nodes.some((n) => /changed|new|moved/.test(n.detail || '')), 'folders say what is in them');
    check(/Moved files \(1\):\n- src\/box\.js -> src\/ui\/box\.js/.test(compareText(c)), compareText(c));
    check(same(compare(atlas, new Atlas(FILES))), 'itself'); check(/Nothing differs/.test(compareText(compare(atlas, new Atlas(FILES)))), 'and says so');
});
test('a function that went to another file, and a file moved with changes', () => {
    const body = Array.from({ length: 12 }, (_, i) => `export const value${i} = ${i} * 100;`).join('\n'), c = compare(new Atlas({ 'a.js': 'export function one() { return 11; }\nexport function two() {}\n', 'b.js': 'export function three() {}\n', 'old/long.js': body }), new Atlas({ 'a.js': 'export function two() {}\n', 'b.js': 'export function three() {}\nexport function one() { return 11; }\n', 'new/name.js': `${body}\nexport const more = 'something else';` }));
    eq(c.names.moved.map((m) => `${m.to.name} ${m.from.file} ${m.to.file}:${m.to.line}`), ['one a.js b.js:2']); eq(c.names.added.length + c.names.gone.length, 0);
    eq(c.files.moved.map((m) => `${m.from} ${m.to}`), ['old/long.js new/name.js']); check(c.files.moved[0].same > 0.9 && c.files.moved[0].same < 1, `${c.files.moved[0].same}`);
});

// --- the way ------------------------------------------------------------------------------------------------

test('views: in, round, out, and back', () => {
    const top = { kind: 'modules' }, store = inside(top, { id: 'src/store/' });
    eq(store, { kind: 'modules', within: 'src/store' }); eq(inside(top, { id: 'src/main.js' }), null); eq(inside(top, { id: 'src/*', rest: ['src/a', 'src/b'] }), { kind: 'modules', among: ['src/a', 'src/b'], within: '' });
    eq(outside(store), { kind: 'modules', within: 'src' }); eq(outside(top), null); eq(outside(round(top, 'src/main.js')), { kind: 'modules' });
    eq(crumbs(store, 'shop').map((c) => c.label), ['shop', 'src', 'store']); eq(named(round({ kind: 'calls' }, 'src/box.js/Box/turn', { way: 'in' })), 'what uses Box.turn');
    const w = new Walk();
    check(w.go(top) && w.go(store) && !w.go({ within: 'src/store', kind: 'modules' }), 'the same place is no step'); check(w.back() && !w.back(), 'one back'); eq(w.view, top); check(w.forward(), 'and there again');
    w.back(); w.go({ kind: 'calls' }); check(!w.forward(), 'another way was taken'); eq(w.steps.length, 2);
});
test('in words: places, lines, circles', () => {
    const view = { kind: 'modules' }, t = written(atlas, view, atlas.spec(view), { circles: breaksOf(atlas) });
    for (const want of [/- src\/main\.js:1 /, /-> .*src\/store\/load\.js/, /\(red\)/, /ends without src\/store\/save\.js:1/, /1 test files are left out/]) check(want.test(t), `${want} in\n${t}`);
    check(/1 circle of imports/.test(overviewText(atlas.overview())), overviewText(atlas.overview()));
});
test('targets and tables have places and uses too', () => {
    const a = new Atlas({ 'CMakeLists.txt': 'project(P)\nadd_subdirectory(lib)\nadd_executable(tool main.cpp)\ntarget_link_libraries(tool core)\n', 'lib/CMakeLists.txt': 'add_library(core STATIC a.cpp)\n', 'lib/a.cpp': 'int a;\nint b;\n', 'main.cpp': 'int main() {}\n', 'db.sql': 'create table person (id int primary key);\ncreate table pet (id int primary key,\n  owner int references person(id));\n' });
    eq(a.kinds, ['targets', 'modules', 'classes', 'calls', 'tables', 'states']); eq(a.placeOf('targets', 'tool'), { file: 'CMakeLists.txt', line: 3 }); eq(a.placeOf('tables', 'pet'), { file: 'db.sql', line: 2 });
    eq(a.uses(a.one('core')).map((u) => u.id), ['tool']); eq(a.uses(a.one('person')).map((u) => u.id), ['pet']); eq(a.touch(a.one('core')).rows.map((r) => r.id), ['tool']);
    check(a.filesOf('targets', { id: 'lib/core' }).includes('lib/a.cpp'), 'its sources'); drawn(reached(a.touch(a.one('core'))), 'reached targets');
});
test('Python: places, uses and reach', () => {
    const a = new Atlas({ 'p/a.py': 'from .b import help\n\ndef run():\n    return help()\n', 'p/b.py': 'def help():\n    return 1\n\n\ndef other():\n    pass\n' });
    eq(a.uses(a.one('help')).map((u) => `${u.id}:${u.line}`), ['p/a.py/run:4']); eq(a.span(a.one('help')), 2); eq(a.touch(a.one('p/b.py')).rows.map((r) => r.id), ['p/a.py']);
});

done('codemap parts');
