// The app: the mouse and keys on a slide, writing, faults and their remedies,
// presenting in two windows, files there and back, the PDF, the examples.
import { check, clickOn, eq, near, test, done, frames, waitFor, press, shot, text, typeInto } from '/lib/kit/test.js';
import { boundsOf, checkDeck, placed, stepsOf, textOf, words } from '/lib/deck/index.js';
import { app, started } from '/app/main.js';
import { docOf, fromOffice, toOffice } from '/app/office.js';
import { printPDF } from '/app/print.js';
import sky from '/app/examples/sky.js';
import tuning from '/app/examples/tuning.js';

const fs = require('fs'), path = require('path');
const root = path.join(require('os').tmpdir(), 'bro-slides-test-' + Date.now());
fs.mkdirSync(root, { recursive: true });
const settle = (promise, what) => { let state = 0, error = null, value; promise.then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitFor(() => state, what); if (error) throw error; return value; };
const saved = app.prefs.snapshot(), { stage } = app;
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];

const fresh = (layout = 'Blank') => {
    app.clean = true;
    app.newDeck();
    app.addSlide(layout);
    app.clean = true;
    frames(3);
};
const box = (x = 200, y = 200, w = 200, h = 100, more = {}) => app.insert('shape', { shape: 'rect', fill: 'soft', x, y, w, h, ...more });
const itemOf = (id) => app.slide.items.find((i) => i.id === id);
/** A point of the slide in the window. */
const at = (x, y) => { const r = stage.rectOf({ x, y, w: 0, h: 0 }); return [r.left, r.top]; };
const drag = (from, to) => {
    const [x, y] = at(...from), [u, v] = at(...to);
    mouseMove(x, y);
    mouseDown(x, y);
    mouseMove((x + u) / 2, (y + v) / 2);
    mouseMove(u, v);
    mouseUp(u, v);
    flush();
};
const known = () => waitFor(() => app.deck.slides.every((s) => app.faults.has(s)), 'all slides are looked at', 30000);
const pickMenu = (says) => {
    const row = $$('#menu .row').find((r) => r.firstChild.textContent === says);
    check(row, `no "${says}" among ${$$('#menu .row').map((r) => r.firstChild.textContent)}`);
    row.click();
    flush();
};
const good = (what = '') => { const wrong = checkDeck(app.deck); check(!wrong, `${what}: ${wrong}`); };

settle(started, 'the start');
app.prefs.set({ master: 'Paper' });

try {
    test('a deck begins by typing: a click or a letter writes in an empty place, which says what it is for', () => {
        const keys = (string) => { for (const c of string) { keyDown(c); textInput(c); keyUp(c); } frames(2); };
        app.clean = true;
        app.newDeck();
        frames(3);
        eq($$('#stage .hint').map((x) => x.textContent), ['Title', 'Who, where and when']);
        eq($$('#rail .hint').length, 0, 'only where it is written');
        keys('Our garden');
        eq(textOf(app.slide.items[0]), 'Our garden');
        const [x, y] = at(200, 430);
        mouseMove(x, y);
        mouseDown(x, y);
        mouseUp(x, y);
        flush();
        keys('2027');
        eq(textOf(app.slide.items[1]), '2027');
        const title = stage.rectOf(boundsOf(stage.placedOf('title'))), bar = app.context.bar.getBoundingClientRect();
        check(!app.context.bar.hidden && bar.top >= title.bottom, 'the bar does not lie on the title');
        stage.endEdit();
        app.pick([]);
        eq($$('#stage .hint').length, 0);
    });

    test('slides: new, copied, moved, deleted, and back', () => {
        fresh();
        eq($$('.thumb').length, 2);
        app.doubleSlide();
        eq([app.index, $$('.thumb').length, text('#st-slide')], [2, 3, 'Slide 3 of 3']);
        const ids = app.deck.slides.map((s) => s.id);
        app.moveSlide(ids[2], 0);
        eq(app.deck.slides.map((s) => s.id), [ids[2], ids[0], ids[1]]);
        app.dropSlide();
        eq([app.deck.slides.map((s) => s.id), app.at], [[ids[0], ids[1]], ids[0]]);
        app.undo();
        eq([app.deck.slides.length, app.at], [3, ids[2]]);
        app.undo();
        eq(app.deck.slides.map((s) => s.id), ids);
        app.redo();
        eq(app.deck.slides[0].id, ids[2]);
        good();
    });

    test('a thing is moved, made larger and turned with the mouse', () => {
        fresh();
        const id = box(200, 200);
        app.pick([]);
        drag([300, 250], [437, 391]);
        near(itemOf(id).x, 337, 2);
        near(itemOf(id).y, 341, 2);
        eq(app.picked, [id]);
        drag([437, 391], [403, 391]);
        near(itemOf(id).x, 303, 2);
        const was = itemOf(id);
        drag([was.x + 200, was.y + 100], [was.x + 250, was.y + 130]);
        near(itemOf(id).w, 250, 2);
        near(itemOf(id).h, 130, 2);
        eq([itemOf(id).x, itemOf(id).y], [was.x, was.y], 'the other corner stays');
        const { x, y, w, h } = itemOf(id);
        drag([x + w / 2, y + h + 24 / stage.k], [x + w / 2 - 200, y + h / 2]);
        eq(itemOf(id).rotate, 90);
        app.undo(); app.undo(); app.undo(); app.undo();
        eq([itemOf(id).x, itemOf(id).w], [200, 200]);
    });

    test('edges snap to what is there', () => {
        fresh();
        box(700, 120, 200, 100);
        const id = box(200, 400, 160, 100);
        drag([280, 450], [280 + 503, 460]);
        eq(itemOf(id).x, 700, 'to the left edge of the other');
    });

    test('a layout\'s text keeps its place until it is moved', () => {
        fresh('Title and text');
        app.pick(['title']);
        check(!('x' in itemOf('title')));
        press('ArrowDown');
        eq(itemOf('title').y, 45);
        press('ArrowDown');
        eq(itemOf('title').y, 46);
        app.undo();
        check(!('x' in itemOf('title')), 'steps of the arrows are one');
        app.pick(['title']);
        press('ArrowDown');
        app.context.arrangeMenu(100, 100);
        pickMenu('Where the layout has it');
        check(!('x' in itemOf('title')));
    });

    test('writing on the slide', () => {
        fresh('Title and text');
        stage.edit('title');
        for (const c of 'Hello there') textInput(c);
        flush();
        eq(textOf(itemOf('title')), 'Hello there');
        check(stage.editing, 'it goes on');
        press('Escape');
        check(!stage.editing && app.picked[0] === 'title');
        eq(stage.itemEl('title').textContent, 'Hello there');
        app.undo();
        eq(textOf(itemOf('title')), '', 'what was written at once is undone at once');
        const n = app.slide.items.length;
        stage.write(300, 300);
        eq(app.slide.items.length, n + 1);
        press('Escape');
        eq(app.slide.items.length, n, 'a text without words goes');
        shot('writing');
    });

    test('Tab goes from the title to the text, and through a table that is put in', () => {
        fresh('Title and text');
        press('w');
        textInput('What we need');
        press('Tab');
        textInput('A cake stall');
        eq(app.slide.items.map((i) => textOf(i).trim()), ['What we need', 'A cake stall']);
        press('Tab');
        check(stage.editing, 'the last text is not left');
        fresh('Object');
        clickOn('#insert');
        clickOn('#menu .grid i[data-x="3"][data-y="2"]');
        frames(2);
        ['Stall', 'From', 'Who', 'Cakes', '10:00', 'Anna'].forEach((word, i) => {
            if (i) press('Tab');
            textInput(word);
        });
        const table = () => app.item.doc.children[0], said = (n) => n.text || (n.children || []).map(said).join('');
        eq(table().children.map((r) => r.children.map(said)), [['Stall', 'From', 'Who'], ['Cakes', '10:00', 'Anna']]);
        check(app.item.role, 'in the place the layout has for it');
        clickOn($$('.float button').find((b) => b.textContent === 'Table'));
        pickMenu('Row below');
        eq(table().children.length, 3);
        press('Escape');
        fresh('Title only');
        const id = app.insertTable(3, 3), { h } = itemOf(id);
        stage.edit(id);
        clickOn($$('.float button').find((b) => b.textContent === 'Table'));
        pickMenu('Row below');
        check(itemOf(id).h > h + 30, 'its box goes with its rows');
        press('Escape');
        known();
        eq(app.faults.get(app.slide).filter((f) => f.id === id).map((f) => f.what), []);
        shot('table');
    });

    test('a click in a picked text writes in it, one beside lets go', () => {
        fresh('Title and text');
        const [x, y] = at(300, 100);
        click(x, y);
        flush();
        eq(app.picked, ['title']);
        click(x, y);
        flush();
        check(stage.editing?.id === 'title');
        click(...at(640, 700));
        flush();
        check(!stage.editing && !app.picked.length);
    });

    test('a second click in a text that is written in stays in it, also beside its words', () => {
        app.newDeck();
        frames(3);
        const [x, y] = at(640, 260);
        mouseMove(x, y);
        for (let i = 0; i < 2; i++) { mouseDown(x, y); mouseUp(x, y); }
        frames(2);
        textInput('Bakery');
        flush();
        const left = at(90, 260);
        mouseDown(...left);
        mouseUp(...left);
        flush();
        textInput('Our ');
        flush();
        eq(textOf(app.slide.items[0]), 'Our Bakery');
        stage.endEdit();
    });

    test('what is put on a slide goes beside its words, and over them it is said', () => {
        fresh('Title and text');
        const text = app.slide.items.find((i) => i.role !== 'title').id;
        app.set({ doc: words('One\nTwo\nThree') }, null, false, [text]);
        const id = app.insert('figure', { data: 'a,b\n1,2\n2,5\n3,4', spec: { x: 'a', y: 'b', mark: 'line' } }, 640, 400);
        check(app.item.x > 300 && app.item.w >= 560, 'at the right of the short lines, large: ' + JSON.stringify([app.item.x, app.item.y, app.item.w, app.item.h]));
        known();
        const over = () => app.faults.get(app.slide).filter((f) => f.id === id && f.fault === 'over').length;
        eq(over(), 0);
        app.set({ x: 60, y: 60 }, null, false, [id]);
        known();
        eq(over(), 1);
    });

    test('several at once: in line, copied, behind', () => {
        fresh();
        const a = box(100, 100), b = box(300, 300), c = box(700, 350, 100, 100);
        app.pick([a, b, c]);
        app.context.arrangeMenu(50, 50);
        pickMenu('Top edges');
        eq([a, b, c].map((i) => itemOf(i).y), [100, 100, 100]);
        app.context.arrangeMenu(50, 50);
        pickMenu('The same space across');
        eq(itemOf(b).x, 400);
        app.pick([a]);
        app.arrange(1, true);
        eq(app.slide.items.map((i) => i.id), [b, c, a]);
        copy();
        paste(app.clip.string);
        flush();
        eq([app.slide.items.length, itemOf(app.picked[0]).x], [4, 124]);
        press('Delete');
        eq(app.slide.items.length, 3);
        good();
    });

    test('faults are said at the thing, with a remedy', () => {
        fresh('Title and text');
        app.changeSlide((s) => ({ ...s, items: s.items.map((i) => ({ ...i, doc: words(i.role === 'title' ? 'A title' : 'Small print'), ...(i.role === 'text' ? { look: { size: 11 } } : {}) })) }));
        known();
        const chip = $('.chip[data-fault="small"]');
        check(chip && /11 pt/.test(chip.textContent), 'small text is found');
        check(!$('.thumb.on .dot').hidden, 'and to be seen at the side');
        chip.click();
        flush();
        pickMenu('Make it 18 pt');
        known();
        check(!$('.chip'), 'put right');
        app.look({ size: 11 });
        known();
        $('.chip').click();
        pickMenu('It is meant so');
        known();
        eq([$('.chip'), itemOf('text').fine], [null, ['small']]);
    });

    test('charts and diagrams from their text', () => {
        fresh('Text and object');
        app.insert('figure', { data: 'a,b\n1,2\n2,5\n3,4', spec: { x: 'a', y: 'b', mark: 'line' } });
        const { id } = app.item;
        eq([itemOf(id).role, app.item.x], ['object', 570], 'it goes in the layout\'s place');
        app.context.source(app.item);
        const cell = (r, c) => $(`#source .k-cells tr:nth-child(${r + 1}) td:nth-child(${c + 1}) input`);
        typeInto(cell(2, 1), '50');
        waitFor(() => itemOf(id).data === 'a,b\n1,2\n2,50\n3,4', 'it is drawn as it is written');
        press('Enter');
        eq(document.activeElement, cell(3, 0), 'Enter begins the next row');
        cell(0, 1).focus();
        press('Backspace');
        eq(cell(0, 1).value, '');
        frames(30);
        textInput('sold');
        waitFor(() => itemOf(id).data.startsWith('a,sold'), 'the column has another name');
        eq(itemOf(id).spec.y, 'sold', 'and is still what goes up');
        check(stage.itemEl(id).querySelector('svg'));
        app.leave();
        check(!$('#source'));
        eq(app.past.length, 3, 'one change for all that was written');
        app.insert('diagram', { text: 'a -> b' });
        app.context.source(app.item);
        $('#source > textarea').value = 'a -> b\nb -> c: on';
        app.leave();
        check(stage.itemEl(app.picked[0]).textContent.includes('on'), 'closing takes what is there');
        good();
    });

    test('code: written in place, and its lines stepped through', () => {
        fresh('Object');
        const id = app.insert('code', { text: 'let a;\nlet b;', language: 'javascript', look: { size: 18 } });
        stage.edit(id);
        check($('.code-edit'), 'an editor over it');
        stage.editing.code.value = 'let a;\nlet b;\nlet c;';
        flush();
        eq(itemOf(id).text.split('\n').length, 3);
        stage.endEdit();
        check(!$('.code-edit'));
        eq(stage.itemEl(id).querySelectorAll('.code > div').length, 3);
        const asked = app.context.focusLines(itemOf(id)), field = $('#dialog [data-field="lines"]');
        field.value = '1; 9';
        $('#dialog button.main').click();
        check(/among its 3 lines/.test($('#dialog .says').textContent));
        field.value = '1; 2-3';
        $('#dialog button.main').click();
        settle(asked, 'the dialog');
        eq(stepsOf(app.slide).length, 2);
        eq(text('.step'), '1-2');
    });

    test('a layout is changed for all its slides', () => {
        fresh('Title and text');
        app.editLayout('Title and text');
        eq($$('#view .item').map((e) => e.dataset.id), ['title', 'text']);
        app.pick(['text']);
        app.set({ x: 200 });
        app.editLayout(null);
        eq(placed(app.deck, app.slide, itemOf('text')).x, 200);
        check(!('doc' in app.deck.layouts['Title and text'].items[1]), 'a layout has no words');
        good();
    });

    test('presenting: the speaker here, the slides in a window', () => {
        app.clean = true;
        app.load(sky());
        app.speaker.start(0, true);
        const win = app.speaker.window;
        flush();
        waitFor(() => win.capture()?.data.some((v, i) => i % 4 < 3 && v > 200), 'the slide is on the screen', 20000);
        eq([text('#sp-place'), text('#sp-ahead')], ['1 / 8', 'Next: Air scatters blue light about six times as strongly as red']);
        check(text('#sp-notes').startsWith('Ask first'));
        press('ArrowRight');
        press('ArrowRight');
        eq([app.speaker.at, text('#sp-ahead')], [{ slide: 2, step: 0 }, 'With the next click']);
        app.speaker.hear({ type: 'move', by: 1 });
        eq(app.speaker.at, { slide: 2, step: 1 });
        press('b');
        check(app.speaker.dark);
        press('ArrowRight');
        eq([app.speaker.dark, app.speaker.at.step], [false, 1], 'out of the black the slide comes back');
        press('5');
        press('Enter');
        eq(app.speaker.at, { slide: 4, step: 0 });
        check(/min left/.test(text('#sp-says')));
        shot('speaker');
        press('Escape');
        flush();
        check(!app.speaker.on && $('#speaker').hidden && win.closed);
        eq(app.index, 4, 'back at the slide that was shown');
    });

    test('files: a deck keeps all, PowerPoint and OpenDocument what they can', () => {
        for (const make of [sky, tuning]) {
            const deck = make(), file = path.join(root, 'a.deck');
            app.clean = true;
            app.load(deck);
            check(settle(app.saveTo(file), 'saving') && app.clean);
            check(settle(app.openFile(file), 'opening'));
            eq(app.deck, JSON.parse(JSON.stringify(deck)));
            for (const type of ['pptx', 'odp']) {
                const out = path.join(root, `a.${type}`);
                check(settle(app.saveTo(out), type), $('#st-note').textContent);
                app.clean = true;
                check(settle(app.openFile(out), `reading ${type}`), $('#st-note').textContent);
                eq(app.deck.slides.map((s) => textOf(s.items.find((i) => i.role === 'title'))), deck.slides.map((s) => textOf(s.items.find((i) => i.role === 'title'))), `${type}: titles`);
                eq(app.deck.slides.map((s) => s.notes), deck.slides.map((s) => s.notes), `${type}: notes`);
                good(type);
            }
        }
    });

    test('text as Office has it, and back', () => {
        const doc = docOf([{ runs: [{ text: 'a' }, { text: 'b', bold: true }] }, { text: 'one', bullet: true }, { text: 'in', bullet: true, level: 1 }, { text: 'two', bullet: true }, { text: 'n', bullet: 'number' }]);
        eq(doc.children.map((c) => c.type), ['paragraph', 'list', 'list']);
        eq([doc.children[1].children.length, doc.children[1].children[0].children[1].type], [2, 'list']);
        const deck = { ...app.deck, slides: [{ id: 'x', layout: 'Blank', notes: '', builds: [], items: [{ id: 't', kind: 'text', x: 96, y: 96, w: 480, h: 200, look: { size: 20 }, doc }] }] }, { slides, options } = toOffice(deck);
        eq(slides[0].items[0].text.map((p) => [p.bullet, p.level || 0]), [[false, 0], [true, 0], [true, 1], [true, 0], ['number', 0]]);
        const again = fromOffice(bro.slides.read(bro.slides.toBytes(slides, options))).deck.slides[0].items[0];
        eq([again.x, again.y, again.w, textOf(again)], [96, 96, 480, textOf(deck.slides[0].items[0])]);
        eq(again.doc.children.map((c) => c.type), ['paragraph', 'list', 'list']);
    });

    test('a PDF with a page for each slide', () => {
        const deck = sky(), pdf = bro.pdf.open(printPDF({ ...deck, slides: deck.slides.map((s, i) => (i === 1 ? { ...s, hidden: true } : s)) }));
        eq(pdf.pageCount, 7);
        check(/Why the sky is blue/.test(pdf.page(1).text()));
        check(/shorter still/.test(pdf.page(4).text()) && /ten times better/.test(pdf.page(4).text()), 'all builds are done');
        check(!$('#print'));
    });

    test('the examples have nothing wrong with them', () => {
        for (const make of [sky, tuning]) {
            app.clean = true;
            app.load(make());
            eq(checkDeck(app.deck), null);
            known();
            eq(app.deck.slides.flatMap((s, n) => app.faults.get(s).map((f) => `${n + 1} ${f.id} ${f.fault}: ${f.what}`)), [], app.deck.title);
            for (const s of app.deck.slides) for (const i of s.items) check(boundsOf(placed(app.deck, s, i)).w > 0);
            app.deck.slides.forEach((s, n) => {
                app.goTo(s.id);
                shot(`${make === sky ? 'sky' : 'tuning'}-${n + 1}`);
            });
        }
    });
} finally {
    app.speaker.end();
    app.clean = true;
    app.prefs.restore(saved);
    fs.rmSync(root, { recursive: true, force: true });
}
test('a title and a table from another program keep their look', () => {
    const cell = (text, more) => ({ text, ...more }), bytes = bro.slides.toBytes([{ title: { text: 'Small', size: 24, x: 1, y: 0.5, w: 8, h: 0.4 }, items: [{ x: 1, y: 1, w: 6, h: 1, widths: [4, 2], table: [[cell('Site', { color: '#ffffff', size: 24 }), cell('Mean', { color: '#ffffff', size: 24 })], [cell('Pier', { size: 24 }), cell('120', { size: 24, align: 'right', color: '#aa0000' })]] }] }]);
    const { deck } = fromOffice(bro.slides.read(bytes)), item = deck.slides[0].items.find((i) => i.doc?.children[0]?.type === 'table'), rows = item.doc.children[0].children, at = (y, x) => rows[y].children[x];
    const marks = (c) => Object.fromEntries((c.children[0].children[0].marks || []).map((m) => [m.type, m.attrs]));
    eq(item.look.size, 24); eq(marks(at(0, 0)).color.color.toLowerCase(), '#ffffff'); eq(marks(at(1, 1)).color.color.toLowerCase(), '#aa0000'); eq(at(1, 1).children[0].attrs.align, 'right');
    const title = deck.slides[0].items.find((i) => i.role === 'title'); eq(title.look.size, 24); near(title.h / title.w, 0.05, 0.005);
    const [a, b] = item.doc.children[0].attrs.widths; check(Math.abs(a - 2 * b) <= 2, `${a} and ${b}`);
});

done('slides');
