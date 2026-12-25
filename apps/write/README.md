# Write

A word processor, made of [`lib/prose`](../../lib/prose/README.md). Run it with `bro apps/write`, or
`bro apps/write <file>`. `examples/twelve-notes.html` is a long document with nearly all of this in it: how the octave
came to have twelve notes, with figures, tables, formulas, citations and an index.

- **Pages**: the text lies on its paper as it will be printed. A paragraph goes on over a page's end with at
  least two lines on each side, a heading stays with what follows it, a table is cut between rows, and
  footnotes are at the foot of their page. A figure with a caption that a page has no room for is at the top of the
  next one, and the text after it fills the page; File > Numbers, language, citations can turn that off. File > Page has the paper, the margins, and the header and
  footer (`left | middle | right`, with `{page}`, `{pages}`, `{title}`, `{chapter}` and `{date}`); a double click on
  one opens it too. A long document is laid out a little in each frame, and after a change only from there on.
- **Styles**: the bar names the style of the line. Change styles opens them at the right, where the one the
  caret is in can be given another font, size, colour or space, for every line that has it.
- **Books**: File > Numbers, language, citations has numbered headings; a style can begin a new page. Insert has
  the contents, lists of figures and tables, the index and the works cited, which follow the text, and cross
  references to headings, figures, tables and formulas, by number, name or page. A figure or table is numbered once it
  has a caption or something refers to it.
- **Citations**: works are written in a dialog or read from BibTeX, RIS or CSL-JSON files, and cited in one of the styles of
  [lib/cite](../../lib/cite/README.md) or any `.csl` file. They are kept in the document.
- **Charts and diagrams** are drawn from their data or text ([lib/figure](../../lib/figure/README.md),
  [lib/diagram](../../lib/diagram/README.md)), which stays in the document and is changed beside them. Data that came
  from a file can be read again.
- **Beside what it is for**: a table has its bar while the caret is in it, and its columns are dragged by their edges;
  a link shows its address, a formula its LaTeX, a footnote its words, a picture its sizes.
  An outline is at the left once there are two headings.
- **Review**: comments are beside their lines, with replies. While changes are tracked, the one the caret is
  in can be accepted or rejected there. Compare with a file shows what is other than in an earlier version as tracked
  changes.
- **Spelling**: wrong words are underlined; a right click, or F7, shows what was meant. It uses the system's
  dictionary in your language; Review > Dictionaries has the other languages, a Hunspell dictionary of your own
  (`.dic` with its `.aff`), and words learnt from your texts. With no dictionary at all only slips beside a word the document has often are marked ([lib/spell](../../lib/spell/README.md)).
- **Files**: a web page (`.html`) keeps everything, comments, tracked changes, styles and paper too.
  Word files (`.docx`) keep nearly all: captions, references and listings are Word's own fields, citations the
  fields of Zotero with their works in them, comments with their replies and tracked changes what they are, so a review can go
  there and back; charts and diagrams become pictures. A comment Word has on a picture is on the text after it here. The numbers of headings are text there. Markdown and plain text keep less. The status line says
  what was left out. A document that has no file yet is offered as `.docx`, and as `.html` where Word would lose some of it.
- **PDF** (Ctrl+P): the same pages as an archive file (PDF/A, PDF/UA) with tags, links and bookmarks.
- **EPUB**: a file for each chapter, with changes accepted. What would be a page's number is a name or a link.

| Key | |
|---|---|
| Ctrl+N, O, S, Shift+S, P | new, open, save, save as, PDF |
| Ctrl+F, Ctrl+H | find, replace |
| Ctrl+K | link |
| Ctrl+Alt+M | comment |
| F7 | the next wrong word |
| Ctrl+Alt+0 to 4 | plain text, headings |
| Ctrl+Shift+7, 8, 9 | numbers, bullets, tasks |
| Ctrl+Enter | page break |

The rest are in [keys.js](../../lib/prose/keys.js). `# `, `- `, `1. `, `[ ] `, `> `, ` ``` ` and `---` at the start of
a line, and `**bold**`, `$x^2$` and the like in it, become what they say; Backspace takes that back.

| File | What |
|------|------|
| `main.js` | the app: the document, its file, what is around the text |
| `actions.js` | the menus, their dialogs and the keys |
| `book.js` | what the document says but does not hold: numbers, references, listings, citations |
| `pages.js`, `measure.js` | the text cut into pages; what is not cut, and how high it is |
| `paper.js` | paper, header, footer and styles |
| `figures.js`, `source.js` | charts and diagrams drawn; their data or text beside them |
| `context.js`, `panels.js` | what comes up beside a thing; outline, styles, comments, find |
| `works.js`, `widgets.js` | the dialogs for works, references and the index; the grid for a new table, finding one of many |
| `files.js`, `print.js` | reading and writing; PDF |
| `docx.js`, `docx-read.js` | the document as blocks for Word files and EPUB; Word files read |
| `spell.js` | spelling |

Tests: `bash scripts/validate.sh --tests apps/write`. They write in the system's temporary folder;
the example's PDF and pictures of its pages are left in `tests/out`.
