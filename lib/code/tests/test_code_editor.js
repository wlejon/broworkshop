// The editor on a page: keys, the mouse, carets, folding, find, big files, a
// language server made of two functions, and the diff view.
import { check, eq, test, done, frames, waitFor, shot } from '/lib/kit/test.js';
import { attachServer, Client, codeEditor, diffView, insertSnippet, mergeView } from '/lib/code/index.js';

const host = document.createElement('div');
host.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:520px;z-index:9999;';
document.body.append(host);

let ed = null;
function open(value, options = {}) {
    if (ed) ed.dispose();
    ed = codeEditor(host, { value, language: 'javascript', theme: 'dark', focus: true, ...options });
    frames(3);
    return ed;
}
// '|' is where the caret is, two of them hold a selection.
function put(text, options) {
    const at = [];
    let plain = '';
    for (const c of text) if (c === '|') at.push(plain.length); else plain += c;
    open(plain, options);
    ed.select({ anchor: at[0] ?? 0, head: at[1] ?? at[0] ?? 0 });
    return ed;
}
const shown = () => {
    let s = ed.value;
    const at = ed.selections.flatMap((x) => (x.anchor === x.head ? [x.head] : [x.anchor, x.head])).sort((a, b) => b - a);
    for (const p of at) s = s.slice(0, p) + '|' + s.slice(p);
    return s;
};
const key = (name, mods = {}) => { keyDown(name, mods); keyUp(name, mods); frames(1); };
const type = (text) => { for (const c of text) { textInput(c); frames(1); } };
const ctrl = { ctrlKey: true }, shift = { shiftKey: true }, alt = { altKey: true };

test('typing, closing marks and new lines', () => {
    put('|');
    type('if (a');
    eq(shown(), 'if (a|)');
    type(') {');
    eq(shown(), 'if (a) {|}');
    key('Enter');
    eq(shown(), 'if (a) {\n    |\n}');
    type('b');
    key('ArrowDown');
    eq(shown(), 'if (a) {\n    b\n}|');
    key('z', ctrl);
    check(!ed.value.includes('b'), 'undone: ' + ed.value);
});

test('deleting', () => {
    put('foo(|)', {});
    key('Backspace');
    eq(shown(), 'foo|)');
    put('a\n    b\n        |x');
    key('Backspace');
    eq(shown(), 'a\n    b\n    |x');
    put('one two|');
    key('Backspace', ctrl);
    eq(shown(), 'one |');
});

test('several carets', () => {
    put('|aa bb aa cc aa');
    key('d', ctrl); key('d', ctrl); key('d', ctrl);
    eq(ed.selections.length, 3);
    type('x');
    eq(ed.value, 'x bb x cc x');
    key('Escape');
    eq(ed.selections.length, 1);
    put('|ab\ncd\nef');
    key('ArrowDown', { ctrlKey: true, altKey: true });
    key('ArrowDown', { ctrlKey: true, altKey: true });
    type('-');
    eq(ed.value, '-ab\n-cd\n-ef');
});

test('column selection', () => {
    put('|abcd\nefgh\nijkl');
    for (const k of ['ArrowDown', 'ArrowDown', 'ArrowRight', 'ArrowRight']) key(k, { ctrlKey: true, shiftKey: true, altKey: true });
    key('Delete');
    eq(ed.value, 'cd\ngh\nkl');
});

test('whole lines', () => {
    put('a|\nb\nc');
    key('ArrowDown', alt);
    eq(shown(), 'b\na|\nc');
    key('ArrowDown', { shiftKey: true, altKey: true });
    eq(ed.value, 'b\na\na\nc');
    key('k', { ctrlKey: true, shiftKey: true });
    eq(ed.value, 'b\na\nc');
    put('|a\n  b|\nc');
    key('/', ctrl);
    eq(ed.value, '// a\n//   b\nc');
    key('/', ctrl);
    eq(ed.value, 'a\n  b\nc');
    key('Tab');
    eq(ed.value, '  a\n    b\nc', 'by two, as the text has it');
    key('Tab', shift);
    eq(ed.value, 'a\n  b\nc');
    put('|<b>', { language: 'html' });
    ed.run('commentLine');
    eq(ed.value, '<!-- <b> -->');
});

test('words and brackets', () => {
    put('|foo.bar(baz)');
    key('ArrowRight', ctrl);
    eq(ed.main.head, 3);
    key('ArrowRight', ctrl);
    eq(ed.main.head, 7);
    ed.run('jumpToBracket');
    eq(ed.main.head, 11);
    put('f(a, |b)');
    ed.run('smartSelectExpand'); ed.run('smartSelectExpand');
    eq(shown(), 'f(|a, b|)');
    ed.run('smartSelectShrink');
    eq(shown(), 'f(a, |b|)');
});

test('the clipboard', () => {
    put('one\n|two\nthree');
    ed.run('copy');
    paste('two\n');
    frames(2);
    eq(ed.value, 'one\ntwo\ntwo\nthree');
    put('|a|');
    paste('x\r\ny');
    frames(2);
    eq(ed.value, 'x\ny');
});

test('an input method', () => {
    put('a|b');
    imeCompose('ni', 2);
    frames(2);
    eq(ed.value, 'ab', 'not in the text yet');
    imeCommit('\u4f60');
    frames(2);
    eq(shown(), 'a\u4f60|b');
});

test('folding hides lines and keeps to them', () => {
    put('|function a() {\n    b;\n    c;\n}\nd;');
    ed.run('fold');
    frames(2);
    eq(ed.view.layout.totalRows, 3);
    key('ArrowDown');
    eq(ed.doc.lineOf(ed.main.head), 3);
    ed.edit([{ from: ed.doc.length, text: '\ne;' }]);
    eq(ed.view.layout.totalRows, 4);
    ed.run('unfoldAll');
    eq(ed.view.layout.totalRows, 6);
    ed.run('foldAll');
    ed.doc.edit([{ from: ed.doc.lineStart(1), text: 'x' }]);
    eq(ed.view.layout.totalRows, 6, 'an edit inside opens it');
});

test('wrapping', () => {
    open('word '.repeat(100) + '\nend', { wrap: 40 });
    check(ed.view.layout.rows.get(0) > 10, 'rows ' + ed.view.layout.rows.get(0));
    ed.select(0);
    key('End');
    check(ed.main.head > 20 && ed.main.head <= 41, 'the end of its row: ' + ed.main.head);
    key('Home');
    eq(ed.main.head, 0);
    key('End', ctrl);
    eq(ed.main.head, ed.doc.length);
});

test('the mouse', () => {
    open('hello world\nsecond line\nthird');
    const at = (pos) => { const r = ed.view.rect(pos), b = ed.view.root.getBoundingClientRect(); return [b.left + r.x + 1, b.top + r.y + r.height / 2]; };
    click(...at(6));
    frames(1);
    eq(ed.main.head, 6);
    click(...at(6));
    frames(1);
    eq(ed.doc.slice(Math.min(ed.main.anchor, ed.main.head), Math.max(ed.main.anchor, ed.main.head)), 'world', 'a second click takes the word');
    advanceTime(1000);
    mouseDown(...at(1)); mouseMove(...at(14)); mouseUp(...at(14));
    frames(1);
    eq([ed.main.anchor, ed.main.head], [1, 14]);
});

test('finding and replacing', () => {
    put('|foo Foo food');
    ed.run('replace');
    ed.finder.input.value = 'foo';
    ed.finder.input.dispatchEvent(new Event('input'));
    eq(ed.finder.matches.length, 3);
    ed.finder.replacement = 'bar';
    ed.run('replaceAll');
    eq(ed.value, 'bar bar bard');
    ed.run('undo');
    eq(ed.value, 'foo Foo food');
    ed.run('closeFind');
    check(!ed.finder.open);
});

test('suggestions from the words of the text', () => {
    put('const wonderful = 1;\n|');
    type('won');
    waitFor(() => ed.completion.open, 'the list');
    key('Enter');
    eq(ed.doc.line(1), 'wonderful');
    ed.completion.setGhost(' + 1\nnext');
    frames(2);
    key('Tab');
    eq(ed.doc.line(2), 'next');
});

test('snippets', () => {
    put('|');
    ed.completion.sources = [() => ({ items: [{ label: 'loop', insert: 'for (${1:i}) {\n\t$0\n}', snippet: true }] })];
    ed.run('suggest');
    waitFor(() => ed.completion.open, 'the list');
    key('Enter');
    eq(shown(), 'for (|i|) {\n    \n}');
    type('k');
    key('Tab');
    eq(shown(), 'for (k) {\n    |\n}');
});

test('a million lines', () => {
    open('let a = "b"; // c\n'.repeat(1000000));
    eq(ed.doc.lines, 1000001);
    const spent = [];
    ed.select(ed.doc.lineStart(500000));
    for (let i = 0; i < 30; i++) {
        const t = perf.now();
        ed.run('type', 'x');
        ed.view.paint();
        spent.push(perf.now() - t);
    }
    spent.sort((a, b) => a - b);
    console.log('  a letter in a million lines: ' + spent[15].toFixed(2) + ' ms');
    check(spent[15] < 25, 'median ' + spent[15]);
});

test('a line of a megabyte', () => {
    open('ab cd '.repeat(180000));
    ed.select(500000);
    const t = perf.now();
    for (let i = 0; i < 10; i++) { ed.run('type', 'x'); ed.view.paint(); }
    console.log('  a letter in a long line: ' + ((perf.now() - t) / 10).toFixed(2) + ' ms');
    check(perf.now() - t < 1000);
    check(ed.view.scrollX > 1000, 'scrolled to it');
});

test('letters of other widths', () => {
    open('\u4f60\u597d\tab \u{1f600}x');
    const l = ed.view.layout.line(0);
    // Every place but the one between the halves of the last letter but one.
    for (let c = 0; c <= l.text.length; c++) if (!(l.text.charCodeAt(c) >= 0xdc00)) eq(ed.view.layout.colIn(l, ed.view.layout.xIn(l, c) + 0.01), c, 'column ' + c);
    ed.select(l.text.length - 1);
    key('ArrowLeft');
    eq(ed.main.head, l.text.length - 3, 'over both halves');
});

test('snippets with variables', () => {
    put('const |old| = 1;', { path: '/w/src/main.js', folder: '/w' });
    insertSnippet(ed, '${1:name}(${TM_SELECTED_TEXT}); ${LINE_COMMENT} $RELATIVE_FILEPATH $TM_LINE_NUMBER');
    eq(ed.value, 'const name(old); // src/main.js 1 = 1;');
    type('f');
    key('Tab');
    eq(shown(), 'const f(old); // src/main.js 1| = 1;');
});

test('right-to-left text', () => {
    put('|ab \u05d0\u05d1\u05d2 cd', { language: 'text' });
    const x = () => ed.view.rect(ed.main.head, ed.main.end).x, seen = [x()], { length } = ed.doc;
    for (let i = 0; i < length; i++) { key('ArrowRight'); seen.push(x()); }
    for (let i = 1; i < seen.length; i++) check(seen[i] > seen[i - 1] + 1, 'always to the right: ' + seen);
    eq(ed.main.head, length);
    for (let i = length - 1; i >= 0; i--) { key('ArrowLeft'); check(Math.abs(x() - seen[i]) < 0.6, 'and back the same way, at ' + i); }
    eq(ed.main.head, 0);
    const l = ed.view.layout.line(0);
    eq(l.rowX.length, 1);
    check(ed.view.layout.xIn(l, 3) > ed.view.layout.xIn(l, 5), 'the first letter is at the right');
    eq(ed.view.layout.boxes(l, 0, 1, 5).length, 2, 'two boxes where the direction changes');
    open('\u05d0\u05d1\u05d2 '.repeat(60) + 'end', { language: 'text', wrap: 30 });
    check(ed.view.layout.line(0).rowX.length > 3, 'wrapped');
    ed.select(0);
    for (let i = 0; i < 80; i++) key('ArrowDown');
    eq(ed.doc.lineOf(ed.main.head), 0);
    shot('code-rtl');
});

test('finding goes along with the text', () => {
    put('|foo\nbar\nfoo');
    ed.run('find');
    ed.finder.input.value = 'foo';
    ed.finder.input.dispatchEvent(new Event('input'));
    const { live } = ed.finder;
    ed.edit([{ from: 4, to: 7, text: 'foo foo' }]);
    eq(ed.finder.matches.map((m) => m.from), [0, 4, 8, 12]);
    ed.finder.search();
    check(ed.finder.live === live, 'without a new search');
    ed.run('closeFind');
});

test('a language server', () => {
    const calls = [];
    const t = { send(m) {
        calls.push(m);
        const reply = (result) => Promise.resolve().then(() => t.onMessage({ id: m.id, result }));
        if (m.method === 'initialize') reply({ capabilities: { textDocumentSync: 2, completionProvider: { triggerCharacters: ['.'] }, hoverProvider: true, documentFormattingProvider: true, referencesProvider: true } });
        else if (m.method === 'textDocument/references') reply([{ uri: 'file:///a.js', range: { start: { line: 0, character: 0 }, end: { line: 0, character: 3 } } }, { uri: 'file:///b.js', range: { start: { line: 4, character: 1 }, end: { line: 4, character: 4 } } }]);
        else if (m.method === 'textDocument/didOpen') t.onMessage({ method: 'textDocument/publishDiagnostics', params: { uri: 'file:///a.js', diagnostics: [{ range: { start: { line: 0, character: 0 }, end: { line: 0, character: 3 } }, severity: 1, message: 'bad' }] } });
        else if (m.method === 'textDocument/completion') reply([{ label: 'length', kind: 10 }]);
        else if (m.method === 'textDocument/formatting') reply([{ range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } }, newText: 'A' }]);
        else if (m.id !== undefined) reply(null);
    }, close() {} };
    put('foo|');
    const client = new Client(t, { root: '/' });
    let uses = null;
    const detach = attachServer(ed, client, { uri: 'file:///a.js', showReferences: (list, name) => { uses = { list, name }; } });
    waitFor(() => ed.marks.has('problems'), 'problems');
    key('F12', shift);
    waitFor(() => uses, 'where it is used');
    eq([uses.name, ...uses.list.map((u) => u.path)], ['foo', '/a.js', '/b.js']);
    type('.');
    waitFor(() => ed.completion.open, 'suggestions');
    key('Enter');
    eq(ed.value, 'foo.length');
    const change = calls.find((m) => m.method === 'textDocument/didChange');
    eq(change.params.contentChanges, [{ range: { start: { line: 0, character: 3 }, end: { line: 0, character: 3 } }, text: '.' }]);
    ed.run('format');
    waitFor(() => ed.value === 'Aoo.length', 'formatting');
    detach();
    check(!ed.marks.has('problems') && calls.some((m) => m.method === 'textDocument/didClose'), 'taken away');
});

test('a column before the numbers', () => {
    put('one\ntwo|\nthree');
    const seen = [], wide = ed.view.gutter, off = ed.on('gutter', (e) => { seen.push([e.line, e.x < 0]); e.handled = true; });
    ed.setColumn({ width: 10, text: (line) => 'line ' + line });
    frames(3);
    check(ed.view.gutter > wide + 40, 'room for it');
    const box = ed.view.root.getBoundingClientRect(), y = box.top + ed.view.rect(ed.doc.lineStart(2)).y + 5;
    click(box.left + 5, y);
    click(box.left + ed.view.column + 4, y);
    eq(seen, [[2, true], [2, false]]);
    eq(ed.main.head, 7, 'the line is not selected');
    shot('code-column');
    off();
    ed.setColumn(null);
    frames(2);
    eq(ed.view.gutter, wide);
});

test('pictures of it', () => {
    put('// A comment\nexport function area(r) {\n    const pi = 3.14159;\n    if (r < 0) {\n        throw new Error(`bad ${r}`);\n    }\n    return |pi| * r ** 2;\n}\n');
    frames(4);
    shot('code-dark');
    ed.setOptions({ theme: 'light' });
    frames(4);
    shot('code-light');
});

test('the diff view', () => {
    ed.dispose();
    ed = null;
    const view = diffView(host, { original: 'a\nb one\nc\nd', modified: 'a\nb two\nc\nx\nd', language: 'text', theme: 'dark' });
    frames(4);
    eq(view.hunks.length, 2);
    eq(view.before.view.layout.totalRows, view.after.view.layout.totalRows, 'level');
    shot('code-diff');
    view.revert(1);
    eq(view.value, 'a\nb two\nc\nd');
    view.setMode('inline');
    frames(3);
    view.revert(0);
    eq(view.value, 'a\nb one\nc\nd');
    view.dispose();
});

test('the diff view wraps and folds on both sides', () => {
    const lines = Array.from({ length: 60 }, (_, i) => (i % 10 ? 'line ' + i : 'many words on a line '.repeat(8) + i)), other = lines.slice();
    other[30] = 'changed';
    other.splice(45, 1, 'x', 'y', 'z');
    const view = diffView(host, { original: lines.join('\n'), modified: other.join('\n'), language: 'text', theme: 'dark', wrap: true });
    frames(4);
    const level = (what) => {
        frames(3);
        const a = view.before.view.layout, b = view.after.view.layout;
        // Lines 50 and 52 are the same one.
        eq(a.rowOf(50), b.rowOf(52), what);
        eq(a.totalRows, b.totalRows, what);
    };
    check(view.after.view.layout.rows.get(10) > 1, 'wrapped');
    level('wrapped');
    view.hideSame();
    level('only the changes');
    check(view.after.view.layout.totalRows < 40, 'rows ' + view.after.view.layout.totalRows);
    eq(view.before.view.layout.folds.length, view.after.view.layout.folds.length);
    shot('code-diff-changes');
    view.hideSame(false);
    level('all of it');
    view.before.view.layout.fold(2, 8);
    view.before.emit('fold');
    eq(view.after.view.layout.folds.map((f) => [f.line, f.end]), [[2, 8]], 'the other side too');
    view.setWrap(false);
    level('not wrapped');
    view.dispose();
});

test('the merge view', () => {
    const view = mergeView(host, { base: 'a\nb\nc', ours: 'a\nx\nc', theirs: 'a\ny\nc', theme: 'dark' });
    frames(3);
    eq(view.conflicts.count, 1);
    shot('code-merge');
    view.conflicts.settle(0, 'both');
    eq(view.value, 'a\nx\ny\nc');
    view.dispose();
});

host.remove();
done('lib/code editor');
