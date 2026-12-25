// The app: pages, what comes up around the text, files there and back, the PDF.
import { check, eq, near, test, done, frames, waitFor, shot, text } from '/lib/kit/test.js';
import { Speller, SpellStore } from '/lib/spell/index.js';
import { node, paragraph } from '/lib/prose/index.js';
import { app, started } from '/app/main.js';
import { CHART } from '/app/figures.js';
import { printPDF } from '/app/print.js';
import { citeDialog, referDialog, takeWorks } from '/app/works.js';

const fs = require('fs'), path = require('path');
const root = path.join(require('os').tmpdir(), 'bro-write-test-' + Date.now());
fs.mkdirSync(root, { recursive: true });
const settle = (promise, what) => { let state = 0, error = null, value; promise.then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitFor(() => state, what); if (error) throw error; return value; };
const saved = app.prefs.snapshot();
const { ed, pages } = app, { session } = ed;

/** Frames for what is drawn, and all pages laid. */
const laid = () => {
    frames(2);
    pages.settle();
    frames(1);
};
const open = (what, settings = {}) => {
    app.clean = true;
    app.newDocument();
    app.setSettings(settings);
    session.load(typeof what === 'string' ? { markdown: what } : what);
    app.clean = true;
    laid();
};
const good = (what = '') => { const wrong = ed.check(); check(!wrong, `${what}: ${wrong}`); };
const $ = (s) => document.querySelector(s);
const LONG = Array.from({ length: 24 }, (_, i) => `Paragraph ${i + 1}. ${'Words that fill a line and go on to the next one. '.repeat(9)}`).join('\n\n');

/** No line of text lies on the edge of a page or between two. */
function onPaper() {
    const top = app.paper.getBoundingClientRect().top, { size } = pages, step = size.height + 22;
    for (const { pos, text: words } of session.lines()) {
        for (let i = 0; i < words.length; i += 40) {
            const r = ed.view.rangeOf(pos + i, pos + i + 1).getClientRects()[0], y = r.top - top, at = y - Math.floor(y / step) * step;
            check(at >= size.top - 2 && at + r.height <= size.height - size.bottom + 3, `"${words.slice(0, 14)}" at ${i} is ${at} down page ${Math.floor(y / step) + 1}`);
            eq(pages.pageOf(pos + i), Math.floor(y / step) + 1, `the page of "${words.slice(0, 14)}" at ${i}`);
        }
    }
}

const SMITH = { id: 'smith2020', type: 'book', title: 'On Pages', author: [{ family: 'Smith', given: 'Ann' }], issued: { 'date-parts': [[2020]] }, publisher: 'Press' };
const PLAIN = 'Words that fill a line and go on to the next one. ';

/** A small book with one of each: listings, numbers, references, a citation, a drawn figure. */
const BOOK = () => node('doc', null,
    node('listing', { kind: 'contents' }),
    node('heading', { level: 1, id: 'one' }, 'One'),
    paragraph('See ', node('ref', { to: 'sales' }), ' on ', node('ref', { to: 'two', show: 'page' }), ' as ', node('cite', { items: [{ id: 'smith2020', at: '12' }] }), ' says.', node('entry', { term: 'paper', sub: 'size' })),
    node('figure', { source: CHART, id: 'sales' }, 'What was sold'),
    node('heading', { level: 2 }, 'Part'),
    node('formula', { latex: 'a^2', id: 'square' }),
    paragraph('By ', node('ref', { to: 'square' }), ' and ', node('ref', { to: 'numbers' }), '.'),
    node('table', { caption: 'Some numbers', id: 'numbers' }, node('row', null, node('cell', { header: true }, paragraph('a')), node('cell', { header: true }, paragraph('b'))), node('row', null, node('cell', null, paragraph('1')), node('cell', null, paragraph('2')))),
    node('heading', { level: 1, id: 'two' }, 'Two'),
    paragraph('The end.', node('entry', { term: 'paper' })),
    node('listing', { kind: 'index' }),
    node('listing', { kind: 'sources' }));
const LOOKS = () => ({ ...app.settings.looks, 'Heading 1': { ...app.settings.looks['Heading 1'], page: true } });
const openBook = () => {
    open(BOOK(), { title: 'A book', author: 'Ann Smith', numbers: true, references: [SMITH] });
    app.setSettings({ looks: LOOKS() });
    app.clean = true;
    laid();
};
const refs = (doc) => { const out = []; doc.walk((n) => { if (n.type === 'ref') out.push(`${n.attrs.to} ${n.attrs.show}`); return true; }); return out; };
const first = (type) => { let at = null; session.doc.walk((n, pos) => { if (at === null && n.type === type) at = pos; return true; }); return at; };

settle(started, 'the start');

try {
    test('pages', () => {
        open(LONG);
        check(pages.pages.length >= 3, `${pages.pages.length} pages`);
        onPaper();
        good('laid out');
        eq(document.querySelectorAll('#sheets .sheet').length, pages.pages.length);
        eq($('#sheets .sheet:nth-child(2) .foot').textContent, '2');
        session.select(session.lines()[2].pos);
        ed.focus();
        for (const c of 'Some more words at the start of this one. ') textInput(c);
        laid();
        onPaper();
        good('typed');
        shot('pages');
    });

    test('a heading stays with its text, and a page break ends a page', () => {
        open(LONG);
        const second = pages.pages[1].from, at = session.lines().findLast((l) => l.pos <= second);
        session.select(at.pos);
        session.run('enter');
        session.select(session.lines().find((l) => !l.text).pos);
        session.run('heading', 2);
        session.run('insertText', 'Heading');
        laid();
        const h = session.lines().find((l) => l.text === 'Heading'), next = session.lines().find((l) => l.pos > h.pos);
        eq(pages.pageOf(h.pos), pages.pageOf(next.pos), 'on one page');
        open('one\n\ntwo');
        session.select(session.lines()[1].pos);
        session.run('pageBreak');
        laid();
        eq([pages.pages.length, pages.pageOf(session.lines()[1].pos)], [2, 2]);
        good();
    });

    test('footnotes at the foot of their page', () => {
        open(LONG);
        session.select(session.lines()[0].pos + 9);
        session.run('note', 'Said at the foot.');
        laid();
        eq($('#sheets .sheet .notes').textContent, '1Said at the foot.');
        check($('.float textarea'), 'its words can be written');
        onPaper();
    });

    test('paper and styles', () => {
        open(LONG);
        const n = pages.pages.length;
        app.setSettings({ page: { ...app.settings.page, size: 'A5' }, header: 'Left | {page} of {pages}' });
        laid();
        check(pages.pages.length > n, 'smaller paper, more pages');
        eq([...$('#sheets .sheet .head').children].map((s) => s.textContent), ['Left', `1 of ${pages.pages.length}`]);
        onPaper();
        session.select(session.lines()[0].pos);
        app.style('Title');
        frames(2);
        eq([session.block.node.attrs.style, text('#style-name')], ['Title', 'Title']);
        app.setSettings({ looks: { ...app.settings.looks, Title: { ...app.settings.looks.Title, size: 40 } } });
        frames(2);
        near(parseFloat(getComputedStyle(ed.host.firstElementChild).fontSize), 40 * 4 / 3, 0.1);
        app.style('Heading 1');
        eq([session.block.node.type, session.block.node.attrs.style], ['heading', null]);
    });

    test('only what the place needs', () => {
        open('a [link](https://a.b) here\n\n| x | y |\n| --- | --- |\n| 1 | 2 |');
        eq(document.querySelectorAll('.float').length, 0);
        session.select(session.lines()[0].pos + 4);
        frames(1);
        eq($('.float input').value, 'https://a.b');
        session.select(session.lines()[1].pos);
        frames(1);
        check($('.float[aria-label="Table"]') && document.querySelectorAll('.float').length === 1, 'the table bar alone');
        check($('#outline').hidden && $('#styles').hidden, 'no panels');
        session.select(session.lines()[0].pos);
        frames(1);
        eq(document.querySelectorAll('.float').length, 0);
        session.selectText('here');
        app.context.editLink();
        const field = $('.float input');
        eq(document.activeElement, field);
        field.value = 'c.de';
        keyDown('Enter');
        frames(1);
        eq(session.activeMarks.link?.href, 'https://c.de');
    });

    test('comments and changes beside the text', () => {
        open('one two three');
        session.selectText('two');
        app.margin.add();
        const field = $('.card textarea');
        eq(document.activeElement, field);
        field.value = 'Why?';
        keyDown('Enter');
        frames(2);
        eq(Object.values(session.comments).map((c) => c.text), ['Why?']);
        check($('.card .says').textContent === 'Why?');
        session.setTracking(true);
        session.selectText('three');
        session.type('4');
        frames(2);
        check($('.card[data-change]'), 'the change has a card');
        shot('review');
        session.setTracking(false);
    });

    test('files', () => {
        const source = '# Title\n\nSome **bold** text, $x^2$ and a note[^1].\n\n1. one\n2. two\n\n- [x] done\n- [ ] open\n\n> quoted\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n```\ncode\n```\n\n$$\n\\frac{a}{b}\n$$\n\n[^1]: The note.\n';
        open(source);
        session.selectText('Some');
        session.run('comment', 'Which?');
        app.setSettings({ title: 'A test', header: 'Head', page: { ...app.settings.page, landscape: true } });
        const { doc } = session, file = (name) => path.join(root, name);
        check(settle(app.saveTo(file('a.html')), 'saving'), text('#st-note'));
        check(app.clean, 'clean once saved');
        app.newDocument();
        check(settle(app.openFile(file('a.html')), 'opening'), text('#st-note'));
        check(session.doc.equals(doc), `HTML keeps all: ${JSON.stringify(session.json())}`);
        eq([app.settings.title, app.settings.header, app.settings.page.landscape, Object.values(session.comments)[0].text], ['A test', 'Head', true, 'Which?']);

        check(settle(app.saveTo(file('a.docx')), 'saving'), text('#st-note'));
        eq(text('#st-note'), 'Saved');
        settle(app.openFile(file('a.docx')), 'opening');
        laid();
        eq(Object.values(session.comments).map((c) => c.text), ['Which?']);
        eq(session.doc.children.map((c) => c.type), ['heading', 'paragraph', 'list', 'list', 'quote', 'table', 'code', 'formula']);
        eq(session.doc.children[3].children.map((i) => i.attrs.done), [true, false]);
        eq([app.settings.title, app.settings.header, app.settings.page.landscape, app.settings.page.size], ['A test', 'Head', true, 'A4']);
        good('from Word');

        open(source);
        settle(app.saveTo(file('a.md')), 'saving');
        eq(fs.readFileSync(file('a.md'), 'utf8'), source);
        check(!settle(app.openFile(file('nothing.docx')), 'opening'), 'a file that is not there');
        check(session.text().startsWith('Title'), 'leaves what is open');
    });

    test('a PDF of the pages', () => {
        open(`# Title\n\n${LONG}\n\n\`\`\`\nlet code;\n\`\`\``);
        const pdf = bro.pdf.open(printPDF(app));
        eq(pdf.pageCount, pages.pages.length);
        const said = Array.from({ length: pdf.pageCount }, (_, i) => pdf.page(i + 1).text());
        eq(said.findIndex((t) => t.includes('Paragraph 1.')), 0);
        // Each paragraph begins in the file on the page it begins on here.
        const words = session.lines().filter((l) => l.text.startsWith('Paragraph'));
        for (const l of words) check(said[pages.pageOf(l.pos) - 1].includes(l.text.slice(0, 12)), `${l.text.slice(0, 12)} on page ${pages.pageOf(l.pos)}`);
        check(said.at(-1).includes('let code;'), 'code is text');
        check(!$('#print'), 'nothing is left');
    });

    test('what a book says', () => {
        openBook();
        eq([...document.querySelectorAll('#text h1, #text h2')].map((e) => e.dataset.number.trim()), ['1', '1.1', '2']);
        eq([...document.querySelectorAll('#text .prose-ref')].map((e) => e.textContent), ['Figure 1', `page ${pages.pageOf(app.book().ids.get('two').pos)}`, '(1)', 'Table 1']);
        eq($('#text .prose-cite').textContent, '(Smith, 2020, p. 12)');
        eq([...document.querySelectorAll('#text [data-listing="contents"] .line')].map((l) => l.firstElementChild.textContent.replace('\u2002', ' ')), ['1 One', '1.1 Part', '2 Two']);
        check($('#text [data-listing="index"]').textContent.includes('paper'), 'the index');
        check($('#text [data-listing="sources"]').textContent.includes('On Pages'), 'the works');
        check($('#text .prose-drawn svg'), 'the chart is drawn');
        // A chapter begins a page: the contents, One, Two.
        eq([pages.pageOf(app.book().ids.get('one').pos), pages.pageOf(app.book().ids.get('two').pos)], [2, 3]);
        app.setSettings({ header: '{chapter}' });
        laid();
        eq([...document.querySelectorAll('#sheets .sheet .head')].map((s) => s.textContent), ['', 'One', 'Two']);
        // Another heading before it, and all that follows says so.
        session.dispatch(session.tr.insert(first('heading'), node('heading', { level: 1 }, 'Zero')));
        laid();
        eq($('#text .prose-ref').textContent, 'Figure 1');
        check([...document.querySelectorAll('#text h1')].at(-1).dataset.number.trim() === '3', 'numbers follow');
        good('said');
        shot('book');
    });

    test('references and citations are put in by their dialogs', () => {
        openBook();
        session.select(session.lines().find((l) => l.text.startsWith('The end')).pos);
        const search = (promise, words) => {
            const field = $('#dialog input');
            field.value = words;
            field.dispatchEvent(new Event('input'));
            eq(document.querySelectorAll('#dialog .item').length, 1, words);
            keyDown('Enter');
            settle(promise, 'the dialog');
        };
        search(referDialog(app), 'sold');
        eq(session.doc.children.at(-3).children[0].attrs, { to: 'sales', show: 'number' });
        search(citeDialog(app), 'smith');
        eq(session.doc.children.at(-3).children[1].attrs.items, [{ id: 'smith2020' }]);
        session.selectNode(first('cite'));
        frames(1);
        const page = $('.float input[aria-label="Page"]');
        eq(page.value, '12');
        page.value = '14';
        page.dispatchEvent(new Event('input'));
        laid();
        eq($('#text .prose-cite').textContent, '(Smith, 2020, p. 14)');
        session.selectNode(first('ref'));
        frames(1);
        [...document.querySelectorAll('.float button')].find((b) => b.textContent === 'Name').click();
        laid();
        eq($('#text .prose-ref').textContent, 'What was sold');
        eq(takeWorks(app, '@article{lee, author = {Lee, Bo}, title = {Lines}, year = 2021, journal = {Type}}'), 1);
        eq(app.settings.references.map((r) => r.id), ['smith2020', 'lee']);
        good('put in');
    });

    test('a book in files', () => {
        openBook();
        const { doc } = session, file = (name) => path.join(root, name), numbers = (d) => refs(d).join(', ');
        check(settle(app.saveTo(file('b.html')), 'saving'), text('#st-note'));
        check(fs.readFileSync(file('b.html'), 'utf8').includes('Figure 1'), 'a browser is told the numbers');
        app.clean = true;
        settle(app.openFile(file('b.html')), 'opening');
        check(session.doc.equals(doc), `HTML keeps all: ${JSON.stringify(session.json())}`);
        laid();

        check(settle(app.saveTo(file('b.docx')), 'saving'), text('#st-note'));
        settle(app.openFile(file('b.docx')), 'opening');
        laid();
        eq(session.doc.children.map((c) => c.type), doc.children.map((c) => c.type));
        eq(numbers(session.doc), numbers(doc));
        eq([app.settings.numbers, app.settings.author, app.settings.citeStyle, app.settings.references.map((r) => r.title)], [true, 'Ann Smith', 'apa', ['On Pages']]);
        eq(session.doc.children.filter((c) => c.type === 'listing').map((c) => [c.attrs.kind, c.attrs.title]), [['contents', null], ['index', null], ['sources', null]]);
        eq([session.doc.children[1].textContent, session.doc.children[3].textContent, session.doc.children[7].attrs.caption], ['One', 'What was sold', 'Some numbers']);
        check(app.settings.looks['Heading 1'].page, 'chapters begin a page');
        eq($('#text .prose-cite').textContent, '(Smith, 2020, p. 12)');
        good('from Word');

        openBook();
        const { writeFile } = settle(import('/app/files.js'), 'files.js');
        settle(writeFile(file('b.epub'), { doc: session.doc, settings: app.settings, comments: {} }), 'the EPUB');
        const read = bro.doc.read(file('b.epub'));
        eq(read.properties.title, 'A book');
        eq(read.blocks.filter((b) => b.type === 'heading').map((b) => b.runs.map((r) => r.text).join('').replace('\u2002', ' ')), ['1 One', '1.1 Part', '2 Two']);
    });

    test('tracked changes and comments in a Word file', () => {
        open('one two three\n\nfour');
        session.selectText('two');
        session.run('comment', 'Why?');
        session.setTracking(true);
        session.selectText('three');
        session.type('3');
        session.select(session.lines()[1].pos + 2);
        session.run('enter');
        session.setTracking(false);
        const file = path.join(root, 'c.docx'), was = session.changes().map((c) => [c.kind, c.author, c.text]);
        check(was.length >= 3, `${was.length} changes`);
        settle(app.saveTo(file), 'saving');
        settle(app.openFile(file), 'opening');
        eq(session.changes().map((c) => [c.kind, c.author, c.text]), was);
        eq(Object.values(session.comments).map((c) => c.text), ['Why?']);
        good('changes from Word');
    });

    test('two versions compared', () => {
        open('One line.\n\nAnother line here.\n\nThe last.');
        const file = path.join(root, 'before.html');
        settle(app.saveTo(file), 'saving');
        session.selectText('Another');
        session.type('A second');
        app.clean = true;
        check(settle(app.compareWith(file), 'comparing'), text('#st-note'));
        eq(session.changes().map((c) => c.kind).sort(), ['delete', 'insert']);
        session.run('rejectAll');
        eq(session.text(), 'One line.\nAnother line here.\nThe last.');
        app.clean = true;
        check(!settle(app.compareWith(file), 'comparing'), 'nothing is other');
    });

    test('a book as an archive PDF', () => {
        openBook();
        const bytes = printPDF(app), { valid, problems } = bro.pdf.validate(bytes, { as: ['PDF/A-2a', 'PDF/UA-1'] }), pdf = bro.pdf.open(bytes);
        check(valid, JSON.stringify(problems).slice(0, 600));
        eq(pdf.pageCount, pages.pages.length);
        eq(pdf.outline.map((o) => [o.title.replace('\u2002', ' '), o.page]), [['1 One', 2], ['1.1 Part', 2], ['2 Two', 3]]);
        check(/Figure 1/.test(pdf.page(2).text()) && /\(Smith, 2020, p\. 12\)/.test(pdf.page(2).text()), pdf.page(2).text());
        check(/2 Two[\s.]*3/.test(pdf.page(1).text().replace('\u2002', ' ')), `the contents: ${pdf.page(1).text()}`);
    });

    test('three hundred pages', () => {
        const chapters = Array.from({ length: 40 }, (_, c) => [node('heading', { level: 1 }, `Chapter ${c + 1}`), ...Array.from({ length: 57 }, (_p, i) => paragraph(`${c + 1}.${i + 1} ${PLAIN.repeat(5 + ((c + i) % 7))}`))]);
        const began = performance.now();
        open(node('doc', null, node('listing', { kind: 'contents' }), ...chapters.flat()), { numbers: true });
        const opened = performance.now() - began, n = pages.pages.length;
        check(n >= 250, `${n} pages`);
        // In the middle of it.
        session.select(session.lines()[1000].pos + 3);
        ed.focus();
        const typing = [];
        for (const c of 'typed ') {
            const at = performance.now();
            textInput(c);
            pages.settle();
            typing.push(performance.now() - at);
        }
        const slowest = Math.max(...typing);
        console.log(`${n} pages: opened in ${opened.toFixed(0)} ms, a letter in ${Math.min(...typing).toFixed(1)} to ${slowest.toFixed(1)} ms`);
        check(slowest < 400, `a letter took ${slowest} ms`);
        laid();
        const pdf = bro.pdf.open(printPDF(app));
        eq(pdf.pageCount, pages.pages.length);
        eq(pdf.outline.map((o) => o.page), app.book().chapters.map((c) => pages.pageOf(c.pos)));
    });

    test('spelling', () => {
        const { spelling } = app, was = [spelling.speller, spelling.store];
        spelling.turn(false);
        spelling.speller = new Speller();
        spelling.store = new SpellStore(spelling.speller, path.join(root, 'spelling'));
        spelling.turn(true);
        fs.writeFileSync(path.join(root, 'xx.aff'), 'SET UTF-8\n');
        fs.writeFileSync(path.join(root, 'xx.dic'), '3\none\nword\nhere\n');
        settle(spelling.open(path.join(root, 'xx.dic')), 'the dictionary');
        open('one wrod here Brannock');
        const wrong = () => session.decorations('spelling').map((r) => r.word).join(' '), rows = () => [...document.querySelectorAll('#menu .row > :first-child')].map((r) => r.textContent);
        waitFor(() => wrong() === 'wrod Brannock', 'two are marked');
        const r = ed.view.rangeOf(session.lines()[0].pos + 5, session.lines()[0].pos + 6).getBoundingClientRect();
        ed.host.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 2, clientY: r.top + r.height / 2 }));
        eq(rows(), ['word', '"wrod" is right']);
        shot('spelling');
        document.querySelector('#menu .row').click();
        eq(session.text(), 'one word here Brannock');
        waitFor(() => wrong() === 'Brannock', 'one is left');
        ed.focus();
        keyDown('F7');
        eq(rows().at(-1), '"Brannock" is right');
        [...document.querySelectorAll('#menu .row')].at(-1).click();
        waitFor(() => wrong() === '', 'none');
        fs.writeFileSync(path.join(root, 'mine.txt'), 'Some words of mine.');
        settle(spelling.learn([path.join(root, 'mine.txt')]), 'learning');
        check(spelling.speller.check('mine'), 'learnt');
        spelling.turn(false);
        [spelling.speller, spelling.store] = was;
    });

    test('finding', () => {
        open('one two one');
        app.findBar.open(true);
        $('#find-text').value = 'one';
        $('#find-text').dispatchEvent(new Event('input'));
        eq(text('#find-count'), '1 of 2');
        $('#replace-text').value = 'three';
        $('#replace-all').click();
        eq(session.text(), 'three two three');
        app.findBar.close();
        check($('#find').hidden);
    });
} finally {
    app.clean = true;
    app.prefs.restore(saved);
    fs.rmSync(root, { recursive: true, force: true });
}

done('write');
