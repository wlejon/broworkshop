# Low Water

The sea draws back and leaves salvage. Run out, take what makes a good hand, light the posts on the way home if you dare, and be over the wall before
the water is. Seven tides make a night; alone, or with one to three computer mates.

- `rules.js` everything that counts: `tick(state, inputs)`, one whole number per player and frame. The same keys give the same night on every computer.
- `shore.js` the ground and the tide. `hand.js` what a load is worth: sets of three or more count double.
- `mates.js` computer players. They answer with the same keys a person presses, and see nothing a person cannot.
- `game.js` a night as a room plays it (`lib/together/room.js`): who sits where, mates in the empty places.
- `draw.js`, `sound.js`, `tips.js`, `main.js` the picture, the sounds, what is explained when it first turns up, the page and the keys.
- `server.js` holds a table for other computers: `bro-server --grant net games/low-water`. It listens on the port in `port.js`.

People come and go while a night is on; who leaves keeps what they brought and carried, and a mate takes the place.
Two sides against each other are in the rules (`teams`) but have no page yet.

`tests/test_rules.js` holds the rules to their word, `tests/test_table.js` has two people at a table, one of whom leaves.
