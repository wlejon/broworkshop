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
| `shaders/ground.bk` | what it is made of: soft sand, firm sand where the sea comes, wet and with the foam it left; rock in beds, black and weeded low down; turf |
| `around.js`, `shaders/lay.bk` | what is laid about the eye |
| `shore.js` | builds it all; `VIEWS` |
| `parts.js`, `sound.js` | what is said as it loads, and what is heard |
| `tests/look.js` | stills of its views, with their GPU time |
