# Shore

A cove between two headlands of bedded rock, with a sea that breaks on its
beach. What any outdoor place needs is `lib/nature`'s: the sea and its surf,
the ground's tiles, the sky, the hour, the weather, the year and the page.
Here is what is the cove's own.

```
../bro/build/Release/bro.exe demos/shore
```

Drag looks, WASD walks; the bar at the foot of the view has the hour, the
season, the rain, the sound and the places to stand.

| File | What |
|------|------|
| `land.js`, `shaders/land.bk` | the cove's shape, on the CPU and the GPU: the beach with its bar, berm and dunes, the headlands and their ledges, the stacks and skerries, the hills behind (`carve.js`'s) |
| `shaders/ground.bk` | what it is made of: soft sand, firm sand where the sea comes, wet and with the foam it left, shells, grit and a line of dried weed on it; turf; on the hills heather, and scrub along the streams |
| `shaders/crag.bk` | its rock: sandstones and shales in beds, parted by seams, black and weeded low down; the hills' gray crags |
| `around.js`, `shaders/lay.bk` | what is laid about the eye |
| `shore.js` | builds it all; `VIEWS` |
| `strewn.js` | the blocks and shingle under the cliffs, the marram on the dunes, the turf on the heads |
| `gulls.js` | herring gulls by day, along the surf and the cliffs |
| `sanderlings.js` | a flock at the edge of the wash: down after each wave, pecking, and up again before the next; they run from one who comes near, and fly from one who comes nearer; by night and in the rain they are off round the head |
| `parts.js`, `sound.js` | what is said as it loads, and what is heard: each length of the surf from where it breaks, louder as a wave falls there; the wash on the sand; the gulls from where they fly, oystercatchers on the skerries, a curlew inland as the light goes |
| `waves.js`, `falls.js` | each wave heard as it falls: the columns of water whose lip has come down (`sea.js`'s `fallen`) gathered into lengths of wave, each sounding once from where it fell, heavier the further it fell; and by the ear the wash as it runs up and the foam as it draws back |
| `breaking.js`, `singer.js` | the voices of that, made sample by sample: a fall (the plunge, the sloshing, the bubbles that rise after it, what rolls on), foam ticking away on wet sand, how a cove answers |
| `tests/look.js` | stills of its views, with their GPU time |
| `tests/test_shore.js` | that it stands up, sounds, and keeps its hours |
