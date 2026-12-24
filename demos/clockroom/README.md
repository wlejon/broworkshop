# Clockroom

A clockmaker's room: a bench under the window with a movement in pieces on it,
the sun in over the roofs across the lane, and on every wall clocks that go.
They keep the hour the bar shows, each beats at the rate its pendulum's length
gives it, and at the hour they strike, no two quite together. The hour, the
page and the tools are `lib/nature`'s. Here is what is the room's own.

```
../bro/build/Release/bro.exe demos/clockroom
```

Drag looks, WASD walks; the bar at the foot of the view has the hour, the
rain, the lamps, the sound and the places to look from.

## How it is made

Everything in the room is built as the page loads out of `lib/nature/made.js`'s
shapes: turned, sawn, cut from plate, run as moulding. A vertex carries what it
is made of, which piece it is, and where in that piece it lies, so one hook
(`stuff.bk`) gives all of it its matter: a board is sawn out of a log, its rings
and pores running on round its edges, and brass keeps the lines of its
polishing. What does not move is gathered to a mesh for each part of the room
and kind of drawing; each wheel, hand and pendulum that moves is a node.

A clock's going is in `works.js`: a train of wheels, each turned by the one
before it in the ratio of their teeth, let on a tooth at a time as the pendulum
passes. The skeleton clock on the bench has all of it in sight. Few clocks are
set quite in beat, so each tock comes a little late or early (`lean`).

What a clock sounds like is its works' (`lib/clockwork/sounds.js`): every sound it makes
but its bell is a blow on brass plates and wheels that ring, held in a case
that answers lower and soon stops, each kind with its own plates and case. A
tooth landing on the pallet, recoiling and settling is its tick; the skeleton
clock's comes through its glass dome, which keeps back the highest of it and
rings a little. A clock that strikes gives warning four minutes before, its
train let run a moment and caught; at the hour the train runs, its fly
whirring (each leaf of the fly's pinion a small blow on the same works), a
hammer's tail slips off its pin before each blow, and when the count is done
the train is caught with a clack. The cuckoo's doors clap open and shut, and
its hammer strikes a little wire gong with each call. The mantel clock's gong
is a steel wire held at one end, its notes a held wire's, close together,
heard through the case it is screwed to.

The light comes in at the window as the hour has it and the engine's bounced
light carries it about the room. Two reflection probes hold what polish
mirrors: one for the room, and one whose floor is the top of the bench, for what
stands there.

A shower comes over the lane now and then, or when asked for (`rain.js`). The
sky closes and no sun comes in; drops fall beyond the window, and on its glass
beads gather and stay while some grow heavy and run. Each is a lens: the hook
of the glass (`wetpane.bk`) takes what is behind it from the frame, upside down.
The room keeps the year by the month on its calendar: from December to February
what comes over is snow, drifting down slowly in the lane (`fall.bk` draws drop
and flake alike), and it lies on the roofs and sills across the way, lingering
long after. On a winter night frost grows on the panes, in from each one's
edges and furthest at its foot, in feathers; it glows with the sky through it
by morning, and is gone by late morning.
Across the lane a gas lamp and the neighbours' windows are lit at dusk.

An iron stove stands in the corner (`stove.js`), kept in by day and made up for
the evening and the wet: its fire is seen through the mica of its door and
lights the corner, and the kettle on it steams. The fire is the bonfire's gas
and flames on logs that are never seen to burn away (`/lib/fire/hearth.js`),
in a firebox the door looks into, its strength the stove's by the hour. The steam, and the tea's on the
bench, is marched through a box about it (`steam.bk`). The cat on the chest is
limbs run into one another as a field and meshed by `Mesh.surfaceNets`
(`cat.js`); its coat is sixteen shells of that mesh cut to hairs (`cat.bk`). It
breathes, an ear goes now and then, and it purrs to whoever comes close. Every
few minutes, or as often as not when a clock strikes, it lifts its head from
its paws, opens its eyes and looks about, and lays it down again: the head
turns at the neck in the coat's hook, the neck bending into it.

## Files

| File | What |
|------|------|
| `room.js` | builds it all, and walks; `VIEWS` |
| `shell.js` | the walls, the floor, the window, the lane and the roofs across it |
| `matters.js`, `shaders/stuff.bk` | the matters things are made of, by number, and how each looks |
| `bench.js` | the bench: tools, the lamp, the movement on its stand, the hanging lamp |
| `furnish.js` | the clocks in their places, the watches, the cabinet, shelves, rug, papers |
| `walls.js` | an engraving of a clock tower, framed under glass, and a supplier's calendar at this month with the days gone by struck out |
| `living.js` | the coat, hat, scarf and umbrella, the curtains, the tea |
| `stove.js`, `shaders/steam.bk` | the stove, its fire by the hour, its kettle; the steam |
| `cat.js`, `shaders/cat.bk` | the cat |
| `clocks.js`, `skeleton.js` | each kind of clock's case; the skeleton clock |
| `works.js` | their going: trains, pendulums, hands, strikes |
| `dials.js` | their dials, drawn |
| `light.js` | the hour: the sun and the moon through the window, the lamps, how the eye is set; the clocks keep the month's day (`keepsClock`), so in December the sun is up from 8:05 to 15:55 by them |
| `air.js`, `shaders/air.bk`, `mote.bk` | the dust in the sun |
| `rain.js`, `shaders/fall.bk`, `wetpane.bk` | showers: the sky, the drops in the lane, the drops on the glass |
| `parts.js`, `sound.js`, `voices.js`, `singer.js` (and `lib/clockwork/sounds.js`) | what is said as it loads, and what is heard: the clocks' works (ticks, striking trains, gongs), the bell, the cuckoo, the stove, the cat, the rain, the lane through the glass |
| `tests/look.js` | stills of its views, with their GPU time |
| `tests/test_clockroom.js` | that it stands up, keeps time, strikes, and sounds |
