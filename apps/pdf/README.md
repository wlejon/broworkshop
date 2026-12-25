# PDF

Reads PDFs and changes them, made of `bro.pdf` (bro's `docs/pdf-read-api.js`). Run it with `bro apps/pdf`, or
`bro apps/pdf <file>`.

- **Text**: dragging selects it; what can be done with it comes up beside it: copy, highlight, underline, strike
  out, black out. Find marks every place and goes from one to the next.
- **On the page**: a note, text, a drawing or a box is put where the pointer says; text is typed on the page itself, as large as the words beside it. A click on one opens it, to say something,
  give it another colour or delete it; those that are not of the text are dragged.
- **Forms**: fields are tinted and filled in where they are; Tab goes to the next.
- **Black out** takes text, pictures and shapes out of the file that is saved, and not only from sight. Before that
  goes over the file it came from, Save asks, and offers a copy.
- **Pages** at the side are dragged to another place (several, with Ctrl or Shift); a right-click turns, saves or deletes them. Add puts in another
  file's pages, as does dropping it there; Save as makes a file of those that are chosen.
- **Signatures** are named in the bar, with whether the file is still what was signed and what was changed since. A signed
  file is added to when it is saved, not written anew, so that they hold. Sign asks for a certificate (.p12, .pfx or .pem),
  or makes one, and saves the signed file.

Everything can be undone until the file is closed.

| Key | |
|---|---|
| Ctrl+O, S, Shift+S | open, save, save as |
| Ctrl+Z, Ctrl+Y | undo, redo |
| Ctrl+F, Enter, Shift+Enter | find, the next, the one before |
| Ctrl+plus, minus, 0, wheel | larger, smaller, fit the width |
| Delete | take out the chosen pages |
| Escape | put the tool away; what was being written is kept |

| File | What |
|------|------|
| `main.js` | the app: the document, its file, undo, finding, the keys |
| `layers.js` | fields and annotations over a page |
| `tools.js` | what the pointer does: marking, writing, drawing, blacking out |
| `sign.js` | signing, and certificates made here |
| `pages.js` | the pages and the contents at the side |
| `float.js` | what comes up beside a thing |

Tests: `bash scripts/validate.sh --tests apps/pdf`. They write in the system's temporary folder.
