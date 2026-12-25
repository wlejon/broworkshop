// lib/ledger: books kept right, for a household, a club or a small firm. README.md has the
// whole of it.
//
//     import { audit, income, readBook, readBank, reconcile } from '/lib/ledger/index.js';
//     const book = readBook(fs.readFileSync('shop.book', 'utf8'));
//     const plan = reconcile(book, readBank(fs.readFileSync('june.csv'), { book }));
//     print(plan.text); plan.apply({ [plan.questions[0].id]: 'Expenses:Tools' });
//     print(audit(book).text); income(book, { year: 2026 }).save('income.pdf');
//     fs.writeFileSync('shop.book', book.text());

export { LedgerError, amountOf, money, plain, percentOf, times, allocate, periods, yearOf, addDays, addMonths, monthEnd } from './money.js';
export { Book, isCash, nameOf, readBook } from './book.js';
export { creditFor, findDocument, issue, keyOf, nextNumber, openDocuments, pay, putDocument, statusOf, totalsOf } from './documents.js';
export { invoiceElement, invoicePdf } from './page.js';
export { billFrom, missingFor, readUbl, toUbl } from './ubl.js';
export { readBank } from './bank/files.js';
export { accountFor, categories, reconcile } from './bank/match.js';
export { aging, balance, budget, cashFlow, income, postings, taxes } from './reports.js';
export { assetSchedule, depreciation, forecast, loan, loanEntry, recurring, writeOff } from './schedules.js';
export { reportPdf } from './paper.js';
export { saveSheets, workbookOf } from './sheets.js';
export { cashFigure, figureOf, forecastFigure } from './figures.js';
export { audit } from './audit.js';
