// The example, a long document with one of everything: it opens, all in it that is
// worked out has its words, and the PDF has the same pages. The PDF and pictures of its
// pages are left in tests/out.
import { check, eq, test, done, frames, waitFor, text } from '/lib/kit/test.js';
import { app, started } from '/app/main.js';
import { drawing } from '/app/figures.js';
import { textWidth } from '/app/paper.js';
import { printPDF } from '/app/print.js';

const fs = require('fs'), path = require('path');
const settle = (promise, what) => { let state = 0, error = null, value; promise.then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitFor(() => state, what); if (error) throw error; return value; };
const saved = app.prefs.snapshot(), { ed, pages } = app, { session } = ed;
// Tests run in the repository's folder.
const FILE = path.resolve('apps/write/examples/twelve-notes.html'), OUT = path.resolve('tests/out');
const all = (s) => [...document.querySelectorAll(`#text ${s}`)];

settle(started, 'the start');

try {
    test('it opens and is right in itself', () => {
        app.clean = true;
        check(settle(app.openFile(FILE), 'opening'), text('#st-note'));
        frames(2);
        pages.settle();
        frames(1);
        const wrong = ed.check();
        check(!wrong, String(wrong));
        check(pages.pages.length >= 20 && pages.pages.length <= 32, `${pages.pages.length} pages`);
    });

    test('all it says has words', () => {
        eq(all('.prose-fault').map((e) => e.textContent), [], 'figures that cannot be drawn');
        eq(all('.prose-ref').filter((e) => e.textContent.includes('?')).map((e) => e.dataset.ref), [], 'references to nothing');
        eq(all('merror').map((e) => e.textContent), [], 'LaTeX that is not known');
        const { citations } = app.book();
        eq([citations.wrong, citations.missing], [undefined, []]);
        eq(app.settings.references.map((r) => r.id).filter((id) => !citations.entries.some((e) => e.id === id)), [], 'works that are not cited');
        eq([all('figure').length, all('table').length, all('[data-listing]').length], [9, 6, 5]);
    });

    test('its figures can be read', () => {
        const bad = [];
        session.doc.walk((n) => {
            if (n.type !== 'figure') return true;
            for (const f of drawing(n, textWidth(app.settings)).check()) {
                const line = `${n.attrs.id}: ${f.severity} ${f.fault}: ${f.what}`;
                if (f.severity === 'error') bad.push(line);
                else console.log(line);
            }
            return false;
        });
        eq(bad, []);
    });

    test('its PDF', () => {
        const bytes = printPDF(app), { valid, problems } = bro.pdf.validate(bytes, { as: ['PDF/A-2a', 'PDF/UA-1'] }), pdf = bro.pdf.open(bytes);
        fs.mkdirSync(OUT, { recursive: true });
        fs.writeFileSync(path.join(OUT, 'twelve-notes.pdf'), bytes);
        for (let i = 1; i <= pdf.pageCount; i++) {
            const { data, width, height } = pdf.page(i).render(undefined, { width: 900 });
            fs.writeFileSync(path.join(OUT, `twelve-notes-${String(i).padStart(2, '0')}.png`), bro.image.encodePng(data, width, height, 4));
        }
        check(valid, JSON.stringify(problems).slice(0, 600));
        // Bookmarks lead to the page each heading is on here.
        const flat = (list) => list.flatMap((o) => [o.page, ...flat(o.children || [])]), there = flat(pdf.outline), here = app.book().of('heading').map((h) => pages.pageOf(h.pos));
        eq(pdf.pageCount, pages.pages.length, `pages of the file and of the window; its headings are on ${there}, here on ${here}`);
        eq(there, here);
    });
} finally {
    app.clean = true;
    app.prefs.restore(saved);
}

done('write example');
