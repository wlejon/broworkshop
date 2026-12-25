// lib/plan/roster/roster.js: a roster found by annealing over the rules of model.js, with a bound
// from the linear program. Where the hard rules cannot all hold it says which of them clash, what
// could be given up, and gives the roster that breaks the fewest.

import { linear } from '/lib/model/num/linprog.js';
import { Budget, DAY, Findings, count, dice, listed, minuteOf, percent, qualityOf, round, sum, upTo } from '../common.js';
import { MUTED, gridPicture, toneOf } from '../draw.js';
import { clashOf } from '../clash.js';
import { HARD, Roster, checkRoster } from './model.js';

const SMALL = 900;  // unknowns up to which the bound is worked out unasked

/**
 * Finds a roster.
 * @param {Object} problem - see README.md
 * @param {{time?: number, steps?: number, seed?: number, onProgress?: Function, bound?: boolean, keep?: Object, now?: string}} [options] -
 *   `bound: true` works out a bound whatever the size, `false` never; `keep` is a roster that was given
 *   out, whose days cost something to change, and those before `now` stay
 */
export function solveRoster(problem, options = {}) {
    const f = new Findings(), checked = checkRoster(problem);
    f.problems.push(...checked.problems); f.settle();
    const R = new Roster(problem), budget = new Budget(options), was = options.keep ? wasOf(R, options.keep, options.now) : null;
    const best = anneal(R, budget.part(0.85), options.seed ?? 1, was), hard = hardOf(R, best.rows);
    const clash = hard ? findClash(R) : null;
    let bound = 0;
    const size = R.P * R.D * R.S;
    if (!hard && best.cost > 1e-9 && options.bound !== false && (options.bound || size <= SMALL)) {
        budget.tell({ value: best.cost, bound: null, stage: 'bound' }, true);
        bound = softBound(R);
    }
    return answerOf(R, best, { hard, clash, bound, was, notes: checked.notes, budget });
}

/** The least any roster can cost, by the linear program; 0 when it does not settle. */
function softBound(R) {
    R.sure = 0;
    const { rows, goal } = R.program({ soft: true });
    try { return Math.max(0, linear({ minimize: goal, subject: rows }).value + R.sure); } catch (e) { if (e.kind === 'diverged' || e.kind === 'singular') return 0; throw e; }
}

/** The days given out: -2 where the person is new or was not there, and days before `now` fixed. */
function wasOf(R, keep, now) {
    const by = new Map(keep.people.map((p) => [p.id, p])), day = new Map(keep.dates.map((d, i) => [d, i])), limit = now === undefined ? -Infinity : Math.floor(minuteOf(now) / DAY) - R.d0;
    return R.people.map((p) => Int8Array.from({ length: R.D }, (_, d) => {
        const q = by.get(p.id), i = day.get(R.dates[d]);
        if (!q || i === undefined) return -2;
        const id = q.days[i], s = id === null ? -1 : R.shiftAt.get(id) ?? -2;
        if (d < limit && s > -2) { p.fixed[d] = s; p.off[d] = 0; }
        return s;
    }));
}

function anneal(R, budget, seed, was) {
    const { P, D, S, needs, helps, suits } = R, roll = dice(seed), pick = (n) => Math.floor(roll() * n);
    const free = R.people.map((p, k) => upTo(D).filter((d) => p.fixed[d] === -2 && upTo(S).some((s) => R.can(k, d, s)))), may = R.people.map((_, p) => upTo(D).map((d) => upTo(S).filter((s) => R.can(p, d, s))));
    const rows = R.people.map((p, k) => Int8Array.from({ length: D }, (_, d) => (p.fixed[d] > -2 ? p.fixed[d] : was && was[k][d] > -2 && (was[k][d] < 0 || may[k][d].includes(was[k][d])) ? was[k][d] : -1)));
    const got = new Int32Array(needs.length), movers = upTo(P).filter((p) => free[p].length);
    const tally = (p, d, s, by) => { if (s >= 0) for (const i of helps[d * S + s]) if (suits[i][p]) got[i] += by; };
    rows.forEach((r, p) => r.forEach((s, d) => tally(p, d, s, 1)));
    const own = Float64Array.from(rows, (r, p) => R.costOf(p, r, null, was && was[p]));
    const needAll = () => sum(needs, (_, i) => R.needCost(i, got[i]));
    let cost = sum(own) + needAll(), best = { cost, rows: rows.map((r) => r.slice()) };
    if (!movers.length) return best;

    // A step changes some days of one or two people: [person, day, new shift], ... and is undone when it does not please.
    const seen = new Int32Array(needs.length).fill(-1);
    let stamp = 0;
    const attempt = (changes, heat) => {
        const old = [], touched = [], people = new Set();
        stamp++;
        let diff = 0;
        for (const [p, d, s] of changes) {
            const o = rows[p][d];
            if (o === s) continue;
            for (const t of [o, s]) if (t >= 0) for (const i of helps[d * S + t]) if (suits[i][p] && seen[i] !== stamp) { seen[i] = stamp; touched.push(i); diff -= R.needCost(i, got[i]); }
            old.push([p, d, o]); people.add(p);
            tally(p, d, o, -1); tally(p, d, s, 1); rows[p][d] = s;
        }
        if (!old.length) return;
        for (const i of touched) diff += R.needCost(i, got[i]);
        const fresh = [];
        for (const p of people) { const c = R.costOf(p, rows[p], null, was && was[p]); fresh.push([p, c]); diff += c - own[p]; }
        if (diff <= 0 || roll() < Math.exp(-diff / heat)) {
            for (const [p, c] of fresh) own[p] = c;
            cost += diff;
            if (cost < best.cost - 1e-7) best = { cost, rows: rows.map((r) => r.slice()) };
            return;
        }
        for (const [p, d, o] of old.reverse()) { tally(p, d, rows[p][d], -1); tally(p, d, o, 1); rows[p][d] = o; }
    };
    const ok = (p, d, s) => R.people[p].fixed[d] === -2 && (s < 0 || may[p][d].includes(s)), short = [];
    // It cools again and again: hot enough to go through a broken rule, then from the best there is and less
    // hot. A small roster has many such turns in its time; a large one at least one of each.
    const turn = Math.max(20000, P * D * S * 150);
    for (let n = 0; n < 2 || !budget.done; n++) {
        const part = budget.part(n < 2 ? 1 / (2 - n) * (n ? 1 : 0.6) : 1), hot = was && n === 0 ? 4 : n % 2 ? 12 : 100;
        if (budget.done || best.cost <= 1e-9) break;
        if (n % 2) { best.rows.forEach((r, p) => r.forEach((s, d) => { if (rows[p][d] !== s) { tally(p, d, rows[p][d], -1); tally(p, d, s, 1); rows[p][d] = s; } })); rows.forEach((r, p) => { own[p] = R.costOf(p, r, null, was && was[p]); }); cost = sum(own) + needAll(); }
        let heat = hot;
        for (let k = 0; k < turn && !part.spend(1) && best.cost > 1e-9; k++) {
            if (k % 256 === 0) {
                heat = hot * (0.25 / hot) ** Math.max(k / turn, 1 - part.left);
                short.length = 0;
                needs.forEach((n, i) => { if (got[i] < n.count) short.push(i); });
                budget.tell({ value: best.cost, bound: 0, stage: best.cost >= HARD ? 'hard rules' : 'wishes and fairness' });
            }
            const u = roll(), p = movers[pick(movers.length)];
            if (short.length && u < 0.25) {
                const n = needs[short[pick(short.length)]], [d, s] = n.by[pick(n.by.length)];
                if (ok(p, d, s)) attempt([[p, d, s]], heat);
            } else if (u < 0.5) {
                const d = free[p][pick(free[p].length)], o = pick(may[p][d].length + 1);
                attempt([[p, d, o ? may[p][d][o - 1] : -1]], heat);
            } else if (u < 0.65) {
                // One's own days changed for each other.
                const d = free[p][pick(free[p].length)], e = free[p][pick(free[p].length)], a = rows[p][d], b = rows[p][e];
                if (a !== b && ok(p, d, b) && ok(p, e, a)) attempt([[p, d, b], [p, e, a]], heat);
            } else {
                // Two people change places, for a day or for some days on end.
                const q = pick(P), d = free[p][pick(free[p].length)], long = u < 0.85 ? 1 : 2 + pick(6), list = [];
                if (q === p) continue;
                for (let e = d; e < Math.min(D, d + long); e++) { const a = rows[p][e], b = rows[q][e]; if (a === b) continue; if (!ok(p, e, b) || !ok(q, e, a)) { list.length = 0; break; } list.push([p, e, b], [q, e, a]); }
                if (list.length) attempt(list, heat);
            }
        }
    }
    return best;
}

/** How many times hard rules are broken. */
function hardOf(R, rows) {
    let n = 0;
    rows.forEach((r, p) => R.costOf(p, r, (rule, w, text, d, hard) => { if (hard) n += w / HARD; }));
    gotOf(R, rows).forEach((g, i) => { n += Math.max(0, R.needs[i].count - g, g - R.needs[i].most); });
    return Math.round(n);
}
const gotOf = (R, rows) => R.needs.map((n, i) => { let g = 0; for (const [d, s] of n.by) for (let p = 0; p < R.P; p++) if (R.suits[i][p] && rows[p][d] === s) g++; return g; });

/** A smallest set of rules that cannot hold together, looked for in one day, then a week, two weeks and all. */
function findClash(R) {
    // Rather a clash of few needs than of few rules between days: those are easier to see through.
    const order = ['weekend', 'one', 'weekends', 'hoursInWeek', 'inRow', 'nightsInRow', 'freeAfterNights', 'rest', 'fixed', 'off', 'most', 'need'];
    for (const long of [1, 3, 7, 14, R.D]) {
        if (long > R.D || (long === R.D && R.P * R.D * R.S > 4 * SMALL && long > 14)) continue;
        for (let from = 0; from < R.D; from += Math.max(1, long >> 1)) {
            const to = Math.min(R.D, from + long), { rows, about } = R.program({ from, to }), names = clashOf(rows, { first: (n) => order.indexOf(about.get(n).rule) });
            if (names) return tellClash(R, names.map((n) => about.get(n)));
            if (to === R.D) break;
        }
    }
    return null;
}

function tellClash(R, list) {
    const by = new Map(), rules = [], options = [];
    for (const a of list) { if (!by.has(a.rule)) by.set(a.rule, []); by.get(a.rule).push(a); }
    const who = (l) => listed([...new Set(l.map((a) => R.people[a.p].name))], 8), days = (l) => listed([...new Set(l.map((a) => R.say(a.d)))], 5), set = (l, k) => listed([...new Set(l.map((a) => R.people[a.p].rules[k]))].map(String));
    const put = (rule, text, option) => { const l = by.get(rule); if (!l) return; rules.push({ rule, text: text(l), people: [...new Set(l.filter((a) => a.p !== undefined).map((a) => R.people[a.p].id))], days: [...new Set(l.filter((a) => a.d !== undefined).map((a) => R.dates[a.d]))] }); if (option) options.push(option(l)); };
    const texts = new Map();
    for (const a of by.get('need') || []) { const t = R.needs[a.i].text; if (!texts.has(t)) texts.set(t, []); texts.get(t).push(a); }
    for (const [t, l] of texts) {
        const n = R.needs[l[0].i], able = R.people.filter((p, k) => R.suits[l[0].i][k] && n.by.some(([d, s]) => R.can(k, d, s) || p.off[d]));
        rules.push({ rule: 'need', text: `${t} are needed on ${days(l)}${n.skill !== undefined || able.length < R.P ? `, and those who can are ${able.length ? listed(able.map((p) => p.name)) : 'nobody'}` : ''}`, people: [], days: l.map((a) => R.dates[a.d]) });
        options.push(`one fewer than ${t} on ${l.length > 1 ? 'one of ' : ''}${days(l)}, or one more person who can do it`);
    }
    put('most', (l) => `no more than ${R.needs[l[0].i].most} may be there on ${days(l)}`, () => 'let one more be there than the need allows');
    put('off', (l) => `${who(l)} ${new Set(l.map((a) => a.p)).size > 1 ? 'are' : 'is'} off on ${days(l)}`, (l) => `${who(l)}: work on a day off (${days(l)})`);
    put('fixed', (l) => `the days of ${who(l)} on ${days(l)} are fixed`, () => 'change a fixed day');
    put('rest', (l) => `${who(l)} ${set(l, 'rest')} h of rest between shifts, about ${days(l)}`, () => 'less rest between two shifts');
    put('inRow', (l) => `at most ${set(l, 'inRow')} days in a row for ${who(l)}`, (l) => `one day more in a row for ${who(l)}`);
    put('nightsInRow', (l) => `at most ${set(l, 'nightsInRow')} nights in a row for ${who(l)}`, (l) => `one night more in a row for ${who(l)}`);
    put('freeAfterNights', (l) => `${set(l, 'freeAfterNights')} free days after nights for ${who(l)}`, () => 'work sooner after a night');
    put('hoursInWeek', (l) => `at most ${set(l, 'hoursInWeek')} h in a week for ${who(l)}`, (l) => `more than ${set(l, 'hoursInWeek')} h in that week for one of ${who(l)}`);
    put('weekends', (l) => `at most ${set(l, 'weekends')} weekends for ${who(l)}`, (l) => `one weekend more for one of ${who(l)}`);
    if (by.has('one')) rules.push({ rule: 'one', text: 'one shift a day for each', people: [], days: [] });
    return { proven: true, rules, options, say: `These cannot all hold together: ${rules.map((r) => r.text).join('; ')}. Without any one of them this contradiction is gone. To give up, one of: ${options.join('; ')}.` };
}

function answerOf(R, { rows, cost }, { hard, clash, bound, was, notes, budget }) {
    const got = gotOf(R, rows), broken = [], soft = [], people = R.people.map((p, k) => {
        const row = rows[k], mine = [];
        R.costOf(k, row, (rule, weight, text, d, isHard) => { (isHard ? broken : soft).push({ rule, person: p.id, weight, text, date: d >= 0 ? R.dates[d] : null }); mine.push(rule); }, was && was[k]);
        const hours = sum(Array.from(row), (s) => (s < 0 ? 0 : R.shifts[s].hours)), wishes = sum(p.wish, (l) => l.length), missed = mine.filter((r) => r === 'wish').length;
        return {
            id: p.id, name: p.name, days: Array.from(row, (s) => (s < 0 ? null : R.shifts[s].id)), off: upTo(R.D).filter((d) => p.off[d]).map((d) => R.dates[d]), hours, target: p.target,
            weekend: upTo(R.D).filter((d) => row[d] >= 0 && R.weekday[d] >= 5).length, fairWeekend: R.fairWeekend[k], nights: Array.from(row).filter((s) => s >= 0 && R.shifts[s].night).length, fairNights: R.fairNight[k], wishes, met: wishes - missed,
        };
    });
    const needs = R.needs.map((n, i) => ({ date: R.dates[n.day], text: n.text, count: n.count, got: got[i], ...(n.shift !== undefined ? { shift: R.shifts[n.shift].id } : {}) })), gaps = needs.filter((n) => n.got < n.count).map((n) => ({ ...n, short: n.count - n.got }));
    needs.forEach((n, i) => { if (n.got > R.needs[i].most) broken.push({ rule: 'most', person: null, weight: HARD, text: `There are ${n.got} where ${R.needs[i].most} may be on ${R.say(R.needs[i].day)}`, date: n.date }); });
    const quality = hard ? { value: cost, bound: null, gap: null, proven: false, sentence: clash ? 'No roster keeps all the hard rules; that is proven. This one breaks as few as could be found.' : 'No roster was found that keeps all the hard rules. That there is none is not proven: more time may find one.' }
        : qualityOf(Math.max(0, cost), bound > 0 ? Math.min(bound, cost) : cost < 1e-6 ? 0 : null, { what: 'roster', unit: (v) => `${round(v)} points of unmet wishes, unfair shares and hours off the contract` });
    if (!hard && cost < 1e-6) quality.sentence = 'This is the best possible: every rule holds, every wish is met, and the shares are fair.';
    const why = [], wishes = sum(people, (p) => p.wishes), met = sum(people, (p) => p.met);
    if (hard) why.push(`${[...gaps.map((g) => `${g.short} short of ${g.text} on ${R.say(R.dates.indexOf(g.date))}`), ...broken.map((b) => b.text)].slice(0, 12).join('. ')}.`);
    else why.push('Every need is met and every hard rule holds.');
    if (clash) why.push(clash.say);
    if (wishes) why.push(`${met} of ${count(wishes, 'wish', 'wishes')} ${met === 1 ? 'is' : 'are'} met.${met < wishes ? ` Not met: ${listed(soft.filter((s) => s.rule === 'wish').map((s) => s.text), 6)}.` : ''}`);
    const fairness = fairnessOf(people);
    why.push(fairness.say);
    const tight = people.filter((p) => p.target !== null && p.hours > p.target + R.within);
    if (tight.length) why.push(`More hours than the contract asks: ${listed(tight.map((p) => `${p.name} (${round(p.hours - p.target)} h)`))}.`);
    const answer = { kind: 'roster', name: R.problem.name || 'Roster', status: hard ? (clash ? 'impossible' : 'broken') : quality.proven ? 'best' : 'good', start: R.dates[0], dates: R.dates, shifts: R.shifts.map(({ id, name, short, from, to, hours, night }) => ({ id, name, short, from, to, hours, night })), people, needs, gaps, broken, soft, clash, fairness, quality, why, faults: checkAnswer(R, rows), notes, seconds: (Date.now() - budget.begun) / 1000 };
    if (was) {
        const changes = [];
        rows.forEach((r, p) => r.forEach((s, d) => { if (was[p][d] > -2 && was[p][d] !== s) changes.push({ person: R.people[p].id, date: R.dates[d], from: was[p][d] < 0 ? null : R.shifts[was[p][d]].id, to: s < 0 ? null : R.shifts[s].id }); }));
        answer.changed = { days: changes, people: new Set(changes.map((c) => c.person)).size };
        answer.changed.say = changes.length ? `${count(changes.length, 'day')} of ${count(answer.changed.people, 'person', 'people')} ${changes.length === 1 ? 'is' : 'are'} other than was given out: ${listed(changes.map((c) => `${R.people.find((p) => p.id === c.person).name} on ${c.date} ${c.to === null ? 'is free' : `does ${c.to}`}`))}.` : 'Nothing is other than was given out.';
    }
    return answer;
}

/** How evenly hours, weekends and nights are shared. */
function fairnessOf(people) {
    const worst = (n, fair) => people.reduce((m, p) => (Math.abs(p[n] - p[fair]) > Math.abs(m[n] - m[fair]) ? p : m), people[0]);
    const w = worst('weekend', 'fairWeekend'), n = worst('nights', 'fairNights'), far = (p, a, b, one) => `${p.name} is furthest from a fair part of ${one}, with ${p[a]} where ${round(p[b])} would be fair`;
    const contract = people.filter((p) => p.target > 0).map((p) => p.hours / p.target), says = [];
    if (contract.length) says.push(`Hours are from ${percent(Math.min(...contract))} to ${percent(Math.max(...contract))} of the contracts`);
    else if (people.some((p) => p.hours)) says.push(`Hours are from ${round(Math.min(...people.map((p) => p.hours)))} to ${round(Math.max(...people.map((p) => p.hours)))}`);
    if (sum(people, (p) => p.weekend)) says.push(far(w, 'weekend', 'fairWeekend', 'weekend shifts'));
    if (sum(people, (p) => p.nights)) says.push(far(n, 'nights', 'fairNights', 'nights'));
    return { hours: contract.length ? [Math.min(...contract), Math.max(...contract)] : null, weekend: { person: w.id, has: w.weekend, fair: w.fairWeekend }, nights: { person: n.id, has: n.nights, fair: n.fairNights }, say: `${says.join('; ') || 'There is nothing to share out'}.` };
}

/** What no roster of this library does, whatever was asked: work on days off, or shifts one cannot do. */
function checkAnswer(R, rows) {
    const out = [];
    rows.forEach((r, p) => r.forEach((s, d) => { if (s >= 0 && !R.can(p, d, s) && R.people[p].fixed[d] !== s) out.push(`${R.people[p].name} is on ${R.shifts[s].name} on ${R.say(d)}, and cannot be.`); }));
    return out;
}

/** The roster as a sheet: a row for each person, a column for each day, needs below. */
export function rosterPicture(answer, { title = answer.name } = {}) {
    const tone = new Map(answer.shifts.map((s, i) => [s.id, toneOf(i)])), short = new Map(answer.shifts.map((s) => [s.id, s.short])), day = answer.dates.map((d) => new Date(`${d}T00:00Z`)), weekend = day.map((d) => d.getUTCDay() % 6 === 0);
    const columns = day.map((d, i) => ({ text: 'SMTWTFS'[d.getUTCDay()], under: String(d.getUTCDate()), shade: weekend[i] }));
    // At the end of a row only what there is: contracts, nights, wishes.
    const ends = [['hours', (p) => round(p.hours), true], ['of', (p) => (p.target === null ? '' : round(p.target)), answer.people.some((p) => p.target !== null)], ['weekend', (p) => String(p.weekend), weekend.some(Boolean)], ['nights', (p) => String(p.nights), answer.people.some((p) => p.nights)], ['wishes', (p) => (p.wishes ? `${p.met}/${p.wishes}` : ''), answer.people.some((p) => p.wishes)]].filter((e) => e[2]);
    const rows = answer.people.map((p) => ({
        text: p.name, after: ends.map(([, f]) => f(p)),
        cells: p.days.map((s, d) => (s ? { text: short.get(s), fill: tone.get(s)[0], edge: tone.get(s)[1] } : p.off.includes(answer.dates[d]) ? { text: '-', ink: MUTED } : null)),
    }));
    for (const s of answer.shifts) {
        const by = new Map();
        for (const n of answer.needs) if (n.shift === s.id) { const o = by.get(n.date) || { got: 0, count: 0, short: 0 }; o.got = Math.max(o.got, n.got); o.count = Math.max(o.count, n.count); o.short = Math.max(o.short, n.count - n.got); by.set(n.date, o); }
        if (by.size) rows.push({ text: `on ${s.name}`, cells: answer.dates.map((d) => { const o = by.get(d); return o ? { text: String(o.got), ink: o.short > 0 ? '#ffffff' : MUTED, fill: o.short > 0 ? '#c0392b' : undefined, weight: o.short > 0 ? 700 : 400 } : null; }) });
    }
    return gridPicture({ title, lines: [], columns, rows, after: ends.map(([name]) => name), cell: answer.dates.length > 21 ? 26 : 34, legend: [...answer.shifts.map((s) => ({ text: `${s.short}  ${s.name}`, fill: tone.get(s.id)[0], edge: tone.get(s.id)[1] })), ...(answer.people.some((p) => p.off.length) ? [{ text: '-  off', fill: '#ffffff' }] : [])] });
}
