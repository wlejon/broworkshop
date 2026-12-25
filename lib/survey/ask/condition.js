// lib/survey/ask/condition.js: who is asked a question, said in words and kept as
// a small tree that the page, the paper and the reading all go by.
//
//   visits is "Not at all"            uses has "Borrowed books" and age under 18
//   visits is not "Not at all"        (age at least 65 or work is "Retired") and hours answered
//
// A question that was not asked, or was left out, meets no condition, `is not`
// included; only `not answered` holds of it.

import { NONE, OTHER, fail, isObject, listed, same } from '../common.js';

const TOKEN = /\s*(?:"([^"]*)"|“([^”]*)”|(-?\d+(?:\.\d+)?)(?![\w])|([A-Za-z_]\w*)|([(),]))/y;

function tokens(text) {
    const out = [];
    TOKEN.lastIndex = 0;
    while (TOKEN.lastIndex < text.length) {
        const at = TOKEN.lastIndex, m = TOKEN.exec(text);
        if (!m) { if (!text.slice(at).trim()) break; fail(`the condition "${text}" cannot be read at "${text.slice(at).trim()}"`); }
        const said = m[1] ?? m[2];
        out.push(said !== undefined ? { value: said } : m[3] !== undefined ? { value: Number(m[3]) } : m[4] !== undefined ? { word: m[4] } : { mark: m[5] });
    }
    return out;
}

/** Reads a condition: `{ op, q, values }` for a test, `{ op: 'and' | 'or' | 'not', of }` for several. */
export function readCondition(text) {
    if (isObject(text)) return text;
    const t = tokens(String(text));
    let i = 0;
    const is = (word) => t[i] && t[i].word !== undefined && t[i].word.toLowerCase() === word, take = (word) => is(word) && ++i > 0, mark = (m) => t[i]?.mark === m && ++i > 0;
    const wrong = (need) => fail(`the condition "${text}" needs ${need}${t[i] ? ` where it has "${t[i].value ?? t[i].word ?? t[i].mark}"` : ' at its end'}`);
    const value = () => (t[i]?.value !== undefined ? t[i++].value : wrong('a value: a number, or an answer between quotes'));
    const values = () => {
        const list = [value()];
        // "x", "y" or "z" are values; `or` before a question's name joins conditions.
        while (t[i + 1]?.value !== undefined && (t[i].mark === ',' || is('or'))) { i++; list.push(value()); }
        return list;
    };
    const bound = () => {
        if (take('over')) return { op: 'over', values: [value()] };
        if (take('under')) return { op: 'under', values: [value()] };
        if (take('at')) { const op = take('least') ? 'least' : take('most') ? 'most' : wrong('"at least" or "at most"'); return { op, values: [value()] }; }
        return null;
    };
    const test = () => {
        if (mark('(')) { const inner = either(); if (!mark(')')) wrong('a ")"'); return inner; }
        if (take('not')) return { op: 'not', of: [test()] };
        if (t[i]?.word === undefined) wrong('the name of a question');
        const q = t[i++].word;
        if (take('answered')) return { op: 'answered', q };
        if (take('not')) return take('answered') ? { op: 'unanswered', q } : wrong('"not answered"');
        if (take('has')) { const no = take('not') || take('no'); return { op: no ? 'isnt' : 'is', q, values: values() }; }
        if (take('is')) {
            const no = take('not');
            if (take('answered')) return { op: no ? 'unanswered' : 'answered', q };
            if (!no) { const b = bound(); if (b) return { ...b, q }; }
            if (take('one') && !take('of')) wrong('"one of"');
            return { op: no ? 'isnt' : 'is', q, values: values() };
        }
        const b = bound();
        return b ? { ...b, q } : wrong('is, is not, has, over, under, at least, at most or answered');
    };
    const both = () => { const of = [test()]; while (take('and')) of.push(test()); return of.length > 1 ? { op: 'and', of } : of[0]; };
    const either = () => { const of = [both()]; while (take('or')) of.push(both()); return of.length > 1 ? { op: 'or', of } : of[0]; };
    const tree = either();
    if (i < t.length) wrong('"and", "or" or its end');
    return tree;
}

/** Every test of a condition, in order. */
export const testsOf = (tree) => (tree.of ? tree.of.flatMap(testsOf) : [tree]);

const plain = (v) => (isObject(v) && 'other' in v ? OTHER : v);

/** Whether the answers given so far meet a condition. */
export function meets(tree, answers) {
    if (tree.op === 'and') return tree.of.every((c) => meets(c, answers));
    if (tree.op === 'or') return tree.of.some((c) => meets(c, answers));
    if (tree.op === 'not') return !meets(tree.of[0], answers);
    const a = answers[tree.q];
    if (tree.op === 'unanswered') return a === undefined;
    if (a === undefined) return false;
    if (tree.op === 'answered') return true;
    if (tree.op === 'is' || tree.op === 'isnt') { const has = Array.isArray(a) ? a.some((x) => tree.values.includes(plain(x))) : tree.values.includes(plain(a)); return has === (tree.op === 'is'); }
    if (typeof a !== 'number') return false;
    const [v] = tree.values;
    return tree.op === 'over' ? a > v : tree.op === 'under' ? a < v : tree.op === 'least' ? a >= v : a <= v;
}

/**
 * Holds a condition to the questions that come before it: names what is not
 * there in `faults`, and turns the words of a scale into its numbers.
 */
export function settleCondition(tree, earlier, faults, whose) {
    if (tree.of) return { ...tree, of: tree.of.map((c) => settleCondition(c, earlier, faults, whose)) };
    const q = earlier.get(tree.q);
    if (!q) { faults.push(`${whose} depends on "${tree.q}", and no question of that name comes before it`); return tree; }
    if (!tree.values) return tree;
    if (!['choice', 'many', 'scale', 'number'].includes(q.kind)) { faults.push(`${whose} depends on what was answered to "${q.id}"; of a question of that kind only "answered" can be told`); return tree; }
    if (tree.op !== 'is' && tree.op !== 'isnt' && (typeof tree.values[0] !== 'number' || !['scale', 'number'].includes(q.kind))) { faults.push(`${whose} compares "${q.id}" as a number, which it is not`); return tree; }
    const values = tree.values.map((v) => {
        if (q.scale?.none && typeof v === 'string' && same(v, q.scale.none)) return NONE;
        if (q.kind === 'number') { if (typeof v !== 'number') faults.push(`${whose} compares the number "${q.id}" with "${v}"`); return v; }
        if (q.kind === 'scale') {
            const n = typeof v === 'number' ? v : q.scale.from + q.scale.labels.findIndex((l) => l && same(l, v));
            if (n < q.scale.from || n > q.scale.to) faults.push(`${whose} depends on the answer "${v}", which the scale of "${q.id}" does not have`);
            return n;
        }
        if (q.other && (same(v, q.other) || same(v, 'other'))) return OTHER;
        const found = q.options.find((o) => same(o, v));
        if (!found) faults.push(`${whose} depends on the answer "${v}", which "${q.id}" does not have; it has ${listed(q.options.map((o) => `"${o}"`))}`);
        return found ?? v;
    });
    return { ...tree, values };
}

/** A condition in words, for the paper: `name(q)` says how a question is called there. */
export function sayCondition(tree, name, questionOf, within = false) {
    if (tree.of && tree.op !== 'not') { const all = tree.of.map((c) => sayCondition(c, name, questionOf, true)).join(` ${tree.op} `); return within ? `(${all})` : all; }
    if (tree.op === 'not') return `it is not so that ${sayCondition(tree.of[0], name, questionOf, true)}`;
    const q = questionOf(tree.q), who = name(q), said = (tree.values || []).map((v) => (v === OTHER ? `"${q.other}"` : v === NONE ? `"${q.scale.none}"` : q.kind === 'scale' ? `"${q.scale.labels[v - q.scale.from] || v}"` : typeof v === 'number' ? String(v) : `"${v}"`));
    const how = { is: `${q.kind === 'many' ? 'you ticked' : 'you answered'} ${listed(said, 'or')} to ${who}`, isnt: `you answered ${who}, but not ${listed(said, 'or')}`, answered: `you answered ${who}`, unanswered: `you did not answer ${who}`, over: `your answer to ${who} is over ${said[0]}`, under: `your answer to ${who} is under ${said[0]}`, least: `your answer to ${who} is ${said[0]} or more`, most: `your answer to ${who} is ${said[0]} or less` };
    return how[tree.op];
}
