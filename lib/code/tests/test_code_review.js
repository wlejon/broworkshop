// A change read as a reviewer: what is asked about, what is not, and who uses what changed.
import { check, eq, test, done, waitRealtime } from '/lib/kit/test.js';
import { Names } from '/lib/code/names.js';
import { isTestFile, review, risksIn } from '/lib/code/review.js';

const settle = (promise) => { let state = 0, value, error; Promise.resolve(promise).then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitRealtime(() => state, 'the review'); if (state === 2) throw error; return value; };
const risks = (before, after, file = 'a.js') => risksIn(before, after, { file }).map((r) => [r.side, r.line, r.kind]);

test('checks that are gone or ask less', () => {
    const f = (body) => `function f(a, b) {\n${body}    return a.b;\n}\n`;
    eq(risks(f('    if (!a) return null;\n'), f('')), [['old', 2, 'check']]);
    eq(risks(f('    if (!a) {\n        throw new Error("no");\n    }\n'), f('')), [['old', 2, 'check']]);
    eq(risks(f('    if (a && b.ok) go();\n'), f('    if (a) go();\n')), [['new', 2, 'check']]);
    eq(risks(f('    if (!a) return null;\n'), f('    if (!a || !b) return null;\n')), [], 'one that asks more');
    eq(risks(f('    if (!a) return null;\n    go();\n'), f('    go();\n    if (!a) return null;\n')), [], 'one that only moved');
    eq(risks(f('    if (a) show();\n'), f('')), [], 'one that keeps nothing out');
    eq(risks('def f(a):\n    if not a:\n        return None\n    return a.b\n', 'def f(a):\n    return a.b\n', 'a.py'), [['old', 2, 'check']]);
    check(/The test asks less/.test(risksIn('eq(a, 1);\ngo();\n', 'go();\n', { file: 'tests/test_a.js' })[0].why), 'in a test');
});

test('values, operators and waits', () => {
    eq(risksIn('const MOST = 100;\n', 'const MOST = 1000;\n', { file: 'a.js' }).map((r) => r.why), ['100 became 1000']);
    eq(risksIn('if (a < b) go();\n', 'if (a <= b) go();\n', { file: 'a.js' }).map((r) => r.why), ['< became <=']);
    eq(risks('go(a && b);\n', 'go(a || b);\n'), [['new', 1, 'condition']]);
    eq(risks('await save(a);\n', 'save(a);\n'), [['new', 1, 'await']]);
    eq(risks('// at most 10\ngo();\n', '// at most 20\ngo();\n'), [], 'a comment');
});

test('errors that nobody hears of', () => {
    const f = (c) => `try {\n    go();\n} ${c}\n`;
    eq(risks('go();\n', f('catch {}')), [['new', 3, 'error']]);
    eq(risks('go();\n', f('catch (e) { /* as before */ }')), [['new', 3, 'error']]);
    eq(risks('go();\n', f('catch (e) { show(e); }')), []);
    eq(risks('go();\n', f('catch (e) { show("failed"); }')), [['new', 3, 'error']]);
    eq(risks('go();\n', 'go().catch(() => null);\n'), [['new', 1, 'error']]);
    eq(risks('go();\n', 'go().catch((e) => show(e));\n'), []);
    eq(risks('go();\n', '// catch {}\nconst s = "catch {}";\ngo();\n'), [], 'words that are no code');
    eq(risks('go()\n', 'try:\n    go()\nexcept OSError:\n    pass\n', 'a.py'), [['new', 3, 'error']]);
    const old = f('catch {}');
    eq(risks(old, `// one line more\n${old}`), [], 'what was so before');
});

test('tests that are turned off, and what was left in', () => {
    eq(risks('test("a", go);\n', 'test.skip("a", go);\n', 'a.test.js'), [['new', 1, 'test']]);
    eq(risks('go();\n', 'debugger;\ngo();\n'), [['new', 1, 'left']]);
    eq([isTestFile('src/a.test.js'), isTestFile('tests/a.js'), isTestFile('lib\\test_a.py'), isTestFile('src/latest.js'), isTestFile('contest/a.js')], [true, true, true, false, false]);
});

test('the functions, who calls them and what tests them', () => {
    const before = 'export function load(url, how = 1) {\n    return url;\n}\nfunction gone() {\n    return 2;\n}\nfunction same() {\n    // one\n    return 1;\n}\n';
    const after = 'export function load(url, name, how = 2) {\n    return url + name;\n}\nfunction same() {\n    // two\n    return 1;\n}\nfunction fresh() {\n    return 3;\n}\n';
    const files = { 'a.js': after, 'use.js': 'load("x");\nload("x", "y", 3);\ngone();\n', 'tests/test_a.js': 'import { load } from "../a.js";\nload("a", "b");\n' };
    const names = new Names({ read: (f) => files[f] ?? null });
    names.setFiles(Object.keys(files));
    settle(names.whole());
    const r = settle(review({ file: 'a.js', before, after, names })), by = Object.fromEntries(r.functions.map((f) => [f.name, f]));
    eq(Object.keys(by).sort().map((n) => [n, by[n].how]), [['fresh', 'new'], ['gone', 'removed'], ['load', 'changed'], ['same', 'comment']]);
    eq([by.load.callers.count, by.load.callers.places.map((p) => [p.file, p.line]), by.load.tests.map((t) => [t.file, t.places.length]), by.load.same], [2, [['use.js', 1], ['use.js', 2]], [['tests/test_a.js', 1]], 0]);
    eq(by.load.takes, { before: 'url, how = 1', after: 'url, name, how = 2' });
    const why = r.risks.map((x) => `${x.kind}: ${x.why}`).join('\n');
    check(/removed: gone is gone and still called or used in 1 place/.test(why), why);
    check(/default: The default of how was 1 and is 2/.test(why) && !/^value/m.test(why), why);
    check(/callers: 1 call of load gives fewer or more than it takes: use\.js:1/.test(why), why);
    const alone = settle(review({ file: 'a.txt', before: 'a\n', after: 'b\n' }));
    eq([alone.functions, alone.risks], [[], []]);
});

done('lib/code review');
