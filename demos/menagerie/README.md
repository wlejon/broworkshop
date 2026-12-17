# Menagerie

Every beast `lib/nature` has, as the places draw them: each in its own paddock
on a meadow under the sky (the engine's atmosphere), dressed in its coat of
hair and its hook. A black and white cow standing and another lying
(`lib/nature/cow.js`, halt's), a red deer hind and a stag (`deer.js`, the
creek's), a bay horse (`horse.js`), a brown bear (`bear.js`) and a leopard
(`leopard.js`, its rosettes painted by `shaders/leopard.bk`), all made of
`anatomy.js`'s pieces.

They graze on a step at a time, look up, call and wander within their
paddocks. A chip in the bar, or a beast's label, takes the eye to it and
follows it (drag to orbit, wheel to come nearer); there it can be left to
itself, or asked to graze, walk, trot or gallop about its paddock, or to call.
`All` goes back over them all.

Left to themselves they are with one another too (`wild.js`). Now and then the
leopard, between the deer, stalks the nearest of the prey on its feet,
crouched, slow and its head low, and from 5.5 m rushes it. Prey let a stalking
leopard within 4.5 m unseen, a rushing one 12 m, and the bear 5 m: then they
bolt at a gallop (the cows trot) away from all of these at once, each the more
the nearer, stand off to watch, and go home once it has gone; the leopard
goes home after its rush, and does not hunt again for a while. A beast's
`wild` holds what it is doing (`state`: free, stalk, rush, bolt, watch, home;
the leopard's `next`, s till it hunts).

`globalThis.herd` drives it from a headless script:

- `each`, `KINDS`: the beasts and what each is made of; `focus(i)` looks at
  one (-1: all), `looked` which.
- `step(dt)` goes on dt s; `herdHeld = true` stops the page's own frame loop
  stepping them, so a script can step them and draw frames apart.
- `add(n)` puts a crowd of n cows, in one plain colour, walking circles, in
  their place, drawn from one body at three levels of detail (`bodyOf` in
  `lib/nature/beast.js`): what a crowd of the engine's creatures costs.
  `add(0)` leaves none.

`tests/test_menagerie.js`: every beast is in its paddock, they go about by
themselves, the horse walks, trots and gallops as asked, the leopard stalks
and rushes and a deer bolts and all go home, and a crowd comes and goes.
