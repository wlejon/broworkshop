// format.js — how a view writes a number, and the check that it lost nothing.

/** Decimals a field shows by default: as many as the data carries. */
export function defaultDecimals(field) {
    return field && field.decimals ? field.decimals : 0;
}

/** A number as a view shows it: `decimals` places, thousands grouped unless `plain` (years). */
export function fmtNum(v, decimals, plain) {
    if (v == null || Number.isNaN(v)) return '';
    if (typeof v === 'bigint') return v.toLocaleString('en-US', { useGrouping: !plain });
    return Number(v).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: !plain });
}

/**
 * An axis tick, written exactly: "0.001", "12.5k", "1.25M". Rounding one to
 * two decimals would print the decades below 0.01 all as "0.00".
 */
export function tickText(v) {
    const a = Math.abs(v);
    const [unit, name] = a >= 1e9 ? [1e9, 'B'] : a >= 1e6 ? [1e6, 'M'] : a >= 1e4 ? [1e3, 'k'] : [1, ''];
    const n = +(v / unit).toPrecision(10);
    if (n !== 0 && Math.abs(n) < 1e-6) return n.toExponential().replace('e-', 'e−');
    return fmtNum(n, (String(n).split('.')[1] || '').length) + name;
}

// The stretch missing between two values present: for dates, the missing days
// themselves ("on the 14 days 2025-09-08 to 2025-09-21"). "Between the 7th and
// the 22nd" reads as if those two, which have data, were missing as well.
export function missingSpan(a, b) {
    const iso = /^\d{4}-\d{2}-\d{2}$/, day = 86400000;
    if (!iso.test(a) || !iso.test(b)) return `between ${a} and ${b}`;
    const from = Date.parse(a) + day, to = Date.parse(b) - day;
    if (to < from) return `between ${a} and ${b}`;
    const name = (t) => new Date(t).toISOString().slice(0, 10);
    const n = Math.round((to - from) / day) + 1;
    return n === 1 ? `on ${name(from)}` : `on the ${n} days ${name(from)} to ${name(to)}`;
}

/**
 * Distinct values vs distinct shown strings over `values`: when two values
 * show as one string the view has rounded away a difference in the data.
 */
export function precisionCheck(values, decimals) {
    const raw = new Set(), shown = new Set();
    for (const v of values) {
        if (v == null) continue;
        raw.add(Number(v));
        shown.add(fmtNum(v, decimals));
    }
    return { raw: raw.size, shown: shown.size };
}
