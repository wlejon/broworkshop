# Low Water

Seventy-two pieces, numbers in four colours. The sea draws back: run out, bring in what makes sets, light the posts on the way home if you dare. Then
build the wall of them, together and without any clock, and let the wave break on it. It carries pieces back to the sea, where they are found at the next
low water. Seven tides make a night, the first three of them gentle on the calm sea; alone, or with up to three others, people or computer mates. All build one wall, or there are two: then the same sea
strikes both, everybody runs on the same sand, and the wall with more lamps burning at the end has it. Nothing is ever taken from the other side.

- `rules.js` the night: `tick(state, inputs)`, one whole number per player and frame. The same keys give the same night on every computer.
  When all people are home and hold the take key there, the tide is not waited out (`ENOUGH`).
  The calm sea eases by a step for each stretch that broke, and comes back a step for each tide in which all held (`EASE`).
  On a calm sea the first tide waits at its lowest until everybody has taken a piece (`STAY`). At the wall everybody is asked again when a stretch no longer
  holds that held before, and a yes said in that very moment does not count (`LOOK`).
  What falls costs a lamp, and two when not even half of what it needed stood; what held names whose pieces of this tide, or whose building, it hung on. Little brought home, and the surf washes pieces to the wall (`LEAST`). Who joins a running night is one more, and the wave is no heavier for them.
  The sea answers (`SWELL`): each tide in a row in which all five stretches held makes the next wave heavier, and it counts for more; when one breaks through, it falls back.
  Between two tides something special is offered for the next one (`EVENTS`): a wreck, a roost, seals, a gleam, a hush. The people go for it or let it lie. Not with two walls.
- `shore.js` the ground and the tide. `hand.js` how good a load is.
- `wall.js` the wall, the wave and its habits, the grey one's three blows at the end of the night (two where least stands, the last at one place, for about what the best three sets could hold), what the sea remembers of the last wall, clamps, and the bet of calling it higher. It uses the shared table, `lib/together/table.js`.
- `feats.js` the thirty-six things in the book, `book.js` one's own copy of it, kept on this computer.
- `how.js` the page behind the question mark: every sign once.
- `signs.js` a line of signs: keys, pieces and lamps drawn in the middle of a text. Rules are shown, not told: about 25 words in sight while playing, what a set does by the pieces going there, longer words only when a button is hovered.
- `mates.js` computer players on the sand, who bring in the small pieces and leave the chests and the deep to people, `mason.js` at the wall. They answer as a person does, and see nothing a person cannot. Asked by a right click, one goes for that piece or chest, or lays on that stretch, or says that it cannot.
- `game.js` a night as a room plays it (`lib/together/room.js`): who sits where, mates in the empty places, what is said at the wall.
- `stage.js` the shore in depth: sand, sea, light, from evening into night; `wallstage.js` the wall and the waves before it; `figures.js` the shapes, `shaders/` their surfaces.
- `draw.js`, `wallview.js`, `sound.js`, `tips.js`, `main.js` the picture, the wall's page, the sounds, what is explained when it first turns up, the keys.
- `server.js` holds a table for other computers: `bro-server --grant net games/low-water`. It listens on the port in `port.js`.

People come and go while a night is on; what who leaves carried goes to the wall, and a mate takes the place. Who has not stirred for long at the wall does not hold the others up (`lib/together/still.js`). Where two people or more share a wall the mates lay nothing until all have said that the wave may come; then they see to what would fall.

`tests/test_rules.js` holds the rules to their word, `tests/test_table.js` has two people at a table, one of whom leaves.

`among.js` is for the others at the table: "Wait" and "Go on", a finger to point with (right mouse button), and voices that come from where people stand.
`tests/test_among.js` tries it with two.
