# essay: a long text to be read on a page, with figures the reader moves

`setEssay()` sets a text as [`lib/book`](../book/README.md) does, each paragraph broken into lines as a whole, but for a window: it is
set again when that is made wider or narrower. Notes stand by the line that calls them, a figure stands beside the paragraphs it
belongs to and stays in view while they are read, and words in the text can move it. `demos/right-way-up` is one.

```js
import { createFigure, setEssay } from '/lib/essay/index.js';

let lift = 0;
const pump = createFigure({
    width: 470, height: 300, label: 'A pump with its handle',
    draw(ctx) { ctx.fillRect(0, lift, 470, 10); },
    drag(x, y) { lift = y; },
    say: () => `The handle is at ${Math.round(lift)}. {Let go|down}.`,
    acts: { down: () => pump.go(1, (t) => { lift = 200 * t; }) },
});
setEssay({
    host: document.querySelector('main'), lead: 30, noteLead: 20,
    css: `.text { font: 20px Georgia } .note { font: 14px Georgia }`,
    acts: { up: () => pump.go(1, (t) => { lift = 200 * (1 - t); }) },
    blocks: [
        { rows: 6, wide: true, element: () => title },
        { figure: pump.element, with: [{ p: 'Take the handle, or {lift it|up}.[^It is stiff.]' }, { p: '…' }] },
        { h: 'What the water does' },
        { p: '…' },
    ],
});
```

## The text

The markup is `lib/book`'s: `*italic*`, `^small capitals^`, `[^a note]`, `~`, and `{words|name}`, words that do `acts[name]` by a click, or by
Enter or Space once Tab has come to them. A name nothing answers to is an error when the text is set, not when somebody clicks.

| block | |
| --- | --- |
| `{ p }` | a paragraph; the first after anything else has no indent. `small: true` sets it in the notes' type |
| `{ h }` | a heading, an `h2` three lines high; its look is the page's CSS |
| `{ element, rows, wide }` | anything of your own, a node or a function that makes one, at least so many lines high; `wide` goes over the figures' column too |
| `{ figure, with: [blocks] }` | a figure and the passage it stands beside |

`text` ([least, most]), `note`, `figure`, `gap` and `edge` are the widths, in CSS px. Where all fit there are three columns; where the text would
come below its least, the notes go under their paragraphs, and then the figure too, after the first paragraph of its passage.
`report` says how it came out: `width`, `beside`, `noted`, and lines, divided words, loosest and tightest as in `lib/book`. What a reader copies is
the text, without the hyphens at the ends of lines.

With `grow: true` the text comes onto the page from its beginning, a paragraph at a time, and can be read meanwhile; `await essay.ready` for
all of it. A long text takes most of a second to set, and nobody has to look at an empty window for it.

## A figure

`createFigure({ width, height, draw, drag, up, keys, say, label, acts, cursor })` draws in its own lengths whatever the size and density of the
screen. It is drawn when `redraw()` is called, after a hand or a key has moved it, and while `go()` runs; never otherwise, and not while it
is out of sight. A figure that takes long to draw makes `draw` a generator (`*draw(ctx, first) { yield* form.steps(ctx, things, { seen: first }) }`,
`lib/draw/form.js`): the first time it comes into view it is drawn before the reader's eyes, and after that at once.

- `drag(x, y, dx, dy, first)`: a hand on it, `first` when it is just put there. `up()`: taken off. `keys(dx, dy)`: the arrow keys.
- `go(seconds, step, { even })`: `step(t)` from 0 to 1, slow at both ends unless `even`. A hand on the figure stops it. Resolves true when it came
  to its end, false when it was stopped, so steps are put one after another with `await go(…) && await go(…)`.
- `say()`: the line under it, new after each drawing, with `{words|name}` for its own `acts`. It is also what a screen reader is told.

## What makes one worth reading

- A figure answers the sentence beside it. What the sentence does not ask, leave out of the figure.
- It is still until the reader moves it, and can be taken hold of by the thing itself rather than by a slider under it.
- The words are complete without the figure: read them once with it covered.
- One colour says "this can be moved", in the text and in the drawing, and is used for nothing else.
