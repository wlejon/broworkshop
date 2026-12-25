# House

Houses of `lib/building` that one asks for, changes by hand or in words, and walks through. Run it with `bro apps/house`.

It opens on *New house*, *Open…*, the files opened last and five examples. *New house* asks for people, floors, size,
garden side and extra rooms, and looks for three plans. They stand at the left as pictures to choose from; *Find others* looks for more.

**At the left** are the roof, walls, garden side, insulation, heat recovery, room height, who lives there and the size of every room.
With the garden open, it is the plot and what can be put in it.

**In words**, in the box at the top, which shows suggestions when it has the focus.
`a house for four on two floors, 120 m2, kitchen to the garden, a study` looks for plans too. `make the kitchen bigger`,
`the study 12 m2`, `open the kitchen to the living room`, `a door between the hall and the study`,
`a wider window in the kitchen`, `divide the living room`, `make the house 1 m longer`, `hip roof`, `garden to the west`,
`more insulation`, `mend it`. Questions are answered: `what does it cost?`, `how big is the kitchen?`, `what is wrong?`.
These are fixed forms (`words.js`): what fits none is refused. Beside them it takes what one wishes first (`wishes.js`): `a 3 bedroom house`,
`add a garage` (built onto a house of one storey; for others new plans are offered, and `yes` takes them), `make it bigger`,
`more light in the kitchen`, `the study 3 by 4 m`, `how many bedrooms are there?`. "It" is the room spoken of last, feet are turned
into metres, and for what a house has none of here, a cellar or a pool, it says so.

**On the plan**, in the middle. Walls are dragged across themselves, an outer one on all floors; doors and windows
along their wall; furniture within its room, close to a wall against it. A thing stops where the next step would
break a rule, and the label says which. Escape lets it go where it was. Click something for what else can be done with it: a room is named, given another use, divided or opened to the next. With the
keyboard the arrows move it by 5 cm (Shift: 25), R turns furniture, Delete takes a door, a window or furniture away.
Rooms that change are furnished anew, but not one where furniture was moved by hand and still fits.

**The garden** has a tab beside the floors. `a garden` lays a whole one; `a terrace of 20 m2 to the south, a hedge along the street`,
`an apple tree`, `a bed along the path with lavender`, `a rain garden`, `the ground falls 3 % to the south`, `the plot is 18 by 30 m`,
`take out the hedge` put and change things. Trees, beds and terraces are dragged. Under the picture in space one chooses whether it is
after 1, 5 or 20 years and in which month, for both drawings; what is to buy and what flowers when is at the right.

**Findings** stand on the plan where they are, in red, and as rows under it: where, what, the measure and what it should be.
A click on a row shows the place. *Mend* tries what may help and takes what leaves the fewest.

**In space**, at the right: from outside, opened over the floor that the plan shows, in a room (double click it on the plan) or
on a walk through all of them. Dragging turns, the wheel goes nearer. The plan shows where one stands. Below are
costs, quantities, heating and sun. The prices are rounded guesses.

Undo and Redo go through every change. The menu under the house's name opens and saves it (.json). *Print the drawings* writes
plans, elevations, sections and tables as PDF, or .dxf, .ifc, .png and .svg.

An agent drives it through `house`:

```js
await house.say('make the kitchen bigger');                  // the reply; throws what cannot be
await house.change([['moveWall', 'w5', 0.3]]);               // or a function of the Building
house.drag('w5', [0.3, 0]);                                  // as by hand: { moved, says }
house.ask('what is wrong?');
house.view('kitchen', { path: 'kitchen.png' });              // 'outside', 'plan', 'floor 1', 'open 0', 'walk 12', a room
house.view('garden', { path: 'may.png', year: 20, month: 5 });
house.sheets('house.pdf');
house.undo();
```

`house.building`, `house.faults`, `house.cost`, `house.plans` and `house.describe()` say how it stands. `change` does not stop at a rule as
dragging does; what it breaks is in its reply.

`bash scripts/validate.sh apps/house` runs the tests.
