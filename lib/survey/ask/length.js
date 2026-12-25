// lib/survey/ask/length.js: how long a questionnaire takes, by walking its
// branches with made-up answers. The seconds are rules of thumb (reading 240
// words a minute, and a time to think and tick for each kind), good to about a third.

import { Random } from '/lib/frame/random.js';
import { NONE, OTHER, count, round, short, sum } from '../common.js';
import { testsOf } from './condition.js';
import { pathOf } from './survey.js';
import { VERSIONS } from './design.js';

const words = (text) => (String(text || '').match(/\S+/g) || []).length;

/** The seconds one question takes most people. */
export function secondsOf(q) {
    const items = sum((q.items || []).map((t) => words(t.text))), options = sum((q.options || []).map(words)), read = (words(q.text) + words(q.help) + options) * 0.25;
    switch (q.kind) {
        case 'note': return read;
        case 'choice': return read + 3;
        case 'many': return read + 3 + q.options.length * 0.8;
        case 'scale': return read + 5;
        case 'grid': return read + 4 + items * 0.25 + q.items.length * 4;
        case 'number': return read + 5;
        case 'text': return read + (q.lines === 1 ? 10 : 30);
        case 'rank': return read + items * 0.25 + q.items.length + q.top * 4;
        case 'pairs': return read + q.times * (2.5 + (items / q.items.length) * 0.5);
        case 'best': return read + q.times * (7 + (items / q.items.length) * q.size * 0.25);
        default: return read + q.times * (5 + q.size * q.attributes.length * 1.2);
    }
}

/**
 * Answers made up at random that the questionnaire would take, with the branches
 * followed. `choose(q, dice, answers)` may answer in place of chance (`null` leaves
 * the question out). Answers that a condition asks for come up more often than others.
 */
export function madeUp(s, dice, choose) {
    const wanted = new Map(), answers = {};
    for (const tree of [...s.questions.flatMap((q) => [q.when, q.stop]), ...s.sections.map((p) => p.when)]) for (const t of tree ? testsOf(tree) : []) if (t.values) wanted.set(t.q, [...(wanted.get(t.q) || []), ...t.values.flatMap((v) => (typeof v === 'number' ? [v - 1, v, v + 1] : [v]))]);
    const pick = (list) => list[dice.int(list.length)];
    const chance = (q) => {
        const want = wanted.get(q.id), hit = want && dice.uniform() < 0.5 ? pick(want) : undefined;
        const point = () => q.scale.from + dice.int(q.scale.labels.length), named = (v) => (v === OTHER ? { other: 'something' } : v);
        switch (q.kind) {
            case 'choice': return hit !== undefined ? named(hit) : named(pick([...q.options, ...(q.other ? [OTHER] : [])]));
            case 'many': {
                if (hit !== undefined && q.alone.includes(hit)) return [hit];
                const free = dice.shuffle(q.options.filter((o) => !q.alone.includes(o) && o !== hit)), least = Math.max(1, q.least), most = q.most ?? Math.min(4, free.length), n = least + dice.int(Math.max(1, most - least + 1));
                return [...(hit !== undefined ? [named(hit)] : []), ...free].slice(0, n);
            }
            case 'scale': return hit === NONE || (hit >= q.scale.from && hit <= q.scale.to) ? hit : point();
            case 'grid': return Object.fromEntries(q.items.map((_, i) => [i, point()]));
            case 'number': { const lo = q.from ?? 0, hi = q.to ?? lo + 100; return typeof hit === 'number' && hit >= lo && hit <= hi ? hit : lo + dice.int(Math.floor(hi - lo) + 1); }
            case 'text': return 'something';
            case 'rank': return dice.shuffle(q.items.map((_, i) => i)).slice(0, q.top);
            case 'pairs': return { version: dice.int(VERSIONS), picks: Array.from({ length: q.times }, () => dice.int(2)) };
            case 'best': return { version: dice.int(VERSIONS), picks: Array.from({ length: q.times }, () => dice.shuffle(Array.from({ length: q.size }, (_, i) => i)).slice(0, 2)) };
            default: return { version: dice.int(VERSIONS), picks: Array.from({ length: q.times }, () => dice.int(q.size + (q.neither ? 1 : 0))) };
        }
    };
    // Each question is met in its turn, so what it depends on has been answered.
    for (const q of s.questions) {
        if (q.kind === 'note') continue;
        const { asked, stopped } = pathOf(s, answers);
        if (stopped) break;
        if (!asked.includes(q)) continue;
        const a = choose?.(q, dice, answers), given = a === undefined ? chance(q) : a;
        if (given !== null && given !== undefined) answers[q.id] = given;
    }
    return answers;
}

const minutes = (s) => (s < 55 ? 'under a minute' : count(Math.max(1, Math.round(s / 60)), 'minute'));

/**
 * How long it takes: `{ seconds, shortest, longest, questions, never, sentence, told }`,
 * `seconds` for the middle way through. `never` are the questions no way led to;
 * `told` is what to say to people before they begin.
 */
export function lengthOf(s, { ways = 400, seed = 1 } = {}) {
    const dice = new Random(seed), met = new Set(), times = [], asked = [];
    for (let i = 0; i < ways; i++) {
        const path = pathOf(s, madeUp(s, dice)).asked;
        path.forEach((q) => met.add(q.id));
        times.push(sum(path.map(secondsOf)) + words(s.about) * 0.25); asked.push(path.filter((q) => q.kind !== 'note').length);
    }
    times.sort((a, b) => a - b); asked.sort((a, b) => a - b);
    const middle = times[times.length >> 1], shortest = times[0], longest = times[times.length - 1], lo = Math.max(1, Math.round((middle * 0.8) / 60)), hi = Math.max(1, Math.round((middle * 1.3) / 60));
    const never = s.questions.filter((q) => !met.has(q.id)).map((q) => q.id);
    return {
        seconds: round(middle), shortest: round(shortest), longest: round(longest), questions: asked[asked.length >> 1], never,
        sentence: `Most people are asked ${count(asked[asked.length >> 1], 'question')} and need about ${minutes(middle)}${longest > shortest * 1.3 ? `; the shortest way takes ${minutes(shortest)}, the longest ${minutes(longest)}` : ''}.`,
        told: middle < 55 ? 'It takes less than a minute.' : lo === hi ? `It takes about ${count(lo, 'minute')}.` : `It takes ${lo} to ${hi} minutes.`,
    };
}

/** What the length and the branches leave to be mended, as findings like those of wording.js. */
export function checkLength(s, length = lengthOf(s)) {
    const out = [], say = (question, kind, severity, sentence, remedy) => out.push({ question, kind, severity, words: '', sentence, remedy });
    if (length.seconds > 1200) say(null, 'length', 'fault', `It takes about ${minutes(length.seconds)}: past twenty minutes many stop, and those who go on tick without reading.`, 'Leave out every question whose answer would change nothing you do.');
    else if (length.seconds > 600) say(null, 'length', 'warning', `It takes about ${minutes(length.seconds)}: past ten minutes more people stop before the end.`, 'Leave out the questions whose answers would change nothing you do.');
    for (const id of length.never) say(id, 'branch', 'fault', `No way through the questionnaire was found that leads to "${short(s.questions.find((q) => q.id === id).text)}".`, 'Look at its condition, and at those of the questions it depends on.');
    const open = s.questions.filter((q) => q.kind === 'text' && q.lines > 1);
    if (open.length > 4) say(open[4].id, 'length', 'note', `There are ${open.length} questions to be answered in one's own words; from the third on most are left empty.`, 'Keep the two or three that matter.');
    for (const q of s.questions) if (q.kind === 'grid' && q.items.length > 10) say(q.id, 'length', 'warning', `"${short(q.text)}" has ${q.items.length} rows: in long grids people tick down one column.`, 'Part it into grids of five to eight rows, or drop some.');
    return out;
}
