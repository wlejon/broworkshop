// lib/survey/ask/survey.js: a questionnaire as plain data. `makeSurvey(spec)`
// checks what was written in code (text.js makes the same spec of a text) and
// settles it; `pathOf` follows the branches for one person's answers; and
// `checkAnswer` holds an answer to its question.

import { NONE, OTHER, clean, count, fail, hash, isObject, listed, same, short } from '../common.js';
import { meets, readCondition, settleCondition, testsOf } from './condition.js';
import { VERSIONS, bestDesign, cardDesign, pairDesign } from './design.js';

/** The kinds of question, and what each is for. */
export const KINDS = {
    choice: 'one answer of several', many: 'every answer that fits', scale: 'a place on a scale', grid: 'several statements on one scale',
    number: 'a number', text: 'an answer in their own words', rank: 'things put in order', pairs: 'which of two, several times',
    best: 'the best and the worst of a few, several times', cards: 'one of several offers, several times', note: 'something to read, with no answer',
};

const BOTH = {
    agree: ['Strongly disagree', 'Disagree', 'Somewhat disagree', 'Neither agree nor disagree', 'Somewhat agree', 'Agree', 'Strongly agree'],
    satisfied: ['Very dissatisfied', 'Dissatisfied', 'Somewhat dissatisfied', 'Neither satisfied nor dissatisfied', 'Somewhat satisfied', 'Satisfied', 'Very satisfied'],
    good: ['Very poor', 'Poor', 'Somewhat poor', 'Neither good nor poor', 'Somewhat good', 'Good', 'Very good'],
    likely: ['Very unlikely', 'Unlikely', 'Somewhat unlikely', 'Neither likely nor unlikely', 'Somewhat likely', 'Likely', 'Very likely'],
};
const FROM_NONE = {
    important: ['Not at all important', 'Slightly important', 'Moderately important', 'Very important', 'Extremely important'],
    much: ['Not at all', 'A little', 'Somewhat', 'Quite a lot', 'A great deal'],
    often: ['Never', 'Rarely', 'Sometimes', 'Often', 'Always'],
};
/** The names of the scales that need no labels of your own. */
export const SCALES = [...Object.keys(BOTH), ...Object.keys(FROM_NONE)];

/**
 * A scale: 'agree', 'agree 7', ['Bad', 'Fair', 'Good'], 'Bad | Fair | Good', or
 * '0 to 10 | Not at all | Completely', whose two labels stand at its ends.
 */
export function readScale(spec, none, faults, whose) {
    if (isObject(spec)) return { from: spec.from ?? 1, to: spec.to ?? spec.labels.length, labels: [...spec.labels], none: none ?? spec.none ?? null };
    const parts = Array.isArray(spec) ? spec.map(clean) : clean(spec).split('|').map(clean), done = (from, labels) => ({ from, to: from + labels.length - 1, labels, none: none ?? null });
    const range = /^(-?\d+)\s*(?:to|-|–)\s*(-?\d+)$/.exec(parts[0]);
    if (range) {
        const from = +range[1], n = +range[2] - from + 1, ends = parts.slice(1);
        if (n < 2 || n > 101) { faults.push(`${whose} has a scale from ${range[1]} to ${range[2]}; it needs 2 to 101 places`); return done(1, ['', '']); }
        if (![0, 2, 3, n].includes(ends.length)) faults.push(`${whose} has ${count(ends.length, 'label')} for ${n} places; give two for the ends, three with the middle, or one for each`);
        const labels = new Array(n).fill('');
        if (ends.length === n) return done(from, ends);
        if (ends.length > 1) { labels[0] = ends[0]; labels[n - 1] = ends[ends.length - 1]; }
        if (ends.length === 3) { if (n % 2) labels[(n - 1) / 2] = ends[1]; else faults.push(`${whose} has a label for the middle of a scale of ${n} places, which has none`); }
        return done(from, labels);
    }
    if (parts.length > 1) return done(1, parts);
    const named = /^([a-z]+)(?:\s+(\d))?$/i.exec(parts[0]), name = named?.[1].toLowerCase(), n = +(named?.[2] || 5);
    if (BOTH[name] && [4, 5, 7].includes(n)) return done(1, n === 7 ? [...BOTH[name]] : BOTH[name].filter((_, i) => ![2, 4].includes(i) && (n === 5 || i !== 3)));
    if (FROM_NONE[name] && n === 5) return done(1, [...FROM_NONE[name]]);
    faults.push(`${whose} has the scale "${parts[0]}"; there are ${listed(SCALES, 'and')} (5 places; the first four also 4 or 7), or give the labels with | between them`);
    return done(1, ['', '']);
}

const FIELDS = new Set(['id', 'kind', 'text', 'help', 'if', 'stopIf', 'must', 'background', 'shuffle', 'options', 'other', 'alone', 'least', 'most', 'scale', 'none', 'items', 'from', 'to', 'unit', 'whole', 'lines', 'top', 'size', 'times', 'attributes', 'neither', 'section']);
const NEEDS_ITEMS = { grid: 1, rank: 2, pairs: 3, best: 4 };

function makeQuestion(raw, place, faults) {
    const id = clean(raw.id) || `q${place + 1}`, whose = `question "${id}"`;
    if (!/^[A-Za-z]\w*$/.test(id)) faults.push(`${whose} needs a name of letters and digits, beginning with a letter`);
    for (const key of Object.keys(raw)) if (!FIELDS.has(key)) faults.push(`${whose} has "${key}", which no question has`);
    const kind = raw.kind || (raw.attributes ? 'cards' : raw.items ? 'grid' : raw.scale ? 'scale' : raw.options ? 'choice' : 'text');
    if (!KINDS[kind]) { faults.push(`${whose} is of the kind "${kind}"; there are ${listed(Object.keys(KINDS))}`); return null; }
    const q = { id, kind, text: clean(raw.text), help: clean(raw.help), must: !!raw.must, background: !!raw.background, shuffle: !!raw.shuffle, section: 0, ifText: raw.if, stopText: raw.stopIf };
    if (!q.text) faults.push(`${whose} has no words`);
    const twice = (list, what) => { const seen = new Set(); for (const t of list) { if (!t) faults.push(`${whose} has an empty ${what}`); else if (seen.has(t.toLowerCase())) faults.push(`${whose} has the ${what} "${t}" twice`); seen.add(t.toLowerCase()); } };
    if (kind === 'choice' || kind === 'many') {
        q.options = (raw.options || []).map(clean);
        if (raw.none) q.options.push(clean(raw.none === true ? "Don't know" : raw.none));
        q.other = raw.other === true ? 'Other' : clean(raw.other) || null;
        if (kind === 'many') {
            q.alone = [].concat(raw.alone || []).map(clean);
            for (const a of q.alone) if (!q.options.some((o) => same(o, a))) q.options.push(a);
            q.least = raw.least ?? 0; q.most = raw.most ?? null;
        }
        if (q.options.length + (q.other ? 1 : 0) < 2) faults.push(`${whose} needs at least two answers to choose from`);
        twice(q.options, 'answer');
    }
    if (kind === 'scale' || kind === 'grid') q.scale = readScale(raw.scale ?? 'agree', raw.none ? clean(raw.none === true ? "Don't know" : raw.none) : undefined, faults, whose);
    if (NEEDS_ITEMS[kind]) {
        q.items = (raw.items || []).map((t) => { const o = isObject(t) ? t : { text: t }, m = /^(.*?)\s*\(reversed\)$/i.exec(clean(o.text)); return { text: m ? m[1] : clean(o.text), reversed: !!(o.reversed || m) }; });
        if (q.items.length < NEEDS_ITEMS[kind]) faults.push(`${whose} needs at least ${count(NEEDS_ITEMS[kind], 'item')}`);
        twice(q.items.map((t) => t.text), 'item');
    }
    if (kind === 'number') { q.from = raw.from ?? null; q.to = raw.to ?? null; q.unit = clean(raw.unit); q.whole = raw.whole ?? true; q.none = raw.none ? clean(raw.none === true ? "Don't know" : raw.none) : null; if (q.from !== null && q.to !== null && !(q.from < q.to)) faults.push(`${whose} takes numbers from ${q.from} to ${q.to}, and there are none`); }
    if (kind === 'text') q.lines = Math.max(1, Math.min(20, raw.lines ?? 3));
    if (kind === 'rank') { q.top = raw.top ?? q.items.length; if (!(q.top >= 1 && q.top <= q.items.length)) faults.push(`${whose} asks for the first ${q.top} of ${q.items.length}`); }
    const seed = hash(`${id}|${(q.items || []).map((t) => t.text).join('|')}`), n = q.items?.length;
    if (kind === 'pairs' && n >= 3) { q.times = Math.min(raw.times ?? Math.min(12, (n * (n - 1)) / 2), (n * (n - 1)) / 2); q.design = pairDesign(n, q.times, seed); }
    if (kind === 'best' && n >= 4) {
        q.size = raw.size ?? 4; q.times = raw.times ?? Math.ceil((3 * n) / q.size);
        if (q.size < 3 || q.size > Math.min(6, n - 1)) faults.push(`${whose} shows ${q.size} at a time; it can be 3 to ${Math.min(6, n - 1)}`); else q.design = bestDesign(n, q.size, q.times, seed);
    }
    if (kind === 'cards') {
        q.attributes = (raw.attributes || []).map((a) => ({ name: clean(a.name), levels: (a.levels || []).map(clean) }));
        q.size = raw.size ?? 2; q.times = raw.times ?? 8; q.neither = raw.neither ? clean(raw.neither === true ? 'Neither of these' : raw.neither) : null;
        twice(q.attributes.map((a) => a.name), 'property');
        for (const a of q.attributes) { if (a.levels.length < 2) faults.push(`${whose} needs two values or more of "${a.name}"`); twice(a.levels, `value of "${a.name}"`); }
        if (q.attributes.length < 2) faults.push(`${whose} needs two properties or more; for one, ask for a choice`);
        else if (q.size < 2 || q.size > 5) faults.push(`${whose} shows ${q.size} offers at a time; it can be 2 to 5`);
        else if (q.attributes.every((a) => a.levels.length > 1)) q.design = cardDesign(q.attributes.map((a) => a.levels.length), q.size, q.times, hash(`${id}|${q.attributes.map((a) => a.name + a.levels.join()).join('|')}`));
    }
    if (kind === 'many' && (q.least > q.options.length || (q.most !== null && q.most < Math.max(1, q.least)))) faults.push(`${whose} asks for ${q.least} to ${q.most} answers of ${q.options.length}`);
    return q;
}

/**
 * The questionnaire, settled: `{ title, about, asker, contact, thanks,
 * anonymous, sections, questions }`, plain data. `spec` is `{ title, questions }`
 * or `{ title, sections: [{ title, if, questions }] }`; `anonymous` is true
 * (groups under 5 are never shown), or `{ least }`. All faults come at once, in
 * the `faults` of the error.
 */
export function makeSurvey(spec) {
    if (spec.settled) return spec;
    const faults = [], raw = spec.sections || [{ questions: spec.questions || [] }];
    const least = spec.anonymous ? Math.max(3, Math.round(spec.anonymous.least ?? 5)) : null;
    const s = { settled: true, title: clean(spec.title), about: clean(spec.about), asker: clean(spec.asker), contact: clean(spec.contact), thanks: clean(spec.thanks) || 'Thank you. Your answers are kept.', anonymous: least ? { least } : null, sections: [], questions: [] };
    if (!s.title) faults.push('the questionnaire has no title');
    const earlier = new Map(), settle = (text, whose, own) => {
        if (!text) return null;
        try { const known = own ? new Map([...earlier, [own.id, own]]) : earlier; return settleCondition(readCondition(text), known, faults, whose); } catch (e) { faults.push(`${whose}: ${e.why || e.message}`); return null; }
    };
    raw.forEach((part, k) => {
        s.sections.push({ title: clean(part.title), when: settle(part.if, `the part "${clean(part.title) || k + 1}"`), ifText: typeof part.if === 'string' ? clean(part.if) : '' });
        for (const r of part.questions || []) {
            const q = makeQuestion(r, s.questions.length, faults);
            if (!q) continue;
            if (earlier.has(q.id)) faults.push(`two questions are named "${q.id}"`);
            q.section = k; q.when = settle(q.ifText, `question "${q.id}"`); q.stop = settle(q.stopText, `the end after "${q.id}"`, q);
            q.ifText = typeof q.ifText === 'string' ? clean(q.ifText) : ''; q.stopText = typeof q.stopText === 'string' ? clean(q.stopText) : '';
            earlier.set(q.id, q); s.questions.push(q);
        }
    });
    if (!s.questions.some((q) => q.kind !== 'note')) faults.push('the questionnaire asks nothing');
    if (faults.length) fail(faults.length === 1 ? faults[0] : `${count(faults.length, 'thing')} to mend: ${faults.join('; ')}`, faults);
    return s;
}

export const questionOf = (s, id) => s.questions.find((q) => q.id === id) || fail(`there is no question "${id}"; there are ${listed(s.questions.map((q) => q.id))}`);

/**
 * The questions a person with these answers is asked, in order, and whether an
 * answer ended it: `{ asked, stopped }`. An answer to a question that is not on
 * the way (one gone back over) counts for nothing further on.
 */
export function pathOf(s, answers) {
    const asked = [], seen = {}, open = [];
    for (const q of s.questions) {
        open[q.section] ??= !s.sections[q.section].when || meets(s.sections[q.section].when, seen);
        if (!open[q.section] || (q.when && !meets(q.when, seen))) continue;
        asked.push(q);
        if (answers[q.id] !== undefined) seen[q.id] = answers[q.id];
        if (q.stop && meets(q.stop, seen)) return { asked, stopped: q.id };
    }
    return { asked, stopped: null };
}

const whole = (v, below) => Number.isInteger(v) && v >= 0 && v < below;

/** What is wrong with an answer, as a sentence for the person, or null. */
export function checkAnswer(q, a) {
    const own = (v) => isObject(v) && typeof v.other === 'string' && q.other, fits = (v) => q.options.includes(v) || own(v);
    const point = (v) => (q.scale.none && v === NONE) || (Number.isInteger(v) && v >= q.scale.from && v <= q.scale.to);
    switch (q.kind) {
        case 'choice': return fits(a) ? null : 'Please choose one of the answers.';
        case 'many': {
            if (!Array.isArray(a) || !a.every(fits) || new Set(a.map((v) => (isObject(v) ? OTHER : v))).size !== a.length) return 'Please choose among the answers.';
            const alone = a.find((v) => q.alone.includes(v));
            if (alone && a.length > 1) return `"${alone}" cannot go together with another answer.`;
            if (a.length < q.least && !alone) return `Please choose at least ${q.least}.`;
            return q.most && a.length > q.most ? `Please choose at most ${q.most}; you chose ${a.length}.` : null;
        }
        case 'scale': return point(a) ? null : 'Please choose a place on the scale.';
        case 'grid': return isObject(a) && Object.entries(a).every(([k, v]) => whole(+k, q.items.length) && point(v)) ? null : 'Please choose one place in each row.';
        case 'number': {
            if (q.none && a === NONE) return null;
            if (typeof a !== 'number' || !Number.isFinite(a)) return 'Please write a number.';
            if (q.whole && !Number.isInteger(a)) return 'Please write a whole number.';
            const range = q.from !== null && q.to !== null ? `between ${q.from} and ${q.to}` : q.from !== null ? `of ${q.from} or more` : `of ${q.to} or less`;
            return (q.from !== null && a < q.from) || (q.to !== null && a > q.to) ? `Please write a number ${range}.` : null;
        }
        case 'text': return typeof a === 'string' && a.length <= 5000 ? null : 'That is too long to be kept.';
        case 'rank': return Array.isArray(a) && a.length <= q.top && a.every((v) => whole(v, q.items.length)) && new Set(a).size === a.length ? null : `Please give each place, 1 to ${q.top}, to one thing alone.`;
        case 'pairs': return isObject(a) && whole(a.version, VERSIONS) && Array.isArray(a.picks) && a.picks.length === q.times && a.picks.every((p) => p === null || whole(p, 2)) ? null : 'Please choose one of the two each time.';
        case 'best': return isObject(a) && whole(a.version, VERSIONS) && Array.isArray(a.picks) && a.picks.length === q.times && a.picks.every((p) => p === null || (Array.isArray(p) && p.length === 2 && p.every((v) => whole(v, q.size)) && p[0] !== p[1])) ? null : 'Please choose one as the best and a different one as the worst each time.';
        case 'cards': return isObject(a) && whole(a.version, VERSIONS) && Array.isArray(a.picks) && a.picks.length === q.times && a.picks.every((p) => p === null || whole(p, q.size + (q.neither ? 1 : 0))) ? null : 'Please choose one each time.';
        default: return 'There is nothing to answer here.';
    }
}

/**
 * Holds one person's answers to the questionnaire: `{ answers, faults, blank }`.
 * `answers` are those to questions on their way; `faults` are `{ id, sentence }`;
 * `blank` are the questions they were asked and left.
 */
export function settleAnswers(s, given) {
    const faults = [], answers = {}, right = {};
    for (const [id, a] of Object.entries(given)) {
        const q = s.questions.find((x) => x.id === id);
        if (!q || a === undefined || a === null || a === '' || (Array.isArray(a) && !a.length)) continue;
        const wrong = checkAnswer(q, a);
        if (!wrong) right[id] = a;
        else faults.push({ id, sentence: wrong });
    }
    const { asked, stopped } = pathOf(s, right), blank = [];
    for (const q of asked) { if (q.kind === 'note') continue; if (right[q.id] !== undefined) answers[q.id] = right[q.id]; else if (!faults.some((f) => f.id === q.id)) { blank.push(q.id); if (q.must) faults.push({ id: q.id, sentence: 'This one needs an answer; what comes next depends on it.' }); } }
    const on = new Set(asked.map((q) => q.id));
    return { answers, faults: faults.filter((f) => on.has(f.id)), blank, stopped };
}

/** An answer in words. */
export function sayAnswer(q, a) {
    const one = (v) => (isObject(v) ? `${q.other}: ${v.other}` : v), at = (v) => (v === NONE ? q.scale.none : q.scale.labels[v - q.scale.from] || String(v));
    if (a === undefined) return '(left out)';
    if (q.kind === 'many') return a.map(one).join(', ');
    if (q.kind === 'choice') return one(a);
    if (q.kind === 'scale') return at(a);
    if (q.kind === 'grid') return Object.entries(a).map(([k, v]) => `${q.items[k].text}: ${at(v)}`).join('; ');
    if (q.kind === 'number') return a === NONE ? q.none : `${a}${q.unit ? ` ${q.unit}` : ''}`;
    if (q.kind === 'rank') return a.map((i, k) => `${k + 1}. ${q.items[i].text}`).join(', ');
    if (q.kind === 'text') return a;
    return `${a.picks.filter((p) => p !== null).length} of ${q.times} answered`;
}

/** What the branches leave to be doubted: conditions on answers that may be left out, and what nobody is asked. */
export function checkBranches(s) {
    const notes = [], named = new Map(s.questions.map((q) => [q.id, q]));
    for (const q of s.questions) for (const t of q.when ? testsOf(q.when) : []) {
        const on = named.get(t.q);
        if (!on.must && t.op !== 'unanswered' && !notes.some((n) => n.question === on.id)) notes.push({ question: on.id, kind: 'branch', severity: 'note', words: '', sentence: `What comes after "${short(on.text)}" depends on it, and it may be left out; whoever leaves it out is not asked "${short(q.text)}".`, remedy: 'Mark it "must" if everyone can answer it.' });
    }
    return notes;
}
