# Shatterbank

Heap up gold on a floor that breaks under it, before thieves who go for the
tallest pile. For one to four together, one against one, or two against two;
there is no clock.

    bro games/shatterbank                               alone, or with partners played by the computer
    bro-server --grant net games/shatterbank            holds a table on port 8795; others give this computer's address

If a table goes away in the middle of a night, each goes on alone from there, with the
computer for the others.

## A night

Twelve bells on three floors. Before each bell everybody does a few things (four
alone, three as two or three, two as four), sees what the bell would bring, and
says done. When all people are done the computer's partners do what was shown,
and it rings. While it does, all people of a house together can make it go quicker. What is left after the twelfth bell is what the night was worth;
there are three marks to reach, by how many play. With no gold left it is over.
Every night begins another way: the piles are of other sizes, and they and the guards
stand elsewhere.

- **Carry** a pile, or half of one, up to three steps. Piles that meet are one.
- **Send** a guard up to three steps.
- **Smash** a pile of four or more into a guard beside it. The gold is gone, and
  the guard hits harder for the rest of the night: by 1 for four coins, 3 for
  eight, 5 for twelve, 8 for sixteen, and 3 more for every four after that; a
  Hammer by twice as much. The tile cracks; from twelve coins on it breaks.
- **Leave it**: a pile or guard so marked is not touched by computer partners. This
  is not one of the few things, and can be taken back at any time.

At the bell thieves come in by the doors they are seen waiting at, go for the
tallest pile (the Magpie for the nearest) and carry off what they can. Guards
strike after every step. A thief that falls drops what it has and a little more.
Then every pile bears interest, more the taller it is, and a pile that is too heavy
cracks its tile; at the third crack, or under far too much, it breaks and the
gold is lost. The first floor is of wood (more than 9 crack it, more than 24 break it), the
second of marble (12 and 30), the third of granite (16 and 40): the gold stands in fewer and taller
piles as the night goes on, and the thieves grow with them. Nobody crosses a hole.

At every fourth bell comes the Toll, who takes a whole pile at once. After it all
gold and guards go to a new floor without a crack, and everybody points at one of
three gifts: another guard, a chest, or growth for all. The one most point at is taken; of
equals none is until somebody changes over or lets chance decide.

Computer partners have fewer things to do than people, fewest at the first two bells, and never smash: to give
everybody's gold away is for people to decide.

## Against each other

Two houses have a night each, with the same thieves, and the one with more gold at
dawn wins. Each goes at its own pace, but after every fourth bell they meet before the same four
gifts: the poorer house takes one first, the other one of the three that are left. Nobody waits
there for a house that is over, or whose people are all away; whoever waits may look in on the others.
At the last bell of a floor the shutters are down: until one has rung oneself one cannot look in on
the other, so that neither can top what they have seen.
On each floor the two wager on something: the greatest blow, the tallest pile, or the
most piles of ten coins or more. How it stands is shown at the right, and the better house finds the prize, ten gold
and then twenty, on its next floor; the thirty of the last floor are counted at dawn, and even ones
share it. Whoever sits down against somebody who is still at the first bell begins with them, both
again at that bell. Before a floor's last bell each house may raise its wager once, by ten gold: the other hears of it
and has time to answer, and nobody loses anything by it. Half of the gold that falls through the floor of
one rolls into the other: it is announced, and after the next bell it comes rolling in and
lies in the middle of the floor there; to a night that is over it is added. A house with nothing left goes
on as long as some is on its way.
One sees how much gold the other house had, and how hard its guards hit, after
each bell one has come to oneself, and what it ended with as soon as it has. One may
look in on the other house, unless it is a bell ahead: the same thieves come to both.
With two in each, people are spread over both houses, or all are in one against the
computer. A house of computers alone may smash as people do, and has as many things
to do as the house of people.

## Coming, going and agreeing

A deed is meant for a pile as one sees it: if somebody else changes it first nothing
is done or used up, and a click still meant for what somebody else has just moved picks up
nothing else. One's own last deed can be taken back also after others have done
something, as long as that does not rest on it or touch the same tiles. When the last person rings and the bell would leave clearly less
gold than when another rang, that other is asked again.

What somebody has picked up, and where they are about to put it, the others in the
house see as it happens. A right click points at a tile, a drag with the right button
from one to another; that stays until something is done there, or the bell. The page
says a bell ahead how many piles will then stand on a tile's last crack or be too heavy for any. Dashed lines show
how each thief comes, red for those who get away with gold; pointing at one that waits
shows its whole way, out again too, and hides the others. The hint says what it would do
and what comes of it.

People come and go at any time. The computer goes on for whoever gets up, and what
each did stays under their name on the last page. A new night begins when everybody
wants one. While a night is on, whoever is asked says yes, no, or "after this one"; an
unanswered wish waits for the end of the night, and is over when somebody comes or
goes or when it is taken back in the menu (`lib/together/again.js`).

When everybody waits for somebody who has not stirred for a minute and a quarter,
whoever is done may go on without them (`lib/together/still.js`). The computer plays
for them until their first movement; then they are asked again. A house whose people
are all away stands still.

## Files

- `floor.js` the floor, what can be done on it, and the bell; plain data and whole
  numbers, so that every computer comes to the same end
- `rules.js` the night: whose turn it is for what, thieves, gifts, marks
- `partner.js` how the computer finds what to do, and `ahead`: what partners will do
  and what the bell then brings
- `ahead_worker.js` asks that beside the picture
- `game.js` one or two houses at a table (`lib/together`), `server.js`, `port.js`
- `sound.js` what one hears, all of it made in code (`lib/together/sound.js`)
- `signs.js` the signs that stand where words would, on the canvas and in the page, and the few words
  that come up beside what one points at; `tale.js` the four small scenes of the first page
- `main.js` the page, `view.js` the picture, `shapes.js` its shapes, `hall.js` the bank
  at night about it; a flat canvas, which needs no graphics card. `cards.js` draws the gifts, and after the night how
  the gold went up and down; `finale.js` is what stands beside that: the gold that is left in one heap, the guards,
  and everybody with what they did most of
- `tests/test_shatterbank.js` rules and page, `tests/test_shown.js` that what the hand shows
  does what it shows, `tests/test_table.js` people at a table,
  `tests/nights.js` whole nights by the computer, for balance, `tests/ways.js` simple
  ways of playing against each other, `tests/duels.js` nights of two houses
