// apps/reports/model.js: a report as what a person has said of it, in plain data that is saved as it is,
// and lib/report's report made of that and a table.
//
//     { table: 'visits.csv', title, subtitle, author, intro, about, claims: ['...'], columns: { wait: { label, unit } },
//       rows: 'visit', drawn: null, questions: [{ about: 'wait', by: 'clinic' }] }
//
// A question is of one column, and mostly by another; what kind it is follows from what the two hold.

import { oneWay } from '/lib/frame/oneway.js';
import { num } from '/lib/report/words.js';
import { compare, relate, report, share, spread, trend } from '/lib/report/index.js';

const isNumber = (c) => ['f64', 'f32', 'i32'].includes(c.type);
const different = (c, most) => { const seen = new Set(); for (let i = 0; i < c.length && seen.size <= most; i++) if (!c.isNull(i)) seen.add(c.get(i)); return seen.size; };

/** A table with one spelling for each word, and its dates read; `spelt` says to the reader what was left out and what was taken for what. */
export function tidy(table) {
    const { table: t, changed } = oneWay(table), by = new Map(), some = (l, what) => (l.length > 3 ? [`So ${what} ${num(l.length - 3)} more.`] : []);
    const days = changed.filter((c) => c.to instanceof Date), day = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    for (const c of changed) if (!days.includes(c) && c.from.trim() !== c.to) { const k = `${c.column}\n${c.to}`; if (!by.has(k)) by.set(k, { to: c.to, from: new Set(), rows: 0 }); const g = by.get(k); g.from.add(c.from.trim()); g.rows += c.rows; }
    const names = [...by.values()], { above = [], total = false } = table.notes || {};
    const left = [...(above.length ? [`Above the names of the columns the file says "${above.slice(0, 3).join('", "')}"${above.length > 3 ? ` and ${num(above.length - 3)} more` : ''}.`] : []), ...(total ? ['The last row of the file is the sum of the others and is not counted.'] : [])];
    t.spelt = [...left, ...names.slice(0, 3).map((g) => `"${[...g.from].join('", "')}" (${num(g.rows)}) is counted as "${g.to}".`), ...some(names, 'are'), ...days.slice(0, 3).map((c) => `"${c.from}" is read as ${day(c.to)}.`), ...some(days, 'are')];
    return t;
}
/** What a column holds: 'number', 'date', 'yes' (or no), 'kind' (a few groups), or 'name' (too many, or one: nothing to ask by). */
export function roleOf(table, name) {
    const c = table.column(name);
    if (c.type === 'date') return 'date';
    if (c.type === 'bool') return 'yes';
    if (isNumber(c)) return /(^|_)(id|no|nr)$/i.test(name) ? 'name' : 'number';
    const n = different(c, 20);
    return n >= 2 && n <= 20 ? 'kind' : 'name';
}
/** The values of a column of kinds, the commonest first. */
export function kindsOf(table, name) {
    const c = table.column(name), n = new Map();
    for (let i = 0; i < c.length; i++) if (!c.isNull(i)) n.set(c.get(i), (n.get(c.get(i)) || 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]).map(([v]) => v);
}
/** The columns a question can be about, and those that one can be asked by. */
export const subjects = (table) => table.names.filter((k) => ['number', 'yes', 'kind'].includes(roleOf(table, k)));
export const reasons = (table, about) => table.names.filter((k) => k !== about && (roleOf(table, about) === 'number' ? ['kind', 'yes', 'date', 'number'] : ['kind', 'yes']).includes(roleOf(table, k)));

/** 'compare', 'relate', 'trend', 'share' or 'spread'. */
export function kindOf(q, table) {
    if (roleOf(table, q.about) !== 'number') return 'share';
    return !q.by ? 'spread' : { date: 'trend', number: 'relate' }[roleOf(table, q.by)] || 'compare';
}
function asked(q, table) {
    const { about, by } = q;
    switch (kindOf(q, table)) {
        case 'spread': return spread(about);
        case 'compare': return compare(about, by, q.of ? { of: q.of } : {});
        case 'relate': return relate(about, by, { ...(q.given && q.given.length ? { given: q.given } : {}), ...(q.step ? { step: q.step } : {}) });
        case 'trend': return trend(about, by, { every: q.every || spanOf(table, by), reduce: q.reduce || 'mean', ...(q.season ? { season: q.season } : {}) });
        default: return share(about, { ...(by ? { by } : {}), ...(q.is !== undefined && q.is !== null ? { is: q.is } : roleOf(table, about) === 'kind' ? { is: kindsOf(table, about)[0] } : {}), ...(q.said ? { said: q.said } : {}) });
    }
}
/** A span that makes 5 to 60 points of a column of dates. */
export function spanOf(table, name) {
    const c = table.column(name); let a = Infinity, b = -Infinity;
    for (let i = 0; i < c.length; i++) if (!c.isNull(i)) { const t = +c.get(i); if (t < a) a = t; if (t > b) b = t; }
    const days = (b - a) / 86400000;
    return days > 2200 ? '1y' : days > 160 ? '1mo' : days > 40 ? '1w' : '1d';
}

/** What to ask next: the first question of this column, then of the other numbers, that is not asked yet and has rows enough for an answer. */
export function nextQuestion(table, about, questions) {
    const groups = (k) => (k && roleOf(table, k) === 'kind' ? different(table.column(k), 20) : 21);
    for (const of of [about, ...subjects(table).filter((k) => k !== about && roleOf(table, k) === 'number')]) for (const by of [...reasons(table, of).sort((a, b) => groups(a) - groups(b)), null]) {
        const q = by ? { about: of, by } : { about: of };
        if (questions.some((o) => o.about === of && (o.by || null) === by)) continue;
        try { report(table, { questions: [asked(q, table)] }); return q; } catch { /* too few rows for it */ }
    }
    return { about };
}
/** Up to four questions about a column, to begin with. */
export function firstQuestions(table, about) {
    const order = ['date', 'kind', 'yes', 'number'], by = reasons(table, about).sort((a, b) => order.indexOf(roleOf(table, a)) - order.indexOf(roleOf(table, b))), out = [];
    for (const k of [...by, null]) {
        if (out.length === 4) break;
        const q = k ? { about, by: k } : { about };
        // What has too few rows or groups to answer is not asked.
        try { report(table, { questions: [asked(q, table)] }); out.push(q); } catch { /* another then */ }
    }
    return out;
}

/** The report of lib/report; it throws where a question cannot be answered. */
export function reportOf(doc, table) {
    const columns = {};
    for (const k in doc.columns || {}) { const c = Object.fromEntries(Object.entries(doc.columns[k]).filter(([, v]) => v && v.length)); if (table.names.includes(k) && Object.keys(c).length) columns[k] = c; }
    const text = ['title', 'subtitle', 'author', 'intro', 'about', 'rows'].filter((k) => doc[k]);
    return report(table, { ...(table.spelt && table.spelt.length ? { notes: table.spelt } : {}), ...Object.fromEntries(text.map((k) => [k, doc[k]])), columns, claims: (doc.claims || []).filter((c) => c.trim()), ...(doc.drawn ? { design: { randomised: doc.drawn } } : {}), ...(doc.subject ? { subject: doc.subject } : {}), questions: doc.questions.map((q) => asked(q, table)) });
}
