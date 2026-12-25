# lib/deck

Presentations as data: a deck is a plain object, drawn as elements at any scale, shown with builds and transitions, and
checked for what an audience would stumble over. `apps/slides` is the program over it.

```js
import { newDeck, newSlide, drawSlide, Show, faultsOf } from '/lib/deck/index.js';

let deck = newDeck('Night');
deck = { ...deck, slides: [...deck.slides, newSlide(deck, 'Title and text', { title: 'Why', text: 'One reason\nAnother' })] };
document.body.append(drawSlide(deck, deck.slides[1], { number: 2 }));     // 1280 by 720 px
const show = new Show(host, deck);                                        // fills host
show.go(0); show.next(); show.back();
```

A **slide** has a `layout`, `items`, `notes`, `builds`, and may have `transition` (`fade push cover move`), `background` and
`hidden`. Items are `text shape line image figure diagram code`, each with its fields in the head of
[deck.js](deck.js). An item with a `role` and no place of its own is where its layout puts that role, so changing the
layout moves it. Colours are the master's by name (`ink dim accent second soft ground`) or CSS colours.

- Text is a document of [lib/prose](../prose/README.md); charts are [lib/figure](../figure/README.md) from CSV or rows and a
  spec that is data (`layers: [['line', { ... }], ['dot', { ... }]]` for several marks); diagrams are the text
  [lib/diagram](../diagram/README.md) reads; code is coloured by [lib/code](../code/README.md).
- A **build** is `{ id, how, by, with }`: `how` is `appear fade rise wipe grow`, `by: 'part'` brings a text line by line, or
  goes through a code's `focus` (`['1-3', '7']`), and `with` comes at the same click as the one before.
- The transition `move` takes what has the same id on both slides from one place to the other. A copy of a slide keeps
  the ids.
- `faultsOf(deck, slide, el)` gives `{ id, fault, severity, what }`: `off small full wide contrast over much chart broken alt
  title`. An item's `fine: ['small']` says that one is meant.
- `parseDeck(text)` and `writeDeck(deck)` are its file; `checkDeck(deck)` says what is wrong with one as data, or null.

| File | What |
|------|------|
| `deck.js` | the model: masters, layouts, items, changes |
| `draw.js`, `shapes.js` | a slide as an element |
| `show.js` | showing: steps, builds, transitions |
| `faults.js` | the checks |

Tests: `tests/test_deck.js`.
