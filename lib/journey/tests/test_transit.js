// Timetables and walks: small ones worked out by hand, larger ones against a plain
// search through every trip.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { crow, dayOf, isTimetable, journeys, reachable, readTimetable, timeOf, walkingSpeed, walkProfile } from '/lib/journey/index.js';
import { dice } from '/lib/journey/common.js';

const MONDAY = '2026-03-02', SUNDAY = '2026-03-01', DEG = 111195;  // metres to a degree
const hms = (s) => [s / 3600, s / 60 % 60, s % 60].map((v) => String(Math.floor(v)).padStart(2, '0')).join(':');
// Stops lie on the equator, metres along it.
const pack = ({ stops, routes, trips, times, ...more }) => bro.zip.pack({
    'agency.txt': 'agency_name,agency_url,agency_timezone\nTest,https://example.org,Europe/Oslo\n',
    'stops.txt': `stop_id,stop_name,stop_lat,stop_lon\n${Object.entries(stops).map(([id, x]) => `${id},"Stop, ${id}",0,${x / DEG}`).join('\n')}\n`,
    'routes.txt': `route_id,route_short_name,route_long_name,route_type\n${routes.map((r) => `${r},${r},,3`).join('\n')}\n`,
    'calendar.txt': 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nW,1,1,1,1,1,0,0,20260101,20261231\nS,0,0,0,0,0,1,1,20260101,20261231\n',
    'trips.txt': `route_id,service_id,trip_id,trip_headsign\n${trips.map((t) => t.join()).join('\n')}\n`,
    'stop_times.txt': `trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type,drop_off_type\r\n${times.map((t) => t.join()).join('\r\n')}`,
    ...more,
});
// A to B to C by line 1; C to D by line 2; a slow line 3 all the way; E is 200 m from C.
const small = (more) => pack({
    stops: { A: 0, B: 10000, C: 20000, D: 40000, E: 20200, F: 60000 }, routes: ['1', '2', '3', '4'],
    trips: [['1', 'W', 'a1', 'C'], ['1', 'W', 'a2', 'C'], ['2', 'W', 'b1', 'D'], ['2', 'W', 'b2', 'D'], ['3', 'W', 'c1', 'D'], ['4', 'W', 'd1', 'F'], ['1', 'S', 's1', 'C'], ['4', 'W', 'n1', 'F']],
    times: [
        ['a1', '8:00:00', '8:00:00', 'A', 1], ['a1', '8:10:00', '8:11:00', 'B', 2], ['a1', '8:20:00', '8:20:00', 'C', 3],
        ['a2', '8:30:00', '8:30:00', 'A', 1], ['a2', '8:40:00', '8:41:00', 'B', 2], ['a2', '8:50:00', '8:50:00', 'C', 3],
        ['b1', '8:20:30', '8:20:30', 'C', 1], ['b1', '8:45:00', '8:45:00', 'D', 2],
        ['b2', '8:55:00', '8:55:00', 'C', 1], ['b2', '9:20:00', '9:20:00', 'D', 2],
        ['c1', '8:05:00', '8:05:00', 'A', 1], ['c1', '9:40:00', '9:40:00', 'D', 2],
        ['d1', '9:05:00', '9:05:00', 'E', 1], ['d1', '9:30:00', '9:30:00', 'F', 2],
        ['s1', '10:00:00', '10:00:00', 'A', 1], ['s1', '10:20:00', '10:20:00', 'C', 2],
        ['n1', '24:10:00', '24:10:00', 'E', 1], ['n1', '24:40:00', '24:40:00', 'F', 2],
    ],
    ...more,
});
const brief = (list) => list.map((j) => [hms(j.depart).slice(0, 5), hms(j.arrive).slice(0, 5), j.legs.map((l) => (l.kind === 'walk' ? '~' : l.line)).join('')]);

test('what is read', () => {
    const tt = readTimetable(small());
    eq([tt.name, tt.zone, tt.first, tt.last, tt.stops.length], ['Test', 'Europe/Oslo', '2026-01-01', '2026-12-31', 6]);
    eq(tt.stops[0].name, 'Stop, A');
    eq([tt.tripsOn(MONDAY), tt.tripsOn(SUNDAY), tt.tripsOn('2027-03-01')], [7, 1, 0]);
    eq(tt.layer().length, 6);
    check(isTimetable(small()) && !isTimetable(bro.zip.pack({ 'a.shp': 'x' })), 'told from other zips');
    throws(() => readTimetable(bro.zip.pack({ 'a.txt': 'x' })), /not a GTFS timetable/);
    eq(new Date(dayOf(MONDAY) * 864e5).getUTCDay(), 1);
});

test('journeys by hand', () => {
    const tt = readTimetable(small()), go = (o) => brief(journeys(tt, { from: 'A', to: 'D', date: MONDAY, depart: '7:50', ...o }).journeys);
    // A minute to change misses b1 by half of one, so both trains of line 1 meet b2.
    eq(go(), [['08:05', '09:40', '3'], ['08:30', '09:20', '12']]);
    eq(go({ change: 30 }), [['08:00', '08:45', '12'], ['08:05', '09:40', '3'], ['08:30', '09:20', '12']]);
    eq(go({ rides: 1 }), [['08:05', '09:40', '3']]);
    eq(go({ window: 600, depart: '8:01' }), [['08:05', '09:40', '3'], ['08:30', '09:20', '12']]);
    eq(go({ depart: '9:00' }), [['32:05', '33:40', '3'], ['32:30', '33:20', '12']], 'the next morning, when that is the next');
    eq(go({ date: SUNDAY, to: 'C', depart: '9:50' }), [['10:00', '10:20', '1']]);
    eq(go({ date: '2027-05-01' }), []);
});

test('a walk between stops, and past midnight', () => {
    const tt = readTimetable(small()), go = (o) => journeys(tt, { from: 'A', to: 'F', date: MONDAY, depart: '8:00', ...o });
    const [j] = go().journeys;
    eq(brief([j]), [['08:30', '09:30', '1~4']]);
    near(j.legs[1].metres, 260, 2, 'and 30% more');
    eq(brief(go({ between: 100 }).journeys), []);
    eq(brief(go({ from: 'E', depart: '23:50' }).journeys), [['24:10', '24:40', '4']]);
    eq(brief(go({ from: 'E', date: '2026-03-03', depart: '0:05' }).journeys), [['00:10', '00:40', '4']], 'the night of the day before');
});

test('places beside the stops', () => {
    const tt = readTimetable(small()), { journeys: [j], direct } = journeys(tt, { from: [-500 / DEG, 0], to: [20000 / DEG, 100 / DEG], date: MONDAY, depart: '7:30' });
    const walk = 500 * 1.3 / (4.5 / 3.6);
    near(j.depart, timeOf('8:00') - walk, 1);
    near(j.arrive, timeOf('8:20') + 104, 1);
    eq([j.legs.map((l) => l.kind), direct], [['walk', 'ride', 'walk'], null]);
    const none = journeys(tt, { from: [1, 1], to: 'A', date: MONDAY });
    eq(none.journeys, []);
    check(/No stop is within 1000 m of the start/.test(none.assumed[0]), none.assumed[0]);
});

test('single dates, lines by how often, and rules for changes', () => {
    const tt = readTimetable(small({
        'calendar_dates.txt': 'service_id,date,exception_type\nW,20260302,2\nS,20260302,1\n',
        'frequencies.txt': 'trip_id,start_time,end_time,headway_secs\ns1,10:00:00,11:00:00,1200\n',
    }));
    const day = (o) => journeys(tt, { from: 'A', to: 'C', date: MONDAY, depart: '9:55', window: 7200, ...o });
    eq(brief(day().journeys), [['10:00', '10:20', '1'], ['10:20', '10:40', '1'], ['10:40', '11:00', '1']]);
    check(day().assumed.some((s) => /how often/.test(s)), 'said');
    const rules = (row) => brief(journeys(readTimetable(small({ 'transfers.txt': `from_stop_id,to_stop_id,transfer_type,min_transfer_time\n${row}\n` })), { from: 'A', to: 'D', date: MONDAY, depart: '7:50' }).journeys).map((j) => j[2] + j[0]);
    eq(rules('C,C,2,20'), ['1208:00', '308:05', '1208:30']);
    eq(rules('C,C,3,'), ['308:05'], 'no change there');
});

test('times left open, and where one may not get on', () => {
    const tt = readTimetable(pack({ stops: { A: 0, B: 5000, C: 20000 }, routes: ['1'], trips: [['1', 'W', 't', 'C']], times: [['t', '8:00:00', '8:00:00', 'A', 1], ['t', '', '', 'B', 5, 1, 0], ['t', '8:20:00', '8:20:00', 'C', 9]] }));
    const go = (from, to) => brief(journeys(tt, { from, to, date: MONDAY, depart: '7:59' }).journeys);
    eq([go('A', 'B'), go('B', 'C')], [[['08:00', '08:05', '1']], []]);
    check(tt.assumed.some((s) => /1 times .* by distance/.test(s)), tt.assumed.join(' '));
});

// ---- against a plain search --------------------------------------------------------------

// Trips at random, some overtaking others.
function maze(seed) {
    const roll = dice(seed), stops = {}, trips = [], times = [], routes = [];
    for (let i = 0; i < 14; i++) stops[`s${i}`] = i * 3000 + (i % 3 ? 0 : 2700);
    for (let r = 0; r < 9; r++) {
        routes.push(`r${r}`);
        const calls = Object.keys(stops).filter(() => roll() < 0.4).sort(() => roll() - 0.5);
        if (calls.length < 2) continue;
        for (let k = 0; k < 7; k++) {
            const id = `t${r}_${k}`;
            let t = 7 * 3600 + Math.floor(roll() * 180) * 60;
            trips.push([`r${r}`, 'W', id, '']);
            calls.forEach((s, i) => {
                const leave = t + (roll() < 0.3 ? 60 : 0);
                times.push([id, hms(t), hms(leave), s, i]);
                t = leave + 120 + Math.floor(roll() * 15) * 60;
            });
        }
    }
    return { stops, routes, trips, times };
}
// The soonest one is at every stop by up to so many rides, by going through all trips again and again.
function plain({ stops, times }, from, depart, rides, change = 60) {
    const ids = Object.keys(stops), trips = new Map();
    for (const [id, a, d, s] of times) trips.set(id, [...(trips.get(id) || []), [s, timeOf(a), timeOf(d)]]);
    let ready = new Map([[from, depart]]);
    const at = new Map([[from, depart]]);
    for (let k = 0; k < rides; k++) {
        const brought = new Map(), next = new Map(ready);
        for (const calls of trips.values()) {
            let on = false;
            for (const [s, a, d] of calls) {
                if (on && a < (brought.has(s) ? brought.get(s) : Infinity)) brought.set(s, a);
                if (ready.get(s) <= d) on = true;
            }
        }
        for (const [s, t] of brought) {
            if (!(at.get(s) <= t)) at.set(s, t);
            for (const o of ids) {
                const metres = Math.abs(stops[s] - stops[o]);
                if (metres > 400) continue;
                const there = t + (o === s ? change : Math.max(change, metres * 1.3 / 1.25));
                if (!(next.get(o) <= there)) next.set(o, there);
            }
        }
        ready = next;
    }
    return at;
}

test('the soonest arrival at every stop, as by trying all', () => {
    let compared = 0;
    for (let seed = 1; seed <= 12; seed++) {
        const m = maze(seed), tt = readTimetable(pack(m)), first = Object.keys(m.stops).find((s) => m.times.some((t) => t[3] === s));
        for (const rides of [1, 2, 4]) {
            const want = plain(m, first, timeOf('8:00'), rides), got = reachable(tt, { from: first, date: MONDAY, depart: '8:00', minutes: [600], rides });
            const times = new Map(got.stops.map((s) => [tt.stops[s.stop].id, s.arrive]));
            eq(times.size, want.size, `maze ${seed}, ${rides} rides`);
            for (const [s, t] of want) near(times.get(s), t, 0.5, `maze ${seed}, ${rides} rides, ${s}`);
            compared += want.size;
        }
    }
    check(compared > 100, `${compared} arrivals`);
});

test('journeys of a span of time, as leaving at each minute', () => {
    let found = 0;
    for (let seed = 1; seed <= 6; seed++) {
        const m = maze(seed + 30), tt = readTimetable(pack(m)), used = Object.keys(m.stops).filter((s) => m.times.some((t) => t[3] === s)), from = used[0];
        const to = used.find((s) => m.stops[s] - m.stops[from] > 5000), end = plain(m, from, 10 * 3600, 4).get(to);  // too far to be walked
        const { journeys: list } = journeys(tt, { from, to, date: MONDAY, depart: '7:00', window: 3 * 3600, rides: 4 });
        for (const j of list) {
            found++;
            // Each is a way that is there: legs follow each other in time and place.
            j.legs.forEach((l, i) => { if (i) check(l.depart >= j.legs[i - 1].arrive - 0.5, `maze ${seed}: leg ${i} leaves too soon`); });
            eq([j.legs[0].from.name, j.legs[j.legs.length - 1].to.name], [`Stop, ${from}`, `Stop, ${to}`]);
        }
        for (let t = 7 * 3600; t <= 10 * 3600; t += 600) {
            const want = plain(m, from, t, 4).get(to), got = Math.min(...list.filter((j) => j.depart >= t).map((j) => j.arrive));
            // What does as well leaving after the span need not be told.
            if (want !== undefined && want !== end) near(got, want, 0.5, `maze ${seed} at ${hms(t)}`);
        }
    }
    check(found > 5, `${found} journeys`);
});

test('areas that are reached', () => {
    const tt = readTimetable(small()), a = reachable(tt, { from: [0, 0], date: MONDAY, depart: '7:58', minutes: [15, 30] });
    eq(a.stops.map((s) => s.name.slice(-1)), ['A', 'B', 'C']);
    eq([a.layer.length, Array.from(a.layer.column('minutes'))], [2, [15, 30]]);
    const inside = (x) => Array.from(bro.geo.at(a.layer, [x / DEG, 0]));
    eq([inside(0), inside(10100), inside(20200), inside(15000)], [[0, 1], [0, 1], [1], []]);
});

// ---- walks ------------------------------------------------------------------------------------

test('a walk over a hill', () => {
    // 100 m up in 1 km and down again, along the equator.
    const width = 201, bounds = [0, -0.001, 2000 / DEG, 0.001], values = new Float32Array(width * 3).map((_, i) => 100 - Math.abs((i % width) + 0.5 - width / 2));
    const hill = bro.geo.raster({ width, height: 3, bounds, crs: 4326, values }), p = walkProfile([[5 / DEG, 0], [1995 / DEG, 0]], hill);
    near(p.metres, 1990, 2);
    near(p.climb, 99.5, 1.5);
    near(p.descent, 99.5, 1.5);
    near(walkingSpeed(0, 5), 5, 1e-9);
    near(walkingSpeed(-0.05, 5), 5 * Math.exp(0.175), 1e-9);
    const want = 995 * 3.6 * Math.hypot(1, 0.1) * (1 / walkingSpeed(0.1) + 1 / walkingSpeed(-0.1));
    near(p.seconds / want, 1, 0.02);
    near(p.back, p.seconds, 5, 'as long back');
    check(p.seconds > p.level, 'longer than on the level');
    near(p.points[p.points.length - 1].metres, crow([5 / DEG, 0], [1995 / DEG, 0]), 1e-6);
    throws(() => walkProfile([[3, 3], [3.1, 3]], hill), /do not reach/);
});

test('ripples are no climbs', () => {
    const width = 100, values = new Float32Array(width * 2).map((_, i) => 50 + (i % 2) * 3);
    const flat = bro.geo.raster({ width, height: 2, bounds: [0, -0.0005, 3000 / DEG, 0.0005], crs: 4326, values }), p = walkProfile([[100 / DEG, 0], [2900 / DEG, 0]], flat);
    eq([p.climb, p.descent], [0, 0]);
});

done('lib/journey timetables');
