# lib/plan

Projects, rosters, timetables, meetings, delivery rounds and packing. A problem is plain data with a
`kind`. An answer is plain data that says how good it is, why it is as it is, and which rules it breaks.

```js
import { check, solve, solveAsync, repair, draw, save, say } from '/lib/plan/index.js';

check(problem);                                   // { ok, problems, notes }: sentences
const answer = solve(problem, { time: 5 });       // seconds; or steps and seed, for the same plan each time
answer.quality.sentence;                          // 'It is within 3 % of the best possible: ...'
answer.why;                                       // sentences: what holds the end, what binds, what clashes
save('plan.pdf', problem, answer);                // .html .xlsx .ods .ics .svg .png .json
document.body.append(draw(problem, answer).element);

const a = await solveAsync(problem, { time: 20, onProgress: (s) => show(s.share, s.value), signal });
const b = repair(changed, answer, { time: 5 });   // keeps what it can; b.changed.say tells what moved
```

`solve` throws a `PlanError` with `problems` when the input is wrong; a name that nothing reads is wrong
too. A problem that no plan can satisfy is not an error: the answer breaks as few rules as were found to
be enough.

## An answer

| | |
|---|---|
| `status` | `best` (proven), `good`, `late`, `partly` (something is left out), `broken` (hard rules broken, not proven that they must be), `impossible` (proven) |
| `quality` | `value`, `bound` (nothing is under it, or null), `gap` (a share), `proven`, `sentence` |
| `why` | sentences |
| `faults` | rules broken without the plan saying so elsewhere. For projects, routes and packing every rule is held against the finished plan once more |
| `changed` | with `keep` or `repair`: what is other than was given out, and `say` |

Times are on the wall clock, `'2026-03-02'` or `'2026-03-02T08:00'`. Times of day are `'8:30'`; past
midnight goes on as `'30:00'`. Several days are a list; a pair in the list is a span, both ends included:
`off: ['2026-03-02', ['2026-03-09', '2026-03-13']]`. Weekdays are `'mon-fri'` or `'mon, wed'`.

## Projects

```js
{ kind: 'project', start: '2026-03-02', deadline: '2026-04-17',
  calendar: { days: 'mon-fri', hours: [['8:00', '12:00'], ['13:00', '17:00']], holidays: [...], extra: { '2026-03-07': [['8:00', '12:00']] } },
  resources: [{ id: 'crew', capacity: 2, rate: 400 }, { id: 'ann', skills: ['tiling'], off: [...] }],
  tasks: [{ id: 'walls', duration: '3d', needs: { crew: 2 }, cost: 500 },
          { id: 'tiles', guess: ['2d', '3d', '6d'], after: ['walls+2ed', 'pipes:SS+1d'], needs: 'tiling' }],
  risks: [{ name: 'Rot', chance: 0.2, adds: { walls: '3d' } }] }
```

`after` takes FS (the plain one), SS, FF and SF with a lag of working time (`2d`, `4h`, `-1d`) or time by
the clock (`2ed`). Tasks also have `calendar` (one of `calendars`, or `'always'`), `notBefore`, `deadline`,
`group`, `milestone`.

- `solve` orders the tasks under the resources. The bound comes from ends that cannot be reached. With few
  tasks every order is looked through.
- `chances(problem, answer)` runs the plan with the guesses and risks: `p50`, `p80`, `onTime`, `drives`.
- `slip(problem, answer, 'tiles', '3d')`: what moves when one task takes longer.
- `progress(problem, answer, { now, done: { walls: { started, finished, done, left, cost } } })`: earned value
  against the plan given out, and a forecast.
- `gantt`, `chanceFigure` and `valueFigure` draw them.

A resource is held for as long as its task lasts, nights included. A task is not interrupted by a person's
day off: it waits, or another does it.

## Rosters

```js
{ kind: 'roster', start: '2026-03-02', days: 28,
  shifts: [{ id: 'early', from: '7:00', to: '15:00', hours: 7.5 }, { id: 'night', from: '22:00', to: '7:30' }],
  needs: [{ shift: 'early', days: 'mon-fri', count: 3, most: 5 }, { shift: 'night', count: 1, skill: 'lead' }, { from: '10:00', to: '14:00', count: 4 }],
  rules: { rest: 11, inRow: 6, hoursInWeek: 48, weekends: 3, nightsInRow: 4, freeAfterNights: 1 },
  people: [{ id: 'ada', skills: 'lead', hours: 36, shifts: ['early'], off: [...], fixed: { '2026-03-04': 'early' }, before: ['night'],
             wishes: [{ on: '2026-03-08', want: 'off', weight: 2 }], rules: { nightsInRow: 2 } }] }
```

`rules`, needs, days off and `fixed` are hard; null turns a rule off. Without `rules` there are 11 h of rest, 6 days
in a row, 48 h a week and 4 nights in a row. Hours of the contract (a week, `within` 4 h), wishes, fair shares of
weekends and nights, and single days are soft; `weights` changes what each costs.

When the hard rules cannot all hold, `clash` has rules that contradict each other, none of which can be left out
of the contradiction, and `options` to give up. The proof is by linear programming: a clash that shows only in
whole people is not found, and the answer then says that it is not proven. `fairness` and the picture show how
hours, weekends and nights are shared (hours by the contracts, or evenly where nobody has one). `bound: true` works out a bound for a large roster too.

## Timetables and meetings

```js
{ kind: 'timetable', days: ['mon', 'tue'], periods: 6, times: [['8:00', '8:45'], ...], start: '2026-02-02',
  classes: [{ id: '5a', size: 26, room: 'R1' }], teachers: [{ id: 'Abel', off: ['fri', 'mon:1-2'], most: 6 }],
  rooms: [{ id: 'R1', kind: 'plain', seats: 30 }],
  lessons: [{ subject: 'Maths', class: '5a', teacher: 'Abel', count: 4, length: 1, room: 'lab', fixed: ['mon:3'] }] }
{ kind: 'meetings', from: '2026-03-02', days: 5, step: 30, zone: 'Europe/Oslo',
  people: [{ id: 'ann', zone: 'America/New_York', hours: [['9:00', '17:00']], likes: [['10:00', '16:00']], busy: [['2026-03-02T09:00', '2026-03-02T10:00']] }],
  meetings: [{ id: 'review', minutes: 60, people: ['ann'], guests: ['bo'], after: 'prep' }] }
```

A lesson without a `room` is in its class's own, or one of the same kind. A timetable has no bound: the answer is
proven the best only when nothing that is asked for is missing. `timetablePicture(answer, { of: 'Abel' })` is one
week. Meetings are found by branch and bound; each person's times and `busy` are on their own clock.

## Routes and tours

```js
{ kind: 'routes', depot: { at: [5.07, 52.11] }, speed: 30, date: '2026-03-02',      // or depots: [...]
  vehicles: [{ id: 'van', depot: 'depot', capacity: { crates: 40, kg: 800 }, from: '7:30', to: '16:30', most: 480, skills: 'lift' }],
  stops: [{ id: 's1', at: [5.1, 52.09], load: { crates: 3, kg: 40 }, service: 10, window: ['9:00', '12:00'], skills: 'lift', worth: 1 }] }
{ kind: 'tour', stops: [{ id: 'a', at: [5.1, 52.09] }], end: 'first' }                // or 'last', 'any'
```

Times of travel come from `matrix` (seconds, the depots first), from `{ network }` as an option, or from straight
lines at `speed`; `assumed` says which. Rounds are joined by their savings, then improved by large neighbourhood
search. `vehicleCost` (10 minutes) is what using one more vehicle weighs. Windows and shifts are not in the bound.
A repair takes `now: '11:30'` (what has begun stays) and `stay` (what changing vehicles costs, in minutes).
A tour is lib/journey's `bestOrder`: exact up to 12 stops, with a bound beyond; it tells no progress.

## Packing

```js
{ kind: 'packing', bins: [{ id: 'pallet', size: [1200, 800, 1500], count: 4, weight: 700, cost: 1 }],
  items: [{ id: 'box', size: [400, 300, 250], count: 24, weight: 9, turn: 'flat', fragile: false, stop: 2 }] }
```

Sizes are across, along to the door, and up; with two numbers it is cutting sheets, without a width for the saw.
`turn` is `none`, `flat` (the plain one) or `any`. In 3D a share of `support` (0.75) of each item's base is held,
nothing stands on what is `fragile`, and what goes out at an earlier `stop` is neither behind nor under what goes
out later. Items of a bin are in the order to load them. The weight on a single item is not looked at.

## Files, examples, tests

`solve.js` is all that the Worker loads; `output.js` has the pictures, tables, report, workbook and calendar;
`clash.js` finds rules that contradict each other. `examples/` has a kitchen, a clinic's four weeks, a school of
twelve classes and forty deliveries; `run(folder, { time })` of `examples/run.js` writes everything of all four.
`tests/` holds small cases against every possibility, and burma14 of TSPLIB.
