// A report from an empty page to its files, as a person makes one: a table opened, questions asked and
// changed, key points held against the numbers, saved, opened again and exported.
//
// Run: bash scripts/validate.sh apps/reports
import { check, clickOn, done, eq, frames, setValue, shot, test, text, waitFor } from "/lib/kit/test.js";
import { EXAMPLES } from "/app/examples.js";
import { firstQuestions, kindOf, roleOf } from "/app/model.js";

const fs = require('fs'), os = require('os'), path = require('path'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reports-')), $ = (q) => document.querySelector(q), all = (q) => [...document.querySelectorAll(q)];
frames(5);
const { state, example, openPath, write } = globalThis.__reports;
const button = (within, words) => all(`${within} button`).find((b) => b.textContent.trim() === words || b.title === words);

for (const ex of EXAMPLES) test(`${ex.id}: its key points hold, and it is a page, a PDF and slides`, () => {
    example(ex.id); frames(3);
    const r = state.report, v = r.review();
    check(v.ok, v.text);
    check(!/undefined|NaN|\[object|none (to|min)/.test(r.text), r.text);
    eq(all('#sheet figure .figure canvas').length, 2 * r.findings.length, 'every figure is live');
    eq(all('#sheet table').length, r.findings.length);
    eq(all('#side .point:not(.bad) .mark').map((m) => m.textContent).join(''), '✓'.repeat(ex.doc.claims.length));
    shot(ex.id);
    const pdf = r.pdf();
    check(pdf.length > 5000 && String.fromCharCode(...pdf.subarray(0, 5)) === '%PDF-', 'a PDF');
    check(!$('article[style*="-10000px"]'), 'what was printed is gone from the page');
    const deck = bro.slides.read(r.slides());
    eq(deck.slides.length, r.findings.length + 3);
    eq(deck.slides[2].title, r.findings[0].headline);
    check(deck.slides[2].items.some((i) => i.image) && deck.slides[2].notes.includes(r.findings[0].method[0]), 'a figure, and the method in the notes');
});

test('a key point the numbers do not carry is told so where it is written, and is not exported', () => {
    example('clinics'); frames(2);
    setValue('.point textarea', 'Waits are longer in Mill Lane than in Harbour.');
    waitFor(() => $('.point.bad'), 'the point to be marked', 8000);
    check(/other way round/.test(text('[data-of="claim 0"]')), text('[data-of="claim 0"]'));
    check($('#sheet li s'), 'it is struck through'); eq(text('#faults'), '1 statement is wrong');
    let why = ''; try { state.report.pdf(); } catch (e) { why = String(e.message); }
    check(/not written/.test(why), 'and no file is written');
    setValue('.point textarea', 'Waits are longer in Harbour than in Mill Lane.');
    waitFor(() => !$('.point.bad'), 'the mark to go', 8000);
    check(!$('#sheet li s') && $('#faults').hidden, 'nothing is wrong any more');
});

test('questions are added, changed, moved and removed, and all of it undone', () => {
    example('clinics'); frames(2); const before = JSON.stringify(state.doc);
    clickOn('#ask'); setValue('#q-by', 'left'); setValue('#q-of', 'median'); clickOn('#dialog .main'); frames(2);
    eq(state.report.findings.length, 5); check(/where left is yes than where it is no$/.test(state.report.findings[4].headline), state.report.findings[4].headline);
    // The same once more is no other question.
    clickOn('#ask'); setValue('#q-about', 'wait'); setValue('#q-by', 'left'); setValue('#q-of', 'median'); clickOn('#dialog .main'); frames(2);
    check($('#dialog') && /already/.test($('#dialog').textContent), 'the form says so'); eq(state.report.findings.length, 5);
    clickOn(all('#dialog button').find((b) => b.textContent === 'Cancel')); frames(2);
    clickOn(all('.q')[0].querySelector('[title="Change"]')); eq($('#q-by').value, 'clinic'); setValue('#q-by', 'ahead');
    all('#dialog .ticks input').find((t) => t.value === 'left').click(); clickOn('#dialog .main'); frames(2);
    eq(kindOf(state.doc.questions[0], state.table), 'relate'); eq(state.doc.questions[0].given.join(), 'left');
    clickOn(all('.q')[0].querySelector('[title="Down"]')); frames(1); eq(state.doc.questions[1].by, 'ahead');
    clickOn(all('.q')[0].querySelector('[title="Remove"]')); frames(1); eq(state.report.findings.length, 4);
    for (let i = 0; i < 4; i++) clickOn('#undo');
    eq(JSON.stringify(state.doc), before); check($('#undo').disabled && !$('#redo').disabled && $('#dot').hidden);
});

test('a table of one\'s own becomes a report, is saved and opened again', () => {
    const csv = path.join(dir, 'corner_shop.csv'), rows = ['day,kind,sold,note'];
    for (let i = 0; i < 180; i++) rows.push(`${new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10)},${['bread', 'milk', 'fruit'][i % 3]},${20 + (i % 3) * 9 + ((i * 7) % 11)},n${i}`);
    fs.writeFileSync(csv, rows.join('\n'));
    openPath(csv); waitFor(() => $('#dialog'), 'the form', 8000);
    eq($('#q-title').value, 'Corner shop'); eq($('#q-about').value, 'sold');
    clickOn('#dialog .main'); waitFor(() => state.table.names.includes('sold'), 'the report', 8000); frames(3);
    eq(roleOf(state.table, 'note'), 'name'); eq(state.doc.questions.map((q) => q.by || '').join(), 'day,kind,'); eq(firstQuestions(state.table, 'sold').length, 3);
    shot('own');
    setValue('[data-name="sold.label"]', 'Pieces sold'); frames(2); check(/Pieces sold/.test(text('#sheet')), 'the name is on the page');
    const file = path.join(dir, 'shop.report'); write(file); check($('#dot').hidden); eq(text('#name'), 'shop.report');
    const saved = JSON.stringify(state.doc); example('meter'); openPath(file); waitFor(() => state.path === file, 'it to open', 8000); eq(JSON.stringify(state.doc), saved);
    state.report.save(path.join(dir, 'shop.pdf')); check(fs.statSync(path.join(dir, 'shop.pdf')).size > 5000);
});

test('money in the file is money in the report, and a column without a name has one', () => {
    const rows = [['day', 'shop_kind', 'taken'], ...Array.from({ length: 60 }, (_, i) => [`2024-0${1 + (i % 6)}-1${i % 10}`, ['town', 'village'][i % 2], 20 + (i % 2) * 9 + ((i * 7) % 11) / 4])];
    const csv = path.join(dir, 'takings.csv'), xlsx = path.join(dir, 'takings.xlsx'), book = bro.sheet.create(), s = book.sheets.length ? book.sheet(0) : book.add('Takings');
    fs.writeFileSync(csv, rows.map((r, i) => r.map((v, j) => (i && j === 2 ? `£${v.toFixed(2)}` : v)).join(',')).join('\n'));
    s.setRows('A3', rows); s.style('C4:C63', { format: '[$£-809]#,##0.00' }); fs.writeFileSync(xlsx, book.toBytes());
    // (openPath writes a path with /, on Windows too.)
    for (const file of [csv, xlsx].map((p) => p.replace(/\\/g, '/'))) {
        openPath(file); waitFor(() => $('#dialog'), 'the form', 8000); eq([...$('#q-about').options].find((o) => o.value === 'shop_kind').textContent, 'Shop kind');
        setValue('#q-about', 'taken'); clickOn('#dialog .main'); waitFor(() => state.doc.table === file, 'the report', 8000); frames(3);
        eq(state.doc.columns.taken, { unit: '£' }); check(/£\d+\.\d/.test(text('#sheet')), text('#sheet').slice(0, 400));
    }
});
test('names written in several ways are one group, and the page says so', () => {
    const csv = path.join(dir, 'visits.csv');
    fs.writeFileSync(csv, 'Date,Site,Visitors,Takings\n2026-07-01,North pier,120,1240\n2026-07-01,Old mill,45,310\n2026-07-02,north pier,98,990\n02/07/2026,Old mill ,,0\n2026-07-03,North pier,143,1502\n2026-07-03,Old mill,61,402\n2026-07-03,Old mill,61,402\n');
    openPath(csv); waitFor(() => $('#dialog'), 'the form', 8000); clickOn('#dialog .main'); waitFor(() => state.table.names.includes('Visitors') && !$('#dialog'), 'the report', 8000); frames(3);
    check(state.doc.questions.some((q) => q.by === 'Site'), JSON.stringify(state.doc.questions));
    check(/"north pier" \(1\) is counted as "North pier"/.test(text('#sheet')), text('#sheet'));
    eq(roleOf(state.table, 'Date'), 'date'); check(/"02\/07\/2026" is read as 2 July 2026/.test(text('#sheet')), 'the day is told');
    // A new question begins as one that has an answer and is not there yet.
    const n = state.doc.questions.length; clickOn('#ask'); clickOn('#dialog .main'); frames(3);
    check(!$('#dialog'), 'it is taken as it stands'); eq(state.doc.questions.length, n + 1);
});
test('what stands above the columns and a total below them are told of and not counted', () => {
    const csv = path.join(dir, 'farm.csv'), rows = Array.from({ length: 30 }, (_, i) => [['eggs', 'milk', 'bread'][i % 3], 10 + (i * 7) % 13]);
    fs.writeFileSync(csv, `Farm shop\n\nGoods,Sold\n${rows.map((r) => r.join(',')).join('\n')}\nTotal,${rows.reduce((n, r) => n + r[1], 0)}\n`);
    openPath(csv); waitFor(() => $('#dialog'), 'the form', 8000); clickOn('#dialog .main'); waitFor(() => state.table.names.includes('Goods') && !$('#dialog'), 'the report', 8000); frames(3);
    eq(state.table.rowCount, 30); check(/the file says "Farm shop"/.test(text('#sheet')), text('#sheet')); check(/The last row of the file is the sum of the others/.test(text('#sheet')), text('#sheet'));
});

done('reports');
