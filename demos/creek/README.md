# Creek

A stony creek in a spruce glen, from morning to moonlight and from spring
through winter: photoscanned
matter over grown and thrown geometry, under bro's physical sky, with its
sounds. Drag looks and WASD walks. The bar at the foot of the view, which goes
out when the mouse is still, has the rest: the hour on a track to drag along,
with stops at morning, day, evening, dusk and night, or let run on; the four
seasons, the year running on to the one that is pressed; a shower
to bring over or send on (one comes of itself now and then), which in winter is snow; the fire and the
sound; and nine places to look from, a hand's breadth over the
stones to sixty metres up. A small fire burns on the gravel bar from dusk,
till rain puts it out.

| File | What |
|------|------|
| `land.js` | the creek's shape: channel, gravel bar, cut bank, the glen's sides, and where soil, turf and gravel lie |
| `carve.js`, `shaders/carve.bk` | the glen's sides, eroded on the GPU as the creek loads: the land rises, streams cut down by what drains through them, and slopes fall back to what their beds of rock will hold |
| `scans.js` | the scans: colour and height, normal and roughness, and the height on the CPU |
| `build.js` | grids of vertices, tubes and twigs' cards, rows of instances, a hook set on a node |
| `around.js`, `shaders/lay.bk`, `shaders/land.bk` | what is laid about the eye as it goes: a kernel lays the stones, grass and ground of each cell that comes within reach, on the land as `land.bk` has it on the GPU |
| `terrain.js` | the ground: square tiles of a grid, finer the nearer, each easing into the coarser one that takes over from it |
| `stones.js` | the sorts of stone, from grit to blocks, how thick each lies and how far out; the named boulders, the rock fallen from the crags |
| `plants.js` | the sward, in tufts of blades, hung with dew by night and in the morning and with drops after a shower, the roots under its lip, willow scrub and the spruces |
| `brush.js`, `shaders/brush.bk` | heather, in flower from summer, and bracken, rust in autumn, in drifts up the glen's sides |
| `herbs.js`, `shaders/herb.bk` | what stands among the grass, each in drifts of its own: bent in seed, rushes, ferns, daisies, buttercups, harebells and umbels |
| `log.js`, `shaders/log.bk` | the spruce blown over across the cut bank: its trunk, the stubs of its boughs, its roots and the earth they tore up |
| `moss.js`, `shaders/moss.bk` | cushions of moss, sprig by sprig, where the hooks of the log and the boulders colour them mossy |
| `creek.js` | puts it together with the ground, the water and its current, and the mist; `VIEWS`, the places it is looked at from |
| `clouds.js` | the clouds: the tiling noise that shapes them (`shaders/billow.bk`, made on the GPU), how many there are, their drift, and the map of the shade they lay on the land (`shaders/shade.bk`) |
| `birch.js`, `shaders/birch.bk` | silver birches, gold in autumn and bare in winter, in groups on the flat and up the gullies, and the odd dead spruce |
| `sprigs.js`, `shaders/sprig.bk` | the twigs the spruces, birches, willows and brush are hung with, drawn as the creek loads: spruce needle by needle, birch leaf by leaf, heather bell by bell, bracken leaflet by leaflet, willow from scanned leaves, each with the way they face |
| `walk.js` | where a walker's eye goes: level over the stones, round the trees |
| `wind.js` | the breeze, which comes and goes at random: the plants, clouds, fire and sounds all follow it |
| `fire.js`, `shaders/smoke.bk` | the fire: its ring of stones, sticks and coals, flames, sparks and light; lit by the hour or by hand, put out by rain and lit again after it; the steam as it is rained on and the smoke as it goes out |
| `ui.js`, `ui.css` | the bar at the foot of the view |
| `burn.js`, `shaders/burn.bk` | the fire's gas, a fluid simulated on the GPU: 80 x 144 x 80 cells of a centimetre, whose fuel, heat and lift are the flames |
| `birds.js`, `shaders/bird.bk` | what flies: swallows along the stream and buzzards over the glen by day, and none by night nor from when a shower comes over (`weather.js`'s `fair`) till it has passed |
| `dipper.js`, `shaders/dipper.bk` | a dipper on the boulders, bobbing and looking about it, off low over the water to another when one comes near |
| `deer.js`, `shaders/deer.bk` | a stag and five hinds on the grass: they graze, look up, wander on together, come down by twos and threes to drink every few minutes, and trot off when one comes near; the stag lifts his head to roar, most at dusk; their legs walk by planted hooves, bent to reach them |
| `finches.js` | a charm of goldfinches: they hop and peck by the water, go up all together, sit in a spruce, and come down again |
| `heron.js`, `shaders/heron.bk` | a grey heron in the shallows: it watches, stalks on a step at a time, strikes and swallows, and rows off along the stream to fish another place every few minutes, or when one comes near |
| `geese.js` | a skein of greylags, now and then, over the glen in two arms, calling as they go |
| `flesh.js` | a body from its bones: round cones melted together, as one skinned mesh |
| `life.js`, `shaders/midge.bk`, `butterfly.bk`, `trout.bk` | midges in columns over the stream when the air is still, butterflies from flower to flower by day, moths about the fire, trout holding in the current and rising to a fly, most at morning and evening; the insects keep 15 m off from where one starts (`land.js`'s `insectsAt`) |
| `stirs.js` | the rings sent over the water by a trout that rises, the heron's bill and its feet, and drips from the log, carried down by the current |
| `webs.js`, `shaders/web.bk` | orb webs between the log's dead boughs and its trunk, each with its spider: all but unseen at noon, beaded when the dew is down or after rain |
| `dragonflies.js`, `shaders/dragonfly.bk` | golden-ringed dragonflies that patrol the stream and blue damselflies along its edge, upstream, where they settle by turns on the stones: clear wings, a haze when they beat |
| `drips.js`, `shaders/drip.bk` | drops that gather under the log and fall in the stream after a shower, and come down out of the trees by the eye, fewer as it dries |
| `leaves.js`, `shaders/leaf.bk` | the willows' and the birches' leaves: lying on the shingle and gold under each birch, let go of in a gust, spinning down, and carried off by the stream's current round its boulders |
| `day.js` | the hour: where the sun and the moon stand, the exposure, the eye's night vision, clouds, stars, fireflies and when the fire is lit; `HOURS` |
| `year.js` | the time of the year: when the leaves come, turn and fall, the grass dies back, snow and ice come and go, insects are about, the sun is high; told to the plants' hooks as `year`, and to a node's own `yearly`; `SEASONS` |
| `weather.js`, `shaders/rain.bk`, `splash.bk`, `flake.bk` | a shower: the sky closes, rain falls, by spells at random it comes on to pour and hides the glen, all is wetted and dries after; the drops near the eye, as streaks in a box that goes with it, and where they burst on the stones; in the cold, flakes in a box of their own, and nothing wetted |
| `voices.js` | the sounds, made sample by sample: water flowing in eddies of noise, air in needles and grass, a birch's dry leaves brushing, rain, the fire's flutter and crackle, ten birds' songs and calls, geese, the stag's roar and a hind's bark, crickets, something small breaking the water, the glen's echo |
| `choir.js`, `singer.js` | every sound made of them at the load, by six workers while the page builds the rest |
| `loading.js` | what covers the view till the creek is built and settled, saying which part is being made |
| `noise.js` | noise and chance, for the land, the parts and the workers |
| `sound.js` | each sound in its place, heard from the camera, by the hour and the wind |
| `shaders/heaven.bk` | where the clouds lie and how they are lit, for their march, the water that mirrors them and their shade; it reads their noise from a texture in a hook (`noise.bk`) and from a store in a kernel (`noise_stored.bk`) |
| `shaders/flame.bk` | that gas seen, its soot alight by its heat, by the eye and by the water |
| `shaders/drift.bk` | how the snow lies by the creek, and how thick: none in the water or by the fire, thin along the edge |
| `shaders/matter.bk` | reading, blending and wetting a scan, and the sun's net of light on the bed |
| `shaders/*.bk` | a hook for each kind of thing |
| `tests/look.js` | a still of every view with its GPU time, at any hours named |
| `make_video.js`, `join_video.sh` | a minute's film of a year here, shot by shot (picture by `VideoEncoder`, sound by the audio engine's own recording), and the joining of them into one |
| `make_year.js`, `finish_year.sh` | a year in a minute, in one take from an eye that stays where it is, and the finishing of its picture and sound into one file |
| `filming.js` | what both films are shot with: the camera, the hour and the weather set outright, the creatures let live as if no one were by |

The water's hook bends the rendered bed by its ripples and finds the banks
and trees again along each reflected ray, in the frame's own colour and depth.
Where the ray meets nothing in the frame it takes the sky and its clouds, and
it passes through the fire on its way. The ripples ride a current worked out
for the channel and its boulders.

The clouds are a volume of two layers, heaps from 1150 to 2050 m and a veil of
ice at 7600 m, which still has the sun after the glen has lost it. The heaps
shade the land: a kernel marches toward the light from each cell of a map 8 km
wide at their base, and the light's cover (`setLightCover`) has every surface
and the mist look it up. The map lies in the air they drift with, so it moves
with them and is made again only when the light turns or the eye goes far.

A shower's deck closes under them: not marched, but the share it lets down of
the sky's own overcast, in swells, rolls and scud (`heaven.bk`'s `deck`).

In a shower the engine does what takes every surface at once: the scene's
wetness (`setWetness`) darkens what is porous and lays a film on it, whatever
its hook, and the atmosphere's `overcast` turns the sky's light grey and even.
The drops are `fleeting`, drawn over the frame temporal antialiasing gathers,
which would average them away. Rain further off is in the mist's march, which
sends the sun back from it as drops do: with the sun out under the last of a
shower and behind the eye, there is a rainbow, where one would be.

Snow is the engine's too (`setSnow`): it lies on all that faces up, deeper the
higher up the glen, so in autumn and spring the tops are white and the stream
is not. A hook says how much its surface holds (`s.snow`: little on a blade,
none on a deer), and the ground and the stones are raised by it, so what is low
is buried. Ice grows out over the stream's slack edges in `water.bk`. A twig
whose leaves are down is the same twig's bare drawing (`sprigs.js`), so a tree
thins leaf by leaf. Who sings, flies and flowers goes by the year as well:
the stag roars in autumn, the swallows leave with the insects, the robin stays.

No loop holds a swell of its own: the wind's loops are of an even strength,
and the breeze, a random walk, sets how loud and how bright each stand of
trees is.

One light is the sun and then the moon. It changes hands with the sun 10°
under, when the last twilight and the moon just risen light the glen alike, so
the change does not show. The night is lit 240 times as brightly as a real
moon would, to stay within the HDR frame's half floats; the exposure takes it
back out.

## The scans

CC0, from [ambientCG](https://ambientcg.com), at 1K PNG with their Color,
Displacement, NormalGL and Roughness maps: `Gravel022`, `Ground068`,
`Ground054`, `Rock030`, `Rock051` and `Moss002` in `../bro-data/materials/<id>/`, and
`Grass004`, `Bark006` and `LeafSet013` in `assets/plants/` (`assets/plants/download.sh`).
