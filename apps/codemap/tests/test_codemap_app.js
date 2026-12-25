// Codemap as it is used: a folder of its own in a git repository of its own, opened,
// walked through with clicks, searched, compared, saved, and asked by an agent.
//
// Run: scripts/validate.sh --tests apps/codemap

import { check, clickOn, done, eq, frames, press, q, setValue, shot, test, text, typeInto, waitRealtime } from '/lib/kit/test.js';
import { run } from '/app/git.js';
import { app } from '/app/main.js';

const fs = require('fs'), path = require('path');
const root = path.join(require('os').tmpdir(), `bro-codemap-test-${Date.now()}`), repo = path.join(root, 'shop (new)');
const write = (name, body) => { const f = path.join(repo, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
const settle = (promise, what, ms = 30000) => { let state = 0, error = null, value; Promise.resolve(promise).then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitRealtime(() => state, what, ms); if (state === 2) throw error; return value; };
const git = (...args) => { const r = settle(run('git', args, repo), `git ${args[0]}`); if (r.code) throw new Error(`git ${args[0]}: ${r.error}`); return r.text.trim(); };
/** A real click on a node, after a walk's short rest. */
const hit = (id) => {
    frames(30);
    const b = app.d.box(id), { view } = app.d, r = view.svg.getBoundingClientRect();
    check(b, `${id} is in the picture`);
    click(r.left + view.tx + (b.x + b.w / 2) * view.k, r.top + view.ty + (b.y + b.h / 2) * view.k, 0);
    frames(2);
};
const rows = (pane) => [...document.querySelectorAll(`#${pane} button.row .row-name`)].map((e) => e.textContent);
const saved = app.prefs.snapshot(), { codemap } = globalThis;

write('src/main.js', "import { load } from './store/load.js';\nimport { Box } from './box.js';\nexport function start() {\n    const b = new Box();\n    b.open(load());\n}\nstart();\n");
write('src/box.js', 'export class Box {\n    open(x) { return this.turn(x); }\n    turn(x) { return x; }\n}\n');
write('src/store/load.js', "import { save, keep } from './save.js';\nexport function load() {\n    return save(1);\n}\n");
write('src/store/save.js', "import { load } from './load.js';\nexport function save(x) {\n    return x || load();\n}\nexport const keep = 1;\n");
write('src/native/fast.cpp', 'int quick_sum(int a, int b) {\n    return a + b;\n}\nint twice(int a) { return quick_sum(a, a); }\n');
write('src/native/fast.go', 'func quickSum(a int, b int) int {\n    return a + b\n}\nfunc twice(a int) int {\n    return quickSum(a, a)\n}\n');
write('tests/test_main.js', "import { start } from '../src/main.js';\nstart();\n");
let withGit = true;
try {
    git('init', '-q');
    for (const [k, v] of [['user.name', 'Tester'], ['user.email', 'tester@example.invalid'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false'], ['core.hooksPath', '.git/hooks']]) git('config', k, v);
    git('add', '.'); git('commit', '-q', '-m', 'First');
    write('src/box.js', 'export class Box {\n    open(x) { return this.turn(x); }\n    turn(x) { return x + 1; }\n}\n');
    write('src/main.js', "import { load } from './store/load.js';\nimport { Box } from './box.js';\nexport function start() {\n    const b = new Box();\n    b.open(load() + 1);\n}\nstart();\n");
    git('commit', '-q', '-a', '-m', 'Second');
} catch (e) { withGit = false; console.log(`    no git here (${e.message}): what needs it is left out`); }

try {
    app.prefs.set({ colour: 'kind', size: false, tests: false, recent: [] });
    app.look({ colour: 'kind', size: false, tests: false });

    test('a folder is opened, brackets in its name and all', () => {
        settle(app.openFolder(repo), 'the folder');
        eq(app.view, { kind: 'modules' }); eq([...document.querySelectorAll('#kinds button')].map((b) => b.textContent), ['Modules', 'Classes', 'Calls', 'States']);
        check(app.seen('src/main.js') && q('#welcome').hidden, 'its modules'); check(/boxes, \d+ lines/.test(text('#status')), text('#status'));
        const f = app.d.check().filter((x) => x.severity === 'error');
        check(!f.length, f.map((x) => x.what).join(' | '));
        if (withGit) { settle(app.learned, 'its history'); eq(app.history.commits.length, 2); eq(text('#git'), '2 commits'); }
        frames(5); shot('modules');
    });
    test('a click on a file shows its code, and what uses it', () => {
        hit('src/box.js');
        eq(app.chosen, ['src/box.js']); check(app.pane.shown && app.pane.file === 'src/box.js', 'beside the picture'); check(app.pane.editor.value.startsWith('export class Box'), 'its text');
        eq(text('#here h2'), 'box.js'); check(rows('here').includes('main.js') && rows('here').includes('Box'), rows('here').join(', '));
        frames(5); shot('code');
    });
    test('a click on a box of many goes in, back comes out', () => {
        app.go({ kind: 'modules', max: 3 });
        check(app.seen('src/store/'), app.spec.nodes.map((n) => n.id).join(', '));
        hit('src/store/');
        eq(app.view.within, 'src/store'); check(app.seen('src/store/load.js'), 'what is in it'); check(/store/.test(text('#crumbs')), text('#crumbs'));
        clickOn('#back'); check(!app.view.within && app.seen('src/store/'), 'out again'); eq(app.chosen, ['src/store/'], 'where one came from');
        clickOn('#forward'); eq(app.view.within, 'src/store');
        press('Backspace'); eq(app.view.within, 'src', 'one folder out');
    });
    test('search finds a function and shows it with what uses it', () => {
        typeInto('#find', 'load'); frames(2);
        check(!q('#found').hidden && rows('found')[0] === 'load', rows('found').join(', '));
        press('Enter'); frames(2);
        eq(app.view, { kind: 'calls', focus: 'src/store/load.js/load', depth: 1, way: 'both' }); eq(app.chosen, ['src/store/load.js/load']);
        check(app.seen('src/main.js/start') && app.seen('src/store/save.js/save'), 'those who call it'); eq([app.pane.file, app.pane.line], ['src/store/load.js', 2]);
        check(q('#found').hidden, 'the list is gone'); shot('found');
    });
    test('a name in C++ is known to the pictures, one in Go is found by its letters', () => {
        const c = settle(codemap.uses('quick_sum'), 'its uses');
        eq(c.at, 'src/native/fast.cpp:1'); eq(c.by.map((p) => `${p.id} ${p.at}`), ['src/native/fast.cpp/twice src/native/fast.cpp:4']); eq(text('#here h2'), 'quick_sum');
        settle(app.names.whole(), 'the names');
        const u = settle(codemap.uses('quickSum'), 'its uses');
        eq(u.at, 'src/native/fast.go:1'); check(u.by.some((p) => p.at === 'src/native/fast.go:5'), JSON.stringify(u.by)); eq(text('#here h2'), 'quickSum');
    });
    test('a folder is explained beside the picture, and a question answered', () => {
        app.go({ kind: 'modules', within: 'src/store' }); app.select([]); app.panels.here();
        clickOn('#here [data-explain]'); eq(text('#here h2'), 'src/store'); check(rows('here').includes('load.js') && rows('here').includes('load'), rows('here').join(', ')); shot('explain');
        const said = settle(codemap.explain('src/store'), 'a page'); check(/Where others come in:\n- src\/store\/load\.js:1, imported by 1 file from outside for load/.test(said), said);
        eq(settle(codemap.ask('what uses Box', { json: true }), 'an answer').links.map((l) => l.id), ['src/main.js/start', 'src/main.js/start']);
    });
    test('what a change would touch', () => {
        const t = settle(codemap.touches('src/store/save.js'), 'its reach');
        check(/3 things in 2 files, and 1 test file/.test(t), t); eq(app.view.kind, 'touch'); check(app.seen('tests/test_main.js'), 'the test is seen');
        hit('tests/test_main.js'); eq(app.pane.file, 'tests/test_main.js'); shot('touch');
    });
    test('circles are listed with the import that ends each', () => {
        clickOn('#tabs [data-tab=circles]');
        eq(q('#circles [data-cut]').querySelector('.row-name').textContent, 'save.js -> load.js');
        clickOn('#circles [data-cut]'); eq([app.pane.file, app.pane.line], ['src/store/save.js', 1]);
        clickOn('#circles [data-circle]'); eq(app.view.among, ['src/store/load.js', 'src/store/save.js']); eq(app.spec.edges.filter((e) => e.tone === 'red').length, 2);
        clickOn('#tabs [data-tab=here]');
    });
    test('sizes, tests and colours', () => {
        app.go({ kind: 'modules' });
        setValue('#size', true); check(/line/.test(app.spec.nodes.find((n) => n.id === 'src/main.js').detail), 'lines told'); setValue('#size', false);
        setValue('#tests', true); check(app.seen('tests/test_main.js'), 'tests taken in'); setValue('#tests', false); check(!app.seen('tests/test_main.js'), 'and left out');
        if (!withGit) return;
        setValue('#colour', 'often'); check(app.spec.nodes.find((n) => n.id === 'src/box.js').fill !== app.spec.nodes.find((n) => n.id === 'src/store/load.js').fill, 'two changes are not one'); shot('often');
        setValue('#colour', 'together'); hit('src/box.js'); check(/with it 100%/.test(app.spec.nodes.find((n) => n.id === 'src/main.js').detail), 'changed with it'); setValue('#colour', 'kind');
    });
    if (withGit) test('compared with the commit before', () => {
        const first = git('rev-list', '--max-parents=0', 'HEAD');
        write('src/extra.js', "import { save } from './store/save.js';\nexport const extra = () => save(2);\n");
        settle(app.again(), 'read again');
        const said = settle(codemap.compare(first), 'the other version');
        check(/New files \(1\):\n- src\/extra\.js/.test(said) && /Changed files \(2\)/.test(said), said);
        eq(app.view, { kind: 'compare', with: first }); eq(app.spec.nodes.find((n) => n.id === 'src/extra.js').tone, 'green'); check(rows('versions').includes('extra.js'), rows('versions').join(', '));
        hit('src/box.js'); check(app.pane.diff && app.pane.diff.hunks.length === 1, 'what differs in it'); shot('compare');
        let no = null; try { settle(app.compareWith('no-such-version'), 'none'); } catch (e) { no = e; } check(no && /no version "no-such-version"/.test(no.message), `${no}`);
        const h = settle(codemap.history('src/box.js'), 'history'); eq(h.commits.map((c) => c.subject), ['Second', 'First']);
    });
    test('saved as a picture, a page and words', () => {
        app.go({ kind: 'modules' });
        const at = (e) => path.join(root, `out.${e}`), head = (e, n) => fs.readFileSync(at(e)).subarray(0, n);
        for (const e of ['svg', 'png', 'pdf', 'md']) { codemap.save(at(e)); check(fs.statSync(at(e)).size > 300, e); }
        check(/^<svg|^<\?xml/.test(fs.readFileSync(at('svg'), 'utf8')), 'SVG'); eq([...head('png', 4)], [0x89, 0x50, 0x4e, 0x47]); eq(String.fromCharCode(...head('pdf', 5)), '%PDF-');
        check(/- src\/main\.js:1/.test(fs.readFileSync(at('md'), 'utf8')), 'words with places');
        let no = ''; try { codemap.save(at('doc')); } catch (e) { no = e.message; } check(/not \.doc/.test(no), no);
    });
    test('an agent walks with calls, and is told what does not go', () => {
        check(/touches\(name\)/.test(codemap.help()), 'help');
        check(/start/.test(codemap.show({ kind: 'calls', focus: 'load' })), 'calls round one'); eq(app.view.focus, 'src/store/load.js/load');
        check(/^# /.test(codemap.back()), 'back'); eq(codemap.find('Box.turn')[0].at, 'src/box.js:3');
        let no = ''; try { codemap.show({ kind: 'modules', within: 'nowhere' }); } catch (e) { no = e.message; } check(/nothing is in "nowhere"/.test(no), no); check(app.spec && app.view.within !== 'nowhere', 'one stays where one was');
    });
} finally {
    app.prefs.restore(saved);
    try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* git may hold a file for a moment; it is a folder of the system's own for such */ }
}
done('codemap');
