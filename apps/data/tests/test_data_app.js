// The page as a person uses it: an example, its tables and steps, columns and
// findings, steps added by buttons, the program changed by hand; and as an agent
// does, through `data`.
//
// Run: bash scripts/validate.sh apps/data
import { check, clickOn, done, eq, frames, setValue, shot, test, text, waitFor } from '/lib/kit/test.js';

const app = globalThis.__data, { desk, data, editor } = app, page = globalThis.data;
const wait = (what) => { waitFor(() => app.settled(), what || 'the program to be done', 60000); frames(3); };
const tables = () => [...document.querySelectorAll('#flow button')].map((b) => b.dataset.name);
const pick = (name) => { clickOn([...document.querySelectorAll('#flow button')].find((b) => b.dataset.name === name)); wait(); };
const press = (box, label) => { const b = [...document.querySelectorAll(`${box} button`)].find((x) => x.textContent === label); check(b, `no "${label}" in ${text(box)}`); clickOn(b); wait(); };
const tab = (name) => { clickOn(`#tabs [data-tab="${name}"]`); frames(2); };

wait('the first example');
test('the example stands there with its steps', () => {
    eq(data.error, null); eq(tables(), ['orders', 'customers', 'products', 'Sales', 'Each customer once', 'Sales with customer and goods', 'By city', 'By month']);
    eq(text('#name'), 'By month'); check(/table/.test(text('#status')), text('#status')); shot('first');
});
test('a table is gone to, and its columns say what they hold', () => {
    pick('orders'); eq(text('#name'), 'orders'); app.choose('orders', 'customer_id'); frames(3); check(/Leads to customers/.test(text('#column')), text('#column'));
    const o = app.heads.of('amount'); check(o.odd >= 1 && o.grave, JSON.stringify(o)); eq(app.heads.of('customer_id').key, 'to customers'); check(/whole number|id/.test(app.heads.of('order_id').type), app.heads.of('order_id').type); check(app.heads.say({ key: 'amount' }).includes('to look into'), 'in words');
    waitFor(() => { const h = document.querySelector('.gr-mirror [role="columnheader"][aria-description]'); return h && /missing/.test(h.getAttribute('aria-description')); }, 'the heads in words'); shot('orders');
});
test('a cell of another column shows that column', () => { app.grid.select(3, 'storehouse'); frames(2); eq(document.querySelector('#column h2').textContent, 'storehouse'); check(/Tromsø/.test(text('#column')), text('#column')); });
test('what a step did stands in its tab and beside its code', () => {
    pick('Sales with customer and goods'); tab('step'); check(/found a match/.test(text('#step')) && /Each customer once/.test(text('#step')), text('#step')); check(document.querySelectorAll('#step .match').length === 2, 'two joins'); shot('step');
});
test('a finding leads to its row, and its remedy is written into the program', () => {
    tab('checks'); check(/^Checks \(\d+\)$/.test(text('#checks-tab')), text('#checks-tab')); shot('checks');
    const f = desk.found.find((x) => x.where === 'orders' && x.kind === 'sentinel'); desk.show(f, f.rows[0]); frames(2); eq([desk.item.name, app.grid.source.idOf(app.grid.selection.row), app.grid.source.value(app.grid.selection.row, 'amount')], ['orders', f.rows[0], -999]);
    tab('column'); press('#column', 'Make -999 missing'); eq(data.error, null); check(/const ordersClean = data\.step\('orders, amount without -999', orders/.test(editor.value) && /data\.step\('Sales', ordersClean/.test(editor.value), editor.value.slice(0, 700)); eq(desk.item.name, 'orders, amount without -999');
    editor.undo(); waitFor(() => data.code === editor.value, 'the program to run again'); wait(); check(!tables().includes('orders, amount without -999'), 'undone');
});
test('the grid\'s order and filters become a step', () => {
    pick('orders'); app.grid.filter('storehouse', { in: ['Oslo'] }); app.grid.filter('pieces', { min: 2 }); app.grid.sort('amount desc'); frames(2); const n = app.grid.rowCount; check(/seen/.test(text('#shape')), text('#shape'));
    clickOn('#keep'); wait(); eq(data.error, null); eq([desk.item.name, desk.item.table.rowCount], ['orders, chosen', n]);
});
test('a step of a kind is begun, and a figure of the chosen columns drawn', () => {
    pick('orders'); setValue('#verb', 'Join'); wait(); eq(data.error, null); eq(desk.item.table.rowCount, data.table('orders').rowCount);
    const n = data.figures.length; pick('Sales'); app.grid.select({ row: 0, col: 'pieces' }, { row: 2, col: 'amount' }); clickOn('#draw'); wait(); eq(data.error, null); eq(data.figures.length, n + 1); frames(3); check(document.querySelectorAll('#figures .drawn canvas').length >= 1, 'drawn'); shot('figures');
});
test('a question of the chosen columns is answered, the sentence first', () => {
    pick('orders'); app.grid.select({ row: 0, col: 'amount' }, { row: 2, col: 'status' }); setValue('#ask', 'compare'); wait(); eq(data.error, null);
    check(editor.value.includes("data.compare('amount by status', orders, 'amount ~ status');"), editor.value.slice(-200)); const card = document.querySelector('#figures .card:last-child'); check(card.firstElementChild.className === 'answer' && /amount/.test(card.firstElementChild.textContent), text('#figures')); check(card.querySelector('.drawn canvas') && card.querySelector('details'), 'its figure and its grounds'); shot('answer');
    app.choose('orders', 'pieces'); frames(3); press('#column', 'What goes with it'); eq(data.error, null); check(/With pieces goes most of all/.test(text('#figures')), text('#figures')); shot('goes-with');
});
test('a program that stops says where, and goes on once it is mended', () => {
    app.sample('plants'); wait(); const good = editor.value, items = data.items.length;
    editor.value = good.replace("dropMissing('height')", "dropMissing('hight')"); waitFor(() => data.error, 'the fault'); wait(); check(/no column "hight"/.test(text('#status')), text('#status')); check(document.querySelector('#flow .stop'), 'told at the left'); eq(editor.marks.get('problems').length, 1); shot('stopped');
    editor.value = good; waitFor(() => !data.error, 'it to run'); wait(); eq(data.items.length, items);
});
test('files are opened: two alike as one, others each by itself', () => {
    const fs = require('fs'), dir = fs.mkdtempSync(require('path').join(require('os').tmpdir(), 'bro-data-app-')); const put = (n, s) => { fs.writeFileSync(`${dir}/${n}`, s); return `${dir}\\${n}`; };
    app.sample('meters'); wait(); app.openPaths([put('sales-1.csv', 'a,b\n1,2\n'), put('sales-2.csv', 'a,b\n3,4\n')]); wait(); eq(data.error, null); eq([tables(), desk.item.table.rowCount], [['sales'], 2]);
    app.openPaths([put('x.jsonl', '{"a":1,"c":"q"}\n')]); wait(); eq(tables(), ['sales', 'x']); app.store(`${dir}/p.js`);
    app.sample('shop'); wait(); app.load(`${dir}/p.js`); frames(40); check(!tables().includes('sales'), 'an opened program is not run by itself'); clickOn('#run'); waitFor(() => tables().includes('sales'), 'it to run'); wait(); eq(data.error, null);
    fs.rmSync(dir, { recursive: true, force: true });
});
test('an agent asks, takes a step and is told what is wrong with it', () => {
    app.sample('shop'); wait(); check(/orders\.customer_id leads to customers\.customer_id/.test(page.describe()), page.describe());
    const said = page.step('Joined to all customers', 'orders', 'customers', (t, c) => t.join(c, { on: 'customer_id' })); check(/many-to-many/.test(said) && /twice|became/.test(said), said); check(editor.value.includes("data.step('Joined to all customers', orders, customers"), 'in the program');
    let wrong = ''; const before = editor.value; try { page.step('Bad', 'orders', (t) => t.filter('nothing > 1')); } catch (e) { wrong = e.message; } check(/no column "nothing"/.test(wrong), wrong); eq(editor.value, before, 'taken back');
    check(/bar|dot|amount/i.test(page.figure('Amounts', 'orders', { x: 'amount', mark: 'histogram' })), 'a figure in words'); eq(page.rows('orders', 2).length, 2);
    const told = page.compare('By storehouse', 'Sales', 'amount ~ storehouse'); check(/amount/.test(told.split('\n')[0]) && /Method: /.test(told), told); const kept = editor.value; wrong = ''; try { page.compare('By customer', 'Sales', 'amount ~ customer_id'); } catch (e) { wrong = e.message; } check(/not answered: .*more than 30/.test(wrong), wrong); eq(editor.value, kept, 'taken back'); wait();
});
done('data app');
