// The app on a folder of its own: opening, saving, the disk, search, a server, a terminal.
import { check, eq, test, done, frames, waitFor, shot, text } from '/lib/kit/test.js';
import { toUri } from '/lib/code/lsp/client.js';
import { app, started } from '/app/main.js';

const fs = require('fs'), path = require('path');
const root = path.join(require('os').tmpdir(), 'bro-code-test-' + Date.now());
const write = (name, body) => { const f = path.join(root, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); return f; };
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const settle = (promise, what) => { let state = 0, error = null, value; promise.then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitFor(() => state, what); if (error) throw error; return value; };

const saved = app.prefs.snapshot();
write('main.js', 'export function hello(name) {\n    return name;\n}\n');
write('src/deep/util.py', 'def helper():\n    return 1\n');
write('notes.md', '# Notes\n\nhello there\n');
// A server in JavaScript would need a runtime that may not be here: none is started.
app.settings.data.servers = { javascript: false, python: false, json: false };

settle(started, 'the start');
for (const b of app.buffers.list.slice()) app.closeTab(b);

try {
    // A profile that was used before opens with its folder.
    if (!app.root) test('with nothing open there is a folder to open, and nothing to run or commit', () => {
        frames(2);
        eq(text('#files button'), 'Open a folder'); check(document.getElementById('run').hidden, 'nothing to run');
        app.showSide('git'); frames(2); check(!document.getElementById('git-message').offsetWidth, 'nothing to commit'); app.showSide('files');
    });

    test('a folder', () => {
        settle(app.openRoot(root), 'the folder');
        frames(2);
        eq(app.tree.list.map((r) => r.name), ['src', 'main.js', 'notes.md']);
    });

    test('files, tabs and saving', () => {
        settle(app.openFile(path.join(root, 'main.js'), { line: 2, col: 5 }), 'a file');
        frames(3);
        eq(app.editor.language, 'javascript');
        eq(text('#st-pos'), '2:5');
        eq(document.querySelectorAll('.tab.preview').length, 1);
        settle(app.openFile(path.join(root, 'notes.md')), 'another');
        eq(app.buffers.list.length, 1, 'the tab gave way');
        settle(app.openFile(path.join(root, 'main.js'), { keep: true }), 'back');
        app.editor.select(0);
        app.editor.run('type', '/');
        check(app.buffers.dirty(app.active), 'dirty');
        check(settle(app.save(), 'saving'), 'saved');
        eq(read('main.js')[0], '/');
        check(!app.buffers.dirty(app.active), 'clean');
        shot('open');
    });

    test('the disk changes', () => {
        write('main.js', 'let changed = 1;\n');
        settle(app.buffers.check(app.active), 'the look');
        eq(app.editor.value, 'let changed = 1;\n');
        app.editor.run('type', 'x');
        write('main.js', 'let other = 1;\n');
        settle(app.buffers.check(app.active), 'the look');
        check(app.active.conflict && !document.getElementById('notice').hidden, 'asks');
        app.buffers.reload(app.active);
        eq(app.editor.value, 'let other = 1;\n');
        check(document.getElementById('notice').hidden, 'asks no more');
    });

    test('a new file on the disk shows in the tree', () => {
        write('added.txt', 'x');
        waitFor(() => app.tree.list.some((r) => r.name === 'added.txt'), 'the row', 8000);
    });

    test('a rename in the tree is taken back, and another folder takes the tabs of this one', () => {
        settle(app.openFile(path.join(root, 'notes.md'), { keep: true }), 'a file');
        const asked = app.tree.rename(app.tree.list.find((r) => r.name === 'notes.md'));
        waitFor(() => app.palette.close, 'the question');
        app.palette.close({ text: 'words.md' });
        settle(asked, 'the rename');
        check(fs.existsSync(path.join(root, 'words.md')) && app.active.name === 'words.md', 'renamed, and its tab too');
        keyDown('z', { ctrlKey: true }); keyUp('z', { ctrlKey: true });
        waitFor(() => fs.existsSync(path.join(root, 'notes.md')) && app.active.name === 'notes.md', 'its name again');
        const other = fs.mkdtempSync(path.join(require('os').tmpdir(), 'bro-code-other-')), open = app.buffers.list.filter((b) => b.path).map((b) => b.path);
        settle(app.openRoot(other), 'another folder');
        eq(app.buffers.list.filter((b) => b.path && !app.buffers.dirty(b)).length, 0);
        settle(app.openRoot(root), 'the folder');
        for (const file of open) settle(app.openFile(file, { keep: true }), 'its tabs');
        fs.rmSync(other, { recursive: true });
    });

    test('a new and a deleted file are taken back in the tree, and done again', () => {
        const row = (name) => app.tree.list.find((r) => r.name === name), has = (name) => fs.existsSync(path.join(root, name)), press = (key, more = {}) => { document.getElementById('files').focus(); keyDown(key, { ctrlKey: true, ...more }); keyUp(key, { ctrlKey: true, ...more }); };
        const make = (name, folder = false) => { const asked = app.tree.make(root, folder); waitFor(() => app.palette.close, 'the question'); app.palette.close({ text: name }); settle(asked, name); waitFor(() => has(name), name); };
        make('plans/first.md'); waitFor(() => app.active && app.active.name === 'first.md', 'its tab');
        press('z'); waitFor(() => !has('plans'), 'gone, and the folder that came with it'); waitFor(() => !app.buffers.list.some((b) => b.name === 'first.md'), 'no tab of it');
        press('z', { shiftKey: true }); waitFor(() => has('plans/first.md'), 'there again');
        press('z'); waitFor(() => !has('plans'), 'gone again');
        settle(app.openFile(path.join(root, 'notes.md'), { keep: true }), 'a file'); const was = read('notes.md');
        settle(app.tree.remove(row('notes.md')), 'the deletion'); check(!has('notes.md') && !app.buffers.list.some((b) => b.name === 'notes.md'), 'gone, with its tab'); check(/Ctrl\+Z/.test(app.lastNote), app.lastNote);
        eq([app.tree.steps.back, app.tree.steps.on], ['Undo: delete notes.md', '']);
        press('z'); waitFor(() => has('notes.md') && app.buffers.list.some((b) => b.name === 'notes.md'), 'back, with its tab'); eq(read('notes.md'), was);
        settle(app.tree.remove(row('src')), 'a folder'); check(!has('src'), 'a folder goes');
        write('src/other.txt', 'x'); press('z'); waitFor(() => /is there already/.test(app.lastNote), 'what is there now is not written over'); check(has('src/other.txt'), 'it stays');
        fs.rmSync(path.join(root, 'src'), { recursive: true }); press('z'); waitFor(() => has('src') && !has('src/other.txt'), 'and then it comes back');
    });

    test('searching the folder', () => {
        app.showSide('search');
        app.searchPanel.query.value = 'hello';
        settle(app.searchPanel.search(), 'the search');
        const { places } = app.searchPanel.list;
        eq(places.filter((p) => /notes\.md$/.test(p.file)).map((p) => [p.line, p.column, p.length]), [[3, 1, 5]]);
    });

    test('replacing in the folder', () => {
        const panel = app.searchPanel, body = 'one \u00e9 cat, cat\r\ntwo\ncat';
        write('cats/a.txt', body);
        write('cats/b.txt', 'cat\n');
        settle(app.openFile(path.join(root, 'cats/b.txt'), { keep: true }), 'a tab');
        const tab = app.active;
        app.editor.run('type', 'cat ');
        panel.query.value = 'c(a)t';
        panel.options.regex = true;
        panel.globs.value = 'cats/**';
        panel.with.value = 'd$1g';
        settle(panel.search(), 'the search');
        eq(panel.list.places.length, 5, 'each in a line, and what is typed: ' + JSON.stringify(panel.list.places));
        panel.showReplace(true);
        eq([...new Set(panel.list.places.map((p) => p.new))], ['dag']);
        frames(2);
        shot('replace');
        settle(panel.replace(panel.list.places), 'replacing');
        eq(read('cats/a.txt'), body.replace(/cat/g, 'dag'), 'line ends as they were');
        eq(tab.doc.toString(), 'dag dag\n');
        check(app.buffers.dirty(tab) && read('cats/b.txt') === 'cat\n', 'a tab is not saved');
        eq(panel.list.places.length, 0);
        settle(panel.takeBack(), 'taking it back');
        eq([read('cats/a.txt'), tab.doc.toString()], [body, 'cat cat\n']);
        // A line that is no longer as it was found is left alone.
        settle(panel.search(), 'the search');
        write('cats/a.txt', 'cat now\r\ntwo\ncat');
        settle(panel.replace(panel.list.places.filter((p) => /a\.txt$/.test(p.file))), 'replacing');
        eq(read('cats/a.txt'), 'cat now\r\ntwo\ndag');
        panel.showReplace(false);
        panel.options.regex = false;
        panel.query.value = panel.globs.value = '';
        settle(app.buffers.save(tab), 'saving');
        app.closeTab(tab);
    });

    test('where a name is used', () => {
        const at = (line, a, b) => ({ start: { line, character: a }, end: { line, character: b } });
        settle(app.referencesPanel.show([{ path: path.join(root, 'notes.md'), range: at(2, 0, 5) }, { path: path.join(root, 'src/deep/util.py'), range: at(0, 4, 10) }], 'hello'), 'the list');
        eq(app.referencesPanel.list.places.map((p) => p.text), ['hello there', 'def helper():']);
        check(document.getElementById('references').classList.contains('on'), 'shown');
    });

    test('a server makes, moves and deletes files', () => {
        const uri = (name) => toUri(path.join(root, name)), start = { line: 0, character: 0 };
        write('old.txt', 'old\n');
        settle(app.openFile(path.join(root, 'old.txt'), { keep: true }), 'a tab');
        const tab = app.active;
        check(settle(app.servers.apply({ documentChanges: [
            { kind: 'create', uri: uri('made/new.txt') },
            { textDocument: { uri: uri('made/new.txt'), version: null }, edits: [{ range: { start, end: start }, newText: 'hi' }] },
            { kind: 'rename', oldUri: uri('old.txt'), newUri: uri('made/moved.txt') },
            { textDocument: { uri: uri('made/moved.txt'), version: null }, edits: [{ range: { start, end: start }, newText: 'more ' }] },
        ] }), 'the edit'), 'done');
        eq(read('made/moved.txt'), 'old\n', 'left to be saved');
        check(!fs.existsSync(path.join(root, 'old.txt')), 'moved');
        eq([tab.name, tab.doc.toString()], ['moved.txt', 'more old\n']);
        eq(app.buffers.find(path.join(root, 'made/new.txt')).doc.toString(), 'hi');
        check(!settle(app.servers.apply({ documentChanges: [{ kind: 'create', uri: uri('notes.md') }] }), 'the edit'), 'not over one that is there');
        eq(read('notes.md'), '# Notes\n\nhello there\n');
        const { confirm } = window;
        try {
            window.confirm = () => false;
            const gone = { documentChanges: [{ kind: 'delete', uri: uri('made'), options: { recursive: true } }] };
            check(!settle(app.servers.apply(gone), 'the edit') && fs.existsSync(path.join(root, 'made')), 'asked first');
            for (const name of ['made/moved.txt', 'made/new.txt']) settle(app.buffers.save(app.buffers.find(path.join(root, name))), 'saving');
            window.confirm = () => true;
            check(settle(app.servers.apply(gone), 'the edit'), 'done: ' + app.lastNote);
            check(!fs.existsSync(path.join(root, 'made')), 'deleted: ' + app.lastNote);
            check(!app.buffers.list.some((b) => /made/.test(b.path)), 'and its tabs closed');
        } finally { window.confirm = confirm; }
    });

    test('finding files', () => {
        const files = settle(app.allFiles(), 'the list');
        check(files.includes('src/deep/util.py'), JSON.stringify(files));
        app.run('quickOpen');
        frames(2);
        const field = document.querySelector('#palette input');
        field.value = 'util';
        field.dispatchEvent(new Event('input'));
        waitFor(() => document.querySelector('#palette .row.on') && /util\.py/.test(document.querySelector('#palette .row.on').textContent), 'the file');
        keyDown('Enter'); keyUp('Enter');
        waitFor(() => app.active && app.active.name === 'util.py', 'it opened');
        app.showSide('outline');
        waitFor(() => app.outlinePanel.list.some((s) => s.name === 'helper'), 'its names');
    });

    test('comparing', () => {
        app.compare('def helper():\n    return 2\n', 'then, and now');
        frames(3);
        eq(app.comparing.view.hunks.length, 1);
        shot('compare');
        app.endCompare();
        check(!app.comparing && !document.getElementById('compare').children.length);
    });

    test('a terminal', () => {
        if (!app.terminals.available) return;
        const term = app.terminals.open(root);
        check(term && term.running, 'running');
        frames(3);
        app.terminals.close(app.terminals.list[0]);
        check(!app.terminals.shown, 'put away');
    });
} finally {
    app.unwatch();
    app.servers.stop();
    app.prefs.restore(saved);
    try { fs.rmSync(root, { recursive: true }); } catch (e) { console.log('left behind: ' + root + ' ' + e.message); }
}
done('apps/code');
