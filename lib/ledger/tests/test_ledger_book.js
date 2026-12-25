// The book itself: exact money, the text, balances, currencies, closing, invoices.
//
// Run: bash scripts/validate.sh --tests lib/ledger
import { check, done, eq, test, throws } from '/lib/kit/test.js';
import { allocate, amountOf, creditFor, findDocument, issue, money, openDocuments, pay, percentOf, periods, plain, putDocument, readBook, statusOf, totalsOf, yearOf, addMonths } from '/lib/ledger/index.js';
import { fraction, percentWithin, product, roundDiv } from '/lib/ledger/money.js';

test('money is exact', () => {
    eq([amountOf('1,204.50', 'EUR'), amountOf('-0.07', 'EUR'), amountOf('1250', 'JPY'), amountOf('1.234', 'KWD')], [120450, -7, 1250, 1234]);
    eq([plain(120450, 'EUR'), plain(-7, 'EUR'), money(1250, 'JPY'), plain(123456789, 'EUR', {}, false)], ['1,204.50', '-0.07', '1,250 JPY', '1234567.89']);
    throws(() => amountOf('1.005', 'EUR'), /more digits/);
    throws(() => amountOf('12,50', 'EUR'), /not an amount/);
    throws(() => amountOf(0.1, 'EUR'), /binary fraction/);
    throws(() => amountOf('99999999999999999', 'EUR'), /exactly/);
    throws(() => amountOf('1', 'points'), /no currency/);
    eq(amountOf('1.250', 'KG', { KG: 3 }), 1250);
    // 1.005 x 100 is 100.4999... in binary; here it is 100.50, and rounds up.
    eq([product('1.005', '1', 2), product('3', '0.335', 2)], [101, 101]);
    eq([percentOf(1050, '21'), percentOf(-1050, '21')], [221, -221]); // 220.5
    eq(percentWithin(12100, '21'), 2100);
    eq(['half-up', 'half-even', 'down', 'up'].map((m) => Number(roundDiv(5n, 2n, m))), [3, 2, 2, 3]);
    eq([allocate(1000, [1, 1, 1]), allocate(100, [0, 0]), allocate(-101, [3, 7])], [[333, 334, 333], [100, 0], [-30, -71]]);
    eq(fraction('0.9213').map(String), ['9213', '10000']);
});

test('days', () => {
    eq([addMonths('2026-01-31', 1), addMonths('2024-01-31', 1), addMonths('2026-03-15', -3)], ['2026-02-28', '2024-02-29', '2025-12-15']);
    eq(periods('2026-01-15', '2026-04-10', 'quarter').map((p) => [p.from, p.to, p.label]), [['2026-01-15', '2026-03-31', '2026 Q1'], ['2026-04-01', '2026-04-10', '2026 Q2']]);
    eq(yearOf('2026-02-10', '04-01'), { from: '2025-04-01', to: '2026-03-31' });
    eq(periods('2025-04-01', '2026-03-31', 'year', '04-01').map((p) => p.label), ['2025/26']);
});

const HOME = `; our household
title Home
currency EUR

account Assets:Bank  EUR
account Assets:Dollars  USD
account Equity:Opening
account Income:Salary
account Expenses:Food
account Expenses:Bank charges

2026-01-01 rate USD 0.90 EUR
2026-02-01 rate USD 0.95 EUR
2026-03-01 rate USD 0.80 EUR

2026-01-01 * Opening
    Assets:Bank      1,000.00 EUR
    Equity:Opening

; paid by hand
2026-01-15 * Baker | Bread, and a cake
    Expenses:Food     12.35
    Assets:Bank      -12.35  ; the blue card
2026-01-20 * Exchange
    Assets:Dollars   100.00 USD @@ 91.00 EUR
    Expenses:Bank charges   2.00
    Assets:Bank
2026-01-31 balance Assets:Bank  894.65 EUR
2026-02-10 * Exchange
    Assets:Dollars   -40.00 USD @ 0.95 EUR
    Assets:Bank       38.00
`;

test('the text', () => {
    const b = readBook(HOME);
    eq(b.problems, []);
    eq(b.balance('Assets:Bank', { to: '2026-01-31' }), 89465); // 1000 - 12.35 - 91 - 2
    eq(b.assertions().map((a) => a.ok), [true]);
    const once = b.text(), again = readBook(once);
    eq(again.text(), once, 'written, read and written it is the same');
    check(/; paid by hand\n2026-01-15 \* Baker \| Bread, and a cake\n/.test(once) && /-93\.00 EUR/.test(once) && /; the blue card/.test(once) && /^; our household/.test(once), once);
    eq(again.balance('Assets', { currency: 'EUR' }), b.balance('Assets', { currency: 'EUR' }));
    // Everything together is nothing, in each currency that has no price between.
    eq([...b.standing().values()].reduce((s, o) => s + o.booked, 0), 0);
});

test('what is wrong is said, and not lost', () => {
    const b = readBook(`${HOME}\n2026-03-01 * Shop\n    Expenses:Food  10.00\n    Assets:Bank  -9.00\n2026-02-30 * Nobody\n2026-03-02 * Shop\n    Expenses:Fod  1.00\n    Assets:Bank\n`);
    const said = b.problems.map((p) => p.what);
    eq(said.length, 3);
    check(/1\.00 EUR too much is added/.test(said[0]) && /2026-02-30 is not a day/.test(said[1]) && /Expenses:Fod is not declared/.test(said[2]), said.join('\n'));
    throws(() => b.text(), /not understood and would be lost/);
    eq(b.balance('Expenses:Food'), 1235, 'what does not hold counts nowhere');
    const c = readBook(HOME);
    throws(() => c.add({ date: '2026-03-01', postings: [['Expenses:Food', '1.00'], ['Assets:Bank', '-1.01']] }), /does not balance/);
    throws(() => c.add({ date: '2026-03-01', postings: [['Assets:Dollars', '1.00', 'EUR'], ['Assets:Bank']] }), /holds USD, not EUR/);
});

test('gains and losses by exchange', () => {
    const b = readBook(HOME), g = b.gains('2026-03-01');
    // 100 USD cost 91.00; 40 of them, which cost 36.40, brought 38.00; 60 at 0.80 are 48.00 and cost 54.60.
    eq(g.rows, [{ side: 'Assets', currency: 'USD', held: 6000, cost: 5460, realised: 160, value: 4800, unrealised: -660 }]);
    eq([g.realised, g.unrealised, g.rounding, g.total], [160, -660, 0, -500]);
    const s = b.standing('2026-03-01').get('Assets:Dollars');
    eq([s.booked, s.value], [5300, 4800]);
    eq(b.exchange(9500, 'EUR', 'USD', '2026-02-15'), 10000, 'the other way round');
    throws(() => b.rateOn('2026-01-05', 'GBP'), /no rate from GBP to EUR/);
});

test('closing', () => {
    const b = readBook(HOME);
    b.close('2026-01-31');
    eq(b.closes[0].marks.length, 3);
    throws(() => b.add({ date: '2026-01-31', postings: [['Expenses:Food', '1.00'], ['Assets:Bank']] }), /closed to that day/);
    throws(() => b.close('2026-01-15'), /closed to 2026-01-31 already/);
    const c = readBook(b.text());
    eq([c.closedTo, c.closes[0].marks], ['2026-01-31', b.closes[0].marks]);
    b.assert('2026-02-28', 'Assets:Bank', '1.00');
    throws(() => b.close('2026-02-28'), /should hold 1\.00 EUR on 2026-02-28 and holds 932\.65 EUR/);
});

const SHOP = `currency EUR
numbers {year}-###
account Assets:Bank  EUR
account Assets:Receivable
account Assets:VAT
account Liabilities:Payable
account Liabilities:VAT
account Income:Repairs
account Income:Parts
account Expenses:Parts
tax high 21%
    sales: Liabilities:VAT
    purchases: Assets:VAT
tax low 9%
    sales: Liabilities:VAT
`;

test('what an invoice comes to', () => {
    const b = readBook(SHOP), lines = [{ quantity: '2', price: '45.00', text: 'Service', tax: 'high', less: '10%', to: 'Income:Repairs' }, { quantity: '3', price: '0.335', text: 'Washer', tax: 'high', to: 'Income:Parts' }, { quantity: '1', price: '12.50', text: 'Book', tax: 'low', to: 'Income:Parts' }];
    const d = issue(b, { date: '2026-02-03', party: 'Jansen Club', days: 30, lines }), t = totalsOf(b, d);
    eq([d.number, d.meta.due], ['2026-001', '2026-03-05']);
    // 90.00 - 9.00; 1.005 is 1.01; high: 82.01 x 21% = 17.2221; low: 12.50 x 9% = 1.125
    eq([t.lines.map((l) => l.amount), t.groups.map((g) => [g.base, g.tax]), t.net, t.tax, t.total], [[8100, 101, 1250], [[8201, 1722], [1250, 113]], 9451, 1835, 11286]);
    eq([b.balance('Assets:Receivable'), b.balance('Income:Repairs'), b.balance('Income:Parts'), b.balance('Liabilities:VAT')], [11286, -8100, -1351, -1835]);
    // Ten lines of 0.33 with 21%: 0.0693 each is 0.07 a line, 0.70; on the sum 3.30 it is 0.693, 0.69.
    const ten = (rounding) => totalsOf(b, { kind: 'invoice', meta: { rounding }, lines: Array.from({ length: 10 }, () => ({ quantity: '1', price: '0.33', text: 'x', tax: 'high' })) }).tax;
    eq([ten('line'), ten('total')], [70, 69]);
    // Prices with the tax in them: 121.00 is 100.00 and 21.00.
    const w = totalsOf(b, { kind: 'invoice', meta: { prices: 'with tax' }, lines: [{ quantity: '1', price: '121.00', text: 'x', tax: 'high' }] });
    eq([w.net, w.tax, w.total], [10000, 2100, 12100]);
    // A discount on the whole is shared by the rates: 10% of 200.00.
    const s = totalsOf(b, { kind: 'invoice', meta: { less: '10%' }, lines: [{ quantity: '1', price: '150.00', text: 'x', tax: 'high' }, { quantity: '1', price: '50.00', text: 'y', tax: 'low' }] });
    eq([s.discount, s.groups.map((g) => [g.base, g.tax]), s.total], [2000, [[13500, 2835], [4500, 405]], 21240]);
    throws(() => issue(b, { date: '2026-02-04', party: 'X', lines: [{ price: '1.00', text: 'x', tax: 'middle', to: 'Income:Parts' }] }), /tax 'middle', which the book does not know/);
    eq(readBook(b.text()).text(), b.text());
});

test('numbers, payments and credit notes', () => {
    const b = readBook(SHOP), sell = (date, price) => issue(b, { date, party: 'Jansen Club', days: 14, lines: [{ price, text: 'Service', to: 'Income:Repairs' }] });
    const one = sell('2026-02-01', '100.00'), two = sell('2026-02-05', '50.00');
    throws(() => sell('2026-02-04', '1.00'), /Numbers follow the days/);
    pay(b, { date: '2026-02-20', account: 'Assets:Bank', amount: '30.00', documents: ['2026-001'] });
    let s = statusOf(b, one, '2026-03-01');
    eq([s.open, s.state, s.days], [7000, 'overdue', 14]); // due 02-15
    eq(s.sentence, '2026-001 of 100.00 EUR is open for 70.00 EUR after 30.00 EUR, due 2026-02-15, 14 days ago.');
    const c = creditFor(b, one, '2026-02-25', [{ quantity: '1', price: '20.00', text: 'Goodwill', to: 'Income:Repairs' }]);
    eq([c.number, statusOf(b, one).open, statusOf(b, c).state], ['2026-003', 5000, 'settled']);
    // One payment for both, and 5.00 too much, which stays with the last.
    pay(b, { date: '2026-03-01', account: 'Assets:Bank', amount: '105.00', documents: ['2026-001', '2026-002'] });
    eq([statusOf(b, one).state, statusOf(b, two).open, b.balance('Assets:Receivable')], ['settled', -500, -500]);
    eq(openDocuments(b, { side: 'sales' }).map((x) => x.doc.number), ['2026-002']);
    const bill = putDocument(b, { kind: 'bill', date: '2026-02-10', number: '55812', party: 'Wheel Works', lines: [{ quantity: '4', price: '10.00', text: 'Tyres', tax: 'high', to: 'Expenses:Parts' }, { price: '10.00', text: 'Book', tax: 'low', to: 'Expenses:Parts' }] });
    // The low tax says no account to reclaim it on, so its 0.90 is cost.
    eq([b.balance('Liabilities:Payable'), b.balance('Expenses:Parts'), b.balance('Assets:VAT')], [-5930, 5090, 840]);
    throws(() => putDocument(b, { ...bill }), /in the book already/);
    eq(findDocument(b, '55812'), bill);
    pay(b, { date: '2026-02-12', account: 'Assets:Bank', documents: ['Wheel Works/55812'] });
    eq([statusOf(b, bill).state, b.balance('Liabilities:Payable')], ['settled', 0]);
    eq([...b.standing().values()].reduce((n, o) => n + o.booked, 0), 0);
});

done('lib/ledger book');
