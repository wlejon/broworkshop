# Call It Ashore

A first version of the small game of the sea: one night of three to five minutes, one to four people, computer mates beside them.

The big one has swallowed the harbour's lamps. It charges whoever called last; with a dry bank in its way it runs aground, and some of the lamps on its back hang loose until it shakes itself free. The bank that caught it last does not catch it again (grey, crossed out), and with the last third of the lamps to go it knows two. Whoever calls while it takes aim turns it to themselves; every different voice it has heard shakes one lamp more loose. Lamps carried home in one trip count 10, 30, 60, 100.

- `rules.js` the night, frame by frame; `mates.js` what a computer mate presses; `game.js` the seats, for `lib/together/room.js`
- `draw.js`, `sound.js`, `main.js` the page
- `server.js` holds a table: `bro-server --grant net games/ashore`, port 8799
- `tests/test_rules.js`, `tests/test_page.js`, `tests/test_table.js`: `bro-headless --grant declared games/ashore games/ashore/tests/test_rules.js`
