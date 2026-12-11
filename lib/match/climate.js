// climate.js — a place's snow line through the year, from the weather it
// really has: NOAA GHCN-Daily's temperatures (bro-data/sci-atlas, 78 million
// station-days) at the stations about the place. Each station's mean
// temperature on each day of the year ((tmin + tmax) / 2, every year since
// 1980, a month about the day), taken up from the station's own height (the
// table has none: read from ETOPO1) at the air's 6.5 °C a kilometre to where
// it is 0 °C: the snow line that day, by that station. The place's is their
// median. In summer it is the line of snow that stays; in winter, the line
// down to which snow lies.
import { heightAt } from "/lib/match/dem.js";
import { data } from "/lib/where.js";

const LAPSE = 6.5;          // °C per km
let ghcn = null;

/**
 * The climate about (lat, lon) on the Earth within `half` degrees of
 * latitude (and that many kilometres of longitude): {stations, snowline:
 * Float32Array(365) (m, day of year 0 = 1 January), mean: Float32Array(365)
 * (°C at sea level, the stations' median), treeline (m), dryness (the
 * warmest month's mean daily range, °C)}, or null where there is no station.
 */
export function climateAt(lat, lon, half) {
    ghcn = ghcn || bro.table.mmap(data('sci-atlas/noaa-ghcn.brotable'));
    const q = bro.table;
    const hx = half / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
    const rows = ghcn.query()
        .where(q.and(q.gt('lat', lat - half), q.lt('lat', lat + half), q.gt('lon', lon - hx), q.lt('lon', lon + hx), q.gt('year', 1979)))
        .groupBy(['lat', 'lon', 'doy'])
        .agg({ n: q.count(), hi: q.avg('tmax_c'), lo: q.avg('tmin_c') })
        .toArray();
    // Each station's sum and count by day, its height once.
    const stations = new Map();
    for (const r of rows) {
        const key = `${r.lat},${r.lon}`;
        let s = stations.get(key);
        if (!s) {
            s = { lat: r.lat, lon: r.lon, sum: new Float64Array(366), range: new Float64Array(366), n: new Float64Array(366), km: Math.max(0, heightAt('earth', r.lat, r.lon)) };
            stations.set(key, s);
        }
        const d = Math.min(365, Math.max(1, r.doy)) - 1;
        if (Number.isFinite(r.hi) && Number.isFinite(r.lo)) { s.sum[d] += r.n * (r.hi + r.lo) / 2; s.range[d] += r.n * (r.hi - r.lo); s.n[d] += r.n; }
    }
    // A station counts with a year's worth of days (most hold a few years).
    const good = [...stations.values()].filter((s) => s.n.reduce((a, b) => a + b, 0) > 300);
    if (!good.length) return null;
    const snowline = new Float32Array(365), mean = new Float32Array(365);
    const lines = new Float64Array(good.length), seas = new Float64Array(good.length);
    for (let d = 0; d < 365; d++) {
        let k = 0;
        for (const s of good) {
            let sum = 0, n = 0;
            for (let o = -15; o <= 15; o++) { const e = (d + o + 365) % 365; sum += s.sum[e]; n += s.n[e]; }
            if (!n) continue;
            const t = sum / n;
            seas[k] = t + LAPSE * s.km;
            lines[k++] = (s.km + t / LAPSE) * 1000;
        }
        const med = (a) => { const v = Array.from(a.subarray(0, k)).sort((x, y) => x - y); return v[k >> 1]; };
        snowline[d] = k ? med(lines) : NaN;
        mean[d] = k ? med(seas) : NaN;
    }
    // Each station's warmest month (the 31 days about its warmest day): the
    // tree line is where that month's mean is 10 C, taken up from the
    // station; and that month's mean daily range, a dryness (clouds and damp
    // air hold it to 6 to 9 C, a desert's sky lets it reach 15 to 20).
    const trees = [], ranges = [];
    for (const s of good) {
        let best = -Infinity, range = NaN;
        for (let d = 0; d < 365; d++) {
            let sum = 0, rs = 0, n = 0;
            for (let o = -15; o <= 15; o++) { const e = (d + o + 365) % 365; sum += s.sum[e]; rs += s.range[e]; n += s.n[e]; }
            if (n > 20 && sum / n > best) { best = sum / n; range = rs / n; }
        }
        if (Number.isFinite(best)) { trees.push((s.km + (best - 10) / LAPSE) * 1000); ranges.push(range); }
    }
    const mid = (a) => a.sort((x, y) => x - y)[a.length >> 1];
    return { stations: good.length, snowline, mean, treeline: mid(trees), dryness: mid(ranges) };
}
