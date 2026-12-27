# Loose Gold

One to four people gather gold in three rooms, about three minutes in all, with computers in the free places. The page
draws plain shapes.

- One runs where the pointer is (or with the arrows) over coins: they go into one's bag. The fuller it is, the slower one is.
- Wardens go for the fullest bags; three coins or fewer they leave alone. Whoever is caught drops the bag: a third of the
  coins is lost, the rest lies about, and no warden touches them for some seconds.
- A click (or the space bar) throws the bag to a partner, to whom the dotted line leads, and the warden turns round. A warden in
  the way strikes it down.
- Each new pair of hands that catches a bag makes it worth as much more as lies in it; not from close by, and not
  within the ring round the hatch.
- What reaches the hatch is safe. When all coins are gone a jewel comes up, as heavy as a full bag, and one warden more.
  It is lighter each time it is struck from somebody's hands.
- Nothing hurries whoever does nothing: alone, the run waits; with others, the computer runs for them until they move.

`bro games/loose-gold` plays it; `bro-server --grant net games/loose-gold` holds a table on port 8797, where one comes and goes at
any time.

| file | what is in it |
| --- | --- |
| `rules.js` | a run, frame by frame: whole numbers and plain data |
| `rooms.js` | the three rooms, and how one gets about in them |
| `partner.js` | how a computer partner runs and throws |
| `game.js` | people coming, going and asking for another run, for `lib/together` |
| `main.js`, `view.js`, `figures.js`, `sound.js` | the page |
| `tests/test_loose.js` | the rules, and the page by its real controls |
| `tests/test_table.js` | people at a table |
| `tests/runs.js`, `tests/ways.js` | whole runs by the computer, and what different ways of playing bring |
