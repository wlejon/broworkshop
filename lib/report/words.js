// lib/report/words.js — numbers and names as sentences have them.
//
// A Writer remembers every number it writes, with what it is of, so that a
// claim made later can be held against them (claims.js).

const MINUS = '\u2212', MONEY = '$\u20ac\u00a3\u00a5';
export const POINTS = 'percentage points';

/** With thousands parted, `d` decimals and a true minus; never "−0". */
export function num(v, d = 0) {
    if (!Number.isFinite(v)) return v > 0 ? '\u221e' : v < 0 ? MINUS + '\u221e' : 'none';
    const s = Math.abs(v).toFixed(d), [a, b] = s.split('.'), t = a.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (b ? '.' + b : '');
    return v < 0 && Number(s) !== 0 ? MINUS + t : t;
}

/** The decimals a number deserves that is sure to within `half`: two digits of the doubt. */
export const decimals = (half) => (half > 0 && Number.isFinite(half) ? Math.max(0, Math.min(8, 1 - Math.floor(Math.log10(half)))) : 2);
/** The same for a share, in percent: whole ones unless it is sure to within two. */
export const shareDecimals = (half) => (half * 100 >= 2 || !(half > 0) ? 0 : half * 100 >= 0.2 ? 1 : 2);

export function withUnit(text, unit) {
    if (!unit) return text;
    if (unit === '%') return text + '%';
    if (MONEY.includes(unit[0])) return text[0] === MINUS ? MINUS + unit[0] + text.slice(1) + unit.slice(1) : unit[0] + text + unit.slice(1);
    return `${text} ${unit}`;
}

export const plural = (n, one, many = one + 's') => `${num(n)} ${n === 1 ? one : many}`;
export const cap = (s) => s && s[0].toUpperCase() + s.slice(1);
/** What a column is called that was given no name: `sold_at` is "Sold at". */
export const nameFor = (column) => cap(String(column).replace(/_/g, ' '));
/** As inside a sentence: "Waiting time" is "waiting time", but "CO2" and "GP visits" stay. */
export const low = (s) => (s && /^\p{Lu}(?!\p{Lu}|\d)/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
/** Whether a name is of several things: sales were, waiting time was. */
export const was = (name) => (/[^su]s$/i.test(name) ? 'were' : 'was');
export const list = (names, and = 'and') => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${and} ${names[names.length - 1]}`);
export const pText = (p) => (p < 0.001 ? 'p < 0.001' : `p = ${num(p, p < 0.1 ? 3 : 2)}`);

/** Writes numbers and keeps them: `said` is `{ v, kind, of }`, kind 'plain', 'share', 'points' or 'relative'. */
export class Writer {
    constructor(unit = null) {
        this.unit = unit; this.said = [];
        // What a difference of two is in: of percentages it is points.
        this.apart = unit === '%' ? POINTS : unit;
    }
    keep(v, kind = 'plain', of = null) { if (Number.isFinite(v)) this.said.push({ v, kind, of }); }
    kind(unit) { return unit === '%' ? 'share' : unit === POINTS ? 'points' : 'plain'; }
    /** A value; `of` names the group, or the pair `[a, b]`, it belongs to. */
    v(x, d, of, unit = this.unit) { this.keep(x, this.kind(unit), of); return withUnit(num(x, d), unit); }
    /** A difference, in the unit differences have. */
    diff(x, d, of) { return this.v(x, d, of, this.apart); }
    range(lo, hi, d, of, unit = this.unit) {
        this.keep(lo, this.kind(unit), of); this.keep(hi, this.kind(unit), of);
        return `${MONEY.includes((unit || ' ')[0]) || unit === '%' ? withUnit(num(lo, d), unit) : num(lo, d)} to ${withUnit(num(hi, d), unit)}`;
    }
    rangeDiff(lo, hi, d, of) { return this.range(lo, hi, d, of, this.apart); }
    share(x, d = 0, of) { this.keep(100 * x, 'share', of); return `${num(100 * x, d)}%`; }
    points(x, d = 0, of) { this.keep(100 * x, 'points', of); return `${num(100 * x, d)} ${POINTS}`; }
    /** How much greater something is than another, of the other. */
    relative(x, d = 0, of) { this.keep(100 * x, 'relative', of); return `${num(100 * Math.abs(x), d)}%`; }
    n(k, one, many) { this.keep(k); return one ? plural(k, one, many) : num(k); }
}
