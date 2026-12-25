// lib/report/review.js — what a careful reader would send a report back for:
// claims the numbers do not carry, and what weakens the numbers themselves.
//
// 'error' is what must not stand (files are not written while there is one),
// 'warning' what a reader has to be told, 'note' what is worth knowing.

import { checkClaim, overreach } from './claims.js';
import { num } from './words.js';

const RANK = { error: 0, warning: 1, note: 2 };

export function review(report) {
    const out = [], add = (f, where) => out.push({ fault: f.fault, severity: f.severity, what: f.what || f.text, where, remedy: f.remedy || '' });
    for (const [i, c] of report.claims.entries()) for (const f of c.faults) add(f, `claim ${i + 1}, "${c.text}"`);

    // Titles are read first and remembered longest; one that claims something is a claim.
    for (const k of ['title', 'subtitle']) if (report.options[k]) for (const f of titleFaults(report, report.options[k])) add(f, `the ${k}, "${report.options[k]}"`);
    for (const f of report.findings) if (f.asked.headline) for (const q of checkClaim({ text: f.asked.headline, from: f.id }, report.findings, report.context.chance).faults) add(q, `the headline of "${f.id}", "${f.asked.headline}"`);
    for (const p of report.intro) for (const f of overreach(p, null, report.context.chance)) add(f, `the introduction, "${p.length > 60 ? p.slice(0, 57) + '...' : p}"`);

    for (const f of report.findings) {
        for (const c of f.cautions) add(c, `"${f.id}"`);
        for (const q of f.figure.check()) if (q.severity !== 'note') add(q, `the figure of "${f.id}"`);
    }
    for (const w of report.data.warnings) if (w.level === 'high' && w.kind !== 'missing' && report.used.has(w.column)) add({ fault: 'data', severity: 'warning', text: `${w.message}.`.replace(/\.\.$/, '.'), remedy: 'Settle it in the table before the report is made, or say in `about` why it is right.' }, `column "${w.column}"`);
    if (report.data.duplicates.rows) add({ fault: 'data', severity: 'warning', text: `${num(report.data.duplicates.rows)} rows repeat an earlier one in every column.`, remedy: 'Drop them with table.distinct() unless they are different things.' }, 'the table');
    if (report.tests > 10) add({ fault: 'many-questions', severity: 'note', text: `${report.tests} questions were tested together; each has to be clearer for that to count.`, remedy: 'Ask fewer, the ones that matter.' }, 'the report');
    if (!report.about.length) add({ fault: 'unsourced', severity: 'note', text: 'Nothing says where the data come from.', remedy: 'Give `about`: who gathered them, when, and how the rows were chosen.' }, 'the report');

    out.sort((a, b) => RANK[a.severity] - RANK[b.severity]);
    Object.defineProperty(out, 'ok', { value: !out.some((f) => f.severity === 'error'), enumerable: false });
    Object.defineProperty(out, 'text', { value: out.length ? out.map((f) => `${f.severity}: ${f.where}: ${f.what}${f.remedy ? ` ${f.remedy}` : ''}`).join('\n') : 'Nothing to object to.', enumerable: false });
    return out;
}

function titleFaults(report, text) {
    const c = checkClaim(text, report.findings, report.context.chance);
    // A title may well claim nothing.
    return c.faults.filter((f) => f.fault !== 'unread');
}
