# Creek

A stony creek in a spruce glen, from morning to moonlight: photoscanned
matter over grown and thrown geometry, under bro's physical sky, with its
sounds. Drag looks, WASD walks, 1 to 9 go to the views, from a hand's breadth
over the stones to sixty metres up. T lets time run on to the next of morning,
day, dusk and night, `[` and `]` turn the hour by hand, M mutes.

| File | What |
|------|------|
| `land.js` | the creek's shape: channel, gravel bar, cut bank, the glen's sides, and where soil, turf and gravel lie |
| `scans.js` | the scans: colour and height, normal and roughness, and the height on the CPU |
| `build.js` | grids of vertices, rows of instances, a hook set on a node |
| `stones.js` | the bed of pebbles, the cobbles in their drifts, the boulders, the rock fallen from the crags |
| `plants.js` | the sward, in tufts of blades, the roots under its lip, heather, bracken, willow scrub and the spruces |
| `creek.js` | puts it together with the ground, the log, the water and its current, and the mist; `VIEWS`, the places it is looked at from |
| `day.js` | the hour: where the sun and the moon stand, the exposure, the eye's night vision, stars and fireflies; `HOURS` |
| `voices.js` | the sounds, made sample by sample: water from the bubbles it traps, air in needles and grass, six birds' songs, crickets, the glen's echo |
| `sound.js` | each sound in its place, heard from the camera, by the hour and the wind |
| `shaders/matter.bk` | reading, blending and wetting a scan, and the sun's net of light on the bed |
| `shaders/*.bk` | a hook for each kind of thing |
| `tests/look.js` | a still of every view with its GPU time, at any hours named |

The water's hook bends the rendered bed by its ripples and finds the banks
and trees again along each reflected ray, in the frame's own colour and depth.
The ripples ride a current worked out for the channel and its boulders.

One light is the sun and then the moon. It changes hands with the sun 10°
under, when the last twilight and the moon just risen light the glen alike, so
the change does not show. The night is lit 240 times as brightly as a real
moon would, to stay within the HDR frame's half floats; the exposure takes it
back out.

## The scans

CC0, from [ambientCG](https://ambientcg.com), at 1K PNG with their Color,
Displacement, NormalGL and Roughness maps: `Gravel022`, `Ground068`,
`Ground054`, `Rock030` and `Moss002` in `../bro-data/materials/<id>/`, and
`Grass004` and `Bark006` in `assets/plants/` (`assets/plants/download.sh`).
