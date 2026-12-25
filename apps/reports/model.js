// apps/reports/model.js: a report as what a person has said of it, in plain data that is saved as it is,
// and lib/report's report made of that and a table.
//
//     { table: 'visits.csv', title, subtitle, author, intro, about, claims: ['...'], columns: { wait: { label, unit } },
//       rows: 'visit', drawn: null, questions: [{ about: 'wait', by: 'clinic' }] }
//
// A question is of one column, and mostly by another; what kind it is follows from what the two hold.

import { compare, relate, report, share, spread, trend } from '/lib/report/index.js';

const isNumber = (c) => ['f64', 'f32', 'i32'].includes(c.type);
const different = (c, most) => { const seen = new Set(); for (let i = 0; i < c.length && seen.size <= most; i++) if (!c.isNull(i)) seen.add(c.get(i)); return seen.size; };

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
    return report(table, { ...Object.fromEntries(text.map((k) => [k, doc[k]])), columns, claims: (doc.claims || []).filter((c) => c.trim()), ...(doc.drawn ? { design: { randomised: doc.drawn } } : {}), ...(doc.subject ? { subject: doc.subject } : {}), questions: doc.questions.map((q) => asked(q, table)) });
}
