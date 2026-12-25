# Sheet

A spreadsheet. `bro.sheet` holds the workbook and works it out, `lib/grid`
shows it, `lib/figure` draws its charts. It opens .xlsx, .xlsm, .xls, .ods,
.csv and .tsv, and saves .xlsx, .xlsm, .ods, .csv and .tsv (the last two hold
one sheet's values), and writes a PDF. The name at the top left opens the menu of
files, which has three examples too: a household budget, a class's marks, a
shop's stock.

- **Formulas** are completed while they are typed, in the cell or the bar
  above. Where one waits for a cell, a click, a drag or an arrow key puts it
  in; F4 turns `B2` to `$B$2` and on. The cells it names are framed, and what
  it comes to stands above the sheet while it is written.
- **Σ** (Alt+=) sums the numbers above the chosen cell or left of it, or writes the
  sums of the chosen columns below them.
- **Insert** puts in rows, columns or cells, as many as are chosen, a chart, a
  pivot table on a sheet of its own, or a sheet. A chart of a table's column
  takes its names from the table. It is dragged to its place, sized at its corner
  and taken away with Delete; arrow keys move it, with Shift they size it.
- **Data** sorts, highlights cells by rules, freezes what is above and left, and
  takes rows, columns or cells out. **Check** lists what looks like a mistake: a
  formula unlike its neighbours, a number stored as text, a sum that stops short.
  **Explain** says step by step how the chosen cell's value came to be, with
  arrows from the cells it takes from and to those that use it.
- Sorting, charts and pivots started from one cell take the table round it,
  without its headings and totals.
- **Find** goes over all sheets, in what is shown or in formulas, and replaces.
- A right click on a cell or a tab has what is done to it; a double-click renames
  a tab. Rows are as high as their text, unless they were given a height.

Keys are those of lib/grid; Ctrl+B, I, U, F, H, O and S are the app's, Ctrl with +
or - puts cells in or out, and Alt+Down opens a cell's choices.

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
