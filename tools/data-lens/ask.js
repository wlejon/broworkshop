// ask.js — talk to your data: a question in, a view and an answer out.
//
// The companion proposes a spec; Data Lens renders it and sends back the
// findings and the numbers the view actually drew; the companion revises,
// or answers from those numbers. It never sees rows it didn't ask for and
// can't name a field that doesn't exist (the reply's schema enumerates them).
//
//   const r = await askData(companion, lens, 'which regions grow fastest?', { onStep });
//   // r = { answer, spec, rounds: [{ thought, spec, findings, ms }], ms }

import { OPS } from './filter.js';
import { gapText } from './views/table.js';
import { missingSpan } from './views/format.js';
import { groundAnswer, faultsOf, tidy } from './evidence.js';
import { spansIn } from './spans.js';
import { derivedText } from './derive.js';
import { notesText } from './notes.js';
import { tableAgg } from './views/agg.js';
import { versusText, REST } from './views/versus.js';

export function profileText(prof) {
    return prof.fields.map((f) => {
        let d = `- ${f.name} (${f.kind}`;
        if (f.kind === 'number' || f.kind === 'id') d += `, ${+f.min.toPrecision(4)} to ${+f.max.toPrecision(4)}`;
        else if (f.kind === 'time') d += `, ${new Date(f.min).toISOString().slice(0, 10)} to ${new Date(f.max).toISOString().slice(0, 10)}`;
        else d += `, ${f.distinct} distinct` + (f.top.length ? ': ' + f.top.slice(0, f.kind === 'category' ? 12 : 3).map((t) => JSON.stringify(String(t.value))).join(', ') : '');
        if (f.derivedFrom) d += `, ${derivedText(f.derivedFrom)}`;
        if (f.nulls) d += `, ${f.nulls} empty`;
        if (f.outlier) d += `, its max ${f.outlier.value} (${f.outlier.rows} row${f.outlier.rows > 1 ? 's' : ''}) is over 5x the next highest value, ${f.outlier.next}`;
        return d + ')';
    }).join('\n');
}

export function replySchema(prof) {
    return {
        type: 'object',
        properties: {
            // Caps well above the word limits the prompt states: a backstop, never the editor.
            thought: { type: 'string', maxLength: 500 },
            spec: specSchema(prof),
            done: { type: 'boolean' },
            answer: { type: 'string', maxLength: 700 },
        },
        required: ['thought', 'spec', 'done', 'answer'],
    };
}

/** A view spec as the model writes it: every field name an enum of the real ones. */
export function specSchema(prof) {
    const names = prof.fields.map((f) => f.name);
    return {
                type: 'object',
                properties: {
                    view: { enum: ['table', 'bar', 'line', 'scatter'] },
                    x: { enum: names.concat(['']) },
                    y: { enum: names.concat(['']) },
                    versus: { enum: prof.fields.filter((f) => f.kind === 'number').map((f) => f.name).concat([REST, '']) },
                    agg: { enum: ['sum', 'avg', 'max', 'min', 'count', 'share'] },
                    scale: { enum: ['linear', 'log'] },
                    where: {
                        type: 'array',
                        items: {
                            type: 'object',
                            properties: { field: { enum: names }, op: { enum: OPS }, value: { type: 'string' } },
                            required: ['field', 'op', 'value'],
                        },
                    },
                    highlight: { type: 'array', items: { type: 'string' } },
                    columns: { type: 'array', items: { enum: names } },
                    limit: { type: 'integer' },
                    smooth: { type: 'integer' },
                    split: { enum: prof.fields.filter((f) => f.kind === 'category').map((f) => f.name).concat(['']) },
                    group: { enum: prof.fields.filter((f) => f.kind === 'category' || f.kind === 'bool' || f.kind === 'time').map((f) => f.name).concat(['']) },
                    sort: { type: 'object', properties: { field: { enum: names.concat(['', 'rows']) }, dir: { enum: ['desc', 'asc'] } }, required: ['field', 'dir'] },
                    title: { type: 'string', maxLength: 90 },
                },
                required: ['view', 'x', 'y', 'versus', 'agg', 'scale', 'where', 'highlight', 'columns', 'sort', 'limit', 'smooth', 'split', 'group', 'title'],
    };
}

/** The spec fields explained, for any prompt that asks the model for specs. */
export const SPEC_HELP = `Spec fields: view (table, bar, line, scatter), x and y (field names; y "" means count rows), versus (bars only: a second measure in the same unit, drawn beside y for each x with the ratio between them, e.g. one engine's time against another's; "${REST}" sets the rows where keeps beside all the others, by the same measure, for "how do these compare with the rest": use avg, since the sides differ in size, and x "" for just two bars, one for each side, which is the whole answer to "are these bigger than the others"; "" for none), agg (sum, avg, max, min, count: how the rows sharing an x become one value; a price or a rate is never summed; share, bars only with y "": the percentage of all of each x's rows that where keeps (where says what is counted; it does not shrink what it is out of), so where failed = true by team is each team's failure rate, the way to rank groups of different sizes), scale (linear, log), where (filters: field, op, value as text; value may be another field's name, to compare the two in each row: removed > added), highlight (what answers the question: bar labels, drawn bright with the rest dimmed; for split lines the line names; for one line the x values to mark and label, e.g. a peak's date; [] for none), columns (table only: the fields that answer the question, most important first; [] for all), sort (table only: order rows by a field, desc or asc; field "" for none), limit (how many rows, or bars, to show; 0 for all), smooth (lines only: average each point over this many, e.g. 7 to see past a weekly rhythm; 0 for none), split (lines only: a category field to draw one line per value, e.g. one per store, so they can be compared in one view; "" for one line), group (tables only: a category field to make one row per value, with agg (sum, avg, max or min) of each numeric column and a rows count, e.g. to compare two measures per library side by side; grouped by a date it is one row per day and names the days with no rows at all; sort may use "rows"; "" for plain rows), title (the question the view answers, in plain words).
Bars compare a category against a measure, or two measures against each other (versus) across a category. Lines show a measure over time or an ordered number. Scatter relates two measures. Table lists rows. Which group has the most, or the least, of one measure is a bar chart, where the difference is seen, not a grouped table.`;

const SYSTEM = `You are the companion inside Data Lens, a tool that shows a dataset as a table or chart and checks every view against the data.
A person asks a question. You reply with one JSON object: a short thought, the view spec that answers it, done, and an answer.
${SPEC_HELP}
A table answering a question shows only the columns that matter, sorted so the answer reads from the top.
When you are done, the view is what the person looks at beside your answer: make it show the answer (highlight what you name). When a highlight is all that is left to add, add it in the reply that sets done true.
After each view you are shown what Data Lens drew (the numbers) and its findings (what the view gets wrong).
Set done true only when the view is right and has no findings you can fix; then answer in one or two sentences (at most 60 words) using only the numbers shown to you. Answer every part of the question: "by how much" wants the size against what is usual. While done is false, answer is "". Keep each thought under 50 words.
A count says how many, not how likely: where groups differ in size, say what it is out of ("12 of 16"), and never "all" unless the two numbers are equal.
Never invent numbers, nor what a code or abbreviation in the data stands for: say it as the data has it. If the data cannot answer the question, say so in the answer.
Your thoughts are guesses until a view shows them: the answer states only what a view showed, and drops any guess a view contradicted.
Know the view only from what Data Lens reports it drew: if it says a table is not sorted, it is not sorted, whatever you asked for. If the view is not what you meant, fix the spec rather than describing it as you meant it.`;

export function drawnText(m) {
    if (!m) return '(nothing drawn)';
    // Told as a filtered view, a share was taken to be of the kept rows alone,
    // and its right bars thrown away.
    if (m.shareOf) {
        const of = new Map((m.outOf || []).map(([n, kept, all]) => [n, ` (${kept} of ${all})`]));
        return `each bar is out of all the rows its label has, kept or not: the percent of them ${m.shareWhere} (that many of its rows): ` +
            m.series.map(([k, v]) => `${k}: ${+v.toPrecision(3)}%${of.get(k) || ''}`).join('; ') +
            `\n  ${m.series.filter(([, v]) => v >= 99.995).length} of these ${m.series.length} bars are at 100%, so ${m.series.every(([, v]) => v >= 99.995) ? 'every row of each meets it' : 'this does rank them by rate'}` + (m.series.some(([, v]) => v === 0) ? `; ${m.series.filter(([, v]) => v === 0).length} are at 0%` : '') +
            `\n  in all the filter keeps ${m.rowsMatched} of ${m.rowsAll} rows` + leftOut(m);
    }
    if (m.versus && m.versus.field === REST) return seriesText(m);
    // The page says how many rows a filter kept; so is the companion told.
    return (m.filtered ? `from the ${m.rowsMatched} of ${m.rowsAll} rows the filter keeps${m.where ? ` (${m.where})` : ''}: ` : '') + seriesText(m) +
        (m.outOf ? `\n  the filter keeps, of all the rows each has: ${m.outOf.map(([n, kept, all]) => `${n} ${kept} of ${all}`).join('; ')}` : '') + partText(m);
}

function leftOut(m) {
    return m.categoriesShown < m.categoriesTotal ? `\n  these are the ${m.categoriesShown} highest of ${m.categoriesTotal}: the ${m.categoriesTotal - m.categoriesShown} not named are no higher, so none shown is the lowest` + (m.otherIs ? `; "other" is their ${m.otherIs}` : '') + (m.shareOf && m.otherOutOf ? `, ${m.otherOutOf[0]} of their own ${m.otherOutOf[1]} rows: not their part of the ${m.rowsMatched} the filter keeps` : '') : '';
}

// The months the data has only part of, where totals are compared.
const partText = (m) => (m.partMonths && m.partMonths.length ? `\n  not whole: ${m.partMonths.map(([k, has, of]) => `the data covers only ${has} of the ${of} days of ${k}`).join('; ')}, so a low total there is no fall: judge by the whole months` : '');

const byValue = (series) => series.slice().sort((a, b) => b[1] - a[1]);

function seriesText(m) {
    const s = m.series;
    if (Array.isArray(s) && m.view === 'table') {
        // Say what the table is, not only what's in it: the model must not
        // assume an order or a count the view doesn't have.
        return (m.groupedBy ? `a table of ${m.rowsShown} of ${m.rowsTotal} ${m.groupedBy} values (one row per ${m.groupedBy}), ` : `a table of ${m.rowsShown} of ${m.rowsTotal} rows, `) +
            (m.sort ? `sorted by ${m.sort.field} ${m.sort.dir}` : 'in the file\'s order (not sorted)') +
            `, columns ${JSON.stringify(m.fieldsShown)}; ${m.rowsTotal > s.length ? `the first ${s.length} ` : ''}rows: ` + JSON.stringify(s) +
            (m.tallies || []).map((t) => `\n  how many of all ${m.rowsTotal} rows have each ${t.field}: ` + t.counts.map(([v, n]) => `${v}: ${n}`).join('; ') +
                (t.values > t.counts.length ? `; and ${t.values - t.counts.length} more values` : '')).join('') +
            (m.gaps ? (m.gaps.length ? `\n  no rows at all ${m.gaps.slice(0, 6).map(gapText).join('; ')}` : `\n  no ${m.groupedBy} missing between the first and last`) : '');
    }
    if (m.view === 'line' && m.lines) {
        const kv = (l) => l.map(([k, v]) => `${k}: ${v}`).join('; ');
        return (m.smoothed ? `every value below is the average of ${m.smoothed} up to it, not that one's own: say "average", and draw it without smooth to give a single day's\n` : '') + m.lines.map((l, i) => {
            const samples = m.lineSamples ? m.lineSamples[i] : s;
            const change = l.first[1] ? Math.round((l.last[1] - l.first[1]) / Math.abs(l.first[1]) * 100) : null;
            return (l.name ? `line "${l.name}": ` : 'the line: ') +
                `starts ${l.first[0]}: ${l.first[1]}, ends ${l.last[0]}: ${l.last[1]}` + (change != null ? ` (${change >= 0 ? '+' : ''}${change}%)` : '') +
                `\n  typical (median) ${l.median}, four in five between ${l.p10} and ${l.p90}` + (l.peakRatio ? `; the highest is ${l.peakRatio}x the typical` : '') +
                `\n  highest ${kv(l.highest)}\n  lowest ${kv(l.lowest)}` +
                (l.gapEdges.length ? `\n  no data ${l.gapEdges.slice(0, 4).map(([a, b]) => `${missingSpan(a[0], b[0])} (last value before: ${a[1]} on ${a[0]}; first after: ${b[1]} on ${b[0]})`).join('; ')}`
                    : l.none ? `\n  ${l.none.n} ${l.none.unit}s have no rows at all and count as 0, the longest run of them ${l.none.longest[0]} to ${l.none.longest[1]} (${l.none.longest[2]} ${l.none.unit}s)` : '\n  no gaps') +
                (l.thirds ? `\n  the average over each third of the time: ${l.thirds.map(([a, b, v]) => `${v} (${a} to ${b})`).join(', then ')}. A trend is in these, not in the two ends, which are two points; where they go up and down there is none` : '') +
                `\n  sampled: ${kv(samples)}`;
        }).join('\n');
    }
    if (Array.isArray(s)) return (m.versus ? versusText(m) : `drawn (label, ${m.measure || 'value'}): ` + s.map(([k, v]) => `${k}: ${v}`).join('; ')) +
        (m.inOrder ? `\n  in their own order, not ranked; the highest are ${byValue(s).slice(0, 4).map(([k, v]) => `${k} (${v})`).join(', ')} and the lowest ${byValue(s).slice(-2).reverse().map(([k, v]) => `${k} (${v})`).join(', ')}` : '') +
        leftOut(m) +
        (m.zeroBars && m.zeroBars.length ? `\n  ${m.zeroBars.length} of them are 0, drawn as empty slots: ${m.zeroBars.slice(0, 8).join(', ')}${m.zeroBars.length > 8 ? '…' : ''}` : '');
    if (s && s.points != null) return `scatter of ${s.points} points, pearson ${s.pearson}, x ${s.x.join(' to ')}, y ${s.y.join(' to ')}` +
        (s.higher ? `\n  ${s.higher.map(([f, n]) => `${f} is the higher in ${n}`).join(', ')} of the ${s.points} points` : '') +
        (s.edges ? `\n  points at the edges, each a single row, the extreme and not typical of others like it (${s.nameField}: x, y): ` + s.edges.map(([why, n, x, y]) => `${n}: ${x}, ${y} (${why})`).join('; ') : '');
    return '(no numbers)';
}

/**
 * A finding is the agent's when its spec can change it: anything about
 * faithfulness to the data, or a look finding with a spec fix. Anything else
 * (a flaw in Data Lens's own page) belongs to the tool.
 */
export function agentOwns(f) {
    return f.check === 'faithful' || !!f.fix || f.kind === 'spec-error';
}

/** What heal changed in the model's spec, and why: so it doesn't put it back. */
function fixedText(steps) {
    const applied = (steps || []).flatMap((s) => s.applied);
    if (!applied.length) return 'Data Lens drew it as you specified. ';
    return 'Data Lens changed your spec before drawing it:\n' +
        applied.map((a) => `- ${JSON.stringify(a.fix)}, because ${a.kind}: ${a.message}`).join('\n') + '\n';
}

function findingsText(list) {
    const mine = list.filter(agentOwns), tools = list.filter((f) => !agentOwns(f));
    let s = mine.length
        ? 'findings about your view:\n' + mine.map((f) => `- ${f.kind}: ${f.message}` + (f.fix ? ` (a fix exists: ${JSON.stringify(f.fix)})` : '')).join('\n')
        : 'findings about your view: none';
    if (tools.length) s += `\n(${tools.length} finding(s) about Data Lens's own page, not your view; they are reported to its developer and you can ignore them.)`;
    return s;
}

/** A spec as the model wrote it, made into Data Lens's: empty parts dropped; numbers stay text until filter.js reads them. */
export function specFrom(raw) {
    const s = Object.assign({}, raw);
    if (s.view === 'table') {
        delete s.x; delete s.y;
        if (s.group) s.agg = tableAgg(s); else delete s.agg;
    }
    if (s.view !== 'table' || !s.group) delete s.group;
    if (s.view !== 'table' || !s.columns || !s.columns.length) delete s.columns;
    if (s.view !== 'table' || !s.sort || !s.sort.field) delete s.sort;
    if (s.limit > 0 && s.view === 'table') s.rowLimit = s.limit;
    else if (s.limit > 0) { s.topN = s.limit; }
    delete s.limit;
    if (s.view !== 'line' || !(s.smooth > 1)) delete s.smooth;
    if (s.view !== 'line' || !s.split) delete s.split;
    if (s.view === 'bar' && s.agg === 'share') delete s.y;
    else if (s.agg === 'share') s.agg = s.y ? 'avg' : 'count';
    // Bars without an x are the two sides of a filter, whatever else was put there.
    if (s.view === 'bar' && s.x === '' && (s.where || []).length && s.agg !== 'share') s.versus = REST;
    if (s.versus === REST ? s.view !== 'bar' || s.agg === 'share' || !(s.where || []).length
        : s.view !== 'bar' || !s.y || s.agg === 'count' || s.versus === s.y || !s.versus) delete s.versus;
    if (s.y === '') { s.agg = 'count'; delete s.y; }
    if (!s.where || !s.where.length) delete s.where;
    if (!s.x) { delete s.x; if (s.versus === REST) delete s.highlight; }   // two bars, both the answer
    if (!s.highlight || !s.highlight.length) delete s.highlight;
    if (s.scale === 'linear') delete s.scale;
    return s;
}

// Whether two specs draw the same view: the title and the scale only change
// how it looks. What is highlighted does count, since pointing out the answer
// in the view it already has is what the companion is asked to do.
function drawsSame(a, b) {
    if (!a || !b) return false;
    const look = new Set(['title', 'scale', 'labelAngle', 'horizontal', 'opacity', 'pointSize', 'wrap', 'decimals']);
    const data = (s) => JSON.stringify(Object.keys(s).filter((k) => !look.has(k)).sort().map((k) => [k, s[k]]));
    return data(a) === data(b);
}

// A filter the question before left in place, which neither this question nor
// the answer mentions: "85 of 320 cases fail" when 94 do, and 85 are libraries.
function carriedFilters(spec, last, question, answer) {
    const before = new Set(((last && last.where) || []).map((w) => JSON.stringify([w.field, w.op, String(w.value)])));
    const said = `${question} ${answer}`.toLowerCase();
    return ((spec && spec.where) || []).filter((w) => before.has(JSON.stringify([w.field, w.op, String(w.value)])))
        .filter((w) => {
            // "libraries" is said by "library", "diverge" by "divergence".
            const v = String(w.value).toLowerCase();
            return !said.includes(v.length > 5 ? v.slice(0, Math.max(5, v.length - 3)) : v) && !said.includes(String(w.field).toLowerCase());
        })
        .map((w) => ({ text: `${w.field} ${w.op} ${w.value}`, kind: 'answer-unsaid-filter',
            why: `the numbers are only of the rows where ${w.field} ${w.op} ${JSON.stringify(w.value)}, a filter left from the question before that neither this question nor your answer mentions. Draw the view without it, or say whom the numbers are of` }));
}

/**
 * lens: { prof(), apply(spec) -> { manifest, findings }, heal() -> same }.
 * The companion's spec is applied as an agent change (not pinned); heal's own
 * rule fixes run after each proposal, so the model sees only what remains.
 */
export async function askData(companion, lens, question, opts) {
    const o = opts || {};
    const prof = lens.prof();
    const schema = replySchema(prof);
    const t0 = Date.now();
    const rounds = [];
    const pins = lens.pins();
    const pinText = pins.length ? `\nThe person fixed these choices; they stay whatever you propose: ${pins.map(([k, v]) => `${k} = ${JSON.stringify(v)}`).join(', ')}.` : '';
    // Earlier turns, so a follow-up ("now only Africa") builds on the view it
    // follows. The prompt quotes no example: an answer once spoke of it.
    // The field list and notes are read as well: Data Lens counted them.
    const facts = profileText(prof) + notesText(prof);
    const earlier = [{ text: facts }].concat((o.history || []).slice(-3).flatMap((t) => t.rounds || []));
    const lastTurn = (o.history || []).slice(-1)[0];
    const past = (o.history || []).slice(-3).map((t) => `Earlier question: ${t.question}\nYour view: ${JSON.stringify(t.spec)}\nYour answer: ${t.answer}`).join('\n\n');
    const head = `Dataset "${lens.name()}", ${prof.rows} rows. Fields:\n${facts}${pinText}\n\n` +
        (past ? past + '\n\nThe current view is your last one. A follow-up that narrows or changes what is shown starts from it; a question that stands on its own starts from all the rows, without the filters and highlights of the one before. The answer is for the person, about their data: it never speaks of these instructions, or of a filter that is not in use.\n\n' : '') +
        `Question: ${question}`;
    // Earlier views shrink to their facts; only the latest shows every number.
    // Keeps the prompt short however many rounds it takes.
    const transcriptOf = () => head + rounds.map((x, i) => i < rounds.length - 1
        ? `\n\nView ${i + 1}: ${JSON.stringify(x.spec)}\nIt showed: ${briefText(x.manifest)}`
        : `\n\nView ${i + 1} (the current one), you proposed: ${JSON.stringify(x.reply)}\n${fixedText(x.steps)}It drew: ${drawnText(x.manifest)}\n${findingsText(x.findings)}`).join('') +
        (rounds.length ? '\n\nNow reply again: revise the spec if the view is wrong, or set done true and answer from the numbers drawn.' : '');
    // The answer in words alone, no view with it: held to the views drawn as
    // any answer is, and put right once.
    const inWords = async (shownSoFar, ask) => {
        const say = async (what) => {
            const r = await companion.ask({ system: SYSTEM, schema: FINAL, maxNew: 400, effort: o.effort, user: `${shownSoFar}\n\n${what}` });
            const answer = r.json && r.json.answer ? tidy(r.json.answer, FINAL.properties.answer.maxLength) : '';
            return Object.assign({}, r, { answer, faults: answer ? faultsOf(groundAnswer(answer, rounds, drawnText, earlier)) : [] });
        };
        const first = await say(ask);
        if (!first.faults.length) return first;
        const again = await say(`${ask}\nYou wrote: ${JSON.stringify(first.answer)}\nBut ${first.faults.map((f) => f.why).join('; ')}. Write it again with that put right or left out, as short.`);
        return again.answer && again.faults.length < first.faults.length ? again : first;
    };
    const maxRounds = o.maxRounds || 5;
    let challenged = false, stuck = false;
    for (let i = 0; i < maxRounds; i++) {
        const transcript = transcriptOf();
        const tAsk = Date.now();
        // The ceiling holds the longest reply the schema allows, at two
        // characters a token (numbers run that short): cut off, it won't parse.
        const r = await companion.ask({ system: SYSTEM, user: transcript, schema, maxNew: 1000, effort: o.effort });
        const askMs = Date.now() - tAsk;
        if (!r.json) throw new Error('companion reply did not parse: ' + r.parseError);
        const reply = r.json;
        reply.answer = tidy(reply.answer, schema.properties.answer.maxLength);
        const spec = specFrom(reply.spec);
        let shown;
        const tLens = Date.now();
        try {
            lens.apply(spec);
            shown = lens.heal();
        } catch (e) {
            shown = { manifest: null, findings: [{ kind: 'spec-error', message: e.message }] };
        }
        // Where a round's time goes: the model (generate, and the call around
        // it: tokenize, grammar) and the lens (draw, check, heal).
        const time = { generate: r.ms, ask: askMs, lens: Date.now() - tLens, at: Date.now() - t0 };
        const round = { thought: reply.thought, spec, healed: shown.spec, steps: shown.steps || [], findings: shown.findings, ms: r.ms, time, tokens: r.tokens, promptTokens: r.promptTokens, done: reply.done, answer: reply.answer, reply, manifest: shown.manifest };
        rounds.push(round);
        if (o.onStep) o.onStep(round);
        // Hold the agent only to what its spec can change; the tool's own
        // flaws go back to the tool's developer as toolIssues.
        const theirs = shown.findings.filter((f) => !agentOwns(f));
        round.toolIssues = theirs;
        // Going round in circles: a view it already drew shows nothing new,
        // and the rounds run out on it.
        const same = rounds.slice(0, -1).findIndex((x) => drawsSame(x.healed, round.healed));
        if (same >= 0 && !reply.done) {
            round.findings = round.findings.concat([{ kind: 'view-repeated', severity: 'warning', check: 'faithful',
                message: `this is view ${same + 1} again, so it shows nothing new. Answer from the views you have, or draw a different one. To mark something in it, name it in highlight, in the reply that sets done true` }]);
            // Told once and drawn again: more views won't help it.
            if (rounds.length > 1 && rounds[rounds.length - 2].repeated) { stuck = true; break; }
            round.repeated = true;
        }
        if (reply.done && !shown.findings.some((f) => f.severity === 'error' && agentOwns(f))) {
            const evidence = groundAnswer(reply.answer, rounds, drawnText, earlier);
            // Numbers in the answer no view drew go back to the model once:
            // draw a view that shows them, drop them, or call them estimates.
            const faults = faultsOf(evidence).concat(reply.answer ? carriedFilters(shown.spec || spec, lastTurn && lastTurn.spec, question, reply.answer) : []);
            let answer = reply.answer, grounds = evidence;
            if (faults.length && !challenged) {
                round.challenged = [...new Set(faults.map((f) => f.text))];
                const extra = [...new Set(faults.map((f) => f.kind))].map((kind) => ({ kind, severity: 'error', check: 'faithful',
                    message: 'in your answer, ' + faults.filter((f) => f.kind === kind).map((f) => f.why).join('; ') +
                        (kind === 'answer-unread' ? '. Show it in a view, leave it out, or say plainly it is an estimate' : '') }));
                round.findings = round.findings.concat(extra);
                challenged = true;
                if (i < maxRounds - 1) continue;
            }
            // No view left to answer with, or a reply that said it was done
            // and gave no answer: the words alone, from what was drawn.
            if (!answer || (faults.length && round.challenged)) {
                const said = await inWords(transcriptOf(), answer ? `Your answer was: ${JSON.stringify(answer)}. Write it again with those findings put right, in one or two sentences (at most 60 words).`
                    : 'The view is right. Answer the question now from the numbers drawn, in one or two sentences (at most 60 words).');
                if (said.answer) {
                    answer = said.answer;
                    grounds = groundAnswer(answer, rounds, drawnText, earlier);
                    round.reworded = true;
                }
            }
            const pointed = pointAtAnswer(lens, shown, answer);
            return { answer, spec: pointed ? pointed.spec : shown.spec, pointedAt: pointed ? pointed.names : [], rounds, ms: Date.now() - t0, toolIssues: theirs, evidence: grounds };
        }
    }
    // Out of views, or of ideas: answer from what was seen, and say what is still unsure.
    const last = rounds[rounds.length - 1];
    const shownSoFar = transcriptOf();
    const r = await inWords(shownSoFar, 'That was your last view. Answer the question now from everything shown above, in one or two sentences (at most 60 words); if some part is still unsure, say which.');
    const answer = r.answer || last.answer;
    rounds.push({ thought: '(answer from the views so far)', spec: last.spec, healed: last.healed, findings: [], ms: r.ms, tokens: r.tokens, promptTokens: r.promptTokens, done: true, answer, final: true });
    // Beside the answer goes the view its first number came from, which is not
    // always the last one tried.
    const evidence = groundAnswer(answer, rounds, drawnText, earlier);
    const from = evidence.find((s) => s.round != null);
    let spec = last.healed;
    if (from && rounds[from.round].healed && !drawsSame(rounds[from.round].healed, spec)) {
        lens.apply(rounds[from.round].healed);
        spec = lens.heal().spec || rounds[from.round].healed;
    }
    const pointed = pointAtAnswer(lens, lens.heal(), answer);
    if (pointed) spec = pointed.spec;
    return { answer, spec, pointedAt: pointed ? pointed.names : [], rounds, ms: Date.now() - t0, outOfViews: !stuck, stuck, toolIssues: last.toolIssues || [], evidence };
}

/**
 * The view beside an answer should show what the answer names: the bars or
 * lines it mentions are highlighted, the rest dimmed. Only when it names some
 * but not all of them, and the person hasn't pinned the highlight.
 * Returns { spec, names } when it changed the view.
 */
export function pointAtAnswer(lens, shown, answer) {
    const m = shown.manifest, spec = shown.spec || {};
    if (!m || !answer || lens.pins().some(([k]) => k === 'highlight')) return null;
    const names = m.view === 'line' && m.lines && m.lines.length > 1 ? m.lines.map((l) => l.name)
        : m.view === 'bar' && Array.isArray(m.series) ? m.series.map(([k]) => k) : [];
    // One line: the dates (x values) the answer cites become marked points.
    if (m.view === 'line' && m.lines && m.lines.length === 1 && !(spec.highlight || []).length) {
        const cited = Array.from(new Set(answer.match(/\d{4}-\d{2}-\d{2}/g) || [])).slice(0, 3);
        if (!cited.length) return null;
        lens.apply(Object.assign({}, spec, { highlight: cited }));
        const healed = lens.heal();
        return { spec: healed.spec, names: cited };
    }
    const saysName = (s, n) => n && new RegExp(`(^|[^\\p{L}\\p{N}])${n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'u').test(s);
    // Bars with an order of their own are named in runs too ("23:00–04:00"),
    // and short numbers only as hours: the 3 of "3.5 times" is no bar.
    const namedIn = (s) => {
        if (!m.inOrder) return names.filter((n) => saysName(s.toLowerCase(), n));
        const said = new Set(spansIn(s, names).flatMap((x) => (x.upTo && x.keys.length > 2 ? x.keys.slice(0, -1) : x.keys)));
        return names.filter((n) => said.has(String(n)));
    };
    let named = namedIn(answer);
    // "Harbour was closed … Market and Station show no gaps" names every store:
    // the first sentence to name some but not all is the one it is about.
    if (named.length === names.length) {
        const first = answer.split(/(?<=[.!?:])\s/).map(namedIn).find((l) => l.length);
        if (!first || first.length === names.length) return null;
        named = first;
    }
    if (!named.length) return null;
    const have = spec.highlight || [];
    if (named.every((n) => have.includes(n)) && have.length === named.length) return null;
    const next = Object.assign({}, spec, { highlight: named });
    lens.apply(next);
    const healed = lens.heal();
    return { spec: healed.spec || next, names: named };
}

const FINAL = { type: 'object', properties: { answer: { type: 'string', minLength: 1, maxLength: 500 } }, required: ['answer'] };

/** What an earlier view showed, without its samples: enough to remember it by. */
export function briefText(m) {
    if (!m) return '(nothing drawn)';
    if (m.view === 'table') return `a table of ${m.rowsShown} of ${m.rowsTotal} rows; first rows: ` + JSON.stringify((m.series || []).slice(0, 4));
    if (m.versus) return versusText(m);
    if (m.shareOf) return drawnText(m);
    if (Array.isArray(m.series) && m.view === 'bar') return `${m.measure}: ` + (m.inOrder ? byValue(m.series) : m.series).slice(0, 10).map(([k, v]) => `${k}: ${v}`).join('; ') + partText(m);
    return drawnText(m).split('\n').filter((l) => !/^\s*sampled:/.test(l)).join('\n');
}
