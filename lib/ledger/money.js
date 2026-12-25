// lib/ledger/money.js: money that is exact, and days.
//
// An amount is a whole number of a currency's smallest unit (1250 for 12.50 EUR, 1250 for
// 1,250 JPY), held as a JavaScript integer; one too large to be exact throws. Rates, prices,
// quantities and percentages are decimals written as text ('0.9213'), worked with as
// fractions of BigInts. Nothing passes through a binary fraction.

/** Something that cannot be booked or read as it stands, said in a sentence. */
export class LedgerError extends Error {
    constructor(sentence) { super(sentence); this.name = 'LedgerError'; }
}
const fail = (s) => { throw new LedgerError(s); };

// ---- currencies ---------------------------------------------------------------------------

const DIGITS = { 0: 'BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX UYI VND VUV XAF XOF XPF', 3: 'BHD IQD JOD KWD LYD OMR TND', 4: 'CLF UYW' };
const KNOWN = new Map(Object.entries(DIGITS).flatMap(([n, l]) => l.split(' ').map((c) => [c, +n])));

/** Digits after the point: ISO 4217's for three letters, else what the book's `unit` lines say. */
export function digitsOf(currency, units) {
    if (units && units[currency] !== undefined) return units[currency];
    if (KNOWN.has(currency)) return KNOWN.get(currency);
    if (/^[A-Z]{3}$/.test(currency || '')) return 2;
    return fail(`'${currency}' is no currency known here; a line "unit ${currency} 2" says how many digits it has after the point.`);
}

// ---- exact arithmetic ---------------------------------------------------------------------

/** An integer that is still exact, or a throw. */
export function whole(n) {
    const v = typeof n === 'bigint' ? Number(n) : n;
    if (!Number.isSafeInteger(v)) fail(`${n} is not a whole number of the smallest unit that can be held exactly.`);
    return v;
}

export const power = (n) => 10n ** BigInt(n);

/** '0.9213', '-3' or a number that prints so, as [numerator, denominator]. */
export function fraction(text) {
    const m = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(String(text).trim());
    if (!m) fail(`'${text}' is not a decimal number.`);
    const n = BigInt(m[2] + (m[3] || ''));
    return [m[1] === '-' ? -n : n, power((m[3] || '').length)];
}

export const ROUNDINGS = {
    'half-up': 'halves away from zero', 'half-even': 'halves to the even digit', down: 'towards zero', up: 'away from zero',
};

/** n / d as a BigInt, rounded as `mode` says. */
export function roundDiv(n, d, mode = 'half-up') {
    if (!ROUNDINGS[mode]) fail(`There is no rounding '${mode}'; there are ${Object.keys(ROUNDINGS).join(', ')}.`);
    if (d === 0n) fail('Something is divided by nothing.');
    if (d < 0n) { n = -n; d = -d; }
    const neg = n < 0n, a = neg ? -n : n, r = a % d;
    let q = a / d;
    if (r !== 0n && (mode === 'up' || (mode === 'half-up' && 2n * r >= d) || (mode === 'half-even' && (2n * r > d || (2n * r === d && q % 2n === 1n))))) q += 1n;
    return neg ? -q : q;
}

/** An amount times n / d. */
export const scaled = (amount, n, d, mode) => whole(roundDiv(BigInt(amount) * n, d, mode));
/** An amount times a decimal. */
export function times(amount, factor, mode) { const [n, d] = fraction(factor); return scaled(amount, n, d, mode); }
/** So many percent of an amount. */
export function percentOf(amount, percent, mode) { const [n, d] = fraction(percent); return scaled(amount, n, d * 100n, mode); }
/** The part of an amount that is `percent` on top of the rest: the tax within a price. */
export function percentWithin(amount, percent, mode) { const [n, d] = fraction(percent); return scaled(amount, n, 100n * d + n, mode); }
/** quantity x price as an amount of a currency with `digits`. */
export function product(quantity, price, digits, mode) {
    const [a, b] = fraction(quantity), [c, d] = fraction(price);
    return whole(roundDiv(a * c * power(digits), b * d, mode));
}

/** Splits a total by weights; the parts always add up to it, each within one unit of its share. */
export function allocate(total, weights) {
    const all = weights.reduce((s, w) => s + BigInt(w), 0n);
    if (all === 0n) return weights.map((_, i) => (i ? 0 : total));
    let run = 0n, before = 0;
    return weights.map((w) => { run += BigInt(w); const upTo = scaled(total, run, all), part = upTo - before; before = upTo; return part; });
}

/** Adds amounts, checked. */
export const sum = (list, f = (v) => v) => whole(list.reduce((s, v) => s + f(v), 0));

// ---- written ------------------------------------------------------------------------------

/** '1,204.50' or '1204.50' as an amount. An integer given as a number is one already. */
export function amountOf(text, currency, units) {
    if (typeof text === 'number') return Number.isInteger(text) ? whole(text) : fail(`${text} is a binary fraction; write the amount as text, '${text}'.`);
    const s = String(text).trim(), digits = digitsOf(currency, units);
    if (!/^[+-]?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(s)) fail(`'${text}' is not an amount; write 1204.50 or 1,204.50.`);
    const [n, d] = fraction(s.replace(/,/g, '')), up = n * power(digits);
    if (up % d !== 0n) fail(`${text} has more digits after the point than ${currency} has (${digits}).`);
    return whole(up / d);
}

/** 120450 as '1,204.50'; without `group` '1204.50'. */
export function plain(amount, currency, units, group = true) {
    const digits = digitsOf(currency, units), s = String(Math.abs(whole(amount))).padStart(digits + 1, '0'), at = s.length - digits;
    let front = s.slice(0, at);
    if (group) front = front.replace(/\B(?=(\d{3})+$)/g, ',');
    return `${amount < 0 ? '-' : ''}${front}${digits ? `.${s.slice(at)}` : ''}`;
}
/** '1,204.50 EUR' */
export const money = (amount, currency, units) => `${plain(amount, currency, units)} ${currency}`;

/** For charts and spreadsheets, which know no other numbers: not to be added up and booked. */
export const asNumber = (amount, currency, units) => amount / 10 ** digitsOf(currency, units);

/** A fraction as a decimal text of at most `digits` after the point. */
export function decimal(n, d, digits = 6) {
    const s = roundDiv(n * power(digits), d), neg = s < 0n, t = String(neg ? -s : s).padStart(digits + 1, '0'), at = t.length - digits;
    const tail = t.slice(at).replace(/0+$/, '');
    return `${neg ? '-' : ''}${t.slice(0, at)}${tail ? `.${tail}` : ''}`;
}

// ---- days ---------------------------------------------------------------------------------

const two = (n) => String(n).padStart(2, '0');
export const isoOf = (y, m, d) => `${String(y).padStart(4, '0')}-${two(m)}-${two(d)}`;
export const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Whether it is a day there was or will be: '2026-02-29' is none. */
export function isDay(text) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    return !!m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= lastDay(+m[1], +m[2]);
}
export const day = (text) => (isDay(text) ? text : fail(`'${text}' is not a day; write 2026-03-31.`));
export const dayNumber = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5;
export function dayAt(n) { const d = new Date(n * 864e5); return isoOf(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); }
export const addDays = (iso, n) => dayAt(dayNumber(iso) + n);
export const daysBetween = (a, b) => dayNumber(b) - dayNumber(a);
/** The same day of another month, or that month's last; `anchor` is the day aimed at. */
export function addMonths(iso, n, anchor = +iso.slice(8, 10)) {
    const k = +iso.slice(0, 4) * 12 + +iso.slice(5, 7) - 1 + n, y = Math.floor(k / 12), m = k - y * 12 + 1;
    return isoOf(y, m, Math.min(anchor, lastDay(y, m)));
}
export const monthStart = (iso) => `${iso.slice(0, 7)}-01`;
export const monthEnd = (iso) => addDays(addMonths(monthStart(iso), 1), -1);

const EVERY = { month: 1, quarter: 3, year: 12 };
/** The months, quarters or years from one day to another: [{ from, to, label }]. The first and last may be cut. */
export function periods(from, to, every = 'month', yearStart = '01-01') {
    if (!EVERY[every]) fail(`There is no period '${every}'; there are month, quarter and year.`);
    const step = EVERY[every], out = [];
    let at = every === 'month' ? monthStart(from) : `${from.slice(0, 4)}-${yearStart}`;
    while (at > from) at = addMonths(at, -12);
    while (addMonths(at, step) <= from) at = addMonths(at, step);
    for (; at <= to; at = addMonths(at, step)) {
        const end = addDays(addMonths(at, step), -1), first = at < from ? from : at, y = at.slice(0, 4);
        const label = every === 'month' ? at.slice(0, 7) : every === 'year' ? (yearStart === '01-01' ? y : `${y}/${end.slice(2, 4)}`) : `${y} Q${Math.floor((dayNumber(at) - dayNumber(yearOf(at, yearStart).from) + 45) / 91) + 1}`;
        out.push({ from: first, to: end > to ? to : end, label });
    }
    return out;
}
/** The book's year a day is in. */
export function yearOf(iso, yearStart = '01-01') {
    let from = `${iso.slice(0, 4)}-${yearStart}`;
    if (from > iso) from = addMonths(from, -12);
    return { from, to: addDays(addMonths(from, 12), -1) };
}

// ---- words --------------------------------------------------------------------------------

export function listed(items, most = 6) {
    const l = items.length > most ? [...items.slice(0, most - 1), `${items.length - most + 1} more`] : items;
    return l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`;
}
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Letters and digits in lower case, accents off: for comparing names. */
export const simple = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Numbers from 0 to 1 that are the same for the same seed. */
export function dice(seed = 1) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
