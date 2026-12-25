// The app: a PDF read, searched, marked, filled in, blacked out, its pages moved, and saved.
import { check, eq, near, test, done, frames, clickOn, press, shot, text, typeInto } from '/lib/kit/test.js';
import { app } from '/app/main.js';

const fs = require('fs'), path = require('path');
const root = path.join(require('os').tmpdir(), 'bro-pdf-test-' + Date.now());
fs.mkdirSync(root, { recursive: true });
const saved = app.prefs.snapshot(), at = (name) => path.join(root, name);
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];

function pdf(objects) {
    let out = '%PDF-1.7\n';
    const places = [];
    objects.forEach((o, i) => { places.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const start = out.length;
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${places.map((a) => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}`;
    return Uint8Array.from(`${out}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`, (c) => c.charCodeAt(0));
}
const words = ['First page of three', 'Second page, with a secret in it', 'Third page of three'];
const field = (rect, rest) => `<< /Type /Annot /Subtype /Widget /P 4 0 R /Rect [${rect}] ${rest} >>`;
const content = (s) => { const c = `BT /F1 18 Tf 1 0 0 1 50 340 Tm (${s}) Tj ET`; return `<< /Length ${c.length} >>\nstream\n${c}\nendstream`; };
fs.writeFileSync(at('three.pdf'), pdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [10 0 R 11 0 R] /DR << /Font << /Helv 3 0 R >> >> /DA (/Helv 0 Tf 0 g) >> >>',
    '<< /Type /Pages /Kids [4 0 R 6 0 R 8 0 R] /Count 3 /MediaBox [0 0 400 400] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    ...words.flatMap((w, i) => [`<< /Type /Page /Parent 2 0 R /Contents ${5 + 2 * i} 0 R /Resources << /Font << /F1 3 0 R >> >> ${i ? '' : '/Annots [10 0 R 11 0 R]'} >>`, content(w)]),
    field('50 260 250 284', '/FT /Tx /T (name)'),
    field('50 220 70 240', '/FT /Btn /T (member)'),
]));

const said = () => Array.from({ length: app.doc.pageCount }, (_, i) => app.doc.page(i + 1).text().split('\n')[0]);
const page = (n) => app.view.pageElement(n).getBoundingClientRect();
const point = (n, x, y) => { const r = page(n), k = app.view.scale; return [r.left + x * k, r.top + y * k]; };
const drag = (n, a, b) => {
    const [x0, y0] = point(n, ...a), [x1, y1] = point(n, ...b);
    mouseMove(x0, y0);
    mouseDown(x0, y0);
    mouseMove((x0 + x1) / 2, (y0 + y1) / 2);
    mouseMove(x1, y1);
    mouseUp(x1, y1);
    frames(2);
};
const fresh = () => {
    app.clean = true;
    check(app.openFile(at('three.pdf')), text('#st-note'));
    frames(2);
};
const button = (name) => clickOn($$('.float button').find((b) => b.textContent === name));

try {
    test('opens, with its pages at the side', () => {
        fresh();
        eq([$$('.thumb').length, text('#st-page'), text('#file-name')], [3, 'Page 1 of 3', 'three.pdf']);
        check($('#empty').hidden && $('#tabs').hidden, 'nothing that is not needed');
        shot('open');
    });

    test('finds', () => {
        fresh();
        app.find('page');
        eq(text('#find-count'), '1 of 3');
        app.step(1);
        app.step(1);
        frames(2);
        eq([text('#find-count'), app.hit.page, $$('.hit').length], ['3 of 3', 3, 1]);
        app.find('nowhere');
        eq(text('#find-count'), 'Not found');
        app.find('');
    });

    test('marks what is selected, and undoes it', () => {
        fresh();
        const [w] = app.doc.page(1).words();
        drag(1, [w.x + 1, w.y + w.height / 2], [w.x + w.width - 1, w.y + w.height / 2]);
        eq(app.view.selection, 'First');
        button('Highlight');
        frames(1);
        eq(app.doc.page(1).annotations().filter((a) => a.type === 'highlight').length, 1);
        check(!app.clean && !$('#file-dot').hidden, 'not saved');
        clickOn('.mark');
        $('.float textarea').value = 'Why the first?';
        clickOn('#st-page');
        frames(1);
        eq(app.doc.page(1).annotations().find((a) => a.type === 'highlight').text, 'Why the first?');
        shot('marked');
        app.undo();
        app.undo();
        eq(app.doc.page(1).annotations().filter((a) => a.type === 'highlight').length, 0);
        app.redo();
        eq(app.doc.page(1).annotations().filter((a) => a.type === 'highlight').length, 1);
    });

    test('puts down a note, a box and a drawing, and moves one', () => {
        fresh();
        app.setTool('note');
        click(...point(1, 300, 200));
        $('.float textarea').value = 'Look here';
        press('Enter');
        app.setTool('rectangle');
        drag(1, [100, 200], [200, 240]);
        app.setTool('ink');
        drag(1, [250, 120], [330, 140]);
        app.setTool('');
        const all = () => app.doc.page(1).annotations().filter((a) => ['note', 'rectangle', 'ink'].includes(a.type));
        eq(all().map((a) => a.type), ['note', 'rectangle', 'ink']);
        const box = all()[1];
        drag(1, [150, 220], [170, 250]);
        near(all()[1].x - box.x, 20, 1);
        near(all()[1].y - box.y, 30, 1);
        shot('written');
    });

    test('Escape keeps what was written, and a menu does things to a page', () => {
        fresh();
        app.setTool('text');
        click(...point(1, 60, 150));
        textInput('Seen');
        press('Escape');
        eq(app.doc.page(1).annotations().filter((a) => a.type === 'text').map((a) => a.text), ['Seen']);
        // On a line of the page: in letters as large, its middle where the click was.
        app.setTool('text');
        const first = app.doc.page(1).words()[0], y = first.y + first.height / 2;
        click(...point(1, 300, y));
        textInput('yes');
        press('Enter');
        const yes = app.doc.page(1).annotations().find((a) => a.text === 'yes');
        near(yes.size, first.size, 0.5);
        near(yes.y + yes.height / 2, y, 1);
        app.undo();
        const entry = (n, title) => {
            const r = $$('.thumb')[n].getBoundingClientRect();
            click(r.left + 40, r.top + 30, 2);
            frames(1);
            clickOn($$('#menu .row').find((e) => e.textContent.startsWith(title)));
            frames(1);
        };
        entry(1, 'Delete page');
        eq(said(), [words[0], words[2]]);
        entry(0, 'Turn left');
        eq(app.doc.page(1).rotation, 270);
        app.undo();
        app.undo();
        eq(said(), words);
    });

    test('fills in a form', () => {
        fresh();
        clickOn('.field');
        textInput('Ada');
        press('Enter');
        frames(1);
        clickOn($$('.field')[1]);
        frames(1);
        eq(app.doc.fields.map((f) => f.checked ?? f.value), ['Ada', true]);
        shot('filled');
    });

    test('blacks out for good', () => {
        fresh();
        const [hit] = app.doc.search('secret'), [b] = hit.boxes;
        app.view.goTo(2);
        frames(2);
        app.setTool('redact');
        drag(2, [b.x - 1, b.y - 1], [b.x + b.width + 1, b.y + b.height + 1]);
        check(/6 characters/.test(text('#st-note')), text('#st-note'));
        check(app.saveTo(at('out.pdf')), text('#st-note'));
        const out = bro.pdf.open(at('out.pdf'));
        check(!out.text().includes('secret') && out.text().includes('Second page'), out.text());
        check(app.clean, 'saved');
    });

    test('blacked out pages are not saved over their file unasked', () => {
        fs.copyFileSync(at('three.pdf'), at('own.pdf'));
        app.clean = true;
        check(app.openFile(at('own.pdf')), text('#st-note'));
        const has = () => { const d = bro.pdf.open(at('own.pdf')), t = d.text(); d.close(); return t.includes('secret'); };
        app.view.goTo(2);
        frames(2);
        const black = () => { const [b] = app.doc.search('secret')[0].boxes; app.setTool('redact'); drag(2, [b.x - 1, b.y - 1], [b.x + b.width + 1, b.y + b.height + 1]); };
        black();
        app.undo();
        clickOn('#save');
        eq([$$('.float').length, app.clean, has()], [0, true, true], 'undone, there is nothing to ask');
        app.redo();
        frames(2);
        clickOn('#save');
        check(/gone from own\.pdf for good/.test(text('.float')) && !app.clean && has(), 'it is asked');
        shot('gone');
        press('Escape');
        eq([$$('.float').length, has()], [0, true]);
        clickOn('#save');
        button('Save anyway');
        check(app.clean && !has(), 'as was wanted');
        app.change((doc) => doc.page(1).annotate({ type: 'rectangle', x: 10, y: 10, width: 30, height: 30 }));
        clickOn('#save');
        check(app.clean && !$('.float'), 'and not asked again');
    });

    test('pages moved, turned, taken out, added and saved apart', () => {
        fresh();
        app.side.move([3], 0);
        eq(said(), [words[2], words[0], words[1]]);
        app.side.turn([1]);
        eq(app.doc.page(1).rotation, 90);
        app.side.remove([2]);
        eq(said().length, 2);
        app.view.goTo(1);
        check(app.side.addFile(at('three.pdf')), text('#st-note'));
        eq(said(), [words[2], ...words, words[1]]);
        eq($$('.thumb.chosen').map((t) => t.dataset.page), ['2', '3', '4']);
        check(app.side.extractTo(at('some.pdf'), [2, 3]), text('#st-note'));
        eq(bro.pdf.open(at('some.pdf')).pageCount, 2);
        frames(2);
        shot('pages');
        for (let i = 0; i < 4; i++) app.undo();
        eq(said(), words);
    });

    test('signs, and says what was changed since', () => {
        fresh();
        check(app.signing.makeTo(at('ada.p12'), 'Ada Lovelace', 'engine'), text('#st-note'));
        check(!app.signing.signTo(at('signed.pdf'), { certificate: at('ada.p12'), password: 'wrong', page: 1 }), 'a wrong password');
        check(app.signing.signTo(at('signed.pdf'), { certificate: at('ada.p12'), password: 'engine', page: 1, x: 200, y: 200, width: 150, height: 50 }), text('#st-note'));
        frames(2);
        eq([text('#file-name'), text('#signed')], ['signed.pdf', 'Signed']);
        shot('signed');
        app.change((doc) => doc.page(2).annotate({ type: 'rectangle', x: 10, y: 10, width: 30, height: 30 }));
        check(app.saveTo(at('added.pdf')), text('#st-note'));
        check(app.openFile(at('added.pdf')), text('#st-note'));
        clickOn('#signed');
        check(/Ada Lovelace/.test(text('.float')) && /square added on page 2/.test(text('.float')), text('.float'));
        press('Escape');
    });

    test('asks for a password', () => {
        fresh();
        app.doc.save({ path: at('locked.pdf'), password: 'open' });
        check(!app.openFile(at('locked.pdf')), 'it is locked');
        typeInto('.float input', 'shut');
        press('Enter');
        check(/not its password/.test(text('.float')), text('.float'));
        typeInto('.float input', 'open');
        press('Enter');
        frames(1);
        eq(text('#file-name'), 'locked.pdf');
    });
} finally {
    app.clean = true;
    app.prefs.restore(saved);
    fs.rmSync(root, { recursive: true, force: true });
}

done('pdf');
