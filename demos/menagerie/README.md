# Menagerie

Every beast `lib/nature` has, as the places draw them: each in its own paddock
on a meadow under the sky (the engine's atmosphere), dressed in its coat of
hair and its hook. A black and white cow standing and another lying
(`lib/nature/cow.js`, halt's), a red deer hind and a stag (`deer.js`, the
creek's), a bay horse (`horse.js`), a brown bear (`bear.js`), a leopard
(`leopard.js`, its rosettes painted by `shaders/leopard.bk`), a brown hare
(`hare.js`, which hops, bounds and gallops, its hind feet down together), a
green iguana (`iguana.js`, its legs out from its sides, its trunk bending side
to side as it goes, its scales `shaders/iguana.bk`'s) and a courser
(`courser.js`, creature-lab's running bird on two legs, stretching out low as
it runs, its feathers `shaders/courser.bk`'s) and a strider (`strider.js`,
creature-lab's invented runner: a fox's head on the courser's legs, its tail
a brush streaming out behind it) and a puff (`puff.js`, a ball of feathers on
the same legs, an owl's flat face and great gold eyes looking ahead) and a
faun (`faun.js`, upright on the same legs, a goat's horned head, its long arms
swinging against its legs as it walks and driven as it runs) and a hexa
(`hexa.js`, a gazelle-like browser on six legs, walking in a ripple up each
side and running by tripods), all made of `anatomy.js`'s pieces.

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
the leopard's `next`, s till it hunts). Free, prey heed the others: a leopard
stalking within 10 m, it stops, lifts its head and stares at it; one calling
within 14 m, it looks round at it.

Two flocks (`birds.js`) feed on the grass between the paddocks, hopping and
pecking: 18 starlings, glossy black, flying straight on quick beats and
glides, and 12 goldfinches, bounding on bursts of beats with their wings shut
between. Each goes up all together when a beast comes near one (starlings
2.5 m, or 7 m of one running; goldfinches 3 m and 8 m), or when it has fed a
while; it wheels over and comes down on open grass by another paddock, clear
of the beasts and of the other flock's patch. `herd.flocks` has them
(`herd.starlings`, `herd.goldfinches`): `each`, `at` (their middle), `place`
(where they feed or are bound), `aloft`, `flushed` (how many times they have
gone up), `leave()`. A kind of bird (`BIRDS`) is its plumage.js look standing
and flying, its numbers, size, nerve and flight.

A grey heron (`heron.js`, lib/nature's heron given the meadow for its place)
hunts the grass behind the paddocks as herons hunt voles: it stands, stalks
and strikes, and a beast within 4.5 m (one running, 8 m) puts it up; it rows
off along the row and comes down behind another paddock, clear of the beasts,
and of itself goes on to another when it tires of a place. `herd.heron` has
`at`, `aloft`, `doing`, `feet`, `leave(eye)`.

`globalThis.herd` drives it from a headless script:

- `each`, `KINDS`: the beasts and what each is made of; `focus(i)` looks at
  one (-1: all), `looked` which.
- `step(dt)` goes on dt s; `herdHeld = true` stops the page's own frame loop
  stepping them, so a script can step them and draw frames apart.
- `add(n)` puts a crowd of n cows, in one plain colour, walking circles, in
  their place, drawn from one body at three levels of detail (`bodyOf` in
  `lib/nature/beast.js`): what a crowd of the engine's creatures costs.
  `add(0)` leaves none.

`chrono.js` draws a beast's gait over time with `bro.chrono` (bro's
docs/chrono-api.js; how to read the image: docs/chrono.md): its side as it
goes, its footfalls and how far each planted foot slides, its rise and fall
and its hip's acceleration against free fall, alone or against a second
beast, the same beast at another pace, or with its gait changed (ids are
the `KINDS` in main.js; it prints where it wrote the image):

    bro-headless --grant files demos/menagerie demos/menagerie/chrono.js -- hare --pace=4,6
    bro-headless --grant files demos/menagerie demos/menagerie/chrono.js -- leopard bear
    bro-headless --grant files demos/menagerie demos/menagerie/chrono.js -- horse --pace=7 --b=gallop.duty=0.38

`tests/test_menagerie.js`: every beast is in its paddock, they go about by
themselves, the horse walks, trots and gallops as asked, the leopard stalks
and rushes and a deer bolts and all go home, the heron goes up as the horse
comes near and comes down elsewhere, the starlings and then the
goldfinches go up as the horse comes among them and come down again, each
flock on its own grass, and a crowd comes and goes.
