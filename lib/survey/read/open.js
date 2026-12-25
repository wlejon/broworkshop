// lib/survey/read/open.js: answers in people's own words, grouped by the words
// they use (English endings are taken off), with examples to read. The groups are
// of words and not of meanings: "loud" and "noise" are two groups until a theme
// says that they are one.

import { count, fail, percent, short } from '../common.js';
import { questionOf } from '../ask/survey.js';
import { scrub } from '../give/anonymity.js';
import { people, shareOf } from './tables.js';

const STOP = new Set(`a about above after again all almost also always am an and any are aren't as at be because been before being below between both but by came can can't cannot come could couldn't did didn't do does doesn't doing don't down during each either else enough etc even ever every far few for from further get gets getting give go goes going gone good got had hadn't has hasn't have haven't having he her here hers him his how however i i'd i'll i'm i've if in into is isn't it it's its itself just keep kind know less let like lot lots made make makes many may maybe me mean might more most much must my myself need needs never no none nor not nothing now of off often ok on once one only onto or other others our ours out over own perhaps please put quite rather really said same say see seem she should shouldn't so some something sometimes still such sure take than thank thanks that that's the their them then there there's these they they're thing things think this those though through time to too under until up us use used very want was wasn't way we we're well were weren't what when where which while who whole why will with within without won't would wouldn't yes yet you your yours`.split(/\s+/));

/** A word without its ending, so that "closing", "closed" and "closes" are one. */
export function stem(word) {
    let w = word.replace(/['’]s$/, '').replace(/['’]/g, '');
    if (w.length < 4) return w;
    w = w.replace(/ies$/, 'y').replace(/(ss|sh|ch|x|z)es$/, '$1').replace(/([^su])s$/, '$1');
    const cut = w.replace(/(?:ingly|edly|ing|ed|ly)$/, '');
    if (cut !== w && cut.length >= 3 && /[aeiouy]/.test(cut)) w = cut.replace(/([bdfgmnprt])\1$/, '$1');
    return w.length > 3 ? w.replace(/e$/, '') : w;
}
const wordsOf = (text) => (text.toLowerCase().match(/\p{L}[\p{L}'’-]*/gu) || []).filter((w) => w.length > 2 && !STOP.has(w.replace(/’/g, "'")));

/**
 * Own words, grouped.
 * @param {{ weights?: Object, themes?: Object, most?: number, examples?: number }} [options] - `themes` are
 *   groups of your own, `{ Noise: ['loud', 'noise', 'quiet'] }`, found first; the rest is grouped by its words
 * @returns {{ n, asked, groups, rest, sentence, cautions }} a group is `{ name, words, n, share, low, high, examples,
 *   given }`; somebody who speaks of two things is in both. Examples have no addresses and numbers in them, and of
 *   an anonymous questionnaire come only from groups large enough to be shown
 */
export function themes(answers, id, { weights = null, themes: given = {}, most = 12, examples = 3 } = {}) {
    const { rows, w, s, least, left } = people(answers, weights), q = questionOf(s, id);
    if (q.kind !== 'text') fail(`"${id}" is not answered in people's own words`);
    const docs = rows.map((r, i) => ({ text: r.answers[id], w: w[i] })).filter((d) => d.text).map((d) => ({ ...d, words: wordsOf(d.text) })), n = docs.length;
    if (n < Math.max(1, least)) fail(n ? `only ${count(n, 'person', 'people')} wrote something for "${id}"; of fewer than ${least} nothing is shown` : `nobody wrote anything for "${id}"`);
    const found = new Map(), shapes = new Map();
    docs.forEach((d, i) => { d.stems = new Set(d.words.map((word) => { const k = stem(word); const shape = shapes.get(k) || new Map(); shape.set(word, (shape.get(word) || 0) + 1); shapes.set(k, shape); return k; })); for (const k of d.stems) { if (!found.has(k)) found.set(k, new Set()); found.get(k).add(i); } });
    const shown = (k) => [...shapes.get(k)].sort((a, b) => b[1] - a[1])[0][0], size = Math.max(least, 2, Math.ceil(n * 0.02)), ws = docs.map((d) => d.w), taken = new Set();
    const group = (name, stems, own) => {
        const at = new Set(stems.flatMap((k) => [...(found.get(k) || [])]));
        if (!at.size) return own ? { name, words: [], n: 0, share: 0, low: 0, high: 0, examples: [], given: true } : null;
        // The plainest first: many of the group's words in few of one's own.
        const plain = [...at].map((i) => ({ i, score: stems.filter((k) => docs[i].stems.has(k)).length / Math.sqrt(4 + docs[i].words.length) })).sort((a, b) => b.score - a.score || a.i - b.i), some = [];
        if (at.size >= size) for (const { i } of plain) { const t = short(scrub(docs[i].text), 200); if (some.length < examples && !some.some((x) => x.toLowerCase() === t.toLowerCase())) some.push(t); }
        const small = least && at.size < least;
        return { name, words: stems.filter((k) => found.has(k)).map(shown), n: small ? null : at.size, ...(small ? { share: null, low: null, high: null } : shareOf(docs.map((_, i) => at.has(i)), ws, left)), examples: some, given: own, at };
    };
    const own = Object.entries(given).map(([name, list]) => { const stems = [...new Set(list.map((x) => stem(x.toLowerCase())))]; stems.forEach((k) => taken.add(k)); return group(name, stems, true); });
    // Words that go together, joined two groups at a time while the closest two still share enough people.
    let clusters = [...found].filter(([k, at]) => !taken.has(k) && at.size >= size && at.size < n * 0.6).sort((a, b) => b[1].size - a[1].size).slice(0, 120).map(([k]) => [k]);
    const near = new Map(), likeness = (a, b) => { const key = a < b ? `${a} ${b}` : `${b} ${a}`; if (!near.has(key)) { const A = found.get(a), B = found.get(b); let both = 0; for (const i of A) if (B.has(i)) both++; near.set(key, both / (A.size + B.size - both)); } return near.get(key); };
    for (;;) {
        let best = 0.3, pair = null;
        for (let i = 0; i < clusters.length; i++) for (let j = 0; j < i; j++) { let t = 0; for (const a of clusters[i]) for (const b of clusters[j]) t += likeness(a, b); t /= clusters[i].length * clusters[j].length; if (t > best) { best = t; pair = [i, j]; } }
        if (!pair) break;
        clusters[pair[1]] = [...clusters[pair[1]], ...clusters[pair[0]]];
        clusters = clusters.filter((_, i) => i !== pair[0]);
    }
    const words = clusters.map((stems) => group(stems.slice(0, 3).map(shown).join(', '), stems, false)).filter(Boolean).sort((a, b) => b.n - a.n), all = [...own.sort((a, b) => (b.n || 0) - (a.n || 0)), ...words.slice(0, Math.max(0, most - own.length))];
    const covered = new Set(all.flatMap((g) => [...(g.at || [])])), rest = n - covered.size, cautions = ['The groups are made of words, not of meanings: "not friendly" is found with "friendly". Read the examples before counting on them.'];
    if (rest / n > 0.4) cautions.push(`${percent(rest / n)} of the answers are in no group; read them, or give themes of your own.`);
    const asked = s.questions.length ? rows.length : 0, top = all.filter((g) => g.n).sort((a, b) => b.n - a.n);
    if (n / asked < 0.5) cautions.push(`${percent(n / asked)} of all people wrote something, mostly those who had something to complain or to praise; the shares are of them.`);
    return { id, kind: 'text', text: q.text, n, asked, groups: all.map(({ at, ...g }) => g), rest, cautions, sentence: top.length ? `Of ${n} who wrote something, ${top.slice(0, 3).map((g) => `${percent(g.share)} ${g.given ? 'spoke of' : 'used the words'} "${g.name}"`).join(', ')}.` : `${count(n, 'person', 'people')} wrote something, with no words in common; read them one by one.` };
}
