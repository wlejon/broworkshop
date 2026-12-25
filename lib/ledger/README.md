# lib/ledger

Books in double entry for a household, a club or a small firm, kept as one text file that a person can read and an agent can keep right.

```js
import { audit, balance, income, readBank, readBook, reconcile } from '/lib/ledger/index.js';

const book = readBook(fs.readFileSync('shop.book', 'utf8'));
const plan = reconcile(book, readBank(fs.readFileSync('june.csv'), { book }));   // CSV, OFX, QFX, CAMT.053, MT940
print(plan.text);                                        // each line, what it is and why
plan.apply({ [plan.questions[0].id]: 'Expenses:Tools' });   // what is not sure was asked
print(audit(book).text);                                 // what does not agree, in sentences
income(book, { year: 2026, by: 'quarter' }).save('income.xlsx');
fs.writeFileSync('shop.book', book.text());
```

It gives no tax advice. Rates, categories and rounding are what the book says; none is assumed.

## Money

An amount is a whole number of its currency's smallest unit (`1250` is 12.50 EUR). Text is read as written: `'12.50'`. A number with a fraction is refused, as is `'1.005'` euro. Rates, prices and percentages are decimals as text, worked with as fractions of BigInts and rounded once, halves away from zero. Digits after the point are ISO 4217's; `unit KG 3` declares others.

## The file

```
title Rosewood Cycles
currency EUR
year 01-01
numbers {year}-###

account Assets:Bank  EUR
    iban: NL91ABNA0417164300
account Assets:Receivable
    for: invoices
account Income:Repairs

tax high 21%
    sales: Liabilities:VAT
    purchases: Assets:VAT
party Jansen Cycling Club
    address: 3 Mill Lane
rule Expenses:Van  fuel

2026-01-01 rate USD 0.9213 EUR
2026-01-01 budget Expenses:Rent  850.00 EUR monthly

2026-01-05 * City Properties | Rent for January
    Expenses:Rent    850.00 EUR
    Assets:Bank     -850.00 EUR

2026-02-03 invoice 2026-014 Jansen Cycling Club
    due: 2026-03-05
    to: Income:Repairs
    - 2 x 45.00  Full service  tax high  less 10%

2026-02-20 * Jansen Cycling Club
    pays: 2026-014
    Assets:Bank      98.01 EUR
    Assets:Receivable

2026-02-28 balance Assets:Bank  1,204.50 EUR
2026-03-31 close
    k3f0 9a1z
```

- What begins at the margin begins something; lines set in belong to it. An account, a description and what follows are parted by **two spaces**. `;` starts a comment.
- Accounts are under `Assets`, `Liabilities`, `Equity`, `Income` or `Expenses`. What is had and spent is positive, what is owed and earned negative. One amount of an entry may be left out.
- `*` is settled, `!` is in question. `100.00 USD @ 0.92 EUR` has a price each, `@@ 92.00 EUR` one for all.
- `budget` is monthly, quarterly, yearly (both spread over their months) or once, positive for income too. A later line of the same account takes its place.
- `balance` says what an account holds at the end of a day. `close` keeps four letters for each entry since the last close, by which a later change is found and named; they cover its day, accounts, amounts and what it pays, not its words.
- Meta lines are `name: value`. Read here: `iban`, `number`, `cash: yes`, `flow`, `for: invoices` and `for: bills`, `below: yes` of an account; those of documents and assets are below.

`readBook` never throws over a line: `book.problems` has a sentence for each, and what does not hold counts nowhere. `book.text()` writes one form in the order of the days, and refuses while there are lines it could not read. `book.add({ date, payee, note, postings: [['Expenses:Rent', '850.00'], ['Assets:Bank']] })` throws when an entry does not hold, or its day is closed.

`book.gains(day)` has gains and losses by exchange at average cost, realised and not; `book.standing(day)` every account as booked and as worth.

## Banks

`readBank(bytes, { book, currency, answers })` gives statements `{ account, currency, opening, closing, lines, problems, questions, how }`. With `book`, a file that does not say its currency has that of the book's account, or asks where its cash is in several. Where a file has balances, the lines are held against them.

A CSV's columns are found by what they hold: a balance that is each time the one before and the amount proves both; the order of day and month comes from a 13th or later, or from days that follow one another in one order only. `how` says what decided. What nothing decides (03/04, unsigned amounts, 1.234) is in `questions`, and there are no lines until `answers` has it: `{ days: 'dmy' | 'mdy', point, sign: 'in' | 'out', amount, balance, date, payee }`.

`reconcile(book, statements)` tries, in this order: read before, an entry that is there, a transfer between own accounts, the payment of an invoice or bill, a `rule`, what earlier ones of the same payee or word went to. It books alone only where one answer stands: two or more earlier ones of a payee that all agree, a word that went to one account three times and to no other, an invoice named by its number and not overpaid, or one of the same name and just the sum. Everything else is a question with options; a line not answered is not booked. Booked lines are known again by `bank:` in their entry.

## Invoices and bills

`issue(book, { date, party, days, meta, lines })` takes the next number and refuses a day before the last one's. `creditFor(book, invoice, date, lines)` credits all or part, `putDocument` takes a supplier's bill (`kind: 'bill'`), `pay(book, { date, account, amount, documents })` books a payment, also in part. `statusOf(book, doc, day)` says what is open. Documents are booked by themselves; their entries are in `book.entries`, not in the file.

A document may say `due`, `to`, `less` (`5%` or an amount), `currency`, `prices: with tax`, `rounding: line`, `for`, `order`, `note`, `account`, and a bill `total` and `tax` as on paper, which `audit` checks. Quantity times price is rounded a line. Tax is rounded once on the sum of each rate; with `rounding: line`, on each line. `totalsOf(book, doc).rule` says which. A tax with no `purchases:` account stays in the cost.

`invoicePdf(book, doc, { path, words, logo, accent })` prints a page; `words` puts another language in place of the English. `toUbl(book, doc)` writes UBL 2.1 as EN 16931 fills it, after `missingFor` finds nothing missing; `billFrom(book, xml, { to })` reads a supplier's, and refuses one whose lines do not come to its total.

**Not checked:** the UBL was written from knowledge of the norm. It has not been held against the XSD, the norm's Schematron rules, or a country's own (Peppol BIS, XRechnung, NLCIUS), some of which ask for more; `customization` and `profile` set their identifiers. Charges, deliveries, other payment means than a transfer, and attachments are not written. Validate a file before relying on it.

## Reports

| Call | What |
|---|---|
| `balance(book, { on, beside })` | what there is and what is owed, other days next to it |
| `income(book, { from, to, year, by })` | income and expenses, `by` month, quarter or year |
| `cashFlow(book, { year })` | cash by the account on its other side; `flow: investing` under an account moves it |
| `budget(book, { year })` | budget and actual; `drivers` and the notes say which accounts, months and payees make the difference |
| `aging(book, { on, side })` | what is open by days overdue, `side` `sales` or `purchases` |
| `taxes(book, { from, to })` | tax on documents by rate; figures, not a return |
| `loan({ principal, rate, payments, start, kind, days })` | exact schedule: `annuity`, `linear`, `interest` |
| `depreciation(...)`, `writeOff(book, day)` | an `asset`'s schedule (`cost`, `rest`, `months`, `method`, `rate`, `expense`, `less`), and its entries booked |
| `forecast(book, { months })` | cash ahead: monthly payments found in the book, open documents paid as late as others were, the rest drawn from past months; `low` to `high` holds four runs of five |

A report has `rows`, `notes`, `text`, `element` and `save('x.pdf' | 'x.xlsx' | 'x.txt')`. `reportPdf([reports], { path, more })` puts several in one file, `workbookOf(book, reports, { loans, forecast })` in one workbook. There, amounts are SUMIFS formulas over a sheet of all postings; revaluations by exchange, budgets, open documents and forecasts are values. Spreadsheet numbers are binary, so the book counts and not the workbook. `figureOf(report)`, `cashFigure` and `forecastFigure` are `lib/figure` figures.

## The audit

`audit(book, { on })` is a list of `{ fault, severity, what, line, item }`, worst first, with `ok` and `text`: `unread unusable unbalanced balance closed number-gap number-twice number-order bill-twice entry-twice document-sum tax-sum payment overpaid due credit below-nothing round overdue in-question old-rate no-rate future`.

## Files

`money.js` amounts and days, `text.js` the file, `book.js`, `documents.js`, `bank/` (`files.js`, `csv.js`, `match.js`), `reports.js`, `schedules.js`, `figures.js`, `sheets.js`, `paper.js`, `page.js`, `ubl.js`, `xml.js`, `audit.js`.

Examples: `examples/club.js` (a rowing club, as text), `examples/shop.js` (a bicycle repair shop's year from a seed; all in it, its tax rates too, is made up), `examples/make.js` writes both as files. Tests: `tests/`.
