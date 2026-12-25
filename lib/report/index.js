// lib/report — a finished report from a table and questions: for each a figure,
// a sentence computed from the data with how sure it is, a table, and how it was
// worked out. As a page, HTML, PDF or slides. README.md has the whole of it.
//
//   import { report, compare, trend } from '/lib/report/index.js';
//   const r = report(rows, { title: 'Waiting', questions: [compare('wait', 'clinic'), trend('wait', 'day', { every: '1mo' })],
//       claims: ['Waits are longer in North than in South.'] });
//   print(r.text); print(r.review().text);
//   document.body.append(r.element); r.save('waiting.pdf'); r.save('waiting.pptx');

import { adjust } from '/lib/frame/index.js';
import { Context } from './context.js';
import { compareFinding, shareFinding, spreadFinding } from './groups.js';
import { relateFinding, trendFinding } from './lines.js';
import { checkClaim } from './claims.js';
import { review } from './review.js';
import { documentOf, elementOf, htmlOf, pdfOf } from './page.js';
import { options as slideOptions, slidesOf } from './slides.js';
import { list, num, plural } from './words.js';

export { checkClaim } from './claims.js';

// --- questions -------------------------------------------------------------------------------

const ask = (kind, answer, allowed) => (fields, options = {}) => {
    for (const k in options) if (!allowed.includes(k) && !['id', 'question', 'headline'].includes(k)) throw new Error(`report: ${kind}() has no option "${k}"; there are ${[...allowed, 'id', 'question', 'headline'].join(', ')}`);
    return { kind, answer, ...options, ...fields };
};
const asked = { compare: ask('compare', compareFinding, ['of', 'order']), share: ask('share', shareFinding, ['by', 'is', 'said', 'order']), spread: ask('spread', spreadFinding, []), trend: ask('trend', trendFinding, ['every', 'reduce', 'season', 'label']), relate: ask('relate', relateFinding, ['given', 'step']) };

/** Does a number differ between groups? `{ of: 'mean' | 'median', order }` */
export const compare = (value, by, options) => asked.compare({ value, by }, options);
/** What share of the rows is so, and does it differ between groups? `{ by, is, said, order }` */
export const share = (value, options) => asked.share({ value }, options);
/** How is a number spread? */
export const spread = (value, options) => asked.spread({ value }, options);
/** Does a number change over time? `{ every, reduce, season }`; with null for the number and `reduce: 'count'`, rows are counted. */
export const trend = (value, over, options) => asked.trend({ value, over }, options);
/** Does a number go with another? `{ given: [columns taken into account], step }` */
export const relate = (value, other, options) => asked.relate({ value, with: other }, options);

// --- the report ---------------------------------------------------------------------------------

const OPTIONS = ['title', 'subtitle', 'author', 'date', 'intro', 'about', 'notes', 'questions', 'claims', 'columns', 'design', 'subject', 'rows'];
const lines = (x) => (x == null ? [] : [].concat(x));

/** report(data, { title, questions, claims, columns, design, subject, about, intro, ... }) */
export const report = (data, options) => new Report(data, options);

export class Report {
    constructor(data, options = {}) {
        for (const k in options) if (!OPTIONS.includes(k)) throw new Error(`report: no option "${k}"; there are ${OPTIONS.join(', ')}`);
        const questions = options.questions || [];
        if (!questions.length) throw new Error('report: `questions` is a list of compare(), share(), spread(), trend() and relate()');
        for (const q of questions) if (!q || typeof q.answer !== 'function') throw new Error('report: a question is made by compare(), share(), spread(), trend() or relate()');
        this.options = options; this.context = new Context(data, options); this.intro = lines(options.intro); this.about = lines(options.about);

        const ids = new Set();
        this.findings = questions.map((q) => {
            const f = q.answer(this.context, q), base = f.id || [q.value ?? 'rows', q.by || q.over || q.with].filter(Boolean).join('-');
            if (f.id && ids.has(f.id)) throw new Error(`report: two questions have the id "${f.id}"`);
            f.id = base;
            for (let k = 2; ids.has(f.id); k++) f.id = `${base}-${k}`;
            ids.add(f.id);
            return f;
        });
        // Of many tests some pass by chance: all of the report's are adjusted together.
        const tested = this.findings.filter((f) => f.p !== null), adjusted = adjust(tested.map((f) => f.p), 'holm');
        this.tests = tested.length;
        for (const f of this.findings) f.settle(f.p === null ? null : adjusted[tested.indexOf(f)], tested.length);
        this.setClaims(options.claims);
        this.used = new Set(questions.flatMap((q) => [q.value, q.by, q.over, q.with, ...(q.given || [])]).filter((k) => k != null));
    }

    /** Puts other claims in place of those there are, and says what is wrong with them. */
    setClaims(claims) { this.claims = lines(claims).map((c) => checkClaim(c, this.findings, this.context.chance)); this._element = null; return this.claims; }
    finding(id) { const f = this.findings.find((x) => x.id === id); if (!f) throw new Error(`report: no finding "${id}"; there are ${this.findings.map((x) => x.id).join(', ')}`); return f; }

    /** What lib/frame finds odd in the table. */
    get data() { return this._data || (this._data = this.context.table.profile()); }
    get dataWords() {
        const t = this.context.table, gaps = [...this.used].map((k) => [this.context.column(k).said, t.column(k).nullCount]).filter((g) => g[1]);
        return `${this.context.count(t.rowCount)}, of which the questions use ${plural(this.used.size, 'column')}. ${gaps.length ? `Missing: ${list(gaps.map(([k, n]) => `${k} in ${num(n)}`))}.` : 'None of these has a value missing.'}${lines(this.options.notes).map((n) => ` ${n}`).join('')}`;
    }
    get methodWords() {
        const out = ['A 95% interval holds the true value in 95 of 100 such studies; what lies in it fits the data.'];
        if (this.tests > 1) out.push(`A finding is called clear when chance alone would give one as large less than 5% of the time, all ${this.tests} tests of this report taken together (Holm's method).`);
        else if (this.tests) out.push('A finding is called clear when chance alone would give one as large less than 5% of the time.');
        out.push(this.context.chance ? `Chance decided ${this.context.column(this.context.chance).said}, so a clear difference between its groups may be put down to it. All else was observed, and shows only what goes together.` : 'The data were observed: they show what goes together, not what causes what.');
        return out;
    }

    /** Claims the numbers do not carry, and what weakens the rest: a list with `ok` and `text`. */
    review() { return review(this); }

    /** The whole of it to read as text. */
    get text() {
        const { options: o } = this, out = [o.title || 'Report'];
        if (o.subtitle) out.push(o.subtitle);
        out.push(...this.intro);
        if (this.claims.length) out.push('', 'In short', ...this.claims.map((c) => `- ${c.text}${c.faults.some((f) => f.severity === 'error') ? ' [not carried by the numbers]' : ''}`));
        for (const f of this.findings) out.push('', `${f.headline} (${f.id})`, f.sentence, ...f.cautions.map((c) => `! ${c.text}`), [f.table.columns, ...f.table.rows].map((r) => '  ' + r.join(' | ')).join('\n'));
        out.push('', ...this.about, this.dataWords, ...this.methodWords);
        return out.join('\n');
    }
    toJSON() { return { title: this.options.title || null, findings: this.findings, claims: this.claims.map(({ text, finding, says, faults }) => ({ text, from: finding && finding.id, says, faults })) }; }

    // --- as a page and as files ---
    /** A lib/prose document, to be changed further or shown by its editor. */
    document(options) { return documentOf(this, options); }
    /** The report on the page, its figures live; refused claims are struck through, with why. */
    get element() { return this._element || (this._element = elementOf(this)); }

    _stands(anyway) { const r = anyway ? null : this.review(); if (r && !r.ok) throw new Error(`report: not written, since the numbers do not carry all it says (\`anyway: true\` writes it with those claims struck through)\n${r.filter((f) => f.severity === 'error').map((f) => `${f.where}: ${f.what} ${f.remedy}`).join('\n')}`); }
    html({ anyway } = {}) { this._stands(anyway); return htmlOf(this); }
    /** PDF bytes, or with `path` the file: `{ path, size: 'A4', margins: '16mm', dpi }`. */
    pdf({ anyway, ...options } = {}) { this._stands(anyway); return pdfOf(this, options); }
    /** PowerPoint bytes, or with `path` the file. */
    slides({ anyway, path } = {}) {
        this._stands(anyway);
        if (!path) return bro.slides.toBytes(slidesOf(this), slideOptions(this));
        bro.slides.write(path, slidesOf(this), slideOptions(this));
        return path;
    }
    /** Writes what the path's ending says: .pdf, .pptx or .html. */
    save(path, options = {}) {
        const kind = path.split('.').pop().toLowerCase();
        if (kind === 'pdf') this.pdf({ ...options, path }); else if (kind === 'pptx') this.slides({ ...options, path }); else if (kind === 'html') require('fs').writeFileSync(path, this.html(options)); else throw new Error(`report: save as .pdf, .pptx or .html, not .${kind}`);
        return path;
    }
}
