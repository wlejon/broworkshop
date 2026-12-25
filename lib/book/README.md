# book: a chapter set as a book is

`setBook()` takes a text and gives pages: paragraphs broken into lines as a whole, notes at the foot of the page that
calls them, a drawn initial, a figure the text runs round, facing pages that end on the same line, and a PDF of it.

```js
import { setBook } from '/lib/book/index.js';

const { element, report, print } = setBook({
    page: { width: 544, height: 839, top: 92, inside: 70, outside: 100 },   // CSS px, 96 to the inch
    rows: 33, lead: 18.4, noteLead: 14.4, indent: 16, first: 43, lang: 'en-GB',
    css: `.text { font: 14.6px 'Hoefler Text', Georgia } .note { font: 11.9px 'Hoefler Text', Georgia }`,
    blocks: [
        { rows: 10, element: () => heading },
        { p: '^here was a pear tree^ at the bottom of the garden.[^It is still there.]', initial: { rows: 5, width: 83, gap: 8, element: () => letter } },
        { p: 'She kept *hers* in the loft.', beside: { from: 4, rows: 15, width: 186, outline: points, element: () => pear } },
    ],
    head: ({ number, left, first, x, width }) => [folio],
});
print({ path: 'chapter.pdf', title: 'The Warden' });
```

Set `font-size` and `font-family` in `css` and leave line heights to `lead` and `noteLead`. Text is dark or light as the page's own CSS says.

## The text

`*italic*`, `^small capitals^`, `[^a note]` (with markup of its own), `~` a space no line breaks at, `{words|name}` words of the
classes `go` and `go-name` (for [`lib/essay`](../essay/README.md), where they do something), and a backslash before any of these where it is meant. Small capitals are the face's own (`smcp`): type them in lower case.

Words are divided by `bro.text.hyphenate`. `divide` says better where it is wrong, or that a word is not to be divided:
`{ grandmother: 'grand-mother', every: 'every' }`. A word that has a hyphen is divided at it and nowhere else.

## Blocks

| | |
| --- | --- |
| `{ p }` | a paragraph. `first: true` leaves out its indent, as after a heading it is left out by itself |
| `initial: { rows, width, gap, x, y, element }` | on a paragraph: a letter so many lines deep. The text leaves that letter out |
| `beside: { from, rows, width, outline, side, gap, element }` | on a paragraph: a figure that begins beside its line `from` (0 is the first), and may go on beside the paragraphs after it. `outline` is one list of points or several, in px from its top left; without it the text keeps to the box. It does not go over a page or stand beside a heading |
| `{ rows, element, drop, keep }` | a heading, an ornament, white: so many rows. `drop` rows of it are left out at the top of a page; with `keep` it is never the last thing on one |

`element` is a node or a function that makes one.

## What it weighs

- **Lines** (`lines.js`): every way to break a paragraph is priced by what a reader would see: spaces far from their size, a
  loose line by a tight one, hyphens in a row, a word over itself at an edge, spaces that run down the page as a river, a
  scrap of a last line. Letters are widened or narrowed by up to 1.8 %, and stops and hyphens hang out a little.
- **Pages** (`pages.js`): each paragraph can be had a line or two longer or shorter, at a price. All pages are weighed at
  once: no first or last line of a paragraph alone, every note on its page, and two facing pages the same height, which may
  be a line more or less than `rows`. White is left above the notes, not in the text.

Prices are options: `lines: { river, stack, inRow, stretch, shrink, scale, most }`, `hyphen`, and `sheet: { alone, other, slack, turnHyphen, least }`.

## What to look at

`report` says what came of it: `broken` when a page had to break a rule, `pages` (each with `rows`, `short` rows of white and its
`notes`), the `divided` words, and the `loosest` and `tightest` lines. Where a page is short or a paragraph loose, the
cure is mostly in the words, as it is for a printer: a line more or less in the paragraph before. A note called in the
first line of a paragraph is the hardest case, as it leaves no line of it to fill the page before.

`breakLines`, `makePages`, `createMeasure` and `reach` (how far an outline comes into each row) are there by themselves.
