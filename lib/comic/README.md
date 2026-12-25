# comic: panels, balloons and lettering

A page is panels with a drawing in each; what is said is put about the people in them so that no face is covered and
it is read in its order, and is lettered by a hand.

```js
import { drawPage, panelsOf } from '/lib/comic/page.js';
import { createLetters } from '/lib/comic/letters.js';

const panels = panelsOf({ width: 2000, height: 3000, margin: 110, gutter: 36 }, [
    { tall: 3, row: [{ name: 'gone', bleed: 'top left right' }] },
    { tall: 2, row: [{ name: 'panting' }, { name: 'never', lean: 60 }] },
]);
const said = drawPage(ctx, panels, {
    gone: { draw: (ctx, frame) => ({ tam: { head: [x0, y0, x1, y1], mouth: [x, y] } }), says: [{ who: 'tam', text: '*WAIT!*', how: 'shout' }] },
    panting: { draw }, never: { draw },
}, { pen: createLetters({ size: 34 }) });
```

- `page.js`: `panelsOf()` gives places by rows, and by columns within a cell; a gutter may lean and a panel run off the
  paper. `drawPage()` draws, borders and letters them, and tells for each panel with words what a reader would trip
  over (`report.wrong`): a head that is covered, an order that is not the order said, tails that cross.
- `balloon.js`: `fitWords()` breaks text for an oval, longest in the middle; `placeBalloons()` weighs all of a panel's
  balloons together; `drawBalloon()` draws `say`, `whisper`, `shout`, `think`, `caption`, `off` and `bare`. A tail stops
  at the head it comes from. `join: true` goes on from the balloon before.
- `letters.js`: capitals written with a round pen, each a little different. `*loud*` leans and is heavier. The word I
  has bars. It has A to Z, figures and common marks, no accents; a letter it lacks throws.

A panel that has no room above its heads is told by `report`, not cured: aim the eye higher, or say less.

What goes in the panels: `lib/draw/place.js` (a place in perspective, seen from anywhere) with `lib/draw/stance.js`
(somebody posed, sitting, holding, looking at a thing) and `lib/draw/figure.js` (how they are drawn from any side).

Tests: `lib-tests/test_comic.js`.
