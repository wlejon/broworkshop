# Ghost Supper

Hungry ghosts come down a street of food stalls, and are to go home full. For one to
four together, one against one, or two against two; there is no clock while one thinks.

    bro games/ghost-supper                               alone, or with partners played by the computer
    bro-server --grant net games/ghost-supper            holds a table on port 8796; others give this computer's address

If a table goes away in the middle of a festival, each goes on alone from there, with the
computer for the others.

## A festival

Fifteen nights. By day everybody buys stalls, places and moves them, sells, saves, for
as long as they like. When all people are done the lanterns are lit, and the stalls
serve by themselves whoever comes by. Guests come from both ends, as many from each, and
walk to the other: whoever gets to the gate there hungry blows out lanterns. There are
twelve, and with the last one it is over.

Guests can be hungry, starving, ravenous or bottomless: they need more and more from night
to night, the hungrier festivals from the first night on and faster, and most of all on nights eleven and twelve. For each degree one has marks: to the end, with
half of the lanterns, with all.

- **Four tastes**: broth, grill, sweet, tea, with three stalls of each. A guest craves one
  of them, and a dish of it fills twice. Who comes tonight, in which order and craving
  what, is seen by day; each night has two favourites.
- **Three alike** become one of the next level, of three. What a stall does is written on it.
- **Neighbours**: stalls of one taste side by side or across the street fill more; teacups make
  what is beside them quicker; four stalls of four tastes on two neighbouring columns
  are a full table, whose dishes please everybody: 1.6 times as filling to who does not crave them.
- **Coins**: each morning some, one more for every ten saved (up to five), and more for
  nights with nobody hungry. They buy offers, new offers, and places for stalls
  (three at first, eight at most). Offers can be kept for tomorrow, and one stall of a
  kind one has can be ordered for then.
- **The gong** calls three guests more, for coins if all three go home full. It can be struck several
  times a day, three times and once more for everybody on the street, and each stroke calls hungrier ones and
  pays more. What they crave nobody knows before the street opens: every stroke is a bet by itself.
- **Buns**: by night each may throw three at whom they like. For four seconds all stalls in reach
  serve whoever has caught one before all others.

Half way to every great guest, on nights 3, 8 and 13, comes a crowd: many more, close together. If nobody of it
stays hungry a lantern is lit again. On nights 5, 10 and 15 a great guest comes last;
filled, two are. The Judge, the last of them, walks the street there and back, and turns round half as full as he was.
From days before one reads who comes, and how full the street as it stands would send such a one home, behind
as many guests as tonight's.
For tonight one reads by day how many would stay hungry as the street stands, and how many lanterns that
blows out; the gong's guests are counted as if they craved nothing one serves, and buns are not counted. After each great guest everybody takes one charm of three, for the rest of the festival.

## Together

Everybody has their own stretch of one street, and guests pass all of them: who stands
first for half of the guests is the last hope of the others. A guest several have fed pays each of them a coin, three a night
at most. One may give a stall away once a day, to whoever has room on the bench or two just like it (one that is given back the same day does not count), sees what
the others have on their benches, and may point at any plot with a right click. “Take that back” rings and names what whoever says it has just pointed at, or else the last thing somebody else did. More players
make a longer street with more guests, who need more.

People come and go as they like. A computer partner goes on for whoever goes, and
whoever comes takes over from one, if there is one.

## Against each other

Two streets with the same guests. Whoever leaves one street hungry, great guests
aside, goes to the other the night after, comes there besides its own, and leaves
a coin when filled. All fifteen nights are played, also without a lantern; more points win:
those for guests filled and for lanterns that still burn.

## Files

`stalls.js` what there is, and what a stall is worth where it stands; `street.js` a night; `rules.js`
the days, coins and seats; `partner.js` the computer players; `game.js` the table's shape for
`lib/together/room.js`; `view.js` and `shapes.js` the picture, `scene.js` what lies about
the street in it, from the sky to the wet stones; `sound.js` what is heard, all of it made in
code; `main.js` the page; `signs.js` a line of small pictures: the page shows with signs and numbers what happens and
what a button does, and says it in words only where the pointer rests.

    bro-headless --no-gpu --grant declared games/ghost-supper games/ghost-supper/tests/test_supper.js     rules and page
    bro-headless --no-gpu --grant declared games/ghost-supper games/ghost-supper/tests/test_table.js      a table people come to and leave
    bro-headless --no-gpu --grant declared games/ghost-supper games/ghost-supper/tests/nights.js          whole festivals by computers, for balance
