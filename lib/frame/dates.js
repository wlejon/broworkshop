// lib/frame/dates.js — dates as milliseconds since 1970 in UTC: their parts,
// cutting them to a unit, steps of time, and reading them from text with the
// reason a form was chosen.

const DAY = 86400000, HOUR = 3600000, MINUTE = 60000;

/** Days since 1970 of a civil date (Hinnant's algorithm); months from 1. */
export function daysOf(y, m, d) {
    if (m <= 2) y--;
    const era = Math.floor(y / 400), yoe = y - era * 400, doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
    return era * 146097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy - 719468;
}

/** The civil date as one number, year * 10000 + month * 100 + day. */
function civil(ms) {
    const z = Math.floor(ms / DAY) + 719468, era = Math.floor(z / 146097), doe = z - era * 146097;
    const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
    const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100)), mp = Math.floor((5 * doy + 2) / 153);
    const d = doy - Math.floor((153 * mp + 2) / 5) + 1, m = mp < 10 ? mp + 3 : mp - 9, y = yoe + era * 400 + (m <= 2 ? 1 : 0);
    return [y, m, d];
}
const part = (f) => (ms) => (ms === ms ? f(ms) : NaN);
const mod = (a, b) => a - Math.floor(a / b) * b;

export const year = part((ms) => civil(ms)[0]);
export const month = part((ms) => civil(ms)[1]);
export const day = part((ms) => civil(ms)[2]);
export const quarter = part((ms) => Math.ceil(civil(ms)[1] / 3));
export const hour = part((ms) => Math.floor(mod(ms, DAY) / HOUR));
export const minute = part((ms) => Math.floor(mod(ms, HOUR) / MINUTE));
export const second = part((ms) => mod(ms, MINUTE) / 1000);
/** 1 is Monday, 7 is Sunday. */
export const weekday = part((ms) => mod(Math.floor(ms / DAY) + 3, 7) + 1);
export const dayOfYear = part((ms) => Math.floor(ms / DAY) - daysOf(civil(ms)[0], 1, 1) + 1);
/** The ISO week, 1 to 53. */
export const week = part((ms) => {
    const thursday = Math.floor(ms / DAY) - weekday(ms) + 4;
    return Math.floor((thursday - daysOf(civil(thursday * DAY)[0], 1, 1)) / 7) + 1;
});

const UNITS = { ms: 1, s: 1000, sec: 1000, second: 1000, m: MINUTE, min: MINUTE, minute: MINUTE, h: HOUR, hour: HOUR, d: DAY, day: DAY, w: 7 * DAY, week: 7 * DAY };
const MONTHS = { mo: 1, month: 1, q: 3, quarter: 3, y: 12, year: 12 };

const spans = new Map();
/** A span of time, '15m', '1h', '7d', '1w', '1mo', '1q', '1y' or a unit's name, as `{ ms }` or `{ months }`. Milliseconds may be given as a number. */
export function parseSpan(text) {
    if (typeof text === 'number') return { ms: text };
    let s = spans.get(text);
    if (s) return s;
    const m = /^\s*(\d*\.?\d*)\s*([a-zA-Z]+?)(s?)\s*$/.exec(String(text)), n = m && m[1] !== '' ? Number(m[1]) : 1, u = m && (m[2].length > 1 || !m[3] ? m[2].toLowerCase() : m[2].toLowerCase() + m[3]);
    if (m && UNITS[u] && n > 0) s = { ms: n * UNITS[u], week: u[0] === 'w' };
    else if (m && MONTHS[u] && Number.isInteger(n) && n > 0) s = { months: n * MONTHS[u] };
    else throw new Error(`frame: "${text}" is no span of time; write '15m', '1h', '7d', '1w', '1mo', '1q' or '1y'`);
    spans.set(text, s);
    return s;
}

/** The start of the span `ms` lies in; weeks start on Monday, months and years on their first day. */
export function trunc(ms, span) {
    if (ms !== ms) return NaN;
    const s = typeof span === 'object' ? span : parseSpan(span);
    if (s.months) { const [y, m] = civil(ms), k = Math.floor((y * 12 + m - 1) / s.months) * s.months; return daysOf(Math.floor(k / 12), mod(k, 12) + 1, 1) * DAY; }
    const from = s.week ? -3 * DAY : 0;
    return Math.floor((ms - from) / s.ms) * s.ms + from;
}

/** `ms` moved on by `n` spans; a month's last days stay in the month they come to. */
export function addSpan(ms, span, n = 1) {
    const s = typeof span === 'object' ? span : parseSpan(span);
    if (!s.months) return ms + n * s.ms;
    const [y, m, d] = civil(ms), k = y * 12 + m - 1 + n * s.months, y2 = Math.floor(k / 12), m2 = mod(k, 12) + 1;
    return daysOf(y2, m2, Math.min(d, daysIn(y2, m2))) * DAY + mod(ms, DAY);
}

export const daysIn = (y, m) => (m === 2 ? ((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28) : m === 4 || m === 6 || m === 9 || m === 11 ? 30 : 31);

const two = (n) => (n < 10 ? '0' + n : '' + n);
/** ISO text: the date alone when `dayOnly`, else with the time and Z. */
export function formatDate(ms, dayOnly = false) {
    if (ms !== ms) return '';
    const [y, m, d] = civil(ms), ys = y >= 0 && y <= 9999 ? String(y).padStart(4, '0') : (y < 0 ? '-' : '+') + String(Math.abs(y)).padStart(6, '0');
    const date = `${ys}-${two(m)}-${two(d)}`;
    if (dayOnly) return date;
    const t = mod(ms, DAY), s = Math.floor(t / 1000) % 60, frac = Math.floor(t % 1000);
    return `${date}T${two(Math.floor(t / HOUR))}:${two(Math.floor(t / MINUTE) % 60)}:${two(s)}${frac ? '.' + String(frac).padStart(3, '0') : ''}Z`;
}

// --- reading --------------------------------------------------------------------------

const make = (y, m, d, time = 0) => (m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m) ? daysOf(y, m, d) * DAY + time : NaN);

const TIME = String.raw`(?:(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?\s*([AaPp][Mm])?\s*(Z|UTC|GMT|[+-]\d{2}:?\d{2})?)`;
/** Milliseconds from the six groups of TIME, NaN for a time there is not. */
function timeOf(g, at) {
    if (g[at] === undefined) return 0;
    let h = Number(g[at]);
    const m = Number(g[at + 1]), s = Number(g[at + 2] || 0), frac = g[at + 3] ? Number('0.' + g[at + 3]) * 1000 : 0, half = g[at + 4], zone = g[at + 5];
    if (half) { if (h < 1 || h > 12) return NaN; h = (h % 12) + (/p/i.test(half) ? 12 : 0); }
    if (h > 24 || m > 59 || s > 60 || (h === 24 && (m || s))) return NaN;
    let ms = h * HOUR + m * MINUTE + s * 1000 + Math.floor(frac + 1e-6);
    if (zone && /^[+-]/.test(zone)) ms -= (zone[0] === '-' ? -1 : 1) * (Number(zone.slice(1, 3)) * HOUR + Number(zone.slice(-2)) * MINUTE);
    return ms;
}

const ISO = new RegExp(String.raw`^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2})(?:[T ]\s*${TIME})?)?$`);
const SLASHED = new RegExp(String.raw`^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?:[T ,]+${TIME})?$`);
const NAMES = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const NAME = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
const DAY_NAME = '(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\\.?,?\\s+)?';
const DAY_FIRST = new RegExp(`^${DAY_NAME}(\\d{1,2})(?:st|nd|rd|th)?[\\s-]+${NAME},?[\\s-]+(\\d{4}|\\d{2})(?:[T ,]+${TIME})?$`, 'i');
const NAME_FIRST = new RegExp(`^${DAY_NAME}${NAME}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})(?:[T ,]+${TIME})?$`, 'i');

const century = (s) => (s.length === 4 ? Number(s) : Number(s) + (Number(s) < 70 ? 2000 : 1900));

/** An ISO date, with or without a time; without a zone it is taken as UTC. NaN for anything else. */
export function parseISO(s) {
    // The plain date by its characters: most of what is read is that.
    if (s.length === 10 && s.charCodeAt(4) === 45 && s.charCodeAt(7) === 45) {
        const c = (i) => s.charCodeAt(i) - 48, y = c(0) * 1000 + c(1) * 100 + c(2) * 10 + c(3), m = c(5) * 10 + c(6), d = c(8) * 10 + c(9);
        for (let i = 0; i < 10; i++) if (i !== 4 && i !== 7 && !(c(i) >= 0 && c(i) <= 9)) return NaN;
        return make(y, m, d);
    }
    const g = ISO.exec(s.trim());
    return g ? make(Number(g[1]), Number(g[2]), g[3] === undefined ? 1 : Number(g[3]), timeOf(g, 4)) : NaN;
}
const slashed = (dayFirst) => (s) => { const g = SLASHED.exec(s.trim()); return g ? make(century(g[3]), Number(g[dayFirst ? 2 : 1]), Number(g[dayFirst ? 1 : 2]), timeOf(g, 4)) : NaN; };
const named = (s) => {
    let g = DAY_FIRST.exec(s.trim());
    if (g) return make(century(g[3]), NAMES.indexOf(g[2].toLowerCase()) + 1, Number(g[1]), timeOf(g, 4));
    g = NAME_FIRST.exec(s.trim());
    return g ? make(Number(g[3]), NAMES.indexOf(g[1].toLowerCase()) + 1, Number(g[2]), timeOf(g, 4)) : NaN;
};

/**
 * The form dates are written in, told from many texts: `{ parse, form, why,
 * ambiguous }`, or null where the first few are not dates. `dayFirst` settles
 * 3/4/2024; without it a day past 12 anywhere does, and if there is none the
 * month is taken first and `ambiguous` is true.
 */
export function detectDates(texts, dayFirst) {
    const some = [];
    for (const s of texts) { if (s) some.push(s); if (some.length >= 5000) break; }
    if (!some.length) return null;
    const few = some.slice(0, 20), most = (f) => few.filter((s) => f.test(s.trim())).length * 2 > few.length;
    if (most(ISO)) {
        // "2024.11" and "2024-5" may be numbers or codes: a date without a day needs a dash and two digits.
        if (few.some((s) => /^\d{4}[-/.]\d{1,2}$/.test(s.trim()) && !/^\d{4}-\d{2}$/.test(s.trim()))) return null;
        return { parse: parseISO, form: 'year-month-day', why: `written year-month-day, as "${few[0]}"`, ambiguous: false };
    }
    if (most(SLASHED)) {
        let a = null, b = null;
        for (const s of some) { const g = SLASHED.exec(s.trim()); if (!g) continue; if (Number(g[1]) > 12) a = s; if (Number(g[2]) > 12) b = s; if (a && b) break; }
        if (dayFirst === undefined && a && b) return { parse: slashed(false), form: 'month/day/year', why: `"${a}" can only have its day first and "${b}" only its month: two forms are mixed`, ambiguous: true };
        const first = dayFirst !== undefined ? dayFirst : !!a, form = first ? 'day/month/year' : 'month/day/year';
        if (dayFirst !== undefined) return { parse: slashed(first), form, why: `read as ${form}, as asked`, ambiguous: false };
        if (a || b) return { parse: slashed(first), form, why: `${form}, since "${a || b}" can be nothing else`, ambiguous: false };
        return { parse: slashed(false), form, why: `taken as month/day/year, but no day is past 12, so "${few[0]}" may as well be day/month; say dayFirst: true or false`, ambiguous: true };
    }
    if (few.filter((s) => !Number.isNaN(named(s))).length * 2 > few.length) return { parse: named, form: 'with the month by name', why: `the month is written by name, as in "${few[0]}"`, ambiguous: false };
    return null;
}
