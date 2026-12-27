# The Vault

One to four people in one room, against a warden. The pieces on the benches
belong to everybody. In the quiet they are remade into better circuits, and at
the bell nine beats go by: on beat n every piece numbered n goes off, and the
warden strikes on the beats it has shown beforehand.

## A round

- **Circuits.** A run is three or more numbers in a row of one kind; a group is
  one number in three or four kinds. Any circuit may be taken apart, as long as
  everything is in a circuit again. A plan is seen by all and lands whole or not
  at all.
- **Kinds.** A Drill throws out gold on its beat, as much as its circuit is long.
  A Coil doubles the drills that go off with it, a second one trebles them. A
  Brace holds a strike on its beat. A Lure draws a strike to its own bench.
- **The warden.** Each strike shows its beat, what it goes for (the longest, the
  richest or the newest circuit, or whoever carries the most) and how many braces
  hold it. What it strikes goes back into the bag, and gold that lies there is
  crushed. It comes on beats that nothing holds yet.
- **Running.** In the sweep the gold has to be picked up. A runner who is hit
  stands still a moment and loses the multiplier, never the gold.
- **The bet.** Each sweep without a hit makes what is carried worth half as much
  again, up to four times. Standing on BANK at the bell puts it away.

Eight rounds, five to six minutes. The best sum is kept for each number of players.

## Controls

Click a piece of the hand to put it where it fits, or drag it. Shift marks several
pieces; dragging with Shift brings the rest of a circuit along. A plan that holds
lands by itself; Space lands it at once, Esc drops it. R is ready, S sorts the hand.

## Files

| File | What it is |
|---|---|
| `rules.js` | the whole game, the same on every computer for the same inputs |
| `sets.js` | the pieces, and the most that can go down by any remaking |
| `partner.js` | a player played by the computer, through the same inputs as a person |
| `view.js`, `main.js` | the room as it is seen, and one person's hands on it |
| `tests/test_vault.js` | the rules, and the page by its real controls |
| `tests/nights.js` | whole nights played by the computer, with their numbers |
