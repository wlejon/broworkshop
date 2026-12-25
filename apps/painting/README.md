# Painting

A page on an easel, painted with the brushes of [`lib/paint`](../../lib/paint/README.md), and paintings that
can be watched being made.

- **Tools** are shown by a stroke of each: oil, thick oil, knife, gouache, watercolour, ink, pencil, charcoal,
  pastel, pen and marker; smudge, blend, rubber and scrape work on what is there. Each comes with its own
  brush and size; any brush can be taken instead. Below them is a stroke of the brush in the hand, and on the
  page a ring as large as it.
- **Colour** is mixed from twelve pigments by their sliders, by choosing any colour, or from a place on the page
  (**From page**, or Alt held), which gives the nearest mixture and its recipe. The colours painted with are kept.
- **Photo** puts a picture beside the page to paint from (one can also be dropped there). A click on it puts its colour
  on the brush, the views show it as they show the page, and a saved painting opens with it again.
- **Pressure and tilt** are taken from the pointer where it gives them, as a finger on a touch screen gives
  pressure. A mouse presses by how fast it goes: slow is heavy.
- **Undo** takes back a stroke at a time (Ctrl+Z, Ctrl+Y). Layers can be hidden, and the page is then as
  if they had not been painted.
- **Views**: five values, half shut eyes, and left for right.
- **Replay** paints the picture again from the first stroke. The slider goes to any moment, and so does a
  click on one of its steps. A new stroke goes on from the end. **Gallery** is the paintings that come with
  it, each to be watched being made.
- **Save** keeps every stroke, as JSON; **Export picture** saves a PNG. What is not saved is asked about
  before it is left.
- The wheel and the buttons on the page enlarge, `0` fits it, the middle or right button, or Space held, moves
  it; `[` and `]` change the brush's size.

`gallery/` holds twenty-one paintings as code, each a `plan()` of its big shapes and a `paint(p)` that makes it:
a jug and pears (oil), a harbour at dusk (gouache), a snowy lane (watercolour), a portrait of a cat (pastel
over charcoal), a garden wall (pen and wash), clouds over fields (thick oil), tulips on a windowsill
(gouache), birches by a lake (thick oil), someone writing by lamplight (oil), a market street in rain
(watercolour), a still sea at night (ink and wash) and a kitchen in the morning (pastel). Four were made from
a sentence each, by the steps in [`lib/paint`](../../lib/paint/README.md#a-picture-from-a-sentence), and have
their `brief` beside the plan: a violinist on stage (oil), a dog waiting at a door (pastel), a grandmother
peeling apples (gouache) and a night train's window (oil). `faces.js` is four portraits of people who are nobody, of
seven to eighty-two years, and `studies.js` a sheet of heads, hands, a sleeve and hair, both in gouache. `poses.js` is a sheet of eight whole people, each from a
few words and what they wear (gouache); `cafe.js` a room with four people in it (gouache) and `street.js` a street in late sun (oil).

`gallery/make_small.js` paints the small pictures they are chosen from.

Test: `scripts/validate.sh apps/painting`. It makes each of the twenty-one and leaves them, with their values and
their plans beside them, in `tests/out/shots/painting-*.png`.
