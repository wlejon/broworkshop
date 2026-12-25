// lib/figure/time.js — ticks on the clock and calendar of any time zone.
//
// A zone's wall clock is read through Intl, so a tick at midnight is midnight
// there, on both sides of a change to summer time.

const readers = new Map(), writers = new Map();

function reader(zone) {
    let f = readers.get(zone);
    if (!f) {
        f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
        readers.set(zone, f);
    }
    return f;
}

export const localZone = () => new Intl.DateTimeFormat().resolvedOptions().timeZone;

/** How far the zone's clock is ahead of UTC at a moment, in ms. */
export function offsetAt(ms, zone) {
    if (zone === 'UTC') return 0;
    const p = {};
    for (const { type, value } of reader(zone).formatToParts(ms)) p[type] = Number(value);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

// Moments <-> the zone's wall clock, told as if it were UTC.
const toWall = (ms, zone) => ms + offsetAt(ms, zone);
function fromWall(wall, zone) {
    const guess = wall - offsetAt(wall, zone);
    return wall - offsetAt(guess, zone);
}

const S = 1000, M = 60 * S, H = 60 * M, D = 24 * H;
const STEPS = [
    ['ms', 1, 1], ['ms', 2, 2], ['ms', 5, 5], ['ms', 10, 10], ['ms', 20, 20], ['ms', 50, 50], ['ms', 100, 100], ['ms', 200, 200], ['ms', 500, 500],
    ['s', 1, S], ['s', 5, 5 * S], ['s', 15, 15 * S], ['s', 30, 30 * S],
    ['min', 1, M], ['min', 5, 5 * M], ['min', 15, 15 * M], ['min', 30, 30 * M],
    ['h', 1, H], ['h', 3, 3 * H], ['h', 6, 6 * H], ['h', 12, 12 * H],
    ['day', 1, D], ['day', 2, 2 * D], ['week', 1, 7 * D], ['week', 2, 14 * D],
    ['month', 1, 30.44 * D], ['month', 3, 91.3 * D], ['month', 6, 182.6 * D],
    ['year', 1, 365.25 * D], ['year', 2, 730.5 * D], ['year', 5, 1826 * D], ['year', 10, 3652 * D], ['year', 20, 7305 * D], ['year', 50, 18262 * D], ['year', 100, 36525 * D],
];

/** The step that gives about `count` ticks from lo to hi: [unit, every, about ms]. */
export function stepFor(lo, hi, count, least = 0) {
    const want = (hi - lo) / Math.max(1, count), steps = STEPS.filter((s) => s[2] >= least);
    let best = steps[0];
    for (const s of steps) if (Math.abs(Math.log(s[2] / want)) < Math.abs(Math.log(best[2] / want))) best = s;
    return best;
}

function floorWall(w, unit, every) {
    const d = new Date(w);
    if (unit === 'year') return Date.UTC(Math.floor(d.getUTCFullYear() / every) * every, 0, 1);
    if (unit === 'month') return Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / every) * every, 1);
    if (unit === 'week') { const mon = Date.UTC(1970, 0, 5); return mon + Math.floor((w - mon) / (7 * D * every)) * 7 * D * every; }
    if (unit === 'day') { return every === 1 ? Math.floor(w / D) * D : Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1 + Math.floor((d.getUTCDate() - 1) / every) * every); }
    const ms = { h: H, min: M, s: S, ms: 1 }[unit] * every;
    return Math.floor(w / D) * D + Math.floor((w % D + D) % D / ms) * ms;
}

function nextWall(w, unit, every) {
    const d = new Date(w);
    if (unit === 'year') return Date.UTC(d.getUTCFullYear() + every, 0, 1);
    if (unit === 'month') return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + every, 1);
    if (unit === 'week') return w + 7 * D * every;
    if (unit === 'day') {
        if (every === 1) return w + D;
        // Every other day starts again with the month: no 31st beside a 1st.
        const n = w + every * D, a = new Date(n);
        return a.getUTCMonth() !== d.getUTCMonth() || a.getUTCDate() > 30 ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) : n;
    }
    return w + { h: H, min: M, s: S, ms: 1 }[unit] * every;
}

/** `{ ticks: [ms], unit, every }` from lo to hi, about `count` of them; with `days` none within a day. */
export function timeTicks(lo, hi, count, zone, days = false) {
    const [unit, every] = stepFor(lo, hi, count, days ? D : 0), ticks = [];
    let w = floorWall(toWall(lo, zone), unit, every);
    for (let guard = 0; guard < 2000; guard++) {
        const ms = fromWall(w, zone);
        if (ms > hi) break;
        if (ms >= lo && ms !== ticks[ticks.length - 1]) ticks.push(ms);
        w = nextWall(w, unit, every);
    }
    return { ticks, unit, every };
}

/** The start of the unit a moment is in, in the zone. */
export function floorTime(ms, unit, zone = 'UTC', every = 1) { return fromWall(floorWall(toWall(ms, zone), unit, every), zone); }
/** The start of the unit after it. */
export function nextTime(ms, unit, zone = 'UTC', every = 1) { return fromWall(nextWall(floorWall(toWall(ms, zone), unit, every), unit, every), zone); }

/** A moment written in the zone with Intl's options. */
export function writeTime(ms, opts, zone, locale = 'en-GB') {
    const key = locale + zone + JSON.stringify(opts);
    let f = writers.get(key);
    if (!f) writers.set(key, f = new Intl.DateTimeFormat(locale, { ...opts, timeZone: zone }));
    return f.format(ms);
}

const CLOCK = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };

/**
 * Tick labels. Each says its own unit, and the first tick, and each where the
 * larger unit changes, says that too on a second line: "Mar" over "2024".
 */
export function timeLabels(ticks, unit, zone, locale) {
    const small = { ms: { second: 'numeric', fractionalSecondDigits: 3 }, s: { ...CLOCK, second: '2-digit' }, min: CLOCK, h: CLOCK, day: { day: 'numeric' }, week: { day: 'numeric', month: 'short' }, month: { month: 'short' }, year: { year: 'numeric' } }[unit];
    const large = { ms: CLOCK, s: { day: 'numeric', month: 'short' }, min: { day: 'numeric', month: 'short' }, h: { day: 'numeric', month: 'short' }, day: { month: 'short', year: 'numeric' }, week: { year: 'numeric' }, month: { year: 'numeric' }, year: null }[unit];
    let last = null;
    return ticks.map((ms) => {
        const a = writeTime(ms, small, zone, locale);
        if (!large) return a;
        const b = writeTime(ms, large, zone, locale), changed = b !== last;
        last = b;
        return changed ? a + '\n' + b : a;
    });
}

/** A moment in full, as fine as `span` (ms between neighbours) asks for. */
export function timeText(ms, span, zone, locale) {
    const o = span >= 300 * D ? { year: 'numeric' } : span >= 27 * D ? { month: 'short', year: 'numeric' }
        : span >= 0.9 * D ? { day: 'numeric', month: 'short', year: 'numeric' }
            : span >= M ? { day: 'numeric', month: 'short', year: 'numeric', ...CLOCK } : { day: 'numeric', month: 'short', year: 'numeric', ...CLOCK, second: '2-digit' };
    return writeTime(ms, o, zone, locale);
}
