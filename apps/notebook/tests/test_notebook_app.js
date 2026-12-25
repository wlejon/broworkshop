// The page: cells written in, sliders, undoing, files there and back, exports, the examples.
import { check, eq, test, done, frames, waitFor, clickOn, setValue, shot, press } from '/lib/kit/test.js';
import { toPixels } from '/lib/geometry/index.js';
import { readNotebook } from '/app/cells.js';
import { EXAMPLES, app, started } from '/app/main.js';
import { bytesOf, readFile } from '/app/files.js';
import { settled } from '/app/geometry.js';
import { wordsOf } from '/app/pieces.js';

const fs = require('fs'), path = require('path');
const root = path.join(require('os').tmpdir(), 'bro-notebook-test-' + Date.now());
fs.mkdirSync(root, { recursive: true });
const settle = (promise, what) => { let state = 0, error = null, value; promise.then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitFor(() => state, what, 60000); if (error) throw error; return value; };
const saved = app.prefs.snapshot(), { page } = app;
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const open = (text) => { settle(app.put(readNotebook(text)), 'the notebook'); frames(3); };
const still = () => { settle(app.nb.run(), 'it is still'); frames(2); };
const cell = (i) => page.views.get(app.nb.cells[i]);
const wrong = () => app.nb.cells.map((c) => [c, app.nb.of(c)]).filter(([, s]) => s.state !== 'done').map(([c, s]) => `${c.kind} "${c.source.slice(0, 50)}": ${s.state}, ${s.error && s.error.line ? `line ${s.error.line}: ` : ''}${s.why}`);
const SMALL = '# Small\n\n```slider {}\na = 2 from 0 to 10 step 1 -- it\n```\n\nTwice is {=b}.\n\n```math {}\nq := 1/3\n```\n\n```js {}\nconst b = 2 * a;\n```\n\n```js {}\nfigure([{ x: 1, y: a }, { x: 2, y: b }], { x: "x", y: "y", mark: "line" })\n```\n';

settle(started, 'the start');

try {
    for (const name of Object.keys(EXAMPLES)) {
        test(`the example "${name}" runs without a fault`, () => {
            settle(app.example(name), name);
            settle(settled(app.nb), 'the verdicts');
            frames(4);
            eq(wrong(), []);
            for (const c of app.nb.cells) {
                for (const p of app.nb.of(c).outputs) {
                    if (p.type === 'math') { check(!p.check || p.check.status !== 'refuted', `${p.tex}: ${p.check && p.check.how}`); for (const s of p.steps || []) check(!s.check || s.check.status !== 'refuted', `step ${s.tex}`); }
                    if (p.type === 'geometry') check(p.claims.every((claim) => claim.verdict !== 'not decided'), p.claims.map((claim) => `${claim.text}: ${claim.how}`).join('; '));
                    if (p.type === 'figure') { const bad = p.figure.check().filter((f) => f.severity === 'error'); check(!bad.length, bad.map((f) => f.what).join('; ')); }
                }
            }
            check(!/undefined|NaN/.test($$('#page .prose').map((e) => e.textContent).join(' ')), 'every value in the text is one');
            shot(name);
        });
    }

    test('what the examples say is so', () => {
        settle(app.example('pendulum'), 'pendulum');
        const ratio = app.nb.values.get('ratio');
        check(Math.abs(ratio - 1.0731820) < 1e-6, `at 60 degrees the period is ${ratio} times the formula's`);
        settle(app.example('epidemic'), 'epidemic');
        const r = app.nb.values.get('R_0');
        check(r > 3 && r < 4.6, `R_0 is ${r}`);
        settle(app.example('test'), 'test');
        check(Math.abs(app.nb.values.get('chance') - 0.0917) < 1e-3, 'nine per cent');
    });

    test('a slider moves what depends on it', () => {
        open(SMALL);
        check(/Twice is 4\./.test(cell(2).result.textContent), cell(2).result.textContent);
        const before = app.nb.runs;
        setValue('.knob[data-name="a"] input[type="range"]', 5);
        still();
        check(/Twice is 10\./.test(cell(2).result.textContent), cell(2).result.textContent);
        check(/a = 5 from/.test(app.nb.cells[1].source), 'the value is in the source');
        eq(app.nb.runs - before, 4, 'all but the mathematics and the heading');
        check(page.back(), 'undone');
        still();
        check(/Twice is 4\./.test(cell(2).result.textContent), 'as it was');
        page.forth();
        still();
        check(/Twice is 10\./.test(cell(2).result.textContent), 'and again');
    });

    test('a point of a figure is dragged', () => {
        open('```geometry {}\nA = point(0, 0)   # stays\nB = point(6, 0)\nC = point(2, 4)\nshow d = |A C|\nclaim |A B| = |A C|\n```\n\nIt is {=d.toFixed(3)}.\n');
        eq(wrong(), []);
        const { figure } = cell(0), was = app.nb.cells[0].source, r = figure.canvas.getBoundingClientRect(), [x, y] = toPixels(figure.window, [2, 4]), k = r.width / figure.width;
        mouseMove(r.left + x * k, r.top + y * k); mouseDown(r.left + x * k, r.top + y * k);
        for (const s of [10, 20, 30]) { mouseMove(r.left + x * k + s, r.top + y * k + s); frames(1); }
        mouseUp(r.left + x * k + 30, r.top + y * k + 30);
        still();
        const now = app.nb.cells[0].source;
        check(now !== was && now.startsWith('A = point(0, 0)   # stays\nB = point(6, 0)\n'), now);
        check(cell(0).figure === figure, 'the figure is the same one');
        check(cell(1).result.textContent.includes(app.nb.values.get('d').toFixed(3)), 'the text follows');
        page.back();
        still();
        eq(app.nb.cells[0].source, was, 'one step back for the whole drag');
        settle(settled(app.nb), 'the verdict');
        for (const to of ['html', 'pdf', 'docx']) check(bytesOf(app.nb, to).length > 1000, to);
        check(/false/.test(bytesOf(app.nb, 'html')), 'the verdict is in the page');
    });

    test('writing in a cell', () => {
        open(SMALL);
        const v = cell(4);
        clickOn(v.source.querySelector('pre'));
        frames(3);
        check(v.editor && v.editor.focused, 'a click opens the editor');
        v.editor.value = 'const b = 3 * a;';
        waitFor(() => /Twice is 6\./.test(cell(2).result.textContent), 'the page follows the typing');
        v.editor.value = 'const b = (;';
        waitFor(() => app.nb.of(v.cell).state === 'error', 'the fault');
        frames(2);
        check(!v.why.hidden && v.why.textContent.length > 3, 'it is said under the cell');
        eq(cell(2).why.textContent, 'waits for b');
        v.editor.value = 'const b = 4 * a;';
        press('Escape');
        still();
        check(!v.editor, 'Escape ends it');
        check(/Twice is 8\./.test(cell(2).result.textContent), 'and takes what was typed');
        page.back();
        still();
        check(/Twice is 4\./.test(cell(2).result.textContent), 'one step back for all that was typed');
    });

    test('cells put in, moved and taken away', () => {
        open(SMALL);
        const n = app.nb.cells.length, made = page.add('js', 1);
        eq([app.nb.cells.length, app.nb.cells.indexOf(made), page.editing], [n + 1, 1, true]);
        page.finish();
        app.nb.move(made, 0);
        eq($('#page .cell').dataset.id, made.id);
        page.select(page.views.get(made));
        press('Delete');
        eq(app.nb.cells.length, n);
        eq($$('#page .cell').map((e) => e.dataset.id), app.nb.cells.map((c) => c.id));
        still();
        eq(wrong(), []);
    });

    test('a table is opened from its file, and drawn without writing code', () => {
        open('# Visits'); const file = path.join(root, 'site visits.csv');
        fs.writeFileSync(file, 'Site,Visitors\nNorth pier,120\nOld mill,45\nNorth pier,98\n');
        const ask = globalThis.showOpenFileDialogAsync; globalThis.showOpenFileDialogAsync = async () => [file];
        try { page.add('data'); clickOn('.cell.editing .open'); waitFor(() => $('.cell .more:not([hidden])'), 'the table', 8000); } finally { globalThis.showOpenFileDialogAsync = ask; }
        eq(app.nb.cells[1].name, 'site_visits'); check($$('.cell .more:not([hidden]) button')[1].hidden, 'there is nothing to tidy'); clickOn('.cell .more:not([hidden]) button'); still();
        eq([app.nb.cells.length, app.nb.cells[2].source], [3, "figure(site_visits, { x: 'Visitors', y: 'Site', mark: 'box' })"]); eq(wrong(), []);
    });

    test('a table with one name in two spellings is tidied in a step of its own', () => {
        open('```data {#v}\nSite,Visitors\nPier,120\npier,98\nMill,45\n```'); clickOn($$('.cell .more:not([hidden]) button')[1]); still();
        eq([app.nb.cells[1].name, app.nb.cells[1].source], ['v_tidy', 'from v\ntidy']); check(!/pier/.test(cell(1).result.textContent), cell(1).result.textContent); eq(wrong(), []);
    });

    test('saved and opened', () => {
        open(SMALL);
        const file = path.join(root, 'small.nb.md');
        check(settle(app.saveTo(file), 'saving'), 'saved');
        eq(fs.readFileSync(file, 'utf8'), SMALL);
        check(app.clean, 'nothing is left to save');
        check(settle(app.openFile(file), 'opening') && !app.held, 'what was written here runs');
        still();
        eq(wrong(), []);
        fs.writeFileSync(path.join(root, 'cases.csv'), 'x,y\n1,2\n3,4\n');
        app.nb.insert(0, ...readNotebook('```data {#cases}\nfile cases.csv\n```').cells);
        still();
        eq(app.nb.of(app.nb.cells[0]).outputs[0].total, 2);
        app.clean = true;
    });

    test('code from elsewhere waits', () => {
        app.clean = true;   // else a failure before this one would have it ask
        const file = path.join(root, 'other.md');
        globalThis.notebookRan = 0;
        // Never the same text twice: what one run allowed is remembered if it ends before it can put that back.
        fs.writeFileSync(file, `# Other ${Date.now()}\n\n` + '```js {}\nnotebookRan++;\n```\n\n```math {}\n1/2 + 1/3\n```\n');
        settle(app.openFile(file), 'opening');
        frames(2);
        eq([globalThis.notebookRan, app.held, $('#held').hidden], [0, true, false]);
        check(/5/.test(wordsOf(app.nb.of(app.nb.cells[2]).outputs[0])), 'mathematics can do no harm');
        clickOn('#allow');
        waitFor(() => globalThis.notebookRan === 1, 'its code runs');
        settle(app.openFile(file), 'again');
        eq(app.held, false, 'it is remembered');
        delete globalThis.notebookRan;
    });

    test('exports', () => {
        open(SMALL);
        const html = bytesOf(app.nb, 'html'), file = path.join(root, 'small.html');
        for (const want of ['<math', 'data:image/png;base64,', 'Twice is 4.', '<title>Small</title>']) check(html.includes(want), `the page has ${want}`);
        fs.writeFileSync(file, html);
        eq(settle(readFile(file), 'the page').cells.map((c) => c.source), app.nb.cells.map((c) => c.source));
        const pdf = bro.pdf.open(bytesOf(app.nb, 'pdf'));
        check(pdf.pageCount >= 1 && /Twice is 4\./.test(pdf.page(1).text()), 'the PDF has the text');
        eq($$('article.notebook').length, 0, 'nothing of it stays on the page');
        const word = bro.doc.read(bytesOf(app.nb, 'docx'));
        check(/Small/.test(word.text()) && /Twice is 4\./.test(word.text()) && /<mfrac/.test(JSON.stringify(word.blocks)), word.text());
        eq(JSON.parse(bytesOf(app.nb, 'ipynb')).cells.length, app.nb.cells.length);
    });
} finally {
    app.clean = true;
    app.prefs.restore(saved);
    fs.rmSync(root, { recursive: true, force: true });
}
done('notebook');
