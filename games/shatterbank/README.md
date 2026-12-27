# Shatterbank

Heap up gold on a floor that breaks under it, before thieves who go for the
tallest pile. For one to four on one side; there is no clock.

    bro games/shatterbank                               alone, or with partners played by the computer
    bro-server --grant net games/shatterbank            holds a table on port 8795; others give this computer's address

## A night

Twelve bells on three floors. Before each bell everybody does a few things (four
alone, three as two or three, two as four), sees what the bell would bring, and
says done. When all people are done the computer's partners do what was shown,
and it rings. What is left after the twelfth bell is what the night was worth;
there are three marks to reach, by how many play. With no gold left it is over.

- **Carry** a pile, or half of one, up to three steps. Piles that meet are one.
- **Send** a guard up to three steps.
- **Smash** a pile of four or more into a guard beside it. The gold is gone, and
  the guard hits harder for the rest of the night: by 1 for four coins, 3 for
  eight, 5 for twelve, 8 for sixteen, 11 for twenty. The tile cracks; from twelve
  coins on it breaks.

At the bell thieves come in by the doors they are seen waiting at, go for the
tallest pile (the Magpie for the nearest) and carry off what they can. Guards
strike after every step. A thief that falls drops what it has and a little more.
Then every pile bears interest, more the taller it is, and a pile of more than
nine cracks its tile; at the third crack, or under more than 24, it breaks and the
gold is lost. Nobody crosses a hole.

At every fourth bell comes the Toll, who takes a whole pile at once. After it all
gold and guards go to a new floor without a crack, and everybody points at one of
three gifts: another guard, a chest, or growth for all.

Computer partners have fewer things to do than people, and never smash: to give
everybody's gold away is for people to decide.

People come and go at any time. The computer goes on for whoever gets up. A new
night begins when everybody has pressed for one. A right click points at a tile.

## Files

- `floor.js` the floor, what can be done on it, and the bell; plain data and whole
  numbers, so that every computer comes to the same end
- `rules.js` the night: whose turn it is for what, thieves, gifts, marks
- `partner.js` how the computer finds what to do, and `ahead`: what partners will do
  and what the bell then brings
- `ahead_worker.js` asks that beside the picture
- `game.js`, `server.js`, `port.js` the game at a table (`lib/together`)
- `main.js` the page, `view.js` the picture, `shapes.js` its shapes; a flat canvas,
  which needs no graphics card
- `tests/test_shatterbank.js` rules and page, `tests/test_table.js` people at a table,
  `tests/nights.js` whole nights by the computer, for balance
