# lib/place: plans of a place from map data

```js
import { readPlace } from '/lib/place/index.js';

const here = readPlace('town.osm.pbf', { bounds: [10.70, 59.90, 10.73, 59.92], heights: bro.geo.readRaster('heights.tif'), zone: 'Europe/Oslo' });
const a = here.missing();
a.text;                    // where a bench, a stop or a crossing is missing, and why
a.assumed;                 // sentences on what it takes for granted: show them too
a.map().save('missing.pdf');

here.siteFor('a playground: shady, within 5 minutes of a school, must be quiet', plots).text;
```

Each question gives `{ sentences, text, assumed, map(options) }` and its own results. `map()` is a `bro.geo.map`; `options`
go over its size, title, theme and box. `drawing(options)` gives the layers that map lays over the town, and `here.base` what lies under
it, for a map of one's own. No map data comes with it, and nothing here uses the network.
Places are `[lon, lat]`; a town or a part of a city is a good size.

`new Place({ streets, buildings, things, heights, bounds, zone })` takes layers of `bro.geo` from anywhere, with OpenStreetMap's tags as
columns. `streets` lines share a vertex where they meet. Only `streets` is needed; without `heights` the ground is level. A column
`traffic` (vehicles a day) and `lorries` (percent) on streets are used in place of what is usual for their class.

| Question | What |
|----------|------|
| `walkable()` | streets that are good to walk, shared with slow cars, poor or closed, with the reason |
| `wheels({ from, to })` | slopes, steps, rough ground and homes cut off for a wheelchair; or the way between two places and what is in the way |
| `shade({ day, from, to, every })` | sun and shade of each street by the hour; `map({ hour })` shows one with its shadows |
| `coolWay({ from, to, day, hour })` | the way with less sun, beside the quickest |
| `noise({ night, cell })` | road noise in dB(A) as a raster, `at(place)` and at each home's loudest side |
| `missing({ what, most })` | where a `'bench'`, `'stop'` or `'crossing'` helps most, by the walks of all homes |
| `within(place, { minutes, speed, wheels })` | what is within 15 minutes on foot; without a place, for all homes |
| `water({ rain, share })` | paths of rainwater, hollows with their depth after so many mm, buildings in the way |
| `sight({ from, to, eye, target, reach })` | whether one place sees another and what hides it; with only `from`, what is seen; with only `to`, the streets that see it |
| `siteFor(what, area, { most, apart })` | the best places for something |

## siteFor

`what` is a name, with wishes after a colon: quiet, sunny, shady, level, dry, step-free, busy, view, near homes, near or within some minutes of
a thing, away from a thing or from a main road. `must be` leaves out all that fails it, `above all` counts double, `if possible` half.
Without wishes the usual ones for a playground, kindergarten, school, café, bench, garden, park, doctor, pharmacy, grocer, market, home or library are taken
(`USUAL`). What is not understood throws with a list of what is. `area` is a box, or a layer of areas; of several, such as plots, each gets its best point.

Each of `sites` has a `score` of 100 and `marks`: what was measured for each wish. A site that is quite wrong in one of them loses by it even if all others are met.
The answer also says how often the first stays first when the wishes are weighed otherwise.

## How it is reckoned

- **Walking**: Tobler's speeds by slope. **Wheelchair**: up to 5% is easy, over 8% closed. Slopes are taken over no less than the heights are apart.
- **Shade**: a ray to the sun (lib/sky) over a grid of ground, houses and trees, every 8 m along a street. Trees let 15% through in leaf; those that lose their leaves about half in winter.
- **Noise**: RLS-90, each road in short stretches with one screen between, no echoes. It gives an impression and is not a survey.
- **Missing**: every home walks to the nearest grocer, bakery, school, kindergarten, doctor, pharmacy and stop. A bench is missing where the next is over 200 m away, a stop over 400 m, a crossing where walks change sides of a
  busy road with none within 60 m.
- **Water**: `bro.geo.drainage` on the heights. Houses, drains and culverts are not in it. Buildings count as in the way in 10 cm of water, or on the path from more than 3 hectares.

What the map does not have is taken as not there. What lies beyond its edge is unknown, so take a wider box than the part that is asked about.

| File | What |
|------|------|
| `place.js` | the place, its maps, and names for where a point is |
| `surface.js` | the grid, and lines of light, sound and sight through it |
| `ways.js` | streets as pieces up to 60 m, and the least time or length over them |
| `kinds.js` | things and homes by their tags |
| `walk.js`, `shade.js`, `noise.js`, `missing.js`, `near.js`, `water.js`, `sight.js`, `site.js` | the questions |

`examples/town.js` is a town made in code. `examples/make.js` asks everything of it, and writes the maps into `tests/out/place`:

```
../bro/build/Release/bro-headless.exe --grant declared,files lib-tests lib/place/examples/make.js
```

Tests: `bash scripts/validate.sh --tests 'lib/place/tests/test_*.js'`. The app is `apps/place`.
