# Place

A town, what can be known of it, and what a change would do. [lib/place](../../lib/place/README.md) answers, `bro.geo.view` draws
the answer on a map one moves and zooms, and [lib/terrain3d](../../lib/terrain3d/README.md) shows it in 3D with the sun of a day and
hour. It begins with a town got from OpenStreetMap, a file, or Middleham, which is made in code.

```
bro apps/place [town.place | town.osm.pbf | streets.geojson | walk.gpx | heights.tif] ...
```

## What can be shown

One button each: **Walking**, **Wheelchair**, **Shade** by the hour, **Noise** by day and night, what is **In reach** of a place or
of every home, the **Way** from A to B on foot or in a wheelchair, what is **In sight**, where a bench, a stop or a crossing is
**Missing**, where the water of **Heavy rain** goes, and the **Best spot** for something new, by what is wished for it.

Under it are its settings, its numbers, and what was found as rows; a row leads to its place on the map. **In words, and how it is
reckoned** unfolds the reasons and what is unsure: what the map does not tell and was taken for granted. The pins A and B are
dragged, set by a name in their fields, or by a click on the map while a way still lacks an end. Any other click tells what is there.

The field **Find a place, or ask** goes to a name, and takes the same questions and changes as sentences: "The coolest way to the
school at 3 pm in July", "Who sees the new tower?", "Close Church Street to cars". Places are named by what is on the map, by streets
("Main Road by East Street"), by latitude and longitude, or as "here" and "there", the pins. A way without a start begins at a home
that three in four homes are nearer than. Several things are put in at once ("Add 3 benches in South Street", "Put trees and a café at
the market"), and what was put in last is "it": "Move it to the church", "Make it 60 m high", "Remove it"; "Start over" takes all of them out.
A wish that lacks its place is asked for it, and "at the market" completes it. How many there are of something, how long, high or steep
it is, and where one can buy bread is said in a line. Sentences are matched by patterns (`wishes.js`, `ask.js`), not by a language model;
a word with one letter wrong is read as the known one, and the reply says so.

## Changing

Draw a path, a row of trees, a building or another thing, or close a street from one crossing to the next. In words a street can also
be made slower ("30 km/h on Main Road"), which changes its noise. What is shown is reckoned
again, with its numbers before and after; **Compare** puts both maps on the two sides of a divider. Where the cars of a closed
street go instead is not reckoned, and new trees count as full grown; the answer says so.

## Files

- **Save** keeps all of it in one `.place` file: the map's data and heights, the changes, the pins, and what was shown. Changes that
  were not saved are kept aside and offered the next time.
- OpenStreetMap (`.osm.pbf`, `.osm`, `.osm.gz`), and GeoJSON, KML or shapefiles with its tags as columns: lines with `highway`,
  areas with `building`. Several files are taken together.
- A GPX track or a GeoTIFF of heights on the place that is open is laid over it; a track elsewhere is a place of its own.
- Of a map wider than about 4 km the 2.6 km with the most houses are reckoned; **Use this view** takes others.
- **Get a town** asks nominatim.openstreetmap.org where a name is, and overpass-api.de for the map there. Coordinates, or a map's
  address from a browser, need only the second. Nothing is sent before a button is pressed, and the dialog names the server.
- **Export** writes the map as PDF, SVG or PNG, a report with maps, numbers, reasons and doubts as PDF or HTML, and the 3D view as
  PDF, PNG or JPEG.

## For agents

`globalThis.place` does without the page what the page does. What cannot be done throws, and says why.

| Call | What |
|------|------|
| `await open(files)` | files, or the made town without any; gives `state()`. Before it nothing is open |
| `await save(file)` | a `.place` file |
| `await say(sentence)` | a question or a change; gives `{ asked, kind, title, sentences, unsure, difference, numbers }` |
| `await change({ kind, … })` | `path` or `trees` with `line`; `close` with `at` or `name`, and `to: 'cars'` or `'all'`; `slow` with `at` or `name`, and `speed`; `building` with `at` and `high`; `thing` with `what` and `at` |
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
| `views.js` | the views, and their questions as a kind with options |
| `panel.js`, `findings.js`, `field.js` | the column beside the map; its rows; a field for a place's name |
| `wishes.js` | sentences that put in, move, change and take out, and what there is on the map |
| `ask.js` | sentences as questions, closed streets and paths |
| `changes.js` | changes as data, put into the layers a place is made of |
| `open.js`, `get.js`, `placefile.js` | files, the made town, OpenStreetMap; the dialog that asks it; `.place` files |
| `board.js`, `looks.js` | the map, its pins, divider and tools; layers and key |
| `space.js` | 3D |
| `report.js` | maps and reports in files |

Tests: `bash scripts/validate.sh --tests apps/place`.
