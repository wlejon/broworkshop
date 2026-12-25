// apps/data/units.js — columns in which more than one unit may be mixed: texts
// with different units after their numbers, a column that names the unit beside
// one of amounts, and numbers that lie in two clumps, or in one group, a known
// factor apart.

import { groupRows } from '/lib/frame/keys.js';
import { isNumber, percent, plural, say, show } from './about.js';

/** What a unit is in the first of its kind. */
export const UNITS = {
    weight: { kg: 1, g: 0.001, gr: 0.001, mg: 1e-6, t: 1000, lb: 0.45359237, lbs: 0.45359237, oz: 0.028349523125 },
    length: { m: 1, mm: 0.001, cm: 0.01, km: 1000, in: 0.0254, inch: 0.0254, '"': 0.0254, ft: 0.3048, "'": 0.3048, yd: 0.9144, mi: 1609.344, miles: 1609.344 },
    volume: { l: 1, ml: 0.001, cl: 0.01, dl: 0.1, gal: 3.785411784, 'm3': 1000 },
    time: { s: 1, sec: 1, ms: 0.001, min: 60, h: 3600, hr: 3600, hrs: 3600, d: 86400, days: 86400 },
};
/** Factors that turn up when two units were written into one column. */
const FACTORS = [[1e6, 'a million: thousands of thousands, or m² and km²'], [1000, 'a thousand: g and kg, m and km, or amounts in thousands'], [100, 'a hundred: cents, cm and m, or a share and a percent'], [60, 'sixty: minutes and hours'], [25.4, '25.4: mm and inches'], [10, 'ten: mm and cm'], [3.6, '3.6: m/s and km/h'], [3.28084, '3.28: feet and metres'], [2.54, '2.54: cm and inches'], [2.20462, '2.2: pounds and kg'], [1.609344, '1.61: km and miles']];
const factorOf = (ratio) => { const r = ratio < 1 ? 1 / ratio : ratio; return FACTORS.find(([f]) => Math.abs(Math.log(r / f)) < (f >= 100 ? 0.35 : f >= 10 ? 0.15 : 0.06)) || null; };

const MONEY = /^([$€£¥]|USD|EUR|GBP|JPY|CHF|CAD|AUD|NZD|NOK|SEK|DKK|PLN|CZK|HUF|CNY|INR|BRL|MXN|ZAR|KRW|SGD|HKD|TRY)?$/i;
const QUANTITY = /^\s*([$€£¥]|(?:USD|EUR|GBP|JPY|CHF|CAD|AUD|NZD|NOK|SEK|DKK|PLN|CZK|HUF|CNY|INR|BRL|MXN|ZAR|KRW|SGD|HKD|TRY)(?=\s?\d))?\s*[-+]?(?:\d[\d.,\s]*|\.\d+)\s*([$€£¥]|[°µ]?[A-Za-z]{1,6}[23²³]?|"|'|%)?\s*$/;
/** The unit in a text such as '12.5 kg' or '$4', '' for a bare number, null when it is no amount. */
export function unitIn(s) { const m = QUANTITY.exec(s); return m ? m[1] || m[2] || '' : null; }
/** The number in such a text. */
export const amountIn = (s) => { const t = /[-+]?(?:\d[\d.,\s]*|\.\d+)/.exec(s); return t ? Number(t[0].replace(/[\s,]/g, '')) : NaN; };

const middle = (v) => { const s = Float64Array.from(v).sort(); return s.length ? s[s.length >> 1] : NaN; };
const isMoney = (s) => /(price|amount|cost|total|revenue|sales|value|fee|paid|pay|salary|wage|budget|spend|balance)/i.test(s);

/** Findings `{ kind: 'units', column, level, message, rows, more }`; `more` says enough for a remedy. */
export function mixedUnits(table) {
    const out = [], n = table.rowCount;
    if (n < 8) return out;
    for (const [name, c] of table.columns) if (c.type === 'string' && c.dict.length > 1) inTexts(out, name, c);
    named(out, table);
    const texts = [...table.columns].filter(([, c]) => (c.type === 'string' || c.type === 'bool') && c.nullCount < n).map(([k, c]) => [k, groupRows([c], n)]).filter(([, g]) => g.size >= 2 && g.size <= 41);
    for (const [name, c] of table.columns) if (isNumber(c) && !/(^|_)(id|lat|lon|year)$/i.test(name)) { if (!byGroup(out, table, name, c, texts)) clumps(out, name, c); }
    return out;
}

function inTexts(out, name, c) {
    const counts = new Int32Array(c.dict.length), units = new Map();
    let there = 0, read = 0;
    for (let i = 0; i < c.length; i++) if (c.data[i] >= 0) { counts[c.data[i]]++; there++; }
    c.dict.forEach((s, i) => { if (!counts[i]) return; const u = unitIn(s); if (u === null) return; read += counts[i]; const k = u.toLowerCase(); if (!units.has(k)) units.set(k, { unit: u, rows: 0, code: i }); units.get(k).rows += counts[i]; });
    if (read < there * 0.6 || ![...units.keys()].some((u) => u !== '')) return;
    const list = [...units.values()].sort((a, b) => b.rows - a.rows), kind = Object.values(UNITS).find((k) => list.every((u) => u.unit === '' || k[u.unit.toLowerCase()] !== undefined));
    if (list.length < 2 || list.length > 12) return;
    // Letters after a number that are no unit known here may be house numbers and the like.
    const known = kind || list.every((u) => MONEY.test(u.unit) || u.unit === '%');
    // The first row in each unit shows what is meant.
    out.push({ kind: 'units', column: name, level: known ? 'high' : 'note', message: `amounts in several units: ${list.map((u) => `${say(u.rows)} ${u.unit ? `in ${u.unit}` : 'without one'}`).join(', ')}`, rows: list.slice(0, 5).map((u) => c.data.indexOf(u.code)), more: { how: 'text', units: list.map((u) => u.unit), factors: kind || null } });
}

/** A column that says the unit, or currency, of another. */
function named(out, table) {
    const names = table.names;
    names.forEach((name, at) => {
        const c = table.columns.get(name);
        if (c.type !== 'string' || !/(^|_|[a-z])(unit|units|uom|currency|curr|ccy)$/i.test(name)) return;
        const used = new Map();
        for (let i = 0; i < c.length; i++) if (c.data[i] >= 0) used.set(c.data[i], (used.get(c.data[i]) || 0) + 1);
        if (used.size < 2 || used.size > 60) return;
        const stem = name.replace(/_?(unit|units|uom|currency|curr|ccy)$/i, ''), money = /curr|ccy/i.test(name), numbers = names.filter((k) => isNumber(table.columns.get(k)));
        const of = numbers.filter((k) => (stem ? k.toLowerCase().startsWith(stem.toLowerCase()) : money ? isMoney(k) : false)), before = names[at - 1], columns = of.length ? of : numbers.includes(before) ? [before] : [];
        const words = [...used].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, m]) => `${say(m)} in ${c.dict[k]}`).join(', ');
        for (const k of columns) out.push({ kind: 'units', column: k, level: 'note', message: `${name} says its unit, and there are several (${words}): add it up only within one, or convert first`, more: { how: 'named', by: name, units: [...used.keys()].map((u) => c.dict[u]) } });
    });
}

/** One group whose numbers lie a known factor from all the others'. */
function byGroup(out, table, name, c, groups) {
    const v = c.toFloat64(), n = v.length;
    let some = 0;
    for (let i = 0; i < n; i++) if (v[i] > 0) some++;
    if (some < n * 0.6 || some < 20) return false;
    let best = null;
    for (const [by, g] of groups) {
        if (by === name) continue;
        const logs = Array.from({ length: g.size }, () => []);
        // A few thousand of each are enough for a middle.
        for (let i = 0; i < n; i++) if (v[i] > 0 && logs[g.codes[i]].length < 4000) logs[g.codes[i]].push(Math.log(v[i]));
        const told = logs.map((l, i) => { if (l.length < 5) return null; const s = Float64Array.from(l).sort(); return { i, mid: s[s.length >> 1], wide: s[Math.floor(s.length * 0.75)] - s[Math.floor(s.length * 0.25)], rows: l.length }; }).filter(Boolean);
        if (told.length < 2) continue;
        for (const x of told) {
            const others = told.filter((o) => o !== x), mid = middle(others.map((o) => o.mid)), far = x.mid - mid, spread = Math.max(x.wide, middle(others.map((o) => o.wide)), 0.05), apart = Math.max(...others.map((o) => Math.abs(o.mid - mid)));
            const f = factorOf(Math.exp(far));
            // Of only two groups either may be the odd one: the smaller is named.
            if (!f || Math.abs(far) < 1.5 * spread || Math.abs(far) < 2.5 * apart || (told.length === 2 && x.rows > others[0].rows)) continue;
            const strength = Math.abs(far) / spread;
            if (!best || strength > best.strength) best = { strength, by, value: table.columns.get(by).get(g.first[x.i]), f, far, x: Math.exp(x.mid), mid: Math.exp(mid), rows: [g.first[x.i]] };
        }
    }
    if (!best) return false;
    const { f, by, value, far, rows } = best;
    out.push({ kind: 'units', column: name, level: f[0] >= 10 || best.strength > 6 ? 'high' : 'note', message: `where ${by} is ${show(value)} the middle is ${show(best.x)}, elsewhere ${show(best.mid)}: about ${f[1]}`, rows, more: { how: 'group', by, value, factor: far > 0 ? 1 / f[0] : f[0] } });
    return true;
}

/** Numbers in two clumps with nothing between, a known factor apart. */
function clumps(out, name, c) {
    const v = c.toFloat64(), logs = [];
    for (let i = 0; i < v.length; i++) if (v[i] > 0) logs.push(Math.log(v[i]));
    if (logs.length < 40 || logs.length < v.length * 0.6) return;
    const s = Float64Array.from(logs).sort(), edge = Math.max(5, Math.ceil(s.length * 0.01));
    let gap = 0, at = 0;
    for (let i = edge; i <= s.length - edge; i++) if (s[i] - s[i - 1] > gap) { gap = s[i] - s[i - 1]; at = i; }
    // The gap must be wide beside what lies on either side of it, or a long tail would do.
    const low = s.subarray(0, at), high = s.subarray(at), wide = (l) => l[Math.floor(l.length * 0.95)] - l[Math.floor(l.length * 0.05)];
    if (gap < 1.2 || gap < 0.5 * Math.min(wide(low), wide(high))) return;
    const a = Math.exp(low[low.length >> 1]), b = Math.exp(high[high.length >> 1]), f = factorOf(b / a), cut = Math.exp((s[at - 1] + s[at]) / 2), few = low.length < high.length, rows = [];
    if (!f) return;
    for (let i = 0; i < v.length && rows.length < 5; i++) if (v[i] > 0 && v[i] < cut === few) rows.push(i);
    out.push({ kind: 'units', column: name, level: 'high', message: `two clumps with nothing between: ${plural(low.length, 'value')} about ${show(a)} and ${say(high.length)} (${percent(high.length, s.length)}) about ${show(b)}, apart by about ${f[1]}`, rows, more: { how: 'clumps', cut: Number(cut.toPrecision(2)), few: few ? 'low' : 'high', factor: few ? f[0] : 1 / f[0] } });
}
