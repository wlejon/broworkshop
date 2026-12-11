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

The ground, the sky, the hour, the weather, the year and the page are
[`lib/nature`](../../lib/nature/README.md)'s. This is the creek's own:

| File | What |
|------|------|
| `land.js`, `shaders/land.bk` | the creek's shape, on the CPU and on the GPU: channel, gravel bar, cut bank, the glen's sides, and where soil, turf and gravel lie |
| `around.js`, `shaders/lay.bk` | the rules by which its stones, grass and herbs are laid about the eye |
| `parts.js` | its parts in the order they are made, and its sounds |
| `stones.js` | the sorts of stone, from grit to blocks, how thick each lies and how far out; the named boulders, the rock fallen from the crags |
| `plants.js` | the sward, in tufts of blades, hung with dew by night and in the morning and with drops after a shower, the roots under its lip, willow scrub and the spruces |
| `brush.js`, `shaders/brush.bk` | heather, in flower from summer, and bracken, rust in autumn, in drifts up the glen's sides |
| `herbs.js`, `shaders/herb.bk` | what stands among the grass, each in drifts of its own: bent in seed, rushes, ferns, daisies, buttercups, harebells and umbels |
| `log.js`, `shaders/log.bk` | the spruce blown over across the cut bank: its trunk, the stubs of its boughs, its roots and the earth they tore up |
| `moss.js`, `shaders/moss.bk` | cushions of moss, sprig by sprig, where the hooks of the log and the boulders colour them mossy |
| `creek.js` | puts it together with the ground, the water and its current, the mist, and the sun's and the moon's ways over the glen; `VIEWS`, the places it is looked at from |
| `birch.js`, `shaders/birch.bk` | silver birches, gold in autumn and bare in winter, in groups on the flat and up the gullies, and the odd dead spruce |
| `sprigs.js`, `shaders/sprig.bk` | the twigs the spruces, birches, willows and brush are hung with, drawn as the creek loads: spruce needle by needle, birch leaf by leaf, heather bell by bell, bracken leaflet by leaflet, willow from scanned leaves, each with the way they face |
| `fire.js`, `shaders/smoke.bk` | the fire: its ring of stones, sticks and coals, flames, sparks and light; lit by the hour or by hand, put out by rain and lit again after it; the steam as it is rained on and the smoke as it goes out |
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
| `fireflies.js`, `shaders/firefly.bk` | fireflies over the damp grass on warm, dry nights, each with its own beat |
| `sound.js` | each sound in its place, heard from the camera, by the hour and the wind |
| `shaders/flame.bk` | that gas seen, its soot alight by its heat, by the eye and by the water |
| `shaders/drift.bk` | how the snow lies by the creek, and how thick: none in the water or by the fire, thin along the edge |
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

Snow lies deeper the higher up the glen, so in autumn and spring the tops are
white and the stream is not. A hook says how much its surface holds (`s.snow`: little on a blade,
none on a deer), and the ground and the stones are raised by it, so what is low
is buried. Ice grows out over the stream's slack edges in `water.bk`. A twig
whose leaves are down is the same twig's bare drawing (`sprigs.js`), so a tree
thins leaf by leaf. Who sings, flies and flowers goes by the year as well:
the stag roars in autumn, the swallows leave with the insects, the robin stays.

No loop holds a swell of its own: the wind's loops are of an even strength,
and the breeze, a random walk, sets how loud and how bright each stand of
trees is.

## The scans

CC0, from [ambientCG](https://ambientcg.com), at 1K PNG with their Color,
Displacement, NormalGL and Roughness maps: `Gravel022`, `Ground068`,
`Ground054`, `Rock030`, `Rock051` and `Moss002` in `../bro-data/materials/<id>/`, and
`Grass004`, `Bark006` and `LeafSet013` in `assets/plants/` (`assets/plants/download.sh`).
