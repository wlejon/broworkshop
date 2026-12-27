# Hollowstair

A tower that stands in dark water, with a keeper on each of its hundred floors. One to four people, all on the same side.

The pieces are creatures: four kinds, numbered 1 to 9. Three or more make a set, a run of one kind or one number in different kinds. Sets belong to
everybody and may be split and remade as long as anyone likes. When all are ready, the nine beats go by once: every creature acts on the beat of its
number, and the keeper does what it showed it would do. A set that has struck falls asleep: it guards, heals and marks as before, but strikes again
only when somebody adds to it or makes it into another. What climbs on with two or more people arrives asleep; with somebody alone it is awake.
Whoever has said strike stays ready while others go on, unless a change would let the turn
end worse; then all are asked again, and told whose change it was. Falling loses what stands on the stair; a set sent home after a floor is safe for good, but
fights no more. Every tenth floor has a great keeper, and beating it brings everything home. At half its life it rears up and shrugs off the rest of that
turn; on the next all sets are awake, the beat that hurt it most is armoured, and it strikes harder.

Everybody can undo their own last change as long as nobody has built on it. Bringing a keeper down in its first turn with half of the light
left rouses the next one: it is stronger, and leaves one charm more to choose from. Any other win calms it by one. Every second keeper fears tides, stones or dusks: that kind strikes it, embers half as hard, its eyes and seams burn in that kind's colour, and one is told a floor ahead. All who climb may together wake the next one: it is much tougher, and beaten it leaves two charms and room for one more. After a fall most say where the next climb begins: at the foot, on the fourth floor (for whoever has beaten the fifth), or at the last story reached, in both cases with three charms chosen first; and whoever has been that far finds neighbouring keepers changed about. What somebody has chosen to climb on, nobody else sends home. When somebody has not stirred for a good minute, those who are done may go on without them until they are back.

People come and go while a climb is on. Whoever sits down while the others choose a charm between two floors may choose too, but nobody waits for them. Keepers are fitted to how many are there when a floor begins.

- `beats.js` what a set does, the charms, the habits of keepers, and one whole turn worked out in advance. `rules.js` the climb, commands, partners.
- `album.js` the 157 places at home, one for every set there can be, and the light they give a climb.
- `places.js` where sets stand. `main.js` the page and the pointer. `tips.js` what somebody new is told, one thing at a time.
- `lib/together/forms.js` shapes from distances. `creatures.js` the four kinds. `keeper.js` a keeper from the number of its floor and its habits, shaped in
  `keeper_worker.js`. `home.js` the island where those live who came home: a hut for each set there can be. `stories.js` the ten places, another every three floors and one for each great keeper: stone, growth, light, water, what drifts in the air. `stage.js` the tower, whose walls are others on every floor, the light, the water and everything that moves; `shaders/` the surfaces.
- `server.js` holds a table: `bro-server --grant net games/hollowstair`, on the port in `port.js`. It keeps what people brought home, and the climbs.

`tests/test_climb.js` climbs by dragging. `tests/test_table.js` has two people at a table, one of whom leaves. `tests/test_out.js` sends one out alone and counts that nobody is lost; `tests/test_album.js` checks the places at home; `tests/test_sleep.js` who sleeps, and who stays ready; `tests/test_charms.js` the charms; `tests/test_along.js` a partner beside people; `tests/test_home.js` going home and back; `tests/test_undo.js` taking back, and arriving asleep; `tests/test_full.js` a set too many; `tests/test_words.js` what the page says of the others; `tests/test_push.js` the last points of a keeper, pushed over for light.
`tools/portraits.js`, `tools/look.js` and `tools/film.js` make pictures of the creatures, of a floor and of a turn.
