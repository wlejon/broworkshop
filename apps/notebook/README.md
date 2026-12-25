# Notebook

Text, mathematics, JavaScript, data and sliders on one page. A change runs again what depends on it, and nothing else.

```bash
bro apps/notebook                         # opens empty, with the examples below; they are also in the menu of its name
bro apps/notebook path/to/notes.nb.md     # also .ipynb, and web pages it made
```

## Cells

| Kind | What is written | What is shown |
|------|-----------------|---------------|
| Text | Markdown, `$x^2$`, and values: `{=T.toFixed(2)}` takes any JavaScript expression | the text |
| Mathematics | a statement a line, plain or TeX | each line with its value, and whether it was checked |
| Geometry | a step of the construction a line, and what is claimed of it | the figure, whose blue points can be dragged, and a verdict for each claim |
| Chemistry | a question a line: an equation, a formula, `pH`, `react`, `titrate`, `buffer`, `molecule`, `name`, `scheme`, `analysis`, `spectrum`, `which` | the answer, with drawings and curves |
| JavaScript | the body of an async function | what `show` and `print` were given, then the last expression |
| Data | CSV, `file cases.csv`, or `from cases` with steps under it | the first rows |
| Sliders | `angle = 60 from 5 to 175 step 5 unit ° -- Pulled aside by` | the controls |

The names a cell gives are there in all others, whatever their order on the page. Two cells cannot give one name, needs that
go round in a circle are refused with the way round, and a cell cannot change another's name. A cell runs again when a name
it takes has got another value; one that comes to the same number again stops the wave there (`graph.js`). An error stays in
its cell, and those that need it say what they wait for.

### Mathematics

```
g := 9.81                       a name for a value
f(x) := x^2 e^(-x)              a function; f(2), f'(x) and diff(f(x), x) work
\int_0^\infty f(x) \,dx         TeX and plain text mix, line by line
(a + b)^2 = a^2 + 2a b + b^2    an equation is said to hold, or not
steps solve(x^2 = x + 1, x)     with the steps between
assume l > 0, n integer         what is known of letters, in this cell
```

Commands: `diff integrate limit sum product series solve nsolve dsolve simplify expand factor apart collect N at matrix det rref
inverse times transpose trace eigenvalues jordan svd groebner resultant convert`, as in `lib/algebra`, which does the work.
`solve([x + y = 3, x - y = 1], [x, y])` takes several equations, `solve(x^2 = -1, x, real)` real solutions only; `roots[2]` is the second of
several values; `convert(90 km/h, m/s)` changes units. `steps` goes before `diff integrate limit series solve dsolve det rref inverse
eigenvalues jordan svd groebner resultant convert`: schoolbook rules, each line checked; where they do not lead to the end it says so.

The word at the right is `lib/algebra`'s own `check`: *proved*, *tested* (at points), *not checked*, *false*; pointing at it says how.
Values from sliders and JavaScript are taken as the decimals they are, and what comes of broken ones is shown as a number only.

In JavaScript a constant is a number, `f(x) := ...` a function (with `.expr` and `.tex`), and what still has letters in it an expression.

### Geometry

```
A = point(0, 0)
B = point(6, 0)
P = on(circle(A, B), turn)      turn from a slider, or a number
M = midpoint(B, P)
show d = |A M|                  a value under the figure, and the name d for other cells
claim perpendicular(line(A, M), line(B, P))
```

The steps and relations are those of `lib/geometry`. A claim is *true* (proved for every placement), *false* (with a counterexample, which
**show it** draws) or *not decided*. The proofs are found in a worker, so the page goes on meanwhile; exports wait for them. Dragging a point
writes its new place into the cell.

### Chemistry

```
KMnO4 + HCl -> KCl + MnCl2 + H2O + Cl2                    balanced
steps Cr2O7^2- + SO3^2- -> Cr^3+ + SO4^2- in acid         with the steps; water and H+ come in by themselves
CuSO4.5H2O                                                the molar mass and what is in it
react Al + Fe2O3 -> Al2O3 + Fe with 10 g Al, 30 g Fe2O3   what is used, made and left over
sour := pH {c} mol/L CH3COOH                              {c} from elsewhere, and the name sour for other cells
titrate 25 mL of 0.1 mol/L CH3COOH with 0.1 mol/L NaOH    the curve and its points of equivalence
buffer acetic acid at pH 5, 0.1 mol/L
molecule CC(=O)Oc1ccccc1C(=O)O mark ester -- aspirin      a SMILES or a name, drawn, with its name and functional groups
name CC(C)Cc1ccc(cc1)C(C)C(=O)O                           the systematic name, where there is one that is certain
scheme ethanol ->[CrO3][H2SO4, acetone] acetic acid (92%) a reaction drawn, with what is over and under the arrow
analysis C 40.0, H 6.7, O 53.3 at 180.16 g/mol
spectrum 1H ethyl acetate                                 estimated and drawn, each peak with its atoms; also 13C, IR, MS
which 1H 3.71 (s, 8H) of ethyl acetate; 1,4-dioxane       the candidates in the order in which they fit
```

A gas is given as `2 L O2` with `at 298 K, 1 bar` at the end of the line, an acid that is not known as `where C9H8O4 has pKa 3.49`. The
work is `lib/chem`'s; its README says what the pH and the names cover, how schemes are written, and how far the spectra can be trusted.

### JavaScript

There without importing: `figure(rows, spec)`, `marks`, `transform` (`lib/figure`); `frame`, `stats` (`lib/frame`); `algebra`;
`show(...)`, `print(...)`; `canvas(w, h, (g, w, h, t) => ..., { animate: true })`; `sound((t) => ..., { seconds })`; ``tex`...` ``,
``html`...` ``; `onStop(f)`, called before the cell runs again. `import { x } from '/lib/...'` works, and `./file.js` is looked for
beside the notebook. Sounds are heard only when their button is pressed.

### Data

`file` reads CSV, JSON, Arrow, Parquet and the other formats of `lib/frame`, by a name beside the notebook. The steps after `from`:

```
from cases
join towns on town
filter day > 3
derive share = ill / people
window before = lag(ill) order day
group region: total = sum(ill), days = count()
sort total desc
select region, total
take 10
tidy
```

`tidy` gives words that differ only in capitals or spaces one spelling, and reads dates written another way where only one day can be meant.
Under a table, "+ Chart" puts in a cell with a first figure of it, and "+ Tidy up" one with that step.

## Keys

Enter writes in the chosen cell, Escape ends it. Ctrl+Enter runs a cell, Shift+Enter goes on to the next, F5 runs everything
once more. Up and Down choose, with Alt they move the cell; Delete takes it away; Ctrl+Z takes back what was done to
cells and sliders (while writing, what was typed).

## Files

A notebook is a Markdown file (`cells.js`). Prose stands bare, and other cells are fenced blocks with braces after the word,
so that a diff shows the lines that changed and any Markdown viewer shows something sensible:

````
# Falling

```slider {}
h = 10 from 1 to 100 unit m -- Height
```

It takes {=t.toFixed(2)} s.

```math {}
t := sqrt(2 h/9.81)
```

```js {.folded}
figure(...)
```
````

`{#name}` names a data cell, `{.folded}` hides a cell's source. Results are not in the file.

- **Web page**: one file with its pictures and sounds in it. The notebook is in it too, so it can be opened here again.
- **PDF**: A4, formulas and figures as vectors.
- **Word**: formulas are Word's own, to be edited there; figures are pictures.
- **Jupyter**, both ways (`ipynb.js`): JavaScript cells with results; the other kinds as what they show, with the cell in `metadata.notebook`.
  Code in other languages is kept as text with the results it had.

Code in a notebook can read and change files. One that was not written on this computer does not run its JavaScript, nor the
values in its text, until **Run its code** is pressed; what was allowed is remembered by its exact text.

## Files here

`cells.js` format and sliders, `names.js` which names a piece of code makes and takes, `graph.js` who needs whom and what is
stale, `runners.js` what each kind does (`maths.js` with `steps.js`, `script.js`, `data.js`, `sound.js`, `geometry.js`, `chem.js`), `pieces.js` results in a form
that the page and the exports share, `view.js` the page, `look.js` its contents' style, `export.js` `word.js` `ipynb.js` `files.js`, `main.js`.

Tests: `bash scripts/validate.sh --tests apps/notebook`.
