# nature: what a place is made with

A place is an app whose `main.js` calls `visit()` with its own parts, sounds
and views. These files have what any of them needs: the page round it, the
hour, the sounds, the tools its shapes and shaders are made with; and what an
outdoor one has besides: the ground and what is laid on it, the sky, the
weather, the year. Used by `demos/creek`, `demos/shore`, `demos/halt`, under the water
`demos/reef`, and indoors `demos/clockroom`.

## A place's land

`layOver` (`around.js`) takes the place's `land.js` and reads its
`shaders/land.bk`, the same shape on the GPU.

| In `land.js` | What |
|---|---|
| `REACH` | how far out the land goes, m each way |
| `landAt(x, z)` | its height, without the scans' relief |
| `worn` | `carve.js`'s heights on the GPU, handed to every function below that takes `h` |

| In `land.bk` (`module land;`) | What |
|---|---|
| `land_at(h, x, z)` | `landAt` |
| `slope_at(h, x, z, d)` | its rise over its run, over `d` m each way |
| `soil_at(x, z)`, `grass_at(x, z, soil, slope)` | how much of the ground is soil, and how thick grass stands on it, 0 to 1 |
| `ground(h, relief, x, z, cell)` | the height as a tile with cells of `cell` m has it: the land, and near to the scans' relief on it |

Its `lay.bk`, or whatever name `layOver` is given, has a kernel for each sort
of thing laid about the eye.

## Files

| File | What |
|------|------|
| `visit.js` | the page: its cover, the eye that looks and walks, the views, the sound and the bar |
| `loading.js`, `ui.js`, `ui.css` | the cover while the parts are made; the bar at the foot of the view, with a key for each thing the place has (`keys` adds its own) |
| `looks.js` | a place's stills, each view at the hours asked for with its GPU time, for its `tests/look.js` |
| `walk.js` | where a walker's eye goes: level over the stones, round the trees |
| `build.js` | grids of vertices, tubes and twigs' cards, rows of instances; a shader's text, the modules it imports (found by its `import` lines, here or in the place's `shaders/`), its kernels, and a hook set on a node |
| `made.js` | the shapes of what is made by hand: turned, sawn, cut from plate, drawn to wire, run as moulding, each vertex keeping where in its piece it lies |
| `pictures.js` | what is drawn or lettered on a thing, and the flat meshes it is laid over |
| `stuff.js`, `shaders/hewn.bk` | what is built in a place out of those: what stands still gathered to a few meshes, what moves a node each, all dressed by the place's `stuff.bk`; `hewn.bk` is the marks of tools, and wood, for that to be written with |
| `noise.js` | noise and chance, for the land, the parts and the workers |
| `around.js`, `shaders/laying.bk` | what is laid about the eye as it goes: a kernel lays the instances of each cell that comes within reach; and the land asked for on the GPU, many points at once |
| `terrain.js`, `shaders/tiles.bk`, `shaders/tile.bk` | the ground: square tiles of a grid, finer the nearer, each easing into the coarser one that takes over from it; `tile.bk` is a tile's corner in the ground's hook |
| `chop.js`, `shaders/chop.bk` | the wind's waves: patches of sea that tile, each with waves of its own lengths, worked out on the GPU; how the water lies and leans, as textures and as stores |
| `sea.js`, `shaders/sea.bk`, `swell.bk`, `surf.bk`, `lace.bk` | a sea from the sand to the horizon: a swell in sets, the wind's own waves on it, and near the shore the water worked out over the place's bed |
| `shaders/breakers.bk`, `breaker.bk` | the crests that are breaking by the shore, found and followed as they come in; `breaker.bk` is what is told of each |
| `lip.js`, `shaders/lip.bk` | the water a breaking crest throws forward, curling over its face |
| `spray.js`, `shaders/spray.bk`, `thrown.bk` | the drops struck up near the eye where that comes down, thrown and let fall on the GPU |
| `shaders/shoal.bk` | the sun's light on the bed, gathered by the waves over it |
| `shaders/mirror.bk`, `rings.bk` | what water mirrors, the frame's own and the sky's; the rings of rain on it |
| `sward.js`, `shaders/grass.bk` | grass: tufts of blades, sown about the eye by the place's `k_tufts` in sowings each thinner than the last and reaching farther; its colour, its sway, the drops on it |
| `sprigs.js`, `shaders/sprig.bk` | the twigs trees and bushes are hung with, drawn as the place loads: spruce needle by needle, birch leaf by leaf, heather bell by bell, bracken leaflet by leaflet, willow from scanned leaves, each with the way they face |
| `birches.js`, `shaders/broadleaf.bk` | silver birches, gold in autumn and bare in winter, and spruces long dead |
| `shaders/leaf.bk` | a fallen leaf, a willow's or a birch's (`birchLeafMesh`): gone yellow, then brown, dark when wet |
| `hedges.js` | hedges of thorn laid along a line, white in spring, and the broad trees that stand in them, by the same shader |
| `heather.js`, `shaders/brush.bk` | heather in low bushes, its bells out in their season; a hook for it and for bracken |
| `lamps.js`, `shaders/lamps.bk` | the lamps about a place, told to what hangs and falls in its air: rain, snow, splashes and mist are lit by each |
| `roofs.js`, `shaders/roofs.bk` | what keeps the rain and the snow off |
| `stones.js`, `shaders/stone.bk` | stones, from grit to blocks, laid about the eye by the place's `k_stones`: their shapes, a rock's scan on them, moss, the sea's black and weed |
| `shaders/smoke.bk` | smoke and steam going up from a fire or a chimney, marched through a box about them: a column leaning off on the air, widening, fraying and thinning as it rises; its `shape` how wide at the foot, how much wider a metre up, how fast it thins; its `soot` how dark, wood smoke to an engine's |
| `shaders/drift.bk` | how snow lies by water, and how thick: none in it or by a fire, thin along the edge |
| `quads.js` | the square tiles, finer the nearer, that the ground and the sea are drawn in |
| `carve.js`, `shaders/carve.bk` | high land eroded on the GPU as its place loads: the land rises, streams cut down by what drains through them, and slopes fall back to what their beds of rock will hold |
| `shaders/landform.bk` | what a `land.bk` is made of: the noise, the worn land, a scan's height |
| `scans.js`, `shaders/matter.bk` | photoscanned matter: colour and height, normal and roughness, the height on the CPU; reading, blending and wetting it in a hook |
| `shaders/clad.bk` | a scan laid on land of any slope from the sides it faces, so that it is drawn out on none |
| `shaders/grain.bk` | a ground's loose grains in three sizes, each gone when it is finer than a pixel, for what a scan is too coarse to show at one's feet |
| `clock.js` | `HOURS`, and what any place's hour has: it runs, or glides to one asked for; a value along a way of hours; `keepsClock`, the clock a day keeps through the year, its `clock`, `clockOf`, `hourOf` and `pace` |
| `day.js` | the light of the hour outdoors: where the sun and the moon stand on the ways the place gives them, the light that comes up off its ground and down from its clouds, the exposure, the eye's night vision, clouds and stars; and the clock: the ways are a long summer's day, and in a shorter one the bar's clock reads their daylight as that day's, so a winter's sun is up from 8:05 to 15:55 and its daylight runs by quicker than its night |
| `year.js` | the time of the year: when the leaves come, turn and fall, the grass dies back, snow and ice come and go, insects are about, the sun is high and how long it is up; told to the plants' hooks as `year`, and to a node's own `yearly`; `SEASONS` |
| `showers.js` | when a shower comes and how it goes, for any place: the sky closes, rain falls, by spells at random it comes on to pour, all is wetted and dries after; snow in the cold |
| `weather.js`, `shaders/rain.bk`, `splash.bk`, `flake.bk` | the showers in the open air: the drops near the eye, as streaks in a box that goes with it, and where they burst; in the cold, flakes in a box of their own, and nothing wetted |
| `haze.js`, `shaders/haze.bk`, `mist.bk` | what hangs in the air: mist lying low, dark where the land or the trees stand before the sun, and the rain and snow further off, with a rainbow when the sun is behind the eye; marched before what is solid, and in one step before water, whose hook puts it on itself |
| `clouds.js` | the clouds: the tiling noise that shapes them (`shaders/billow.bk`, made on the GPU), how many there are, their drift, the map of the shade they lay on the land (`shaders/shade.bk`), and the map of them over the whole sky that water mirrors (`shaders/dome.bk`; `dome_way.bk` is how a way lies on it) |
| `shaders/heaven.bk` | where the clouds lie and how they are lit, for their march, the sky's map and their shade; it reads their noise from a texture in a hook (`noise.bk`) and from a store in a kernel (`noise_stored.bk`) |
| `wind.js` | the breeze, which comes and goes at random |
| `plumage.js`, `shaders/bird.bk`, `standing.bk`, `feathers.bk` | birds' shapes, flying and standing, from what is told of each kind; their feathers, each lying on the next; wings the sun comes through, worked as an arm and a hand, and a small bird that curtseys, looks about, pecks and runs |
| `flocks.js` | birds on the wing: each steers itself from place to place or soars in circles, off the land and the eye; none by night nor from when a shower comes over (`weather.js`'s `fair`) till it has passed |
| `beast.js` | a four-legged animal from where its joints are: its body of parts melted together (`bro.creature.flesh`), a trunk or neck swept through its sections (`loft`), its ears and eyes, levels of detail every one of a kind shares (`bodyOf`), and its rig for the engine's creatures (`scene.createCreature`): a walk, a trot and a gallop, its neck to graze, sway, call and look, its ears and tail twitching |
| `anatomy.js` | the pieces a beast is made of, each in its own proportion: a builder that names bones and mirrors sides (`fleshOf`), a head from its brow to its muzzle (`ungulateHead`: how broad, how fine the muzzle, how deep the jaw) or lofted in sections as a picture of it measures (`facedHead`), a hooved beast's legs above the knees and hocks about the frame's joints (`hoofedLegs`) and below them its cannons, fetlocks and two claws or one hoof (`hoofedFoot`), a cat's legs (`pawedLegs`) and its paws (`pawedFoot`) |
| `courser.js` | a running bird of 24 kg on two legs (frameOf with no `fore`): a level egg of a body, an S of a neck to a hooked bill and a crest of quills, wings folded on its flanks and a fan of tail; it walks, jogs and runs a foot after the other, stretching out low as it runs; its feathers `shaders/courser.bk` |
| `strider.js` | an invented runner of 31 kg on two legs: a large fox's head with cheek tufts and tall ears on a short neck in a pale ruff, a pear of a trunk rising forward from its hips, small arms folded at its breast, a long tail with a brush; russet, cream beneath, dark stockings; its fur `shaders/fur.bk` (fur in locks, the iris its eye's ball was given) |
| `puff.js` | an invented bird of 17 kg on two legs: a round ball of feathers, its head sunk in its top with an owl's flat pale face, great gold eyes looking ahead (`ball(..., ahead)`), a hooked bill and dark brows up to its tufts; stub wings, a short fan of tail, fluffy trousers and bare ochre feet; its feathers `shaders/courser.bk` |
| `faun.js` | an invented runner of 34 kg upright on two legs: broad shoulders over a narrow waist and shaggy haunches, a goat's long head with ridged horns swept back, a beard, a mane and drooping ears; long arms (frameOf's `arm±` and `fore±` bones) that swing against its legs walking and are driven bent running; its fur `shaders/fur.bk` |
| `hexa.js` | an invented browser on six legs (frameOf with a `mid` pair): a long light back, an arched neck, a fine head with lyre horns and long leaf ears held out, a thin tail to a dark tuft; tawny with a gazelle's white belly and dark flank stripe, barred upper legs; it walks in a ripple up each side and hurries by alternate tripods; its fur `shaders/fur.bk` |
| `heron.js` | a grey heron on the engine's creature rig, hunting where the place it is given has it (where it may hunt and step, where it makes for when put up or tired, how its flight bends): it stands, stalks, strikes, sleeps on one leg, and goes up and rows off on bowed wings with its legs trailed; its plumage `shaders/heron.bk` |
| `cow.js`, `deer.js`, `horse.js`, `bear.js`, `leopard.js`, `hare.js`, `iguana.js` | a black and white cow (standing or lying), a red deer (a hind or a stag with his mane and antlers), a bay horse with a standing mane, a brown bear on its soles, a leopard, its long tail on springs bone by bone, a brown hare, its gaits its own (frameOf `gaits`: it hops and bounds, its hind feet down together), and a green iguana, low on legs out from its sides, its crest and dewlap, its trunk bending side to side in step (frameOf `sway`) and its long tail swinging after: each its frame, its flesh of `anatomy.js`'s pieces, its coat's colours, ears and eyes |
| `shaders/coat.bk`, `cow.bk`, `deer.bk`, `horse.bk`, `bear.bk`, `leopard.bk`, `hare.bk`, `iguana.bk` | a beast's coat of short hair: its hairs lying back, moulted patches, deep looked at straight and pale at its edges, rough where hairy and sleek where bare, an ear lit through; each beast's hook gives it the colour it has painted, finer marks by `v.rest` (the cow's black and white patches and nostrils, the deer's face, the horse's nostrils, the bear's grizzled tips, the leopard's rosettes and spots, the hare's ticking, the iguana's bare scales) |
| `footing.js` | the ground a creature walks on (a `bro.creature.Ground`), laid in tiles of heights where it goes and let go behind it |
| `waters.js` | water heard close to, in thousands of small bursts: a stony brook, rain on tarmac, gravel, grass or a puddle, and rain farther off |
| `voices.js` | sounds made sample by sample: water flowing in eddies of noise, and breaking, air in needles and grass, leaves, rain, a fire's flutter and crackle, birds' songs and calls, a stag, a hind and a cow, crickets, a glen's echo |
| `choir.js`, `singer.js`, `sings.js` | a place's sounds made of them at the load, by six workers while the page builds the rest; a place with voices of its own has its own worker, which `sings()` |

The clouds are a volume of two layers, heaps from 1150 to 2050 m and a veil of
ice at 7600 m, which still has the sun after the land has lost it. The heaps
shade the land: a kernel marches toward the light from each cell of a map 8 km
wide at their base, and the light's cover (`setLightCover`) has every surface
and the mist look it up. The map lies in the air they drift with, so it moves
with them and is made again only when the light turns or the eye goes far.
A shower's deck closes under them: not marched, but the share it lets down of
the sky's own overcast, in swells, rolls and scud (`heaven.bk`'s `deck`).

Water does not march them for each of its pixels. A kernel marches them once
for each way up from the eye, into a map of the half of the sky over it, 512
a side: one tile of 32 a frame, each mixed with what it was, or the whole of it
when the light or the cover jumps. It keeps shares, not colours: how much of
the sun's light, of the sky's and of what lies behind is sent down each way. So
a sunset's colours are the moment's own, however long ago the tile was made;
and its mipmaps are what rougher water mirrors.

## The sea

By the shore the water is a grid of depths and flows over the place's own bed
(`surf.bk`), moved on by the shallow water equations on the GPU, in steps of
one length whatever the frames are: steps that kept time with a display's
frames, as those come round and round, would push the finest ripples as one
pushes a swing. What a frame has over, the surface is carried on by as fast as
it rises. The swell comes in over its far edge; over the rising bed it slows,
turns to face the shore, steepens, breaks, runs up the sand and back down into
the next. Foam is made where the surface rises as fast as it could run, goes
with the water, thins to a net (`lace.bk`) and is left on the sand. The
surface is carried on level under the land past its edge, so the edge is where
the two heights cross and shows nothing of the grid; how wet the sand is goes
by the height the water stood at there, which sinks. The waves over the bed
gather the sun into a moving net on it (`shoal.bk`). A hook of the land's reads
all of that by `sea.shore`'s uniforms and textures. Past the grid the surface is
the swell itself (`swell.bk`), four long trains near enough alike to come in sets.

A surface of heights cannot curl over, so the crests that break are followed
for themselves (`breakers.bk`, `sea.breakers`): in each column of the grid up to
four, each with where its face is, how tall, how fast and which way it goes, and
how long ago it began to go over. One begins where a face is steep enough and
spreads along the crest from there. Its lip is thrown forward as a sheet that
falls as any thrown thing does (`lip.js`), green till it comes down at the foot
of the face, which is when the white begins (`surf.bk`) and the drops fly
(`spray.js`); from then it is a roller. The froth is drawn in the wave's own
frame, going along with it and down its front, and what is left behind it stays
where it is on the water.

`sea.parts` tells, for each of 64 lengths of the shore, how much of it is
breaking, where, and how far up the water has run: a place's sounds and what
lives by the water's edge go by it.

On both lie the wind's waves (`chop.bk`): three square patches that tile, of
widths that fit one another nowhere, each with its own band of lengths,
summed by Fourier transforms each frame. The hook reads them through mipmaps
that keep the waves' slopes and the squares of them, so what is too fine or
too far to be seen is still known by how far it spreads: that is the water's
gloss there, and the breadth of the sun's path on it.

## Weather and light

In a shower the engine does what takes every surface at once: the scene's
wetness (`setWetness`) darkens what is porous and lays a film on it, whatever
its hook, and the atmosphere's `overcast` turns the sky's light grey and even.
The drops are `fleeting`, drawn over the frame temporal antialiasing gathers,
which would average them away. Rain further off is in the mist's march, which
sends the sun back from it as drops do. Snow is the engine's too (`setSnow`):
it lies on all that faces up, deeper the higher up.

On a fair day nearly half the sky is cloud, white where the sun is on it, and
the shade is lit by that as much as by the blue: `day.js` tells the atmosphere
its share (`cloudCover`). What faces down is lit by the ground, whose colour
the place gives `createDay`.

One light is the sun and then the moon. It changes hands with the sun 10°
under, when the last twilight and the moon just risen light the land alike, so
the change does not show. The night is lit 240 times as brightly as a real
moon would, to stay within the HDR frame's half floats; the exposure takes it
back out.
