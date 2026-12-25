# linemap: a line map that lays itself out

From where the stations are, and which lines call at them, to a map one can read: ways in eight directions, few bends, even gaps,
lines that share a track side by side, and every name clear of every line, mark and other name.

```js
import { linemap } from '/lib/linemap/linemap.js';
import { measurer, paint } from '/lib/linemap/draw.js';

const network = {
    stations: { alder: { name: 'Alder End', x: 0, y: 1 }, ... },           // any unit; y goes down
    lines: [{ id: 'red', name: 'Red', colour: '#c33', stops: ['alder', 'birch', ...] }],   // first stop again at the end: a ring
    water: [{ id: 'brook', name: 'Brook', points: [[-12, 17], ...] }],     // optional
};
const map = linemap(network, { gap: 66, size: 13, measure: measurer(13) });
g.translate(20 - map.box.x0, 20 - map.box.y0); paint(g, map);

const next = linemap(withOneLineMore, { gap: 66, size: 13, measure: measurer(13), before: map });
```

`before` is the map to go on from: what stands on it stays where it can, and names keep their side. The same network always gives the
same map.

| option | |
|---|---|
| `gap` 64 | px from station to station. Where names cannot stand clear, the map is drawn up to `grow` (1.5) times as large; the result's `gap` says what it came to |
| `pitch` 8, `wide` 6 | px between lines side by side, and how thick they are |
| `size` 13, `measure(text)` | how high names are, and how wide a text is at that size (`measurer(size)` in a page) |
| `shakes` 60, with `before` 12 | how long it looks for a better map |

The result: `lines` (`corners` with their radii), `stations` by id (`x`, `y`, `spots` where each line passes, `label`), `water`, `box`
round all but the water, `crossings` of lines side by side. `touching` lists the names it could not clear and `faults` counts ways that
lie on each other: both are to be empty and 0, so ask before showing a map nobody has looked at.

Time: sixty stations on seven lines take about 10 s, a line added to them about 3 s, on one core. Lay it in a worker where somebody waits.

## How it is done

- `graph.js`: every place where tracks cross, or cross water, becomes a node, so that who lies on which side of what is kept. `even()`
  makes all stretches about as long as each other without turning them, and goes only as far as nothing changes sides.
- `route.js`: knots on the corners of a grid, ways found one by one by what they cost: length, bends, straying from where they belong. A
  shared corner is dear, not forbidden, so the search can go through a bad map to a better one. Knots are tried in the places round
  them, alone and in pairs; whole sides of the map move by a row; then a corner is upset and settled again.
- `bundle.js`: the order of lines side by side with the fewest crossings, how far off the middle so that a line goes straight on, and
  corners that run parallel.
- `names.js`: up to 48 places for each name, one row or two; the choice with nothing touching that reads best.
- `morph.js`: `plan(network, map)` the lines where they really run, `laid(map)` where the map has them, and `morph(from, to)(t)` between
  any two of those.
