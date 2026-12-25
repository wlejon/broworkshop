# lib/prose

A structured rich-text document and its editor. The document is a value with a schema; the page draws it and turns keys, input methods and the mouse into commands on it. The same commands work with no page at all.

```js
import { proseEditor, openDocument } from '/lib/prose/index.js';

const ed = proseEditor(document.querySelector('#text'), { markdown: '# Notes\n\n', hint: 'Write', focus: true });
ed.on('change', () => save(ed.session.json()));

const doc = openDocument({ html: '<p>Some words</p>' });   // no page needed
doc.selectText('words');
doc.run('strong');
doc.markdown();                                            // 'Some **words**\n'
doc.check();                                               // null: nothing is wrong
```

[apps/write](../../apps/write/README.md) is a word processor made with it.

## The document

Blocks: `paragraph`, `heading`, `quote`, `list` of `item`s (`kind` `bullet`, `number` or `task`), `table` of `row`s of `cell`s (`colspan`, `rowspan`, `header`, `fill`, `valign`), `figure` (a picture; its text is the caption), `code`, `formula`, `rule`, `pageBreak`, `listing` (a table of contents, a list of figures or tables, an index, works cited). In a line: `text`, `break`, `image`, `math`, `note` (a footnote, its words in `text`), `ref` (to a heading, figure, table or formula, by its `id`), `cite` (works cited), `entry` (a place the index leads to). Marks: `strong`, `em`, `underline`, `strike`, `code`, `sup`, `sub`, `highlight`, `color`, `font`, `size`, `link`, `comment`, `inserted`, `deleted`. [schema.js](schema.js) has them all with their attributes.

Nodes never change. A place is a number: into a node one, out of it one, a character one, an atom one. A change is a `Splice` (pieces for pieces, at one or more places at once) or a `Remark` (marks on text); both can be undone, mapped over others and sent as JSON. One that would not leave a document throws `RangeError` and is not made.

Formulas are LaTeX, drawn as MathML by `bro.math`; MathML that is read is kept when it says no LaTeX.

### What the program says

The document holds that a reference is to a heading, not that the heading is number 4.2. Numbers, the words of references and citations, the lines of listings and the drawing of a figure with a `source` are worked out by the program and shown with `view.say([{ pos, number, html }])`, in the order of the document, for the kinds in `SPOKEN`. A `number` stands in front of a heading or a caption as it is given ("4.2 ", "Figure 3. "), and at the right of a formula; `html` fills the rest. `toHTML(doc, { say })` and `toMarkdown(doc, { say })` ask the same of a function, `say(node)`, which may also give the `id` that links go to. In a listing, `p.head` is its title and `p.line` a line with `.dots` between the words and the page. [apps/write/book.js](../../apps/write/book.js) is a program that does all of it.

## A session

`openDocument(options)`, or `editor.session`:

| | |
|---|---|
| `doc`, `selection`, `revision` | what there is now |
| `run(name, ...args)`, `can(name, ...args)` | a command; false when it does not apply |
| `select(anchor, head)`, `selectText(words, n)`, `selectNode(pos)`, `selectCells(a, b)` | |
| `text()`, `html({ page, title, css })`, `markdown()`, `json()` | |
| `lines()`, `outline()`, `find(query, options)`, `block`, `activeMarks` | to read it by |
| `undo()`, `redo()`, `seal()` | `seal` ends the group that typing is undone by |
| `tr`, `dispatch(tr)` | changes of your own ([steps.js](steps.js), [edit.js](edit.js)) |
| `comments`, `setComment(thread)`, `changes()`, `setTracking(on)` | review |
| `decorate(name, [{ from, to }])` | shown by `::highlight(prose-<name>)`, moves with the text |
| `check()` | what is wrong with the document, or null |
| `on('change' \| 'select' \| 'state' \| 'comments' \| 'decorations', fn)` | gives a function that stops it |

`type(text)` is what a person types: it also completes input rules (`# `, `- `, `1. `, `[ ] `, `> `, ` ``` `, `---`, `**x**`, `$x$`, addresses).

## Commands

- Text: `insertText(s)`, `insert({ html } | { markdown } | { text } | nodes)`, `enter`, `lineBreak`, `deleteSelection`, `deleteBackward`, `deleteForward`, `deleteWordBackward`, `deleteWordForward`, `deleteLineBackward`
- Marks: `strong`, `em`, `underline`, `strike`, `code`, `sup`, `sub`, `highlight(attrs)`, `setMark(type, attrs)`, `unsetMark(type)`, `clearMarks`, `link(href, title)`, `unlink`
- Blocks: `paragraph`, `heading(level)`, `setBlock(type, attrs)`, `codeBlock(language)`, `style(name)`, `align(side)`, `direction(dir)`, `indent`, `outdent`, `bullets`, `numbers(format)`, `tasks`, `toggleTask(pos)`, `quote`, `moveUp`, `moveDown`, `setAttrs(attrs, pos)`
- Things: `rule`, `pageBreak`, `formula(latex)`, `math(latex)`, `note(text)`, `figure(attrs, caption)`, `image(attrs)`, `listing(attrs)`
- References: `refer(pos, show)` to what is at `pos`, which gets an `id`; `cite(items, as)` with `[{ id, at, before }]`; `entry(term, sub)`
- Tables: `table(rows, columns, header)`, `addRow(side)`, `addColumn(side)` (-1 or 1), `deleteRows`, `deleteColumns`, `deleteTable`, `mergeCells`, `splitCell`, `setCells(attrs)`, `toggleHeader('row' | 'column')`, `setWidths(list, pos)`, `nextCell(dir)`
- Review: `comment(text)`, `removeComment(id)`, `acceptChange(at)`, `rejectChange(at)`, `acceptAll`, `rejectAll`
- Rest: `selectAll`, `selectParent`, `undo`, `redo`

More are given as `commands: { name: (tr, session, ...args) => … }`. [keys.js](keys.js) has the keys; `keys: { 'Ctrl+K': ['link', …], 'Ctrl+E': null }` changes them.

## The editor

`proseEditor(element, options)` takes the options of a session and `keys`, `onKey(name, event)`, `onLink(href)`, `onFiles(files)`, `hint`, `label`, `focus`, `code` (options for the [lib/code](../code/README.md) editors that code blocks are). It has `session`, `run`, `can`, `on`, `focus()`, `reveal(pos)`, `copy()`, `cut()`, `paste()`, `finder` ([find.js](find.js)), `view`, `destroy()`, and `check()`, which also compares the page with the document. `view.posAt(node, offset)`, `view.domAt(pos)`, `view.rectAt(pos)` and `view.elementAt(pos)` go between the two, and `view.setGaps([{ pos, height }])` opens room before places, in the middle of a line too, for page breaks. Before a table's row, `head` is how many of its first rows are shown again after the room; in a listing, `row` is the line the room is before. `view.setFloats([{ pos, by, height }])` draws a block `by` px lower than it stands and closes up what follows, for figures at the top of the next page.

Colours and type are custom properties on `.prose` ([style.js](style.js)).

## Review

With `tracking` on, text that is deleted is kept as `deleted` and text put in is `inserted`, with the author; a line begun or joined has it on the block after the break. Lists, tables, marks and attributes change outright. To delete what another inserted is to reject it. `settled(doc)` is the document with all accepted and no comments.

Comment threads are `{ id, author, at, text, replies, done }` in `session.comments`; the document has only their ids, so keep both.

`compared(before, after, author)` makes one document of two versions: `doc` is the newer with what was put in and taken out as tracked changes, `outright` lists what differs and cannot be tracked (`{ type, what: 'new' | 'gone' | 'changed' | 'looks' }`; these are as in the newer), `changes` is how many places differ.

## Several people

```js
const authority = new Authority(doc);                          // holds the one order of steps
const client = new Client(session, { id: 'ann', send: (m) => authority.receive(m) });
client.receive(authority.since(client.version));               // when it has news
```

Messages are plain JSON, so the transport is anything. A client's steps that others were before are moved over theirs and sent again; all end with the same document, and each undoes only their own. Comment threads go by your own channel (`setComment`).

## Spelling

`spelling(session, { check, suggest })` asks a speller you bring about each word once, and marks the wrong ones as the decorations `spelling`; `at(pos)`, `suggest(word)` and `accept(word)` are for a menu, and `again()` asks about every word anew. [lib/spell](../spell/README.md) is such a speller.

## Clipboard

A page can put plain text on the system's clipboard and no HTML. What was copied last is kept here with all it has and used when the text that is pasted is its text; other programs get the words. HTML is read by what the schema knows, so scripts, handlers and unknown elements never get in.

## Files

| | |
|---|---|
| [schema.js](schema.js), [node.js](node.js), [selection.js](selection.js), [grid.js](grid.js) | the document, places, selections, a table's grid |
| [steps.js](steps.js), [rebase.js](rebase.js) | changes as values, transactions, several people |
| [edit.js](edit.js), [lists.js](lists.js), [tables.js](tables.js), [commands.js](commands.js), [rules.js](rules.js) | what can be done |
| [session.js](session.js), [review.js](review.js), [compare.js](compare.js), [find.js](find.js), [spelling.js](spelling.js), [check.js](check.js) | around a document |
| [html.js](html.js), [markdown.js](markdown.js), [clipboard.js](clipboard.js) | in and out |
| [editor.js](editor.js), [view.js](view.js), [input.js](input.js), [keys.js](keys.js), [style.js](style.js) | on the page |

Tests: `bash scripts/validate.sh --tests lib-tests`, or `tests/test_prose_model.js` and `tests/test_prose_editor.js` alone.
