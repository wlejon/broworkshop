# Reports

A report made from a table: ask about its columns, and each question becomes a finding with a figure, a sentence and
what is to be doubted. [lib/report](../../lib/report/README.md) answers; a table of any kind
[lib/frame](../../lib/frame/README.md) opens will do.

- **Open a table**, say what it is about, and the first questions are asked. **+ Question** asks more: a number by a group,
  by a date, by another number, or by itself; or how many there are of a kind.
- **Key points** stand under "In short". One that the numbers do not carry is marked where it is written, with what to write
  instead, and nothing is exported while one is.
- Names and units of the columns, and the title and introduction, are at the right.
- **Export** writes a PDF, a PowerPoint file or a web page. A report is saved as a `.report` file, which names its table.

`model.js` is the report as plain data and what lib/report makes of it; `main.js` the page; `examples.js` three reports on
made-up data.

```bash
bash scripts/validate.sh apps/reports
```
