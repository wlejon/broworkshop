// lib/report/claims.js — a sentence somebody wrote, held against the numbers.
//
// A claim is text, or `{ text, from, says }`: `from` the id of the finding it
// rests on, `says` what it comes to when the words do not make that plain:
//
//   { more: 'North', than: 'South' }   { most: 'North' }   { least: 'South' }
//   { rises: true }   { falls: true }                   trends and relations
//   { unclear: true }                                   no clear difference
//   { same: true, within: 5 }                           no difference that matters
//   { states: true }                                    only quotes numbers
//
// `between: ['North', 'South']` beside `unclear` or `same` means these two alone.
//
// Without `says` the words are read. What cannot be read is refused too, with
// how to say it: a claim nobody could check is not carried by the numbers.

import { POINTS, num, withUnit } from './words.js';

const words = (s) => new RegExp(`(?<![\\p{L}\\d])(?:${s})(?![\\p{L}\\d])`, 'giu');
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const UP = 'higher|more|longer|greater|larger|bigger|heavier|taller|older|above|rose|rises?|rising|risen|increas(?:e|es|ed|ing)|grew|grows?|growing|grown|climb(?:s|ed)|rais(?:es|ed)|boost(?:s|ed)|(?:went|goes|go|is|was) up';
const DOWN = 'lower|less|fewer|shorter|smaller|lighter|younger|below|fell|falls?|falling|fallen|decreas(?:e|es|ed|ing)|declin(?:e|es|ed|ing)|drops|dropped|shrank|shrinks|reduc(?:es|ed)|cuts|(?:went|goes|go|is|was) down';
const TOP = 'highest|tallest|longest|greatest|largest|biggest|heaviest|oldest|the most|top', BOTTOM = 'lowest|shortest|least|smallest|lightest|youngest|fewest';
const THAN = words('than|compared (?:with|to)|against|versus|vs');
const UNSETTLED = /\b(no|not|without)( an?y?)? (clear|clearly|certain|detectable|significant|significantly|sure|settled)\b|\b(does|do|did) not settle\b|\bunclear\b/i;
const SAME = /\bno (\w+ )?(differences?|effects?|changes?|links?|relations?|trends?|relationship)\b|\bthe same\b|\bequal(ly)?\b|\bidentical\b|\bunrelated\b|\bindependent of\b|\b(does|do|did)(n['\u2019]t| not) (differ|change|matter|depend)\b|\bmakes no difference\b/i;
const DENIES = /\b(not|never|neither|nor)\b|n['\u2019]t\b/i;
const CAUSE = words("because(?: of)?|caus(?:e|es|ed|ing)|leads? to|led to|due to|thanks to|results? in|resulted in|drives|driven by|effects? of|affect(?:s|ed)?|impact(?:s|ed)?|improv(?:es|ed)|reduc(?:es|ed)|rais(?:es|ed)|boost(?:s|ed)|prevent(?:s|ed)?|responsible for|makes?(?! (?:up|no)\\b)");
const CERTAIN = words('prov(?:e|es|ed|en)|proof|undoubtedly|without (?:a )?doubt|definitely|guarante(?:e|es|ed)|certainly');
const EVERY = words('every(?:one|body)?(?! (?:further|extra|additional|\\d))|always|nobody|no one');
// "This does not show that ..." says neither that it causes nor that it is certain.
const DISCLAIMS = /\b(not|cannot|can['\u2019]t|nor|n['\u2019]t) (\w+ ){0,3}(show|mean|prove|say|tell|imply|establish)\b/i;
const MONTH = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*';

const SAYS = ['more', 'than', 'most', 'least', 'rises', 'falls', 'unclear', 'same', 'within', 'between', 'states'];

/** Where each group is named in a text: `[{ name, at }]`, in the order they come; the text without them. */
function named(text, f) {
    const found = [];
    let rest = text;
    for (const { name } of [...f.groups].sort((a, b) => b.name.length - a.name.length)) {
        // A yes or no is also written "where rain is no than where it is yes".
        const yes = /^(.*): (yes|no)$/.exec(name);
        rest = rest.replace(words(yes ? `(?:${esc(yes[1])}(?::| is| was)|where it (?:is|was)) ${yes[2]}` : esc(name)), (m, at) => { found.push({ name, at }); return ' '.repeat(m.length); });
    }
    return { found: found.sort((a, b) => a.at - b.at), rest };
}

/** The directions a text says, each 1 or -1, by the column's own words too. */
function directions(text, column) {
    const out = [], add = (list, sign) => { if (list) for (const m of text.matchAll(words(list))) if (!/^\s*than\s+\d/.test(text.slice(m.index + m[0].length))) out.push({ sign, at: m.index }); };
    add([UP, ...(column.more || []).map(esc)].join('|'), 1); add([DOWN, ...(column.less || []).map(esc)].join('|'), -1);
    if (column.better) { const s = column.better === 'higher' ? 1 : -1; add('better|improv(?:es|ed)', s); add('worse', -s); }
    return out.sort((a, b) => a.at - b.at);
}

/** What a text says of a finding: `{ says: [...] }`, or `{ why }` when it cannot be read. */
export function readClaim(text, f) {
    const { found, rest } = named(text, f), both = f.kind === 'relate', column = both ? { ...f.value, more: [...f.value.more, ...f.by.more], less: [...f.value.less, ...f.by.less] } : f.value, names = [...new Set(found.map((g) => g.name))];
    const pair = f.groups.length > 2 && names.length === 2 ? { between: names } : {};
    if (UNSETTLED.test(rest)) return { says: [{ unclear: true, ...pair }] };
    if (SAME.test(rest)) { const m = /\bwithin (\d[\d,.]*)/i.exec(rest); return { says: [{ same: true, ...pair,...(m ? { within: Number(m[1].replace(/,/g, '').replace(/\.$/, '')) } : {}) }] }; }
    const dirs = directions(rest, column), one = dirs.length && dirs.every((d) => d.sign === dirs[0].sign) ? dirs[0].sign : 0;
    const tops = [...[...rest.matchAll(words(TOP))].map((m) => ({ k: 'most', at: m.index })), ...[...rest.matchAll(words(BOTTOM))].map((m) => ({ k: 'least', at: m.index }))].sort((a, b) => a.at - b.at);
    if ((dirs.length || tops.length) && DENIES.test(rest)) return { why: 'it denies something, which can be meant in two ways' };
    if (f.pairs.length) {
        if (tops.length) {
            if (names.length < tops.length) return { why: 'it does not say which group it is about' };
            if (names.length === 1) return { says: [{ [tops[0].k]: names[0] }] };
            // "Highest in A and lowest in B": each word goes with the name that comes after it, or before when all do.
            const after = tops.map((t) => found.find((g) => g.at > t.at)), before = tops.map((t) => [...found].reverse().find((g) => g.at < t.at)), use = after.every(Boolean) && new Set(after.map((g) => g.name)).size === tops.length ? after : before;
            return use.every(Boolean) && names.length === tops.length ? { says: tops.map((t, i) => ({ [t.k]: use[i].name })) } : { why: 'it names more groups than it says something of' };
        }
        if (one && names.length === 1) {
            if (f.groups.length === 2) return { says: [one > 0 ? { more: names[0], than: other(f, names[0]) } : { more: other(f, names[0]), than: names[0] }] };
            return /\b(others?|rest|elsewhere|anywhere)\b/i.test(rest) ? { says: [{ [one > 0 ? 'most' : 'least']: names[0] }] } : { why: `it does not say than what ${names[0]} is ${one > 0 ? 'more' : 'less'}` };
        }
        if (one && names.length === 2) {
            const than = [...rest.matchAll(THAN)][0];
            if (!than) return { why: 'it does not say which of the two is the greater' };
            const past = found.filter((g) => g.at > than.index), first = found.find((g) => g.at < than.index), object = past[0], subject = first || past.find((g) => g.name !== (object && object.name));
            if (object && subject && object.name !== subject.name) return { says: [one > 0 ? { more: subject.name, than: object.name } : { more: object.name, than: subject.name }] };
        }
        if (dirs.length) return { why: 'it does not say plainly which group is the greater' };
    } else if (dirs.length && (f.kind === 'trend' || f.kind === 'relate')) {
        // "Longer waits go with lower scores": two directions make one relation.
        const s = f.kind === 'relate' && dirs.length === 2 ? dirs[0].sign * dirs[1].sign : one;
        return s ? { says: [s > 0 ? { rises: true } : { falls: true }] } : { why: 'it goes both up and down' };
    }
    if (numbersIn(rest).length) return { says: [{ states: true }] };
    return { why: 'it says nothing the numbers could carry or refuse' };
}
const other = (f, name) => f.groups.find((g) => g.name !== name).name;

// --- one thing said ---------------------------------------------------------------------------

const refuse = (fault, what, remedy) => ({ fault, severity: 'error', what, remedy });
const unit = (f, v, d = 3) => (f.kind === 'share' ? `${num(100 * v, 0)} ${POINTS}` : withUnit(num(v, Math.max(0, d - 1 - Math.floor(Math.log10(Math.abs(v) || 1)))), f.writer.apart));
const from = (f, lo, hi) => `anything from ${unit(f, lo)} to ${unit(f, hi)}`;

/** Holds `{ more, than }` and its like against a finding: a fault, or null when the numbers carry it. */
function holds(s, f) {
    for (const k in s) if (!SAYS.includes(k)) throw new Error(`report: a claim cannot say "${k}"; there are ${SAYS.join(', ')}`);
    for (const k of ['more', 'than', 'most', 'least']) if (s[k] !== undefined && !f.groups.some((g) => g.name === String(s[k]))) throw new Error(`report: finding "${f.id}" has no group "${s[k]}"; there are ${f.groups.map((g) => g.name).join(', ') || 'none'}`);
    if (s.states) return null;
    // Of all the groups, or of two of them.
    const two = s.between && f.between(...s.between.map(String));
    if (s.between && !two) throw new Error(`report: finding "${f.id}" does not compare ${s.between.join(' and ')}; there are ${f.groups.map((g) => g.name).join(', ') || 'no groups'}`);
    if (two && two.clear && (s.unclear || s.same)) return refuse('contradicted', `The numbers do settle it: ${s.between[0]} less ${s.between[1]} is ${unit(f, two.value)}.`, 'Say what they show.');
    if (s.unclear) return f.clear && !two ? refuse('contradicted', `The numbers do settle it: ${f.headline}.`, 'Say what they show.') : null;
    if (s.same) {
        if (f.clear && !two) return refuse('contradicted', `There is a clear answer: ${f.headline}.`, 'Say what the numbers show.');
        if (f.clear === null) return refuse('unread', 'Nothing was compared in this finding.', 'Leave the claim out, or ask the question it answers.');
        // Without a margin, not seeing a difference says only that the data are few.
        const k = f.kind === 'share' ? 100 : 1, over = two ? [two] : f.pairs.length ? f.pairs : [f], lo = Math.min(...over.map((p) => p.low)) * k, hi = Math.max(...over.map((p) => p.high)) * k;
        if (s.within === undefined) return refuse('no-difference', `Not finding a difference is not finding that there is none: it could be ${from(f, lo / k, hi / k)}.`, 'Write "no clear difference", or say how small it is with `within`.');
        return lo >= -s.within && hi <= s.within ? null : refuse('no-difference', `The data do not keep it within ${num(s.within, s.within % 1 ? 1 : 0)}: it could be ${from(f, lo / k, hi / k)}.`, 'Name a wider margin, or write "no clear difference".');
    }
    if (s.rises || s.falls) {
        if (f.kind !== 'trend' && f.kind !== 'relate') throw new Error(`report: finding "${f.id}" is about groups; say { more, than }`);
        const right = s.rises ? f.estimate > 0 : f.estimate < 0;
        if (f.clear) return right ? null : refuse('contradicted', `It goes the other way: ${f.headline}.`, 'Turn the claim round.');
        return refuse('unsettled', `${f.headline}: ${from(f, f.low, f.high)} fits the data.`, 'Write "no clear trend" or "no clear relation", or gather more data.');
    }
    if (s.more !== undefined) return above(f, String(s.more), String(s.than));
    const name = String(s.most ?? s.least), top = s.most !== undefined;
    // The one it is said of is told against the one that it is true of.
    const [first] = [...f.groups].sort((a, b) => (top ? b.value - a.value : a.value - b.value)), gap = first.name !== name && f.between(first.name, name);
    if (gap && gap.clear) return refuse('contradicted', `${first.name} is ${unit(f, Math.abs(gap.value))} ${top ? 'above' : 'below'} ${name}.`, `So ${name} is not the ${top ? 'highest' : 'lowest'}.`);
    for (const g of f.groups) if (g.name !== name) {
        const bad = top ? above(f, name, g.name) : above(f, g.name, name);
        if (bad) return { ...bad, what: `${bad.what} So ${name} is not clearly the ${top ? 'highest' : 'lowest'}.` };
    }
    return null;
}
function above(f, a, b) {
    const gap = f.between(a, b);
    if (!gap) throw new Error(`report: a claim needs two groups, { more, than }, and both are "${a}"`);
    if (gap.value > 0 && gap.clear) return null;
    if (gap.value <= 0 && gap.clear) return refuse('contradicted', `It is the other way round: ${b} is above ${a} by ${unit(f, -gap.value)}.`, 'Turn the claim round.');
    return refuse('unsettled', `${a} less ${b} is ${unit(f, gap.value)}, and could be ${from(f, gap.low, gap.high)}.`, `Write "no clear difference between ${a} and ${b}", or gather more data.`);
}

// --- numbers ------------------------------------------------------------------------------------

/** The numbers a text gives: `{ v, d, kind, rough, text }`, without dates, names such as "B12", p-values and "95% interval". */
export function numbersIn(text) {
    const t = text.replace(new RegExp(`\\b(\\d{1,2} )?${MONTH} \\d{4}\\b`, 'g'), ' ').replace(/\bp\s*[<>=]\s*[\d.]+/gi, ' ').replace(/\b9[059](\.\d)?% (confidence |sure |interval)/gi, ' ').replace(/\br\s*=\s*[\u2212-]?[\d.]+/g, ' ');
    const out = [], re = /(?<![\p{L}\d.,])(\d[\d,]*(?:\.\d+)?)(?:\s*(%|percent(?!age)|per cent)|\s*((?:percentage )?points?)|(k|M)(?!\p{L}))?(?!\p{L}|\d)/gu;
    for (const m of t.matchAll(re)) {
        const s = m[1].replace(/,/g, '').replace(/\.$/, ''), scale = m[4] === 'k' ? 1e3 : m[4] === 'M' ? 1e6 : 1, d = (s.split('.')[1] || '').length, before = t.slice(0, m.index);
        const rough = /\b(about|around|roughly|nearly|almost|some|over|under|more than|less than|close to|up to)\s*[$\u20ac\u00a3]?$/i.test(before) || scale > 1, zeros = d ? 0 : (/0+$/.exec(s) || [''])[0].length;
        out.push({ v: Number(s) * scale, half: (rough && zeros && s !== '0' ? 10 ** Math.min(zeros, s.length - 1) : 10 ** -d * 0.5) * scale, kind: m[2] ? 'percent' : m[3] ? 'points' : 'plain', text: m[0].trim().replace(/,$/, '') });
    }
    return out;
}

/** Numbers in a claim that are none of the finding's. */
function strangers(text, f, says) {
    const { found, rest: bare } = named(text, f), names = new Set(found.map((g) => g.name)), out = [], pair = says.find((s) => s.more !== undefined);
    // A number in a column's name, as in "30-day visits", is no claim.
    const rest = [f.said, f.value.label, f.value.name, f.by && f.by.label, f.by && f.by.name].filter(Boolean).reduce((s, k) => s.replace(words(esc(k)), ' '), bare);
    const fits = (o) => {
        if (!o.of) return true;
        if (typeof o.of === 'string') return !names.size || names.has(o.of);
        // "20% more than B" is of B, not of A.
        if (o.of[2]) {
            if (!pair) return names.has(o.of[0]) && names.has(o.of[1]);
            const down = directions(rest, f.value).some((d) => d.sign < 0), [a, b] = down ? [pair.than, pair.more] : [pair.more, pair.than];
            return o.of[0] === String(a) && o.of[1] === String(b);
        }
        return !names.size || [...names].some((n) => o.of.includes(n));
    };
    for (const q of numbersIn(rest)) {
        // The margin a writer names is the writer's own.
        if (says.some((s) => s.within === q.v)) continue;
        if (q.kind === 'plain' && /^(19|20)\d\d$/.test(q.text) && (!f.years || (q.v >= f.years[0] && q.v <= f.years[1]))) continue;
        const near = f.writer.said.filter((o) => Math.abs(Math.abs(o.v) - q.v) <= q.half * (1 + 1e-9) + 1e-12), ok = near.filter(fits);
        if (q.kind === 'percent' ? ok.some((o) => o.kind === 'share' || o.kind === 'relative') : ok.some((o) => o.kind === q.kind || (q.kind === 'plain' && o.kind === 'points'))) continue;
        if (q.kind === 'percent' && ok.some((o) => o.kind === 'points')) { out.push(refuse('points', `${q.text} is a difference of ${POINTS}, not a percentage of anything.`, `Write "${num(q.v)} ${POINTS}".`)); continue; }
        if (near.length && !ok.length) { out.push(refuse('number', `${q.text} is there, but it belongs to ${owner(near[0].of)}.`, 'Quote the number of the group the claim names.')); continue; }
        out.push(refuse('number', `${q.text} is not among the numbers of this finding.`, `Quote one of them: ${f.sentence}`));
    }
    if (pair) {
        const m = /\b(twice|doubled?|halved?|half|tripled?|(\d+(?:\.\d+)?) times)\b/i.exec(rest);
        if (m) {
            const k = m[2] ? Number(m[2]) : /^(twice|dou)/i.test(m[1]) ? 2 : /^hal/i.test(m[1]) ? 0.5 : 3, val = (n) => f.groups.find((g) => g.name === String(n)).value, r = val(pair.more) / val(pair.than), at = k < 1 ? 1 / r : r;
            if (!(Math.abs(at / k - 1) <= 0.1)) out.push(refuse('number', `${pair.more} is ${num(r, 1)} times ${pair.than}, not ${m[1]}.`, 'Say how many times it is.'));
            else for (let i = out.length - 1; i >= 0; i--) if (m[2] && out[i].what.startsWith(`${m[2]} `)) out.splice(i, 1);
        }
    }
    return out;
}
const owner = (of) => (typeof of === 'string' ? of : `${of[0]} and ${of[1]}${of[2] ? `, as a part of ${of[1]}` : ''}`);

// --- a whole claim ------------------------------------------------------------------------------

/** The finding a text is about: the one whose names and groups it mentions most, or null when that is not plain. */
export function aboutWhich(text, findings) {
    const has = (s) => s && words(esc(s)).test(text), stem = (s) => String(s).split(/[^\p{L}]+/u).filter((x) => x.length > 3).some((x) => new RegExp(`(?<!\\p{L})${esc(x.slice(0, Math.max(4, x.length - 3)))}`, 'iu').test(text));
    const score = (f) => {
        const col = (c, k) => (!c ? 0 : has(c.label) || has(c.name) || c.words.some(has) ? 2 * k : stem(c.label) || stem(c.name) ? k : 0);
        return col(f.value, 2) + (f.said && stem(f.said) ? 2 : 0) + (f.kind === 'relate' ? col(f.by, 2) : col(f.by, 0.5)) + 1.5 * Math.min(2, new Set(named(text, f).found.map((g) => g.name)).size)
            + (f.kind === 'trend' && (/\b(since|over time|years?|months?|weeks?|trend)\b/i.test(text) || (f.years && numbersIn(text).some((q) => q.v >= f.years[0] && q.v <= f.years[1] && /^\d{4}$/.test(q.text)))) ? 1.5 : 0);
    };
    const s = findings.map((f) => ({ f, s: score(f) })).filter((q) => q.s > 0).sort((a, b) => b.s - a.s);
    return !s.length ? { why: 'It is about none of the questions that were asked.', f: null } : s.length > 1 && s[1].s === s[0].s ? { why: `It could rest on ${s.filter((q) => q.s === s[0].s).map((q) => `"${q.f.id}"`).join(' or ')}.`, f: null } : { f: s[0].f };
}

/** Words that say more than any numbers of this kind can. `chance` is the column whose groups were drawn by lot, or null. */
export function overreach(text, f, chance) {
    const out = [], plain = DISCLAIMS.test(text);
    if (!plain) {
        const c = [...text.matchAll(CAUSE)][0];
        if (c && !chance) out.push(refuse('cause', `"${c[0]}" says why; these data were observed, not assigned at random, and show only what goes with what.`, 'Say that the two go together, or set `design: { randomised: column }` if chance decided the groups.'));
        else if (c && f && !((f.kind === 'compare' || f.kind === 'share') && f.by && f.by.name === chance)) out.push(refuse('cause', `"${c[0]}" says why, and chance decided only "${chance}", which this finding is not about.`, 'Say that the two go together.'));
        const p = [...text.matchAll(CERTAIN)][0];
        if (p) out.push(refuse('certainty', `"${p[0]}" is more than data can give: they make a claim likely.`, 'Say what was found, with its interval.'));
    }
    return out;
}

/** Everything wrong with a claim: `{ text, finding, says, faults }`. No faults: the numbers carry it. */
export function checkClaim(claim, findings, chance = null) {
    const c = typeof claim === 'string' ? { text: claim } : claim, { text } = c;
    if (typeof text !== 'string' || !text.trim()) throw new Error('report: a claim is a sentence, or { text, from, says }');
    let f = null, faults = [];
    if (c.from !== undefined) {
        f = findings.find((x) => x.id === c.from);
        if (!f) throw new Error(`report: no finding "${c.from}"; there are ${findings.map((x) => x.id).join(', ')}`);
    } else {
        const w = aboutWhich(text, findings);
        f = w.f;
        if (!f) return { text, finding: null, says: [], faults: [...overreach(text, null, chance), refuse('unread', w.why, 'Say which finding it rests on, as { text, from: id }, or ask the question that would answer it.')] };
    }
    faults = overreach(text, f, chance);
    const read = readClaim(text, f), says = c.says ? [].concat(c.says) : read.says || [];
    if (!says.length) faults.push(refuse('unread', `What it claims could not be read: ${read.why}.`, 'Write it more plainly, or add `says`, such as { more: \'A\', than: \'B\' }.'));
    for (const s of says) { const bad = holds(s, f); if (bad) faults.push(bad); }
    // The words must not say the opposite of what was declared.
    if (c.says && read.says && !faults.length) for (const s of read.says) if (holds(s, f)) { faults.push({ fault: 'words', severity: 'warning', what: 'Its words read as something the numbers do not carry, though what it `says` holds.', remedy: 'Word it as plainly as `says` has it.' }); break; }
    const all = [...text.matchAll(EVERY)][0], pair = says.find((s) => s.more !== undefined);
    if (all && f.kind === 'compare') { const share = pair && f.above ? f.above(String(pair.more), String(pair.than)) : null; faults.push(refuse('every', `"${all[0]}" is of single ones, and the numbers are of averages${share !== null ? `: a value of ${pair.more} is above one of ${pair.than} ${num(100 * share)}% of the time` : ''}.`, 'Say "on average".')); }
    else if (all && !DISCLAIMS.test(text)) faults.push(refuse('every', `"${all[0]}" allows no exception, and the numbers have some.`, 'Say what holds on the whole.'));
    faults.push(...strangers(text, f, says));
    return { text, finding: f, says, faults };
}
