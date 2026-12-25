// The document without a page: steps, commands, lists, tables, HTML and Markdown,
// tracked changes, and several people at once. Ends with long runs of random
// edits, which must leave a document that is one and undo to where they began.
import { check, eq, test, done, tier } from '/lib/kit/test.js';
import {
    Authority, Client, Grid, NODES, Place, Selection, Splice, compared, findAll, fromHTML, fromJSON, fromMarkdown, listChanges, listComments, node, openDocument,
    paragraph, replaceAll, settled, stepFromJSON, textblocks, toHTML, toMarkdown,
} from '/lib/prose/index.js';

const open = (markdown, options) => openDocument({ markdown, rules: true, ...options });
const good = (s, what = '') => { const wrong = s.check(); check(!wrong, `${what} ${wrong}\n${JSON.stringify(s.json())}`); return s; };
/** The caret at the end of the line that says `text`. */
const endOf = (s, text) => { const l = s.lines().find((x) => x.text === text); check(l, `no line ${text}`); s.select(l.pos + text.length); };
const startOf = (s, text) => { const l = s.lines().find((x) => x.text === text); check(l, `no line ${text}`); s.select(l.pos); };
const type = (s, text) => { for (const c of text) s.type(c); };

test('places', () => {
    const doc = node('doc', null, paragraph('ab'), node('quote', null, paragraph('c')));
    eq(doc.inside, 9);
    const p = new Place(doc, 2);
    eq([p.depth, p.offset, p.textOffset, p.parent.type, p.nodeBefore.text, p.nodeAfter.text], [1, 1, 1, 'paragraph', 'a', 'b']);
    eq([new Place(doc, 4).parent.type, new Place(doc, 4).nodeAfter.type], ['doc', 'quote']);
    eq([new Place(doc, 6).depth, new Place(doc, 6).before(1), new Place(doc, 6).after(1)], [2, 4, 9]);
});

test('typing, undo by group, redo', () => {
    const s = open('Hello');
    endOf(s, 'Hello');
    type(s, ' there');
    s.run('enter');
    type(s, 'more');
    eq(s.text(), 'Hello there\nmore');
    s.undo();
    eq(s.text(), 'Hello there\n');
    s.undo();
    eq(s.text(), 'Hello there');
    s.undo();
    eq(s.text(), 'Hello');
    check(!s.canUndo, 'nothing left to undo');
    s.redo(); s.redo(); s.redo();
    eq(s.text(), 'Hello there\nmore');
    good(s);
});

test('marks', () => {
    const s = open('one two three');
    s.selectText('two');
    s.run('strong');
    s.run('em');
    eq(s.markdown(), 'one ***two*** three\n');
    s.selectText('two thr');
    check(!('strong' in s.activeMarks), 'only part of it is bold');
    s.run('strong');
    eq(s.html(), '<p>one <strong><em>two</em> thr</strong>ee</p>');
    s.run('strong');
    eq(s.html(), '<p>one <em>two</em> three</p>');
    s.selectText('one');
    s.run('sup');
    s.run('sub');
    eq(s.html(), '<p><sub>one</sub> <em>two</em> three</p>');
    s.undo();
    eq(s.html(), '<p><sup>one</sup> <em>two</em> three</p>');
    // With nothing selected it is for what is typed next.
    endOf(s, 'one two three');
    s.run('strong');
    type(s, '!');
    eq(s.html(), '<p><sup>one</sup> <em>two</em> three<strong>!</strong></p>');
    good(s);
});

test('links end where they end', () => {
    const s = open('see [here](https://a.b)');
    endOf(s, 'see here');
    type(s, ' now');
    eq(s.markdown(), 'see [here](https://a.b) now\n');
    check(!s.can('link', 'javascript:alert(1)'), 'a script is no address');
    s.selectText('now');
    s.run('link', 'example.com/x');
    eq(s.activeMarks.link.href, 'https://example.com/x');
    s.select(s.selection.from + 1);
    s.run('unlink');
    eq(s.markdown(), 'see [here](https://a.b) now\n');
});

test('deleting across blocks', () => {
    const s = open('one\n\n- two\n- three\n  - four\n- five\n\nsix');
    s.select(s.lines()[0].pos + 2, s.lines()[2].pos + 2);
    s.run('deleteSelection');
    eq(s.markdown(), 'onree\n\n- - four\n- five\n\nsix\n', 'the list goes on after the joined line');
    good(s);
    s.undo();
    s.select(s.lines()[3].pos + 1, s.lines()[5].pos + 1);
    s.run('deleteSelection');
    eq(s.text(), 'one\ntwo\nthree\nfix');
    good(s);
});

test('enter and backspace in lists', () => {
    const s = open('- one\n- two');
    endOf(s, 'two');
    s.run('enter');
    type(s, 'three');
    eq(s.markdown(), '- one\n- two\n- three\n');
    s.run('indent');
    eq(s.markdown(), '- one\n- two\n  - three\n');
    s.run('enter');
    s.run('enter');
    eq(s.doc.children[0].children.length, 3, 'an empty item goes one level out');
    s.run('enter');
    eq(s.doc.children.map((c) => c.type), ['list', 'paragraph'], 'and then out of the list');
    good(s);
    startOf(s, 'one');
    s.run('deleteBackward');
    eq(s.doc.children.map((c) => c.type), ['paragraph', 'list', 'paragraph']);
    good(s);
});

test('moving items in and out keeps what follows them', () => {
    const s = open('- a\n  - b\n  - c\n  - d\n- e');
    startOf(s, 'c');
    s.run('outdent');
    eq(s.markdown(), '- a\n  - b\n- c\n  - d\n- e\n');
    s.run('indent');
    eq(s.markdown(), '- a\n  - b\n  - c\n    - d\n- e\n');
    good(s);
    s.undo(); s.undo();
    eq(s.markdown(), '- a\n  - b\n  - c\n  - d\n- e\n');
});

test('lists on and off, and from one kind to another', () => {
    const s = open('a\n\nb\n\nc');
    s.run('selectAll');
    s.run('bullets');
    eq(s.markdown(), '- a\n- b\n- c\n');
    s.run('numbers');
    eq(s.markdown(), '1. a\n2. b\n3. c\n');
    s.run('tasks');
    startOf(s, 'b');
    s.run('toggleTask');
    eq(s.markdown(), '- [ ] a\n- [x] b\n- [ ] c\n');
    s.run('tasks');
    eq(s.doc.children.map((c) => c.type), ['list', 'paragraph', 'list'], 'one item out of the middle');
    good(s);
});

test('input rules, and taking them back', () => {
    const s = open('');
    type(s, '## Title');
    eq(s.markdown(), '## Title\n');
    s.run('enter');
    type(s, '- item');
    eq(s.doc.children[1].type, 'list');
    s.run('enter'); s.run('enter');
    type(s, 'some **bold** and `code` and $x^2$ ');
    eq(s.doc.children[2].children.map((c) => (c.isText ? c.marks.map((m) => m.type).join() : c.type)), ['', 'strong', '', 'code', '', 'math', '']);
    s.run('enter');
    type(s, '> ');
    eq(s.doc.children[3].type, 'quote');
    s.undo();
    eq(s.doc.children[3].textContent, '> ', 'as it was typed');
    good(s);
    const t = open('');
    type(t, '```js ');
    eq([t.doc.children[0].type, t.doc.children[0].attrs.language], ['code', 'js']);
    type(t, '# x');
    eq(t.doc.children[0].textContent, '# x', 'no rules in code');
});

const letters = (n) => String.fromCharCode(97 + n);
function table(rows, columns) {
    const s = open('before\n\nafter');
    startOf(s, 'after');
    s.run('table', rows, columns);
    for (let i = 0; i < rows * columns; i++) {
        type(s, letters(i));
        if (i < rows * columns - 1) s.run('nextCell');
    }
    return good(s);
}
const theTable = (s) => s.doc.children.find((c) => c.type === 'table');
const grid = (s) => { const g = Grid.of(theTable(s)); return g.at.map((r) => r.map((c) => c.node.textContent || '.').join('')).join('/'); };
const cell = (s, text) => { let at = null; s.doc.walk((n, pos) => { if (n.type === 'cell' && n.textContent === text) at = pos; return !n.isTextblock; }); return at; };

test('rows and columns', () => {
    const s = table(2, 3);
    eq(grid(s), 'abc/def');
    s.run('nextCell');
    eq(grid(s), 'abc/def/...', 'a new row past the last cell');
    s.run('deleteRows');
    s.selectCells(cell(s, 'b'));
    s.run('addColumn', 1);
    eq(grid(s), 'ab.c/de.f');
    s.run('addRow', -1);
    eq(grid(s), '..../ab.c/de.f');
    s.selectCells(cell(s, 'a'), cell(s, 'd'));
    s.run('deleteColumns');
    eq(grid(s), '.../b.c/e.f');
    good(s);
});

test('merged cells', () => {
    const s = table(3, 3);
    s.selectCells(cell(s, 'a'), cell(s, 'e'));
    s.run('mergeCells');
    const big = theTable(s).children[0].children[0];
    eq([big.attrs.colspan, big.attrs.rowspan, big.children.length], [2, 2, 4]);
    good(s);
    s.selectCells(cell(s, 'c'));
    s.run('addColumn', -1);
    s.run('addRow', 1);
    good(s, 'beside a merged cell');
    eq(Grid.of(theTable(s)).width, 4);
    eq(theTable(s).children[0].children[0].attrs.rowspan, 3, 'a row through it makes it taller');
    s.selectCells(cell(s, 'c'));
    s.run('deleteRows');
    good(s, 'its first row gone');
    check(theTable(s).textContent.includes('b'), 'what it held is still there');
    s.run('undo');
    s.selectCells(cell(s, 'a\nb\nd\ne'));
    s.run('splitCell');
    good(s, 'split');
    check(Grid.of(theTable(s)).cells.every((c) => c.node.attrs.colspan === 1 && c.node.attrs.rowspan === 1), 'all single again');
    const all = Grid.of(theTable(s)).cells;
    s.selectCells(cell(s, 'c'));
    check(all.length === 16, `${all.length} cells`);
});

test('deleting over the edge of a table leaves its cells', () => {
    const s = table(2, 2), lines = s.lines();
    s.select(lines[0].pos + 3, lines[2].pos + 1);
    s.run('deleteSelection');
    eq(grid(s), '../cd');
    eq(s.lines()[0].text, 'bef');
    good(s);
    s.undo();
    s.selectCells(cell(s, 'a'), cell(s, 'd'));
    s.run('deleteSelection');
    eq(grid(s), '../..');
    s.run('deleteTable');
    eq(s.text(), 'before\nafter');
});

test('Markdown there and back', () => {
    const source = [
        '# Title', 'Some *em*, **strong**, ~~gone~~, `a|b`, [link](https://x.y "t") and $a_1$.\\\nnext line', '> quoted\n>\n> - in it', '1. one\n\n   - in\n\n2. two\n\n   more',
        '- [ ] open\n- [x] done', '```js\nlet a = `x`;\n\nb\n```', '| a | b |\n| --- | :---: |\n| 1 | 2 |', '![alt](pic.png "A caption")', '$$\nx^2\n$$', '---', 'With a note[^1].', '[^1]: The note.',
    ].join('\n\n') + '\n';
    const doc = fromMarkdown(source);
    eq(doc.children.map((c) => c.type), ['heading', 'paragraph', 'quote', 'list', 'list', 'code', 'table', 'figure', 'formula', 'rule', 'paragraph']);
    eq(toMarkdown(doc), source);
    eq(toMarkdown(fromMarkdown('1 * 2 \\* 3 and snake_case_name\n\n\\# no title')), '1 * 2 * 3 and snake_case_name\n\n\\# no title\n');
});

test('HTML there and back', () => {
    const s = table(2, 2);
    s.selectCells(cell(s, 'a'), cell(s, 'b'));
    s.run('mergeCells');
    s.run('setCells', { fill: '#ffeecc' });
    startOf(s, 'before');
    s.run('align', 'center');
    s.run('math', 'x^2');
    s.run('note', 'a "note"');
    s.select(s.selection.to);
    s.run('insert', { markdown: '- [x] t\n\n```js\n a\n\n```' });
    const back = openDocument({ html: s.html() });
    good(back);
    check(back.doc.equals(s.doc), `${JSON.stringify(back.json())}\n${JSON.stringify(s.json())}`);
    check(fromJSON(JSON.parse(JSON.stringify(s.json()))).equals(s.doc), 'and through JSON');
    const spaced = openDocument({ text: 'two  spaces ' });
    eq(openDocument({ html: spaced.html() }).text(), 'two  spaces ');
});

test('HTML from anywhere', () => {
    const s = openDocument({ html: `<style>p{}</style><script>alert(1)</script><div onclick="x()">Loose <b style="font-weight:normal">not bold</b><p>In
        a   box</p>tail</div><ul><li>a<ul><li>b</li></ul></li><ul><li>c</li></ul></ul><a href="javascript:alert(1)">no</a> <a href="https://ok.x">yes</a>
        <iframe src="x"></iframe><table><tr><td rowspan="9">1</td><td>2</td></tr><tr></tr><tr><td>3</td><td>4</td></tr></table><img src="javascript:x"><h2><b>Head</b></h2>` });
    good(s);
    check(!/script|onclick|iframe|alert/.test(s.html()), s.html());
    eq(s.doc.children.map((c) => c.type), ['paragraph', 'paragraph', 'paragraph', 'list', 'paragraph', 'table', 'heading']);
    eq(s.doc.children[0].textContent, 'Loose not bold');
    eq(s.doc.children[1].textContent, 'In a box');
    eq(Grid.of(s.doc.children[5]).problems, []);
    eq(s.doc.children[6].children[0].marks, [], 'a heading is bold by itself');
});

test('blocks put into a line', () => {
    const s = open('one two');
    s.selectText(' ');
    s.run('insert', { markdown: 'A\n\n- x\n\nB' });
    eq(s.markdown(), 'oneA\n\n- x\n\nBtwo\n');
    eq(s.text(0, s.selection.head), 'oneA\nx\nB');
    s.undo();
    startOf(s, 'one two');
    s.run('rule');
    eq(s.doc.children.map((c) => c.type), ['rule', 'paragraph']);
    s.run('selectAll');
    s.run('deleteSelection');
    s.run('setBlock', 'code', { language: 'js' });
    s.run('insert', { text: 'a\nb' });
    eq(s.doc.children.at(-1).textContent, 'a\nb');
    good(s);
});

test('finding and replacing', () => {
    const s = open('An ant and **ant**hem.\n\n- Ant');
    eq(findAll(s.doc, 'ant').length, 3);
    eq(findAll(s.doc, 'ant', { word: true, caseSensitive: true }).length, 1);
    eq(replaceAll(s, 'a(n)t', 'b$1x', { regex: true, caseSensitive: true }), 2);
    eq(s.markdown(), 'An bnx and **bnx**hem.\n\n- Ant\n');
    s.undo();
    eq(s.markdown(), 'An ant and **ant**hem.\n\n- Ant\n');
});

test('comments', () => {
    const s = open('one two three', { author: 'Ann' });
    s.selectText('two');
    s.run('comment', 'Why two?');
    const [c] = listComments(s.doc, s.comments);
    eq([c.text, c.thread.text, c.thread.author], ['two', 'Why two?', 'Ann']);
    s.select(c.to);
    type(s, 'x');
    eq(listComments(s.doc)[0].text, 'two', 'what is typed after it is not in it');
    s.run('removeComment', c.id);
    eq(listComments(s.doc).length, 0);
    s.undo();
    eq(listComments(s.doc).length, 1);
    check(s.can('comment'), 'one can be made');
    eq(Object.keys(s.comments).length, 1, 'asking makes none');
});

test('tracked changes', () => {
    const start = 'The quick fox\n\njumps', make = () => {
        const s = open(start, { author: 'Ann', tracking: true });
        s.selectText('quick');
        type(s, 'slow');
        endOf(s, 'jumps');
        s.run('enter');
        type(s, 'high');
        return good(s);
    };
    const s = make();
    eq(s.changes().map((c) => [c.kind, c.text]), [['delete', 'quick'], ['insert', 'slow'], ['insert', '\nhigh']]);
    s.run('deleteBackward');
    eq(s.changes()[2].text, '\nhig', 'one\'s own is just taken back');
    s.run('acceptAll');
    eq(s.text(), 'The slow fox\njumps\nhig');
    const t = make();
    t.run('rejectAll');
    eq(t.markdown(), start + '\n');
    good(t);
    const u = make();
    eq(toMarkdown(settled(u.doc)), 'The slow fox\n\njumps\n\nhigh\n');
    startOf(u, 'jumps');
    u.run('deleteBackward');
    eq(u.changes().filter((c) => c.kind === 'delete').map((c) => c.text), ['quick', '\n'], 'a line joined to the one before');
    u.run('acceptChange');
    eq(u.lines().length, 2);
    good(u);
});

test('an item moved up while tracking is one text again', () => {
    const s = open('- one\n- two', { author: 'Ann', tracking: true });
    endOf(s, 'one');
    type(s, 'x');
    endOf(s, 'two');
    s.run('moveUp');
    good(s, 'moved:');
    // The item it passed is what goes and comes: its own words and the x are one text there.
    eq(s.changes().filter((c) => c.kind === 'insert' && c.text.includes('onex')).length, 1, JSON.stringify(s.changes()));
});

const at = (s, type, n = 0) => { const all = []; s.doc.walk((c, pos) => { if (c.type === type) all.push(pos); return true; }); return all[n]; };

test('references, citations, entries and listings', () => {
    const s = open('# One\n\ntext\n\n| a | b |\n| --- | --- |\n| 1 | 2 |');
    endOf(s, 'text');
    check(s.run('refer', at(s, 'heading')));
    check(s.run('refer', at(s, 'table'), 'page'));
    check(!s.can('refer', at(s, 'paragraph')), 'nothing refers to a paragraph');
    check(s.run('cite', [{ id: 'smith', at: '12' }], 'name'));
    check(s.run('entry', 'words', 'few'));
    check(s.run('listing', { kind: 'contents', title: 'Inside', levels: 2 }));
    good(s);
    const { id } = s.doc.children[0].attrs, table = theTable(s);
    check(id && table.attrs.id && table.attrs.caption === '', 'what is referred to has a name, a table a caption');
    eq(s.doc.children[1].children.map((c) => c.type), ['text', 'ref', 'ref', 'cite', 'entry']);
    eq(s.doc.children[1].children[1].attrs, { to: id, show: 'number' });
    for (const [what, back] of [['HTML', openDocument({ html: s.html() })], ['Markdown', openDocument({ markdown: s.markdown() })], ['JSON', openDocument({ json: JSON.parse(JSON.stringify(s.json())) })]]) {
        check(back.doc.equals(s.doc), `${what}: ${JSON.stringify(back.json())}\n${JSON.stringify(s.json())}`);
    }
    // The new line of a heading that is cut in two is another heading.
    s.select(at(s, 'heading') + 2);
    s.run('enter');
    eq(s.doc.children.slice(0, 2).map((c) => [c.type, c.attrs.id]), [['heading', id], ['heading', null]]);
    good(s);
});

test('what is said goes in the markup', () => {
    const s = open('# One\n\ntext'), asked = [];
    endOf(s, 'text');
    s.run('refer', at(s, 'heading'));
    const html = s.html({ say: (n) => { asked.push(n.type); return n.type === 'heading' ? { number: '1 ', id: 'h1' } : { html: '<a href="#h1">Section 1</a>' }; } });
    eq(asked, ['heading', 'ref']);
    check(/<h1 id="h1"[^>]* data-number="1 "/.test(html), html);
    check(html.includes('><a href="#h1">Section 1</a></span>'), html);
    check(openDocument({ html }).doc.equals(s.doc), 'and is not read back');
});

test('two versions as tracked changes', () => {
    const before = fromMarkdown('# Title\n\nThe quick brown fox jumps over the lazy dog.\n\nThis goes away entirely.\n\n- one\n- two\n\nThe last line of it.');
    const after = fromMarkdown('# Title\n\nThe slow brown fox jumps over the lazy dog.\n\n- one\n- two\n- three\n\nThe last line of it.\n\n| a |\n| --- |\n| b |');
    const { doc, outright, changes } = compared(before, after, 'Ann'), s = openDocument({ doc });
    good(s);
    check(changes >= 4, `${changes} changes`);
    eq(outright, [{ type: 'table', what: 'new' }]);
    const said = s.changes().map((c) => `${c.kind} ${c.text.trim()}`);
    for (const c of ['delete quick', 'insert slow', 'insert three']) check(said.includes(c), `${c} in ${JSON.stringify(said)}`);
    check(said.some((c) => c.startsWith('delete') && c.includes('This goes away')), JSON.stringify(said));
    check(s.changes().every((c) => c.author === 'Ann'));
    eq(toMarkdown(settled(doc)), toMarkdown(after), 'all accepted is the newer');
    s.run('rejectAll');
    good(s, 'rejected:');
    for (const words of ['The quick brown fox', 'This goes away entirely.']) check(s.text().includes(words), s.text());
    check(!/slow|three/.test(s.text()), s.text());
    const same = compared(after, after);
    eq([same.changes, same.outright.length, listChanges(same.doc).length], [0, 0, 0]);
    // Words one after another are one change.
    const words = compared(fromMarkdown('Another line here.'), fromMarkdown('A second line here.'));
    eq([words.changes, listChanges(words.doc).map((c) => `${c.kind} ${c.text.trim()}`)], [1, ['delete Another', 'insert A second']]);
});

test('places in a long document', () => {
    const lines = Array.from({ length: 3000 }, (_, i) => `line ${i}`), s = openDocument({ text: lines.join('\n') });
    for (const i of [0, 1, 23, 24, 1500, 2999]) {
        const l = s.lines()[i], place = new Place(s.doc, l.pos + 2);
        eq([place.parent.textContent, place.offset, place.index(0)], [`line ${i}`, 2, i]);
    }
});

test('steps as JSON, undone by their inverse', () => {
    const s = open('one\n\ntwo'), before = s.doc, steps = [];
    s.on('change', (e) => steps.push(...e.steps.map((step, i) => ({ step, doc: e.docs[i] }))));
    s.run('selectAll'); s.run('bullets'); s.run('strong'); s.run('heading', 2);
    let doc = before;
    for (const { step } of steps) doc = stepFromJSON(JSON.parse(JSON.stringify(step.toJSON()))).apply(doc);
    check(doc.equals(s.doc), 'made again from JSON');
    for (const { step, doc: was } of steps.reverse()) doc = step.invert(was).apply(doc);
    check(doc.equals(before), 'and undone');
    let threw = null;
    try { new Splice([{ from: 0, to: 1, put: [] }]).apply(before); } catch (e) { threw = e; }
    check(threw instanceof RangeError, 'half a paragraph is no document');
});

// ── Several people ─────────────────────────────────────────────

function together(markdown, n) {
    const authority = new Authority(fromMarkdown(markdown)), people = [];
    for (let i = 0; i < n; i++) {
        const session = openDocument({ doc: authority.doc, author: `p${i}` }), out = [];
        const client = new Client(session, { id: `p${i}`, send: (m) => { out.length = 0; out.push(JSON.parse(JSON.stringify(m))); } });
        people.push({ session, client, out });
    }
    /** One person's messages go and what is new comes. */
    const talk = ({ client, out }) => {
        if (out.length) authority.receive(out.pop());
        client.receive(JSON.parse(JSON.stringify(authority.since(client.version))));
    };
    const settle = () => {
        for (let round = 0; round < 50; round++) {
            people.forEach(talk);
            if (people.every((p) => !p.client.pending.length && p.client.version === authority.version)) return;
        }
        throw new Error('they did not settle');
    };
    return { authority, people, talk, settle };
}

test('two people in one line', () => {
    const { authority, people: [a, b], settle } = together('Hello world', 2);
    endOf(a.session, 'Hello world');
    type(a.session, '!');
    startOf(b.session, 'Hello world');
    type(b.session, 'Oh. ');
    b.session.selectText('world');
    b.session.run('strong');
    settle();
    eq(toMarkdown(authority.doc), 'Oh. Hello **world**!\n');
    check(a.session.doc.equals(authority.doc) && b.session.doc.equals(authority.doc), 'all have it');
    b.session.undo();
    settle();
    eq(a.session.markdown(), 'Oh. Hello world!\n');
    a.session.undo();
    settle();
    eq(b.session.markdown(), 'Oh. Hello world\n', 'each undoes their own');
});

test('a table stays whole: tracked, and under two people', () => {
    const TABLE = '| a | b |\n| --- | --- |\n| c | d |', gridOf = (doc) => Grid.of(doc.children[0]);
    const s = open(TABLE, { tracking: true }), cells = gridOf(s.doc).cells.map((c) => c.pos + 1);
    s.selectCells(cells[0], cells[1]);
    check(s.run('mergeCells'));
    good(s, 'merged');
    eq(gridOf(s.doc).cells.length, 3);
    s.undo();
    s.selectCells(cells[0]);
    s.run('deleteColumns');
    good(s, 'without a column');
    eq(gridOf(s.doc).width, 1);

    const { authority, people: [a, b], settle } = together(TABLE, 2);
    a.session.selectText('c');
    a.session.run('addRow', 1);
    b.session.selectText('b');
    b.session.run('addColumn', 1);
    settle();
    good(a.session, 'a:');
    good(b.session, 'b:');
    check(a.session.doc.equals(authority.doc) && b.session.doc.equals(authority.doc), 'all have it');
    eq([gridOf(authority.doc).height, gridOf(authority.doc).width], [3, 2], 'the first to come is made');
    b.session.selectText('b');
    b.session.run('addColumn', 1);
    settle();
    a.session.undo();
    good(a.session, 'the row has a cell by another now');
    settle();
    good(b.session, 'b, after a undid:');
});

// ── At random ──────────────────────────────────────────────────

function random(seed) {
    return () => {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        return seed / 0x7fffffff;
    };
}

const START = '# Title\n\nSome *words* here.\n\n- a\n  - b\n- c\n\n> quoted\n\n| a | b |\n| --- | --- |\n| c | d |\n\n1. x\n2. y\n\nlast line';
const DEEDS = [
    ['insertText', 'k'], ['insertText', 'two words'], ['enter'], ['enter'], ['deleteBackward'], ['deleteBackward'], ['deleteForward'], ['deleteWordBackward'],
    ['deleteSelection'], ['strong'], ['em'], ['sup'], ['heading', 2], ['paragraph'], ['bullets'], ['numbers'], ['tasks'], ['indent'], ['outdent'], ['quote'],
    ['rule'], ['math', 'x'], ['note', 'n'], ['table', 2, 2], ['addRow', 1], ['addColumn', -1], ['deleteRows'], ['deleteColumns'], ['mergeCells'], ['splitCell'],
    ['moveUp'], ['moveDown'], ['link', 'https://a.b'], ['insert', { markdown: 'p\n\n- q\n- r\n\ns' }], ['codeBlock', 'js'], ['pageBreak'], ['toggleTask'], ['lineBreak'],
    ['comment', 'c'], ['undo'], ['redo'], ['align', 'right'], ['nextCell', 1], ['selectParent'],
];

function deed(s, rnd) {
    const lines = textblocks(s.doc), pick = () => {
        if (!lines.length) return 0;
        const l = lines[Math.floor(rnd() * lines.length)];
        return l.pos + 1 + Math.floor(rnd() * (l.node.inside + 1));
    };
    if (lines.length && rnd() < 0.7) {
        const a = pick();
        s.select(a, rnd() < 0.5 ? a : pick());
    }
    const cells = [];
    if (rnd() < 0.15) s.doc.walk((n, pos) => { if (n.type === 'table') cells.push(Grid.of(n).cells.map((c) => pos + 1 + c.pos)); return NODES[n.type].holds !== 'inline'; });
    if (cells.length) s.selectCells(cells[0][Math.floor(rnd() * cells[0].length)], cells[0][Math.floor(rnd() * cells[0].length)]);
    const d = DEEDS[Math.floor(rnd() * DEEDS.length)], where = JSON.stringify(s.selection), wrong = s.check();
    // Asked twice: the same question of the same document has one answer.
    check(!wrong, `before ${d}, selected ${where}: ${wrong}, then ${s.check()}\n${JSON.stringify(s.json())}`);
    try { s.run(...d); } catch (e) { throw new Error(`${d} with ${where}: ${e.stack || e}\n${JSON.stringify(s.json())}`); }
    return [...d, where];
}

for (const tracking of [false, true]) {
    test(`random edits${tracking ? ', tracked' : ''}`, () => {
        for (let seed = 1; seed <= tier(15, 60); seed++) {
            const rnd = random(seed), s = open(START, { tracking }), before = s.doc, log = [];
            for (let i = 0; i < 60; i++) {
                let d;
                try { d = deed(s, rnd); } catch (e) { throw new Error(`seed ${seed}, after ${JSON.stringify(log.slice(-3))}: ${e.stack || e}`); }
                log.push(d);
                good(s, `seed ${seed}, ${JSON.stringify(log.slice(-3))}:`);
            }
            const after = s.doc, ahead = s.undone.length;
            while (s.canUndo) s.undo();
            check(s.doc.equals(before), `seed ${seed}: undone to the start`);
            while (s.undone.length > ahead) s.redo();
            check(s.doc.equals(after), `seed ${seed}: done again`);
            if (!tracking) {
                const html = openDocument({ html: toHTML(after) });
                good(html, `seed ${seed}, from HTML:`);
            }
        }
    });
}

test('random edits by three at once', () => {
    for (let seed = 1; seed <= tier(10, 40); seed++) {
        const rnd = random(seed * 77), { authority, people, talk, settle } = together(START, 3);
        for (let i = 0; i < 40; i++) {
            const p = people[Math.floor(rnd() * 3)];
            deed(p.session, rnd);
            if (rnd() < 0.4) talk(people[Math.floor(rnd() * 3)]);
            good(p.session, `seed ${seed}:`);
        }
        settle();
        for (const p of people) {
            check(p.session.doc.equals(authority.doc), `seed ${seed}: ${p.client.id} has another document`);
            good(p.session, `seed ${seed}:`);
        }
    }
});

test('changes of a document from nothing', () => {
    const s = openDocument();
    eq(s.json(), { type: 'doc', children: [{ type: 'paragraph' }] });
    s.select(Selection.text(1));
    check(!s.run('deleteBackward'), 'nothing to delete');
    check(!s.run('undo'), 'nothing to undo');
    eq(listChanges(s.doc), []);
    good(s);
});

test('a formula and the bracket or comma after it stay on one line, and come back the same', () => {
    const html = '<p>those who catch it (<span data-latex="S"></span>), and <span data-latex="I"></span> <b>more</b></p>', doc = fromHTML(html), out = toHTML(doc);
    eq(out.match(/<span style="white-space: nowrap">/g).length, 1); check(/catch it <span style="white-space: nowrap">\(<span .*<\/math><\/span>\),<\/span> and /.test(out), out);
    eq(JSON.stringify(fromHTML(out)), JSON.stringify(doc));
});

done('prose model');
