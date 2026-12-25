// The three workbooks are worked out and drawn, and a sheet is written, undone,
// explained, searched, saved and opened again as a person would do it.
//
// Run: bash scripts/validate.sh apps/sheet
import { check, clickOn, done, eq, frames, near, shot, test, text } from "/lib/kit/test.js";
import { EXAMPLES } from "/app/examples.js";
import { callAt, completions, readRange, refsIn, shift, turnFixed, wantsPlace } from "/app/refs.js";
import { dressed } from "/app/rules.js";
import { printBook } from "/app/print.js";

frames(5);
const { doc, grid, panels, example, take } = globalThis.__sheet;
const key = (k, mods = {}) => { keyDown(k, mods); keyUp(k, mods); frames(1); };
const type = (s) => { textInput(s); frames(1); };
const at = (ref) => { const r = readRange(ref); grid.select({ row: r.r0, col: r.c0 }, { row: r.r1, col: r.c1 }); grid.focus(); frames(1); };
const enter = (ref, s) => { at(ref); type(s); key('Enter'); };
/** Chooses from one of the menus of the bar, by how the entry begins. */
const pick = (button, title) => { clickOn(button); const all = [...document.querySelectorAll('#menu [role=menuitem]')], one = all.find((e) => e.textContent.startsWith(title)); check(one, `${title} in ${all.map((e) => e.textContent)}`); clickOn(one); frames(1); };
const value = (ref) => doc.sheet.get(ref);
const blank = (rows) => { const b = bro.sheet.create(); if (!b.sheets.length) b.add('Sheet1'); if (rows) b.sheet(0).setRows('A1', rows); take(b); grid.focus(); frames(2); };

// --- typing a table ---
test('Tab goes along, and Enter to the start of the next line', () => {
    blank(); at('B2');
    for (const line of [['Item', 'January', 'February'], ['Rent', '950', '960'], ['Food', '412', '388']]) { line.forEach((v, i) => { type(v); if (i < line.length - 1) key('Tab'); }); key('Enter'); }
    eq(['B2', 'C2', 'D2', 'B3', 'C3', 'D3', 'B4', 'D4'].map(value), ['Item', 'January', 'February', 'Rent', 950, 960, 'Food', 388]);
    // Empty cells on the way, and an arrow, which begins nothing.
    key('Tab'); key('Tab'); key('Enter'); eq([grid.selection.row, grid.selection.col], [5, 1]);
    key('ArrowRight'); key('Enter'); eq([grid.selection.row, grid.selection.col], [6, 2]);
    type('x'); key('Tab'); type('y'); key('ArrowDown'); eq([grid.selection.row, grid.selection.col], [7, 3]);
});

test('a column widens for its numbers, unless it was given a width', () => {
    blank([[1567.5, 1], [1569.2, 2]]); const wide = (c) => grid.X.get(c), common = grid.options.columnWidth;
    eq(wide(0), common); at('A1:A2'); pick('#format', 'Currency'); check(wide(0) >= common && text('#format') === 'Currency', `${wide(0)} ${text('#format')}`);
    enter('A2', '12345678.9'); const more = wide(0); check(more > common + 10, `${more} px for a long one`); eq(doc.sheet.column(1)?.width || 0, 0);
    const file = require('path').join(require('os').tmpdir(), 'bro-sheet-wide.xlsx'); globalThis.__sheet.write(file); const again = bro.sheet.open(file).sheet(0).column(1).width; require('fs').unlinkSync(file);
    check(Math.abs(again * 7 + 5 - more) < 2, `${again} in the file`); enter('A2', '123456789012.5'); check(wide(0) > more, 'still gives way');
    doc.change('Column width', (b, sheet) => sheet.column('B', { width: 5 })); enter('B1', '12345678901'); eq(wide(1), 40);
});

// --- places in formulas ---
test('the places a formula names are found, and nothing else', () => {
    eq(refsIn('=SUM(A1:B2)+$C$3*LOG10(D4)&"E5"+\'My sheet\'!F6+TAXB12').map((r) => r.text), ['A1:B2', '$C$3', 'D4', "'My sheet'!F6"]);
    eq(refsIn('=SUM(B:D)+SUM(2:9)').map((r) => r.text), ['B:D', '2:9']); eq(refsIn('A1'), []);
});
test('a formula moves with its cell', () => {
    eq(shift('=A1+$A1+A$1+$A$1', 2, 1), '=B3+$A3+B$1+$A$1'); eq(shift('=SUM(A1:A3)*Rates!B2', 1, 0), '=SUM(A2:A4)*Rates!B3'); eq(shift('=A1', -1, 0), '=#REF!'); eq(shift('=SUM(B:B)', 5, 1), '=SUM(C:C)');
    eq(['=B2', '=$B$2', '=B$2', '=$B2'].map((f) => turnFixed(f, f.length).text), ['=$B$2', '=B$2', '=$B2', '=B2']);
});
test('completion offers functions and says what they take', () => {
    check(completions('=SU', 3).some((c) => c.text === 'SUM('), 'SUM'); eq(completions('="SU', 4), []); eq(completions('SU', 2), []);
    const f = callAt('=IF(A1>2,"a,b",', 15); eq([f.name, f.at], ['IF', 2]); check(wantsPlace('=A1+', 4) && !wantsPlace('=A1', 3) && !wantsPlace('="a+', 4), 'where a cell may go');
});

// --- the examples ---
for (const ex of EXAMPLES) test(`${ex.id}: worked out without an error, drawn, and a PDF`, () => {
    example(ex.id); frames(4);
    eq([doc.report.errors, doc.report.unsupported, doc.report.circular], [0, [], []]);
    for (const s of doc.book.sheets) for (const line of s.rows()) for (const v of line) check(!(v && typeof v === 'object' && v.error), `${s.name} has ${v && v.error}`);
    eq(document.querySelectorAll('.chart canvas').length >= doc.sheet.charts.length, true, 'its charts are drawn'); shot(ex.id);
    const pdf = printBook(doc.book); check(pdf.length > 4000 && String.fromCharCode(...pdf.subarray(0, 5)) === '%PDF-', 'a PDF');
});
test('what the examples say is so', () => {
    example('budget'); const s = doc.sheet; near(s.get('H13'), s.rows('B6:G12').flat().reduce((a, b) => a + b, 0), 1e-9); near(s.get('G15'), s.get('H14'), 1e-9, 'saved so far');
    example('marks'); const m = doc.sheet, w = [0.2, 0.25, 0.25, 0.3], row = m.rows('B12:E12')[0]; check(row.includes(null), 'one was missed');
    const have = row.map((v, i) => [v, w[i]]).filter(([v]) => v !== null); near(m.get('F12'), have.reduce((a, [v, q]) => a + v * q, 0) / have.reduce((a, [, q]) => a + q, 0), 1e-9);
    example('stock'); const t = doc.book.sheet('Sales'); near(doc.book.sheet('Stock').get('G18'), t.rows('C2:C241').flat().reduce((a, b) => a + b, 0), 1e-9);
});

// --- writing ---
test('what is typed becomes what it looks like', () => {
    blank(); enter('A1', '12.5'); enter('A2', '45%'); enter('A3', '2025-03-31'); enter('A4', "'007"); enter('A5', '=A1*2'); enter('A6', 'true');
    eq([value('A1'), value('A2'), value('A4'), value('A5'), value('A6')], [12.5, 0.45, '007', 25, true]); eq(+value('A3'), Date.UTC(2025, 2, 31)); eq(doc.sheet.cell('A2').text, '45%');
    enter('A1', '0'); eq([value('A1'), value('A5')], [0, 0]); key('z', { ctrlKey: true }); eq([value('A1'), value('A5')], [12.5, 25]);
    at('A5'); key('F2'); eq(grid.editor.text, '=A1*2'); key('Escape'); eq(document.querySelector('#formula').value, '=A1*2');
});
test('a formula takes the cells that are gone to and clicked', () => {
    blank([[3, 4], [5, 6]]); at('A4'); type('='); key('ArrowUp'); key('ArrowUp'); eq(grid.editor.text, '=A2'); type('+');
    const b = grid.view.rect(0, 1), r = grid.view.root.getBoundingClientRect(); click(r.left + b.x + b.w / 2, r.top + b.y + b.h / 2); frames(1); eq(grid.editor.text, '=A2+B1'); key('Enter'); eq(value('A4'), 9);
    at('B4'); type('=SU'); check(grid.editor.choices.on, 'a list'); key('ArrowDown'); key('ArrowUp'); key('Tab'); check(/^=SU\w*\($/.test(grid.editor.text), grid.editor.text); key('Escape');
});
test('a formula that is none is refused and stays open', () => { blank(); at('A1'); type('=SUM(1,'); key('Enter'); check(grid.editor.on, 'open'); check(document.querySelector('.gr-fault'), 'and it says why'); key('Escape'); eq(value('A1'), null); });
test('a cell keeps to its validation', () => {
    example('marks'); at('B6'); type('140'); key('Enter'); check(grid.editor.on && /0 to 100/.test(text('.gr-fault')), 'refused'); key('Escape');
    example('stock'); at('B5'); key('ArrowDown', { altKey: true }); eq(grid.editor.choices.items.length, 4); key('Escape');
});
test('filling and copying take formulas along', () => {
    blank([[1, '=A1*10'], [2, null], [4, null]]); grid.fill({ r0: 0, c0: 1, r1: 0, c1: 1 }, { r0: 0, c0: 1, r1: 2, c1: 1 }); eq([value('B2'), value('B3')], [20, 40]); eq(doc.sheet.cell('B3').formula, '=A3*10');
    at('B1:B2'); check(grid.copy(), 'copied'); frames(2); at('C1'); paste(grid.block({ range: { r0: 0, c0: 1, r1: 1, c1: 1 } }).text); frames(2); eq(doc.sheet.cell('C2').formula, '=B2*10'); eq(value('C2'), 200);
    grid.undo(); eq(value('C2'), null); eq(value('B3'), 40);
});

// --- all else ---
test('styles, merges and sheets are undone', () => {
    blank([['a', 'b'], [1, 2]]); at('A1:B1'); clickOn('[data-style=bold]'); check(doc.sheet.cell('A1').style.bold, 'bold');
    at('A1:B1'); pick('#align', 'Merge'); eq(doc.sheet.merges, ['A1:B1']); eq(grid.merges.length, 1); clickOn('#undo'); eq(doc.sheet.merges.length, 0); clickOn('#undo'); check(!doc.sheet.cell('A1').style.bold, 'no longer bold'); clickOn('#redo'); check(doc.sheet.cell('A1').style.bold, 'bold again');
    const n = doc.book.sheets.length; clickOn('#add-sheet'); eq(doc.book.sheets.length, n + 1); enter('A1', '7'); grid.undo(); grid.undo(); eq(doc.book.sheets.length, n);
});
test('undo goes to the sheet the change was on', () => { blank([[1]]); clickOn('#add-sheet'); enter('A1', '5'); globalThis.__sheet.go(0, readRange('A1')); eq(doc.index, 0); grid.undo(); eq(doc.index, 1); eq(value('A1'), null); });
test('sorting keeps rows whole and formulas with them', () => {
    blank([['name', 'n', 'twice'], ['c', 3, '=B2*2'], ['a', 1, '=B3*2'], ['b', 2, '=B4*2']]); at('B2'); pick('#data', 'Sort Z'); eq(doc.sheet.rows('A1:C4'), [['name', 'n', 'twice'], ['c', 3, 6], ['b', 2, 4], ['a', 1, 2]]); eq(doc.sheet.cell('C3').formula, '=B3*2');
});
test('conditional formats hold where they should', () => {
    blank([[1, 'x'], [5, 'y'], [9, 'x'], [5, null]]); const s = doc.sheet;
    s.highlight('A1:A4', { when: '>', value: 4, style: { fill: '#ff0000' } }).highlight('B1:B4', { when: 'duplicate' }).highlight('A1:A4', { formula: '=$B1="y"', style: { bold: true } }).highlight('A1:A4', { bars: '#00ff00' });
    const a = [0, 1, 2, 3].map((i) => dressed(s, i, 0));
    eq(a.map((x) => !!x.style.fill), [false, true, true, true]); eq(a.map((x) => !!x.style.bold), [false, true, false, false]); near(a[2].bar.size, 1, 1e-9); eq([0, 1].map((i) => !!dressed(s, i, 1).style.fill), [true, false]);
    eq([a[1].style.color, dressed(s, 1, 0, { color: '#123456' }).style.color], ['#ffffff', '#123456'], 'read on its ground');
});
test('a validation may be a formula, and leaves nothing behind', () => {
    blank([[1, 5], [2, 5], [null, 5]]); doc.sheet.validate('A1:A3', { formula: '=A1<B1', message: 'Less than beside it' }); at('A3'); type('7'); key('Enter'); check(grid.editor.on && /Less than/.test(text('.gr-fault')), 'refused'); eq(value('A3'), null);
    key('Escape'); enter('A3', '4'); eq(value('A3'), 4); doc.sheet.validate('B1:B3', { type: 'decimal', max: '=A1*10' }); enter('B2', '21'); check(grid.editor.on, 'over twice ten'); key('Escape'); enter('B3', '39'); eq(value('B3'), 39);
});
test('rows, columns and cells go in and out, and all that names them follows', () => {
    blank([[1, '=A1*2'], [2, '=A2*2'], [3, '=SUM(A1:A3)']]); at('A2:B2'); pick('#insert', 'Row'); eq([value('A2'), value('A3'), doc.sheet.cell('B4').formula], [null, 2, '=SUM(A1:A4)']);
    clickOn('#undo'); eq([value('A2'), doc.sheet.cell('B3').formula], [2, '=SUM(A1:A3)']); clickOn('#redo'); eq(value('A2'), null); clickOn('#undo');
    at('A1'); key(' ', { ctrlKey: true }); key('+', { ctrlKey: true }); eq([value('A1'), doc.sheet.cell('C1').formula], [null, '=B1*2']); key('-', { ctrlKey: true }); eq(doc.sheet.cell('B1').formula, '=A1*2');
    at('A1'); pick('#data', 'Delete cells'); eq([value('A1'), value('A2')], [2, 3]); enter('D1', '8'); grid.undo(); grid.undo(); eq([value('A1'), value('D1')], [1, null], 'typed and changed by turns');
});
test('a formula says what it comes to while it is written', () => { blank([[3], [4]]); at('B1'); type('=SUM(A1:A2)'); eq(text('#hint .so'), '= 7'); type('*'); check(!document.querySelector('#hint .so'), 'not while it is none'); key('Escape'); });
test('a chart is moved, sized and taken away', () => {
    blank([['a', 1], ['b', 2]]); doc.change('Chart', (book, s) => s.chart({ type: 'column', series: [{ name: 'n', values: 'B1:B2', categories: 'A1:A2' }], at: 'D2', width: 300, height: 200 })); frames(3);
    const box = () => document.querySelector('.chart').getBoundingClientRect(), a = box(); mouseDown(a.left + 60, a.top + 40); mouseMove(a.left + 100, a.top + 90); frames(1); mouseMove(a.left + 130, a.top + 110); frames(1); mouseUp(a.left + 130, a.top + 110); frames(3);
    near(box().left - a.left, 70, 1.5); near(box().top - a.top, 70, 1.5); check(doc.sheet.charts[0].at !== 'D2', doc.sheet.charts[0].at);
    const b = box(), x = b.right - 5, y = b.bottom - 5; mouseDown(x, y); mouseMove(x + 50, y + 30); frames(1); mouseUp(x + 50, y + 30); frames(3); eq([doc.sheet.charts[0].width, doc.sheet.charts[0].height], [350, 230]);
    key('Delete'); eq(doc.sheet.charts.length, 0); grid.undo(); eq(doc.sheet.charts.length, 1); grid.undo(); grid.undo(); eq([doc.sheet.charts[0].at, doc.sheet.charts[0].width], ['D2', 300]);
});
test('explain, check and find', () => {
    blank([[2, '=A1*3', '=B1+1']]); at('B1'); pick('#data', 'Explain'); check(/B1 is 6/.test(text('#panel')) && /Used by 1 formula/.test(text('#panel')), text('#panel')); eq(doc.trace(0, 1).to, [{ row: 0, col: 2 }]); frames(2); panels.close();
    blank([[1, '=A1*2'], [2, '=A2*2'], [3, '=A3*5'], [4, '=A4*2'], [5, '=A5*2']]); pick('#data', 'Check'); check(document.querySelector('#panel .go'), text('#panel')); panels.close();
    blank([['tea', 'green tea'], ['=UPPER(A1)', 'coffee']]); eq(doc.find('tea').length, 3); eq(doc.find('upper', { formulas: true }).length, 1); eq(doc.replace(doc.find('tea'), 'tea', 'soup'), 2); eq([value('A1'), value('B1'), value('A2')], ['soup', 'green soup', 'SOUP']);
});
test('a pivot and a chart are made from the block round a cell', () => {
    blank([['kind', 'n'], ['a', 1], ['b', 2], ['a', 3]]); at('A2'); pick('#insert', 'Pivot'); clickOn('#panel button.main'); eq(doc.sheet.name, 'Pivot'); check(doc.sheet.rows().flat().includes(4), JSON.stringify(doc.sheet.rows()));
    globalThis.__sheet.go(0, readRange('A2')); panels.close(); pick('#insert', 'Chart'); clickOn('#panel button.main'); eq(doc.sheet.charts.length, 1); frames(3); check(document.querySelector('.chart canvas'), 'it is drawn'); panels.close();
});
test('rows chosen without their heading keep the names of the columns, and a new chart lies on no other', () => {
    example('budget'); at('A6:G12'); pick('#insert', 'Chart'); clickOn('#panel button.main'); const all = doc.sheet.charts, c = all.at(-1);
    eq(c.series.map((s) => s.name), ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun']); eq(c.series[0].categories.replace(/^.*!|\$/g, ''), 'A6:A12');
    frames(3); const boxes = [...document.querySelectorAll('.chart')].map((e) => e.getBoundingClientRect()), last = boxes.at(-1);
    eq(boxes.length, all.length); check(boxes.slice(0, -1).every((b) => b.right <= last.left || last.right <= b.left || b.bottom <= last.top || last.bottom <= b.top), JSON.stringify(boxes)); panels.close();
});
test('the columns go on to the edge of the window', () => { blank([[1]]); check(grid.X.total >= grid.view.right - grid.view.gutter, `${grid.X.total} px of columns in ${grid.view.right - grid.view.gutter}`); });
test('a title is whole on paper too', () => {
    blank([['A long title that wants much room, and more of it than two columns have', null, null], ['x', 1, 2]]); const c = document.createElement('canvas'); bro.pdf.open(printBook(doc.book)).page(1).render(c, { width: 800 });
    // Past the second column there is ink of the title alone.
    const d = c.getContext('2d').getImageData(190, 60, 120, 40).data; let ink = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 128) ink++;
    check(ink > 60, `${ink} dark pixels`);
});
test('a row is as high as its text, and a text goes on over the empty cells beside it', () => {
    blank([['A long title that wants room', null, null], ['x']]); at('A1'); const plain = grid.Y.get(0); doc.change('Size', (book, s) => s.style('A1', { size: 24 })); check(grid.Y.get(0) > plain * 1.5, String(grid.Y.get(0))); eq(grid.Y.get(1), plain);
    clickOn('#undo'); eq(grid.Y.get(0), plain); at('A1'); pick('#align', 'Wrap'); check(grid.Y.get(0) > plain * 2, 'wrapped');
});
test('the block found from an empty cell beside it does not have that cell', () => {
    blank([['Item', 'Spent'], ['Rent', 900], ['Food', 350]]);
    for (const [r, c] of [[3, 0], [1, 2], [3, 2], [1, 0]]) eq(doc.region(r, c), { r0: 0, c0: 0, r1: 2, c1: 1 }, `from ${r}, ${c}`);
    eq(doc.region(9, 9), { r0: 9, c0: 9, r1: 9, c1: 9 });
});
test('a table is sorted, charted and counted without its total', () => {
    blank([['Trip'], [], ['What', 'Cost'], ['Train', 124], ['Hotel', 310], ['Food', 96], ['Total', null]]); at('B7'); clickOn('#total'); eq(grid.editor.text, '=SUM(B4:B6)'); key('Enter'); eq(value('B7'), 530);
    at('B4'); pick('#data', 'Sort Z'); eq(doc.sheet.rows('A4:A7').flat(), ['Hotel', 'Train', 'Food', 'Total']);
    at('B4:B6'); pick('#insert', 'Chart'); clickOn('#panel button.main'); const [c] = doc.sheet.charts; eq([c.title, c.series[0].categories.replace(/^.*!|\$/g, '')], ['Cost', 'A4:A6']); check(!panels.kind, 'closed');
    at('B4'); pick('#insert', 'Pivot'); clickOn('#panel button.main'); check(!doc.sheet.rows().flat().includes('Total'), JSON.stringify(doc.sheet.rows()));
});
test('Shift and an arrow stretch the place in a formula', () => { blank([[1], [2], [3], [null]]); at('A4'); type('=SUM('); key('ArrowUp'); key('ArrowUp', { shiftKey: true }); key('ArrowUp', { shiftKey: true }); eq(grid.editor.text, '=SUM(A1:A3'); key('Escape'); });
test('saved and opened again it is the same', () => {
    example('stock'); const was = doc.book.sheets.map((s) => s.rows()), marks = doc.sheet.highlights.length;
    for (const format of ['xlsx', 'ods']) { const b = bro.sheet.open(doc.book.toBytes({ format })); eq(b.sheets.map((s) => s.name), ['Stock', 'Sales', 'By kind']); near(b.sheet('Stock').get('J18'), was[0][17][9], 1e-6); if (format === 'xlsx') { take(b); eq(doc.sheet.highlights.length, marks); eq(doc.freezeAt(), { rows: 4, cols: 1 }); } }
});
done('sheet');
