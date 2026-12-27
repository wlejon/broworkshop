# Bellcourt

One to four people on a court, and masks that have come for their four lanterns.
Nobody has a weapon. Every mask shows which squares it will strike and in what
turn; people push, turn and swap the masks for as long as they like, and when all
are done the bell rings and the masks strike, each other if it was done well.

## A bell

- **Steps and deeds.** Each has three steps and two deeds a bell; two people have
  one more of each, somebody alone two more. Push, turn and swap work on a mask
  straight beside one. A mask pushed against something loses a heart, by a wall or a lantern only once a bell (a great one every time), and so does
  a mask it is pushed against.
- **Roles.** The Shoulder pushes two squares, the Wrist turns from three away, the
  Heel swaps from three away, the Caller calls a mask closer from four away.
  Whoever sits down has the role they chose, unless another person has it.
- **Before the bell** the page shows what it would bring: hearts lost, who falls,
  which lantern goes out. Pointing at a lantern shows which masks strike it as they stand. Pointing at a deed shows the court as it would be after.
  One's own last deed can be taken back, also after others have done something,
  as long as that does not rest on it. When something cannot be done the page says why. A deed is
  meant for a mask as one sees it: if somebody else moves it first, the buttons close
  and nothing is done or used up. A mask cannot be pushed against a person.
- **Ringing.** When the last person rings and fewer lanterns would hold than when
  another rang, that other is asked again before the bell rings.
- **Partners** played by the computer act after people are done. What they are going
  to do stands on the court beforehand, in their colour and as signs, and changes
  with what people do; what the bell is said to bring has it in it.
- **Points.** Those felled at one bell count their number times itself times ten, and
  twenty more for each that fell by another mask's strike; a great mask is worth a hundred
  more. A lantern that burns brings 25 when its court is clear. All of that counts as many
  times as the door said. At the end of the last court each lantern brings another 100.
- A person who is struck has a deed less at the next bell. No person can hurt or
  move another against their will.

## A run

Three, six or nine courts, as one chooses; the first three are the same kind of court
in each. For somebody alone the first bell of all is one at which every lantern can be kept. The last ordinary mask runs away when no other is left or to come;
from the sixth bell on masks tire, a heart at every bell (a great one two, but never its
last), and the last two run. Every third court has a great mask, which
calls others for as long as it stands; when it falls, the others run and the court
is won. At half its hearts it rears up, and nothing takes more from it before the next
bell: it never falls at one bell alone. Against one person it has fewer hearts, and against one or two it calls only
at every second bell, and one mask fewer comes from the fourth court on. Before an empty court the bell rings by itself. Between two courts everybody points at one
of three doors: a quiet one with oil for the lanterns (a purse when all are lit), or a
gift for the whole run behind a harder court whose points count twice or three times.
There are nine such gifts, and none is offered twice. When people point at different
doors, the one most point at opens; of equals none does until somebody changes over or
lets chance decide (`lib/together/votes.js`). With the last
lantern the run ends. The best points are kept for each number of players and courts.

## Against each other

Whoever sits down against somebody who is still in the first court begins with them: both
start again at the first bell. A strike of the other side that brings much is told, once
both have come to that bell.

Two courts, 1 against 1 or 2 against 2, with the same masks at the same places as long
as the same is done, and the side with more points at the end wins, whether its
lanterns held or not. Each goes at its own pace. Where the last ordinary masks run, one of
them gets to the other court. Before the bell people may also choose one that is to run there, which it does if it
still stands afterwards; a great one cannot be sent. It is seen there a bell before it comes, and whoever fells it
has 20 points more; there it has a heart more than others, and each lantern it puts out brings 50
to the side it ran from, and 25 when nobody there has felled it by the end. From there it gets
no further, and no court sends a second one before one has come back. Whoever it ran from hears
when it runs, when it stands there, when it puts out a lantern, and what became of it. Nothing
else done in one court reaches the other. One sees in which court and at which bell the others
are, their points and the door they took, and the points and lanterns of both as they stood at
the last bell that both have come to. The last page says what each court brought both, behind
which door, and what the masks did that ran. "Again" asks for the same once more. With two on each
side, people are spread over both, or all are on one against the computer. Whoever is
done first may watch the other court to its end.

The page speaks in signs, names and numbers (`marks.js`); what a sign means comes up in a
few words beside the pointer. The first page plays four small scenes of what the game is, and at the first
bell of a run a hand shows a first deed until one has done something. At the right stands
what one, two, three or four masks felled at one bell bring; pointing at a mask shows there which
squares it strikes, how hard, and in what turn.

Click a stone to walk there. Click a mask for what can be done to it, on buttons
about it; whoever stands too far away walks there first. The hint says what the
computer would do in one's place, and shows on the court how it begins. Keys: arrows walk; on the chosen mask F pushes, Q and E turn, R turns it round, X
swaps, C calls; Z takes back, H hints, Enter rings.

## Together

`bro-server --grant net games/bellcourt` holds a table, on the port in `port.js`;
others give that computer's name or address on the first page. Whoever comes takes
over from a partner or stands beside the rest; for whoever goes the computer goes on.
If the table itself goes away in the middle of a run, each goes on alone from there.
A right click on a stone points at it for the others to see. On a mask it says "I take
this one", and partners played by the computer leave that mask alone. On one of the
buttons about a mask it asks for that deed: a partner played by the computer does it if
they can and no lantern goes out for it that would have burned on, and people see it until the mask stands another way; a click on it brings up
the buttons with that one marked. A mask somebody else has just moved says so, and whoever
is about to do something to it in the same moment is asked once. A second right click takes
either back, and the bell ends both. This also works with computer partners alone.
Undo takes back one's own last deed, with the walk to it, also after others have acted,
unless one of them has built on it. When fewer lanterns would hold than when somebody
rang, or as many and fewer masks would fall, they are asked again. Partners played by the
computer leave a mask alone that a person has done something to since the bell. A new run
begins when everybody wants one. While a run is on, whoever is asked says yes, no, or
"after this one"; an unanswered wish waits for the end of the run, and is over when
somebody comes or goes or when it is taken back in the menu (`lib/together/again.js`). A few words ("Wait", "Go on", "Well
done", "I can't") and a microphone, which is off until somebody switches on their
own, stand at the lower left (`lib/together/talk.js`). "Menu" leads back to the first
page, where one gets up from the table or goes on. Above them one reads who has come, who has gone, and
whom one is waiting for (`lib/together/comings.js`). When everybody waits for somebody
who has not stirred for a minute and a quarter, whoever is done may go on without them
(`lib/together/still.js`): the computer plays for them until their first movement, and
then they are asked again.

## Files

| File | What it is |
|---|---|
| `court.js` | the masks, their strikes, and what can be done to them |
| `rules.js` | bells, courts, doors and runs |
| `partner.js` | how the computer finds its turn, and the hints |
| `intent.js` | what the partners are going to do and what the bell then brings, worked out beforehand for the page |
| `game.js`, `server.js`, `port.js` | the game as `lib/together/room.js` wants it, and a table for it |
| `stage.js`, `shaders/` | the court at night in 3D: stones, lanterns, bell, and how everybody moves |
| `figures.js`, `figures_worker.js` | the masks and the rest, carved from distance functions (`lib/together/forms.js`) |
| `view.js`, `main.js` | what is written over the court, and one person's hands on it |
| `sound.js` | what one hears, all of it made in code (`lib/together/sound.js`): each mask that falls at one bell sounds a note higher than the one before |
| `signs.js` | the small pictures on the door cards |
| `marks.js` | the drawn signs that stand where words would, on the canvas and in the page, and the box beside the pointer |
| `tale.js` | the four small scenes of the first page |
| `tools/portraits.js` | a picture of all the figures side by side |
| `tests/test_bellcourt.js` | the rules, and the page by its real controls |
| `tests/test_table.js` | two people at a table, one of whom goes |
| `tests/test_talk.js` | the page at a table points at a stone and is pointed to |
| `tests/test_shown.js` | the first deed, clicked as the hand shows it, over many courts |
| `tests/test_duel.js` | the page against the computer in another court, to the end |
| `tests/test_again.js` | a duel at a table to its end, and another asked for while the other goes |
| `tests/duels.js` | whole runs of two courts against each other, with their numbers |
| `tests/runs.js` | whole runs played by the computer, with their numbers |
