# Figures

Charts from a table, made with [lib/figure](../../lib/figure/README.md).

- **A table.** Open one (CSV, Excel, JSON, Parquet and what else `lib/frame` reads), paste cells copied from a spreadsheet, or
  type one in with New table. The figure that suits its columns best is drawn at once: number columns of like size beside each
  other become series beside each other, and months, weekdays and quarters keep their order.
- **Chart.** Ten kinds; what goes across, up, in colour, in size and into panels of its own; titles and axes; the size it is for.
- **Data.** The table, to be changed; *Swap rows and columns* turns it, as for years that stand across the top. **Check** lists the figure's faults, a click shows where each is. **Code** is what makes the
  figure: the controls and the hand change the same text, and while it does not run the last good figure stays.
- **Examples.** 41 figures to look through and start from; kinds the controls do not know, as maps and flows, are changed in their code.
- Export writes PNG (300 dpi), SVG or PDF, or copies the picture. Save keeps the figure with its table as a `.figure` file.

Code has `figure`, `transform`, every mark, `rows` (the table, a Map of columns by name) and `data` (the examples' own, made up from a seed) in scope, and returns
the figure.

| File | What |
|------|------|
| `main.js` | the figure at hand, undo, files, the wall of examples |
| `panel.js` | the controls |
| `call.js` | changes one option in the text of a `figure(...)` call, and leaves the rest as it was |
| `kinds.js` | what each kind needs of the columns, and which suits a table |
| `table.js` | the Data tab |
| `examples.js`, `data.js`, `small/` | the examples, their data, their small pictures (`small/make_small.js` draws those) |

```bash
bash scripts/validate.sh apps/figures
```
