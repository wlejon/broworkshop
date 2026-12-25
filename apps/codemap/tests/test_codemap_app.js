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
/** Until all that was asked for is on the page; the answers come from a Worker. */
const calm = () => { settle(app.idle(), 'the page to have its answers'); frames(1); };
const go = (view) => { const there = settle(app.go(view), 'a picture'); calm(); return there; };
const press2 = (sel) => { clickOn(sel); calm(); }, set = (sel, v) => { setValue(sel, v); calm(); };
/** A real click on a node, after a walk's short rest. */
const hit = (id) => {
    frames(30);
    const b = app.d.box(id), { view } = app.d, r = view.svg.getBoundingClientRect();
    check(b, `${id} is in the picture`);
    click(r.left + view.tx + (b.x + b.w / 2) * view.k, r.top + view.ty + (b.y + b.h / 2) * view.k, 0);
    frames(2); calm();
};
const rows = (pane) => [...document.querySelectorAll(`#${pane} button.row .row-name`)].map((e) => e.textContent), node = (id) => app.spec.nodes.find((n) => n.id === id);
const saved = app.prefs.snapshot(), { codemap } = globalThis;
/** What an agent is told, or why it is not. */
const told = (name, ...args) => settle(codemap[name](...args), name), refused = (name, ...args) => { try { told(name, ...args); } catch (e) { return e.message; } return ''; };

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
    app.prefs.set({ colour: 'kind', size: false, tests: false });
    settle(app.look({ colour: 'kind', size: false, tests: false }), 'the settings');

    test('a folder is opened, brackets in its name and all', () => {
        settle(app.openFolder(repo), 'the folder');
        eq(app.view, { kind: 'modules' }); eq([...document.querySelectorAll('#kinds button')].map((b) => b.textContent), ['Modules', 'Classes', 'Calls', 'States']);
        check(app.seen('src/main.js') && q('#welcome').hidden, 'its modules'); check(/boxes, \d+ links/.test(text('#status')), text('#status'));
        const f = app.d.check().filter((x) => x.severity === 'error');
        check(!f.length, f.map((x) => x.what).join(' | '));
        if (withGit) { settle(app.learned, 'its history'); eq(app.history.commits, 2); eq(text('#git'), '2 commits'); }
        calm(); check(/source file/.test(text('#here')), text('#here')); frames(5); shot('modules');
    });
    test('a click on a file shows its code, and what uses it', () => {
        hit('src/box.js');
        eq(app.chosen, ['src/box.js']); check(app.pane.shown && app.pane.file === 'src/box.js', 'beside the picture'); check(app.pane.editor.value.startsWith('export class Box'), 'its text');
        eq(text('#here h2'), 'box.js'); check(rows('here').includes('main.js') && rows('here').includes('Box'), rows('here').join(', '));
        frames(5); shot('code');
        press2('#kinds button:nth-child(3)'); eq([app.view.kind, app.pane.shown], ['calls', false], 'another kind of picture has the room to itself');
    });
    test('a click on a box of many goes in, back comes out', () => {
        go({ kind: 'modules', max: 3 });
        check(app.seen('src/store/'), app.spec.nodes.map((n) => n.id).join(', '));
        hit('src/store/');
        eq(app.view.within, 'src/store'); check(app.seen('src/store/load.js'), 'what is in it'); check(/store/.test(text('#crumbs')), text('#crumbs'));
        press2('#back'); check(!app.view.within && app.seen('src/store/'), 'out again'); eq(app.chosen, ['src/store/'], 'where one came from');
        press2('#forward'); eq(app.view.within, 'src/store');
        press('Backspace'); calm(); eq(app.view.within, 'src', 'one folder out');
    });
    test('of several pictures asked for at once the newest comes, and two steps back are two', () => {
        const { at } = app.walk, first = app.go({ kind: 'classes' }), last = app.go({ kind: 'calls' });
        eq([settle(first, 'the first'), settle(last, 'the last')], [null, true]); eq([app.view.kind, app.kind, app.walk.at], ['calls', 'calls', at + 1]);
        go({ kind: 'classes' }); app.back(); settle(app.back(), 'two steps'); calm(); eq(app.walk.at, at);
        eq(settle(app.go({ kind: 'modules', within: 'nowhere' }), 'none'), false); check(/nothing is in "nowhere"/.test(text('#status')) && app.walk.at === at && app.spec, 'what cannot be drawn takes nothing away');
    });
    test('search finds a function and shows it with what uses it', () => {
        typeInto('#find', 'load'); calm();
        check(!q('#found').hidden && rows('found')[0] === 'load', rows('found').join(', '));
        press('Enter'); calm();
        eq(app.view, { kind: 'calls', focus: 'src/store/load.js/load', depth: 1, way: 'both' }); eq(app.chosen, ['src/store/load.js/load']);
        check(app.seen('src/main.js/start') && app.seen('src/store/save.js/save'), 'those who call it'); eq([app.pane.file, app.pane.line], ['src/store/load.js', 2]);
        check(q('#found').hidden, 'the list is gone'); shot('found');
    });
    test('a name in C++ is known to the pictures, one in Go is found by its letters', () => {
        const c = told('uses', 'quick_sum'); calm();
        eq(c.at, 'src/native/fast.cpp:1'); eq(c.by.map((p) => `${p.id} ${p.at}`), ['src/native/fast.cpp/twice src/native/fast.cpp:4']); eq(text('#here h2'), 'quick_sum');
        settle(app.names.whole(), 'the names');
        const u = told('uses', 'quickSum'); calm();
        eq(u.at, 'src/native/fast.go:1'); check(u.by.some((p) => p.at === 'src/native/fast.go:5'), JSON.stringify(u.by)); eq(text('#here h2'), 'quickSum');
    });
    test('a folder is explained beside the picture, and a question answered', () => {
        go({ kind: 'modules', within: 'src/store' }); app.select([]); calm();
        press2('#here [data-explain]'); eq(text('#here h2'), 'src/store'); check(rows('here').includes('load.js') && rows('here').includes('load'), rows('here').join(', ')); shot('explain');
        const said = told('explain', 'src/store'); check(/Where others come in:\n- src\/store\/load\.js:1, imported by 1 file from outside for load/.test(said), said);
        eq(told('ask', 'what uses Box', { json: true }).links.map((l) => l.id), ['src/main.js/start', 'src/main.js/start']);
    });
    test('what a change would touch', () => {
        const t = told('touches', 'src/store/save.js'); calm();
        check(/3 things in 2 files, and 1 test file/.test(t), t); eq(app.view.kind, 'touch'); check(app.seen('tests/test_main.js'), 'the test is seen'); check(rows('here').includes('test_main.js'), rows('here').join(', '));
        hit('tests/test_main.js'); eq(app.pane.file, 'tests/test_main.js'); shot('touch');
    });
    test('circles are listed with the import that ends each', () => {
        press2('#tabs [data-tab=circles]');
        eq(q('#circles [data-cut]').querySelector('.row-name').textContent, 'save.js -> load.js');
        press2('#circles [data-cut]'); eq([app.pane.file, app.pane.line], ['src/store/save.js', 1]);
        press2('#circles [data-circle]'); eq(app.view.among, ['src/store/load.js', 'src/store/save.js']); eq(app.spec.edges.filter((e) => e.tone === 'red').length, 2);
        press2('#tabs [data-tab=here]');
    });
    test('sizes, tests and colours', () => {
        go({ kind: 'modules' });
        settle(app.look({ size: true }), 'another look'); check(/line/.test(node('src/main.js').detail), 'lines told'); settle(app.look({ size: false }), 'another look');
        settle(app.look({ tests: true }), 'another look'); check(app.seen('tests/test_main.js'), 'tests taken in'); settle(app.look({ tests: false }), 'another look'); check(!app.seen('tests/test_main.js'), 'and left out');
        if (!withGit) return;
        settle(app.look({ colour: 'often' }), 'another look'); check(node('src/box.js').fill !== node('src/store/load.js').fill, 'two changes are not one'); shot('often');
        settle(app.look({ colour: 'together' }), 'another look'); hit('src/box.js'); check(/with it 100%/.test(node('src/main.js').detail), 'changed with it'); settle(app.look({ colour: 'kind' }), 'another look');
    });
    if (withGit) test('compared with the commit before', () => {
        const first = git('rev-list', '--max-parents=0', 'HEAD');
        write('src/extra.js', "import { save } from './store/save.js';\nexport const extra = () => save(2);\n");
        settle(app.again(), 'read again');
        const said = told('compare', first); calm();
        check(/New files \(1\):\n- src\/extra\.js/.test(said) && /Changed files \(2\)/.test(said), said);
        eq(app.view, { kind: 'compare', with: first }); eq(node('src/extra.js').tone, 'green'); check(rows('versions').includes('extra.js'), rows('versions').join(', '));
        hit('src/box.js'); check(app.pane.diff && app.pane.diff.hunks.length === 1, 'what differs in it'); shot('compare');
        const no = refused('compare', 'no-such-version'); check(/no version "no-such-version"/.test(no), no);
        eq(told('history', 'src/box.js').commits.map((c) => c.subject), ['Second', 'First']);
    });
    if (withGit) test('what the last commit touches, as a picture with the tests to run first', () => {
        const said = told('impact', 'HEAD'); calm();
        check(/^# What HEAD touches\nSecond\n/.test(said), said); eq([app.view, text('#here h2')], [{ kind: 'impact', of: 'HEAD' }, 'What HEAD touches']); check(app.seen('src/main.js/start') && app.seen('src/box.js/Box/turn'), app.spec.nodes.map((n) => n.id).join(', '));
        check(rows('here').includes('tests/test_main.js'), rows('here').join(', ')); hit('src/box.js/Box/turn'); eq([app.pane.file, app.pane.line], ['src/box.js', 3]); shot('impact');
        press2('#tabs [data-tab=versions]'); set('#version', ''); press2('#version-impact'); eq(app.view, { kind: 'impact', of: '' }); check(app.spec.nodes.some((n) => n.id.startsWith('src/extra.js')), 'what is not committed');
        press2('#back'); eq(app.view.of, 'HEAD');
    });
    test('saved as a picture, a page and words', () => {
        go({ kind: 'modules' });
        const at = (e) => path.join(root, `out.${e}`), head = (e, n) => fs.readFileSync(at(e)).subarray(0, n);
        for (const e of ['svg', 'png', 'pdf', 'md']) { told('save', at(e)); check(fs.statSync(at(e)).size > 300, e); }
        check(/^<svg|^<\?xml/.test(fs.readFileSync(at('svg'), 'utf8')), 'SVG'); eq([...head('png', 4)], [0x89, 0x50, 0x4e, 0x47]); eq(String.fromCharCode(...head('pdf', 5)), '%PDF-');
        check(/- src\/main\.js:1/.test(fs.readFileSync(at('md'), 'utf8')), 'words with places');
        const no = refused('save', at('doc')); check(/not \.doc/.test(no), no);
    });
    test('an agent walks with calls, and is told what does not go', () => {
        check(/touches\(name\)/.test(codemap.help()), 'help');
        check(/start/.test(told('show', { kind: 'calls', focus: 'load' })), 'calls round one'); eq(app.view.focus, 'src/store/load.js/load');
        check(/^# /.test(told('back')), 'back'); eq(told('find', 'Box.turn')[0].at, 'src/box.js:3');
        const no = refused('show', { kind: 'modules', within: 'nowhere' }); check(/nothing is in "nowhere"/.test(no), no); check(app.spec && app.view.within !== 'nowhere', 'one stays where one was');
    });
    test('a folder that is opened while another is read takes its place', () => {
        const first = app.openFolder(path.join(repo, 'src')), last = app.openFolder(repo);
        eq(settle(first, 'the first'), null); check(settle(last, 'the last').name === 'shop (new)' && app.seen('src/main.js'), 'the last one'); calm();
        let no = ''; try { settle(app.openFolder(path.join(root, 'nowhere')), 'none'); } catch (e) { no = e.message; } check(/there is no folder/.test(no) && app.desk && app.seen('src/main.js'), `what is open stays: ${no}`);
    });
    test('the page goes on while a larger folder is read and drawn', () => {
        // How long the longest frame took, with all that the page did in it. The times are said, for on a machine
        // that is busy with other things frames are long too; only what is far too long fails.
        const lib = path.resolve(bro.appDir, '../../lib'), slow = [];
        const during = (what, start) => {
            let over = false, error = null, most = 0, many = 0, all = 0, at = '';
            // What the longest frame was at, by what was so before it and after.
            const end = Date.now() + 60000, now = () => [app.next || null, app.d], frame = (work) => {
                const [next, d] = now(), t = perf.now();
                work();
                const ms = perf.now() - t, [next2, d2] = now(), was = d2 !== d ? 'showing it' : next2 && !next ? 'taking the picture in' : next2 ? 'putting a slice' : 'other work';
                all++; if (ms > 8) many++;
                if (ms > most) { most = ms; at = was; }
                wallSleep(4);
            };
            frame(() => { start().then(() => { over = true; }, (e) => { error = e; over = true; }); });
            while (!over && Date.now() < end) frame(() => advanceTime(16));
            if (error || !over) throw error || new Error(`${what} did not end`);
            // A panel's answer comes after the picture.
            for (let i = 0; i < 10; i++) frame(() => advanceTime(16));
            slow.push([what, most, at, many, all]);
        };
        during('open', () => app.openFolder(lib)); for (const kind of ['calls', 'classes', 'modules']) during(kind, () => app.go({ kind }));
        during('circles', () => { app.tabs.select('circles'); return app.idle(); }); during('search', () => app.search('load')); app.shut();
        during('colour', () => app.look({ colour: 'often' })); during('save', () => app.save(path.join(root, 'large.png')));
        console.log(`    longest frame while: ${slow.map(([w, ms, at, many, all]) => `${w} ${ms.toFixed(1)} ms ${at}, ${many} of ${all} over 8`).join('; ')}; ${text('#status')}`);
        check(app.folder.name === 'lib' && slow.every(([, ms]) => ms < 1000), 'the page stood still');
    });
} finally {
    app.prefs.restore(saved);
    try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* git may hold a file for a moment; it is a folder of the system's own for such */ }
}
done('codemap');
