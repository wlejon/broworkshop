# Place

A town that is asked in words. [lib/place](../../lib/place/README.md) answers, `bro.geo.view` draws the answer on a map one moves
and zooms, and [lib/terrain3d](../../lib/terrain3d/README.md) shows it in 3D with the sun of a day and hour. Without a file it opens
a town made in code.

```
bro apps/place [town.osm.pbf | streets.geojson | walk.gpx | heights.tif] ...
```

## Asking

"Where can a wheelchair not go?", "The coolest way to the school at 3 pm in July", "Where would a bench be used most?", "Who sees
the new tower?". The answer has its reasons in sentences, a key to its map, and what is unsure: what the map does not tell and was
taken for granted, and how a word was understood ("the school" is the nearest of two).

Places are named by what is on the map, by streets ("Main Road by East Street"), by latitude and longitude, or as "here" and
"there", the marks A and B that a click on the map sets. A way without a start begins at a home that three in four homes are nearer
than. Sentences are matched by patterns (`ask.js`), not by a language model; what is not understood is said, with what is.

## Changing

Draw a path, a row of trees, a building or a thing, or close a street from one crossing to the next, or say it: "Close Church Street
to cars", "Plant trees along South Street", "Build a tower of 40 m at the market". The question is asked again of the place before
and with the change; **Compare** puts both maps on the two sides of a divider. Where the cars of a closed street go instead is not
reckoned, and new trees count as full grown; the answer says so.

## Files

- OpenStreetMap (`.osm.pbf`, `.osm`, `.osm.gz`), and GeoJSON, KML or shapefiles with its tags as columns: lines with `highway`,
  areas with `building`. Several files are taken together.
- A GPX track or a GeoTIFF of heights on the place that is open is laid over it; a track elsewhere is a place of its own.
- Of a map wider than about 4 km the 2.6 km with the most houses are reckoned; **Take what is in view** takes others.
- **Get…** asks overpass-api.de for the map about a place, only when **Get it** is pressed, and sends it only that box.

The map is saved as PDF, SVG or PNG, a report with maps, numbers, reasons and doubts as PDF or HTML, the 3D view as PDF, PNG or JPEG.

## For agents

`globalThis.place` does without the page what the page does. What cannot be done throws, and says why.

| Call | What |
|------|------|
| `await open(files)` | files, or the made town without any; gives `state()` |
| `await say(sentence)` | a question or a change; gives `{ asked, kind, title, sentences, unsure, difference, numbers }` |
| `await change({ kind, … })` | `path` or `trees` with `line`; `close` with `at` or `name`, and `to: 'cars'` or `'all'`; `building` with `at` and `high`; `thing` with `what` and `at` |
| `await undo()`, `await redo()` | |
| `mark(a, b)`, `when({ day, hour })`, `compare(on)`, `in3d(on)` | |
| `saveMap(file)`, `saveReport(file, questions)` | the report is of the last answer, or of several questions |
| `state()` | name, streets, things, changes, day and hour, marks |
| `examples`, `changes` | sentences that are understood |

## Source

| File | What |
|------|------|
| `main.js` | the page, and `globalThis.place` |
| `desk.js` | the place, its changes with their history, the question asked before and after |
| `ask.js` | sentences as questions and changes |
| `changes.js` | changes as data, put into the layers a place is made of |
| `open.js` | files, the made town, OpenStreetMap |
| `board.js`, `looks.js` | the map, its divider and tools; layers and key |
| `space.js` | 3D |
| `report.js` | maps and reports in files |

Tests: `bash scripts/validate.sh --tests apps/place`.
