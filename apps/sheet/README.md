# Sheet

A spreadsheet. `bro.sheet` holds the workbook and works it out, `lib/grid`
shows it, `lib/figure` draws its charts. It opens .xlsx, .xlsm, .xls, .ods,
.csv and .tsv, and saves .xlsx, .xlsm, .ods, .csv and .tsv (the last two hold
one sheet's values), and writes a PDF. Under Examples are three workbooks: a
household budget, a class's marks, a shop's stock.

- **Formulas** are completed while they are typed, in the cell or the bar
  above. Where one waits for a cell, a click, a drag or an arrow key puts it
  in; F4 turns `B2` to `$B$2` and on. The cells it names are framed, and what
  it comes to stands above the sheet while it is written.
- **Explain** says step by step how the chosen cell's value came to be, with
  arrows from the cells it takes from and to those that use it; the way an
  error came is red.
- **Check** lists what looks like a mistake: a formula unlike its neighbours, a
  number stored as text, a sum that stops short.
- **Highlight, Chart, Pivot** are forms for the chosen cells, or for the block
  round the chosen one. A pivot goes on a sheet of its own and follows its data.
  A chart is dragged to its place, sized at its corner and taken away with
  Delete; arrow keys move it, with Shift they size it.
- **Rows, columns** and cells are put in before the chosen ones, as many as
  those, or taken out: from the list, or with Ctrl and + or -. Formulas, charts
  and highlights follow.
- **Find** goes over all sheets, in what is shown or in formulas, and replaces.
- **Freeze** keeps what is above and left of the chosen cell in view. A tab is
  renamed by a double-click.

Keys are those of lib/grid; Ctrl+B, I, U, F, H, O and S are the app's, and
Alt+Down opens a cell's choices.

## How it works

| file | |
|---|---|
| `book.js` | the open workbook: a source for lib/grid, reading what is typed, filling, sorting, finding, tracing, undo |
| `refs.js` | the places a formula names, moving a formula, completion |
| `rules.js` | how conditional formats look, and validations |
| `charts.js`, `print.js` | the charts over the sheet, and the PDF |
| `panels.js`, `main.js` | the panel at the right, and all else on the page |
| `examples.js` | the three workbooks |

Typed values are undone cell by cell, every other change by rewinding the
workbook to a mark. Pictures in an opened file are kept and not shown.

`bash scripts/validate.sh apps/sheet` runs the tests.
