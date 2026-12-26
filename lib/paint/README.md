# paint

Painting as a person paints: strokes of a brush on a sheet, with materials that behave, looked at as it goes.
The page is simulated on the GPU (`bro.kernel`); without one, `createPaper` throws.

```js
import { createPainting } from '/lib/paint/painting.js';
import { looker } from '/lib/paint/look.js';
import { sheet, plan, stages } from '/lib/paint/example.js';      // a mug and a lemon, in oil

const p = await createPainting({ ...sheet, scale: 0.5 }), at = plan(), look = looker(p, { plan: at });
for (const [name, make] of stages) {
    look.mark();
    make(p, at);
    console.log(name, look.changed().said);                        // what that stage changed, where and which way
    look.write(look.views(['painting', 'values', 'plan', 'squint']), `tests/out/shots/mug-${p.at}.png`);
}
console.log(look.compare().said);                                  // what is furthest off the plan, the worst first
```

Then open the pictures and look at them. Nothing here can tell you that a painting is good.

| File | What it is |
|---|---|
| `painting.js` | A painting as the list of its strokes: `use`, `brush`, `area`, undo, layers, passages, studies, save, replay; `watch()` sees it drawn again, each live line growing; `seep()` lets water go on between frames. |
| `plan.js` | Big shapes by value and colour, guides, `vanishing` and `camera` for perspective, the pencil sketch. |
| `commission.js` | From a sentence: `commission` (what has to be said first), `tryPlan` (where the eye will go), `repaint` (what to do again, in order). |
| `passage.js` | Many strokes at a time: `underpaint`, `blockIn`, `grade`, `model`, `shade`, `scumble`, `glaze`, `dabs`, `glints`, `rim`, `lose`, `find`, `tape`, `backrun`, `spatter`. `grouped` says where texture is. |
| `flat.js` | `flats`: a picture given as a function of light, laid as a few flat shapes, each one mixture, once. `light`, `shown`. |
| `wet.js` | A place in the rain: `standing` things in wet air, `wetPlace`, and the ground that shows them again (`shone`), a lamp drawn out long. |
| `look.js` | `changed`, `sheet`, `crop`, `views`, `values`, `compare`, `faults`. |
| `palette.js` | `mixer(names)`: the nearest mixture to a colour and its recipe, a colour from dark to light. `between(colors, t)`. |
| `form.js`, `figure.js` | Outlines from circles and limbs, fur, `branches` of a tree, `broken` lines; a figure of `lib/draw` painted. |
| `solid.js` | Things in the round, of balls and limbs, turned any way: outlines as seen, facing, shadow. `paintParts`. `crease` presses a line into them, `curved` smooths a line, `meeting` finds where a ray lands on them. |
| `bust.js` | A head and neck to draw a portrait from: `bust({ age, jaw, hook, lined, gaze, beard, ... })`, with bones, lids over the eyes, creases by age, and `iris` for what is seen in an eye. |
| `pencil.js` | Drawing with a pencil: `lit` (how dark a solid is where), `shadeIn` (lines laid until the page is that dark), `hoops` (lines round a form), `contour`, `locks` of hair, `lead` by grade. |
| `thin.js` | Thin things in the round: `blade` (a leaf, a petal: two sides, folds, cups, teeth, veins, turning over), `tube` (stems, roots), `egg` (seeds, anthers), and `seen`, what of them shows, which way it faces and grows, and its lines. |
| `wash.js` | Watercolour built up on them: `washIn`, a clear wash by a field, and `touchIn`, a small brush nearly dry, stroke beside stroke until a place is as dark as asked. |
| `head.js` | A head by age and build: `head`, `paintFace`, and hair as masses, `paintHair`. |
| `people.js` | `hand` and `handAt`, `arm`, `trunk`, `collar`, `reach` for an elbow, `paintHand`, `folds`, `bendFolds`. |
| `posture.js` | `postureOf('leaning on the counter, tired')`: the numbers a body is bent by, and the words that were not known. |
| `person.js` | Someone whole, by age, posture and clothes (`WEAR`): `person`, `foot`, `foldsOf`, `paintPerson`. |
| `furniture.js` | `chair`, `stool`, `table`, `counter`, `bench`, `shelves`, `crate`, `barrel`, `gate`; `cupAndSaucer`, `plate`, `jug`; `holding('cup')`, a hand with a thing in it (`HELD`). |
| `space.js` | Rooms and streets by one eye: `placeIn`, `room`, `wall` and its windows, `stairs`, `ground`; `paintOpening`, `paintStairs`, and `slab` for any flat thing with four corners. |
| `places.js` | Whole places at an hour (`PLACES`, `HOURS`), and what they are made of: `heap` and `paintClouds`, `houseFront`, `cobbles`, `cottage`, `paintBoat`. |
| `outdoors.js`, `weather.js` | Twelve more places, all made with one `kit`; seasons, rain, fog, wind and snow over any of them. |
| `scene.js` | A painting from a sentence alone: `paintingOf`, and the `COMPOSITIONS` it tries. |
| `sentence.js`, `placing.js` | What a sentence says (`readScene`: who, doing what, by what), and where it all goes (`placed`). |
| `doing.js`, `arms.js` | Verbs as poses and what they need: `DOINGS`, `addDoing`. Where a hand goes, by a word: `ARMS`. |
| `things.js` | Some eighty everyday things by name: `object('bicycle')`, `addThing`. |
| `creatures.js` | Animals and birds, standing, walking, running, eating, sitting, lying, asleep: `creature('hen', { doing: 'eat' })`. |
| `moods.js` | A limited palette for a feeling (`MOODS`): `moodFor` a scene, `seenIn` for its colours. |
| `book.js` | The same characters over several pictures, printed with their words: `bookOf`, `paintPage`, `seenAgain`, `printed`. |
| `styles.js` | One picture in one material or another (`STYLES`): gouache, oil, pastel, ink and wash, a lino print. |
| `group.js` | Several people and things under one light: `gather`, which says what is wrong with them, and `paintGroup`. |
| `animals.js` | A dog or a cat, sitting, standing, walking, running, eating, lying or asleep: `beast`, `paintFur`, `paintMuzzle`. |
| `hand.js` | `gesture(points, 'flick')`: pressure, speed, tremor and drift along a line. `tracker()` for a pointer. `hatch()`. |
| `follow.js` | `follower()`: a line from a pointer as a drawn one is: a mouse's whole px evened out without cutting its bends, weight from how the hand goes, a point where it flew off; `showTip` draws the last moment of it up to the pointer. |
| `brush.js` | `BRUSHES` (bundles of hairs) and `MEDIA` (how each lies, moves and dries). Any number of either can be given with a stroke. |
| `paper.js` | The sheet: washes, glazes, masking fluid, and `draw()` for any medium. `keep()` and its `restore()` go back to a moment. |
| `body.js`, `bristle.bk` | Paint that lies on the page: what each hair lays, takes up and has left. |
| `water.bk`, `lay.bk` | Water and what it carries; the colour of layers of paint, and the light on them. |
| `soak.bk` | The same water in a sheet without size (`surface: 'rice'`), which drinks it: edges feather, nothing pools, no rims. |
| `powder.bk` | Pastel and charcoal: a hard face over the tooth, which leaves powder on the heights; a finger that moves it; fixative. |
| `pastel.js` | A box of `sticks`, and `work(page, want, { box, way })`: a coloured sheet worked up and down from its own tone. `soften` is a finger. |
| `pigments.js` | The pigments: what they take from light, what they cover, how they behave in water. |
| `example.js` | The painting worked through below. |

## Making a picture

**1. Say what it is of, and where the light is.** One light, from one side, written down as a constant
(`LIGHT = [right, down, toward us]`) and given to every `model`, every shadow and every highlight. Then choose
the medium for the subject: watercolour where the paper is the light (snow, rain, mist), ink where there is
hardly colour, gouache for clear flat shapes and light over dark, oil for form and thick light, pastel for
fur and sun, pen where there is much to say and little to paint. Six to eight pigments, white among them for body paint.

**2. Plan five to fifteen shapes.** Each is an outline and the one colour it is with eyes half shut. Where a thing
goes from light to dark (a sky, a wall by a lamp) make it two or three bands with `edges: 'lost'`, or the
plan says a middle tone that is nowhere in the picture. Look at `views(['plan', 'plan values'])`: if the
picture does not read there, no painting will mend it. `faults()` tells of shapes that only just touch and of even spacing.

**3. Paint from the back forward and from the large to the small.**

| | Body paint (oil, gouache, pastel) | Washes (watercolour, ink) |
|---|---|---|
| first | `underpaint` in a middle or dark tone, then `plan.sketch` | sketch, then `mask` whatever stays white |
| big shapes | `blockIn` and `grade`, thin (`thick: 0.35`), brush 40 to 80 px | the palest wash over most of the page, wet into wet; `flow`, `dry` |
| things | `model`, five tones from dark to light, brush about a fifth of the thing's width | each darker layer smaller than the last, `dry()` between for a hard edge, none for a soft one |
| pulling together | `glaze` over the shadows, `lose` where two darks meet | one clear shadow colour over everything, late |
| last | darkest darks under things, then the few thick lights, `rim` | `unmask`, then a very little gouache |

**Ink on rice paper** is painted otherwise: `createPaper({ surface: 'rice' })` and `draw(gesture(...), paint, { medium: 'ink', brush: 'wolf' })`,
a few strokes, each left to be seen, and most of the sheet bare. Black runs from 0.02 (hardly there) to 1.
- *Wet*: `area(outline, {}, { water: 0.6 })` and `flow(40)` first, and the stroke spreads into mist. Let it `dry()` for a hard edge.
- *Two sides*: `two: { black: 0.7 }` over pale ink is a ridge in one stroke, dark on one side and gone on the other. Which side is dark goes by the way the line runs.
- *Dry*: `load: 0.55` and `reach` of a few hundred px, dragged: the hairs part into streaks and break up over the grain. `reach` is how far it goes before it is spent.
- *Weight*: a third number at each point of a `gesture` and `corners: true`, heavy at the corners and light between, makes rock of a line.

**A pencil drawing** is lines on `createPaper({ surface: 'drawing' })`, a sheet with a fine tooth. A pencil gives by how hard it is pressed,
and `grade` is its lead, from -1 (hard and grey) to 1 (soft and black). To shade something in the round:

```js
const s = solid(parts, { at, scale, cells: 700 }), light = [-0.7, -0.45, 0.6];
contour(page, s.outlines('skin')[0], { light });                 // hard away from the light, lifted toward it
shadeIn(page, lit(s, { light }), { way: hoops(s, [0.2, 1, 0]) }); // round the form, as dark as the light says
```

- `shadeIn` looks at the page after each of its goings over and draws only where it is still too light. Its `dark` is any (x, y) => 0 to 1, or
  null for bare paper, so a drawing is finished in one place and let go in another by multiplying it.
- *Small things*, such as eyes: a second `solid` with `within` round them, and `shadeIn` with `fine: 0.55`. Give both passes a `where`, one the
  other's opposite, and there is no seam.
- *An eye* wants less shade than its socket (`shades: { eye: 0.55 }` in `lit`), and a light left bare in it.
- *Hair* is not shaded but drawn: `locks` along `s.combed(...)`, over a weak tone.

**Flat gouache** is shapes, not strokes: `p.flat(outline, color)` lays one whole, in one mixture, and hides what is under it. `flats` finds the shapes:

```js
const at = wetPlace(cam, [standing({ z: 11.5, outline: house, color: '#6a5a50' }), ...], { sky: '#6f7f92', lamps: [{ at: [2.7, 3.9, 8.6], color: '#ffd9a0' }], clear: 24 });
flats(p, at.shone, [0, 611, W, H - 611], { n: 15, smooth: 6, angle: 1.55 });                           // the wet ground, up under everything's feet
flats(p, (x, y) => (at.stands(x, y) || y < 611 ? at.seen(x, y) : null), [0, 0, W, 960], { n: 17 });     // what stands on it, and the sky
```

- Give each part of the picture its own `flats`: many mixtures and a small `smooth` where one is to look, few and a large one where edges are to be lost.
  With one for all, a small bright place gets hardly a colour of its own.
- `rough` says where the wet lies still (0.005, a mirror) and where it is stirred (0.1, lights stand long). Pools of the one in the other make it a road and not a lake.
- Rain itself is a few strokes, and only where there is light to see it by. A crown at every splash is a lawn, a ring at every drop a pattern.

**A plant**, or anything thin that bends, is `thin.js` for the form and `wash.js` for the paint, on a smooth sheet (`tooth: 0.4, grain: 3, relief: 0.05`):

```js
const leaf = blade({ spine: [[0, 0, 0], [60, -90, 30], [150, -120, 0]], wide: 40, teeth: toothed(12), veins: pinnate(9), turn: [[0, 0], [0.4, 0], [0.75, 2.8], [1, 3]] });
const s = seen([leaf], { at: [300, 500], within: [0, 0, 800, 800], light: [-0.6, -0.6, 0.5] });
for (const e of s.edges()) contour(page, e.line, { open: true, grade: -0.25, size: 1.5 });                            // a hard pencil first
washIn(page, s.field((k) => 0.4 + 0.6 * s.shade[k], { soft: 5 }), { sap: 0.12, gamboge: 0.1 });                       // pale, lights left
washIn(page, s.field((k) => s.shade[k] * Math.min(1, s.toLine(k, leaf.veins) / 1.4)), { sap: 0.4 }, { flow: 8 });     // the green, veins left out
touchIn(page, (x, y) => { const k = s.cell(x, y); return k < 0 ? null : 0.25 + 0.4 * s.shade[k]; }, { paints: [{ sap: 0.6 }, { sap: 0.7, indigo: 0.2 }], way: s.way(0.7, 1) });
```

- Two or three washes at a tenth to four tenths, each dry before the next, then touches. A tone given in one wash is a print; the touches are what makes it a leaf.
- *Under sides* are paler and warmer, and their veins stand up: a little dark along each in place of light.
- *A white petal* is bare paper. Its shade is `sepia` and `cobalt` at 0.05 each; cobalt alone is violet. Only what stands over it and what turns from the light gets any.
- *Which lies on which*: petals that overlap want each a step nearer to us than the last, a twentieth of its length, and the lower ones no more `cup` than the upper, or they pass through each other.
- *A study* of a part is the same page with `corner` and a larger `scale`, and `within` the same box: ten seconds in place of a hundred.

**4. Look after each passage, not at the end.** `look.mark()` before it and `look.sheet()` after. If a passage is
wrong, `p.undo('passage')` and do it again: paint laid over a mistake shows it. For something small,
`crop(box)` or a `study`. Work at `scale: 0.5` until it is right, then at 1.

## Judging values

Value is how light a thing is, whatever its colour, and it does most of the work. Lightness is Oklab's, 0 to 1:
0.02 is hardly seen, 0.1 is plain.

- Open `views(['values', 'squint'])` before the painting itself. In `values` the things should part from what is
  round them; in `squint` you should still be able to say what it is.
- `values().range` under 0.3 is a flat picture. White and black are kept for a few places: a white jug is nearly
  all greys, with one spot of white, and something in shade in a sunny room is darker than the sunlit table however white it is.
- `compare().order` names pairs that are the wrong way about. Mend those before anything else, and the largest shapes first.
  `ordered` and `masses` sum it up for the big shapes. `alike` goes square by square, and leaves or fur bring it
  down with nothing wrong: use it against a `reference`.
- Where plan and picture differ, look at both. As often as not the painting is right and the plan was too simple: then mend the plan.

## Mistakes made here, and what caused them

| What was seen | Why | What to do |
|---|---|---|
| Clouds edged with stitches, dabs in a row | Strokes at every nth point of an outline | Unlike lengths, gaps, sizes and depths: draw each from `chance`, not only the place |
| Bricks all unfinished in the same way | One line of code drew each of them | Vary what is done, not only where |
| A cloud like a capsule | Lobes of one size along a flat foot | Place the circles by hand: two unlike heights, a low shoulder, a broken foot |
| Reflections like a tangle of sticks | `dabs` point up to 0.55 rad either way | `stray: 0.05` on still water |
| A patch of light with a comb for an edge | `blockIn` with `edge: false` ends all its rows on a line | `dabs` with a `where` that thins out, or `grade` |
| A blush like patches stuck on | Opaque dabs of another hue at one value | Two thin `glaze`s, the second smaller |
| Pale discs at the feet of trees | A limb ends in a round | Cut it with `less`, and put grass or shadow over the foot |
| A line right across the picture behind everything | One long stroke at the horizon | Several, broken, darker, some left out |
| Markings down the middle of a lane | A third dry stroke between two ruts | Look at what a mark will be taken for, and leave it out |
| Petals like a pumpkin | Lines of dark at even steps, all of full length | One fold and a little shade from the foot |
| Background painted over the ears | `dabs` do not know what is in front | `clear: (x, y) => !within(outline, x, y)` |
| Twigs that all fork alike | Each limb parted in the same angle and length | `branches`: one goes on, the other leaves it thinner, shorter and wider |
| Ruts like rails | One dark stroke of even weight for each wheel | `broken`: pieces of unlike length, the ground's own colour left between |
| Lights on clouds like confetti | A short thick dab wherever the outline faced the sun | `glints`: a few, in one or two places, bent along the form |
| Outlined bricks scattered evenly | A chance for each brick by itself | `grouped`, one field for pen and wash both, and whole parts of the wall left empty |
| A mark that is taken for a thing (an arrow on the moon, strips on a table) | A detail put in to fill a place | If you cannot say what it is of, leave it out |
| A rock that is a black hole | One dark all over it | Two or three planes; the ones toward the light left as they were |
| A head that looks bald, with a cap | Smooth shading, and the knot lighter than the hair | Mass first, with an outline against what is behind; then locks of unlike width, dark between |
| An arm that ends in nothing | It was drawn as far as it was looked at | Decide what the hand is doing, then `reach` back to the shoulder |
| Ears out at the sides, a chest like a column | Parts placed one at a time | Give the widths in head widths, and let one part go behind another |
| Form showing its underpaint in steps | `model` with too little `cover`, or no `fill` | `cover` 2 to 2.6 |
| A thing thin and grey after the block-in | `use` carries `thick`, `tooth` and `size` on within a medium | Say `thick: 1` when the things begin |
| A shadow as a hard shape over what stands in it | A glaze goes over everything | `around: [outlines]`, and `soft` 20 or more |
| A dark shell stamped on every chest | Folds from a line that closed to a point, in the cloth's darkest tone | Folds open outward, are a step from the tone round them, and are few |
| A bright wedge of bare board behind things | Strokes as long as the page, each bowed its own way | Long strokes nearly straight (`bow` under 0.005) |
| Teeth along a wall or a window | Strokes laid at a slant and ended on a straight edge | `grade` and `blockIn` with their `edge`, which is laid along it |
| A shaded form with a dark rim all round | The page was looked at with the bare paper beside it, so its edges seemed too light | `shadeIn` and `touchIn` leave out what `dark` gives null for; `seenDark` does with `only` |
| Fine strokes that run into puddles | Washes' worth of water on a small point | `touchIn`, or `depth: 0.03` |
| Green that is grey | Three or four pigments in one mixture | Two and white; `mix(color).recipe` tells, and `off` above 0.08 says the palette has not got it |

## One worked through

`example.js` is a mug and a lemon in five stages, about 80 lines. What to look for after each:

1. **Ground and drawing.** A warm middle tone, so that both darks and lights will show on it. The drawing need only place things.
2. **Big shapes.** Wall and table go from light at the left to dark at the right with `grade`: that is already the
   light of the picture. The shadows go in now, with the big shapes, since they are as large as the things. In `squint` there are three values.
3. **Things.** The handle before the mug, which covers its ends. `model` is given four tones and the light. In
   `values` each thing has a light side against a darker wall and a dark side against its shadow; if one side goes, change what is behind it.
4. **Edges.** The table's edge is lost on the left where nothing happens. The darkest strokes of all go under each thing, or it floats.
5. **Lights.** Three, thick, each where the surface faces the light. If a fourth seems wanted, something is too light elsewhere.

Whole pictures in each medium are in `apps/painting/gallery`, made in the same order.

## People and animals

They are made in the round, so that a head can be turned and still be the same head. `solid(parts, { at, scale })` looks at the
parts from straight in front; places are `[right, down, toward us]`, the unit is a head's height for people and a
shoulder's for animals, and a turn is `[yaw, pitch, roll]`, yaw above 0 to our right.

```js
const h = headAt(head({ age: 68, hair: 'bun', nose: 1.1, smile: 0.3 }), [0, -0.95, 0.1], [0.6, 0.15, 0]);      // three quarters
const wrist = [-0.4, 1.4, 1.1], elbow = reach([-0.7, 0, 0], wrist, [1.4, 1.1], [-1, 0.5, 0]);
const right = handAt(hand({ side: 1, pose: 'hold' }), wrist, { along: [0.8, 0.3, 0.3], back: [0, -0.5, 0.85] });
const s = solid([...h.parts, ...trunk([-0.7, 0, 0], [0.7, 0, 0], [0, 2.4, 0]), ...arm([-0.7, 0, 0], elbow, wrist), ...right.parts], { at: [480, 460], scale: 180 });
const way = s.combed({ to: h.to(h.marks.knot) });
paintParts(p, s, { coat: COAT, sleeve: COAT, skin: SKIN, hair: { tones: HAIR, along: way } }, { light });
paintFace(p, s, h, { skin: SKIN, light });  paintHair(p, s, 'hair', HAIR, { way, light });  paintHand(p, s, right, { skin: SKIN, light });
bendFolds(p, s, 'sleeve', [[-0.7, 0, 0], elbow, wrist], { thick: 0.25, tones: COAT, light });
```

- **Start at the hands.** Say where they are and what they hold, then find the elbows. A hand and what it holds go in one
  solid, or the fingers will not go round it. What passes between hand and body (a violin, a table) wants two solids, painted in that order.
- **Tones are five**, dark to light. `tonesOf(color)` makes them; the darks should lean to the colour of the room.
- **Someone** is made by `head`'s numbers: change three or four of them by a tenth or a fifth, not all. Age does the rest.
- **Hair** is its mass first. `combed({ from })` lies away from a crown or a parting, `combed({ to })` goes in to a knot.
  Use few wisps.
- **Folds** begin where cloth is held or bent. `bendFolds` lays two or three across an elbow or a knee. Where nothing bends there
  are few: `folds` with `n: 2` from the armpit toward the other hip, or from a waist down to a hem with `widen: true`.
- **Skin** has its own five tones, `skinOf(color)`, with a pinker light side. It stops short of its lightest tone, and a light on a face is less than a step above its light side. White dabs look like flour.
- A face under 130 px high is painted as its darks and lights. A hand under 40 px has four or five strokes, one under 16 px is one mass.
- **Cloth** wants few values in broad planes: `steps: 7` in a part's look, with `along` the way it falls and `length: 5`.
- A face or a hand looks wrong for reasons that nothing here measures. `crop` it at twice its size and look, every time.

`apps/painting/gallery/studies.js` is a sheet of all of these, and the first place to look after changing them.

## Whole people, in a place

```js
const cam = camera({ horizon: 390, center: 640, height: 1.45, focal: 960 }), page = [1300, 950];      // plan.js
const hall = room(cam, { left: -2.5, right: 2.6, back: 6.2, high: 2.8, page }), window = hall.wall('left').opening(4.2, 0.9, 1.3, 1.4);
const g = gather(cam, [
    { called: 'ana', age: 31, at: [-1.1, 3.3], face: 0.95, say: 'sitting, happy', looks: 'ben', set: 'here', wear: ['jumper', 'skirt'] },
    { called: 'seat', thing: chair(), at: [-1.1, 3.3], face: 0.95, set: 'here' },
    { called: 'ben', age: 38, at: [0.4, 4.2], say: 'standing, holding a cup', looks: 'ana' },
], { light, page });
console.log(g.said);                                                     // whose face is hidden, heads on one level, nobody overlapping
paintGroup(p, g, { looks: { ana: { skin: '#cf9c7e', hair: '#5b3322', jumper: '#a8443a', skirt: '#4b4a5c', shoe: '#33282a' }, seat: { chair: '#74492c' }, ben: { ... } } });
```

- Places are metres, `[across, away]` on the ground, and `face` is radians to our right of facing us. A figure's own places are heads.
- **Words** give a posture: how one stands or sits, what the hands do, the mood. `postureOf` tells what it could not read in `unread`;
  put a number right with `pose: { nod: 0.3 }`, or a hand with `pose: { right: { at: [right, down, toward us] } }`. `ARMS` lists what a hand can do.
- **Clothes** are from `WEAR`, painted by name in `looks`. `{ kind: 'skirt', long: 0.7 }` hangs to 0.7 of a head above the ground.
- Who touches what (a chair, a table, a counter) shares its `set`: they are one solid, and hide each other rightly.
- Hands that hold each other: `hands: [['ana', 'left', 'mia', 'right']]`. A right hand is on our left when its owner faces us.
- `g.outline('ana', 'jumper')` is for the plan. A head under 34 px gets no face; one under 60 gets planes, not features: brow, sockets, the sides of the nose.
- What stands on a table has the table's `set`, and `up`, its height off the ground.

`poses.js`, `cafe.js` and `street.js` in `apps/painting/gallery` are made so.

## A picture from a sentence

**1. Describe.** A sentence names a thing and leaves out the picture. `commission(sentence, answers)` wants eight answers:
the moment, the place, the light, where we stand, what is looked at first, the big values, the medium, and what is
left out. Choose a moment just before or after something happens. The place is told by three things at most.

**2. Plan.** One solid for each figure, and their outlines as shapes: `plan.shape('face', s.outlines('skin')[0], ...)`. Give the names in `focus` to shapes.

**3. Values.** `tryPlan(plan, { focus })` ranks what draws the eye. If `reads` is false, change values in the plan until it is true: darken
what is behind the focus, or bring some other strong edge closer to what is round it. Look at `plan values`. Do not paint yet.

**4. Paint** as above, back to front. Keep every light the same `LIGHT`.

**5. Look** at `views()`, then at a `crop` of each face and hand, and say in one sentence what you see. If it is not the sentence you
were given, that is the first fault.

**6. Paint again.** `repaint(look, { focus })` lists what can be measured, the gravest first: values that are the wrong way
about, then shapes too light or dark, then edges. Do the first two, look again, and only then the rest. Put what you saw yourself
in step 5 before any of it. Stop when a change makes nothing better.

`violinist.js`, `waiting.js`, `apples.js` and `nighttrain.js` in `apps/painting/gallery` each keep their `brief`.

### Without being asked anything

```js
const it = paintingOf('An old man mends a net by the harbour at dusk, a child watches');
console.log(it.brief, it.unread, it.said);                // its own eight answers, words it did not know, what is wrong with the plan
const p = await createPainting(it.sheet);  it.paint(p);
```

- Any sentence to a file: `bro-headless --grant files,declared lib-tests lib/paint/examples/scenes.js -- "<sentence>" [style] [composition] [mood]`.
- It knows the places of `ALL_PLACES`, five hours (`HOURS`) and lamplight, the `SEASONS`, rain, fog, snow and wind, the people of `KINDS`, the
  animals of `creatures.js`, the things of `things.js`, the postures of `posture.js` and the verbs of `doing.js`. `readScene(sentence)` gives what it
  read in `cast`, and in `assumed` what it filled in. A noun it does not know is painted as nothing and is in `unread`.
- Where a thing is: under, beside, by, behind, in front of, on, in, at, between, far from, in the distance. 'The door' or 'the tree' is the place's own
  where it has one (`near`). What is pushed, fed, ridden or cooked on goes where its verb puts it.
- Two who play chess have a board between them; two who shake hands, dance or hug face each other and touch.
- More words are data, and every sentence knows them from then on:

```js
addThing('birdbath', { words: 'bird ?baths?', wide: 0.6, looks: { stone: '#a9a294' },          // metres; [right, down, toward us] from the ground
    make: () => [limb([[0, -0.1, 0, 0.1], [0, -0.7, 0, 0.07]], { name: 'stone' }), ball([0, -0.74, 0], [0.3, 0.07, 0.3], { name: 'stone' })] });
addDoing('sprinkle', { words: 'sprinkl(es|ing)', pose: { right: 'scatter', nod: 0.2 }, needs: 'flowerpot', ahead: 0.8 });
```

- The first person named is the focus: their clothes take the first colour that makes `tryPlan` read. Who watches looks at them; who
  talks looks at the one they talk with; who sits is given a seat; a grown person and a child who walk together hold hands.
- Five `COMPOSITIONS` are tried small: as one comes upon it, past something near that the page cuts (a bow, a trunk, a doorway), from low down
  and large against the sky, small in a wide place, and close by. Each gets a score: whether it reads and how strongly, who is hidden or cut off, who
  overlaps, how far off the middle the first person stands and how large, and whether the scene asks for it. The best is painted, turned out of doors so that
  the first person stands a third across. `it.compositions` has them all with a `plan()` to look at; `{ composition: 2 }` takes that one.
- `{ style: 'pastel' }` is one of `STYLES`. Oil and pastel are the same strokes in another medium. `'ink and wash'` and `'lino print in two colours'`
  paint a study first, take its values, take it off the page and begin again on bare paper; they look at the page while painting, so `p.plan()` cannot hold them.
- `{ mood: 'mist' }` is one of `MOODS`: six pigments, and every colour drawn toward two to four hues. The hour, the season and the weather choose it when it is not
  said. For a painting made by hand, `p.palette(...MOODS.ember.pigments)` and `p.tune(seenIn('ember'))` do the same to every colour mixed after them.
- Brushes go by the subject: the sky broadest, then ground and walls, cloth about twice as broad as skin, and whoever is not looked at first broader than who is.
- In the rain paving shines (`paved` places): houses, people and a lit lamp lie upside down in it, broken by the stones.
- Each picture's clouds are its own. Those farther off than the first person have more of their edges lost; a low sun
  or a lamp catches the edges that face it; a thin shade quiets the page away from the first person. In fog, and early and late in the country, mist lies
  low over what is far, in soft veils (`veil`), each before what is farther than it.
- Lamps and lit windows throw light on the ground at dusk and at night; by day posts, things and animals throw shadows the way people do. Fallen leaves lie
  thick under the trees and in drifts elsewhere, smaller the farther off. A market stall that is near has someone keeping it.
- A child has a larger head, with round eyes low in it, and wonders at what it watches, hears or finds; otherwise it smiles, unless a word says how it feels.
  Goslings, lambs and other young stand round a grown one of their kind, and whoever watches someone who has several animals by them looks at the animals.
- It is a beginning, with everything in its right place. A picture worth keeping is then planned by hand, from step 1.

### The same people again: a picture book

```js
const book = bookOf({ title: 'The Goose Nobody Lost', cast: { Nell: { kind: 'girl', age: 8, wear: ['dress'], colours: { dress: '#b8402f' }, head: { hair: 'braid' } } },
    pages: [{ say: 'Nell feeds five hens in the farmyard', text: 'Every morning Nell counted the hens.' }] });
const made = [];  for (const page of book.pages) made.push(await paintPage(page));
look.write(seenAgain(made, 'Nell'), 'nell.png');  writeFile('book.pdf', printed(book, made.map((m) => m.image)));
```

- `addCharacter(name, who)` makes a name known to every sentence. Whoever has one keeps their age, build, head, hair and clothes in every picture; `out` is what they
  wear in the wet and the cold, best in the same colours. An animal has a `coat` and a `scarf`, a band of colour round its neck.
- Give each a silhouette and one strong colour of their own. `seenAgain` puts one character's figures from all pages side by side.
- `say` is for the painter, plain and short. `text` is for the reader, and tells what the picture cannot.
- `examples/story.js` is a story in eight pictures; `examples/book.js` paints it, a few pages at a time if asked (`-- 1 2 3 4`), and binds it as a PDF.

## How paint behaves

- A paint is `{ pigment: how much }`, or a colour, which is mixed from the palette. In a wash 0.1 is a tint and 0.5 a
  wash; in body paint 1 is a film that all but covers. Colour is worked out in twelve bands of the spectrum, so blue and yellow make green.
- Eight pigments at a time are on the palette of a page. A painting changes them by itself; what is wet or
  open dries when there is no room for another.
- Oil stays open until `dry()`: a brush that goes through it comes out with some of it on its hairs, and lays
  that further on. `tack(0.5)` lets it stand a while. Water laid over body paint sets it first, and body paint dries water.
- Body paint covers what is open under it as well as what has set (a medium's `over` says how well), and a brush
  that goes far through open paint takes on its colour.
- Pencil, charcoal and pastel catch on the grain by how hard they are pressed, move under `smudge` and lift
  under `eraser`. A lower `tooth` fills the grain. Pen and marker do not move.
- Pastel and charcoal are powder: pressed lightly they lie on the heights of the sheet, and what was there before, or the paper, is
  seen between. So a second colour goes over the first without hiding it, and the two mix in the eye. Each pass fills the tooth a little, until
  a stick only slides; `page.fix()` makes what is there hold and gives tooth back. `brush: 'edge'` is the stick laid flat, `turn` the way it is held.
- For them the sheet is best coloured, and is the middle tone: `createPaper({ surface: 'laid', color: '#87766a' })` (the ribs of the wires show; `'velvet'` is even).
  Give `work` a picture whose half-tones are the paper's own tone, and it leaves the paper there. Lay in with the broad `GOINGS`, `soften` what is round
  and no edge that matters, then `LAST`, which stays crisp. A box needs sticks between the lights and the darks of each thing: with too few, skin goes in patches.
- Thick paint is lit from the upper left along its ridges.
- The same strokes give the same picture, and `openPainting(p.save())` is that picture again. A study
  (`p.study(box, { scale: 3 })`) is a part of the page painted again larger; the raggedness and
  the patches of a wash fall where they do on the page, but how far it runs while wet differs with the scale.

## Looking

- `compare()` gives for each shape of a plan its value and colour, how far each side of its painted edge is from
  where it was drawn, how wide that edge is, and which pairs are the wrong way about in value. With a
  `reference` picture in place of a plan it gives the worst places and what has slid.
- `faults()` finds dull brown grey among clean colour, shapes that only just touch, even spacing, one half
  mirroring the other, a page of one value, a thing dead centre. They are places to look at.
- `sheet()`, `crop()` and `views()` make pictures within what an agent's eye takes whole, with what is
  compared side by side at one scale. Repetition, and marks that read as something else, only looking finds.

Tests: `lib-tests/test_paint.js` (washes), `lib-tests/test_pencil.js` (pencil, shading, a head to draw), `lib-tests/test_thin.js` (leaves, petals, thin washes), `lib-tests/test_flat.js` (flat shapes, a wet street), `lib-tests/test_people.js` (forms in the round, people, animals, commissions), `lib-tests/test_figures.js` (posture, clothes, rooms, groups), `lib-tests/test_scenes.js` (six sentences painted, five compositions, five styles), `lib-tests/test_book.js` (moods, characters, a book), `lib-tests/test_places.js` (every place, season and weather), `lib-tests/test_doing.js` (verbs, animals, things, relations; `test_doing_sheets.js` paints them), `lib-tests/test_painting.js` (the rest). Used by `apps/painting`.
