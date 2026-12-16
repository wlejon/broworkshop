# Menagerie

A herd of cows (halt's body, simplified) walking circles on flat ground, all
drawn from one body at three levels of detail (`bodyOf` in
`lib/nature/beast.js`): what a crowd of the engine's creatures costs.

`globalThis.herd` drives it from a headless script: `add(n)` makes a herd of
n, `step(dt)` walks it, and `herdHeld = true` stops the page's own frame loop
stepping it, so a script can measure the rig's steps and the frames apart.
