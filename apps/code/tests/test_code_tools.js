// What the app runs beside the text: git on a repository of its own, a formatter,
// terminals, and a bro app under the debugger. What is not installed is left out.
import { check, eq, test, done, frames, waitFor, waitRealtime, shot, text } from '/lib/kit/test.js';
import { Doc } from '/lib/code/document.js';
import { app, started } from '/app/main.js';
import { parseJsonc } from '/app/debug.js';
import { keyOf, run } from '/app/disk.js';
import { parseBlame, parseLog, parseNames, parseStatus, takePart, touching } from '/app/git.js';
import { lineEdits } from '/app/gitlines.js';

const fs = require('fs'), path = require('path');
const root = path.join(require('os').tmpdir(), 'bro-code-tools-' + Date.now());
const at = (name) => path.join(root, name);
const write = (name, body) => { const f = at(name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); return f; };
const read = (name) => fs.readFileSync(at(name), 'utf8');
// In real time: other programs are waited for, and what gives up on them goes by the page's clock.
const settle = (promise, what, ms = 30000) => { let state = 0, error = null, value; promise.then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitRealtime(() => state, what, ms); if (error) throw error; return value; };
const git = (...args) => { const r = settle(run('git', args, root), 'git ' + args[0]); if (r.code) throw new Error(`git ${args[0]}: ${r.error}`); return r.text; };
const answering = (answer, fn) => { const { confirm } = window; let asked = 0; window.confirm = () => { asked++; return answer; }; try { fn(); } finally { window.confirm = confirm; } return asked; };

test('what git prints, as lists', () => {
    const s = parseStatus(['# branch.oid abc', '# branch.head main', '# branch.upstream origin/main', '# branch.ab +2 -1', '1 .M N... 100644 100644 100644 a b my file.txt', '2 R. N... 100644 100644 100644 a b R100 new.txt', 'old.txt', 'u UU N... 100644 100644 100644 100644 a b c both.txt', '? x y', ''].join('\0'));
    eq([s.branch, s.upstream, s.ahead, s.behind, s.first], ['main', 'origin/main', 2, 1, false]);
    eq(s.files.map((f) => [f.path, f.from, f.index, f.work, f.conflict]), [['my file.txt', '', '.', 'M', false], ['new.txt', 'old.txt', 'R', '.', false], ['both.txt', '', 'U', 'U', true], ['x y', '', '.', '?', false]]);
    check(parseStatus('# branch.oid (initial)\0').first, 'nothing committed yet');
    eq(parseLog('h1\x1fA B\x1f10\x1fHEAD -> main, tag: v1\x1fone\x1e\nh2\x1fC\x1f5\x1f\x1ftwo\x1e'), [{ hash: 'h1', author: 'A B', time: 10000, refs: ['HEAD -> main', 'tag: v1'], subject: 'one' }, { hash: 'h2', author: 'C', time: 5000, refs: [], subject: 'two' }]);
    eq(parseNames(['M', 'a b', 'R100', 'c', 'd', ''].join('\0')), [{ status: 'M', path: 'a b', from: '' }, { status: 'R', path: 'd', from: 'c' }]);
    const one = '1'.repeat(40), none = '0'.repeat(40);
    const b = parseBlame(`${one} 1 1 1\nauthor A B\nauthor-time 10\nsummary it\n\tauthor of a line\n${none} 2 2 1\nauthor Not\n\tb\n${one} 2 3 1\n\tc\n`);
    eq([b.lines, b.commits.get(one).author, b.commits.get(none).none], [[one, none, one], 'A B', true]);
});

test('a part of a change', () => {
    const a = ['a', 'b', 'c'], b = ['a', 'X', 'Y', 'c'];
    eq(takePart(a, b, () => true), b);
    eq(takePart(a, b, () => false), a);
    eq(takePart(a, b, () => true, true), a);
    eq(takePart(a, b, touching(1, 1)), ['a', 'X', 'c']);
    eq(takePart(a, b, touching(2, 2), true), ['a', 'b', 'X', 'c']);
    eq(takePart(a, ['A', 'B', 'c'], touching(1, 1)), ['a', 'B', 'c'], 'line by line where there are as many');
    eq([touching(0, 0), touching(1, 1), touching(2, 2)].map((f) => takePart(a, ['a', 'c'], f).length), [2, 2, 3], 'a deletion is at both lines beside it');
    let seed = 5;
    const random = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >>> 8) % n; };
    for (let i = 0; i < 200; i++) {
        const some = () => Array.from({ length: 1 + random(7) }, () => 'abc'[random(3)]), x = some(), y = some(), doc = new Doc(x.join('\n')), edits = lineEdits(doc, x, y);
        if (edits.length) doc.edit(edits);
        eq(doc.toString().split('\n'), y, `from ${x} to ${y}`);
    }
});

test('JSON with comments', () => {
    eq(parseJsonc('{ // one\n "a": "x // y", /* two */ "b": [1, 2,], "c": ",]", }'), { a: 'x // y', b: [1, 2], c: ',]' });
});

const saved = app.prefs.snapshot();
settle(started, 'the start');
// Not what the user of this machine has set.
const settings = app.settings.data;
app.settings.data = { theme: 'auto', servers: { javascript: false, markdown: false, html: false, json: false }, finalNewline: true };
for (const b of app.buffers.list.slice()) app.closeTab(b);
fs.mkdirSync(root, { recursive: true });
const hasGit = settle(run('git', ['--version']), 'git').code === 0;

try {
    if (hasGit) {
        const first = 'one\ntwo\nthree\nfour\n';
        write('a.txt', first);
        git('init', '-q');
        for (const [k, v] of [['user.name', 'Tester'], ['user.email', 'tester@example.invalid'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false'], ['core.hooksPath', '.git/hooks']]) git('config', k, v);
        git('add', 'a.txt');
        git('commit', '-q', '-m', 'First');
        const index = () => git('show', ':a.txt');
        const find = (name) => app.git.state.files.find((f) => f.path === name);
        const line = (n) => app.editor.select(app.editor.doc.lineStart(n));

        test('staging lines', () => {
            settle(app.openRoot(root), 'the folder');
            waitRealtime(() => app.git.state, 'the repository');
            eq(app.git.state.files, []);
            settle(app.openFile(at('a.txt'), { keep: true }), 'the file');
            waitRealtime(() => app.git.lines, 'what is staged');
            app.editor.value = 'ONE\ntwo\nthree\nFOUR\nfive\n';
            waitRealtime(() => app.git.bars.size === 3, 'the marks');
            line(0);
            settle(app.git.stageLines(), 'staging');
            eq(index(), 'ONE\ntwo\nthree\nfour\n');
            line(3);
            settle(app.git.stageLines(), 'staging');
            eq(index(), 'ONE\ntwo\nthree\nFOUR\n');
            waitRealtime(() => app.git.bars.size === 1, 'only the last line differs');
            eq(read('a.txt'), first, 'the file is not written');
            app.showSide('git');
            frames(3);
            shot('git');
        });

        test('taking lines out of what is staged', () => {
            settle(app.save(), 'saving');
            settle(app.git.refresh(), 'the status');
            eq([find('a.txt').index, find('a.txt').work], ['M', 'M']);
            settle(app.git.compareFile(app.git.repo, find('a.txt'), true), 'the comparison');
            eq(app.comparing.git.kind, 'index');
            const { after } = app.comparing.view;
            after.select(after.doc.lineStart(0));
            settle(app.git.stageLines(), 'unstaging');
            eq(index(), 'one\ntwo\nthree\nFOUR\n');
            eq(after.value, index(), 'shown as it is now');
            settle(app.git.stageLines(true), 'unstaging');
            eq(index(), first);
            app.endCompare();
            settle(app.git.compareFile(app.git.repo, find('a.txt'), false), 'the comparison');
            eq(app.comparing.git.kind, 'work');
            settle(app.git.stageLines(true), 'staging');
            eq(index(), read('a.txt'));
            app.endCompare();
        });

        test('committing', () => {
            const panel = app.gitPanel;
            panel.message.value = '';
            check(!settle(panel.commit(), 'nothing'), 'needs a message');
            panel.message.value = 'Second\n\nwith more to say';
            check(settle(panel.commit(), 'the commit'), app.lastNote);
            eq(git('log', '--format=%s').trim().split('\n'), ['Second', 'First']);
            eq([app.git.state.files, panel.message.value], [[], '']);
            settle(panel.showLog(''), 'the commits');
            waitRealtime(() => panel.commits.length === 2, 'both');
            settle(panel.unfold(panel.commits[0]), 'one of them');
            eq(panel.open.get(panel.commits[0].hash).files, [{ status: 'M', path: 'a.txt', from: '' }]);
            settle(panel.lookAt(panel.commits[0], { status: 'M', path: 'a.txt', from: '' }), 'what it did');
            check(app.comparing && app.comparing.view.after.options.readOnly && app.comparing.view.hunks.length === 2, 'to look at');
            app.endCompare();
        });

        test('who wrote it', () => {
            settle(app.git.toggleBlame(), 'the names');
            const { lines, commits } = app.git.blamed;
            eq([0, 1].map((l) => commits.get(lines[l]).subject), ['Second', 'First']);
            check(app.editor.column && /^Tester/.test(app.git.blameText(0)), 'shown');
            frames(3);
            shot('blame');
            app.git.toggleBlame();
            check(!app.editor.column, 'and put away');
        });

        test('nothing is lost without asking', () => {
            const kept = read('a.txt');
            app.editor.value = kept + 'more\n';
            settle(app.save(), 'saving');
            write('new.txt', 'x');
            settle(app.git.refresh(), 'the status');
            const files = app.git.state.files.slice();
            eq(files.map((f) => [f.path, f.work]), [['a.txt', 'M'], ['new.txt', '?']]);
            eq(answering(false, () => check(!settle(app.gitPanel.discard(files), 'no'))), 1, 'asked');
            eq([read('a.txt'), fs.existsSync(at('new.txt'))], [kept + 'more\n', true]);
            answering(true, () => settle(app.gitPanel.discard(files), 'yes'));
            eq([read('a.txt'), fs.existsSync(at('new.txt')), app.editor.value], [kept, false, kept]);
            app.editor.value = 'ONE\nchanged\nthree\nFOUR\nfive\n';
            line(1);
            settle(app.git.revertLines(), 'one line');
            eq(app.editor.value, kept);
            app.editor.undo();
            check(app.editor.value.includes('changed'), 'undo has it');
            app.editor.value = kept;
            settle(app.save(), 'saving');
        });

        test('a formatter that is a program', () => {
            write('notes.md', '# Notes\n');
            settle(app.openFile(at('notes.md'), { keep: true }), 'a file');
            Object.assign(app.settings.data, { formatters: { markdown: { command: 'git', args: ['stripspace'] } }, formatOnSave: ['markdown'] });
            app.editor.value = '# Notes  \n\n\n\ntext';
            app.editor.select(3);
            check(settle(app.save(), 'saving'), app.lastNote);
            eq([read('notes.md'), app.editor.main.head], ['# Notes\n\ntext\n', 3]);
            app.settings.data.formatters.markdown = { command: 'no-such-formatter-here' };
            app.editor.value = 'left as it is  \n';
            check(settle(app.save(), 'saving'), 'saved all the same');
            check(/not formatted/.test(app.lastNote), app.lastNote);
            eq(read('notes.md'), 'left as it is  \n');
            app.settings.data.formatOnSave = false;
            app.closeTab();
        });
    }

    test('terminals', () => {
        const { terminals } = app;
        if (!terminals.available) return;
        const list = settle(terminals.profiles(), 'the shells');
        check(list.length && list.every((p) => p.name && p.command), JSON.stringify(list));
        const term = terminals.open(root, undefined, { keep: true });
        waitRealtime(() => term.running, 'the shell');
        terminals.send('echo bro-code-mark');
        terminals.find(true);
        terminals.query.value = 'bro-code-mark';
        waitRealtime(() => { terminals.search(); return /\d/.test(terminals.count.textContent); }, 'finding it', 20000, 100);
        shot('terminal');
        terminals.find(false);
        terminals.close(terminals.current);
        check(!terminals.shown && !terminals.list.length, 'put away');
    });

    test('breakpoints go along with their lines', () => {
        const { debug } = app;
        settle(app.openFile(write('lines.txt', 'a\nb\nc\nd\ne\n'), { keep: true }), 'a file');
        const file = app.active.path, lines = () => debug.list(file).map((b) => b.line), { doc } = app.editor;
        app.editor.select(doc.lineStart(1));
        app.run('toggleBreakpoint');
        debug.toggle(4);
        eq(lines(), [2, 4]);
        app.editor.edit([{ from: 0, text: 'new\n' }]);
        eq(lines(), [3, 5]);
        app.editor.edit([{ from: doc.lineStart(3), to: doc.lineStart(4), text: '' }]);
        eq(lines(), [3, 4]);
        app.editor.edit([{ from: doc.lineEnd(3), text: '\nmore' }]);
        eq(lines(), [3, 4], 'a line after it does not move it');
        check(app.editor.styleOf(2).sign, 'shown');
        debug.toggle(3);
        eq([lines(), app.editor.styleOf(2)], [[4], null]);
        debug.clear();
        eq(debug.all(), []);
        app.buffers.reload(app.active, read('lines.txt'));
        app.closeTab();
    });

    test('a bro app under the debugger', () => {
        const { debug, debugPanel: panel } = app;
        write('app/bro.json', '{ "title": "Small", "id": "small", "name": "Small" }');
        write('app/index.html', '<!doctype html><title>small</title><p id="p">x</p><script type="module" src="/app/main.js"></script>');
        const main = write('app/main.js', 'let n = 0;\nfunction add(by) {\n    const next = n + by;\n    n = next;\n    return { next };\n}\nconsole.log(\'it runs\', { a: 1 });\nsetInterval(() => add(2), 50);\n');
        settle(app.openFile(main, { keep: true }), 'its script');
        check(settle(debug.choices(), 'what can be run').some((c) => c.config.app && keyOf(c.config.app) === keyOf(at('app'))), 'offered');
        debug.add(main, { line: 4 });
        const session = settle(debug.start({ type: 'bro', request: 'launch', name: 'small', program: process.execPath, app: at('app') }), 'the app', 90000);
        check(session, app.lastNote);
        try {
            waitRealtime(() => session.state !== 'starting', 'it runs', 60000);
            eq(settle(session.evaluate('1 + 1', null), 'a sum').value, '2');
            if (session.can.breakpoints) {
                waitRealtime(() => debug.frame && session.state === 'stopped', 'the breakpoint', 60000);
                eq([session.frames[0].name, session.frames[0].line, keyOf(session.frames[0].path)], ['add', 4, keyOf(main)]);
                eq(settle(session.evaluate('by + 1', debug.frame), 'a value').value, '3');
                const [scope] = settle(session.scopes(debug.frame), 'the scopes').filter((s) => s.name === 'Local');
                check(settle(session.children(scope.ref), 'the variables').some((v) => v.name === 'by' && v.value === '2'), 'by is 2');
                waitRealtime(() => app.active.path && keyOf(app.active.path) === keyOf(main) && panel.variables.nodes.length, 'the panel');
                frames(3);
                eq(app.editor.styleOf(3).fill, 'stopped');
                shot('debug');
                debug.step('next');
                waitRealtime(() => session.state === 'stopped' && session.frames[0].line === 5, 'the next line');
                debug.clear();
                debug.run();
                waitRealtime(() => session.state === 'running', 'it goes on');
            }
            waitRealtime(() => /it runs/.test(text('#debug-console')), 'what it printed');
        } finally { debug.clear(); settle(debug.stop(), 'the end'); }
        eq([session.state, debug.live, app.editor.styleOf(3)], ['ended', false, null]);
    });

    test('a debugger that is not there says so', () => {
        app.settings.data.debuggers = { none: { command: 'no-such-debugger-here' } };
        settle(app.debug.start({ type: 'none', request: 'launch' }), 'the start');
        waitRealtime(() => !app.debug.live, 'the end');
        eq(settle(app.debug.start({ type: 'unheard-of', request: 'launch' }), 'the start'), null);
        check(/unheard-of/.test(app.lastNote), app.lastNote);
    });
} finally {
    app.debug.stop();
    app.unwatch && app.unwatch();
    app.servers.stop();
    app.settings.data = settings;
    app.prefs.restore(saved);
    // Something may still be ending in it.
    waitFor(() => { try { fs.rmSync(root, { recursive: true, force: true }); return true; } catch { return false; } }, 'the folder to go');
}
done('apps/code tools');
