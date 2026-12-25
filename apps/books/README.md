# Books

The books of a household, a club or a small firm, over `lib/ledger`. Run it with `bro apps/books`, or
`bro apps/books shop.book`. It gives no tax advice: rates are those the book has. Without a book named it
begins with new books, the ones opened last, and two examples.

A book is one text file. **Overview** shows what there is, what is owed, twelve months side by side, and what needs
attention, each leading to where it is. **Transactions** has the accounts at the left, with what is on them at the end of
the chosen month, and the month's entries. **+ New** has a form for an invoice, a bill, money spent, received or moved, a
customer, an account and what an account held at the start; a name that was there before brings its category and tax with it. *Your details* in the
book's menu, with the currency, stand at the head of an invoice.

- **The bank.** Drop its file on the page (CSV, OFX, QFX, CAMT.053, MT940), or press *Import from bank*. Reading
  books nothing. What is recognised is listed (its reason when one points at it), and only the rest is asked, with the likely answers as
  buttons. *Always* makes a rule of an answer, which holds for the other lines at once. *Add* enters what is
  sure and what was answered; what was not stays asked. Lines read before are known again.
- **Quick entry** at the top takes a sentence: `invoice Mill Bakery 12 hours at 60 and 3 loaves at 4.50, 14 days`. An
  invoice may also say, each after a comma, `tax high`, `no tax`, `prices with tax`, `less 5%`, `to Income:Repairs`,
  `on 3 March`, `due 31 March`, `order 123`, `note ...`. Account, tax and term are those the same thing had before,
  which is then said; where there is nothing to go by it is asked, never assumed. Other forms: `2026-014 is paid`,
  `credit 2026-014`, `spent 45.20 at Hammer House on tools`, `received 50 from Aunt Mary for fees`,
  `party ..., address ...`, `fuel goes to Expenses:Van`, `account ...`, `budget 200 a month for rent`,
  `Cash holds 232.50 on 30 June`, `close to 2026-03-31`. What an account holds before the
  book has anything on it is what it begins with. What fits none (`words.js`) is refused.
  What one says without knowing how books are kept is put into these forms first (`wishes.js`): `bought paint for 45`,
  `paid rent 800 yesterday`, `invoice Anna 300`, `Anna paid`, `I have 1000 in the bank`, `withdrew 100`, `I owe Carl 60 for wood`,
  and of the last one `no, it was 54`. What can be meant in two ways is asked, with a button for each.
- **Questions** go in the same field: `who owes me money?`, `how much did I spend on tools last month?`, `what is in the
  bank?`, `is 2026-014 paid?`, `how am I doing?`. The answer comes up under it (`asks.js`), with *Show* to where it stands.
- **Invoices and bills** shows how each stands, an invoice as it is printed, and saves it as PDF or UBL.
- **Reports** are pages, saved as PDF or as a workbook with formulas.
- **Text** is the file itself, to be changed by hand.

Undo and Redo go through every step, reading and answering the bank's file and opening another book among them. A
file that somebody else changed since it was opened is not written over.

An agent drives the page through `books`: `books.describe()`, `books.say(sentence)`, `books.bank(path)`,
`books.answer({ id: 'Expenses:Tools' })`, `books.enter()`, `books.report('income', { year: 2026 })`,
`books.invoice('2026-014', 'out.pdf')`, `books.change((book) => ...)`, `books.undo()`, `books.save()`; `agent.js` has
all of it. Each step is one a person sees and can take back.

`desk.js` is the open book without a page, `words.js` the sentences, `asks.js` the questions, `forms.js` the forms, `views.js` what is drawn, `main.js` the page.

`bash scripts/validate.sh apps/books` runs the tests.
