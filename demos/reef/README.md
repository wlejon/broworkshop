# Reef

A coral reef from under the water: two walls of old coral with a channel of
sand between them, a span across it, heads standing off in the blue. The sun
comes in through the waves; what grows there is planted by its light, its
slope and its depth; what swims there steers itself. The hour, the page, the
waves and the tools are `lib/nature`'s. Here is what is the reef's own.

```
../bro/build/Release/bro.exe demos/reef
```

Drag looks, WASD swims the way one looks; the bar at the foot of the view has
the hour, a shower, the sound and the places to look from.

## The water

The light is worked out once for all that is in the water. `net.bk` lets rays
in through the waves (`lib/nature`'s `chop.js`), each bent by the slope where
it goes in, and counts where they come to at sixteen depths: a map of the
sun's light, gathered and spread, that tiles over the reef. Every hook reads it
(`brine::net`), and so does the water itself (`water.bk`), which is how the
shafts in it meet the moving lines on the sand.

`brine.bk` is the rest of the sea's optics: what is left of the light at a
depth (red going about three times as fast as green, the farther for a low
sun's slant way down, so that an evening's light on the reef is dim and blue
and not gold; the eye's white is set warm by day as a diver's eye adapts, and
cooler as the sun goes), what the water takes of a thing's light on its way to the eye, red
first, and what the water sends of its own. A volume can only dim what is
behind it evenly, so the march takes the grey part and `drown::drowned`, which
every surface under the water ends with, takes the rest. The surface from below
(`ceiling.bk`) is a window straight up, with the sky and its clouds drawn
together in it, and a mirror all round that.

## Files

| File | What |
|------|------|
| `reef.js` | builds it all, and swims; `VIEWS` |
| `shape.js`, `shaders/reef.bk`, `shape.bk` | the rock and the sand as a distance, sampled on the GPU: the rock's mesh, how open each place lies, what keeps fish and swimmer off it |
| `surface.js`, `shaders/net.bk`, `ceiling.bk`, `water.bk` | the waves, the light under them, the surface from below, the water; under a shower (`lib/nature/showers.js`) the light goes even, its net and shafts gone, the sun's disc behind cloud and the surface pocked by the drops |
| `shaders/brine.bk`, `drown.bk`, `surge.bk` | the water's optics; a surface under it; how it goes to and fro |
| `sunlight.js` | the hour: the sun and the moon on their ways, bent by the water, the sky over it, how the eye is set; its clock keeps the tropics' day (`keepsClock`), the sun up from 6:36 to 18:52 the year round |
| `shaders/rock.bk`, `sand.bk` | old coral under turf, pink crusts and skins of sponge; sand in ripples |
| `corals.js`, `garden.js`, `shaders/coral.bk` | fifteen shapes of things that grow there, where each grows, and their flesh: cups, mazes, pale tips, what bends to the swell |
| `shoals.js`, `fish.js`, `shaders/shoals.bk`, `fish.bk` | thirteen kinds of fish, whitetip reef sharks among them: what each looks like, where it lives, how it goes, when it is out; steered on the GPU, each by its own kind about it, the rock, the eye, what hunts it (the trevally, and the nearest of the sharks and the manta) and where it is bound; the silversides, six thousand in one ball, find each other by cells |
| `turtle.js`, `manta.js`, `round.js`, `shaders/turtle.bk`, `manta.bk` | a turtle and a manta ray, each on a round of its own |
| `moray.js`, `shaders/moray.bk` | giant morays, each with its head out of a hole in the bare rock of a steep side: it sways, breathes through its jaw, and draws back as one swims near |
| `clam.js`, `shaders/clam.bk`, `maze.bk` | giant clams, that shut as one comes near |
| `eels.js`, `shaders/eel.bk` | a garden of eels on the open sand, that go into their holes from one who swims up, and by night |
| `jellies.js`, `shaders/jelly.bk` | moon jellies, that drift over the reef by night |
| `motes.js`, `shaders/mote.bk` | what drifts by the eye; by night some of it lights up where one swims |
| `parts.js`, `sound.js`, `voices.js`, `singer.js` | what is said as it loads, and what is heard: the waves from below, snapping shrimps all over the rock, parrotfish biting, soldierfish drumming by night, a whale far off, the fizz of rain on the surface |
| `tests/look.js` | stills of its views, with their GPU time |
| `tests/test_reef.js` | that it stands up, keeps its light, its fish and its hours, and sounds |
