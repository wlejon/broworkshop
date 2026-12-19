# Valley

A small piece of country that goes on whether or not anyone is there: a
stream, its grass, six red deer and the weather. It can be changed while it
goes on. Move the stream and the deer and the grass live with it; rewrite the
rules they go by; undo either. Close it, and when it is opened again the time
since has gone by in it.

```
../bro/build-release/bro demos/valley
```

Drag looks, WASD walks (shift runs). In the bar at the foot of the view:

- **Move the stream**: take hold of it and draw it aside, up to 12 m from its
  bed. Where it ran lies bare, and greens over in some days.
- **Rules**: the grass's, the deer's and the sky's, as JavaScript. *Apply*
  puts what is written there in force at once, or says which line is wrong and
  changes nothing. *As it came* puts the app's own back.
- **Undo**, **Redo**: any change, of either kind. The time that has gone by
  stays gone by, and the deer stay where they are.
- **An hour on**, **A day on**: let time go by, and be told what came about.

Started with `BRO_CONTROL=1` in the environment, it can be changed from outside
by the same way, with `bro-ctl eval`: `valley.host.change({ rule, text })`,
`valley.host.change({ course })`, `valley.host.undo()`.

## How it is made

**The record** is all that is saved (`world/store.js`, one file in the app's
data folder): the stream's moves, the rules that were rewritten, the changes
made and undone, and the world as it last stood.

**The rules** (`world/rules/`) hold nothing between one step and the next.
Each has a `step` for a tenth of a second and a `pass` for an hour and more, so
an evening lived through and a month away go by the same file.

**The world** runs in a Worker made of the rules' text (`world/host.js`,
`world/core.js`). A change makes a second Worker with the changed rule or
course in it, beside the one that is going on. It is tried there on a copy of
the world: some steps, someone walking up, a week. A rule that throws, never
ends, or leaves the world without its deer or its grass (`world/check.js`) is
thrown away with its Worker. One that does well takes the world over from where
it has got to meanwhile. A rule that fails only later is put back by itself,
and the world goes on from where it was last whole.

**What is seen** is made of the world, and could be made again from it at any
moment. `world/land.js` is the country as numbers and `shaders/land.bk` the
same on the GPU. The stream's course is in neither: it is a module of its own
(`shaders/course.bk`) which `country.js` writes for each course and swaps under
the running kernels, and the ground, stones and grass are then laid anew about
the eye. The meadow's grass comes from the world cell by cell, and a deer's
body (`herd.js`) walks after the deer it is of.

It is drawn as finely as the GPU has time for (`pace.js`), which on a small GPU
and a large window is at fewer pixels than the window has.

The ground, grass, stones, sky, weather and deer's bodies are `lib/nature`'s.

## Tests

`tests/test_world.js` and `tests/test_rules.js` run the world with nothing
drawn: time lived and passed over, changes good and bad, undo, a world taken up
again after days. `tests/test_place.js` holds the two lands together and goes
through the page's own hands; given `shots` as well as `world` it keeps
pictures of each step in `tests/out/shots`.
