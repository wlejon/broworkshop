// country/timetable.js: Hallemark's timetable, as GTFS made from its towns, railway and
// roads: trains from the capital, a tram in the largest cities, and buses from the
// stations to every place a road goes to. It is read as any agency's file is.

import { crow } from '/lib/journey/index.js';

const HOUR = 3600;
const two = (v) => String(Math.floor(v)).padStart(2, '0'), hms = (s) => `${two(s / 3600)}:${two(s / 60 % 60)}:${two(s % 60)}`;
const cell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const csv = (head, rows) => `${head}\n${rows.map((r) => r.map(cell).join(',')).join('\n')}\n`;

// The railway as a graph of its ends, with the towns that stand on them.
function railway(rail, towns) {
    const { xy, parts } = rail.arrays(), nodes = new Map(), at = [], edges = [];
    const node = (v) => {
        const p = [xy[v * 2], xy[v * 2 + 1]], key = p.map((c) => c.toFixed(6)).join();
        if (!nodes.has(key)) {
            nodes.set(key, at.push(p) - 1);
            edges.push([]);
        }
        return nodes.get(key);
    };
    for (let k = 0; k + 1 < parts.length; k++) {
        const a = node(parts[k]), b = node(parts[k + 1] - 1);
        let metres = 0;
        for (let v = parts[k] + 1; v < parts[k + 1]; v++) metres += crow([xy[v * 2 - 2], xy[v * 2 - 1]], [xy[v * 2], xy[v * 2 + 1]]);
        edges[a].push([b, metres]);
        edges[b].push([a, metres]);
    }
    const station = new Map();  // a node's town
    for (const t of towns) {
        const n = at.findIndex((p) => crow(p, t.at) < 50);
        if (n >= 0) station.set(n, t);
    }
    return { edges, station };
}

// The shortest way from a node to all others: [metres, the node before].
function ways(edges, from) {
    const far = new Array(edges.length).fill(Infinity), before = new Array(edges.length).fill(-1), open = new Set([from]);
    far[from] = 0;
    while (open.size) {
        let at = -1;
        for (const n of open) if (at < 0 || far[n] < far[at]) at = n;
        open.delete(at);
        for (const [to, metres] of edges[at]) {
            if (far[at] + metres >= far[to]) continue;
            far[to] = far[at] + metres;
            before[to] = at;
            open.add(to);
        }
    }
    return { far, before };
}

// Lines of trains: from the largest town of each piece of railway to each of its ends.
function trainLines({ edges, station }) {
    const lines = [], left = new Map([...station].sort((a, b) => b[1].people - a[1].people));
    while (left.size) {
        const [hub] = left.keys(), { far, before } = ways(edges, hub), here = [...left.keys()].filter((n) => far[n] < Infinity), passed = new Set(), found = [];
        here.sort((a, b) => far[b] - far[a]);
        for (const end of here) {
            if (passed.has(end) || end === hub) continue;
            const calls = [];
            for (let n = end; n >= 0; n = before[n]) {
                if (!station.has(n)) continue;
                calls.unshift({ town: station.get(n), metres: far[n] });
                passed.add(n);
            }
            if (calls.length > 1) found.push(calls);
        }
        lines.push(...found);
        for (const n of here) left.delete(n);
    }
    return lines;
}

// Lines of buses: each place goes with the station it is nearest to by road; from there
// the farthest is gone to first, with what lies on the way.
function busLines(towns, stations, net) {
    const others = towns.filter((t) => !stations.includes(t)), all = [...stations, ...others], n = all.length, s = stations.length;
    const { seconds } = net.matrix(all.map((t) => t.at), null, { reach: 2000 }), lines = [];
    const of = others.map((_, i) => {
        let best = 0;
        for (let k = 1; k < s; k++) if (seconds[k * n + s + i] < seconds[best * n + s + i]) best = k;
        return seconds[best * n + s + i] < 1.5 * HOUR ? best : -1;
    });
    stations.forEach((hub, k) => {
        const rest = new Set(others.map((_, i) => s + i).filter((i) => of[i - s] === k)), from = (i) => seconds[k * n + i];
        while (rest.size) {
            const end = [...rest].reduce((a, b) => (from(b) > from(a) ? b : a));
            const calls = [k];
            for (const i of [...rest].sort((a, b) => from(a) - from(b))) {
                const last = calls[calls.length - 1];
                if (i !== end && calls.length < 8 && from(last) + seconds[last * n + i] + seconds[i * n + end] <= from(end) * 1.15 + 60 && seconds[last * n + i] + seconds[i * n + end] <= seconds[last * n + end] * 1.15 + 60) calls.push(i);
            }
            calls.push(end);
            calls.forEach((i) => rest.delete(i));
            let gone = 0;
            lines.push(calls.map((i, j) => {
                if (j) gone += Math.max(60, seconds[calls[j - 1] * n + i] * 1.2);
                return { town: all[i], seconds: gone };
            }));
        }
    });
    return lines;
}

// Trams along the two streets that cross in the middle of a city, a stop each half kilometre.
function tramLines(roads, city) {
    const { xy, parts } = roads.arrays(), names = roads.column('name'), out = [];
    for (const name of ['High Street', 'King Street']) {
        for (let f = 0; f < roads.length; f++) {
            if (names[f] !== name) continue;
            const points = [];
            for (let v = parts[f]; v < parts[f + 1]; v++) points.push([xy[v * 2], xy[v * 2 + 1]]);
            const middle = points.findIndex((p) => crow(p, city.at) < 30);
            if (middle < 0) continue;
            const reach = (way) => {
                const stops = [];
                let gone = 0;
                for (let i = middle + way; i >= 0 && i < points.length; i += way) {
                    gone += crow(points[i - way], points[i]);
                    if (gone < 500) continue;
                    stops.push({ at: points[i], metres: gone });
                    gone = 0;
                }
                return stops;
            };
            const back = reach(-1), on = reach(1);
            if (back.length + on.length > 2) out.push({ name, back, on });
            break;
        }
    }
    return out;
}

/**
 * The files of the timetable by name, for this year and the next.
 * @param {{ places: GeoLayer, rail: GeoLayer, roads: GeoLayer }} layers - Hallemark's
 */
export function makeTimetable({ places, rail, roads }) {
    const towns = Array.from({ length: places.length }, (_, i) => ({ id: `P${i}`, at: places.labelPoint(i), name: places.get(i, 'name'), people: places.get(i, 'people'), rank: places.get(i, 'rank') }));
    const stops = [], routes = [], trips = [], times = [], changes = [], known = new Set();
    const town = (t) => {
        if (known.has(t.id)) return;
        known.add(t.id);
        stops.push([t.id, t.name, t.at[1], t.at[0], 1, '']);
        changes.push([t.id, t.id, 2, 120]);
    };
    const stop = (t, kind, word) => {
        const id = `${t.id}-${kind}`;
        town(t);
        if (!known.has(id)) {
            known.add(id);
            stops.push([id, word ? `${t.name} ${word}` : t.name, t.at[1], t.at[0], 0, t.id]);
        }
        return id;
    };
    // Trips both ways over calls of { stop, seconds, wait }, from the first to the last hour.
    const run = (route, calls, every, days, start, end) => {
        const all = calls[calls.length - 1].seconds;
        for (const back of [false, true]) {
            const way = back ? [...calls].reverse() : calls, sign = way[way.length - 1].name;
            for (let t = start; t <= end; t += every) {
                const id = `${route}${back ? 'r' : 'f'}${days}${hms(t).slice(0, 5).replace(':', '')}`;
                trips.push([route, days, id, sign]);
                let late = 0;
                way.forEach((c, i) => {
                    const arrive = Math.round((t + (back ? all - c.seconds : c.seconds) + late) / 60) * 60, wait = i && i < way.length - 1 ? c.wait || 0 : 0;
                    late += wait;
                    times.push([id, hms(arrive), hms(arrive + wait), c.stop, i + 1]);
                });
            }
        }
    };

    const { edges, station } = railway(rail, towns), stations = [...station.values()];
    trainLines({ edges, station }).forEach((line, k) => {
        const id = `R${k + 1}`, calls = line.map(({ town: t, metres }, i) => ({ stop: stop(t, 'train', 'station'), name: t.name, seconds: metres / 25 + i * 90, wait: 60 }));
        routes.push([id, id, `${calls[0].name} - ${calls[calls.length - 1].name}`, 2, '6A3D8F']);
        run(id, calls, HOUR, 'WK', 5.5 * HOUR + k % 4 * 900, 22.5 * HOUR);
        run(id, calls, 2 * HOUR, 'WE', 7 * HOUR + k % 4 * 900, 22 * HOUR);
    });

    let line = 0;
    const hubs = stations.length ? stations : towns.filter((t) => t.rank === 1);
    for (const calls of busLines(towns, hubs, bro.geo.network(roads, { speed: 'speed' }))) {
        const id = `${10 + line++}`, people = calls.slice(1).reduce((s, c) => s + c.town.people, 0), every = people > 6000 ? HOUR : 2 * HOUR;
        const row = calls.map((c, i) => ({ stop: stop(c.town, 'bus', c.town.rank < 3 ? 'bus station' : ''), name: c.town.name, seconds: c.seconds + i * 30 }));
        routes.push([id, id, `${row[0].name} - ${row[row.length - 1].name}`, 3, 'B3402A']);
        run(id, row, every, 'WK', 5.75 * HOUR + line % 4 * 900, 21 * HOUR);
        run(id, row, every * 2, 'WE', 8 * HOUR + line % 4 * 900, 20 * HOUR);
    }

    for (const city of towns.filter((t) => t.rank === 1).sort((a, b) => b.people - a.people).slice(0, 3)) {
        tramLines(roads, city).forEach(({ name, back, on }, k) => {
            const id = `T${routes.filter((r) => r[3] === 0).length + 1}`, middle = { stop: stop(city, 'tram', 'centre'), name: city.name, at: city.at };
            const beside = (list, side) => list.map((s, i) => {
                const word = `${city.name}, ${name} ${side}${i + 1}`, own = `${city.id}-${k}${side}${i}`;
                stops.push([own, word, s.at[1], s.at[0], 0, '']);
                return { stop: own, name: word, metres: s.metres };
            });
            const west = beside(back, 'A'), east = beside(on, 'B'), row = [];
            let gone = 0;
            west.reverse().forEach((s) => {
                row.push({ ...s, seconds: gone });
                gone += s.metres / 6 + 25;
            });
            row.push({ ...middle, seconds: gone });
            for (const s of east) row.push({ ...s, seconds: gone += s.metres / 6 + 25 });
            routes.push([id, id, name, 0, '2A7F8F']);
            run(id, row, 600, 'WK', 5.5 * HOUR, 24 * HOUR);
            run(id, row, 1200, 'WE', 7 * HOUR, 24.5 * HOUR);
        });
    }

    const year = new Date().getFullYear(), span = [`${year}0101`, `${year + 1}1231`];
    return {
        'agency.txt': csv('agency_id,agency_name,agency_url,agency_timezone', [['H', 'Hallemark Transport (made up)', '', '']]),
        'stops.txt': csv('stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station', stops),
        'routes.txt': csv('route_id,route_short_name,route_long_name,route_type,route_color', routes),
        'calendar.txt': csv('service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date', [['WK', 1, 1, 1, 1, 1, 0, 0, ...span], ['WE', 0, 0, 0, 0, 0, 1, 1, ...span]]),
        'trips.txt': csv('route_id,service_id,trip_id,trip_headsign', trips),
        'stop_times.txt': csv('trip_id,arrival_time,departure_time,stop_id,stop_sequence', times),
        'transfers.txt': csv('from_stop_id,to_stop_id,transfer_type,min_transfer_time', changes),
    };
}
