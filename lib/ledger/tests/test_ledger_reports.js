// Reports, schedules, spreadsheets, paper, data and the audit, on the examples and by hand.
//
// Run: bash scripts/validate.sh --tests lib/ledger
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { aging, audit, balance, billFrom, budget, cashFlow, depreciation, findDocument, forecast, forecastFigure, income, invoiceElement, invoicePdf, issue, loan, loanEntry, missingFor, putDocument, readBank, readBook, readUbl, reconcile, recurring, reportPdf, taxes, toUbl, totalsOf, workbookOf, writeOff } from '/lib/ledger/index.js';
import { asNumber } from '/lib/ledger/money.js';
import { CLUB, club } from '/lib/ledger/examples/club.js';
import { shop } from '/lib/ledger/examples/shop.js';

const values = (r, label) => r.row(label).values;

test('the club: balance and income', () => {
    const b = club();
    eq([b.problems, audit(b).map((f) => f.what)], [[], []]);
    // 120 CHF left: booked 1,065.00 - 880 x 1.06 = 132.20, worth 120 x 1.04 = 124.80.
    const s = balance(b, { on: '2026-12-31', beside: ['2025-12-31'] });
    eq([values(s, 'Assets'), values(s, 'Assets:Trip money'), values(s, 'Equity:Members')], [[787800, 563000], [12480, 0], [563000, 563000]]);
    eq([values(s, 'Result of this year'), values(s, 'Gains by exchange'), values(s, 'Liabilities and equity')], [[225540, 0], [-740, 0], [787800, 563000]]);
    check(/CHF of 2026-12-31/.test(s.notes[0]), s.notes[0]);
    const g = b.gains('2026-12-31');
    eq([g.realised, g.unrealised], [-440, -300]); // 932.80 for what cost 937.20; 124.80 for what cost 127.80
    const i = income(b, { year: 2026, by: 'quarter' });
    eq([i.columns.map((c) => c.label), values(i, 'Income'), values(i, 'Expenses')], [['2026 Q1', '2026 Q2', '2026 Q3', '2026 Q4', 'All'], [390000, 41250, 228000, 0, 659250], [120000, 94430, 219280, 0, 433710]]);
    eq(values(i, 'Result')[4], 224800);
    check(/Income +3,900\.00 +412\.50 +2,280\.00 +0\.00 +6,592\.50/.test(i.text), i.text);
    eq(income(readBook(b.text()), { year: 2026, by: 'quarter' }).text, i.text, 'the same text, the same report');
});

test('the club: cash and budget', () => {
    const b = club(), c = cashFlow(b, { year: 2026 });
    eq([values(c, 'Cash at the start'), values(c, 'Change'), values(c, 'Rates of other currencies'), values(c, 'Cash at the end')], [[323000], [225540], [-740], [547800]]);
    const r = budget(b, { year: 2026 });
    eq([values(r, 'Income:Fees'), values(r, 'Expenses:Boathouse'), values(r, 'Result')], [[480000, 468000, -12000, '98%'], [240000, 246000, 6000, '103%'], [216000, 225540, 9540, '']]);
    eq(r.drivers.map((d) => d.effect), [41250, -26000, 24000, -12000, -8430, -6000, -3280]);
    check(/95\.40 EUR better than the budget/.test(r.notes[0]), r.notes[0]);
    check(/Expenses:Repairs is 84\.30 EUR over its budget of 600\.00 EUR: mostly in 2026-04 \(634\.30 EUR\)/.test(r.drivers.find((d) => d.account === 'Expenses:Repairs').sentence), r.drivers.map((d) => d.sentence).join('\n'));
    eq(writeOff(b, '2026-12-31').length, 12);
    eq([b.balance('Assets:Boats written off'), writeOff(b, '2026-12-31').length], [-24000, 0]);
    throws(() => budget(b, { from: '2026-01-15', to: '2026-02-28' }), /whole months/);
});

test('loans to the cent', () => {
    const l = loan({ principal: '10000.00', rate: '6', payments: 12, start: '2026-01-31' });
    eq([l.payment, l.rows[0], l.rows[1].interest], [86066, { n: 1, date: '2026-02-28', payment: 86066, interest: 5000, principal: 81066, left: 918934 }, 4595]);
    eq([l.rows.reduce((s, r) => s + r.principal, 0), l.rows[11].left, l.rows[2].date], [1000000, 0, '2026-04-30']);
    near(l.rows[11].payment, 86066, 12, 'the last takes what rounding left');
    eq(loan({ principal: '1200.00', rate: '12', payments: 3, start: '2026-01-01', kind: 'linear' }).rows.map((r) => [r.interest, r.principal]), [[1200, 40000], [800, 40000], [400, 40000]]);
    eq(loan({ principal: '1000.00', rate: '12', payments: 2, start: '2026-01-01', kind: 'interest' }).rows.map((r) => r.payment), [1000, 101000]);
    eq(loan({ principal: '1000.00', rate: '3.65', payments: 1, start: '2026-01-31', days: 'actual/365' }).interest, 280); // 28 days
    eq(loan({ principal: '100.00', rate: '0', payments: 3, start: '2026-01-01' }).rows.map((r) => r.payment), [3333, 3333, 3334]);
    throws(() => loan({ principal: '1000.00', rate: '24', payments: 12, start: '2026-01-01', payment: '10.00' }), /does not cover the interest/);
});

test('depreciation', () => {
    const d = depreciation({ cost: '100.00', months: 3, from: '2026-01-20' });
    eq(d.rows.map((r) => [r.date, r.amount]), [['2026-02-28', 3333], ['2026-03-31', 3334], ['2026-04-30', 3333]]);
    const e = depreciation({ cost: '1000.00', months: 24, from: '2026-01-01', method: 'declining', rate: '20' });
    eq([e.rows[11].total, e.rows[23].total], [20000, 36000]);
});

test('what is open, by age, and tax', () => {
    const b = readBook(`${CLUB}tax high 21%\n    sales: Liabilities:VAT\naccount Liabilities:VAT\n`), line = (price) => [{ price, text: 'Hire of the hall', to: 'Income:Grants', tax: 'high' }];
    issue(b, { date: '2026-10-01', party: 'Ann', days: 14, lines: line('100.00') });
    issue(b, { date: '2026-12-01', party: 'Bo', days: 14, lines: line('200.00') });
    issue(b, { date: '2026-12-20', party: 'Ann', days: 30, lines: line('50.00') });
    const a = aging(b, { on: '2026-12-31' });
    eq(a.rows.map((r) => [r.label, r.values]), [['Bo', [0, 24200, 0, 0, 0, 24200]], ['Ann', [6050, 0, 0, 12100, 0, 18150]], ['All', [6050, 24200, 0, 12100, 0, 42350]]]);
    eq(a.notes.length, 1, 'all that is on the account belongs to a document');
    const t = taxes(b, { from: '2026-10-01', to: '2026-12-31' });
    eq([values(t, 'On what was sold'), values(t, 'Owed on balance')], [[35000, 7350], [null, 7350]]);
});

test('a workbook of formulas has the same amounts', () => {
    const b = club(), reports = [balance(b, { on: '2026-12-31', beside: ['2025-12-31'] }), income(b, { year: 2026, by: 'quarter' }), cashFlow(b, { year: 2026 }), budget(b, { year: 2026 })], l = loan({ principal: '10000.00', rate: '6', payments: 12, start: '2026-01-31' }), wb = workbookOf(b, reports, { loans: { 'A loan': l } });
    let formulas = 0;
    for (const r of reports) {
        const s = wb.sheet(r.title);
        r.rows.forEach((row, j) => row.values.forEach((v, i) => {
            if (typeof v !== 'number') return;
            const ref = `${String.fromCharCode(66 + i)}${6 + j}`;
            near(s.get(ref), asNumber(v, 'EUR'), 1e-6, `${r.title} ${row.label} ${ref} ${s.cell(ref).formula}`);
            if (s.cell(ref).formula) formulas++;
        }));
    }
    check(formulas > 80, `${formulas} formulas`);
    eq(wb.calculate({ all: true }).unsupported, []);
    l.rows.forEach((r, i) => near(wb.sheet('A loan').get(`F${6 + i}`), r.left / 100, 1e-6, `after payment ${r.n}`));
    eq(wb.sheets.map((s) => s.name), ['Balance', 'Income and expenses', 'Cash flow', 'Budget and actual', 'A loan', 'Postings']);
});

test('invoices as data and back', () => {
    const { book } = shop(), all = book.documents.filter((d) => d.kind === 'invoice');
    const mine = readBook('currency EUR\naccount Liabilities:Payable\naccount Assets:VAT\naccount Expenses:Parts\ntax standard 21%\n    purchases: Assets:VAT\ntax reduced 9%\n    purchases: Assets:VAT\n');
    for (const d of all.slice(0, 40)) {
        eq(missingFor(book, d), []);
        const bill = putDocument(mine, billFrom(mine, toUbl(book, d), { to: 'Expenses:Parts' })), a = totalsOf(book, d), b = totalsOf(mine, bill);
        eq([b.net, b.tax, b.total, bill.party, bill.meta.due], [a.net, a.tax, a.total, 'Rosewood Cycles', d.meta.due], d.number);
    }
    check(all.slice(0, 40).some((d) => d.meta.less), 'one with a discount among them');
    const xml = toUbl(book, all[0]), u = readUbl(xml);
    eq([u.number, u.currency, u.buyer.name, u.about.iban], [all[0].number, 'EUR', all[0].party, 'NL91ABNA0417164300']);
    check(xml.indexOf('<cac:TaxTotal>') < xml.indexOf('<cac:LegalMonetaryTotal>') && xml.indexOf('<cac:LegalMonetaryTotal>') < xml.indexOf('<cac:InvoiceLine>'), 'the order of the schema');
    // A sum that is not its lines' is not booked.
    throws(() => billFrom(mine, xml.replace(/<cbc:TaxInclusiveAmount currencyID="EUR">[^<]*/, '<cbc:TaxInclusiveAmount currencyID="EUR">1.00'), { to: 'Expenses:Parts' }), /says it comes to 1\.00 EUR/);
    const c = club();
    eq(missingFor(c, findDocument(c, 'F2026-01')), []);
    check(/<cbc:ID>O<\/cbc:ID>/.test(toUbl(c, findDocument(c, 'F2026-01'))), 'not subject to tax');
    issue(c, { date: '2026-11-01', party: 'Nobody', lines: [{ price: '1.00', text: 'x', to: 'Income:Fees' }] });
    throws(() => toUbl(c, findDocument(c, 'F2026-02')), /Nobody is not among the parties/);
});

test('paper', () => {
    const { book } = shop(), d = book.documents.find((x) => x.kind === 'invoice' && x.meta.less), t = totalsOf(book, d), el = invoiceElement(book, d), said = el.textContent;
    check(said.includes(d.number) && said.includes(d.party) && said.includes(book.money(t.total)) && !/undefined|NaN|null/.test(said), said);
    const bytes = invoicePdf(book, d);
    eq(String.fromCharCode(...bytes.slice(0, 5)), '%PDF-');
    const r = income(book, { year: 2026, by: 'month' }), pdf = reportPdf([r, budget(book, { year: 2026 })]);
    check(pdf.length > 10000, `${pdf.length} bytes`);
    check(r.element.querySelector('table') && r.element.textContent.includes('Income and expenses'));
});

test('the audit finds what was done to a book', () => {
    const { book } = shop(), clean = audit(book, { on: '2026-12-31' });
    eq(clean.filter((f) => f.severity === 'error').map((f) => f.what), []);
    const text = book.text(), first = book.entries.find((e) => e.payee === 'Hammer House');
    // One closed entry is raised by a cent on both sides, an invoice is torn out, a bill entered again under nearly its number.
    const worse = readBook(text.replace(/\b182\.40 EUR/g, '182.41 EUR').replace(/\n[\d-]+ invoice 2026-003 [\s\S]*?\n\n/, '\n'));
    const b = worse.documents.find((d) => d.kind === 'bill' && d.date > '2026-10-01');
    putDocument(worse, { ...b, number: `0${b.number}` });
    worse.add({ date: '2026-12-29', payee: 'Corner', flag: '!', postings: [['Expenses:Tools', '100.00'], ['Assets:VAT', '20.00'], ['Assets:Bank']] });
    const a = audit(worse, { on: '2026-12-31' }), has = (fault, re) => check(a.some((f) => f.fault === fault && re.test(f.what)), `${fault} ${re}\n${a.text}`);
    eq([first.date, a.ok], ['2026-02-11', false]);
    has('closed', /2026-02-11 Hammer House \(line \d+\) was added or changed after the book was closed to 2026-03-31/);
    has('closed', /gone or changed/);
    has('number-gap', /Number 2026-003 is missing between 2026-002/);
    has('payment', /'2026-003', and there is no such document/);
    has('bill-twice', /has the number of/);
    has('tax-sum', /20\.00 EUR of tax on 100\.00 EUR; 21% is 21\.00 EUR and 9% is 9\.00 EUR/);
    has('in-question', /Corner/);
    has('balance', /Assets:Bank should hold/);
    const c = club();
    putDocument(c, { kind: 'invoice', date: '2026-04-01', number: 'F2026-04', party: 'X', meta: { total: '11.00' }, lines: [{ price: '10.00', text: 'x', to: 'Income:Fees' }] });
    const f = audit(c);
    check(f.some((x) => /Numbers F2026-02 to F2026-03 are missing/.test(x.what)) && f.some((x) => /is for 11\.00 EUR on paper, and its lines come to 10\.00 EUR/.test(x.what)), f.text);
    const abroad = audit(readBook('title Abroad\ncurrency EUR\n\naccount Assets:Dollars  USD\naccount Assets:Bank  EUR\n\n2026-01-01 rate USD 0.90 EUR\n\n2026-01-02 * Exchange\n    Assets:Dollars   100.00 USD @@ 90.00 EUR\n    Assets:Bank\n'), { on: '2026-06-30' });
    check(abroad.some((x) => x.fault === 'old-rate' && /^100\.00 USD is valued on 2026-06-30 at the rate of 2026-01-01, 180 days old/.test(x.what)), abroad.text);
});

test('the shop: a year, and its December from the bank', () => {
    const { book, december, loan: van } = shop(), again = shop();
    eq(book.text(), again.book.text(), 'the same seed, the same book');
    check(book.text() !== shop({ seed: 8 }).book.text(), 'another seed, another');
    eq(readBook(book.text()).text(), book.text());
    book.add(loanEntry(van.rows[11], { payee: 'Harbour Bank', from: 'Assets:Bank', loan: 'Liabilities:Van loan', interest: 'Expenses:Interest' }));
    const [s] = readBank(december, { book }), plan = reconcile(book, [s]), left = plan.questions, posters = left.find((q) => /LANTERN PRINT/.test(q.question));
    eq([s.questions, s.problems, s.account], [[], [], 'NL91ABNA0417164300']);
    check(plan.count('pay') >= 5 && plan.count('match') === 1 && posters && left.length <= 6, plan.text);
    check(/CITY PROPERTIES -> Expenses:Rent: all 11 earlier ones/.test(plan.text), plan.text);
    const said = plan.apply({ [posters.id]: 'Expenses:Tools' });
    eq(said.left.length, left.length - 1);
    if (!said.left.length) eq(book.balance('Assets:Bank', { to: s.to }), s.closing);
    eq(reconcile(book, [s]).count('seen'), s.lines.length - said.left.length);
});

test('cash ahead', () => {
    const { book } = shop(), on = '2026-11-30', r = recurring(book, on), f = forecast(book, { on, months: 4, runs: 500 });
    for (const who of ['City Properties', 'Northsea Insurance', 'Noor Hadley', 'Harbour Bank']) check(r.some((x) => x.payee === who), `${who} comes back every month`);
    eq([r.find((x) => x.payee === 'City Properties').amount, f.rows.map((x) => x.month)], [-85000, ['2026-12', '2027-01', '2027-02', '2027-03']]);
    check(f.rows.every((x) => x.low <= x.middle && x.middle <= x.high) && f.rows[3].high - f.rows[3].low > f.rows[0].high - f.rows[0].low, f.text);
    eq(f.text, forecast(book, { on, months: 4, runs: 500 }).text, 'the same seed, the same forecast');
    eq(forecastFigure(f).check().filter((x) => x.severity === 'error').map((x) => x.what), []);
    throws(() => forecast(club(), { on: '2026-02-15' }), /three whole months/);
});

done('lib/ledger reports');
