// make.js: the examples as files to look at.
//
//   ../bro/build/Release/bro-headless.exe --grant declared,files lib-tests lib/ledger/examples/make.js
//
// Into tests/out/ledger: the club's and the shop's books, the shop's December as its bank sends
// it and what became of it, an invoice as PDF and as UBL, reports as PDF, a workbook.

import { aging, audit, balance, budget, cashFigure, cashFlow, findDocument, forecast, forecastFigure, income, invoicePdf, loanEntry, readBank, reconcile, reportPdf, saveSheets, taxes, toUbl, writeOff } from '../index.js';
import { club } from './club.js';
import { shop } from './shop.js';

const fs = require('fs'), path = require('path'), OUT = path.join(path.resolve(String(bro.appDir), '../tests/out'), 'ledger'), at = (name) => path.join(OUT, name);
fs.mkdirSync(OUT, { recursive: true });

const c = club();
writeOff(c, '2026-12-31');
fs.writeFileSync(at('club.book'), c.text());
reportPdf([income(c, { year: 2026, by: 'quarter' }), balance(c, { on: '2026-12-31', beside: ['2025-12-31'] }), budget(c, { year: 2026 }), cashFlow(c, { year: 2026 })], { path: at('club.pdf') });
console.log(`${budget(c, { year: 2026 }).text}\n\n${audit(c).text}\n`);

const { book, december, loan: van } = shop();
fs.writeFileSync(at('december.csv'), december);
book.add(loanEntry(van.rows[11], { payee: 'Harbour Bank', from: 'Assets:Bank', loan: 'Liabilities:Van loan', interest: 'Expenses:Interest' }));
const statements = readBank(december, { book }), plan = reconcile(book, statements), said = plan.apply(), on = '2026-12-31';
fs.writeFileSync(at('december.txt'), `${statements[0].how.join('\n')}\n\n${plan.text}\n\n${plan.questions.map((q) => `${q.question}\n    ${q.options.join(' / ')}`).join('\n')}\n\n${said.says}\n`);
fs.writeFileSync(at('shop.book'), book.text());

const doc = findDocument(book, '2026-040'), ahead = forecast(book, { on, months: 6 });
invoicePdf(book, doc, { path: at('2026-040.pdf'), on: doc.date });
fs.writeFileSync(at('2026-040.xml'), toUbl(book, doc));
const reports = [income(book, { year: 2026, by: 'month' }), balance(book, { on, beside: ['2025-12-31'] }), cashFlow(book, { year: 2026, by: 'quarter' }), budget(book, { year: 2026 }), aging(book, { on }), taxes(book, { from: '2026-10-01', to: on })];
reportPdf(reports, { path: at('shop.pdf'), more: [cashFigure(book, { from: '2026-01-01', to: on }), forecastFigure(ahead)] });
saveSheets(book, reports, at('shop.xlsx'), { loans: { 'Van loan': van }, forecast: ahead });
console.log(`${said.says}\n\n${reports.map((r) => r.text).join('\n\n')}\n\n${ahead.text}\n\n${audit(book, { on }).text}`);
