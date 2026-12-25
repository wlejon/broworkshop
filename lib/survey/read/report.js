// lib/survey/read/report.js: the whole questionnaire read, question by question,
// as data, as sentences, as figures, and as a report to be saved.

import { adjust } from '/lib/frame/hypothesis.js';
import { errorbar, figure, rule } from '/lib/figure/index.js';
import { HOW } from '../give/answers.js';
import { SurveyError, esc, fail, percent, round, short } from '../common.js';
import { conclude } from './conclude.js';
import { flat, table } from './tables.js';
import { offers, ranking } from './choices.js';
import { reliability } from './scales.js';
import { themes } from './open.js';

/**
 * Every question read.
 * @param {Answers} answers
 * @param {{ weights?: Object, by?: string, money?: string, themes?: { [question: string]: Object } }} [options] -
 *   `weights` of `rake`; `by` a question to compare groups by; `money` the property of cards that is an
 *   amount; `themes` groups of words of your own, for each question answered in own words
 * @returns {{ title, n, turnout, parts, may, mayNot, sentence, text }} a part is what `table`, `ranking`,
 *   `offers` or `themes` gives, a grid's with `fit` (reliability), or `{ id, text, refused }` where too few
 *   answered. `test.sure` allows for how many comparisons were made.
 */
export function read(answers, { weights = null, by = null, money = null, themes: own = {} } = {}) {
    const s = answers.survey, tried = (q, f) => { try { return f(); } catch (e) { if (!(e instanceof SurveyError)) throw e; return { id: q.id, kind: q.kind, text: q.text, refused: e.why }; } };
    const parts = s.questions.filter((q) => q.kind !== 'note').map((q) => tried(q, () => {
        if (q.kind === 'pairs' || q.kind === 'best') return ranking(answers, q.id, { weights });
        if (q.kind === 'cards') return { kind: 'cards', ...offers(answers, q.id, { weights, money: q.attributes.some((a) => a.name === money) ? money : null }) };
        if (q.kind === 'text') return themes(answers, q.id, { weights, themes: own[q.id] || {} });
        const t = table(answers, q.id, { weights, by: by && by !== q.id ? by : null });
        if (q.kind === 'grid' && q.items.length > 2) { const fit = tried(q, () => reliability(answers, q.id)); if (!fit.refused) { t.fit = fit; t.cautions.push(...fit.cautions); } }
        return t;
    }));
    const tests = parts.filter((p) => p.test), held = adjust(tests.map((p) => p.test.p), 'holm');
    tests.forEach((p, i) => { p.test.adjusted = held[i]; p.test.sure = held[i] < 0.05; if (p.test.p < 0.05 && !p.test.sure) p.cautions.push(`Among ${tests.length} comparisons a difference like this comes by chance often enough; do not count on it.`); });
    const turnout = answers.turnout(), { may, mayNot } = conclude(answers, parts, { weights });
    const out = { title: s.title, n: answers.count, how: HOW[answers.how], turnout, weighted: weights?.sentence ?? null, by, parts, may, mayNot, sentence: `${turnout.sentence} The people: ${HOW[answers.how]}.` };
    out.text = [out.title, out.sentence, out.weighted, ...parts.map((p) => `${p.text}\n  ${p.refused ? `Not shown: ${p.refused}.` : [p.sentence, p.fit?.sentence, ...p.cautions].filter(Boolean).join('\n  ')}`), `You may:\n  ${may.join('\n  ')}`, `You may not:\n  ${mayNot.join('\n  ')}`].filter(Boolean).join('\n\n');
    return out;
}

const label = (t) => short(t, 44);

/** The figure of one part of what `read` gives, a `figure` of lib/figure; null when there is nothing to draw. */
export function figureOf(part, options = {}) {
    if (part.refused) return null;
    const draw = (rows, x, more = {}) => (rows.length ? figure(rows, { x: { value: 'at', ...x }, y: { value: 'answer', label: '', domain: [...new Set(rows.map((r) => r.answer))] }, marks: [errorbar({ x1: 'low', x2: 'high' })], title: short(part.text, 90), alt: part.sentence, height: Math.min(900, 120 + 34 * Math.max(2, new Set(rows.map((r) => r.answer)).size)), ...more, ...options }) : null);
    const share = { label: 'Share, with its range', format: '%', domain: [0, null] };
    if (part.kind === 'pairs' || part.kind === 'best') return draw(part.items.map((t) => ({ answer: label(t.item), at: t.share, low: t.low, high: t.high })), { ...share, label: 'How often it would be taken from among all' });
    if (part.kind === 'cards') return draw(part.attributes.flatMap((a) => a.levels.map((l) => ({ answer: label(`${a.name}: ${l.level}`), at: l.worth, low: l.low, high: l.high }))), { label: 'Worth, within its property' }, { marks: [rule({ x: 0 }), errorbar({ x1: 'low', x2: 'high' })] });
    if (part.kind === 'text') return draw(part.groups.filter((g) => g.n).map((g) => ({ answer: label(g.name), at: g.share, low: g.low, high: g.high })), { ...share, label: 'Share of those who wrote' });
    const rows = flat(part).filter((r) => r.low === r.low).map((r) => ({ ...r, answer: label(r.answer), at: r.mean ?? r.share })), mean = rows.some((r) => r.mean !== undefined);
    // Groups with one mean each are the rows themselves; with a list each they are panels.
    if (part.groups && mean && !part.rows.length) return draw(rows.map((r) => ({ ...r, answer: r.group })), { label: 'Mean, with its range' });
    return draw(rows, mean ? { label: 'Mean, with its range' } : share, part.groups ? { facet: 'group' } : {});
}

const STYLE = `.read{font:11pt/1.45 system-ui,sans-serif;color:#16181d;background:#fff}.read h1{font-size:20pt;line-height:1.2;margin:0 0 6pt}.read h2{font-size:12.5pt;margin:16pt 0 4pt;break-after:avoid}.read p{margin:0 0 5pt}.read .fig{margin:6pt 0;break-inside:avoid}
.read table{border-collapse:collapse;font-size:9pt;margin:4pt 0}.read th{text-align:left;border-bottom:1px solid #8a8f9a;padding:3px 8px}.read td{border-bottom:1px solid #e4e6ea;padding:2px 8px}.read .n{text-align:right}.read tr{break-inside:avoid}.read .care{color:#6a4300}.read blockquote{margin:3pt 0 3pt 10pt;padding-left:8pt;border-left:2px solid #c3c8d2}`;

function numbers(p) {
    const range = (r) => (r.share !== undefined ? `${percent(r.low)} to ${percent(r.high)}` : `${round(r.low, 2)} to ${round(r.high, 2)}`);
    if (p.kind === 'cards') return p.attributes.flatMap((a) => a.levels.map((l) => ({ Property: a.name, Value: l.level, Worth: round(l.worth, 2), Range: `${round(l.low, 2)} to ${round(l.high, 2)}`, ...(l.inMoney ? { 'In money': round(l.inMoney.value, 2) } : {}) })));
    if (p.items) return p.items.map((t) => ({ Item: t.item, Share: percent(t.share), Range: range(t) }));
    if (p.kind === 'text') return p.groups.filter((g) => g.n).map((g) => ({ Group: g.name, People: g.n, Share: percent(g.share), Range: range(g) }));
    return flat(p).map((r) => ({ ...(r.group !== undefined ? { Group: r.group } : {}), Answer: r.answer, People: r.n, ...(r.share !== undefined ? { Share: percent(r.share) } : { Mean: round(r.mean, 2) }), Range: range(r) }));
}

/** The report as HTML for a page's body. */
export function report(all, { figures = true } = {}) {
    const list = (l) => `<ul>${l.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`, grid = (rows) => { if (!rows.length) return ''; const keys = Object.keys(rows[0]), cls = (k) => (typeof rows[0][k] === 'number' || k === 'Share' ? ' class="n"' : ''); return `<table><thead><tr>${keys.map((k) => `<th${cls(k)}>${esc(k)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${keys.map((k) => `<td${cls(k)}>${esc(r[k] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`; };
    const body = all.parts.map((p) => {
        if (p.refused) return `<h2>${esc(p.text)}</h2><p class="care">Not shown: ${esc(p.refused)}.</p>`;
        const fig = figures && figureOf(p, { title: '' }), svg = fig ? `<div class="fig">${fig.svg().replace(/<svg ([^>]*?)width="[^"]*" height="[^"]*"/, '<svg $1width="100%"')}</div>` : '', said = p.kind === 'text' ? p.groups.filter((g) => g.examples.length).map((g) => `<p>${esc(g.name)}</p>${g.examples.map((t) => `<blockquote>${esc(t)}</blockquote>`).join('')}`).join('') : '';
        return `<h2>${esc(p.text)}</h2><p>${esc(p.sentence)}</p>${p.fit ? `<p>${esc(p.fit.sentence)}${p.fit.remedy ? ` ${esc(p.fit.remedy)}` : ''}</p>` : ''}${svg}${grid(numbers(p))}${said}${p.cautions.map((c) => `<p class="care">${esc(c)}</p>`).join('')}`;
    }).join('');
    return `<style>${STYLE}</style><div class="read"><h1>${esc(all.title)}</h1><p>${esc(all.sentence)}</p>${all.weighted ? `<p>${esc(all.weighted)}</p>` : ''}<h2>What may be concluded</h2>${list(all.may)}<h2>What may not</h2>${list(all.mayNot)}${body}</div>`;
}

/** Saves what `read` gives, by the path's ending: .pdf, .html, .xlsx, .ods, .json or .txt. */
export function saveReport(path, all, options = {}) {
    const kind = path.split('.').pop().toLowerCase(), fs = require('fs');
    if (kind === 'json') fs.writeFileSync(path, JSON.stringify(all, null, 1));
    else if (kind === 'txt') fs.writeFileSync(path, all.text);
    else if (kind === 'html') fs.writeFileSync(path, `<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(all.title)}</title><body>${report(all, options)}</body></html>`);
    else if (kind === 'xlsx' || kind === 'ods') {
        const sheets = { About: [all.sentence, all.weighted, ...all.may.map((t) => `You may: ${t}`), ...all.mayNot.map((t) => `You may not: ${t}`)].filter(Boolean).map((t) => ({ [all.title]: t })) };
        for (const p of all.parts) { const rows = p.refused ? [{ 'Not shown': p.refused }] : numbers(p); if (rows.length) sheets[p.id.slice(0, 31)] = rows; }
        bro.sheet.from(sheets, { formulas: false }).save(path);
    } else if (kind === 'pdf') {
        const host = document.createElement('div');
        host.style.cssText = 'position:absolute;left:-20000px;top:0;width:690px';
        host.innerHTML = report(all, options);
        document.body.append(host);
        try { bro.pdf.print(host, { path, size: 'A4', margins: '15mm', title: all.title }); } finally { host.remove(); }
    } else fail(`a report is saved as .pdf, .html, .xlsx, .ods, .json or .txt, not .${kind}`);
    return path;
}
