# Slides

Presentations. `bro apps/slides [file.deck | file.pptx | file.odp]`.

- **Slides** at the left, the one that is worked on in the middle, its notes under it. A dot on a small slide says that something is wrong on it.
- **Text** is written on the slide, with [lib/prose](../../lib/prose/README.md): points, numbers, tables, formulas. A layout says where title, text and object go; the bar's *Design* has the masters, their colours and type, and the layout itself to be changed.
- **Charts** are [lib/figure](../../lib/figure/README.md) from a comma-separated text, **diagrams** [lib/diagram](../../lib/diagram/README.md) from lines such as `a -> b: label`, **code** is coloured by [lib/code](../../lib/code/README.md) and can be stepped through (`1-3; 5`). All are lines and letters, sharp at any size.
- **Insert** puts a picture, chart, diagram, code, table or shape where the slide has room, beside its words.
- **Moving**: edges and middles snap to those of other things and of the slide (not with Alt). Shift keeps a direction, a shape's proportions, or 15 degrees.
- **Builds** (*Build* near what is picked) bring a thing with a click, a text line by line. The number at its corner is the click. The transition *Move what is on both* takes what was on the slide before to its new place: copy a slide (Ctrl+D) and change it.
- **What is wrong** is said at the thing itself: text too small to read from the back or higher than its box, too much on a slide, too little contrast, over the edge, over other text, what a chart's or diagram's own check finds. Click on it for what can be done, or *It is meant so*.

**Presenting** (F5 from the first slide, Shift+F5 from this one). With a second display the slides are there, and here the slide, the next click, the notes, the clock and how you stand against the minutes you have (*Design, Footer, numbers, talk*). With one display the slides fill it; S changes to the speaker's view with the slides in a window. Arrows, space or a click go on; B is black; a number and Enter go to that slide; Escape ends.

**Files**: a `.deck` is JSON with its pictures in it and keeps everything. PowerPoint (`.pptx`) and OpenDocument (`.odp`) are read and written, `.ppt` read. In them charts and diagrams are pictures with what they show in words, and there are no builds or transitions; the status line says what was left out. The PDF has a page for each slide.

*File* has two examples: `examples/sky.js` and `examples/tuning.js`.

| File | What |
|------|------|
| `main.js` | the deck, what is picked, undo, the file |
| `stage.js` | the slide: moving, turning, writing in place |
| `context.js`, `faults.js` | what comes up near what is picked, and at a fault |
| `rail.js`, `actions.js` | the slides at the side; menus and keys |
| `speaker.js`, `screen/` | presenting, and the window the audience sees |
| `files.js`, `office.js`, `print.js` | files, PowerPoint and OpenDocument, PDF |

The deck itself, its drawing, showing and checks are [lib/deck](../../lib/deck/README.md).

Tests: `bash scripts/validate.sh --tests apps/slides`.
