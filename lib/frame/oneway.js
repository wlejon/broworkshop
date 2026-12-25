// lib/frame/oneway.js: one spelling for what is written in several, "North pier", "north pier" and "North pier ".
//
//     const { table, changed } = oneWay(t);     // changed: [{ column, from, to, rows }]
//
// Only capitals, spaces and Unicode's forms of one letter count as the same word; "St" and "Street" do not.
// The commonest spelling without spaces about it stays.
//
// A column of dates in which a few are written another way becomes dates, `to` then being a Date. "02/07/2026" is
// read only where one order of day and month can be meant: the other is no date, or lies outside the column's days.

import { detectDates } from './dates.js';

const plain = (v) => v.trim().toLowerCase().normalize('NFKC').replace(/\s+/g, ' ');

/** The texts of a column mostly of dates as times, a Map, and the ones `odd` among them; null where some cannot be told. */
function dates(texts) {
    const main = detectDates(texts);
    if (!main || main.ambiguous) return null;
    const times = new Map(), odd = [];
    let low = Infinity, high = -Infinity;
    for (const s of texts) { const t = main.parse(s); if (Number.isNaN(t)) odd.push(s); else { times.set(s, t); low = Math.min(low, t); high = Math.max(high, t); } }
    if (!odd.length || odd.length > times.size) return null;
    const ways = [true, false].map((dayFirst) => { const d = detectDates(odd, dayFirst); return d && odd.map(d.parse); }).filter((w) => w && !w.some(Number.isNaN));
    if (!ways.length) return null;
    const same = ways.length === 1 || ways[0].every((t, i) => t === ways[1][i]), within = ways.filter((w) => w.every((t) => t >= low && t <= high));
    const way = same ? ways[0] : within.length === 1 ? within[0] : null;
    if (!way) return null;
    odd.forEach((s, i) => times.set(s, way[i]));
    return { times, odd };
}

/** A table whose text columns have one spelling for each word, and what was changed for that. */
export function oneWay(table) {
    const changed = [], into = {};
    for (const name of table.names) {
        const c = table.columns.get(name);
        if (c.type !== 'string') continue;
        const count = new Map(), words = new Map(), to = new Map();
        for (let i = 0; i < c.length; i++) if (!c.isNull(i)) { const v = c.get(i); count.set(v, (count.get(v) || 0) + 1); }
        const d = dates([...count.keys()]);
        if (d) {
            into[name] = (r) => (d.times.has(r[name]) ? new Date(d.times.get(r[name])) : null);
            for (const s of d.odd) changed.push({ column: name, from: s, to: new Date(d.times.get(s)), rows: count.get(s) });
            continue;
        }
        for (const v of count.keys()) { const key = plain(v); if (!words.has(key)) words.set(key, []); words.get(key).push(v); }
        for (const same of words.values()) {
            if (!same[0].trim() || (same.length === 1 && same[0] === same[0].trim())) continue;
            const keep = [...same].sort((a, b) => (b === b.trim()) - (a === a.trim()) || count.get(b) - count.get(a))[0].trim();
            for (const v of same) if (v !== keep) { to.set(v, keep); changed.push({ column: name, from: v, to: keep, rows: count.get(v) }); }
        }
        if (to.size) into[name] = (r) => to.get(r[name]) ?? r[name];
    }
    return { table: changed.length ? table.derive(into) : table, changed };
}
