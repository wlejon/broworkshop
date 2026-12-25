# Robot

Robot arms and a cart of `lib/robot`: give one a task, see it done and whether it can. Run it with `bro apps/robot`.

**The robot** is chosen in the list: a six-axis arm, a SCARA arm, the PUMA 560, two arms at one table, or a cart with a range finder. *Open…* in the menu at the top left takes an
arm from a URDF (its meshes are not read), or a house saved by `apps/house` as a floor for the cart. An arm stands on a table with
a pallet and three boxes. The six-axis and the SCARA arm's numbers are plausible ones, not a maker's.

**Tasks** are the buttons over the view: *Stack the boxes*, *Go home*, *Map the floor*. A box that is clicked, or its ⋯ at the right, can be
gone to, put on another thing or removed; *+ Add* puts a box, a wall or a post on the table. *Hand* takes the arm's hand to a place, in
centimetres from the arm's foot, with a load and within a time if wanted. A mapped floor has a button for each room.

**In words**, in the box at the top, the same and a little more: `stack the three boxes on the pallet`, `put box 1 at 30, 0 cm`,
`go to 40, 20, 30 cm with 3 kg in 1 s`, `down 5 cm`, `turn joint 1 to 40 degrees`, `a box of 2 kg at 30, 0 cm`, `the boxes weigh 4 kg`;
a cart: `map this floor`, `go to the bunk room`, `drive to 1.2, 4`, `the cart is 60 cm wide`. `can it reach 90, 30, 40 cm?`
shows it and changes nothing. A thing is meant by its name or its colour (`put the red box on the green one`), `add a box` finds a free place on the
table, and `move left a bit` is 5 cm. `pick up the red box` keeps it in the hand, and what the hand then does carries it along, until
`put it on the table`, `put it next to box 1` or `let go`; "it" is what was named or handled last. `move box 2 10 cm to the left`, `swap box 1 and box 2`,
`turn box 1 45 degrees`, `build a tower`, `clear the pallet` and `wave` are taken as well, and inches and pounds. What was taken for granted is said. Questions (`asks.js`): `where is box 2?`, `can it lift 10 kg?`, `how far can it reach?`, `how long does it take?`,
`what stops it?`. These are fixed forms (`words.js`); what fits none is refused, with what it can do instead. Places are counted from the arm's foot: x forward, y to the left, z up; without a unit they are metres, or centimetres where
metres would be off any table.

**Two arms** face each other over a pallet and six boxes, share out the boxes and work at the same time: `stack the boxes in two piles` (one to
three), `stack boxes 1, 2 and 4 in one pile`, `put the boxes back`. Both begin and end at home; an arm waits there while the other is in its way.
The strips show each arm's fastest and hardest pressed joint, and how far the arms are apart. They have no sliders and no ring; boxes can be dragged.

**By hand.** The ring at the tip drags the hand, which keeps its turn where it can; the arrow keys, Page up and Page down move it by
1 cm (Shift: 5). The sliders turn the joints. Both stop before anything touches, and the line at the bottom says what was in the way.
Boxes and the cart are dragged with the left button. Elsewhere dragging turns the view, the middle button shifts it, the wheel
goes nearer.

**The motion** is played under the robot; *Graphs* adds three strips: the speed and the torque of each joint in percent of what it may, and how near the
arm comes to anything. Red lines are the limits; the colours are those beside the sliders. Pressing in a strip goes to that time.
For a cart the strips are its speed, how far off it takes itself to be, and the room about it. A box is taken from above, by a hand
that holds whatever it stands over; how it is gripped is not reckoned. Where the drives do not bear a motion it is made slower, down to a quarter.
A task given while a motion still plays begins at that motion's end, and one given after *Stop* where the arm was halted, unless it was carrying something. A motion that breaks only a limit of time or torque is shown, and the arm stays where it was.

The dark lines on a cart's floor are what is there; the walls that stand up are what it has mapped. It is told the names of the
rooms, not where walls or furniture are; the doors to the outside are shut. On a floor it has mapped it holds its scans against the map
to know its place. After a knock it stops, backs off and looks for its place; if it loses it, that is said in red, and the map is
not kept. A map that only ran out of time is kept as far as it goes.

*Save* keeps the scene (.robot, `scene.js`): the robot, what stands there, or the cart, its floor and its map; the last one is there again the next time.
*Export* writes the motion as a table (.csv), the arm (.urdf), a picture (.png), or the motion as a programme for a robot's own controller:
a URScript (.script, six turning joints), or the goals of ROS 2's `FollowJointTrajectory` and `GripperCommand` (.yaml; .json through `robot.save`). It is read
back at once and held against the motion and the joints' limits; what comes of that stands over the view. A motion that something stops is
not written, nor one that begins or ends with something in the hand. None of it has run on a real robot: the hand's output, its widths and the names of the actions are to be set to yours, and
the joints are those of the arm shown. Of two arms each gets a programme: `pair.script` gives `pair-left.script` and `pair-right.script`, replacing
files of those names. The two have to begin at one moment and may drift apart by half a second at most, which nothing in them checks: the URScripts wait at
their beginning for digital input 0, the ROS 2 goals are to be sent together. Undo and Redo go through every change.

An agent drives it through `robot`:

```js
await robot.say('stack the three boxes on the pallet');   // the reply; throws what is not understood or cannot be begun
robot.last;                                               // { ok, text, stops, margin: { what, left }, most, nearest }
robot.at(3.2);                                            // the motion at a time: joints, what is held, speed, torque, room
robot.can({ to: [0.4, 0.2, 0.3], hold: 2 }).text;         // lib/robot's can() among what stands there; moves nothing
robot.joints([0, 0.2, 0, 0, 1.4, 0]);  robot.hand([0.45, 0.1, 0.3]);     // by hand: { q, stops }
robot.view('arm.png', { target: [0.3, 0, 0.2], far: 1.5 });
robot.save('stacking.script');  robot.readBack('stacking.script').text;  robot.program().ros('yaml');     // for a real controller
robot.choose('cart');  robot.floor('bungalow');  robot.open('arm.urdf');  robot.save('motion.csv');  robot.undo();
```

`robot.state`, `robot.take`, `robot.things()`, `robot.ask(question)` and `robot.describe()` say how it stands; `robot.things(list)` sets
what is there, as data (`cell.js`).

With two arms `robot.program()` gives a list of two, `robot.save('pair.json')` both paths, and `robot.readBack('pair.json')` reads both.

Tasks are worked out in a Worker (`worker.js`, `work.js`, for two arms `pair.js`); `take.js` plays them. `bash scripts/validate.sh apps/robot` runs the tests.
