# Books

The books of a household, a club or a small firm, over `lib/ledger`. Run it with `bro apps/books`, or
`bro apps/books shop.book`. It gives no tax advice: rates are those the book has.

A book is one text file. The accounts stand at the left, with what is on them at the end of the chosen month; the
month's entries in the middle; at the right the last step, what was chosen, and what does not agree in the book.

- **The bank.** Drop its file on the page (CSV, OFX, QFX, CAMT.053, MT940), or press *Read a bank's file*. Reading
  books nothing. What is sure is listed with its reason, and only the rest is asked, with the likely answers as
  buttons. *From now on* makes a rule of an answer, which holds for the other lines at once. *Book* enters what is
  sure and what was answered; what was not stays asked. Lines read before are known again.
- **A sentence** in the field at the top: `invoice Mill Bakery 12 hours at 60 and 3 loaves at 4.50, 14 days`. An
  invoice may also say, each after a comma, `tax high`, `no tax`, `prices with tax`, `less 5%`, `to Income:Repairs`,
  `on 3 March`, `due 31 March`, `order 123`, `note ...`. Account, tax and term are those the same thing had before,
  which is then said; where there is nothing to go by it is asked, never assumed. Other forms: `2026-014 is paid`,
  `credit 2026-014`, `spent 45.20 at Hammer House on tools`, `received 50 from Aunt Mary for fees`,
  `party ..., address ...`, `fuel goes to Expenses:Van`, `account ...`, `budget 200 a month for rent`,
  `Cash holds 232.50 on 30 June`, `close to 2026-03-31`. What fits none (`words.js`) is refused with examples.
- **Invoices and bills** shows how each stands, an invoice as it is printed, and saves it as PDF or UBL.
- **Reports** are pages, saved as PDF or as a workbook with formulas.
- **Text** is the file itself, to be changed by hand.

Undo and Redo go through every step, reading and answering the bank's file and opening another book among them. A
file that somebody else changed since it was opened is not written over.

An agent drives the page through `books`: `books.describe()`, `books.say(sentence)`, `books.bank(path)`,
`books.answer({ id: 'Expenses:Tools' })`, `books.enter()`, `books.report('income', { year: 2026 })`,
`books.invoice('2026-014', 'out.pdf')`, `books.change((book) => ...)`, `books.undo()`, `books.save()`; `agent.js` has
all of it. Each step is one a person sees and can take back.

`desk.js` is the open book without a page, `words.js` the sentences, `views.js` what is drawn, `main.js` the page.

`bash scripts/validate.sh apps/books` runs the tests.
