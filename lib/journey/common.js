// lib/journey/common.js: times of day, distances, and the times between places.
// Times are seconds after midnight; wherever one is taken, '8:30' is too.

/** Seconds after midnight of 30600, '8:30', '08:30:15' or '25:10' (the next day). */
export function timeOf(v, instead) {
    if (v === undefined || v === null || v === '') return instead;
    if (typeof v === 'number') return v;
    const m = /^\s*(\d{1,3}):(\d{2})(?::(\d{2}))?\s*$/.exec(v);
    if (!m) throw new TypeError(`journey: '${v}' is not a time; write it as 8:30, or as seconds after midnight`);
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] || 0);
}

/** '08:30', and '00:20 (+1)' for the next day. */
export function clock(seconds) {
    const m = Math.round(seconds / 60), day = Math.floor(m / 1440), in1 = m - day * 1440;
    return `${String(Math.floor(in1 / 60)).padStart(2, '0')}:${String(in1 % 60).padStart(2, '0')}${day ? ` (${day > 0 ? '+' : ''}${day})` : ''}`;
}

/** '45 min', '2 h 05'. */
export function span(seconds) {
    const m = Math.round(seconds / 60);
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

const RAD = Math.PI / 180, EARTH = 6371008.8;
/** Metres between two [lon, lat] places as the crow flies. */
export function crow(a, b) {
    const y = Math.sin((b[1] - a[1]) * RAD / 2), x = Math.sin((b[0] - a[0]) * RAD / 2);
    return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(y * y + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * x * x)));
}

/** Random numbers from 0 to 1 that are the same every time. */
export function dice(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * Seconds from each to each, as { n, cost }, with where they are from as a sentence.
 * `matrix` is rows of numbers, a flat list, or what GeoNetwork.matrix gives; otherwise
 * `network` has them for the places, or they are straight lines at `speed` km/h.
 */
export function costsOf(places, { matrix, network, speed = 50, reach = 1000 } = {}) {
    if (matrix) {
        const cost = Float64Array.from(matrix.seconds || (Array.isArray(matrix[0]) ? matrix.flat() : matrix)), n = Math.round(Math.sqrt(cost.length));
        if (n * n !== cost.length || (places && n !== places.length)) throw new RangeError('journey: the matrix must be square, with a row for each place');
        for (const v of cost) if (!(v >= 0)) throw new RangeError('journey: the times of a matrix are 0 or more, or Infinity where there is no way');
        return { n, cost, said: 'Times between the stops are those that were given.', given: true };
    }
    if (!places) throw new TypeError('journey: places or a matrix are needed');
    const n = places.length;
    if (network) return { n, cost: Float64Array.from(network.matrix(places, null, { reach }).seconds), said: 'Times are of free roads at their usual speeds, without traffic.' };
    const cost = new Float64Array(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) cost[i * n + j] = crow(places[i], places[j]) * 3.6 / speed;
    return { n, cost, said: `Times are of straight lines at ${speed} km/h, not of roads.` };
}
