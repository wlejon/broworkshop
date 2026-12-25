# lib/journey: planning journeys

```js
import { bestOrder, journeys, readTimetable, walkProfile } from '/lib/journey/index.js';

const roads = bro.geo.network('town.osm.pbf', { by: 'car' });
const day = bestOrder([home, { at: shop, window: ['9:00', '12:00'], service: 600 }, school], { network: roads, depart: '8:30' });
day.order; day.finish; day.exact; day.bound; day.assumed;

const tt = readTimetable('gtfs.zip');
const { journeys: list } = journeys(tt, { from: home, to: office, date: '2026-03-02', depart: '8:00' });
```

Every answer has `assumed`: sentences saying what it takes for granted, and how far it is proven. Show them.
Times are seconds after midnight; wherever one is taken, `'8:30'` is too, and `'25:10'` is the next day. `clock()` and `span()` say them.
Places are `[lon, lat]`. Nothing here uses the network.

| Call | What |
|------|------|
| `bestOrder(stops, { network, matrix, speed, end, depart, effort, seed })` | the order done soonest, with stays and opening hours. `end`: back at the `'first'`, at the `'last'`, or `'any'` |
| `rounds(jobs, { depot, vehicles, network, ... })` | jobs shared out among vehicles with a `capacity`, hours (`from`, `to`) and a longest round (`most`); `left` says why a job is not done |
| `readTimetable(pathOrBytes)` | a GTFS zip; `isTimetable()` tells one from other zips |
| `journeys(tt, { from, to, date, depart, window, rides, change, reach, network })` | by timetable: those for which none leaves later, arrives sooner and has fewer rides |
| `reachable(tt, { from, date, depart, minutes })` | the stops reached, and areas with `minutes` |
| `walkProfile(way, heights, { speed })` | heights along a way, climbs, and the time by slope, there and back |

## How sure an answer is

- **Orders**: with up to 12 stops between the start and a fixed end, every order is counted by dynamic programming: `exact` is
  true and none is done sooner. With more, the order is searched for (runs moved and turned round, then shaken), and
  `bound` is a time no order beats: the better of an assignment and of Held and Karp's trees, with the stays, and the latest
  opening. `gap` is how far above it the answer is. Long waits for windows make the bound weak, not the answer.
- When no order is in time, `possible` is false and the least late one that was found is given, with `late` for each stop.
- The first stop's window holds for leaving, and for being back.
- **Rounds** are searched for by `bro.geo.plan`, then walked through again and held against each rule: `faults` is empty when
  they are sound. `bound` is travel no plan does with less than; hours and shifts are not in it. It is null when jobs are left.
- **Journeys** are exact for the timetable (RAPTOR), within the rides, walks and changes that are allowed.

## Timetables

Read: `agency stops routes trips stop_times calendar calendar_dates frequencies transfers` (also changes a
station's rule forbids), times past midnight, stops where one cannot get on or off. Not read: fares, shapes, pathways, in-seat transfers, and transfer rules for
single trips or routes. Times left open are filled in by distance, and `assumed` says how many.

Changes at a stop take `change` seconds where `transfers.txt` does not say; between stops up to `between` metres apart one walks.
With a `network` on foot, the walks to the first stop and from the last follow it; other walks are straight lines and 30% more.

| File | What |
|------|------|
| `common.js` | times of day, distances, times between places |
| `order.js`, `rounds.js`, `bounds.js` | orders, vehicles, and what none can beat |
| `gtfs.js` | the zip, as patterns of trips that do not overtake each other |
| `transit.js` | RAPTOR, for a span of departures and for all stops |
| `profile.js` | walks over heights |

Tests: `bash scripts/validate.sh --tests 'lib/journey/tests/test_*.js'`. The app is `apps/maps`, its Journey tool.
