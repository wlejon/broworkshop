# Halt

A country railway halt on a wet night: a platform with its lamps and their
pools of light, a brick waiting room under a canopy, a level crossing, and a
single line away into the dark. Ring, and a railcar comes down it, stands with
its doors open, and goes. The hour, the year, the weather and the grass are
`lib/nature`'s. Here is what is the halt's own.

```
../bro/build/Release/bro.exe demos/halt
```

Drag looks, WASD walks; the bar at the foot of the view has the hour, the
season, the rain, the car, the lamps, the sound and the places to look from.

## How it is made

`land.js` is the country as numbers: the line and its bed, the lane over it,
the platform, the fields and the hills. `land.bk` is the same on the GPU, and
everything that stands on the ground asks one or the other where that is.

What is built is built as the page loads, of `lib/nature/made.js`'s shapes, and
one hook (`stuff.bk`) gives each piece its matter by the number it carries:
brick laid in its bond, tar, planed board, slate, paint that has flaked, glass.
Rain darkens what it falls on and runs down what is upright, not what a roof
keeps dry. Puddles fill the low places of the platform and the lane as it
rains, and are mirrors: the lamps, the lit windows and the car stand in them.

The lamps are the engine's lights, and `lib/nature/lamps.js` tells them to the
haze and the rain as well, so a lamp on a wet night has its glow about it and
the drops are bright where they fall past it.

`service.js` is the working of the line. A car is called for from one end or
the other; its signal clears; the crossing warns, shuts and opens by where the
car is; it brakes so as to stop at its mark, opens its doors, and goes. The car
(`railcar.js`) is lit inside, its wheels turn by how far it has gone, its lamps
are white ahead and red behind, and the light of its windows goes with it.

## Files

| File | What |
|------|------|
| `halt.js` | builds it all; the lamps by the hour; `VIEWS` |
| `land.js`, `shaders/land.bk`, `around.js`, `shaders/lay.bk` | the country, and how things are laid over it |
| `shaders/ground.bk`, `puddle.bk` | how the ground looks, and where water stands |
| `strewn.js` | ballast, grass, birches |
| `country.js` | the hedges, the trees in them, the houses |
| `chimneys.js` | smoke from the houses' kitchen chimneys (the library's `smoke.bk`), carried off on the breeze: every house has its fire in when it is cold, some in summer for the kettle; and the railcar's exhaust, a pale haze over its pipes as it stands and a grey puff as it opens up, swept back as it goes |
| `cattle.js` (`lib/nature/cow.js`, `shaders/cow.bk` there) | a few black and white cows in the field behind, out from spring to autumn: they graze on a step at a time, look up as a car goes by, and two of them lie |
| `birds.js` | jackdaws over the fields by day, when it is dry |
| `fallen.js` | the birches' leaves: thick under each tree, over the platform and against its fence, between the sleepers; some coming down, and those by the rails thrown up after a car |
| `matters.js`, `shaders/stuff.bk` | the matters things are made of, by number, and how each looks |
| `platform.js`, `signs.js` | the platform, the waiting room, the lamps; the nameboards, the timetable, the clock |
| `track.js`, `where.js` | the rails, the wires, the fences, the signals, the crossing |
| `railcar.js`, `service.js` | the car, and its comings and goings |
| `walls.js` | what is stood on, and gone round |
| `parts.js`, `sound.js`, `voices.js`, `singer.js` | what is said as it loads, and what is heard: the rain on the canopy, the engine, the joints, the brakes, the horn, the crossing's bell |
| `tests/look.js` | stills of its views, with their GPU time |
| `tests/test_halt.js` | that a car calls and the line works for it, that the lamps keep their hours, and that it sounds |
