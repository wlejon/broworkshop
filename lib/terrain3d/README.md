# terrain3d

A map's land as a 3D scene: a raster of heights and layers of `bro.geo` in, a landscape to fly over out.

```js
import { Landscape, localTime, roadRules } from '/lib/terrain3d/index.js';

const scene = canvas.getContext('scene');
const land = new Landscape(scene, {
    heights,                                            // a GeoRaster of metres
    cover: { wood: [{ layer: forest }], water: [{ layer: lakes }], rivers: [{ layer: rivers, stroke: '#00f', width: 3 }], built: [{ layer: towns }] },
    over: [{ layer: roads, rules: roadRules(46.5, [{ metres: 7, least: 0.5, stroke: '#8a8780', edge: [1.3, '#b8b1a0'] }]) }],
    buildings, labels: [{ at: [8.0, 46.5], text: 'Horn\n3 210 m', kind: 'peak', rank: 2 }],
    when: localTime('2026-06-21', 17, 8),
});
const camera = land.pose([8.0, 46.4], 900, 0, -15);     // over a place, by heading and pitch
// each frame:
land.update({ ...camera, aspect: canvas.clientWidth / canvas.clientHeight }, dt, canvas.clientHeight);
```

| Option | What |
|--------|------|
| `heights` | a raster in any system, or `Heights` of one, to share its coarser copies |
| `cover` | lists of `bro.geo.view` entries: areas of `wood`, `built` and `water`, lines of `rivers` |
| `over`, `background` | entries drawn on the ground, tiles too; a `background` covers what grows there |
| `buildings` | a layer of outlines, or a function from a box in degrees to one. `height`, `building:levels`, `roof:shape` and `building` are used; what is missing is guessed from size and kind |
| `trees` | trees that are known one by one, `{ at, tall, across, evergreen }` in metres; then only they and the forests' stand, none along hedges or in gardens |
| `labels` | `{ at, text, kind, rank }`, kind `city`, `town`, `village`, `peak` or `water` |
| `center`, `bounds` | degrees; at most 1600 km of land are in one scene |
| `steep`, `sea`, `when`, `finest` | heights so many times as high; whether 0 m and below is water; a Date; metres along the smallest tile (180) |

## What it does

- `update(camera, dt, height)` streams what a camera sees, a few ms a frame. `fill(camera)` makes all of it at once;
  `await prepare(camera)` waits for tiles from files or the network too. `pending` counts what is still to come.
- `setWhen(date)` sets sun, sky, exposure, lit windows, leaves, grass and the snow line. The climate is a middling one
  for the latitude, not the place's own.
- Open land that is low and not steep is painted as fields between hedges, and built land as gardens and yards; they are made up,
  not the map's. Trees stand along the hedges, on commons and in gardens, not on houses or on the lines of `over`. That takes
  `cover.wood`: without it no trees are drawn but those of `trees`.
- `roadRules(lat, kinds)` gives rules for lines as wide as they are in metres, with an edge on both sides.
- Houses beyond 3 km are the same ones in larger meshes without shadows, up to 9 km; past that the ground has a town's colour.
- `setSteep(n)`, `setOver({ over, background })`, `labels.setList(list)`, `labels.on`.
- `pick(camera, u, v)` gives the place under a point of the picture, `at(place, over)` a place's point in the scene.
- `sight(from, to)` says whether one place sees another, and what hides it. `showSeen(place, { eye, reach })` marks all that is
  seen. Both reckon as `bro.geo.viewshed` does, with the Earth's curve and refraction; trees and buildings hide nothing.
- `flight(keys)` is a camera's way, `pose(t)` its moment. Keys come from `along(line)`, `orbit(place)`, `descend(box, place)` or by hand.
  It stays above the ground.
- `save(path, camera, { paper, dpi, title, words })` writes a `.png`, `.jpg` or `.pdf`.
- `filmOf({ make, keys, when })` is a scene for [lib/film](../film/README.md): `register('fly', filmOf(…))`, then a clip of media
  `{ kind: 'scene', name: 'fly', width, height }`.

## How the land lies

The scene is in metres about `center`, x east, y up, z south, in Web Mercator shrunk to true size there; lengths far north or
south of the centre are off by as much as Web Mercator's. The ground bends as `viewshed` has it, so a straight line in the scene
is a line of sight, with stretched heights too.

| File | What |
|------|------|
| `index.js` | `Landscape` |
| `frame.js`, `heights.js` | places and metres; heights at any fineness |
| `land.js`, `paint.js` | the ground's tiles, which change over without a jump; layers drawn for each |
| `strokes.js`, `fields.js` | roads as wide as they are; where fields and hedges lie, the same as `shaders/fields.bk` |
| `trees.js`, `buildings.js`, `plots.js` | what stands on it, in squares about the eye |
| `labels.js` | names |
| `sun.js`, `sight.js` | sun, light and season; what is seen |
| `flight.js`, `picture.js`, `ways.js` | flights, pictures and films |
| `shaders/` | ground, fields, trees, houses, and the noise and snow they share |

Tests: `bash scripts/validate.sh --tests 'lib/terrain3d/tests/test_*.js'`. The apps are `apps/maps` and `apps/place`, their 3D.
