// lib/survey/read/conclude.js: what may be concluded of the answers and what may
// not, in sentences, from how the people were found, how many answered, and what
// each question can tell.

import { count, listed, percent, round, short } from '../common.js';

/**
 * @param {Answers} answers
 * @param {Object[]} parts - what `read` made of each question
 * @returns {{ may: string[], mayNot: string[] }}
 */
export function conclude(answers, parts, { weights = null } = {}) {
    const { how, population, invited, count: n } = answers, may = [], mayNot = [], rate = invited ? n / invited : how === 'everyone' && population ? n / population : null, whom = population ? `all ${population}` : 'everybody it is about', shown = parts.filter((p) => !p.refused);
    if (how === 'random') {
        may.push(`Say how many of ${whom} think so, within the ranges given: they were drawn by chance${rate !== null && rate < 1 ? `, as far as the ${percent(1 - rate)} who did not answer think like those who did` : ''}.`);
        if (rate === null) mayNot.push('Leave out how many were asked: without that nobody can tell what those who did not answer may change.');
    } else if (how === 'everyone') {
        if (rate !== null && rate >= 0.999) may.push('Give the shares as they are: everybody answered, and chance has no part in them.');
        else may.push(`Say what the ${n} who answered think. Everybody was asked, so the ranges stand for those who did not answer, and only as far as they are like the rest.`);
    } else {
        may.push(`Say what these ${n} people said, and which things they named.`);
        mayNot.push(`Say how many of ${whom} think so. Whoever wanted to answered, and those who care most want to; the ranges tell nothing of the others, however many answer.`);
    }
    if (weights) may.push(`Say that the shares are weighted by ${listed(weights.by)}, and by what figures.`);
    if (weights && how === 'open') mayNot.push(`Take the weights for a cure: they make the people alike in ${listed(weights.by)}, not in why they answered.`);
    if (rate !== null && rate < 0.5 && how !== 'open') mayNot.push(`Forget that ${percent(1 - rate)} did not answer: if they differ by 10 points from the rest, every share is off by about ${round((1 - rate) * 10)}.`);
    const tests = shown.filter((p) => p.test), sure = tests.filter((p) => p.test.sure), only = tests.filter((p) => !p.test.sure);
    if (sure.length) { may.push(`Say that the groups differ in ${listed(sure.map((p) => `"${short(p.text, 50)}"`))}.`); mayNot.push('Say that being in a group is why: the groups differ in other things too, and nobody was put in one by chance.'); }
    if (only.length) mayNot.push(`Speak of a difference between the groups in ${listed(only.slice(0, 4).map((p) => `"${short(p.text, 50)}"`))}${only.length > 4 ? ` and ${only.length - 4} more` : ''}: ${tests.length > 1 ? `of ${tests.length} comparisons some look like one by chance alone` : 'chance alone may have made it'}. Nor is it shown that there is none.`);
    for (const p of shown) {
        if (p.kind === 'cards') { may.push(`Say which property matters more within "${short(p.text, 50)}", and which offer of these would be liked better.`); mayNot.push('Take the shares among offers for a forecast of sales: on a card everything is known, at hand and free of habit, and nobody pays.'); }
        if (p.kind === 'pairs' || p.kind === 'best') { const run = p.groups.find((g) => g.length > 1); may.push(`Say how the things of "${short(p.text, 50)}" stand to each other.`); mayNot.push(`Say that the best of them is good: people chose the better of what was shown.${run ? ` Nor put ${listed(run.map((t) => `"${short(t, 40)}"`))} in an order; they are not told apart.` : ''}`); }
        if (p.fit?.verdict === 'poor') mayNot.push(`Use the mean over "${short(p.text, 50)}" as one number; its rows do not measure one thing.`);
        if (p.kind === 'text') mayNot.push(`Count the groups of words of "${short(p.text, 50)}" as opinions before reading the examples.`);
    }
    const small = shown.filter((p) => p.n && p.n < 30);
    if (small.length) mayNot.push(`Lean on ${listed(small.slice(0, 4).map((p) => `"${short(p.text, 50)}"`))}: fewer than 30 people answered ${small.length === 1 ? 'it' : 'them'}.`);
    const refused = parts.filter((p) => p.refused);
    if (refused.length) mayNot.push(`Say anything of ${count(refused.length, 'question')} not read here: ${refused[0].refused}${refused.length > 1 ? ', and so on' : ''}.`);
    return { may, mayNot: [...new Set(mayNot)] };
}
