// What a change touches: diffs, the names C++ gives to scripts, times from logs, and the answer in words,
// as data and as a picture; of texts, and of repositories in a folder of their own.
//
// Run: scripts/validate.sh --tests apps/codemap

import { diagram } from '/lib/diagram/index.js';
import { check, done, eq, test } from '/lib/kit/test.js';
import { Atlas } from '/app/atlas.js';
import { bindingsOf } from '/app/bindings.js';
import { isIdle, lineNow, parseDiff } from '/app/change.js';
import { Desk } from '/app/desk.js';
import { run } from '/app/git.js';
import { impactOf, impactText, sure } from '/app/impact.js';
import { impactMap } from '/app/impact-map.js';
import { Impacts, notYet, parseRepos, parseRules, testNames } from '/app/impacts.js';
import { lasting, parseLog, Times } from '/app/times.js';

const fs = require('fs'), path = require('path');
const lines = (...rows) => `${rows.join('\n')}\n`;

test('a diff: new, gone, moved and changed files, with and without lines around', () => {
    const [a, b, c, d] = parseDiff(lines('diff --git a/src/a.js b/src/a.js', 'index 1..2 100644', '--- a/src/a.js', '+++ b/src/a.js', '@@ -2 +2,2 @@ function x', '-old', '+new', '+more', '@@ -9,2 +10,0 @@', '-one', '-two',
        'diff --git a/n.js b/n.js', 'new file mode 100644', '--- /dev/null', '+++ b/n.js', '@@ -0,0 +1 @@', '+x', 'diff --git a/o.js b/o.js', 'deleted file mode 100644', '--- a/o.js', '+++ /dev/null', '@@ -1 +0,0 @@', '-x',
        'diff --git a/lib/m.js b/lib/k.js', 'similarity index 100%', 'rename from lib/m.js', 'rename to lib/k.js'));
    eq([a.path, a.status, a.runs], ['src/a.js', 'M', [{ at: 2, n: 2, was: 2, gone: ['old'], come: ['new', 'more'] }, { at: 10, n: 0, was: 9, gone: ['one', 'two'], come: [] }]]);
    eq([[b.path, b.status, b.runs[0].at], [c.path, c.status], [d.from, d.path, d.status, d.runs.length]], [['n.js', 'A', 1], ['o.js', 'D'], ['lib/m.js', 'lib/k.js', 'R', 0]]);
    const [plain] = parseDiff(lines('--- a/x.c', '+++ b/x.c', '@@ -1,4 +1,4 @@', ' one', '-two', '+TWO', ' three', ' four')); eq(plain.runs, [{ at: 2, n: 1, was: 2, gone: ['two'], come: ['TWO'] }]);
});
test('a line of one version in the next', () => {
    const runs = [{ at: 3, n: 2, was: 3, gone: [], come: ['a', 'b'] }, { at: 10, n: 0, was: 9, gone: ['x'], come: [] }];
    eq([1, 2, 3, 8, 10].map((l) => lineNow(l, runs)), [1, 2, 5, 10, 11]);
});
test('a diff that is not applied yet is brought to the files as they are', () => {
    const now = lines('one', 'two', 'three', 'four'), make = () => ({ path: 'x', from: 'x', status: 'M', runs: [{ at: 2, n: 2, was: 2, gone: [], come: ['p', 'q'] }, { at: 6, n: 1, was: 4, gone: ['four'], come: ['FOUR'] }] }), f = make();
    notYet(f, () => now); eq([lineNow(6, f.later), lineNow(4, f.later), lineNow(1, f.later)], [4, 2, 1]);
    const g = make(); notYet(g, () => lines('one', 'p', 'q', 'two', 'three', 'FOUR')); eq(g.later, undefined, 'it is applied');
});
test('comments are no change', () => { eq(['', '  // x', ' * x', 'x = 1; // y', '*p = 1;'].map((t) => isIdle(t, 'a.cpp')), [true, true, true, false, false]); eq([isIdle('# x', 'a.py'), isIdle('# x', 'a.js')], [true, false]); });
test('names that C++ gives to scripts, over the lines of what is given', () => {
    const got = bindingsOf(lines('void install(Cls& cls) {', '    cls.method("fillText", 4, [](Args a) {', '        draw(a);', '    });', '    b.def("hvp", 4, js_tapeHvp);', '}'));
    eq(got.map((b) => [b.name, b.line, b.end]), [['fillText', 2, 4], ['hvp', 5, 5]]); check(got[1].refs.includes('js_tapeHvp'), got[1].refs.join(', '));
});
test('times out of logs', () => {
    const { tests } = parseLog(lines('  PASS  dom/test_a.js', '  FAIL  dom/test_b.js', '  ..    gfx/test_c.js  12.3s', '  PASS  gfx/test_c.js')); eq([tests.get('dom/test_a.js'), tests.get('dom/test_b.js').failed, tests.get('gfx/test_c.js').seconds], [{ seconds: 2, under: true, failed: false }, true, 12.3]);
    eq(parseLog('  PASS  dom/test_a.js\n').tests.get('dom/test_a.js').seconds, null, 'one after another there are none');
    eq(parseLog(' 3/9 Test  #3: layout_test ......   Passed    1.25 sec\n').tests.get('layout_test'), { seconds: 1.25, under: false, failed: false });
    const t = new Times(); eq([t.add('  ..    a/x.js  4.0s\n', 'k'), t.add('  ..    a/x.js  9.0s\n', 'k')], [1, 0], 'none counts twice'); eq(new Times(structuredClone(t.data())).of('a/x.js').seconds, 4);
    eq([lasting(t.of('nobody')), lasting({ seconds: 2, under: true }), lasting({ seconds: 180 })], ['time unknown', 'under 2 s', '3 min']);
});
test('rules, repositories and names of tests as they are written', () => {
    const rules = parseRules(lines('| If | Run |', '|---|---|', '| `src/render/` (x), `src/net/match*` | `cmake --build b && ./b/t` |', '| `../brass/` | `scripts/v.sh --repo brass` |')); eq(rules.length, 1); eq(['src/render/a.cpp', 'src/net/match_x.cpp', 'src/net/a.cpp'].map((p) => rules[0].paths.some((r) => r.test(p))), [true, true, false]); eq(rules[0].command, 'cmake --build b && ./b/t');
    eq(parseRepos('# name\nbro runtime self public win brass,bronze\nbrass compiler dep public win -\n'), [{ name: 'bro', deps: ['brass', 'bronze'] }, { name: 'brass', deps: [] }]);
    const name = testNames('add_test(NAME ${name} COMMAND app_${name}_tests)\nadd_test(NAME slow\n  COMMAND bench --all)'); eq(['app_gc_tests', 'bench', 'other'].map(name), ['gc', 'slow', 'other']);
});

const FILES = {
    'eng/CMakeLists.txt': lines('project(eng)', 'add_library(eng src/draw.cpp src/bind.cpp)', 'add_executable(draw_test tests/draw_test.cpp)', 'target_link_libraries(draw_test eng)'),
    'eng/src/draw.h': lines('#pragma once', 'int blend(int a);', 'int paint(int a);', 'int lonely(int a);'),
    'eng/src/draw.cpp': lines('#include "draw.h"', 'int blend(int a) {', '    return a + 1;', '}', 'int paint(int a) {', '    return blend(a);', '}', 'int lonely(int a) {', '    return a;', '}'),
    'eng/src/bind.cpp': lines('#include "draw.h"', 'void install(Cls& cls) {', '    cls.method("paintAll", 1, [](int a) {', '        return paint(a);', '    });', '}'),
    'eng/tests/draw_test.cpp': lines('#include "../src/draw.h"', 'int main() {', '    return blend(1);', '}'),
    'eng/tests/gfx/test_paint.js': lines('const c = make();', 'c.paintAll(3);'), 'eng/tests/gfx/test_other.js': lines('const c = make();', 'c.size();'),
    'eng/docs/drawing.md': lines('# Drawing', 'All of it is in src/draw.cpp.'), 'eng/docs/sound.md': lines('# Sound', 'Nothing of colours.'),
    'app/CMakeLists.txt': lines('project(app)', 'add_executable(app src/main.cpp)'), 'app/src/main.cpp': lines('#include "draw.h"', 'int show() {', '    return paint(2);', '}'),
};
const diffOf = (...rows) => parseDiff(lines('diff --git a/src/draw.cpp b/src/draw.cpp', '--- a/src/draw.cpp', '+++ b/src/draw.cpp', ...rows)), atlas = new Atlas(FILES, { tests: true }), times = new Times();
times.add(lines('  ..    native/draw_test  30.0s', '  ..    gfx/test_paint.js  3.0s'));
const given = { atlas, home: 'eng', runners: new Map([['eng', 'run_tests'], ['app', 'ctest']]), times, rules: [{ paths: [/^src\//], command: 'scripts/check.sh', why: 'AGENTS.md asks for it' }], others: [{ name: 'web', src: new Atlas({ 'main.js': 'const c = make();\nc.paintAll(1);\n' }).src }] };
const both = impactOf({ what: 'abc', says: 'Blend more', files: diffOf('@@ -3 +3 @@', '-    return a;', '+    return a + 1;', '@@ -9 +9 @@', '-    return 0;', '+    return a;') }, given);

test('functions that are changed, and what comes there in both repositories', () => {
    eq(both.changed.map((c) => [c.id, c.at]), [['src/draw.cpp/blend', 'src/draw.cpp:3'], ['src/draw.cpp/lonely', 'src/draw.cpp:9']]);
    const ids = both.reached.map((r) => r.id); check(ids.includes('src/draw.cpp/paint') && ids.includes('../app/src/main.cpp/show'), ids.join(', '));
    const near = both.reached.find((r) => r.id === 'src/draw.cpp/paint'); eq([near.distance, near.sure, near.of], [1, 'certain', 'src/draw.cpp/blend']);
});
test('its tests by calls and by the name a script calls, with their times', () => {
    const by = new Map(both.tests.map((t) => [t.name, t])), native = by.get('native/draw_test'), script = by.get('gfx/test_paint.js'); check(native && script, [...by.keys()].join(', '));
    eq([native.sure, native.seconds, native.file], ['certain', 30, 'tests/draw_test.cpp']); check(/calls blend/.test(native.why), native.why);
    check(script.sure !== 'maybe' && /paintAll/.test([script.why, ...script.also].join()), JSON.stringify(script)); check(!by.has('gfx/test_other.js') || by.get('gfx/test_other.js').sure === 'maybe', 'one that calls nothing of it');
    eq(both.run[0].command.split(' ')[0], 'tests/run_tests.sh'); eq([both.run[0].seconds, both.run[0].unknown], [33, 0]);
});
test('what no test covers, rules, documents and other repositories', () => {
    eq(both.uncovered.map((c) => c.name), ['lonely']); eq(both.gates.map((g) => g.command), ['scripts/check.sh']); check(both.docs.some((d) => d.path === 'docs/drawing.md' && d.sure !== 'maybe') && !both.docs.some((d) => d.path === 'docs/sound.md'), JSON.stringify(both.docs));
    const app = both.repos.find((r) => r.name === 'app'), web = both.repos.find((r) => r.name === 'web'); check(app && app.rows.some((r) => r.at === '../app/src/main.cpp:3'), JSON.stringify(app)); check(web && web.rows[0].at === '../web/main.js:2', JSON.stringify(web));
});
test('in words of a page at most, and as data that can be sent', () => {
    const t = impactText(both); check(/^# What abc touches\nBlend more\n/.test(t) && /Run first, in this order:\n- scripts\/check\.sh/.test(t) && /No test is known to reach:\n- lonely \(src\/draw\.cpp:9\)/.test(t), t); eq(JSON.parse(JSON.stringify(both)), both);
    const many = { ...both, changed: [], uncovered: [], reached: [], tests: [], docs: [], repos: [] }; for (let i = 0; i < 90; i++) { many.changed.push({ ...both.changed[0], at: `src/f${i}.cpp:1` }); many.uncovered.push(both.uncovered[0]); many.reached.push(both.reached[0]); many.tests.push(both.tests[0]); many.docs.push({ path: `docs/d${i}.md`, sure: 'likely', why: 'x' }); many.repos.push(both.repos[0]); }
    const rows = impactText(many).split('\n'); check(rows.length <= 65 && rows.every((r) => r.length < 1000), `${rows.length} lines`);
});
test('only comments, a name alone, and what is not there', () => {
    const idle = impactOf({ what: 'x', files: diffOf('@@ -3,0 +4 @@', '+    // more') }, given); eq([idle.files[0].idle, idle.changed.length, idle.tests.length, idle.gates.length], [true, 0, 0, 0]); check(/comments only/.test(impactText(idle)), 'said');
    eq(impactOf({ what: 'a change to paint', names: ['paint'] }, given).changed.map((c) => c.id), ['src/draw.cpp/paint']);
    let no = ''; try { impactOf({ what: 'x', names: ['nobody'] }, given); } catch (e) { no = e.message; } check(/Nothing here is called "nobody"/.test(no), no);
    eq([0.9, 0.5, 0.1].map(sure), ['certain', 'likely', 'maybe']);
});
test('as a picture without faults, each box with its place', () => {
    const { spec, places } = impactMap(both), d = diagram(spec), bad = d.check().filter((f) => f.severity === 'error'); check(!bad.length, bad.map((f) => f.what).join(' | '));
    const has = (id) => spec.nodes.find((n) => n.id === id); eq([has('src/draw.cpp/lonely').tone, has('src/draw.cpp/blend').tone], ['red', 'solid']); eq(places['src/draw.cpp/blend'], { file: 'src/draw.cpp', line: 3 }); eq(places['test native/draw_test'], { file: 'tests/draw_test.cpp', line: 1 });
    check(spec.edges.some((e) => e.from === 'src/draw.cpp/blend' && e.to === 'test native/draw_test') && has('repository app'), 'joined'); eq(impactMap(both, { move: (p) => `../${p}` }).places['../src/draw.cpp/blend'].file, '../src/draw.cpp', 'seen from a folder in it');
    const none = impactMap(impactOf({ what: 'x', files: diffOf('@@ -3,0 +4 @@', '+    // more') }, given)); eq(none.spec.nodes.length >= 1 && diagram(none.spec).width > 0, true, 'and of nothing');
});

// --- on the disk ----------------------------------------------------------------------------------------

const root = path.join(require('os').tmpdir(), `bro-codemap-impact-${Date.now()}`), eng = path.join(root, 'eng'), write = (name, body) => { const f = path.join(root, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
const git = async (...args) => { const r = await run('git', args, eng); if (r.code) throw new Error(`git ${args[0]}: ${r.error}`); return r.text.trim(); };
try {
    for (const [p, t] of Object.entries(FILES)) write(p, t);
    write('eng/scripts/repos.txt', '# name\neng core self public win -\napp app - public win eng\nother app - public win app\n'); write('eng/tests/run_tests.sh', 'NATIVE_TESTS=(draw_test\n  more_test)\n'); write('run.log', '  ..    native/draw_test  7.0s\n');
    let ready = true;
    try {
        await git('init', '-q'); for (const [k, v] of [['user.name', 'Tester'], ['user.email', 'tester@example.invalid'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false'], ['core.hooksPath', '.git/hooks']]) await git('config', k, v);
        await git('add', '.'); await git('commit', '-q', '-m', 'First');
        write('eng/src/draw.cpp', FILES['eng/src/draw.cpp'].replace('return a + 1;', 'return a + 2;').replace(/int lonely[\s\S]*/, '')); await git('commit', '-q', '-a', '-m', 'Blend more');
        // The commit's lines are three farther down by now.
        write('eng/src/draw.cpp', `// one\n// two\n// three\n${fs.readFileSync(path.join(eng, 'src/draw.cpp'), 'utf8')}`);
    } catch (e) { ready = false; console.log(`    no git here (${e.message}): what needs it is left out`); }
    if (ready) {
        const i = await new Impacts(eng, { logs: [path.join(root, 'run.log')] }).open(), head = await i.of('HEAD'), first = await i.of('HEAD~1'), open = await i.of(''), name = await i.of('paint'), patch = await i.of(await git('diff', 'HEAD~1', 'HEAD'));
        test('a commit is read with the repository that builds against this one', () => {
            eq([head.home, head.says, i.runners.get('eng'), i.neighbours()], ['eng', 'Blend more', 'run_tests', ['app']]); eq(head.changed.map((c) => [c.name, c.at]), [['blend', 'src/draw.cpp:6']], 'where the line is now'); eq(head.gone.map((g) => g.name), ['lonely']);
            eq(head.tests.find((t) => t.name === 'native/draw_test').seconds, 7); check(head.repos.some((r) => r.name === 'app'), JSON.stringify(head.repos));
        });
        test('the first commit, what is not committed, a name and a diff', () => {
            check(first.files.every((f) => f.status === 'A') && first.files.length > 5, JSON.stringify(first.files)); eq([open.files.map((f) => [f.path, f.idle])], [[['src/draw.cpp', true]]]); eq([name.what, name.changed[0].name], ['a change to paint', 'paint']); eq(patch.files.map((f) => f.path), ['src/draw.cpp']);
        });
        const desk = new Desk(); await desk.open(path.join(eng, 'src'));
        const got = await desk.impact('HEAD'), p = structuredClone(desk.picture({ kind: 'impact', of: 'HEAD' }, { colour: 'kind', size: false, tests: false })), whole = structuredClone(desk.beside(p.at)).whole.impact;
        test('the desk draws it with paths from the folder that is open', () => {
            check(/^# What HEAD touches/.test(got.text) && desk.words(p.at) === got.text, got.text); eq(p.places['draw.cpp/blend'], { file: 'draw.cpp', line: 6 }); eq(p.places['test native/draw_test'].file, '../tests/draw_test.cpp');
            eq(desk.beside(p.at, { node: 'draw.cpp/blend' }).node.what, 'function'); eq(desk.beside(p.at, { node: 'test native/draw_test' }).node.place.file, '../tests/draw_test.cpp'); check(whole.tests.of && whole.tests.rows[0].file.startsWith('../'), JSON.stringify(whole.tests));
        });
    }
} finally { try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* the system clears it */ } }
done('codemap impact');
