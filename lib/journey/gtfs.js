// lib/journey/gtfs.js: timetables from GTFS, the zip of text files that transport
// agencies publish. Rows are read a piece at a time and kept in typed arrays.

import { crow } from './common.js';

const KINDS = { 0: 'tram', 1: 'metro', 2: 'train', 3: 'bus', 4: 'ferry', 5: 'cable tram', 6: 'aerial lift', 7: 'funicular', 11: 'trolleybus', 12: 'monorail' };
// The wider list of kinds, by hundreds.
const WIDER = { 1: 'train', 2: 'coach', 4: 'metro', 7: 'bus', 8: 'trolleybus', 9: 'tram', 10: 'ferry', 11: 'plane', 12: 'ferry', 13: 'aerial lift', 14: 'funicular' };

// ---- rows ------------------------------------------------------------------------------

function fieldsOf(line) {
    if (!line.includes('"')) return line.split(',');
    const out = [];
    let i = 0;
    for (;;) {
        if (line[i] === '"') {
            let s = '';
            for (i++; i < line.length; i++) {
                if (line[i] !== '"') s += line[i];
                else if (line[i + 1] === '"') s += line[i++];
                else break;
            }
            out.push(s);
            i = line.indexOf(',', i);
        } else {
            const to = line.indexOf(',', i);
            out.push(line.slice(i, to < 0 ? undefined : to));
            i = to;
        }
        if (i < 0) return out;
        i++;
    }
}

// Calls back with the wanted columns of each row; '' for one that is not there.
function eachRow(archive, file, columns, take) {
    if (!file) return false;
    const reader = archive.reader(file), decoder = new TextDecoder();
    let places = null, rest = '', held = '';
    const row = (line) => {
        if (held) line = `${held}\n${line}`;
        held = '';
        if (line.includes('"') && (line.split('"').length - 1) % 2) {  // a line end within quotes
            held = line;
            return;
        }
        if (line.endsWith('\r')) line = line.slice(0, -1);
        if (!line.trim()) return;
        const f = fieldsOf(line);
        if (!places) {
            const names = f.map((n) => n.replace(/^\ufeff/, '').trim());
            places = columns.map((c) => names.indexOf(c));
        } else take(places.map((p) => (p < 0 || f[p] === undefined ? '' : f[p].trim())));
    };
    for (let bytes = reader.read(1 << 20); ; bytes = reader.read(1 << 20)) {
        const lines = (rest + (bytes ? decoder.decode(bytes, { stream: true }) : decoder.decode())).split('\n');
        rest = lines.pop();
        for (const l of lines) row(l);
        if (!bytes) break;
    }
    if (rest) row(rest);
    return true;
}

class Numbers {
    constructor() {
        this.v = new Int32Array(4096);
        this.length = 0;
    }
    push(x) {
        if (this.length === this.v.length) {
            const more = new Int32Array(this.length * 2);
            more.set(this.v);
            this.v = more;
        }
        this.v[this.length++] = x;
    }
}

const NONE = -1e9;
const seconds = (s) => {
    if (!s) return NONE;
    const [h, m, sec] = s.split(':');
    return Number(h) * 3600 + Number(m) * 60 + Number(sec || 0);
};

// ---- days -----------------------------------------------------------------------------------

/** Days since 1970 of '2026-03-01', '20260301' or a Date (its own calendar day). */
export function dayOf(date) {
    if (typeof date === 'number') return date;
    if (date instanceof Date) return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5);
    const m = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(String(date).trim());
    if (!m) throw new TypeError(`journey: '${date}' is not a date; write it as 2026-03-01`);
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 864e5;
}
export const dateOf = (day) => new Date(day * 864e5).toISOString().slice(0, 10);

// ---- a timetable ---------------------------------------------------------------------------------

/**
 * Trips by pattern: those that call at the same stops in the same order, none
 * overtaking another. `readTimetable` makes one.
 */
export class Timetable {
    constructor(parts) {
        Object.assign(this, parts);
        this.stopNumber = new Map(this.stops.map((s, i) => [s.id, i]));
        this.calls = this.stops.map(() => []);  // of each stop, [pattern, position]
        this.patterns.forEach((p, k) => p.stops.forEach((s, i) => this.calls[s].push([k, i])));
        this.days = new Map();
        this.walks = new Map();
    }

    /** Which services run on a day, by number. */
    running(day) {
        if (!this.days.has(day)) {
            const on = new Uint8Array(this.services.length), week = (day + 3) % 7;  // Monday is 0
            this.services.forEach((s, i) => {
                const change = s.changes.get(day);
                on[i] = change === undefined ? Number(s.week[week] && day >= s.first && day <= s.last) : change;
            });
            this.days.set(day, on);
        }
        return this.days.get(day);
    }

    /** Trips on a date. */
    tripsOn(date) {
        const on = this.running(dayOf(date));
        return this.patterns.reduce((sum, p) => sum + p.services.reduce((n, s) => n + on[s], 0), 0);
    }

    /** The stops trips call at, as a bro.geo layer. */
    layer() {
        const used = this.stops.filter((_, i) => this.calls[i].length);
        const l = bro.geo.fromArrays({
            xy: Float64Array.from(used.flatMap((s) => s.at)), parts: Uint32Array.from({ length: used.length + 1 }, (_, i) => i), kinds: new Uint8Array(used.length),
            features: Uint32Array.from({ length: used.length + 1 }, (_, i) => i), crs: 4326,
        });
        l.setColumn('name', used.map((s) => s.name));
        l.setColumn('lines', used.map((s) => [...new Set(this.calls[this.stopNumber.get(s.id)].map(([p]) => this.routes[this.patterns[p].route].name))].sort().join(', ')));
        l.name = this.name;
        return l;
    }
}

/**
 * Reads a GTFS zip.
 * @param {(string|Uint8Array|ArrayBuffer)} source - a path or bytes
 * @returns {Timetable} with `name`, `zone`, `first` and `last` dates, `stops`, `routes`, and `assumed`: what was filled in
 */
export function readTimetable(source) {
    const archive = bro.zip.open(source);
    try {
        const files = new Map(archive.names().map((n) => [n.replace(/^.*\//, '').toLowerCase(), n])), assumed = [];
        const rows = (name, columns, take) => eachRow(archive, files.get(`${name}.txt`), columns, take);
        const must = (name, columns, take) => { if (!rows(name, columns, take)) throw new Error(`this is not a GTFS timetable: it has no ${name}.txt`); };

        let name = '', zone = '';
        must('agency', ['agency_name', 'agency_timezone'], ([n, z]) => {
            name = name || n;
            zone = zone || z;
        });
        const stops = [], stopNo = new Map(), parents = [];
        must('stops', ['stop_id', 'stop_name', 'stop_lat', 'stop_lon', 'location_type', 'parent_station', 'platform_code'], ([id, n, lat, lon, type, parent, platform]) => {
            stopNo.set(id, stops.length);
            stops.push({ id, name: n || id, at: [Number(lon), Number(lat)], type: Number(type || 0), parent: -1, platform });
            parents.push(parent);
        });
        parents.forEach((p, i) => {
            const s = stops[i];
            if (p && stopNo.has(p)) s.parent = stopNo.get(p);
            if (s.parent >= 0 && !s.at[0] && !s.at[1]) s.at = stops[s.parent].at;
        });
        const routes = [], routeNo = new Map();
        must('routes', ['route_id', 'route_short_name', 'route_long_name', 'route_type', 'route_color'], ([id, short, long, type, color]) => {
            routeNo.set(id, routes.length);
            routes.push({ id, name: short || long || id, long, kind: KINDS[type] || WIDER[Math.floor(Number(type) / 100)] || 'line', color: /^[0-9a-f]{6}$/i.test(color) ? `#${color}` : '' });
        });
        const services = [], serviceNo = new Map();
        const service = (id) => {
            if (!serviceNo.has(id)) {
                serviceNo.set(id, services.length);
                services.push({ id, week: [0, 0, 0, 0, 0, 0, 0], first: 0, last: -1, changes: new Map() });
            }
            return services[serviceNo.get(id)];
        };
        const weekly = rows('calendar', ['service_id', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'start_date', 'end_date'], ([id, ...r]) => {
            Object.assign(service(id), { week: r.slice(0, 7).map(Number), first: dayOf(r[7]), last: dayOf(r[8]) });
        });
        const single = rows('calendar_dates', ['service_id', 'date', 'exception_type'], ([id, date, type]) => service(id).changes.set(dayOf(date), type === '1' ? 1 : 0));
        if (!weekly && !single) throw new Error('this is not a GTFS timetable: it does not say on which days its trips run');

        const trips = [], tripNo = new Map();
        must('trips', ['trip_id', 'route_id', 'service_id', 'trip_headsign'], ([id, route, s, sign]) => {
            if (!routeNo.has(route) || !serviceNo.has(s)) return;
            tripNo.set(id, trips.length);
            trips.push({ id, route: routeNo.get(route), service: serviceNo.get(s), sign });
        });
        const of = new Numbers(), at = new Numbers(), order = new Numbers(), arr = new Numbers(), dep = new Numbers(), shut = new Numbers();
        let lost = 0, asked = 0;
        must('stop_times', ['trip_id', 'stop_id', 'stop_sequence', 'arrival_time', 'departure_time', 'pickup_type', 'drop_off_type'], ([trip, stop, seq, a, d, up, down]) => {
            if (!tripNo.has(trip) || !stopNo.has(stop)) {
                lost++;
                return;
            }
            if (up === '2' || up === '3' || down === '2' || down === '3') asked++;
            of.push(tripNo.get(trip));
            at.push(stopNo.get(stop));
            order.push(Number(seq));
            arr.push(seconds(a || d));
            dep.push(seconds(d || a));
            shut.push((up === '1' ? 1 : 0) | (down === '1' ? 2 : 0));
        });
        if (lost) assumed.push(`${lost} calls of unknown trips or stops are left out.`);
        if (asked) assumed.push('Stops served only on request are taken as served: ask for them by phone, or the driver.');

        const often = new Map();
        rows('frequencies', ['trip_id', 'start_time', 'end_time', 'headway_secs', 'exact_times'], ([trip, from, to, every, exact]) => {
            if (!tripNo.has(trip) || !(Number(every) > 0)) return;
            const t = tripNo.get(trip);
            if (!often.has(t)) often.set(t, []);
            often.get(t).push([seconds(from), seconds(to), Number(every)]);
            if (exact !== '1') often.loose = true;
        });
        if (often.loose) assumed.push('Lines that only say how often they run are taken to run evenly from the first of their times on.');

        const patterns = gather({ trips, stops, of, at, order, arr, dep, shut, often, assumed });
        const between = new Map();
        rows('transfers', ['from_stop_id', 'to_stop_id', 'transfer_type', 'min_transfer_time', 'from_trip_id', 'from_route_id', 'to_route_id'], ([a, b, type, least, trip, r1, r2]) => {
            if (!stopNo.has(a) || !stopNo.has(b) || trip || r1 || r2) return;
            // A station's holds for all of its platforms.
            const all = (s) => (stops[s].type === 1 ? stops.flatMap((x, i) => (x.parent === s ? [i] : [])) : [s]);
            for (const from of all(stopNo.get(a))) for (const to of all(stopNo.get(b))) between.set(from * stops.length + to, type === '3' ? Infinity : type === '2' ? Number(least || 0) : type === '1' ? 0 : -1);
        });
        let first = Infinity, last = -Infinity;
        for (const s of services) {
            if (s.week.some(Boolean) && s.last >= s.first) first = Math.min(first, s.first), last = Math.max(last, s.last);
            for (const [d, on] of s.changes) if (on) first = Math.min(first, d), last = Math.max(last, d);
        }
        if (!patterns.length || first > last) throw new Error('the timetable has no trips on any day');
        return new Timetable({ name: name || 'Timetable', zone, first: dateOf(first), last: dateOf(last), stops, routes, services, patterns, between, assumed });
    } finally { archive.close(); }
}

// Calls put into patterns.
function gather({ trips, stops, of, at, order, arr, dep, shut, often, assumed }) {
    const n = of.length, start = new Int32Array(trips.length + 1), rows = new Int32Array(n);
    for (let i = 0; i < n; i++) start[of.v[i] + 1]++;
    for (let t = 0; t < trips.length; t++) start[t + 1] += start[t];
    const next = start.slice();
    for (let i = 0; i < n; i++) rows[next[of.v[i]]++] = i;
    const groups = new Map();
    let filled = 0, dropped = 0;
    for (let t = 0; t < trips.length; t++) {
        const mine = rows.subarray(start[t], start[t + 1]), size = mine.length;
        mine.sort((a, b) => order.v[a] - order.v[b]);
        if (size < 2 || arr.v[mine[0]] === NONE || arr.v[mine[size - 1]] === NONE) {
            dropped++;
            continue;
        }
        const a = Int32Array.from(mine, (i) => arr.v[i]), d = Int32Array.from(mine, (i) => dep.v[i]);
        for (let i = 1; i < size; i++) {
            if (a[i] !== NONE) continue;
            // Between two times that are told, by the distance.
            let j = i;
            while (a[j] === NONE) j++;
            const legs = [];
            for (let k = i; k <= j; k++) legs.push(crow(stops[at.v[mine[k - 1]]].at, stops[at.v[mine[k]]].at) + 1);
            const all = legs.reduce((x, y) => x + y, 0), from = d[i - 1], gap = a[j] - from;
            let gone = 0;
            for (let k = i; k < j; k++) {
                gone += legs[k - i];
                a[k] = d[k] = Math.round(from + gap * gone / all);
                filled++;
            }
            i = j;
        }
        let sound = true;
        for (let i = 0; i < size; i++) if (d[i] < a[i] || (i && a[i] < d[i - 1])) sound = false;
        if (!sound) {
            dropped++;
            continue;
        }
        const key = `${trips[t].route}|${Array.from(mine, (i) => `${at.v[i]}.${shut.v[i]}`).join()}`;
        if (!groups.has(key)) groups.set(key, { route: trips[t].route, stops: Int32Array.from(mine, (i) => at.v[i]), shut: Uint8Array.from(mine, (i) => shut.v[i]), list: [] });
        const { list } = groups.get(key), base = d[0];
        if (!often.has(t)) list.push({ trip: trips[t], a, d });
        else {
            for (const [from, to, every] of often.get(t)) {
                for (let s = from; s < to; s += every) list.push({ trip: trips[t], a: a.map((v) => v - base + s), d: d.map((v) => v - base + s) });
            }
        }
    }
    if (filled) assumed.push(`${filled} times that the timetable leaves open were filled in by distance.`);
    if (dropped) assumed.push(`${dropped} trips without two calls, or with times that run backwards, are left out.`);
    const out = [];
    for (const g of groups.values()) {
        // Trips that overtake each other go into patterns of their own.
        const rowsOf = [];
        g.list.sort((x, y) => x.d[0] - y.d[0] || x.a[x.a.length - 1] - y.a[y.a.length - 1]);
        for (const one of g.list) {
            let row = rowsOf.find((r) => {
                const before = r[r.length - 1];
                return before.a.every((v, i) => v <= one.a[i] && before.d[i] <= one.d[i]);
            });
            if (!row) rowsOf.push(row = []);
            row.push(one);
        }
        for (const row of rowsOf) {
            const size = g.stops.length, a = new Int32Array(row.length * size), d = new Int32Array(row.length * size);
            row.forEach((one, k) => {
                a.set(one.a, k * size);
                d.set(one.d, k * size);
            });
            out.push({ route: g.route, stops: g.stops, shut: g.shut, trips: row.map((one) => one.trip.id), signs: row.map((one) => one.trip.sign), services: Int32Array.from(row, (one) => one.trip.service), arrive: a, depart: d });
        }
    }
    return out;
}

/** Whether a zip has a timetable in it. */
export function isTimetable(source) {
    const archive = bro.zip.open(source);
    try {
        const names = archive.names().map((n) => n.replace(/^.*\//, '').toLowerCase());
        return names.includes('stop_times.txt') && names.includes('trips.txt');
    } finally { archive.close(); }
}
