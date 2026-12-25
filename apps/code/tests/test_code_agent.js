// Branches, remotes and conflicts on a repository of its own, with a folder as the remote;
// the index of the folder; and an agent's calls, some through what bro-ctl uses.
import { check, eq, test, done, frames, waitFor, waitRealtime, shot, clickOn, text } from '/lib/kit/test.js';
import { app, started } from '/app/main.js';
import { run } from '/app/disk.js';
import { parseBranches, shownUrl } from '/app/git.js';
import { bronzeOf } from '/app/scratch.js';

const fs = require('fs'), path = require('path');
const base = path.join(require('os').tmpdir(), 'bro-code-agent-' + Date.now());
let root = path.join(base, 'here'), far = '', other = '';
const at = (name) => path.join(root, name);
const write = (name, body, dir = root) => { const f = path.join(dir, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); return f; };
const read = (name) => fs.readFileSync(at(name), 'utf8');
const settle = (promise, what, ms = 30000) => { let state = 0, error = null, value; Promise.resolve(promise).then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitRealtime(() => state, what, ms); if (state === 2) throw error; return value; };
const fails = (promise, re) => { let e = null; try { settle(promise, 'a refusal'); } catch (x) { e = x; } check(e && re.test(e.message), `refused with ${re}, not ${e && e.message}`); };
const gitIn = (dir, ...args) => { const r = settle(run('git', args, dir), 'git ' + args[0]); if (r.code) throw new Error(`git ${args[0]}: ${r.error}`); return r.text.trim(); };
const git = (...args) => gitIn(root, ...args);
const configure = (dir) => { for (const [k, v] of [['user.name', 'Tester'], ['user.email', 'tester@example.invalid'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false'], ['core.hooksPath', '.git/hooks']]) gitIn(dir, 'config', k, v); };
const answering = (answer, fn) => { const { confirm } = window, asked = []; window.confirm = (t) => { asked.push(t); return answer; }; try { fn(); } finally { window.confirm = confirm; } return asked; };
const { code } = globalThis;

test('branches as a list, and addresses without passwords', () => {
    const row = (...f) => f.join('\x1f') + '\x1e';
    eq(parseBranches([row('refs/heads/main', '*', 'origin/main', 'ahead 2, behind 1', 'h1', '10', '', 'one'), row('refs/remotes/origin/HEAD', ' ', '', '', 'h1', '10', 'refs/remotes/origin/main', 'one'), row('refs/remotes/origin/a/b', ' ', '', '', 'h2', '5', '', 'two')].join('\n')),
        [{ name: 'main', remote: false, on: true, upstream: 'origin/main', ahead: 2, behind: 1, gone: false, hash: 'h1', time: 10000, subject: 'one' }, { name: 'origin/a/b', remote: true, on: false, upstream: '', ahead: 0, behind: 0, gone: false, hash: 'h2', time: 5000, subject: 'two' }]);
    eq([shownUrl('https://me:secret@host.invalid/a.git'), shownUrl('git@host.invalid:a.git')], ['https://host.invalid/a.git', 'git@host.invalid:a.git']);
});

const saved = app.prefs.snapshot();
settle(started, 'the start');
const settings = app.settings.data;
app.settings.data = { theme: 'auto', servers: { javascript: false, markdown: false, html: false, json: false }, finalNewline: true };
for (const b of app.buffers.list.slice()) app.closeTab(b);
fs.mkdirSync(base, { recursive: true });
const hasGit = settle(run('git', ['--version']), 'git').code === 0;

const LIB = '// load(null)\nexport function load(url, how) {\n    return url;\n}\n', USE = "import { load } from './lib.js';\nexport function start() {\n    load(null);\n    load('a', 1);\n}\n";

const lines = (over) => ['one', 'two', 'three', 'four', 'five', 'six', 'seven'].map((w, i) => over[i + 1] || w).join('\n') + '\n';
const state = () => { settle(app.git.found, 'the repository'); settle(app.git.refresh(), 'the status'); return app.git.state; };
const commit = (name, body, message, dir = root) => { write(name, body, dir); gitIn(dir, 'add', name); gitIn(dir, 'commit', '-q', '-m', message); };

// Every test has a folder of its own, open and with nothing else in the tabs, so that one that fails leaves nothing to
// the next. `repo` makes it a repository with two commits, `remote` one that has sent them.
const begin = (name, { more = {}, repo = false, remote = false } = {}) => {
    if (app.palette.close) app.palette.close(null);
    if (app.comparing) app.endCompare();
    for (const a of app.asks.list.slice()) a.end(false);
    for (const b of app.buffers.list.slice()) { b.gone = b.unsaved = false; b.doc.markSaved(); app.closeTab(b); }
    [root, far, other] = ['here', 'far.git', 'other'].map((d) => path.join(base, name, d));
    fs.mkdirSync(root, { recursive: true });
    for (const [file, body] of Object.entries({ 'lib.js': LIB, 'use.js': USE, 'a.txt': lines({}), ...more })) write(file, body);
    if (repo || remote) {
        git('init', '-q');
        git('symbolic-ref', 'HEAD', 'refs/heads/main');
        configure(root);
        git('add', '.');
        git('commit', '-q', '-m', 'First');
        commit('a.txt', lines({ 7: 'SEVEN' }), 'Second');
    }
    if (remote) {
        gitIn(base, 'init', '-q', '--bare', far);
        gitIn(far, 'symbolic-ref', 'HEAD', 'refs/heads/main');
        git('remote', 'add', 'origin', far);
        git('push', '-q', '-u', 'origin', 'main');
    }
    eq(settle(code.openFolder(root), 'the folder').root, root);
    if (repo || remote) state();
};

try {
    test('the index of the folder', () => {
        begin('index');
        const { places, by } = settle(code.uses('load'), 'uses');
        eq([by, places.map((p) => [p.file, p.line, p.kind])], ['name', [['lib.js', 2, 'definition'], ['use.js', 1, 'import'], ['use.js', 3, 'call'], ['use.js', 4, 'call']]]);
        eq(settle(code.callers('load(null)'), 'callers').places.map((p) => [p.file, p.line, p.in, p.given]), [['use.js', 3, 'start', 'yes']]);
        eq(settle(code.definition({ file: 'use.js', line: 3, name: 'load' }), 'the definition').places.map((p) => [p.file, p.line]), [['lib.js', 2]]);
        settle(app.referencesPanel.ask('load(null)'), 'the panel');
        eq(app.referencesPanel.list.places.length, 1);
        frames(3);
        shot('uses');
        settle(app.openFile(at('use.js'), { keep: true }), 'a file');
        app.editor.select(app.editor.doc.lineStart(2) + 5);
        app.editor.run('goToDefinition');
        waitRealtime(() => app.active.name === 'lib.js', 'its definition');
        // What is typed counts, saved or not; what something else writes does too.
        app.editor.edit([{ from: app.editor.doc.length, text: 'load(undefined);\n' }]);
        eq(settle(code.callers('load(null)'), 'callers').places.map((p) => p.file), ['lib.js', 'use.js']);
        app.editor.undo();
        write('more.js', 'load(null);\n');
        waitRealtime(() => app.project.names.definitions('load').length === 1 && app.project.names.files.size === 3 && app.project.names.ready, 'the new file', 20000);
        eq(settle(code.callers('load(null)'), 'callers').places.length, 2);
        settle(app.buffers.checkAll(), 'the files');
    });

    test('files and edits', () => {
        begin('edits', { more: { 'more.js': 'load(null);\n' } });
        eq(settle(code.read('use.js', { from: 3, to: 3 }), 'a line').text, '    load(null);');
        const r = settle(code.edit('more.js', { old: 'load(null)', new: "load('b')" }), 'an edit');
        eq([r.saved, read('more.js')], [true, "load('b');\n"]);
        fails(code.edit('more.js', { old: 'nothing', new: '' }), /Not found/);
        fails(code.create('more.js', ''), /is there already/);
        const [b] = app.buffers.list.filter((x) => x.name === 'more.js');
        b.doc.edit([{ from: 0, text: '// typed\n' }]);
        const typed = settle(code.edit('more.js', { old: "'b'", new: "'c'" }), 'an edit');
        check(!typed.saved && typed.why && read('more.js') === "load('b');\n", 'what the user typed is not saved for them');
        settle(code.save('more.js'), 'saving');
        const swapped = settle(code.rename('load', 'fetchIt', { byName: true }), 'renaming');
        eq([swapped.count, read('lib.js').split('\n')[0], read('use.js').includes('fetchIt(null)')], [5, '// load(null)', true]);
        eq(settle(code.takeBack(swapped.takeBack), 'taking it back').left, 0);
        settle(code.save(), 'saving');
        eq([read('lib.js'), read('use.js')], [LIB, USE]);
        const gone = settle(code.remove('more.js'), 'the question');
        eq([gone.state, fs.existsSync(at('more.js'))], ['waiting', true]);
        frames(2);
        check(/more\.js/.test(text('#asks')), 'shown to the user');
        shot('asks');
        clickOn('#asks button');
        eq(settle(code.job(gone.job), 'the end'), { removed: 'more.js' });
        check(!fs.existsSync(at('more.js')), 'gone');
        waitRealtime(() => !app.buffers.list.includes(b), 'its tab to go');
        settle(app.tree.undo(), 'the user takes it back'); check(fs.existsSync(at('more.js')), 'there again'); settle(app.tree.undo(true), 'and does it again'); check(!fs.existsSync(at('more.js')), 'gone for good');
    });

    test('refactorings, by calls and in the panel', () => {
        begin('refactorings');
        settle(app.openFile(at('lib.js'), { keep: true }), 'a tab with one of them');
        const dry = settle(code.rename({ file: 'use.js', line: 3, name: 'load' }, 'fetchIt', { dry: true }), 'a look');
        eq([dry.by, dry.done, dry.changes.map((c) => c.file).sort(), read('lib.js')], ['scopes', false, ['lib.js', 'use.js'], LIB]);
        eq(dry.unsure.map((u) => [u.file, u.line]), [['lib.js', 1]], 'the comment');
        const r = settle(code.signature('load', 'how, url'), 'other parameters');
        check(r.done && read('use.js').includes("load(1, 'a')") && read('lib.js').includes('load(how, url)'), JSON.stringify(r));
        eq([settle(code.takeBack(r.takeBack), 'taking it back').left, read('lib.js'), read('use.js')], [0, LIB, USE], 'and saved, as the change was');
        const moved = settle(code.moveSymbol('load', 'sub/load.js'), 'moving');
        check(moved.done && !moved.unsaved && read('sub/load.js').includes('export function load') && read('use.js').startsWith("import { load } from './sub/load.js';"), JSON.stringify(moved));
        eq(settle(code.takeBack(moved.takeBack), 'taking it back').left, 0);
        eq([read('lib.js'), read('use.js'), fs.existsSync(at('sub/load.js'))], [LIB, USE, false]);
        check(/not one expression/.test(settle(code.extract('lib.js', 'url;\n}', { name: 'x' }), 'a refusal').refused), 'refused');

        settle(app.openFile(at('use.js'), { keep: true }), 'the file');
        app.editor.select(app.editor.doc.lineStart(2) + 5);
        const asked = app.refactorings.rename();
        waitRealtime(() => app.palette.close, 'the question');
        app.palette.close({ text: 'fetchIt' });
        settle(asked, 'the plan');
        eq(app.refactorings.plan.changes.length, 2);
        check(app.comparing && /could not be told/.test(text('#refactor')), 'shown first');
        app.showSide('files'); check(!app.comparing, 'the editor again beside another panel'); app.showSide('refactor'); check(app.comparing, 'and shown again beside its own');
        frames(3);
        shot('refactor');
        clickOn('#refactor button');
        waitRealtime(() => app.refactorings.back, 'the change');
        check(app.editor.value.includes('fetchIt(null)') && !app.comparing, 'done in the tab');
        // Undo in the one that is open takes back the one on the disk too.
        app.editor.focus(); keyDown('z', { ctrlKey: true }); keyUp('z');
        waitRealtime(() => !app.refactorings.back && read('use.js') === USE && read('lib.js') === LIB, 'all of it taken back');
        eq(app.wide, null);
        settle(code.save(), 'saving');
        eq([read('lib.js'), read('use.js')], [LIB, USE]);
    });

    test('replacing by form, with the patch and the tests it reaches', () => {
        begin('forms', { more: { 'tests/test_use.js': "import { start } from '../use.js';\nfunction run() {\n    start();\n}\nrun();\n", 'tests/test_far.js': "import '../lib.js';\n", 'tests/test_other.js': 'let a = 1;\n' } });
        const f = settle(code.findCode('load($a, $...rest)', { where: { a: 'literal' } }), 'finding');
        eq(f.places.map((p) => [p.file, p.line, p.names.a]), [['use.js', 3, 'null'], ['use.js', 4, "'a'"]]);
        const dry = settle(code.replaceCode('load($a, $b)', 'load({ url: $a, how: $b })', { files: 'use.js', dry: true }), 'a look');
        eq([dry.done, dry.changes, read('use.js')], [false, [{ file: 'use.js', added: 1, removed: 1 }], USE]);
        check(dry.patch.startsWith('--- a/use.js\n+++ b/use.js\n@@ ') && dry.patch.includes("\n-    load('a', 1);\n+    load({ url: 'a', how: 1 });\n"), dry.patch);
        eq([dry.testsBy, dry.tests], ['calls', [{ file: 'tests/test_use.js', distance: 1, by: 'calls' }]]);
        const r = settle(code.signature('load', 'url'), 'other parameters');
        check(r.done, JSON.stringify(r));
        eq(r.tests.map((t) => [t.file, t.by]), [['tests/test_use.js', 'calls'], ['tests/test_far.js', 'imports']]);
        eq(settle(code.takeBack(r.takeBack), 'taking it back').left, 0);
        fails(code.replaceCode('load($a', 'x'), /./);
        fails(code.findCode('load($a)', { files: 'a.txt' }), /no JavaScript/);
    });

    test('callbacks, and a file split', () => {
        const parts = '// ── Reading ──\n\nexport function read(name, done) {\n    done(null, name);\n}\n\n// ── Writing ──\n\nexport function write(name) {\n    return name;\n}\n';
        begin('split', { more: { 'both.js': parts, 'user.js': "import { read, write } from './both.js';\nwrite('a');\nread('b', () => {});\n" } });
        const { by, groups } = settle(code.groups('both.js'), 'the groups');
        eq([by, groups.map((g) => [g.title, g.to, g.names])], ['headings', [['Reading', 'reading.js', ['read']], ['Writing', 'writing.js', ['write']]]]);
        const r = settle(code.split('both.js', [groups[1]]), 'the split');
        check(r.done && read('writing.js').includes('export function write') && !read('both.js').includes('function write') && read('user.js').includes("'./writing.js'"), JSON.stringify(r));
        eq(settle(code.takeBack(r.takeBack), 'taking it back').left, 0);
        eq([read('both.js'), fs.existsSync(at('writing.js'))], [parts, false]);
        const waits = settle(code.toAsync('read', { dry: true }), 'async');
        check(waits.refused || /^\+.*async function read\(name\)/m.test(waits.patch), JSON.stringify(waits));
        eq(read('both.js'), parts, 'only shown');
    });

    test('C++', () => {
        const head = '#pragma once\n#include <vector>\n\nclass Pile {\npublic:\n    int size() const;\n    void add(int n);\n};\n', body = '#include "pile.h"\n\nint Pile::size() const {\n    return 0;\n}\n';
        begin('native', { more: { 'pile.h': head, 'pile.cpp': body, 'main.cpp': '#include "pile.h"\n#include <string>\n\nint main() {\n    Pile pile;\n    return pile.size();\n}\n' } });
        const { cpp } = app.settings.data.servers;
        app.settings.data.servers.cpp = false;
        try {
            const o = settle(code.counterpart({ file: 'pile.h', line: 6, name: 'size' }), 'the other place');
            eq([o.name, o.other.file, o.other.line], ['Pile::size', 'pile.cpp', 3]);
            const r = settle(code.rename({ file: 'pile.h', line: 6, name: 'size' }, 'count'), 'renaming');
            check(r.by === 'scopes' && r.done && read('pile.cpp').includes('Pile::count') && read('main.cpp').includes('pile.count()'), JSON.stringify(r));
            eq(settle(code.takeBack(r.takeBack), 'taking it back').left, 0);
            const made = settle(code.toDefinition({ file: 'pile.h', line: 7, name: 'add' }), 'a definition');
            check(made.done && read('pile.cpp').endsWith('}\n\nvoid Pile::add(int n) {\n}\n'), JSON.stringify(made));
            eq(settle(code.imports('main.cpp'), 'the includes').map((i) => [i.source, i.uses]), [['pile.h', ['Pile']], ['string', []]]);
            const tidy = settle(code.tidyImports('main.cpp'), 'tidying');
            eq([tidy.removed, read('main.cpp').split('\n').slice(0, 3)], [['string'], ['#include "pile.h"', '', 'int main() {']]);
            fails(code.tidyImports('use.js'), /tidied in C, C\+\+, Python and Go/);
        } finally { if (cpp === undefined) delete app.settings.data.servers.cpp; else app.settings.data.servers.cpp = cpp; }
    });

    test('Python and Go', () => {
        begin('others', { more: { 'pack/__init__.py': '', 'pack/store.py': 'import json\n\nclass Store:\n    def fetch(self, key): return key\n', 'run.py': 'from pack.store import Store\n\ns = Store()\nprint(s.fetch(1) == None, os.sep)\n', 'go.mod': 'module example.com/a\n', 'main.go': 'package main\n\nfunc main() {\n\tfmt.Println(1)\n}\n' } });
        const { python, go } = app.settings.data.servers;
        Object.assign(app.settings.data.servers, { python: false, go: false });
        try {
            const r = settle(code.rename({ file: 'run.py', line: 4, name: 'fetch' }, 'load'), 'renaming');
            check(r.by === 'scopes' && r.done && read('pack/store.py').includes('def load(self, key)') && read('run.py').includes('s.load(1)'), JSON.stringify(r));
            check(settle(code.tidyImports('pack/store.py'), 'tidying').done && read('pack/store.py').startsWith('class Store'), read('pack/store.py'));
            settle(code.tidyImports('run.py'), 'tidying');
            check(read('run.py').startsWith('import os\n\nfrom pack.store import Store\n'), read('run.py'));
            settle(code.tidyImports('main.go'), 'tidying');
            check(read('main.go').startsWith('package main\n\nimport "fmt"\n\nfunc main'), read('main.go'));
            eq(settle(code.findCode('$a == None', { language: 'python' }), 'finding').places.map((p) => [p.file, p.names.a]), [['run.py', 's.load(1)']]);
            check(settle(code.replaceCode('$a == None', '$a is None', { files: 'run.py' }), 'replacing').done && read('run.py').includes('print(s.load(1) is None, os.sep)'), read('run.py'));
        } finally { for (const [name, was] of [['python', python], ['go', go]]) if (was === undefined) delete app.settings.data.servers[name]; else app.settings.data.servers[name] = was; }
    });

    test('a scratch run, by a call and beside the lines', () => {
        const bronze = settle(bronzeOf(app), 'where bronze is');
        if (settle(run(bronze, ['version'], root), 'bronze').code) { console.log('  bronze is not here: nothing is run'); return; }
        begin('scratch', { more: { 'sum.js': "import { load } from './lib.js';\nconst two = 2;\nfunction sum(a) {\n    const all = a + two;\n    return all;\n}\nconst got = load(sum(3));\nconsole.log('got', got);\n" } });
        const one = settle(code.scratch('sum(1) * 2', { file: 'sum.js', wait: 50000 }), 'a piece', 60000);
        eq([one.ok, one.values, one.taken.sort(), one.error], [true, [{ line: 1, name: 'sum(1) * 2', value: '6' }], ['sum', 'two'], null]);
        const all = settle(code.scratch({ file: 'sum.js' }, { wait: 50000 }), 'the file', 60000);
        check(all.ok, `the run failed: ${JSON.stringify(all)}`);
        eq([all.values.map((v) => [v.line, v.name, v.value]), all.printed], [[[2, 'two', '2'], [4, 'all', '5'], [5, 'return', '5'], [7, 'got', '5']], [{ line: 8, text: 'got 5' }]]);
        fails(code.scratch({ file: 'sum.js', from: 4 }), /only exist inside a function: a \(line 3\)/);
        eq(settle(code.scratch({ file: 'sum.js', from: 4 }, { given: { a: 'two' }, wait: 50000 }), 'with a', 60000).values.map((v) => v.value), ['4']);
        const wrong = settle(code.scratch('const none = null;\nnone.x;', { wait: 50000 }), 'an error', 60000);
        check(!wrong.ok && wrong.error.line === 2 && /none/.test(wrong.error.message + wrong.error.notes), JSON.stringify(wrong));
        eq(settle(code.scratch('for (;;) {}', { timeout: 1500, wait: 50000 }), 'one without an end', 60000).ended, 'it ran for 1.5 seconds');

        const b = settle(app.openFile(at('sum.js'), { keep: true }), 'the file');
        app.editor.select(0);
        settle(app.scratch.run(), 'the run', 60000);
        eq([...app.editor.view.layout.inlays.keys()].sort((x, y) => x - y), [1, 3, 4, 6, 7]);
        check(/got 5/.test(text('#scratch')), text('#scratch'));
        frames(3);
        shot('scratch');
        app.editor.edit([{ from: 0, text: '\n' }]);
        eq(app.editor.view.layout.inlays.size, 0, 'gone when the text is another');
        app.editor.undo();
        settle(app.scratch.attempt('got + 1'), 'a line of its own', 60000);
        check(/got \+ 1|6/.test(text('#scratch-list')) && !b.doc.dirty, 'the file is as it was');
        check(!fs.readdirSync(require('os').tmpdir()).some((n) => n.startsWith('bro-scratch-')), 'nothing is left behind');
    });

    test('a call line by line, and what no test notices', () => {
        const bronze = settle(bronzeOf(app), 'where bronze is');
        if (settle(run(bronze, ['version'], root), 'bronze').code) { console.log('  bronze is not here: nothing is run'); return; }
        const big = 'export function big(n) {\n    return n >= 10;\n}\n';
        begin('faults', { more: { 'sum.js': 'export function sum(list) {\n    let all = 0;\n    for (const x of list) {\n        all += x;\n    }\n    return all;\n}\n', 'big.js': big, 'test_big.js': "import { big } from './big.js';\nif (big(9) || !big(20)) throw new Error('wrong');\n" } });
        const r = settle(code.trace('sum([1, 2, 3])', { wait: 50000 }), 'the trace', 60000);
        eq([r.ok, r.file, r.result, r.lines[3].values.map((v) => [v.name, v.value])], [true, 'sum.js', '6', [['all', '1, 3, 6']]]);
        const wrong = settle(code.trace('sum(null)', { wait: 50000 }), 'one that fails', 60000);
        check(!wrong.ok && /^sum\(null\) fails: /.test(wrong.text), wrong.text);
        fails(code.trace('nothing(1)'), /There is no nothing in the folder/);

        const h = settle(code.holes('big.js', 'test_big.js', { wait: 110000 }), 'the holes', 120000);
        eq([h.tried, h.noticed, h.holes.map((x) => [x.line, x.kind])], [3, 1, [[2, 'edge'], [2, 'value']]]);
        check(/`n >= 10` has > for >=/.test(h.text), h.text);
        check(settle(code.holes('big.js', null, { most: 1, wait: 110000 }), 'with the tests that reach it', 120000).ran.some((c) => c.endsWith('test_big.js')), 'found by itself');
        eq(read('big.js'), big, 'the file is as it was');
        check(!fs.readdirSync(require('os').tmpdir()).some((n) => n.startsWith('bro-apart-')), 'nothing is left behind');
    });

    test('the smallest input that fails', () => {
        begin('shrink', { more: { 'in.txt': `${'nothing\n'.repeat(20)}it is BAD\n` } });
        eq(settle(code.shrink('[1, [2, 3], { "a": null }]', (t) => /null/.test(t)), 'by a function').text, 'null');
        fails(code.shrink('[1]', () => false), /does not fail as it is/);
        if (settle(run('node', ['--version']), 'node').code) return;
        const look = "if (require('fs').readFileSync(process.argv[1], 'utf8').includes('BAD')) throw new Error('it is bad')";
        const r = settle(code.shrink({ file: 'in.txt' }, { command: 'node', args: ['-e', look, '${file}'] }, { wait: 110000 }), 'by a command', 120000);
        eq([r.text, r.done, read('in.txt').length], ['BAD', true, 170]);
    });

    test('by way of bro-ctl', () => {
        begin('ctl');
        const ask = (js) => { const id = controlCommand('eval', js); let r = null; waitRealtime(() => { r = controlResult(id); return r; }, js, 30000); return r; };
        const r = ask("code.callers('load(null)')");
        check(r.ok, r.payload);
        eq((typeof r.payload === 'string' ? JSON.parse(r.payload) : r.payload).places.length, 1);
        check(!ask("code.read('no-such-file.js')").ok, 'what goes wrong is an error');
    });

    test('running tests', () => {
        const node = settle(run('node', ['--version']), 'node');
        if (node.code) return;
        begin('tests', { more: { 'check.js': "console.log('  ok   one');\nconsole.log('  FAIL two: at lib.js:3:5');\nconsole.log('1/2 passed');\nprocess.exit(1);\n" } });
        const r = settle(code.test({ command: 'node', args: ['check.js'], wait: 20000 }), 'the run');
        eq([r.ok, r.passed, r.failed, r.failures.map((f) => [f.name, f.places])], [false, 1, 1, [['two', [{ file: 'lib.js', line: 3, column: 5, text: 'return url;' }]]]]);
    });

    if (hasGit) {
        const { sync } = app.gitPanel;

        test('staging by hunk, with a reason', () => {
            begin('staging', { repo: true });
            write('a.txt', lines({ 1: 'ONE', 7: 'LAST' }));
            const [one, two] = settle(code.changes('a.txt'), 'the changes');
            eq([one.line, one.added, two.line, two.added], [1, ['ONE'], 7, ['LAST']]);
            eq(settle(code.stage('a.txt', { hunks: [two.id], reason: 'the last line shouts' }), 'staging'), { staged: true, file: 'a.txt', left: true });
            eq(git('show', ':a.txt'), lines({ 7: 'LAST' }).trim());
            eq(settle(code.status(), 'the status').staged, [{ file: 'a.txt', how: 'M', reasons: ['the last line shouts'] }]);
            app.showSide('git');
            check(/the last line shouts/.test(text('#git-files')), 'shown');
            eq(settle(code.changes('a.txt'), 'what is left').map((x) => x.id), [one.id], 'the other keeps its name');
            fails(code.stage('a.txt', { hunks: [two.id] }), /No longer there/);
            settle(code.commit('Third', { reasons: true }), 'the commit');
            eq(git('log', '-1', '--format=%B'), 'Third\n\n- a.txt: the last line shouts');
            eq(app.git.reasons.size, 0);
            const lost = settle(code.discard('a.txt'), 'the question');
            app.asks.list[0].end(true);
            settle(code.job(lost.job), 'the end');
            eq(read('a.txt'), lines({ 7: 'LAST' }));
        });

        test('a review, by a call and beside the comparison', () => {
            begin('review', { repo: true });
            write('lib.js', LIB.replace('(url, how)', '(url, how, more)').replace('return url;', 'try { return url; } catch {}'));
            settle(app.buffers.checkAll(), 'the files');
            app.changedOnDisk(new Set([at('lib.js')]));
            const f = settle(code.reviewFile('lib.js'), 'the review of a file');
            eq([f.file, f.functions.map((x) => [x.name, x.how, x.callers.count, x.tests.length])], ['lib.js', [['load', 'changed', 2, 0]]]);
            eq(f.risks.map((x) => x.kind).sort(), ['callers', 'error']);
            const whole = settle(code.review(), 'the whole review');
            eq([whole.files.map((x) => x.file), whole.signatures.map((s) => [s.before, s.after, s.calls.count, s.calls.wrong.map((p) => p.line)]), whole.behaviour.map((b) => b.name)], [['lib.js'], [['load(url, how)', 'load(url, how, more)', 2, [3, 4]]], ['load']]);
            check(/^1 file, \+/.test(whole.text) && /To settle first\n {2}load is called with what it does not take in use\.js:3, use\.js:4/.test(whole.text), whole.text);
            settle(app.reviewing.all('work'), 'the panel');
            check(/What it does/.test(text('#review')) && /Called in another way/.test(text('#review')), text('#review'));
            settle(app.reviewing.reading, 'the first file');
            check(!app.reviewing.el.hidden && /2 callers/.test(text('#review')) && /not said to anybody/.test(text('#review')), text('#review'));
            frames(3);
            shot('review');
            app.endCompare();
            check(app.reviewing.el.hidden, 'gone with the comparison');
            app.reviewing.toggle();
            git('add', 'lib.js');
            git('commit', '-q', '-m', 'Third');
            git('mv', 'use.js', 'start.js');
            state();
            const range = settle(code.review('HEAD~1', 'HEAD'), 'between two commits');
            eq([range.signatures.length, range.files.map((x) => [x.file, x.how])], [1, [['lib.js', 'changed']]]);
            eq(settle(code.review(), 'a file with another name').files.map((x) => [x.file, x.from, x.how]), [['start.js', 'use.js', 'moved']]);
            fails(code.review('--output=x'), /not a commit/);
            fails(code.review('nowhere'), /There is no commit nowhere/);
        });

        test('why it failed, with who changed it', () => {
            const size = 'export function size(list) {\n    return list.length;\n}\n';
            begin('why', { repo: true, more: { 'size.js': size, 'call.js': "import { size } from './size.js';\nexport function show(o) {\n    return size(o.find((x) => x));\n}\n", 'test_size.js': "import { size } from './size.js';\nsize([1]);\n" } });
            commit('size.js', size.replace('{\n', '{\n    // How many.\n'), 'Says what it is');
            settle(app.buffers.checkAll(), 'the files');
            app.changedOnDisk(new Set([at('size.js')]));
            const r = settle(code.why(`TypeError: Cannot read properties of undefined (reading 'length')\n    at size (${at('size.js')}:3:17)\n    at show (${at('call.js')}:3:12)\n`), 'why'), [f] = r.frames, [s] = f.suspects;
            eq([r.frames.map((x) => [x.file, x.line, x.name]), s.expr, s.trail.map((p) => [p.file, p.line, p.how])], [[['size.js', 3, 'size'], ['call.js', 3, 'show']], 'list', [['size.js', 1, 'given'], ['call.js', 3, 'gives']]]);
            eq([f.history.line.subject, f.history.commits.map((c) => c.subject).sort(), r.tests.map((t) => t.file)], ['First', ['First', 'Says what it is'], ['test_size.js']]);
            check(/find\(\) answers undefined when nothing fits/.test(r.text), r.text);
        });

        test('which commit did it, and what in it', () => {
            if (settle(run('node', ['--version']), 'node').code) return;
            const shape = "export function area(a) {\n    return a * a;\n}\n\nexport function name() {\n    return 'square';\n}\n";
            begin('bisect', { repo: true, more: { 'shape.mjs': shape, 'check.mjs': "import { area } from './shape.mjs';\nif (area(2) !== 4) throw new Error('the area is wrong');\n" } });
            commit('b.txt', 'b\n', 'Third');
            commit('shape.mjs', shape.replace('a * a', 'a * a * a').replace('square', 'cube'), 'Fourth');
            commit('b.txt', 'c\n', 'Fifth');
            write('a.txt', 'typed\n');
            const head = git('rev-parse', 'HEAD'), t = { command: 'node', args: ['check.mjs'] };
            const r = settle(code.bisect({ good: 'HEAD~4', test: t, wait: 110000 }), 'the commit', 120000);
            eq([r.commit.subject, r.others, r.by.map((p) => [p.file, p.name, p.line]), r.sure], ['Fourth', [], [['shape.mjs', 'area', 1]], true]);
            check(/What does it: area in shape\.mjs:1/.test(r.text) && /the area is wrong/.test(r.fault), r.text);
            fails(code.bisect({ good: 'HEAD~1', test: t }), /fails already/);
            fails(code.bisect({ good: 'HEAD', test: t }), /is not after/);
            eq([git('rev-parse', 'HEAD'), git('symbolic-ref', 'HEAD'), read('a.txt'), git('worktree', 'list').split('\n').length], [head, 'refs/heads/main', 'typed\n', 1], 'the folder is as it was');
            check(!fs.readdirSync(require('os').tmpdir()).some((n) => n.startsWith('bro-apart-')), 'nothing is left behind');
        });

        test('nothing is sent without asking', () => {
            begin('sending', { repo: true });
            gitIn(base, 'init', '-q', '--bare', far);
            gitIn(far, 'symbolic-ref', 'HEAD', 'refs/heads/main');
            git('remote', 'add', 'origin', far);
            state();
            const there = () => gitIn(far, 'for-each-ref', '--format=%(refname:short) %(subject)');
            const [question] = answering(false, () => check(!settle(sync.push(), 'no'), 'not sent'));
            check(/Send 2 commits of main to origin\/main, which is new there/.test(question) && question.includes('Second'), question);
            eq(there(), '');
            const waits = settle(code.push(), 'the question');
            eq([waits.state, there()], ['waiting', '']);
            app.asks.list[0].end(false);
            eq(settle(code.job(waits.job), 'the end'), { done: false, why: 'The user said no' });
            eq(there(), '');
            eq(answering(true, () => check(settle(sync.push(), 'yes'), app.lastNote)).length, 1);
            eq(there(), 'main Second');
            eq([state().upstream, app.git.state.ahead], ['origin/main', 0]);
            eq(answering(true, () => settle(sync.push(), 'nothing')).length, 0, 'nothing to ask');
        });

        test('pulling', () => {
            begin('pulling', { remote: true });
            gitIn(base, 'clone', '-q', far, other);
            configure(other);
            commit('b.txt', 'theirs\n', 'Third', other);
            gitIn(other, 'push', '-q');
            check(settle(sync.pull(), 'the pull'), app.lastNote);
            eq([read('b.txt'), git('log', '-1', '--format=%s')], ['theirs\n', 'Third']);
            commit('c.txt', 'theirs\n', 'Fourth', other);
            gitIn(other, 'push', '-q');
            commit('d.txt', 'ours\n', 'Mine', root);
            eq(answering(true, () => check(!settle(sync.push(), 'the push'), 'refused by the remote')).length, 1);
            check(/pull first/.test(app.lastNote), app.lastNote);
            fails(code.pull(), /Both sides have commits, 1 here and 1 there/);
            check(settle(code.pull({ how: 'rebase' }), 'the pull').done, app.lastNote);
            eq(git('log', '-2', '--format=%s').split('\n'), ['Mine', 'Fourth']);
        });

        test('branches', () => {
            begin('branches', { repo: true });
            check(settle(sync.create('side'), 'a branch'), app.lastNote);
            commit('e.txt', 'x\n', 'On the side');
            eq(settle(code.branches(), 'the branches').filter((b) => !b.remote).map((b) => [b.name, b.on]).sort(), [['main', false], ['side', true]]);
            check(settle(code.switchTo('main'), 'going back').done, app.lastNote);
            check(!fs.existsSync(at('e.txt')), 'its file went along');
            const [question] = answering(false, () => check(!settle(sync.remove('side'), 'no'), 'kept'));
            check(/1 commit that no other branch has would be lost/.test(question), question);
            answering(true, () => check(settle(sync.remove('side'), 'yes'), app.lastNote));
            eq(git('branch', '--format=%(refname:short)'), 'main');
        });

        // Two branches that changed the same line, on `main`.
        const parted = (name) => {
            begin(name, { repo: true });
            git('switch', '-q', '-c', 'theirs');
            commit('a.txt', lines({ 2: 'THEIRS', 7: 'SEVEN' }), 'Theirs');
            git('switch', '-q', 'main');
            commit('a.txt', lines({ 2: 'OURS', 7: 'SEVEN' }), 'Ours');
            state();
        };

        test('a merge with conflicts', () => {
            parted('merge');
            check(!settle(sync.join('theirs'), 'the merge'), 'stopped');
            eq([app.git.state.doing.kind, app.git.state.files.filter((f) => f.conflict).map((f) => f.path)], ['merge', ['a.txt']]);
            const f = app.git.state.files.find((x) => x.conflict);
            eq(answering(false, () => check(!settle(app.gitPanel.stage([f]), 'no'), 'marks are in it')).length, 1);
            settle(sync.settle(f), 'the three texts');
            eq(app.comparing.view.conflicts.count, 1);
            check(!settle(app.useMerge(), 'too early'), 'not while a conflict is left');
            frames(3);
            shot('merge');
            // Put away and taken up again, what was typed is still there.
            app.comparing.view.result.edit([{ from: 0, text: 'typed\n' }]);
            check(!settle(app.useMerge(), 'right after typing'), 'nor right after an edit');
            app.endCompare();
            settle(sync.settle(f), 'again');
            check(app.comparing.view.value.startsWith('typed\n'), 'the draft');
            waitRealtime(() => app.comparing.view.conflicts.count === 1, 'the conflict to be found again');
            app.comparing.view.conflicts.settle(0, 'both');
            check(settle(app.useMerge(), 'the result'), app.lastNote);
            eq([read('a.txt'), app.comparing, app.git.state.files.some((x) => x.conflict)], ['typed\n' + lines({ 2: 'OURS\nTHEIRS', 7: 'SEVEN' }), null, false]);
            check(settle(sync.goOn(), 'the end of it'), app.lastNote);
            eq([app.git.state.doing, git('log', '-1', '--format=%p').split(' ').length], [null, 2]);
        });

        test('code in conflict, merged by what is in it', () => {
            const code2 = (...lines) => `import { a } from './a.js';\n${lines.join('\n')}\n`;
            begin('structure', { repo: true, more: { 'm.js': code2('export const one = () => a;') } });
            git('switch', '-q', '-c', 'theirs');
            commit('m.js', code2("import { c } from './c.js';", 'export const one = () => a;', 'export const three = () => c;'), 'Theirs');
            git('switch', '-q', 'main');
            commit('m.js', code2("import { b } from './b.js';", 'export const one = () => a;', 'export const two = () => b;'), 'Ours');
            state();
            check(!settle(sync.join('theirs'), 'the merge'), 'git by itself stops');
            const { merged } = settle(code.conflict('m.js'), 'the texts');
            eq([merged.how, merged.conflicts, merged.broken], ['structure', 0, []]);
            settle(sync.settle(app.git.state.files.find((x) => x.conflict)), 'the three texts');
            eq([app.comparing.view.conflicts.count, app.comparing.view.value], [0, merged.text]);
            check(settle(app.useMerge(), 'the result'), app.lastNote);
            eq(read('m.js'), code2("import { b } from './b.js';", "import { c } from './c.js';", 'export const one = () => a;', 'export const two = () => b;', 'export const three = () => c;'));
            check(settle(sync.goOn(), 'the end of it'), app.lastNote);
        });

        test('conflicts by calls, and giving up', () => {
            parted('conflicts');
            const r = settle(code.merge('theirs'), 'the merge');
            eq([r.done, r.conflicts], [false, ['a.txt']]);
            const c = settle(code.conflict('a.txt'), 'the texts');
            check(c.ours.includes('OURS') && c.theirs.includes('THEIRS') && c.marks.length === 1, JSON.stringify(c.marks));
            eq([c.merged.how, c.merged.conflicts], ['lines', 1]);
            fails(code.settle('a.txt', { text: c.text }), /still has conflict marks/);
            fails(code.commit('Too early'), /conflicts to settle/);
            const waits = settle(code.abort(), 'the question');
            app.asks.list[0].end(true);
            check(settle(code.job(waits.job), 'the end').done, app.lastNote);
            eq([app.git.state.doing, read('a.txt')], [null, lines({ 2: 'OURS', 7: 'SEVEN' })]);
            settle(code.merge('theirs'), 'the merge');
            eq(settle(code.settle('a.txt', { text: lines({ 2: 'BOTH', 7: 'SEVEN' }) }), 'settling'), { settled: 'a.txt', left: [] });
            check(settle(code.goOn(), 'the end of it').done, app.lastNote);
            eq([read('a.txt'), state().files.length, app.git.state.doing], [lines({ 2: 'BOTH', 7: 'SEVEN' }), 0, null]);
        });
    }
} finally {
    app.unwatch && app.unwatch();
    app.servers.stop();
    for (const a of app.asks.list.slice()) a.end(false);
    app.settings.data = settings;
    app.prefs.restore(saved);
    waitFor(() => { try { fs.rmSync(base, { recursive: true, force: true }); return true; } catch { return false; } }, 'the folder to go');
}
done('apps/code agent');
