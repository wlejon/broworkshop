# still

Things on a table, exactly where they are; what shows of them from one place under one sun; and somebody who draws them.

```js
import { named, posed } from '/lib/still/solids.js';
import { cup, table, windowWall } from '/lib/still/things.js';
import { look } from '/lib/still/seen.js';
import { drawn, lay } from '/lib/still/drawer.js';

const wall = windowWall(), solids = [wall.solids, table({ nick: 0.17 }), named('cup', posed(cup({ full: 0.7 }), { at: [0.3, 0, 0.1], turn: 0.5 }))];
const seen = look(solids, { eye: [0.3, 0.6, 1.7], at: [0, 0, 0], page: [1500, 1100], focal: 1400, sun: [-0.42, 0.6, -0.68], through: wall.through });
const strokes = drawn(seen, { haste: 0.6, care: { cup: 1, table: 0.4 }, patience: 20000 });
lay(page, strokes, { indigo: 0.8 }, { medium: 'pen', size: 2 });            // a page of lib/paint/paper.js, its pigments loaded
```

| File | What it is |
|---|---|
| `solids.js` | Surfaces with the lines somebody would draw of them: `turned`, `box`, `flat`, `tube`, `blob`, `cloth`; `posed` and `named`. |
| `things.js` | A kitchen in the morning: `table`, `windowWall`, `chair`, `cup`, `plate`, `bowl`, `egg`, `teapot`, `toast` with its bites, `paper`, `glasses`, `radio`, `carton`, `duck`, `key`, `pack`, `jacket`, `plant` and more. |
| `seen.js` | `look`: the lines that show, how dark each place is, what the sun is on, whose each place is. |
| `drawer.js` | `drawn`: the strokes of a person, from numbers of what they are like (`PERSON`). `lay` puts them on a page. `loosely` is for colour that does not end where the line does. |

- Uprights are drawn upright, as people draw them, however far down one looks; `upright: false` is a camera.
- `care` is by thing, 0 to 1: at 0 it is not on the page, under a half its lines are begun and let go, and near 1 even a quick hand slows down for it and
  finds its small lines. This says more of who draws than the line does.
- `patience` is all the line there will be, in px. It ends in the middle of a stroke, so put in `order` first what they would look at first.
- `tones` are lines laid where a thing is darker than `from` and not as dark as `to`. With `to` low and a yellow crayon they are the sun.
- `planes` in a tone gives its lines one way on what lies, another on what faces us, a third on sides. One way over everything looks like a filling.
- `grow` makes larger what is cared for. Over about 0.3 things begin to stand in one another.
- A thing thinner than 4 mm (a wire, a string, a stem) is one line. What lies flat is hard to know from a low seat: lean it a little toward the eye, as one draws it.
