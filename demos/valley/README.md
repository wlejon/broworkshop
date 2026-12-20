# Valley

A piece of country that goes on whether or not anyone is there: a stream, its
grass, six red deer and the weather. You change it by saying what you want. Its
keeper, a language model with tools of its own, hears you, answers, writes the
code, and what you asked for is there while the world goes on round it.

> Put a stone bridge here.
> I want something living under it that only comes out at night.
> Make it snow, and have the deer come down to shelter by the bridge.

Drag looks, WASD walks (shift runs). Hold V and speak, or press Enter and
write. "Here" is where your cursor points, and "this" what you have in hand.

Much of it you do yourself, with no keeper. Click a thing to take it in hand
(shift for several): a card shows its sizes and colours, and moves, turns,
copies, drives or deletes it. Delete takes away what is in hand, G moves it,
Escape lets go of it.

Escape with nothing in hand stops the keeper at what it is doing,
Ctrl+Z undoes the last change and Ctrl+Shift+Z does it again. E gets on what can
be ridden or driven, and off it; C shows what you are or ride from behind, and
what flies rises with Space and sinks with X. E also touches what heeds it: a thing
with the role `answers` or `plays`, or whose code looks for `me.pressed === 'touch'`,
at its spot 'button' if it has one. So a jukebox, a music box and a piano (`make/music.js`, their tunes
`sounds/bands.js`) stop and start, a gong swings, and
the rocket (`make/rocket.js`) flies off its pad and comes back down. W goes up a
ladder (`kit.ladder`, `world/ladders.js`) one walks up to, as that of `kit.treehouse`
(`make/treehouse.js`), and Space lets go of it. Who walks on to the top of a chute
or a wire (`kit.slide`, `world/slides.js`) goes down it, the faster the steeper: the
slide, the helter-skelter and the zip wire of `make/slide.js`. Who leaps on a thing with the role
`bounces` (`world/bounces.js`), as `kit.trampoline` (`make/play.js`), is thrown up,
higher each time while Space is held. M silences the
valley itself, which is heard as well as seen: its stream, wind, rain and birds,
the fires made in it and whoever plays there (`sounds/`). Close it, and
when it is opened again the time since has gone by in it.

## Spells

Q opens the book of spells and F casts the one chosen where the cursor points,
the stronger the longer it is held: bolt, fire, frost, lightning, burst, gust,
lift, vanish, shield, light, stars, shot, stone and charm (`world/spells.js`). E takes up what
can be carried, a wand or a staff, and what one carries casts its own.

A cast is plain data in the world (`world.casts`), so everyone there sees it and
hears it. It harms nothing: what a spell does to a thing, throwing it about,
holding it up, hiding it, is in how the thing is drawn and is over with the
spell. Frost keeps a thing from going on with what it does meanwhile, fire lights
what can burn, frost puts it out, and a shield stops what is cast at it. The code
of a thing hears of it in `me.struck`, so that a gate can open; with the role
`answers` it falls, swings, spins, opens, lights up or is launched with no code of its own.
`kit.magic` (`make/magic.js`) makes what magic is done with and to: staffs, a
wand, a sword, crystals, a cauldron, an orb, a circle of runes, a gong, a target
and a portal. Whoever walks or drives through a thing with the role `takes` comes
out at the place it names, or of the nearest other portal (`world/gates.js`).
Things cast as well, by `world.cast` or by the role `casts`: a tower that throws
fire at who comes near.

The page draws them (`spells.js`) out of pools made beforehand, marched through
in `shaders/spell.bk`, and their voices are made in `sounds/spells.js`. By
`world.sound` a thing is heard: a gong, a bell, a knock, a splash, a horn
(`sounds/knocks.js`).

## The chamber

B goes to the chamber and back. It is a world of its own beside the valley
(`world/chamber.js`): a level floor ruled in metres under an open sky, with a
straight to drive and fly from, a ramp, a row of bumps and a canal
(`world/range.js`), and buttons for its hour and weather, and for a row of things
to cast at: targets that fall, a gong, a chest, a fire, a cart to throw about. It has its own Worker,
record and time, so nothing that goes wrong in it can touch the valley. On the
page only the room one is in is drawn; the other's scene is parked (`rooms.js`,
`bench.js`).

What the keeper writes is made there. It is seen taking shape on the floor, is
tried at length, and a panel tells how far it has come, in either room
(`server/progress.js`). Once it has passed it is in the **satchel**, which I opens
(`satchel.js`), and from there it is put in the valley where you pointed, after a
shorter trial of how it does in that place. If it cannot stand there it is still
in the satchel. Asked for in the chamber, a thing stays there and in the satchel.

Touch a thing in the satchel, then a place, and it is put there. The card of a
thing in hand has *To the chamber*, which brings a copy there to be changed, and
in the chamber *Into the satchel*. Where things of it stand in the valley, its card in
the chamber has *Change the 3 in the valley* too: each is tried where it stands, and all
of them become what it is now, in one change that Ctrl+Z undoes. One that is older than
the satchel's has *Bring up to date* on its own card. `world/shop.js` is all that goes between the
two worlds. Ready-made things are put straight into the valley.

N opens all that is ready-made (`catalogue.js`), by its pictures: touch one, then
the place for it, in either world. The pictures are one sheet,
`pictures/kinds.jpg`, which `make/portraits.js` draws in the chamber; run it
again, with the names of the kinds that look otherwise or are new.

## Running it

A server has the world and its keeper; pages join it; one page, without a
window, paints for the keeper so that it sees what it has made.

```
export VALLEY_MODEL=<Qwen4-35B-A3B> VALLEY_EARS=<parakeet-tdt-0.6b-v3>
export VALLEY_VOICE=<brosoundml-data>/kokoro
bro-server --grant net,files,env demos/valley demos/valley/server/main.js

BRO_SCRIPT_SETTLE_MS=2000000000 bro-headless --grant net demos/valley \
    demos/valley/server/painter.js -- painter ws://127.0.0.1:8790

bro demos/valley -- ws://127.0.0.1:8790
```

The server listens on 127.0.0.1 alone. From another machine:
`ssh -L 8790:127.0.0.1:8790 <host>`, and join as above. With
`VALLEY_ADDRESS=0.0.0.0` it listens to every machine that can reach it, and they
join at `ws://<host>:8790`; it asks nobody for a password, so that is for a
private network. Each of the three sets
of weights may be left out: without ears speech is not understood, without a
voice the keeper's words are only to be read, without a model nobody listens.
The other settings are at the top of `server/main.js`.

`bro demos/valley` with no address has a valley of its own with no keeper.

## The keeper

`server/keeper.js` runs it, on the agent loop of `lib/kit/agent.js`. With what
was said it is told how the valley is then: the hour, the sky, where you stand
and look, how the land lies there and what is there (`server/situation.js`). It
first answers in a sentence, without thinking, and then sets to work, told which
ready-made kinds your words speak of (`server/near.js`). When that is
done it says no more, unless something could not be done or must be known.

You can speak to it at any time. Its work rests while it answers
(`server/floor.js`) and goes on from the word it was at. With the answer it says
what is to come of what you said: nothing, if you only talk; something more to
make, once it is done with what it is at; or that in place of it.

While it writes, the thing takes shape where it is to stand: `server/sketch.js`
runs what is written so far and shows it as a sketch (`sketches.js`), and while
it only thinks, motes gather there.

Its tools (`server/tools.js`) are few: put a ready-made thing there, have the
visitor be or drive one, make a thing, edit one, copy one to more
places, set many out together in a ring, a row or a grid (`world/arrange.js`, room
for each by its size), read, remove, change the land, weather, let time pass, look. Of a thing it has
written it is told as well what was asked of that and it cannot do: be ridden, be
touched, be climbed, throw one up (`server/meant.js`).

**Acts** (`world/acts.js`) are what can be done at once: remove, put, move, turn,
size, copy, time, weather, stream, hill, undo. Each is plain data,
`{ do: 'remove', ids: ['cart'] }`, and takes no model. The card of what is in
hand (`select.js`) is made of them, so are the buttons and sliders of panels,
and the keeper's tools do theirs by them. A place in one may be left to `'pick'`:
the visitor touches it. `make/props.js` says which sizes and colours of a
ready-made thing can be set, and how far.

**The land** can be changed: the stream moved and made up to 18 m wide, hills
raised up to 150 m. The moves and the hills are the world's `course`
(`world/land.js`). Beyond the valley's floor the hills are as rain has worn
them. Their heights are in `world/hills.gz`, which every page, the server and its
Workers read, so that what stands on a hill in the world stands on it as drawn;
`tests/carve_hills.js` makes the file, on a GPU.

**Ready-made things** (`make/kinds.js`) are kinds with a name: horse, dragon,
king, cottage, cart, balloon and so on. `put` names one, says what is to be
otherwise of it, and has it there in seconds: the tool writes its module, so
that it is a thing like any other. What a thing **does** is told in words too
(`world/roles.js`): it grazes, wanders, follows, patrols, circles, is pulled by
another, sits on one, opens for who comes near, can be driven, has seats to sit
down on, plays music, turns round, or shows a panel. A seat on a part that turns
(`kit.spot` with its `part`) takes along who sits there, as the horses of the
merry-go-round do (`make/carousel.js`); parts named `round hung 1` and on are
taken round by the part `round` and hang upright, as the cars of the big wheel
do (`make/ferris.js`). Roles are data on the thing's record and the world sees to them after the
thing's own `step`, so those written by hand can have them as well.

**The visitor** can be any thing there is, or ride and drive one (`self.js`).
What one has in hand goes in the page at once as the keys say, with what it
draws behind it, and the world has it where the page has it. What is being
driven by nobody goes on with what it does. The `player` tool sets what one is,
how fast one goes, how high one's eyes are, and whether one flies.

**Panels** are what a thing puts in `me.panel`: text, rows, bars, a map, a
compass, buttons, sliders. They are plain data, drawn by the page (`panels.js`), and go on
being set by the thing's `step`, so they show what is so. A button or a slider
does an act, and a button is told to the thing as well (`me.pressed`). Map,
compass, clock, weather, deer, things and tale are ready made to be read;
select, build, water, daytime and skies to do things with.

**What has wheels** stands on them (`world/wheels.js`): it lies as the ground
under them does, rolls, steers, brakes and leans, stops at what is solid, and
leaves the ground only where that drops away. A plane takes a run, flies, and
comes down when it is left in the air.

A thing is one JavaScript module: `look(kit)`
says what is seen of it and `step(me, world, dt)` what it does. The same tools
change the rules of the deer, the grass and the sky. What the kit and the world
offer is in `server/prompt.js`.

**Everything is tried before it is let in.** A change makes a second Worker
with the new code in it beside the one that is going on, and there
(`world/trial.js`) a day and a night of it are lived through on a copy of the
world, with someone walking up to it, and then a week. The one answer to the
tool call tells what it did at each hour, with pictures by day and by night.
Refused, with the line where there is one: code that throws or never ends,
what costs too much, hangs in the air or lies under the ground, a bridge that
cannot be stepped on to, a world left without its deer. Told, for the keeper to
judge: pieces that touch nothing (`world/loose.js`), a stream that is dammed,
things that run into one another. One that does well takes the world over from
where it has got to meanwhile. One that fails only later is stopped by itself,
and the world goes on without it.

The code of things runs in Workers that are confined: they have no files, no
network and nothing of the page.

## What things are made of

`make/kit.js` makes blocks, beams, tubes, turned work, plates, boulders, laid
walls, arches, paving (`make/masonry.js`) and bodies of flesh; lights, fire and
smoke (`airs.js`); water that is thrown up or runs over an edge, and the light in a
portal (`flows.js`); and parts that move. What `look` leaves is a recipe, plain
data: the page that draws a thing never runs its code. Matters
(`make/matters.js`) grow moss, get wet and take snow by themselves.

`kit.beast` makes a four-legged animal of given proportions: `make/beast.js`
turns them into a body for `lib/nature`, which walks, trots and gallops as the
thing is moved. One of a shape that there is a skin for (`make/worn.js`: the
horse, the stag, the hind) wears that instead, once it has been fetched (`hides.js`: some 3 MB, the first
time it is wanted, by `/creatureworks/lib/skins.js`, the folder `creatureworks` checked out beside `broworkshop`
and mounted in `bro.json`), and till then the body made for it. A trunk is part of its
flesh; tusks, broad ears and the locks of a mane are drawn on it
(`make/trims.js`). With `wings` (`make/wings.js`) it flies as a bird does, on skin or on feathers. It lies down too, and fire blown from its part `mouth` is its breath. `kit.figure` (`make/figure.js`) does the same on two legs, from
a goblin to a wanderer in a long coat, with poses to take and hands that carry
things. Its body and the cut of its clothes are `make/person.js`: each piece is
of one sort (skin, hair, gown, belt), and a place on it has the colour of the
sort it lies on. Its hat is one of `make/hats.js`. With nothing to do it rests on one leg and
then the other, and looks about. `kit.bird` (`make/bird.js`) is a feathered bird: `world.fly`, `circle`
and `alight` move it, and where it is drawn its wings beat and it banks by
itself. `kit.lantern` (`make/lantern.js`) is a lantern that shines, on a post or hung. `kit.heap`
(`make/heap.js`) piles up coins, lumps, logs or hay on the ground as it lies. `kit.chest`
(`make/chest.js`) is a treasure chest, whose lid opens with the roles `opens` or `answers`. `kit.path`
(`make/path.js`) lays flat stones over it. `kit.tree` and `kit.flowers`
(`make/plants.js`) grow whole plants, every leaf of them moved by the wind, and
`kit.fence` (`make/fence.js`) goes round them. `kit.swarm` (`make/swarm.js`)
is bees, butterflies, dragonflies or fireflies. `kit.sheet` (`make/sheet.js`) is a skin
over a grid of points, of which `kit.ship` (`make/ship.js`, a rowing boat to a
galleon) has its planks and sails and `kit.balloon` (`make/balloon.js`) its
envelope. `kit.cart` (`make/cart.js`) is a cart or a covered wagon whose wheels turn,
with a load in it if one is wanted (`make/load.js`: hay, logs, barrels, sacks, coal, apples or stones) and a lamp.
`kit.lighthouse` (`make/lighthouse.js`) is a lighthouse one climbs, whose lamp goes round and
lights the land far out by night, and `kit.gates` a pair of gates that open to a touch.
`make/yard.js` has a campfire with logs to sit on, a wishing well that glitters at a touch,
a snowman who waves to who comes near and a mushroom to leap on; `make/rides.js` a witch's
broom, a flying saucer and a go-kart; `make/robot.js` a robot of tin and a walking machine one
rides. Parts that are called legs and arms step and swing as the thing goes, their footfalls
heard, and to the beat when it has the role `dances` (`world/limbs.js`).
`make/stall.js` has a stall under a striped awning, its counter laid with what it sells (hot dogs, ice
cream, fruit, bread, flowers, lemonade or potions), and a chess set, on its table or as large as a garden.
A zip wire put on a hill is turned down it (`downFrom`, `world/acts.js`).
`kit.mill` (`make/mill.js`) is a windmill, and `kit.watermill` (`make/watermill.js`) a mill put in the stream: it finds
the water's edges, sets its house on the gentler bank and its wheel where it is deep enough.
What goes to and fro does it by the role `sways`: `kit.swing` and `kit.swingboat` (`make/swing.js`), the rocking chair of
`kit.chair` (`make/chair.js`, a chair or a bench otherwise) and a pendulum. Whoever sits on one is taken along, and W and S
swing it higher and lower; if no rate is given, it goes as often as what hangs so long does. How such parts go is also
what is heard of them (`sounds/motions.js`): the air round sails and swings, boards in the water, a creak, a tick; and the hum of what `kit.hum` was told of, higher as it goes faster. `kit.clock` (`make/clock.js`) is a tall clock, one on a post or a clock tower; the role `tells`
sets its hands by the valley's hour and strikes it.
`kit.car` (`make/car.js`) is a motor car in five styles and `kit.plane`
(`make/plane.js`, `make/jet.js`) an aeroplane with a propeller or a jet.
`kit.helicopter` (`make/copter.js`) is one that hangs from its rotor, and `kit.airship` (`make/airship.js`) floats
under a gasbag, with room for five and a propeller that pushes. `kit.bike` (`make/bike.js`) is a motorcycle in
three styles or a bicycle: it steers by its fork and leans into its bends.
`kit.train` (`make/train.js`) is a steam engine, its rods going round with its
wheels, a carriage or a wagon, and `kit.rails` (`make/rails.js`) lays the line it
runs on with the role `runs` (`world/track.js`), in a ring or to the end and
back. The line climbs gently whatever the ground does, on a bank where it is a
little over it and on a timber trestle where it is high, over the stream too; where it ends there is a
buffer stop. `kit.tractor` (`make/tractor.js`) is a farm's tractor, a traction engine or a steam roller, the
piston and the flywheel of these going round nine times to the wheels' once.
`kit.crane` (`make/crane.js`) and `kit.digger` (`make/digger.js`) are worked by
levers (`world/levers.js`): a part can be borne by another, and be turned, slid or
let out by whoever sits in it. A and D turn the crane's jib, W and S run its trolley
out and in, Space and X raise and lower the hook, and F takes hold of what is under
it and lets that go, where it then stays (`workings.js`). R changes between driving
the digger and working its arm, and F shuts its bucket in the ground and tips the
earth out in a heap, that grows with each load. `kit.forklift`
(`make/forklift.js`) lifts as it is driven: F takes up what is before its forks, and
sets it down on the ground or on whatever is there, a truck's bed, a table, another
crate. There it lies by the role `sits`, and goes where that goes
(`world/aboard.js`). `kit.goods` makes crates, barrels and pallets of sacks for it.
`kit.cannon`, `kit.catapult` and `kit.ballista`, which is a harpoon gun too
(`make/gun.js`), are laid by the same keys and fired with F (`gunnery.js`): a place
on a part that `shoots` is a muzzle, and what leaves it falls in an arc to where a
ring on the ground shows that it will come down. `kit.tank` (`make/tank.js`) is
driven on the digger's kind of tracks (`make/tracks.js`) while its turret and gun
go to where its driver looks. `kit.submarine` (`make/submarine.js`) is sailed from
her tower. `kit.hovercraft` (`make/hovercraft.js`) goes over land and water alike. Other machines are put together of the parts in
`make/parts.js`: `kit.wheel`, `seat`, `loft` (a hull over its sections), `wing`
and `propeller`.

**Engines.** `kit.engine` (`make/engine.js`) makes one from its numbers: fuel,
cylinders, how they lie, litres. It is as large as its litres, and a car's nose
and bonnet make room for it. The same numbers, the recipe's `works`, say how the
thing pulls and changes gear (`world/works.js`, `dash.js` shows it) and how it
sounds: `sounds/engines.js` adds up every firing of every cylinder down its
exhaust, at several revs, idling and pulling, and `sounds/machines.js` goes from
one to the next as it is driven. Tyres, iron rims, propellers, gears going in and
landings are heard too.

`kit.table` and `kit.food` (`make/table.js`) lay a table, with benches to sit
on. `kit.spot` names a place on a thing, and `world.ride` keeps another
thing there, wherever it goes: turned as the place is, and seated if it is a
seat, one to each. `world.round` walks round a thing, and `kit.lute`
(`make/lute.js`) gives a figure a lute, a fiddle or a drum to play. `kit.string`
(`make/string.js`) hangs paper lanterns or flags on a line between posts.
`kit.pick` takes one of a list by chance, so that the copies of a villager
differ. A table has a place to stand on it, 'top', beside its seats, and a
figure that sits on nothing is sent to the nearest free seat when it is tried. A beast that is `scaled` (`make/scales.js`) has jaws with teeth, spines
and scales for fur. A thing of too many triangles is built again plainer,
its stones larger, before it is refused. No grass grows through what lies on
the ground (`country.js`, `cover`). `kit.house` (`make/house.js`), `kit.tower` (`make/tower.js`, whole or
in ruins), `kit.castle` (`make/castle.js`) and `kit.bridge` (`make/bridge.js`) put whole buildings and bridges together from their
proportions, to fit the ground they stand on.

`world/solid.js` is where things are solid, for feet, shelter and the stream.
It and whatever hangs loose are worked out by a Worker of their own
(`world/mason.js`), once for each thing as it is made, and handed on from one
world to the next.

## How the world goes on

**The record** is all that is saved (`world/store.js`, one file): the things
and their code, the rules, the stream's course, the changes made and undone,
and the world as it last stood.

**The rules** (`world/rules/`) hold nothing between one step and the next. Each
has a `step` for a tenth of a second and a `pass` for an hour and more, so an
evening lived through and a month away go by the same file. `world/host.js`
runs them, and things, in a Worker (`world/core.js`).

**Pages** are told of the world ten times a second (`server/hub.js`,
`net/far.js`) and draw it at their own pace. What is seen is made of the world
and could be made again from it at any moment. `world/land.js` is the country
as numbers and `shaders/land.bk` the same on the GPU; a deer's body (`herd.js`)
walks after the deer it is of. `pace.js` draws as finely as the GPU has time
for. Ground, grass, stones, sky and animals' bodies are `lib/nature`'s.

## Tests

`tests/test_world.js`, `test_rules.js`, `test_things.js`, `test_kinds.js`,
`test_roles.js`, `test_acts.js`, `test_works.js`, `test_spells.js`, `test_chamber.js`, `test_shop.js` and `test_server.js`
run with nothing drawn; the last has a keeper whose lines are written
beforehand. `tests/test_place.js` walks through the valley as it is drawn,
`test_hand.js` takes things in hand and changes them, `test_rooms.js` goes
between the valley and the chamber, `test_cast.js` casts and carries, `test_drive.js` drives and
flies, and `test_self.js` is and rides things and reads panels; given
`shots` as well as `world` it keeps pictures in `tests/out/shots`.

`tests/sitting.js` plays a sitting with the real keeper of a running server
from a list of things to say, written or recorded, and takes pictures after each.
