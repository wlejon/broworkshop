// The page as a person uses it: the overview, a month, the bank's file dropped and answered, an
// invoice and an expense by their forms and by a sentence, reports, the text, undo; then the same
// as an agent does it.
//
// Run: bash scripts/validate.sh apps/books
import { check, clickOn, done, eq, frames, setValue, press, shot, test, text, throws, typeInto } from '/lib/kit/test.js';
import { readBook, statusOf, totalsOf } from '/lib/ledger/index.js';
import { asked } from '/app/asks.js';
import { Desk } from '/app/desk.js';
import { Unsure, dayOf, understand } from '/app/words.js';

const { desk, ui, editor } = globalThis.__books, { books } = globalThis, fs = require('fs'), path = require('path');
const all = (s) => [...document.querySelectorAll(s)], labelled = (scope, label) => { const b = all(`${scope} button`).find((x) => x.textContent === label); check(b, `no button '${label}' in ${scope}`); return b; };
/** Says something at the top; what it does comes back within a few frames. */
const tell = (s) => { typeInto('#words', s); press('Enter'); frames(4); };
/** Chooses from the menu of a button. */
const pick = (menu, label) => { clickOn(menu); frames(1); const row = all('#menu .row').find((x) => x.textContent.startsWith(label)); check(row, `no '${label}' in ${menu}`); clickOn(row); frames(3); };

const BOOK = `title Test
currency EUR
numbers {year}-###
tax high 21%
    sales: Liabilities:VAT
account Assets:Bank  EUR
    iban: NL91ABNA0417164300
account Assets:Cash  EUR
account Assets:Receivable
account Liabilities:VAT
account Income:Work
account Income:Bread
account Expenses:Tools
party Mill Bakery
    city: Merrowan

2026-01-05 invoice 2026-001 Mill Bakery
    due: 2026-01-19
    to: Income:Work
    - 2 h x 60  Hours  tax high
2026-01-06 invoice 2026-002 Mill House
    - 1 x 4.50  Loaves  to Income:Bread
`;
const does = (sentence, b = readBook(BOOK)) => { const out = understand(sentence, b, '2026-02-01')(b); return { ...out, b, d: b.documents[b.documents.length - 1] }; };
const asks = (sentence) => { try { does(sentence); } catch (e) { check(e instanceof Unsure, `${sentence}: ${e.message}`); return e; } throw new Error(`nothing was asked by '${sentence}'`); };

frames(5);
test('it begins with nothing open: a new book, or an example', () => {
    check(document.body.classList.contains('starting') && !all('.pane').some((p) => p.offsetHeight), 'only the start is seen');
    shot('books_start');
    clickOn(labelled('#start', 'Bicycle repair shop')); frames(4);
    check(!document.body.classList.contains('starting') && desk.book.title, 'the example is open');
});
test('sentences: an invoice', () => {
    const { d, b, said } = does('invoice Mill Bakery 12 hours at 60 and 3 loaves at 4.50, 14 days');
    eq([d.number, d.party, d.date, d.meta], ['2026-003', 'Mill Bakery', '2026-02-01', { due: '2026-02-15' }]);
    eq(d.lines.map((l) => [l.quantity, l.unit, l.price, l.text, l.tax, l.to]), [['12', 'h', '60', 'Hours', 'high', 'Income:Work'], ['3', '', '4.50', 'Loaves', undefined, 'Income:Bread']]);
    eq(totalsOf(b, d).total, 72000 + 15120 + 1350); check(/Hours has the tax high, as before/.test(said) && /Hours goes to Income:Work, as before/.test(said), said);
    const e = does('invoice Mill Bakery: 2 days of baking at 300,50 and oven cleaned at 45, tax high, to Income:Work, less 5%, on 3 February, due 2026-03-01, order B7').d;
    eq([e.date, e.meta], ['2026-02-03', { due: '2026-03-01', less: '5%', order: 'B7' }]);
    eq(e.lines.map((l) => [l.quantity, l.unit, l.price, l.text]), [['2', 'days', '300.50', 'Baking'], ['1', '', '45', 'Oven cleaned']]);
    eq(does('invoice Studio North 3 loaves at 4.50').said.includes('has no address'), true);
});
test('sentences: what is open is asked, and each answer is a sentence', () => {
    const a = asks('invoice Mill Bakery 2 cakes at 20'); check(/Which income is 'Cakes'/.test(a.message), a.message); eq(a.options.map((o) => o.label), ['Income:Work', 'Income:Bread']);
    // All that went to Income:Bread had no tax, so there is nothing left to ask.
    eq(does(a.options[1].sentence).d.lines[0].to, 'Income:Bread');
    eq(asks('invoice Mill 1 loaves at 4.50').options.map((o) => o.label).sort(), ['Mill Bakery', 'Mill House']);
    eq(does(asks('invoice Mill 1 loaves at 4.50').options.find((o) => o.label === 'Mill House').sentence).d.party, 'Mill House');
    throws(() => does('invoice Mill Bakery 12 hours'), /not something at a price/); throws(() => does('make it nicer'), /Not understood/); throws(() => does('invoice Mill Bakery 1 loaves at 4.50, tax low'), /no tax 'low'/);
});
test('sentences: the rest', () => {
    const p = does('Mill Bakery 2026-001 is paid with 100 on 2 February'.replace('Mill Bakery ', '')); eq([p.b.balance('Assets:Bank'), statusOf(p.b, p.b.documents[0]).open], [10000, 14520 - 10000]);
    eq(does('spent 45.20 at Hammer House on tools from cash yesterday').b.entries.filter((e) => e.payee === 'Hammer House').map((e) => [e.date, e.postings.map((x) => [x.account, x.amount])]), [['2026-01-31', [['Expenses:Tools', 4520], ['Assets:Cash', -4520]]]]);
    eq(does('received 50 from Aunt Mary for work').b.balance('Income:Work'), -12000 - 5000);
    eq(asks('spent 5 at Corner').options[0].sentence, 'spent 5 at Corner for Expenses:Tools');
    eq(does('spent 30 on tools from cash').b.balance('Assets:Cash'), -3000); const stamps = asks('paid 24.50 for stamps yesterday'); eq(stamps.options[0].sentence, 'paid 24.50 at Stamps for Expenses:Tools on yesterday'); eq(does(stamps.options[0].sentence.replace(' on yes', ' from cash on yes')).b.entries.filter((e) => e.payee === 'Stamps').map((e) => e.date), ['2026-01-31']);
    eq(does('credit 2026-001').d.meta.for, '2026-001'); eq(does('party Mill Bakery, address 3 Mill Lane, postcode 1011 AB').b.party('Mill Bakery').meta, { city: 'Merrowan', address: '3 Mill Lane', postcode: '1011 AB' });
    check(/^account Income:Garden  USD$/m.test(does('account Income:Garden in USD').b.text())); check(/^rule Expenses:Tools  hammer house$/m.test(does('Hammer House goes to Expenses:Tools').b.text()));
    check(/the book agrees/.test(does('Cash holds 0 on 31 January').said)); const cash = does('spent 3 at Corner for tools from cash').b; check(/the book has -3\.00 EUR/.test(does('Cash holds 5', cash).said)); eq(does('close to 2026-01-31').b.closedTo, '2026-01-31');
    check(/200\.00 EUR monthly/.test(does('budget 200 a month for tools').b.text())); eq([dayOf('30 December', '2026-01-05'), dayOf('2nd Feb', '2026-01-05')], ['2025-12-30', '2026-02-02']);
    // What an account of which nothing is known holds is what it begins with, and a day that has been is not in the next year.
    const begun = does('Bank holds 2400 on 1 January'); eq([begun.said, begun.b.balance('Assets:Bank'), begun.b.assertions().length], ['Bank begins at 2,400.00 EUR on 2026-01-01.', 240000, 0]);
    eq([dayOf('1 March', '2026-12-25', { past: true }), dayOf('1 January', '2026-12-25', { past: true }), dayOf('1 January', '2026-12-25')], ['2026-03-01', '2026-01-01', '2027-01-01']);
    const glue = asks('spent 12 at Corner on glue'); eq([glue.options[0], glue.options.some((o) => /^Assets/.test(o.label))], [{ label: '+ Glue', sentence: 'spent 12 at Corner for new Expenses:Glue' }, false]); eq(does(`${glue.options[0].sentence} from cash`).b.balance('Expenses:Glue'), 1200);
    eq(asks('spent 12 on glue').options.pop(), { label: '+ Glue', sentence: 'spent 12 at Glue for new Expenses:Glue' });
});
test('questions are answered from the book', () => {
    let b = readBook(BOOK); for (const s of ['Bank holds 500 on 1 January', 'spent 45.20 at Hammer House on tools from bank on 20 January', '2026-002 is paid into cash']) b = does(s, b).b;
    const ask = (q, today = '2026-02-01') => asked(q, b, today)?.say, before = b.text();
    eq(ask('who owes me money?'), 'Mill Bakery owes 145.20 EUR'); eq(ask('what is late?'), 'Late: Mill Bakery 145.20 EUR, 13 days'); eq(ask('what do I owe?'), 'You owe nothing');
    eq(ask('how much did I spend on tools?'), 'You spent 45.20 EUR on Tools this year'); eq(ask('how much did I spend at Hammer House last month?'), 'You spent 45.20 EUR at Hammer House last month'); eq(ask('what did I spend in 2025'), 'Nothing spent in 2025'); eq(ask('what do I spend most on?'), 'Most this year: Tools 45.20 EUR');
    eq(ask('how much did I earn in January?'), 'You earned 124.50 EUR in January'); eq(ask('how much did I earn from Mill Bakery'), 'You earned 120.00 EUR from Mill Bakery this year'); eq(ask('who is my best customer?'), 'Most this year: Mill Bakery 120.00 EUR, Mill House 4.50 EUR');
    eq(ask('what is in the bank?'), 'Bank holds 454.80 EUR'); eq(ask('how much money do I have?'), 'Bank holds 454.80 EUR and Cash holds 4.50 EUR'); eq(ask('how am I doing?'), 'A profit of 79.30 EUR this year: 124.50 EUR in, 45.20 EUR out');
    eq(ask('is 2026-002 paid?'), '2026-002 is paid'); eq(ask('has Mill Bakery paid?', '2026-01-10'), '2026-001 is due 19 January'); eq(ask('when is the invoice due?'), '2026-001 is 13 days late');
    eq([ask('2026-001 is paid'), ask('spent 5 at Corner'), b.text() === before], [undefined, undefined, true]);
    throws(() => ask('what is the weather?'), /Not understood: .what is the weather\?/); throws(() => ask('how much did I spend on boats?'), /called 'boats'/);
});
test('said as one says it: bought paint for 45, Anna paid, I have 1000 in the bank', () => {
    const d = new Desk(); d.sample('empty');
    const back = (s) => { try { d.hear(s); } catch (e) { check(e instanceof Unsure, `${s}: ${e.message}`); return e; } throw new Error(`nothing was asked by '${s}'`); }, last = (who) => { const e = d.book.entries.filter((x) => x.payee === who).pop(); return [e.payee, e.date, ...e.postings.map((p) => [p.account, p.amount])]; }, on = (n) => { const t = new Date(`${d.today}T00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }, account = (name) => (d.book.balances({ to: '2100-01-01' }).get(name) || {})[d.book.currency] || 0;
    const e = back('I bought paint for 45'); eq(e.options.map((o) => o.label), ['Assets:Bank', 'Assets:Cash']); eq(d.at, 0, 'nothing is done before it is answered'); d.hear(e.options[0].sentence); eq(last('Paint'), ['Paint', d.today, ['Expenses:Materials', 4500], ['Assets:Bank', -4500]]);
    d.hear('paid rent 800 yesterday'); eq(last('Rent'), ['Rent', on(-1), ['Expenses:Rent', 80000], ['Assets:Bank', -80000]]); d.hear('lunch 12.50'); d.hear('no, it was 14.50'); eq(last('Lunch'), ['Lunch', d.today, ['Expenses:Food', 1450], ['Assets:Bank', -1450]]); eq(d.book.entries.length, 3);
    eq(d.hear('how much did I spend?').say.includes('859.50'), true); d.hear('invoice Anna 300 for painting'); eq(d.book.documents[0].lines.map((l) => [l.text, l.price]), [['Painting', '300']]); d.hear('Anna paid'); eq([statusOf(d.book, d.book.documents[0], d.today).open, d.hear('is it paid?').say], [0, `${d.book.documents[0].number} is paid`]);
    throws(() => d.hear('Anna paid'), /Nothing is open with Anna/); d.hear('send Bob an invoice for 150'); d.hear('Bob paid me 100'); eq(statusOf(d.book, d.book.documents[1], d.today).open, 5000); check(/50\.00/.test(d.hear('how much does Bob owe me?').say));
    const b = back('i have 1000 in the bank'); d.hear(b.options[0].sentence); eq(account('Assets:Bank'), 100000); d.hear('withdrew 100'); eq([account('Assets:Bank'), account('Assets:Cash')], [90000, 10000]);
    d.hear('spent 20 at Lidl on groceries in cash'); eq(last('Lidl'), ['Lidl', d.today, ['Expenses:Food', 2000], ['Assets:Cash', -2000]]); d.hear('I owe Carl 60 for wood'); check(/Carl/.test(d.hear('what do I owe?').say)); d.hear('paid Carl by card'); eq([d.hear('what do I owe?').say, account('Assets:Bank')], ['You owe nothing', 84000]);
    eq(d.hear('bougt nails for 3 with my card').took, '\u201cbougt\u201d was read as \u201cbought\u201d.'); eq(last('Nails')[2],['Expenses:Materials', 300]); d.hear('undo'); eq(account('Assets:Bank'), 84000); eq(back('candles 20').options.map((o) => o.label), ['Spent', 'Received']);
    for (const [s, how] of [['pay rent every month', /by itself/], ['sing', /Not understood/], ['bought paint', /how much/], ['invoice Anna', /how much/]]) throws(() => d.hear(s), how);
});
test('a question is answered under the field, and leads to where it stands', () => {
    const before = desk.at; tell('who owes me money?'); check(/ owes /.test(text('#unsure p')), text('#unsure')); shot('answer');
    press('Escape'); frames(1); eq([document.querySelector('#unsure'), desk.at], [null, before]);
    tell('spent 5 at Corner'); check(/What was it for/.test(text('#unsure')), 'asked'); tell('who owes me money?'); check(!/What was it for/.test(text('#unsure')), 'one at a time');
    clickOn(labelled('#unsure', 'Show')); frames(3); eq([globalThis.__books.tabs.current, document.querySelector('#unsure')], ['documents', null]);
    clickOn('[data-tab="overview"]'); frames(2);
});

test('the overview leads to what it shows', () => {
    const home = text('#overview'); check(/Owed to you/.test(home) && /days late/.test(home) && !/Income:|Assets:|undefined|NaN/.test(home), home); eq(all('.bar2').length, 12); shot('overview');
    const late = all('#overview .k-found').find((x) => /days late/.test(x.textContent)), number = late.querySelector('small').textContent; clickOn(late); frames(3); eq([globalThis.__books.tabs.current, ui.number], ['documents', number]);
    clickOn('[data-tab="overview"]'); frames(2); clickOn(all('.bar2')[5]); frames(3); eq([globalThis.__books.tabs.current, ui.month], ['month', '2026-06']); ui.month = '2026-12'; clickOn(all('#accounts button')[0]); frames(2);
});
test('accounts, a month, an account', () => {
    eq(ui.month, '2026-12'); clickOn('#accounts .more'); frames(2); eq(all('#accounts button[data-key*=":"]').length, desk.book.accounts.length); check(all('#month tbody tr').length > 10, 'entries'); shot('month');
    clickOn(all('#accounts button').find((b) => b.dataset.key === 'Assets:Bank')); frames(2); setValue('#month select', '2026-11'); frames(2);
    const rows = all('#month tbody tr'), last = rows[rows.length - 1].querySelectorAll('td'); eq(last[last.length - 1].textContent, desk.book.money(desk.book.balance('Assets:Bank', { to: '2026-11-30' })));
    clickOn(rows[rows.length - 1]); frames(2); check(!document.querySelector('#side').hidden && /From.*To/s.test(text('#side')), text('#side')); shot('account');
});
const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'bro-books-'));
test('the bank\'s file is dropped, and only what is unsure is asked', () => {
    const file = path.join(dir, 'december.csv'), before = desk.now.text; fs.writeFileSync(file, desk.now.offered.source);
    dropFiles(600, 400, [file]); frames(5);
    eq([desk.now.text === before, globalThis.__books.tabs.current], [true, 'bank']); const n = desk.bank.asks.length; check(n > 0 && n <= 6 && all('.ask').length === n, `${n} questions: ${books.bank()}`); shot('bank');
    const id = desk.bank.asks.find((a) => /LANTERN PRINT/.test(a.question)).id, pick = `.ask[data-ask="${id}"]`;
    setValue(`${pick} select`, 'Expenses:Tools'); frames(3); eq(desk.now.bank.answers[id], 'Expenses:Tools'); check(document.querySelector(`${pick}.said`), 'answered');
    clickOn('#undo'); frames(3); eq(desk.now.bank.answers, {}); clickOn('#redo'); frames(3);
    clickOn('#enter'); frames(5); check(desk.now.text !== before && desk.book.entries.some((e) => /Lantern/i.test(e.payee)), text('#status')); eq([desk.bank.asks.length, desk.bank.asks.some((a) => a.id === id)], [n - 1, false]); shot('booked');
    clickOn('#undo'); frames(3); eq([desk.now.text === before, desk.bank.asks.length], [true, n]); clickOn('#redo'); frames(3);
});
test('an answer for always makes a rule', () => {
    const at = desk.at, q = desk.bank.asks.find((a) => !a.options.some((o) => o.answer === 'new')); if (!q) return; // what may be a payment stays asked
    desk.answer(q.id, 'Expenses:Tools', { always: true }); check(!desk.bank.asks.some((a) => a.id === q.id), 'it is sure now'); desk.enter(); check(/^rule Expenses:Tools {2}/m.test(desk.now.text), 'the rule is in the text');
    while (desk.at > at) desk.undo(); frames(2);
});
test('an invoice by a sentence, its questions as buttons', () => {
    const before = desk.at; tell('invoice Mill Bakery 12 hours at 60 and 3 loaves at 4.50, 14 days'); eq(desk.at, before); check(/Which income is 'Hours'/.test(text('#unsure')), text('#unsure')); shot('asked');
    for (let k = 0; k < 4 && document.querySelector('#unsure'); k++) { const label = /tax/.test(ui.unsure.message) ? 'high, 21%' : 'Repairs'; clickOn(labelled('#unsure', label)); frames(4); }
    eq(desk.at, before + 1); const d = desk.book.documents.filter((x) => x.party === 'Mill Bakery').pop(); eq([d.lines.length, desk.book.money(totalsOf(desk.book, d).total)], [2, '887.54 EUR']);
    check(new RegExp(d.number).test(text('#documents')) && /To pay|Please pay/.test(text('#documents')), text('#documents')); shot('invoice');
    clickOn('#paid'); frames(3); clickOn('#dialog button.main'); frames(4); eq(statusOf(desk.book, desk.book.documents.find((x) => x.number === d.number)).state, 'settled');
    clickOn('#undo'); clickOn('#undo'); frames(3); eq([desk.at, desk.book.documents.some((x) => x.number === d.number)], [before, false]);
});
test('an invoice and an expense by their forms', () => {
    const before = desk.at; pick('#new', 'Invoice'); clickOn('#dialog button.main'); frames(2); check(/customer/.test(text('#dialog .says')), text('#dialog .says'));
    typeInto('#f-party', 'Mill Bakery'); const cells = () => all('#dialog tbody tr').pop().querySelectorAll('input, select'); let c = cells(); typeInto(c[0], 'Wheel'); typeInto(c[1], '2'); typeInto(c[3], '1,250.00'); frames(1); check(/3,025\.00/.test(text('#f-total')), text('#f-total'));
    clickOn('#f-add'); frames(1); c = cells(); typeInto(c[0], 'Bell'); typeInto(c[3], '9,50'); shot('form'); clickOn('#dialog button.main'); frames(4);
    eq(desk.at, before + 1); const d = desk.book.documents.filter((x) => x.party === 'Mill Bakery').pop(); eq(d.lines.map((l) => [l.quantity, l.price, l.text]), [['2', '1250.00', 'Wheel'], ['1', '9.50', 'Bell']]); eq(ui.number, d.number);
    pick('#new', 'Money spent'); typeInto('#f-sum', '45.20'); typeInto('#f-payee', 'Nail and Board'); setValue('#f-what', 'Expenses:Tools'); clickOn('#dialog button.main'); frames(4); const e = desk.book.entries.find((x) => x.payee === 'Nail and Board'); eq([e.postings[0].account, e.postings[0].amount], ['Expenses:Tools', 4520]);
    // The next time the name is enough: its category comes by itself.
    pick('#new', 'Money spent'); typeInto('#f-payee', 'Nail and Board'); clickOn('#f-sum'); frames(1); eq(document.querySelector('#f-what').value, 'Expenses:Tools'); press('Escape'); frames(2); check(!document.querySelector('#dialog'), 'cancelled');
    pick('#new', 'Bill'); typeInto('#f-party', 'Wheel Works'); clickOn('#f-number'); typeInto('#f-number', '77'); typeInto('#f-sum', '121'); setValue('#f-tax', 'high'); setValue('#f-what', 'Expenses:Parts'); clickOn('#dialog button.main'); frames(4);
    const b = desk.book.documents.find((x) => x.number === '77'); eq([ui.number, totalsOf(desk.book, b).total, totalsOf(desk.book, b).tax], ['Wheel Works/77', 12100, 2100]); shot('bill');
    pick('#file', 'Your details'); typeInto('#f-name', 'Rosewood and Sons'); clickOn('#dialog button.main'); frames(4); eq([desk.book.owner.name, desk.book.owner.meta.city], ['Rosewood and Sons', 'Merrowan']);
    for (let i = 0; i < 4; i++) clickOn('#undo'); frames(3); eq(desk.at, before);
});
test('reports as pages', () => {
    clickOn('[data-tab="reports"]'); frames(5);
    for (const k of Object.keys(books.reports)) { clickOn(`[data-report="${k}"]`); frames(3); check(document.querySelector('#reports .ledger-page h1'), `${k}: ${text('#reports')}`); check(!/undefined|NaN/.test(text('#reports')), k); shot(`report-${k}`); }
});
test('the text is changed by hand, faults and all', () => {
    const before = desk.at; clickOn('[data-tab="text"]'); frames(5); eq(editor.value, desk.now.text); editor.value = editor.value.replace('title ', 'title The '); frames(60); eq(desk.at, before + 1); check(/^The /.test(desk.book.title), desk.book.title);
    editor.value += '\nnonsense here\n'; frames(60); shot('text'); clickOn('[data-tab="overview"]'); frames(2); check(/nonsense/.test(text('#overview')), text('#overview')); clickOn('[data-tab="text"]'); frames(2);
    // A line that is not understood is never lost by a change made elsewhere.
    tell('account Expenses:Garden'); check(/not understood and would be lost/.test(text('#status')), text('#status'));
    clickOn('#undo'); clickOn('#undo'); frames(3); eq([desk.at, editor.value], [before, desk.now.text]);
});
test('an agent does the same, and files are safe', () => {
    check(/questions?|amiss|look into/.test(books.open('club')), 'summary'); check(/Assets:Trip money +120\.00 CHF/.test(books.accounts('2026-12')), books.accounts('2026-12')); check(/Boathouse/.test(books.report('budget', { year: 2026 })));
    check(/^Not done yet\. .*\n.*, to Income:Fees/s.test(books.say('invoice Bo 1 boat at 100')), books.say('invoice Bo 1 boat at 100')); check(/Invoice F2026-02 to Bo for 100\.00 EUR/.test(books.say('invoice Bo 1 boat at 100, to Income:Fees')));
    const file = path.join(dir, 'club.book'), pdf = path.join(dir, 'x.pdf'); books.save(file); eq([fs.readFileSync(file, 'utf8') === books.text, desk.dirty], [true, false]); books.invoice('F2026-02', pdf); check(fs.statSync(pdf).size > 3000); books.pdf('income', pdf, { by: 'quarter' }); check(fs.statSync(pdf).size > 3000);
    const csv = path.join(dir, 'none.csv'); fs.writeFileSync(csv, 'date,what,amount\n2026-11-02,Rope Shop,-12.00\n2026-11-14,Rope Shop,-3.00\n'); check(/currency/.test(books.bank(csv)), books.bank());
    books.answer({ currency: 'EUR' }); check(/Which account of the book/.test(books.bank()), books.bank()); books.answer({ [books.questions[0].id]: 'Assets:Bank' }); eq(books.questions.length, 2);
    books.answer({ [books.questions[0].id]: { answer: 'Expenses:Repairs', always: true } }); eq(books.questions.length, 0, 'the rule holds for the other line too'); check(/2 entries added/.test(books.enter()), text('#status')); eq(books.steps.length > 5, true);
    fs.writeFileSync(file, `${fs.readFileSync(file, 'utf8')}; somebody else\n`); throws(() => books.save(), /changed by somebody else/); check(/^Undone: /.test(books.undo()), 'undone'); throws(() => books.open(pdf), /is no book/);
});
fs.rmSync(dir, { recursive: true, force: true });
test('new books: a currency of one\'s own, the usual categories, and a new one where it is needed', () => {
    globalThis.confirm = () => true;
    pick('#file', 'New book'); frames(3);
    pick('#file', 'Your details'); typeInto('#f-currency', 'gbp'); typeInto('#f-name', 'Ann Vale'); clickOn('#dialog button.main'); frames(4);
    eq([desk.book.currency, desk.book.account('Assets:Bank').currencies], ['GBP', ['GBP']]); eq(desk.book.problems, []);
    pick('#new', 'Opening balance'); typeInto('#f-sum', '1,200'); clickOn('#dialog button.main'); frames(4); eq(desk.book.balance('Assets:Bank'), 120000);
    pick('#new', 'Money spent'); typeInto('#f-sum', '86.40'); typeInto('#f-payee', 'Clay and Co');
    const shown = [...document.querySelector('#f-what').options].map((o) => o.textContent); check(shown.includes('Materials') && !shown.some((x) => /Owed/.test(x)), shown.join(', '));
    setValue('#f-what', '+'); frames(1); typeInto('#f-what-new', 'glazes'); shot('books_category'); clickOn('#dialog button.main'); frames(4);
    eq(desk.book.entries[1].postings.map((p) => [p.account, p.amount, p.currency]), [['Expenses:Glazes', 8640, 'GBP'], ['Assets:Bank', -8640, 'GBP']]); eq(desk.faults, []);
    pick('#file', 'Your details'); check(document.querySelector('#f-currency').disabled, 'what is written down keeps its currency'); press('Escape'); frames(2);
});
test('an invoice of new books asks for one\'s own details until they are there', () => {
    globalThis.confirm = () => true;
    pick('#file', 'New book'); frames(3);
    tell('invoice Mill Bakery 3 hours at 45, 14 days');
    check(document.querySelector('#own-details'), 'offered at the invoice'); shot('own_details');
    clickOn('#own-details'); frames(2); typeInto('#f-name', 'Ann Vale'); typeInto('#f-city', 'Merrowan'); clickOn('#dialog button.main'); frames(4);
    check(!document.querySelector('#own-details'), 'and no more once they are there');
    check(text('.sheet, .paper, main, body').includes('Ann Vale'), 'they stand on the invoice');
});

done('books app');
