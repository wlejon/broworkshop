// lib/sky/time.js: the clocks of astronomy, and calendars.
//
// A moment is given as a Date, as milliseconds since 1970 or as text that Date reads ('2026-08-12T17:45Z'). `instant(t)`
// has it on every clock:
//
//   ms    civil time (UTC) in milliseconds, as Date has it
//   ut1   the turning of the Earth, a Julian day
//   tt    the even time that orbits go by (Terrestrial Time), a Julian day; T is centuries of it since 2000
//
// From 1972 to END, TT is UTC with the leap seconds and 32.184 s. Outside of that civil time is taken for UT1, and TT is
// found with the model of `deltaT`: nobody knows the leap seconds to come.

export const DAY = 86400000, J2000 = 2451545, CENTURY = 36525, DEG = Math.PI / 180;
const UNIX = 2440587.5;

/** An angle or an hour brought into 0 to `full`. */
export const wrap = (x, full = 360) => ((x % full) + full) % full;
/** An angle brought into -180 to 180. */
export const turn = (x) => wrap(x + 180) - 180;

// ---- calendars ------------------------------------------------------------------------------------------------------

/** The Julian day of a date; the day may have a fraction. `julian`: a date of the old calendar, as is usual before 15 October 1582. */
export function julianDay(year, month, day, { julian = year < 1582 || (year === 1582 && (month < 10 || (month === 10 && day < 15))) } = {}) {
    if (month <= 2) { year--; month += 12; }
    const century = Math.floor(year / 100), b = julian ? 0 : 2 - century + Math.floor(century / 4);
    return Math.floor(365.25 * (year + 4716)) + Math.floor(30.6001 * (month + 1)) + day + b - 1524.5;
}

/** [year, month, day with its fraction] of a Julian day, by the old calendar before 15 October 1582 unless `julian` says. */
export function calendarDate(jd, { julian = jd < 2299160.5 } = {}) {
    const z = Math.floor(jd + 0.5), f = jd + 0.5 - z, alpha = Math.floor((z - 1867216.25) / 36524.25);
    const a = julian ? z : z + 1 + alpha - Math.floor(alpha / 4), b = a + 1524, c = Math.floor((b - 122.1) / 365.25), d = Math.floor(365.25 * c), e = Math.floor((b - d) / 30.6001);
    const month = e < 14 ? e - 1 : e - 13;
    return [month > 2 ? c - 4716 : c - 4715, month, b - d - Math.floor(30.6001 * e) + f];
}

export const msOf = (jd) => (jd - UNIX) * DAY;
export const jdOf = (ms) => ms / DAY + UNIX;

// ---- the Earth's turning ----------------------------------------------------------------------------------------------

// Seconds that TAI is ahead of UTC, from each date on.
const LEAPS = [[1972, 1, 10], [1972, 7, 11], [1973, 1, 12], [1974, 1, 13], [1975, 1, 14], [1976, 1, 15], [1977, 1, 16], [1978, 1, 17], [1979, 1, 18], [1980, 1, 19], [1981, 7, 20], [1982, 7, 21], [1983, 7, 22], [1985, 7, 23],
    [1988, 1, 24], [1990, 1, 25], [1991, 1, 26], [1992, 7, 27], [1993, 7, 28], [1994, 7, 29], [1996, 1, 30], [1997, 7, 31], [1999, 1, 32], [2006, 1, 33], [2009, 1, 34], [2012, 7, 35], [2015, 7, 36], [2017, 1, 37]].map(([y, m, s]) => [Date.UTC(y, m - 1, 1), s]);
export const END = Date.UTC(2028, 0, 1);

/** TAI - UTC in seconds, or null before 1972 and after what is known. */
export function leapSeconds(ms) {
    if (ms < LEAPS[0][0] || ms >= END) return null;
    let k = LEAPS.length - 1;
    while (LEAPS[k][0] > ms) k--;
    return LEAPS[k][1];
}

const poly = (x, ...c) => c.reduceRight((sum, a) => sum * x + a, 0);
// Measured, from memory, to about 0.1 s.
const MEASURED = [[2005, 64.69], [2010, 66.07], [2015, 67.64], [2017, 68.59], [2020, 69.36], [2022, 69.29], [2025, 69.14]];

/**
 * TT - UT1 in seconds in a year with its fraction: the polynomials of Espenak and Meeus (2006) to 2005, what was measured
 * to 2025, and from there a curve to their long parabola. Good to a second since 1900, to some minutes at the year 0; for
 * 2050 nobody can say to better than ten seconds or so.
 */
export function deltaT(y) {
    if (y < -500) return poly((y - 1820) / 100, -20, 0, 32);
    if (y < 500) return poly(y / 100, 10583.6, -1014.41, 33.78311, -5.952053, -0.1798452, 0.022174192, 0.0090316521);
    if (y < 1600) return poly((y - 1000) / 100, 1574.2, -556.01, 71.23472, 0.319781, -0.8503463, -0.005050998, 0.0083572073);
    if (y < 1700) return poly(y - 1600, 120, -0.9808, -0.01532, 1 / 7129);
    if (y < 1800) return poly(y - 1700, 8.83, 0.1603, -0.0059285, 0.00013336, -1 / 1174000);
    if (y < 1860) return poly(y - 1800, 13.72, -0.332447, 0.0068612, 0.0041116, -0.00037436, 0.0000121272, -0.0000001699, 0.000000000875);
    if (y < 1900) return poly(y - 1860, 7.62, 0.5737, -0.251754, 0.01680668, -0.0004473624, 1 / 233174);
    if (y < 1920) return poly(y - 1900, -2.79, 1.494119, -0.0598939, 0.0061966, -0.000197);
    if (y < 1941) return poly(y - 1920, 21.20, 0.84493, -0.0761, 0.0020936);
    if (y < 1961) return poly(y - 1950, 29.07, 0.407, -1 / 233, 1 / 2547);
    if (y < 1986) return poly(y - 1975, 45.45, 1.067, -1 / 260, -1 / 718);
    if (y < 2005) return poly(y - 2000, 63.86, 0.3345, -0.060374, 0.0017275, 0.000651814, 0.00002373599);
    if (y < 2025) { const k = MEASURED.findIndex(([at]) => at > y), [a, p] = MEASURED[k - 1], [b, q] = MEASURED[k]; return p + (q - p) * (y - a) / (b - a); }
    if (y < 2050) return 69.14 + 0.0381 * (y - 2025) ** 2;
    const far = poly((y - 1820) / 100, -20, 0, 32);
    return y < 2150 ? far - 0.5628 * (2150 - y) : far;
}

const yearOf = (jd) => 2000 + (jd - J2000 - 0.5) / 365.2425;

/** A moment on every clock: { ms, ut1, tt, T, deltaT }. What is one already is given back. */
export function instant(t) {
    if (t && t.tt !== undefined) return t;
    const ms = typeof t === 'string' ? Date.parse(t) : Number(t);
    if (!Number.isFinite(ms)) throw new RangeError(`sky: '${t}' is no moment; give a Date, milliseconds or '2026-08-12T17:45Z'`);
    const jd = jdOf(ms), leap = leapSeconds(ms), dt = deltaT(yearOf(jd)), tt = jd + (leap === null ? dt : leap + 32.184) / 86400;
    return { ms, ut1: tt - dt / 86400, tt, T: (tt - J2000) / CENTURY, deltaT: dt };
}

/** The moment at which TT shows a Julian day. */
export function fromTT(tt) {
    const guess = msOf(tt - deltaT(yearOf(tt)) / 86400);
    const leap = leapSeconds(guess);
    return instant(leap === null ? guess : msOf(tt - (leap + 32.184) / 86400));
}

/** Greenwich mean sidereal time in degrees (IAU 1982). */
export function meanSidereal(t) {
    const { ut1 } = instant(t), T = (ut1 - J2000) / CENTURY;
    return wrap(280.46061837 + 360.98564736629 * (ut1 - J2000) + 0.000387933 * T * T - T ** 3 / 38710000);
}

// ---- days and clocks at a place -----------------------------------------------------------------------------------------

/**
 * How far a place's clocks are ahead of UTC, in hours. `zone` is a name ('Europe/Oslo') or a number of hours; without one it
 * is the mean time of the longitude, to the full hour.
 */
export function zoneOffset(place, t) {
    const { zone, lon = 0 } = place;
    if (typeof zone === 'number') return zone;
    if (!zone) return Math.round(lon / 15);
    const ms = Math.floor(instant(t).ms / 1000) * 1000, p = {};
    for (const { type, value } of new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(ms))) p[type] = Number(value);
    return (Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - ms) / 3600000;
}

/** The moment the place's clocks show midnight at the start of a day: '2026-08-12', or the day a moment falls on there. */
export function dayStart(place, day) {
    const text = typeof day === 'string' && /^(\d{4})-(\d\d)-(\d\d)$/.exec(day);
    let wall;
    if (text) wall = Date.UTC(Number(text[1]), Number(text[2]) - 1, Number(text[3]));
    else { const { ms } = instant(day); wall = Math.floor((ms + zoneOffset(place, ms) * 3600000) / DAY) * DAY; }
    const first = wall - zoneOffset(place, wall) * 3600000;
    return wall - zoneOffset(place, first) * 3600000;
}

const two = (n) => String(n).padStart(2, '0');
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** What the clock and the calendar at a place show: { year, month, day, weekday, hour, minute, second }. */
export function wallClock(place, t) {
    const { ms } = instant(t), d = new Date(ms + zoneOffset(place, ms) * 3600000);
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), weekday: WEEKDAYS[d.getUTCDay()], hour: d.getUTCHours(), minute: d.getUTCMinutes(), second: d.getUTCSeconds() };
}
/** '21:07', to the nearest minute. */
export const clock = (place, t) => { const c = wallClock(place, Math.round(instant(t).ms / 60000) * 60000); return `${two(c.hour)}:${two(c.minute)}`; };
/** '12 August 2026', or without the year. */
export const dateText = (place, t, { year = true } = {}) => { const c = wallClock(place, t); return `${c.day} ${MONTHS[c.month - 1]}${year ? ` ${c.year}` : ''}`; };
