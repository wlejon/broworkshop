// The editor on a page: typing, the caret, keys, lists, tables, code blocks,
// input methods, the clipboard, gaps, decorations. After each the page must
// show the document and nothing else (editor.check()).
import { check, eq, test, done, frames, waitFor, shot } from '/lib/kit/test.js';
import { Selection, proseEditor, spelling } from '/lib/prose/index.js';

const box = document.createElement('div');
box.style.cssText = 'position:fixed;left:0;top:0;width:640px;height:560px;overflow:auto;background:#fff;padding:16px;box-sizing:border-box;z-index:9999;';
document.body.append(box);

let ed = null;
function open(markdown, options = {}) {
    if (ed) ed.destroy();
    ed = proseEditor(box, { markdown, focus: true, ...options });
    frames(3);
    return ed;
}
const key = (name, mods = {}) => { keyDown(name, mods); keyUp(name, mods); frames(1); };
const type = (text) => { for (const c of text) textInput(c); frames(1); };
// On a Mac commands are given with Command, and words are gone by with Option.
const MAC = /mac/i.test(navigator.platform || ''), ctrl = MAC ? { metaKey: true } : { ctrlKey: true }, word = MAC ? { altKey: true } : ctrl, shift = { shiftKey: true };
const md = () => ed.session.markdown().replace(/\n$/, '');
const good = (what = '') => { frames(1); const wrong = ed.check(); check(!wrong, `${what}: ${wrong}`); };
const line = (text) => { const l = ed.session.lines().find((x) => x.text === text); check(l, `no line ${text} in ${ed.session.text()}`); return l; };
const caretAt = (text, at = text.length) => { ed.session.select(line(text).pos + at); frames(1); };
/** Where the page's own caret is, in the document. */
const pageCaret = () => ed.view.readSelection()?.head;

test('typing on the page', () => {
    open('');
    type('Hello');
    eq(md(), 'Hello');
    eq(pageCaret(), ed.selection.head, 'the page has its caret there too');
    key('Enter');
    type('World');
    eq(md(), 'Hello\n\nWorld');
    key('Backspace');
    eq(md(), 'Hello\n\nWorl');
    key('Backspace', word);
    eq(md().trim(), 'Hello', 'a word at once');
    key('Backspace');
    eq(ed.doc.children.length, 1);
    key('Enter', shift);
    type('x');
    eq(md(), 'Hello\\\nx');
    good();
});

test('arrows, Home and End', () => {
    open('one\n\ntwo');
    caretAt('one', 0);
    key('ArrowRight');
    eq(ed.selection.head, line('one').pos + 1);
    key('End');
    eq(ed.selection.head, line('one').pos + 3);
    key('ArrowRight');
    eq(ed.selection.head, line('two').pos);
    key('ArrowRight', shift);
    key('ArrowRight', shift);
    type('T');
    eq(md(), 'one\n\nTo');
    key('a', ctrl);
    type('all');
    eq(md(), 'all');
    good();
});

test('marks by key, undo and redo', () => {
    open('one two');
    ed.session.selectText('two');
    frames(1);
    key('b', ctrl);
    eq(md(), 'one **two**');
    key('i', ctrl);
    eq(md(), 'one ***two***');
    key('z', ctrl);
    key('z', ctrl);
    eq(md(), 'one two');
    key('y', ctrl);
    eq(md(), 'one **two**');
    good();
});

test('rules, lists and Tab', () => {
    open('');
    type('- one');
    key('Enter');
    key('Tab');
    type('two');
    eq(md(), '- one\n  - two');
    key('Tab', shift);
    eq(md(), '- one\n- two');
    key('Enter');
    key('Enter');
    type('# ');
    eq(ed.doc.children[1].type, 'heading');
    key('Backspace');
    eq(ed.doc.children[1].textContent, '# ', 'Backspace takes a rule back');
    good();
    open('- [ ] do it');
    const li = ed.host.querySelector('li'), r = li.getBoundingClientRect();
    click(r.left + 8, r.top + 9);
    frames(1);
    eq(md(), '- [x] do it');
});

test('things that are picked whole', () => {
    open('before\n\n$$\nx^2\n$$\n\nafter $y$ end');
    caretAt('before');
    key('ArrowRight');
    eq([ed.selection.type, ed.selection.node(ed.doc).type], ['node', 'formula']);
    check(ed.host.querySelector('.prose-formula.prose-picked'), 'and shown so');
    key('ArrowRight');
    eq([ed.selection.type, ed.selection.head], ['text', line('after y end').pos]);
    key('ArrowLeft');
    key('Delete');
    eq(ed.doc.children.length, 2);
    const math = ed.host.querySelector('.prose-math').getBoundingClientRect();
    click(math.left + math.width / 2, math.top + math.height / 2);
    frames(1);
    eq(ed.selection.node(ed.doc)?.type, 'math');
    good();
});

test('a table under the mouse and the keys', () => {
    open('| a | b |\n| --- | --- |\n| c | d |\n\nend');
    good();
    caretAt('a', 0);
    key('Tab');
    type('B');
    eq(ed.session.lines()[1].text, 'B');
    const cells = [...ed.host.querySelectorAll('th, td')].map((c) => c.getBoundingClientRect()), mid = (r) => [r.left + r.width / 2, r.top + r.height / 2];
    mouseMove(...mid(cells[0]));
    mouseDown(...mid(cells[0]));
    mouseMove(...mid(cells[2]));
    mouseMove(cells[3].left + cells[3].width / 2 + 2, cells[3].top + cells[3].height / 2);
    mouseUp(cells[3].left + cells[3].width / 2 + 2, cells[3].top + cells[3].height / 2);
    frames(3);
    eq(ed.selection.type, 'cells', 'dragged over cells');
    eq(ed.host.querySelectorAll('.prose-picked').length, 4);
    ed.run('mergeCells');
    good('merged');
    eq(ed.host.querySelectorAll('th, td').length, 1);
});

test('code blocks', () => {
    open('before\n\n```js\nlet a;\n```\n\nafter');
    caretAt('before');
    key('ArrowDown');
    const part = ed.view.root.kids[1];
    check(part.editor.focused, 'the arrow goes into the code');
    type('x');
    eq(ed.doc.children[1].textContent, 'xlet a;');
    eq(ed.selection.head, ed.view.startOf(part) + 2, 'the selection is there');
    key('ArrowDown');
    check(!part.editor.focused, 'and out of it');
    type('y');
    eq(ed.doc.children[2].textContent, 'yafter');
    ed.session.undo();
    ed.session.undo();
    eq(part.editor.value, 'let a;', 'undone in the code editor too');
    good();
});

test('an input method', () => {
    open('ab');
    caretAt('ab', 1);
    imeCompose('に', 1);
    imeCompose('にほ', 2);
    frames(1);
    eq(ed.doc.textContent, 'ab', 'not in the document yet');
    imeCommit('日本');
    frames(1);
    eq(ed.doc.textContent, 'a日本b');
    eq(ed.selection.head, 4);
    good();
    imeCompose('x', 1);
    imeCancel();
    frames(1);
    eq(ed.doc.textContent, 'a日本b');
    good('cancelled');
    open('');
    imeCompose('か', 1);
    imeCommit('化');
    frames(1);
    eq(ed.doc.textContent, '化', 'in an empty line');
    good();
});

test('copy and paste', () => {
    open('one **two** three\n\n- item');
    ed.session.selectText('two');
    frames(1);
    ed.copy();
    caretAt('item');
    paste('two');
    frames(1);
    eq(md(), 'one **two** three\n\n- item**two**', 'what was copied here comes back as it was');
    paste('first\nsecond');
    frames(1);
    eq(ed.session.lines().map((l) => l.text), ['one two three', 'itemtwofirst', 'second']);
    ed.session.selectText('three');
    frames(1);
    paste('https://example.com');
    frames(1);
    eq(ed.session.activeMarks.link?.href, 'https://example.com', 'an address on a selection links it');
    good();
});

test('right to left and mixed text', () => {
    open('שלום world עולם');
    ed.run('direction', 'rtl');
    good();
    caretAt('שלום world עולם', 0);
    for (let i = 0; i < 4; i++) key('ArrowRight');
    const at = ed.selection.head;
    check(at !== line('שלום world עולם').pos, 'the caret moves');
    type('!');
    eq(ed.doc.textContent.length, 16);
    good();
});

test('gaps between blocks and in a line', () => {
    open(`first\n\n${'many words that go on and on '.repeat(20)}\n\n| a |\n| --- |\n| b |\n| c |`);
    const second = ed.view.root.kids[1], top = second.dom.getBoundingClientRect().top, start = ed.view.startOf(second);
    // By the letter after it: the caret where a line wraps is at the end of the line before.
    const topOf = (pos) => ed.view.rangeOf(pos, pos + 1).getClientRects()[0].top;
    let at = start + 1;
    while (topOf(at) < top + 60) at++;
    const was = topOf(at), table = ed.view.startOf(ed.view.root.kids[2]), row = table + 1 + ed.doc.children[2].children[0].size;
    ed.view.setGaps([{ pos: at, height: 50 }, { pos: row, height: 30 }]);
    good();
    const moved = topOf(at) - was;
    check(Math.abs(moved - 50) < 1.5, `the line is ${moved} lower`);
    check(ed.host.querySelector('tr[data-gap]'), 'a row of space');
    caretAt('first');
    type('!');
    good('typed above them');
    check(Math.abs(topOf(at + 1) - was - 50) < 1.5, 'the gap went along');
    ed.view.setGaps([]);
    good();
    eq(ed.host.querySelectorAll('[data-gap]').length, 0);
});

test('a block drawn further down', () => {
    open('one\n\ntwo\n\nthree');
    const [, two, three] = ed.view.root.kids.map((k) => k.dom), top = (el) => el.getBoundingClientRect().top, was = [top(two), top(three)];
    ed.view.setFloats([{ pos: ed.view.startOf(ed.view.root.kids[1]), by: 200, height: two.getBoundingClientRect().height }]);
    check(Math.abs(top(two) - was[0] - 200) < 1, 'it is lower');
    check(Math.abs(top(three) - was[0]) < 1, 'what follows is where it was');
    good();
    caretAt('one');
    type('!');
    check(Math.abs(top(two) - was[0] - 200) < 1, 'it stays there');
    good('typed before it');
    ed.view.setFloats([]);
    eq([top(two), top(three)].map(Math.round), was.map(Math.round));
});

test('what the program says', () => {
    open('# One\n\nsee here\n\n| a |\n| --- |\n| b |\n| c |');
    caretAt('see here');
    ed.run('refer', 0);
    ed.run('listing', { kind: 'contents' });
    const { view } = ed, starts = ed.doc.childStarts(), ref = starts[1] + 9, lines = '<p class="head">Contents</p><p class="line">One</p><p class="line">Two</p>';
    const list = () => [{ pos: 0, number: '1 ' }, { pos: ref, html: '<a href="#h1">Section 1</a>' }, { pos: starts[2], html: lines }];
    eq([...view.say(list())], [0, 1, 2]);
    eq([...view.say(list())], [], 'nothing new');
    eq([ed.host.querySelector('h1').dataset.number, ed.host.querySelector('.prose-ref').textContent, ed.host.querySelectorAll('.prose-listing p').length], ['1 ', 'Section 1', 3]);
    good('said');
    caretAt('One');
    type('s');
    good('typed in what has a number');
    eq([...view.say(list().map((l) => ({ ...l, pos: l.pos && l.pos + 1 })))], [], 'it is still there');
    eq([...view.say([{ pos: 0, number: '2 ' }])], [0, 1, 2], 'what is not said goes');
    eq([ed.host.querySelector('h1').dataset.number, ed.host.querySelector('.prose-ref').textContent], ['2 ', '']);
    view.say([{ pos: starts[2] + 1, html: lines }]);

    // Room in a listing, and a table's header once more after room in it.
    const table = starts[3] + 1, { children } = ed.doc.children[3], row = table + 1 + children[0].size + children[1].size;
    view.setGaps([{ pos: starts[2] + 1, height: 40, row: 2 }, { pos: row, height: 30, head: 1 }]);
    eq([...ed.host.querySelector('.prose-listing').children].map((c) => (c.hasAttribute('data-gap') ? 'gap' : c.textContent)), ['Contents', 'One', 'gap', 'Two']);
    eq([...ed.host.querySelectorAll('tr')].map((r) => r.dataset.gap === '' ? 'gap' : r.textContent), ['a', 'b', 'gap', 'a', 'c']);
    good('with room');
    view.setGaps([]);
    eq(ed.host.querySelectorAll('[data-gap]').length, 0);
    good();
});

test('a figure the program draws', () => {
    open('text');
    ed.run('figure', { source: { kind: 'test' } }, 'Caption');
    let at = 0;
    ed.doc.walk((n, pos) => { if (n.type === 'figure') at = pos; return !n.isTextblock; });
    ed.view.say([{ pos: at, number: 'Figure 1. ', html: '<svg width="80" height="40"><rect width="80" height="40" fill="teal"/></svg>' }]);
    frames(1);
    good('drawn');
    eq(ed.host.querySelector('figcaption').dataset.number, 'Figure 1. ');
    const r = ed.host.querySelector('svg').getBoundingClientRect();
    click(r.left + 20, r.top + 20);
    frames(1);
    eq([ed.selection.type, ed.selection.from], ['node', at], 'a click picks it');
});

test('finding, comments and spelling on the page', () => {
    open('a word, a wrod, a word');
    eq(ed.finder.find('word'), 2);
    eq(CSS.highlights.get('prose-found').size + CSS.highlights.get('prose-found-here').size, 2);
    ed.finder.next();
    ed.finder.replace('term');
    eq(ed.doc.textContent, 'a term, a wrod, a word');
    ed.finder.close();
    const speller = spelling(ed.session, { check: async (words) => words.filter((w) => w === 'wrod'), suggest: async () => ['word'] });
    waitFor(() => ed.session.decorations('spelling').length === 1, 'the wrong word is marked');
    const [{ from, word }] = ed.session.decorations('spelling');
    eq(word, 'wrod');
    eq(speller.at(from + 1).word, 'wrod');
    speller.close();
    ed.session.selectText('wrod');
    ed.run('comment', 'Is it?');
    check(ed.host.querySelector('[data-comment]'), 'the comment is on the page');
    good();
});

test('a longer document, as it looks', () => {
    open('# A heading\n\nText with **bold**, *italic*, `code`, a [link](https://a.b), $e^{i\\pi}$ and a note[^1].\n\n> A quote\n\n1. one\n2. two\n\n- [x] done\n- [ ] not yet\n\n'
        + '```js\nconst x = 1;\n```\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n[^1]: Small print.');
    ed.session.select(Selection.text(3));
    frames(4);
    good();
    shot('prose-editor');
});

ed.destroy();
eq(document.querySelectorAll('.prose').length, 0, 'nothing is left');
box.remove();
done('prose editor');
