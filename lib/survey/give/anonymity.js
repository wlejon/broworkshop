// lib/survey/give/anonymity.js: what an anonymous questionnaire promises, and
// the rules that keep it: small groups are never shown, nor can one be worked
// out from what is left; and rows given away single nobody out.

import { count, isObject, listed, percent } from '../common.js';

const LINKS = [[/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[e-mail address]'], [/\bhttps?:\/\/\S+|\bwww\.\S+/gi, '[address]'], [/(?:\+|\b)\d[\d ()/-]{7,}\d\b/g, '[number]'], [/(^|\s)@\w{2,}/g, '$1[account]']];

/** Words with addresses, telephone numbers and accounts taken out. Names stay: no rule finds them all. */
export const scrub = (text) => LINKS.reduce((t, [pattern, by]) => t.replace(pattern, by), String(text));

/** What is said to people before the first question, true of what this library keeps. */
export function promise(s, { codes = false } = {}) {
    const by = s.asker || 'whoever asks';
    if (!s.anonymous) return `Your answers are kept by ${by}${codes ? ', together with the code in your link, so it can be told who gave them' : ', with the day but without a name'}.`;
    return `Your answers are anonymous. ${codes ? 'The code in your link is only used to let each person answer once; it is not kept with your answers.' : 'Nothing that names you is kept with them.'} No time and no address of your device is kept, and nothing is shown of any group of fewer than ${s.anonymous.least} people.`;
}

/**
 * Which groups may not be shown, of `{ name: people }` whose total is known: those
 * under `least`, and, if what is hidden could be worked out from the total, the
 * next smallest too. A group of nobody is no secret and hides nothing.
 */
export function hiddenGroups(sizes, least) {
    const list = [...(sizes instanceof Map ? sizes : new Map(Object.entries(sizes)))].filter(([, n]) => n > 0).sort((a, b) => a[1] - b[1]);
    const hidden = new Set(), of = () => list.filter(([k]) => hidden.has(k)).reduce((t, [, n]) => t + n, 0);
    if (!least) return hidden;
    for (const [k, n] of list) if (n < least) hidden.add(k);
    // One group alone, or few people in all, is the total less the rest.
    for (const [k] of list) { if (!hidden.size || (hidden.size > 1 && of() >= least)) break; hidden.add(k); }
    return hidden;
}

const told = (a) => (a === undefined ? '' : isObject(a) ? '(other)' : Array.isArray(a) ? a.map((v) => (isObject(v) ? '(other)' : v)).join('|') : String(a));

/**
 * How many people their background answers single out: `{ alone, few, least,
 * people, by, sentence }`; `few` share theirs with fewer than `least`.
 */
export function singledOut(s, rows, least = s.anonymous?.least ?? 5) {
    const by = s.questions.filter((q) => q.background).map((q) => q.id), size = new Map(), key = (r) => by.map((id) => told(r.answers[id])).join('\u0001');
    for (const r of rows) size.set(key(r), (size.get(key(r)) || 0) + 1);
    const alone = rows.filter((r) => size.get(key(r)) === 1).length, few = rows.filter((r) => size.get(key(r)) < least).length;
    return { alone, few, least, people: rows.length, by, sentence: !by.length ? 'No question is marked "background", so nothing here says who somebody is.' : !few ? `Nobody is singled out by ${listed(by)}: every combination is shared by ${least} people or more.` : `${count(few, 'person', 'people')} of ${rows.length} (${percent(few / rows.length)}) share ${listed(by)} with fewer than ${least} others, and ${alone} with nobody; whoever knows them could find their answers in the rows.` };
}

/**
 * Rows that may be given away: background answers are taken out, one question
 * after another, of whoever shares them with fewer than `least`; own words are
 * left out unless asked for, and then scrubbed. `{ rows, blanked, sentence }`,
 * the rows in no order that means anything.
 */
export function release(s, rows, { least = s.anonymous?.least ?? 5, words = false } = {}) {
    const by = s.questions.filter((q) => q.background).map((q) => q.id), open = new Set(s.questions.filter((q) => q.kind === 'text').map((q) => q.id));
    const other = (v) => (isObject(v) && 'other' in v ? { other: words ? scrub(v.other) : '' } : v);
    const out = rows.map((r) => Object.fromEntries(Object.entries(r.answers).filter(([id]) => words || !open.has(id)).map(([id, a]) => [id, open.has(id) ? scrub(a) : Array.isArray(a) ? a.map(other) : other(a)])));
    let blanked = 0;
    for (let k = by.length; k > 0; k--) {
        const size = new Map(), key = (r) => by.slice(0, k).map((id) => told(r[id])).join('\u0001');
        for (const r of out) size.set(key(r), (size.get(key(r)) || 0) + 1);
        const small = out.filter((r) => size.get(key(r)) < least && r[by[k - 1]] !== undefined);
        for (const r of small) { delete r[by[k - 1]]; blanked++; }
    }
    // What was blanked may itself be a small group; then its members lose the rest as well.
    if (by.length) {
        for (let turn = 0; turn <= by.length; turn++) {
            const size = new Map(), key = (r) => by.map((id) => told(r[id])).join('\u0001');
            for (const r of out) size.set(key(r), (size.get(key(r)) || 0) + 1);
            const small = out.filter((r) => size.get(key(r)) < least && by.some((id) => r[id] !== undefined));
            if (!small.length) break;
            for (const r of small) for (const id of by) if (r[id] !== undefined) { delete r[id]; blanked++; }
        }
    }
    const order = out.map((r) => [JSON.stringify(r), r]).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([, r]) => r);
    return { rows: order, blanked, sentence: `${count(rows.length, 'row')}${blanked ? `, with ${count(blanked, 'background answer')} taken out so that nobody is singled out` : ''}${open.size ? words ? '; own words are in it, without addresses and numbers, but names may be: read them first' : '; own words are left out' : ''}.` };
}
