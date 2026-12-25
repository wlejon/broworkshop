# House

Houses of `lib/building` that one designs in words, changes by hand and walks through. Run it with `bro apps/house`.

**In words**, at the left. `a house for four on two floors, 120 m2, kitchen to the garden, a study` looks for three
plans, to choose from by their pictures; `another plan` looks for others. Then `make the kitchen bigger`,
`the study 12 m2`, `open the kitchen to the living room`, `a door between the hall and the study`,
`a wider window in the kitchen`, `divide the living room`, `make the house 1 m longer`, `hip roof`, `garden to the west`,
`more insulation`, `mend it`. Questions are answered: `what does it cost?`, `how big is the kitchen?`, `what is wrong?`.
These are fixed forms (`words.js`): what fits none is refused, with examples.

**On the plan**, in the middle. Walls are dragged across themselves, an outer one on all floors; doors and windows
along their wall; furniture within its room, close to a wall against it. A thing stops where the next step would
break a rule, and the label says which. Escape lets it go where it was. Click something for what else can be done with it; with the
keyboard the arrows move it by 5 cm (Shift: 25), R turns furniture, Delete takes a door, a window or furniture away.
Rooms that change are furnished anew, but not one where furniture was moved by hand and still fits.

**The garden** has a tab beside the floors. `a garden` lays a whole one; `a terrace of 20 m2 to the south, a hedge along the street`,
`an apple tree`, `a bed along the path with lavender`, `a rain garden`, `the ground falls 3 % to the south`, `the plot is 18 by 30 m`,
`take out the hedge` put and change things. Trees, beds and terraces are dragged. Under the picture in space one chooses whether it is
after 1, 5 or 20 years and in which month, for both drawings; what is to buy and what flowers when is at the right.

**Findings** stand on the plan where they are, in red; those of the whole house above it. *Mend it* tries what may help
and takes what leaves the fewest.

**In space**, at the right: from outside, opened over the floor that the plan shows, in a room (double click it on the plan) or
on a walk through all of them. Dragging turns, the wheel goes nearer. The plan shows where one stands. Below are
costs, quantities, heating and sun. The prices are rounded guesses.

Undo and Redo go through every change. *Sheets as PDF* writes plans, elevations, sections and tables; *Save as* also the house
itself (.json, to be opened again), .dxf, .svg, .png and .ifc.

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
