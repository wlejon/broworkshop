// apps/scope/report.js — what was found, as a page: the recording, what study
// said, and whatever was compared, read by orders, filtered or tuned, each with its figures.
//
//   const r = reportOf({ rec, study, pair, orders, filter, loop, part: [0, 6] }, { title, note });
//   r.element;  r.save('pump.pdf');       // or .html
//
// The figures are drawn anew for paper. What is null has no section.

import { mark, node, text } from '/lib/prose/index.js';
import { fileOf, pageOf, pictureOf, printOf, tableNode } from '/lib/report/page.js';
import { spectrum, timeFigure } from '/lib/signal/index.js';
import { extremes, say, sayTime } from '/lib/signal/common.js';

const WIDE = 640, p = (...words) => node('paragraph', null, ...words), h = (level, words) => node('heading', { level }, words), styled = (style, words) => node('paragraph', { style }, words);

/** No more points than a figure can show, highest and lowest kept: { t, x }. */
function thinned(x, rate, from) {
    const cells = 1500, each = x.length / cells, t = [], y = [];
    if (each <= 2) return { t: Float64Array.from(x, (_, i) => from + i / rate), x: Float64Array.from(x) };
    for (let c = 0; c < cells; c++) { const a = Math.floor(c * each), [lo, hi] = extremes(x.subarray(a, Math.max(a + 1, Math.floor((c + 1) * each)))); t.push(from + (a + 0.25 * each) / rate, from + (a + 0.75 * each) / rate); y.push(lo, hi); }
    return { t: Float64Array.from(t), x: Float64Array.from(y) };
}

/** The sections there is something for: [{ title, words: [...], code, table, figures: [{ figure, caption }] }]. */
function sectionsOf({ rec, study, pair, orders, filter, loop, part }) {
    const out = [], [a, b] = part, i = Math.floor(a * rec.rate), x = rec.x.subarray(i, Math.min(rec.x.length, i + Math.min(2 ** 20, Math.ceil((b - a) * rec.rate)))), level = `Level${rec.unit ? ` (${rec.unit})` : ''}`;
    const line = thinned(x, rec.rate, a), trace = timeFigure(line.x, { rate: (line.t.length - 1) / ((line.t[line.t.length - 1] - line.t[0]) || 1), start: line.t[0], unit: rec.unit, title: 'The signal', width: WIDE, height: 230 }), figures = [{ figure: trace, caption: `${level} over time.` }];
    if (x.length >= 64) figures.push({ figure: spectrum(x, { rate: rec.rate, unit: rec.unit, segment: Math.min(8192, 2 ** Math.floor(Math.log2(x.length / 2))) }).figure({ width: WIDE, height: 280 }), caption: 'Its spectrum, with the interval that holds the true one 95 times in a hundred.' });
    out.push({ title: 'The recording', words: [`${rec.name}${rec.column ? `, ${rec.column}` : ''}: ${rec.x.length} samples at ${say(rec.rate, 6)} a second, ${sayTime(rec.seconds)} long${rec.gaps ? `, with ${rec.gaps} gap${rec.gaps > 1 ? 's' : ''} bridged by straight lines` : ''}.${b - a < 0.999 * rec.seconds ? ` What follows is of the part from ${say(a)} to ${say(b)} s.` : ''}`], figures });
    if (study) out.push({ title: study.question ? 'What was asked' : 'What is in it', asked: study.question, words: [study.question ? study.answer : study.about.text], list: study.findings.filter((f) => !study.question || !study.asked.includes(f)).map((f) => f.text), figures: study.findings.filter((f) => f.figure).slice(0, 5).map((f) => ({ figure: f.figure({ width: WIDE, height: 280 }), caption: f.text })) });
    if (pair) out.push({ title: `${pair.names[0]} and ${pair.names[1]} compared`, words: [pair.text], figures: [{ figure: pair.figure({ width: WIDE, height: 760 }), caption: 'What the two share, what becomes of the one in the other, and how well each delay fits.' }] });
    if (orders) out.push({ title: 'By orders', words: [orders.text], table: orders.lines.length ? { columns: ['Order', `Amplitude${rec.unit ? ` (${rec.unit})` : ''}`, 'Largest', 'At turns a minute', 'Which is (Hz)'], rows: orders.lines.slice(0, 8).map((l) => [say(l.order), say(l.amplitude), say(l.most.amplitude), say(60 * l.most.speed, 4), say(l.most.f)]) } : null, figures: [{ figure: orders.figure({ width: WIDE, height: 640 }), caption: 'Amplitude by orders, the strongest by speed, and the speed.' }, { figure: orders.map({ width: WIDE, height: 320 }), caption: 'Orders over time: what goes with the shaft lies level.' }] });
    if (filter) out.push({ title: 'The filter', words: [filter.check().text], code: filter.code, figures: [{ figure: filter.figure({ width: WIDE, height: 620 }), caption: 'What it lets through, how late, and its answer to a knock.' }] });
    if (loop) out.push({ title: 'The loop', words: [`The plant is (${loop.num.map((v) => say(v)).join(', ')}) over (${loop.den.map((v) => say(v)).join(', ')}), highest power of s first${loop.delay ? `, with ${sayTime(loop.delay)} of dead time` : ''}.`, loop.text], code: loop.code, figures: [{ figure: loop.simulated.figure({ width: WIDE, height: 420, title: 'A step, and then a push' }), caption: 'The answer to a step of the reference, and half way to a push at the plant\'s input.' }] });
    return out;
}

/** The report of what a desk holds. */
export function reportOf(found, { title = 'What was found', note = '', date = new Date() } = {}) {
    const sections = sectionsOf(found), figures = sections.flatMap((s) => s.figures.map((f) => f.figure)), day = date.toISOString().slice(0, 10);
    /** As a lib/prose document; `src(figure)` gives a figure's picture. */
    const doc = (src = () => '') => {
        let count = 0;
        return node('doc', null, [styled('Title', title), styled('Small', day), ...(note ? note.split(/\n\s*\n/).map((s) => p(s)) : []), ...sections.flatMap((s) => [
            h(1, s.title), ...(s.asked ? [styled('Asked', s.asked)] : []), ...s.words.map((w) => p(w)),
            ...(s.list && s.list.length ? [node('list', { kind: 'bullet' }, s.list.map((w) => node('item', null, p(w))))] : []),
            ...(s.code ? [node('code', { language: 'js' }, s.code)] : []), ...(s.table ? [tableNode(s.table)] : []),
            ...s.figures.map(({ figure, caption }) => { const { width, height } = figure.prepared.size; return node('figure', { src: src(figure), alt: caption, width, height }, text(`Figure ${++count}. `, [mark('strong')]), caption); }),
        ])]);
    };
    const r = {
        title, sections, figures, document: doc,
        get element() { return r.shown || (r.shown = pageOf(doc(), figures)); },
        html: () => fileOf(doc(pictureOf), title),
        pdf: (options) => printOf(doc(), figures, { ...options, title, date }),
        text: [title, note, ...sections.flatMap((s) => [`\n${s.title}`, ...(s.asked ? [s.asked] : []), ...s.words, ...(s.list || []), ...(s.code ? [s.code] : [])])].filter(Boolean).join('\n'),
        /** Writes the .pdf or .html the path's ending asks for. */
        save(path) {
            const kind = path.split('.').pop().toLowerCase();
            if (kind === 'pdf') r.pdf({ path }); else if (kind === 'html') require('fs').writeFileSync(path, r.html()); else throw new Error(`a report is saved as .pdf or .html, not .${kind}`);
            return path;
        },
    };
    return r;
}
