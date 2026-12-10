# Creek

A stony creek bank in low morning sun: photoscanned matter displaced into
geometry, under bro's physical sky. Drag looks, WASD walks, 1 to 5 go to the
views.

| File | What |
|------|------|
| `land.js` | the creek's shape: channel, gravel bar, cut bank, valley, and where soil takes over from gravel |
| `scans.js` | the scans: colour and height, normal and roughness, and the height on the CPU |
| `creek.js` | builds it: ground, stones, log, water, mist, light; `VIEWS`, the places it is looked at from |
| `shaders/matter.bk` | reading, blending and wetting a scan |
| `shaders/ground.bk`, `stone.bk`, `water.bk`, `mist.bk` | a hook for each |
| `tests/look.js` | a still of every view with its GPU time |

## The scans

CC0, from [ambientCG](https://ambientcg.com), at 1K PNG with their Color,
Displacement, NormalGL and Roughness maps: `Gravel022`, `Ground037` and
`Rock030` in `../bro-data/materials/<id>/`, and `Bark006` in
`assets/plants/bark/` (`assets/plants/download.sh`).
