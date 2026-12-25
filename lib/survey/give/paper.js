// lib/survey/give/paper.js: the questionnaire on paper, and what came back on
// paper typed in. Every box has a small number beside it, and those are typed:
//
//   visits 2             the second answer
//   uses 1 3             the first and the third box
//   work 5: a bakery     the last box, and what was written beside it
//   staff 4 5 - 0        a row each; - for one left empty, 0 for "don't know"
//   order - 1 2          the place each thing was given
//   phone 3/1 2/4        best and worst of each set
//   why They close too early.

import { NONE, clean, count, esc, fail } from '../common.js';
import { sayCondition } from '../ask/condition.js';
import { settleAnswers } from '../ask/survey.js';
import { VERSIONS } from '../ask/design.js';
import { lengthOf } from '../ask/length.js';
import { promise } from './anonymity.js';

const STYLE = `.survey{font:11pt/1.4 system-ui,sans-serif;color:#111;background:#fff}.survey h1{font-size:19pt;line-height:1.2;margin:0 0 6pt}.survey h2{font-size:13pt;margin:16pt 0 6pt;break-after:avoid}
.survey .q{break-inside:avoid;margin:0 0 12pt}.survey .words{font-weight:600;margin:0 0 3pt}.survey .only{font-style:italic;margin:0 0 2pt}.survey .o{margin:2pt 0 2pt 10pt}.survey .b{display:inline-block;width:11pt;height:11pt;border:1.2pt solid #111;margin-right:4pt;vertical-align:-1.5pt}
.survey .r{border-radius:50%}.survey i{font-style:normal;font-size:7.5pt;color:#555;margin-right:5pt}.survey .w{border-bottom:0.8pt solid #555;height:20pt;margin:0 0 0 10pt}.survey table{border-collapse:collapse;width:100%}.survey th{font-weight:400;font-size:8.5pt;line-height:1.2;padding:2pt;vertical-align:bottom}
.survey td{border-top:0.6pt solid #aaa;padding:4pt 2pt;text-align:center}.survey td:first-child{text-align:left;width:45%}.survey .small{font-size:9pt;color:#444}.survey .set{break-inside:avoid;margin:0 0 8pt}.survey .cards td{width:auto}.survey .q:last-child{margin-bottom:0}`;

const box = (n, round) => `<span class="b${round ? ' r' : ''}"></span><i>${n}</i>`;

function field(q, version) {
    const row = (cells, tag = 'td') => `<tr>${cells.map((c) => `<${tag}>${c}</${tag}>`).join('')}</tr>`, table = (head, rows, cls = '') => `<table class="${cls}">${head ? row(head, 'th') : ''}${rows.map((r) => row(r)).join('')}</table>`;
    if (q.options) return [...q.options.map((o) => esc(o)), ...(q.other ? [`${esc(q.other)}: ______________________________`] : [])].map((o, i) => `<div class="o">${box(i + 1, q.kind === 'choice')}${o}</div>`).join('');
    if (q.scale) {
        const { from, labels, none } = q.scale, heads = [...labels.map((l, i) => esc(l) || String(from + i)), ...(none ? [esc(none)] : [])], cells = [...labels.map((_, i) => box(from + i, true)), ...(none ? [box(from <= 0 ? 'x' : 0, true)] : [])];
        return q.kind === 'grid' ? table(['', ...heads], q.items.map((t) => [esc(t.text), ...cells])) : `<table class="cards">${row(heads, 'th')}${row(cells)}</table>`;
    }
    if (q.kind === 'number') return `<div class="o">____________ ${esc(q.unit)}${q.none ? ` &nbsp; ${box('x')}${esc(q.none)}` : ''}</div>`;
    if (q.kind === 'text') return '<div class="w"></div>'.repeat(q.lines);
    if (q.kind === 'rank') return `<p class="small">Write 1 beside the first, and so on to ${q.top}.</p>${q.items.map((t) => `<div class="o">_____ ${esc(t.text)}</div>`).join('')}`;
    const design = q.design[version];
    if (q.kind === 'pairs') return table(null, design.map((p, k) => [`<span class="small">${k + 1}.</span>`, ...p.map((i, side) => `${box(side + 1, true)}${esc(q.items[i].text)}`)]), 'cards');
    if (q.kind === 'best') return design.map((set, k) => `<div class="set">${table([`<span class="small">${k + 1}.</span>`, 'Most', 'Least'], set.map((i, at) => [esc(q.items[i].text), box(at + 1, true), box(at + 1, true)]))}</div>`).join('');
    return design.map((set, k) => `<div class="set">${table([`<span class="small">${k + 1}.</span>`, ...set.map((_, at) => `Offer ${at + 1}`), ...(q.neither ? [''] : [])], [...q.attributes.map((a, j) => [esc(a.name), ...set.map((card) => esc(a.levels[card[j]])), ...(q.neither ? [''] : [])]), ['Your choice', ...set.map((_, at) => box(at + 1, true)), ...(q.neither ? [`${box(set.length + 1, true)}${esc(q.neither)}`] : [])]])}</div>`).join('');
}

/** The questionnaire on paper as HTML; `version` (1 to 12) is which sets of pairs, bests and cards it shows. */
export function paper(s, { version = 1 } = {}) {
    if (!(version >= 1 && version <= VERSIONS)) fail(`there are versions 1 to ${VERSIONS}, not ${version}`);
    const asked = s.questions.filter((q) => q.kind !== 'note'), number = new Map(asked.map((q, i) => [q.id, i + 1])), of = (id) => s.questions.find((q) => q.id === id), only = (tree) => (tree ? `<p class="only">Only if ${esc(sayCondition(tree, (q) => `question ${number.get(q.id)}`, of))}:</p>` : '');
    const parts = s.sections.map((part, k) => {
        const list = s.questions.filter((q) => q.section === k);
        return list.length ? `${part.title ? `<h2>${esc(part.title)}</h2>` : ''}${only(part.when)}${list.map((q) => (q.kind === 'note' ? `<p>${esc(q.text)}</p>` : `<div class="q">${only(q.when)}<p class="words">${number.get(q.id)}. ${esc(q.text)} <i>${q.id}</i></p>${q.help ? `<p class="small">${esc(q.help)}</p>` : ''}${q.kind === 'many' ? `<p class="small">${q.most ? `Tick up to ${q.most}.` : 'Tick all that fit.'}</p>` : ''}${field(q, version - 1)}${q.stop ? `<p class="only">If ${esc(sayCondition(q.stop, (x) => `question ${number.get(x.id)}`, of))}, stop here.</p>` : ''}</div>`)).join('')}` : '';
    });
    const designed = s.questions.some((q) => q.design);
    return `<style>${STYLE}</style><div class="survey"><h1>${esc(s.title)}</h1>${s.about ? `<p>${esc(s.about)}</p>` : ''}<p>${esc(lengthOf(s, { ways: 100 }).told)} Leave out any question you do not want to answer. ${esc(promise(s))}${s.anonymous ? ' Do not write your name on it.' : ''}</p>${s.asker || s.contact ? `<p class="small">${esc([s.asker && `Asked by ${s.asker}.`, s.contact].filter(Boolean).join(' '))}</p>` : ''}${designed ? `<p class="small">Form ${version}</p>` : ''}${parts.join('')}<p>${esc(s.thanks)}</p></div>`;
}

/** Saves the paper as a PDF of A4 pages (or HTML, by the path's ending). */
export function savePaper(path, s, options = {}) {
    const html = paper(s, options);
    if (/\.html?$/i.test(path)) require('fs').writeFileSync(path, `<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(s.title)}</title><body>${html}</body></html>`);
    else if (/\.pdf$/i.test(path)) {
        const host = document.createElement('div');
        host.style.cssText = 'position:absolute;left:-20000px;top:0;width:690px';
        host.innerHTML = html;
        document.body.append(host);
        try { bro.pdf.print(host, { path, size: options.size || 'A4', margins: '15mm', title: s.title }); } finally { host.remove(); }
    } else fail(`a paper is saved as .pdf or .html, not as "${path}"`);
    return path;
}

/**
 * One person's paper, typed: a line for each question answered, its name and
 * then the numbers of the boxes (above). Gives the answers for `Answers.add`;
 * throws with every line that does not fit.
 */
export function typed(s, text, { version = 1 } = {}) {
    const answers = {}, faults = [];
    for (const line of String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
        const m = /^(\w+)\s+(.+)$/.exec(line), q = m && s.questions.find((x) => x.id === m[1]);
        if (!q || q.kind === 'note') { faults.push(`"${line}": no question of that name`); continue; }
        const [boxes, ...own] = m[2].split(':'), words = own.join(':').trim(), n = boxes.trim().split(/[\s,]+/), num = (v) => (v === '-' ? null : Number(v)), wrong = (why) => faults.push(`${q.id}: ${why}`);
        const option = (v) => { const i = num(v); return q.other && i === q.options.length + 1 ? { other: clean(words) } : q.options[i - 1] ?? (wrong(`there is no box ${v}; there are ${q.options.length + (q.other ? 1 : 0)}`), undefined); };
        const point = (v) => (q.scale.none && v === (q.scale.from <= 0 ? 'x' : '0') ? NONE : num(v)), times = (list) => { if (list.length !== q.times) wrong(`${count(list.length, 'choice')} for ${q.times} sets; write - for one left empty`); return { version: version - 1, picks: list }; };
        const less = (v) => (num(v) === null ? null : num(v) - 1);
        switch (q.kind) {
            case 'choice': answers[q.id] = option(n[0]); break;
            case 'many': answers[q.id] = n.map(option); break;
            case 'scale': answers[q.id] = point(n[0]); break;
            case 'grid': if (n.length !== q.items.length) wrong(`${count(n.length, 'answer')} for ${q.items.length} rows; write - for one left empty`); answers[q.id] = Object.fromEntries(n.map((v, i) => [i, point(v)]).filter(([, v]) => v !== null)); break;
            case 'number': answers[q.id] = q.none && n[0] === 'x' ? NONE : Number(n[0]); break;
            case 'text': answers[q.id] = m[2]; break;
            case 'rank': { const places = n.map((v, i) => [num(v), i]).filter(([p]) => p !== null).sort((a, b) => a[0] - b[0]); if (new Set(places.map(([p]) => p)).size < places.length) wrong('one place was given twice'); answers[q.id] = places.map(([, i]) => i); break; }
            case 'best': answers[q.id] = times(n.map((v) => { const p = v.split('/').map(less); return p.length === 2 && !p.includes(null) ? p : null; })); break;
            default: answers[q.id] = times(n.map(less));
        }
    }
    if (faults.length) fail(faults.length === 1 ? faults[0] : `${count(faults.length, 'thing')} to look at again: ${faults.join('; ')}`, faults);
    const r = settleAnswers(s, answers);
    if (r.faults.length) fail(r.faults.map((f) => `${f.id}: ${f.sentence}`).join('; '), r.faults.map((f) => `${f.id}: ${f.sentence}`));
    return r.answers;
}
