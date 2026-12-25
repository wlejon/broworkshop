# lib/robot

Arms and carts: where they reach, what forces it takes, how they move without hitting anything, how they know
where they are, and whether they can do what is asked.

```js
import { boxAt, can, down, Room, sixAxis } from '/lib/robot/index.js';

const arm = sixAxis({ gripper: 0.1 }), room = new Room(arm, [boxAt([0.5, 0, 0.15], [0.2, 0.4, 0.3], 0, 'crate')]);
const r = can(room, { to: down([0.45, 0.35, 0.1]), hold: 2, within: 2 });
console.log(r.text);       // yes or no, what each condition leaves over, and what stops it
r.motion.at(0.5).q;        // the motion it would make
```

Metres, radians, seconds, kilograms, newtons; z is up. A pose is twelve numbers, the rows of a turn and then a place:
`pose(at, rpy(...))`, or `down([x, y, z], angle)` for a tool that points at the floor. Results have a `text` in
sentences, most a `figure()`.

## Arms

```js
const arm = fromDH([{ d: 0.4, a: 0.05, alpha: -90, low: -170, high: 170 }, ...], { degrees: true });   // `modified: true` for Craig's form
const arm = fromURDF(fs.readFileSync('arm.urdf', 'utf8'), { tip: 'tool0' });                             // toURDF(arm) writes one
arm.fk(q);  arm.jacobian(q);  arm.singular(q).text;
arm.ik(target, { near: q }).solutions;       // [{ q, left, limit, error }], the nearest first
reach(arm).figure();  turns(arm, place).share;
```

- `new Arm({ joints })` takes them joint by joint: pose, axis, limits of place, speed, acceleration, jerk and torque, and the link that
  moves with it (mass, centre, inertia, shapes). `arm.holding({ mass, half })` is the arm with something in its tool.
- Six turning joints whose last three axes meet are solved in closed form unless the first three are all parallel:
  every way of standing there, usually up to eight. `outside` lists those that a limit forbids. Every other arm, and `only: 'place'` or `'spin'`, goes by damped
  steps from many starts, which finds ways and does not prove that there are no others.
- `sixAxis()`, `puma560()` and `planar([l1, l2])` are ready made. The six-axis arm's numbers are plausible ones, not a maker's.

## Forces

`inverseDynamics(arm, q, qd, qdd)`, `gravityTorque`, `massMatrix`, `forward`, and `bodyOf(arm, torque)` for lib/model's `ode`.
`drives(arm, motion, { rest })` gives each joint's and motor's peak, lasting torque, speed, current and heat, and what share of the
bounds that is. A motor's warmth is one time constant's.

## Motions

| | |
|---|---|
| `moveJoints(arm, q0, q1)` | straight for the joints |
| `moveThrough(arm, points, { corner })` | through all, or past rounded corners |
| `moveStraight(arm, q0, pose, { toolSpeed })` | straight for the tool |
| `plan(room, q0, goal)` | round what is in the way: `{ ok, motion, least, why, text }` |
| `takeTurns(room, a, b)` | two arms with a motion each: who waits, and how long |
| `share(arms, things, boxes, goals)` | two arms that share out boxes and carry them at one time without meeting |
| `borne(arm, motion)` | the motion as slow as the drives need it |

`speed`, `acceleration`, `jerk` (numbers or one a joint) stand in for the joints' own limits, `share` scales them, `torque: true` keeps to the
joints' torque as well. The path is timed by reachability analysis (`topp`), then its progress is averaged over a window that bounds
the jerk: for joints in a straight line that is the time-optimal motion, on bent paths near it. `motion.text` says which limit holds it back.

A `Room` is one arm or several with things: `boxAt`, `rodAt`, `meshOf`. `clearance(q)` says how near what is to what; `between(a, b)` and
`along(motion)` step no further than the clearance allows, so that nothing thin is missed. Between two boxes, or a box and a mesh,
the distance is a lower bound. A mesh is a skin without an inside. A URDF's cylinders are taken with round ends.

## For a robot's own controller

```js
const p = programOf(arm, [{ motion }, { grip: 'close', width: 0.1 }, { motion: next }], { name: 'stacking' });
p.urscript();  p.ros('json');  p.ros('yaml');       // as text
readProgram(text).compare(p).text;  p.check().text;
```

The points carry place, speed and acceleration, and stand close enough that also between them no joint passes its speed, its acceleration
(by more than 1 %) or its range. The URScript works that out in the controller's own time steps and follows it with `servoj`; for ROS 2 each step is
one goal for `FollowJointTrajectory` or `GripperCommand`. `readProgram` reads what was written here, not other scripts. None of it was
tried on a real controller. A step `{ wait, q }` holds the arm still, and `urscript({ start: 0 })` waits at its beginning for a digital input.

For two arms `share(...).steps` has the steps of each, their waiting included. The arms keep apart only while the two programmes run in time with
each other; `share(..., { late: 0.5 })` plans so that either may be up to half a second behind.

## Carts

| File | What |
|---|---|
| `plane.js` | places `[x, y, heading]`, `then`, `undo`; `Odometry` from two wheels, with how unsure it gets |
| `locate.js` | `PoseFilter` (extended Kalman, marks known or learnt), `ParticleFilter` on a map |
| `gridmap.js` | `GridMap`: scans to open and taken squares, beams, distances, shortest ways, edges of the unknown |
| `slam.js` | `matchScan`, `PoseGraph` on lib/model's sparse Cholesky, `Slam` |
| `follow.js` | `purePursuit`, `avoid` (dynamic window), `Follower` |
| `cart.js` | `Cart`: a simulated one, its wheels held by lib/signal's `Pid`; `explore(cart)` maps a floor, backs off after a knock, and says `lost` when its scans no longer fit |

## can(robot, task)

For an arm or a room with one: `to` (a pose, place, joints, or a list), `from`, `hold`, `push`, `within`, `rest`, `straight`, `only`. For a
cart: `to`, `from`, `map`, `within`, `clear`, and `slope` with `mass` and `force`. It gives `ok`, `text`, `stops` (the first condition
that fails), `margin` (what the tightest leaves), `checks` (each condition), for arms `motion` and `most` (the kilograms it
could carry on that motion). A search for a way that gives up is told as that, not as proof that there is none.

## Shown

`show.js` puts them into a `bro.scene`: `ArmModel(scene, arm).set(q)`, `CartModel`, `showBox`, `showGrid`, `showTable`, `cameraOn`,
and `studio`: daylight and an even floor out to the horizon, `TABLE` metres under a table's top.

`examples/stacker.js` stacks boxes with a six-axis arm; `examples/pair.js` has two of them build two piles; `examples/mapper.js` sets a cart down in lib/building's cabin, whose rooms
it maps. `examples/make.js` prints what both say and writes their pictures. Tests: `tests/`.
