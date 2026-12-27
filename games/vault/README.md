# The Vault

One to four people in one room, against a warden. The pieces on the benches
belong to everybody. They are remade into better circuits for as long as anybody
likes; when all are done the bell rings, nine beats go by, and on beat n every
piece numbered n goes off, while the warden strikes on the beats it has shown.

## A round

- **Circuits.** A run is three or more numbers in a row of one kind; a group is
  one number in three or four kinds. Any circuit may be taken apart. What one lays
  out is seen by all; each circuit counts by itself as soon as it is one, and
  whatever is none says what it lacks. What one has laid can be taken back until
  the bell.
- **No clock.** Nobody is hurried. The computer lays something no more often than
  people do, takes nothing from a bench at which a person has built, and moves no more than
  three pieces that lie at one go; once people are done it only adds from its own
  hand. What another has laid or moved is framed for a while, with their name. In
  the run it leaves people the gold beside them, and for the first while whatever
  they could still run to. The bell rings when all are done. Menu goes to the
  first page and back; the night waits.
- **Together.** What several lay out on one bench lies there together, and stands as soon as it is
  whole: one lays two sevens, another the third. While something is laid out that is not whole, a
  second figure over the beats says what the bell would bring with as much of it as is a circuit.
- **Kinds.** A Drill throws out gold on its beat, as much as its circuit is long.
  A Coil doubles the drills that go off with it, a second one trebles them. A
  Brace holds a strike on its beat. A Lure draws a strike to its own bench.
- **Worn circuits.** A circuit that has gone off gives half from then on, until a
  piece comes to it. To take one away changes nothing, nor to cut it in two, to carry
  it to another bench, or to put the other copy of a piece in its place. A worn row can be taken up
  into the hand by a right click, one by each player at every bell, if the hand holds it: that frees
  the bench, and laid otherwise its pieces give all again.
- **The warden.** Each strike shows its beat, what it goes for (the longest, the
  richest or the newest circuit, or whoever carries the most) and how many braces
  hold it. What it strikes goes back into the bag, and gold that lies there is
  crushed. It comes on beats that nothing holds yet. And it learns: for every two
  blows held at one bell, one comes at the next that no brace holds. Such a one is
  marked in yellow; a Lure still says where it falls, and whoever is there runs.
- **Running.** In the sweep nothing is remade; the gold has to be picked up. It flies
  further than one can reach: who stands still has a small part of it. A
  runner who is hit stands still a moment, loses half of what the multiplier had grown, and a quarter of
  the gold falls down about them for whoever picks it up.
- **The bet.** Each sweep without a hit makes what is carried worth half as much
  again, up to four times. Whoever banks puts it away at the next bell, and the
  multiplier begins anew; what is given up of it strikes the lock, 6 % of it for each half, shared
out among those who play. All are told who banks, and a right click on Bank asks the others to. So one banks to open a lock a bell sooner, or saves the blow for the
last one. What is carried when the vault opens is banked; if dawn
  comes and the vault is shut, everybody keeps as much of it as the lock before them is full. And from the third lock on one blow
  is always after whoever carries the most, and stops following them only just
  before it falls.

## A night

Four locks, one behind the other, and nine bells until dawn. A lock fills with the
gold everybody picks up, whoever does, for as many bells as it takes: it keeps what
it has, and what is over goes to the next, only the vault itself begins empty. What the locks behind it will ask, and by which bell this one is open
in good time, stands on the page from the first bell on. When it opens it pays each of them, and
they choose one of three gifts for the rest of the night. The one most point at is taken;
of equals none is until somebody changes over or lets chance decide. The third comes with a
harder lock that pays three times as much. The warden grows stronger with every
lock that opens, and never because one has held. The fourth lock is the vault:
when it is open the bell still goes to its last beat, then its gold pours over the
floor for eight seconds, and the night is won. Each bell that is left pays half of what the lock
pays. After a bell that cost circuits, each draws a piece more for every one lost, up
to three. The best sum is kept for each house and number of players.

## Against each other

1 against 1 or 2 against 2: the same house twice, with the same pieces to begin with and
the same warden at every bell. Each side goes at its own pace, and the one with more gold
banked at the end wins, whether its vault is open or not. One sees at which bell the
others are, and their locks and gold as they were after the last bell one has come to
oneself; once they are at the end, what they ended with. People are spread over both
sides, or all are on one against the computer; computers fill what is free, and a side
of computers alone waits for the people.

## The town

Six houses, one after the other; a house opens to whoever has had the vault of the
one before it open, and they take the others along. Each has one rule of its own:

| House | Its rule |
|---|---|
| The Counting House | none |
| The Mirror House | the beats run from nine down to one |
| The Foundry | a group pays three times |
| The Narrow House | three of the benches are shut |
| The Restless House | every strike goes for the circuit changed last |
| The Deep Vault | every strike needs both braces, and pays four times when it is held |

In each there are three marks for one's book: the vault opened, the vault opened
with two bells left, and five pieces moved from bench to bench at one go by one of
the people.

## Controls

Click a piece of the hand to put it where it fits (of several benches where it brings
most at the bell; after a hint, where the hint would have it), or drag it. Shift marks several
pieces; dragging with Shift brings the rest of a circuit along. A click on what one
has laid takes it back. D done, B bank, H hint, S sort, Esc takes back what is laid
out. The page speaks in signs (`signs.js`): a word or two stand behind them for whoever rests
the pointer on one. As long as one has never laid anything, a pointer shows a first move, again
and again. What a row still lacks stands beside it as empty places; a halved coin, that it pays half. In the sweep the runner goes to the pointer, or by the arrow keys or WASD.

## Together

`bro-server --grant net games/vault` holds a table, on the port in `port.js`;
others give that computer's name or address on the first page. If the table goes away in
the middle of a night, each goes on alone from there, with the computer for the others. Whoever comes takes
over from a partner, or gets a hand of their own; for whoever goes the computer
goes on, and what they carried is banked. A new night begins when everybody
wants one, as whoever asked first would have it. While a night is on, whoever is asked
says yes, no, or "after this one"; an unanswered wish waits for the end of the night, and
is over when somebody comes or goes or when it is taken back in the menu
(`lib/together/again.js`).

A right click on a bench gives a few things to say about it ("Look here", "I take this
one", "Let this one be struck"), on a beat's row at the right the four pieces one can ask
for, and on a piece one holds it shows that piece. While a person is still building, a partner
played by the computer begins at the other end of the free benches and leaves the last one free. Asked for a piece, a partner played by
the computer lays it where it fits, or says that it does not or that none of them has it. A few words and a microphone of one's
own stand at the lower left (`lib/together/talk.js`), and nothing needs them. Above them
one reads who has come, who has gone, and whom one is waiting for
(`lib/together/comings.js`).

A piece somebody drags is seen by the others on its way, framed in that person's colour
and with their name. The bench somebody has a hand on is striped for the others in that person's colour, with their name, and is theirs
for as long as they are at work there, and a few seconds after they have laid something:
nobody else moves its pieces. What goes with a circuit somebody has begun may still be
laid to it. While the pointer is over a bench, the pieces there stay where they are; those of
the hand keep their places until the bell. When everybody waits for somebody who has not stirred for a minute and a
quarter, whoever is done may go on without them (`lib/together/still.js`): they stand by
the bank, nothing strikes them, and with their first movement they are asked again.

The room is drawn in 3D and needs a GPU; without one the first page says so. The
table and `test_table.js` and `nights.js` run without.

## Files

| File | What it is |
|---|---|
| `rules.js`, `locks.js`, `houses.js`, `plans.js`, `sets.js` | the whole game, the same on every computer for the same inputs |
| `partner.js` | a player played by the computer, who says what a person can say |
| `game.js`, `server.js`, `port.js` | the game as `lib/together/room.js` wants it, and a table for it |
| `stage.js`, `shaders/` | the room in 3D, from a slant and without perspective, so that a place of the room is always the same place on the screen |
| `signs.js` | the small drawings that stand in a line of text, on the page and in the room |
| `finale.js` | how a night is seen once it is over: everybody about the bank, and what each did best |
| `figures.js` | pieces, warden, people, benches, the lock's door, carved from distance functions (`lib/together/forms.js`) |
| `view.js`, `main.js` | where each piece lies on the screen and what is written over the room, and one person's hands on it |
| `sound.js` | what one hears, all of it made in code (`lib/together/sound.js`): every kind of piece has a voice, every number a note |
| `tools/portraits.js` | a picture of everything that stands in the room |
| `tests/test_vault.js` | the rules, and the page by its real controls |
| `tests/test_shown.js` | the first move, dragged as the hand shows it, over many nights |
| `tests/test_table.js` | two people at a table, one of whom goes |
| `tests/test_talk.js` | pointing and words at somebody else's table |
| `tests/test_duel.js` | the page against the computer in another vault, to the end |
| `tests/nights.js` | whole nights played by the computer, with their numbers |
