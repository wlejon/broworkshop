// heal.js — what is wrong with the view on screen, and what would fix it.
//
// findings(manifest, data, spec) joins three checks:
//   look      bro.eye.audit over the view (truncated text, contrast, overlap)
//   faithful  the manifest against the data: rows / categories left out
//             without saying so, an axis that cuts off data, values rounded
//             together, marks crushed into a sliver, points piled on points
//   pins      a fix that would change what the person chose is not offered
//             as automatic: the finding says which choice blocks it
// Each finding: { id, kind, severity, check, message, fix?, blockedBy? }
// where fix is a patch to the spec. heal() applies fixes and re-renders
// until none apply, and returns every step it took.

import { AGGS, aggOf, tableAgg, measureName, addsUp } from './views/agg.js';
import { REST, sidesOnly } from './views/versus.js';
import { foundIn } from './filter.js';
import { timed } from './derive.js';

export function autoSpec(prof) {
    // A field with one value says nothing as an axis.
    const by = (kinds) => prof.fields.filter((f) => kinds.includes(f.kind) && f.distinct > 1).sort((a, b) => a.nulls - b.nulls);
    // A measure with two values is a flag, not an amount; a time that is
    // every row's own (a run's timestamp) has nothing to add up along it.
    const nums = by(['number']).filter((f) => f.distinct > 2);
    const cats = by(['category']);
    const times = by(['time']).filter((f) => f.distinct < prof.rows * 0.8);
    const agg = nums.length && addsUp(nums[0].name) ? 'sum' : 'avg';
    if (times.length && nums.length) return { view: 'line', x: times[0].name, y: nums[0].name, agg };
    if (cats.length && nums.length) return { view: 'bar', x: cats[0].name, y: nums[0].name, agg };
    if (nums.length >= 2) return { view: 'scatter', x: nums[0].name, y: nums[1].name };
    if (cats.length) return { view: 'bar', x: cats[0].name, agg: 'count' };
    return { view: 'table' };
}

/** `spec` with the fields its view can't go without, where it has none that fit: the first of a fitting kind. */
export function withAxes(spec, prof) {
    if (spec.view === 'table' || sidesOnly(spec, prof)) return spec;
    const first = (kinds, not) => {
        for (const k of kinds) { const f = prof.fields.find((x) => x.kind === k && x.name !== not); if (f) return f.name; }
        return prof.fields[0].name;
    };
    const out = Object.assign({}, spec), xf = prof.byName[spec.x];
    const amount = (f) => f.kind === 'number' || f.kind === 'id';
    // Labels have no place along a line, nor in a scatter.
    const fits = xf && (spec.view === 'bar' || amount(xf) || (spec.view === 'line' && timed(xf)));
    if (!fits) out.x = first(spec.view === 'scatter' ? ['number', 'id'] : spec.view === 'line' ? ['time', 'number', 'id'] : ['category', 'bool', 'text', 'time'], out.y);
    if (spec.view === 'scatter' && !out.y) out.y = first(['number', 'id'], out.x);
    return out;
}

function lookFindings(manifest, root) {
    if (!bro.eye || typeof bro.eye.audit !== 'function') return [];
    const rep = bro.eye.audit({ selector: root, frame: false, hitTargets: false, offscreen: false });
    const out = [];
    for (const is of rep.issues || []) {
        const f = { kind: is.kind, severity: is.severity, check: 'look', message: is.message, rect: is.rect };
        if (is.kind === 'text-truncated' && manifest.view === 'table' && is.rect) {
            const cx = is.rect.x + is.rect.width / 2;
            const col = (manifest.columns || []).find((c) => cx >= c.left && cx <= c.right);
            if (col) {
                f.field = col.field;
                f.message = `${col.field}: text is cut off (${is.message})`;
                f.fix = { wrap: [col.field] };
            }
        }
        out.push(f);
    }
    return mergeByField(out);
}

// One truncation finding per column, not one per cell.
function mergeByField(list) {
    const seen = new Map(), out = [];
    for (const f of list) {
        const key = f.kind + ':' + (f.field || f.message);
        if (seen.has(key)) { seen.get(key).count++; continue; }
        f.count = 1;
        seen.set(key, f);
        out.push(f);
    }
    return out;
}

// What the view computes, in words: the title Data Lens would give it.
export function honestTitle(spec) {
    if (spec.view === 'table') return spec.group ? `${AGGS[tableAgg(spec)].word} per ${spec.group}` : 'rows';
    if (spec.view === 'scatter') return `${spec.y} against ${spec.x}`;
    return `${measureName(spec)}${spec.versus ? ` against ${spec.versus}` : ''}${spec.x ? ` by ${spec.x}` : ''}${spec.split ? `, one line per ${spec.split}` : ''}`;
}

// A title that claims a measure the view doesn't compute: a count drawn as a
// sum, an average drawn as a total, or a field the view doesn't use at all.
// Only the measure words are read; the rest of the title is the author's.
function titleMismatch(spec, prof) {
    const t = String(spec.title || '').toLowerCase();
    if (!t || spec.view === 'table' || spec.view === 'scatter') return null;
    const agg = aggOf(spec);
    const says = /\b(number of|how many|count of|counts?)\b/.test(t) ? 'count'
        : /\b(share of|percent(age)? of|proportion of)\b/.test(t) ? 'share'
        : /\b(average|avg|mean|typical)\b/.test(t) ? 'avg'
        : /\b(total|sum of|combined)\b/.test(t) ? 'sum'
        // "Highest" alone may rank totals ("highest revenue"); these can't.
        : /\b(max|maximum)\b/.test(t) ? 'max' : /\b(min|minimum)\b/.test(t) ? 'min' : null;
    const word = { count: 'a count of rows', share: 'a share of rows', avg: 'an average', sum: 'a total', max: 'a maximum', min: 'a minimum' };
    if (says && says !== agg) return { says: word[says], is: `draws ${word[agg]}${agg !== 'count' && agg !== 'share' ? ' of ' + spec.y : ''}`, honest: honestTitle(spec) };
    const used = new Set([spec.x, spec.y, spec.versus, spec.split, ...(spec.where || []).map((c) => c.field)].filter(Boolean));
    // "Comment lines" names comment_lines, not a field called lines.
    const rest = Array.from(used).map((n) => n.toLowerCase()).sort((a, b) => b.length - a.length)
        .reduce((s, n) => s.replaceAll(n, ' ').replaceAll(n.replace(/[_.]/g, ' '), ' '), t);
    for (const f of prof.fields) {
        if (used.has(f.name) || f.name.length < 4 || f.derivedFrom) continue;
        const word = (s) => new RegExp(`(^|[^a-z0-9_])${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9_])`).test(rest);
        const name = f.name.toLowerCase();
        if (word(name) || word(name.replace(/[_.]/g, ' '))) return { says: f.name, is: `doesn't use ${f.name}`, honest: honestTitle(spec) };
    }
    return null;
}

function faithfulFindings(m, data, spec) {
    const out = [];
    const add = (kind, severity, message, fix) => out.push({ kind, severity, check: 'faithful', message, fix });
    if (m.empty) add('nothing-drawn', 'error', spec.x ? `no rows have both ${spec.x} and ${spec.y}` : 'the filter keeps every row or none, so one side has nothing to compare', { view: 'table' });
    if (m.filtered && !m.filterStated) add('filter-unstated', 'error', 'the view shows a subset of the rows and does not say which');
    // No rows match: true only if the values asked for are the data's own.
    // Say what each filtered field holds, so "none" is checked, not assumed.
    if (m.filtered && m.rowsMatched === 0) {
        const holds = (spec.where || []).map((c) => {
            const f = data.prof.byName[c.field];
            if (!f) return null;
            if (f.kind === 'number' || f.kind === 'id' || f.kind === 'time') return `${c.field} runs ${f.kind === 'time' ? new Date(f.min).toISOString().slice(0, 10) + ' to ' + new Date(f.max).toISOString().slice(0, 10) : `${f.min} to ${f.max}`}`;
            return `${c.field} holds ${f.top.slice(0, 8).map((t) => JSON.stringify(t.value)).join(', ')}${f.distinct > 8 ? ` and ${f.distinct - 8} more` : ''}`;
        }).filter(Boolean);
        const found = (spec.where || []).flatMap((c) => foundIn(c, data.table, data.prof).slice(0, 3)
            .map((g) => `${g.field} contains ${JSON.stringify(c.value)} in ${g.rows} rows`));
        add('filter-empty', 'warning', `no rows match ${(spec.where || []).map((c) => `${c.field} ${c.op} ${JSON.stringify(c.value)}`).join(' and ')}` +
            (found.length ? `, but ${found.join(', and ')}: filter on that instead` : '') + `; ${holds.join('; ')}`);
    }
    const wrongTitle = titleMismatch(spec, data.prof);
    if (wrongTitle) add('title-mismatch', 'error', `the title says ${wrongTitle.says}, but the view ${wrongTitle.is}`, { title: wrongTitle.honest });
    const groupField = spec.view === 'bar' || spec.view === 'line' ? data.prof.byName[spec.x] : null;
    if ((groupField ? groupField.distinct < data.prof.rows : m.sides) && aggOf(spec) === 'sum' && !addsUp(spec.y)) {
        add('sum-means-nothing', 'error', `${spec.y} is not an amount that adds up: a total over several rows stands for nothing. Use avg, max or min`, { agg: 'avg' });
    }
    // Totals of two sides of different sizes compare the sizes.
    if (m.versus && m.versus.field === REST && aggOf(spec) === 'sum') {
        const [a, b] = [m.rowsMatched, m.rowsAll - m.rowsMatched];
        if (Math.max(a, b) > 1.2 * Math.min(a, b)) add('sides-differ-in-size', 'error', `totals of ${a} rows against ${b}: the larger side is larger whatever the rows are like. Use avg`, { agg: 'avg' });
    }
    if (m.shareOf === 0) {
        add('share-of-all', 'error', `a share needs a filter on something other than ${spec.x}: without one every bar is 100%. Filter to the rows to take the share of, or count`, { agg: 'count' });
    }
    // Grouped into one row: the filter already fixes the field grouped by.
    if (m.groupedBy && m.rowsTotal === 1) {
        add('group-one-value', 'error', `grouping by ${m.groupedBy} gives one row: every matching row has the same ${m.groupedBy}. Group by another field, or show plain rows`, { group: '' });
    }
    if (m.highlightMissing && m.highlightMissing.length) {
        const splitLines = spec.view === 'line' && m.lines && m.lines.length > 1;
        const what = spec.view === 'table' ? 'values (in no shown row)' : splitLines ? spec.split : spec.x;
        add('highlight-missing', 'warning', `highlighted ${what} not in the picture: ${m.highlightMissing.join(', ')}` +
            (splitLines ? `. With one line per ${spec.split}, highlight takes line names (${m.lines.map((l) => l.name).join(', ')}); a highlighted line's gaps are already drawn as shaded bands` : ''),
            { highlight: (spec.highlight || []).filter((k) => !m.highlightMissing.includes(k)) });
    }
    if (m.view === 'table') {
        if (m.rowsShown < m.rowsTotal && !m.notice) add('rows-hidden', 'error', `${m.rowsTotal - m.rowsShown} rows are not shown and the page does not say so`);
        for (const [field, p] of Object.entries(m.precision || {})) {
            if (p.shown < p.raw && p.decimals < 6) {
                add('rounded-together', 'error',
                    `${field}: ${p.raw} distinct values show as ${p.shown}: ${p.decimals} decimals round some together`,
                    { decimals: Object.assign({}, spec.decimals || {}, { [field]: p.decimals + 1 }) });
            }
        }
        return out;
    }
    if (m.clipped > 0) {
        add('axis-cuts-data', 'error',
            `${m.clipped} of ${m.marks} values fall outside the axis ${fmt(m.yDomain)}` + (m.scale === 'log' ? ' (or are ≤ 0 on a log scale)' : ''),
            m.scale === 'log' && !m.allPositive ? { scale: 'linear' } : { yDomain: 'zero' });
    }
    if (m.categoriesShown != null && m.categoriesShown < m.categoriesTotal && !m.otherBucket) {
        add('categories-dropped', 'warning',
            `${m.categoriesTotal - m.categoriesShown} of ${m.categoriesTotal} ${spec.x} values are left out of the picture`,
            { other: true });
    }
    if (m.plotShare != null && m.plotShare < 0.5) {
        add('plot-squeezed', 'error',
            `the ${spec.x} names take ${Math.round((1 - m.plotShare) * 100)}% of the chart's height, leaving the bars a sliver`, sideways(m));
    }
    // What the chart says it drew, judged against the frame by bro.eye.
    const seen = m.drawn && m.drawn.length && bro.eye && bro.eye.marks ? bro.eye.marks(null, { marks: m.drawn }) : null;
    if (m.labelsCut > 0) {
        add('labels-cut-off', 'error', `${m.labelsCut} category labels run off the chart's left edge`, { labelAngle: 90 });
    }
    if (seen) {
        m.seen = { missing: seen.missing, invisible: seen.invisible, labelClashes: seen.labelClashes };
        if (seen.labelClashes > 0 && m.categoriesShown != null) {
            const fix = m.sideways ? { topN: Math.max(5, Math.floor(m.categoriesShown / 2)), other: true }
                : !spec.labelAngle ? { labelAngle: 45 }
                : spec.labelAngle < 90 ? { labelAngle: 90 }
                : sideways(m);
            add('labels-collide', 'error', `${seen.labelClashes} pairs of category labels overlap on screen`, fix);
        }
        // A line's marked points: a label over a point or another label.
        if (seen.labelClashes > 0 && m.view === 'line') {
            const on = seen.results.find((r) => r.kind === 'label' && r.overlaps.length);
            add('labels-collide', 'warning', `${seen.labelClashes} label${seen.labelClashes > 1 ? 's' : ''} of marked points cover something` +
                (on ? ` (${on.id.slice(6)} and ${on.overlaps[0].replace(/^label:/, '')})` : '') + ': highlight fewer, or ones further apart');
        }
        // The "other" bar may be a sliver: it stands for the values left out,
        // and a scale chosen to show it would flatten the ones being compared.
        const unseen = seen.results.filter((r) => r.kind !== 'label' && !r.visible && !(m.otherBucket && /^other \(\d+\)/.test(r.id))).map((r) => r.id);
        if (unseen.length) {
            const names = unseen.slice(0, 4).join(', ') + (unseen.length > 4 ? ` and ${unseen.length - 4} more` : '');
            add('marks-invisible', 'error',
                `${unseen.length} bar${unseen.length > 1 ? 's' : ''} can't be seen on screen (too thin, or too close to the background): ${names}`,
                m.allPositive && m.scale !== 'log' ? { scale: 'log' } : null);
        }
        const unread = seen.results.filter((r) => r.kind === 'label' && !r.visible).map((r) => r.id.slice(6));
        if (unread.length) add('labels-unreadable', 'warning', `${unread.length} labels don't stand out from what's behind them: ${unread.slice(0, 4).join(', ')}`);
    }
    if (m.spread != null && m.spread < 0.15 && m.outliers && m.outliers.length) {
        const name = (o) => (o.series ? `${o.series} ` : '') + (o.x != null ? `${spec.x} ${o.x}` : o.label) + `: ${o.value}`;
        add('scale-set-by-outliers', 'warning',
            `${m.outliers.length} value${m.outliers.length > 1 ? 's' : ''} far above the rest set the scale (${m.outliers.map(name).join('; ')}), so the other ${m.marks - m.outliers.length} fit in ${(m.spread * 100).toFixed(0)}% of the height. Check whether they are real`,
            m.allPositive ? { scale: 'log' } : null);
    } else if (m.squashed < 0.04 && m.marks >= 4 && m.scale !== 'log') {
        add('marks-squashed', 'warning',
            `three quarters of the marks use under ${(m.squashed * 100).toFixed(1)}% of the plot's height: a few large values set the scale`,
            m.allPositive ? { scale: 'log' } : null);
    }
    // Bars a straight scale shows well: a log one makes 49 look little more
    // than 22. Every bar is then over a tenth of the tallest, so none vanishes.
    if (m.view === 'bar' && m.scale === 'log' && m.allPositive && Array.isArray(m.series)) {
        const vals = m.series.map((r) => r[1]).concat(m.versus ? m.versus.rows.map((r) => r[2]) : []);
        const times = Math.max(...vals) / Math.min(...vals);
        if (vals.length > 1 && m.categoriesShown <= 40 && times < 8) {
            add('log-unneeded', 'warning', `the tallest bar is only ${+times.toPrecision(2)} times the shortest, and a log scale flattens even that`, { scale: 'linear' });
        }
    }
    if (m.overplot > 0.3) {
        add('points-pile-up', 'warning', `${Math.round(m.overplot * 100)}% of points land on another point`,
            (spec.opacity == null || spec.opacity > 0.25) ? { opacity: 0.2, pointSize: 1.5 } : null);
    }
    return out;
}

// Bars turned on their side, as many as have room for their name, the rest as one.
function sideways(m) {
    return m.categoriesShown > m.rowsFit ? { horizontal: true, topN: m.rowsFit - 1, other: true } : { horizontal: true };
}

function fmt(d) { return '[' + d.map((v) => +Number(v).toPrecision(4)).join(', ') + ']'; }

/** The keys a fix patch would change. */
function keysOf(fix) { return fix ? Object.keys(fix) : []; }

export function findings(manifest, data, spec, pins, root) {
    const list = faithfulFindings(manifest, data, spec).concat(lookFindings(manifest, root));
    list.forEach((f, i) => {
        f.id = i + 1;
        if (!f.fix) return;
        const pinned = keysOf(f.fix).filter((k) => pins.has(k));
        if (pinned.length) {
            f.blockedBy = pinned.map((k) => 'pin:' + k);
        }
    });
    return list;
}

/** Merge a fix into a spec: arrays of fields union, objects merge, the rest replace. */
export function applyFix(spec, fix) {
    const out = Object.assign({}, spec);
    for (const [k, v] of Object.entries(fix)) {
        if (Array.isArray(v) && Array.isArray(out[k]) && k === 'wrap') out[k] = Array.from(new Set(out[k].concat(v)));
        else out[k] = v;
    }
    return out;
}

/**
 * Render, check, apply every unblocked fix, repeat. `render(spec)` returns a
 * manifest; `check(manifest, spec)` the findings. Stops when no fix applies
 * or after maxSteps. Returns { spec, steps: [{ applied: [finding], left }], findings }.
 */
export function heal(spec, render, check, maxSteps) {
    const steps = [];
    let cur = spec;
    let list = check(render(cur), cur);
    for (let i = 0; i < (maxSteps || 6); i++) {
        const fixable = list.filter((f) => f.fix && !f.blockedBy);
        if (!fixable.length) break;
        const before = JSON.stringify(cur);
        for (const f of fixable) cur = applyFix(cur, f.fix);
        if (JSON.stringify(cur) === before) break;
        list = check(render(cur), cur);
        steps.push({ applied: fixable.map((f) => ({ kind: f.kind, fix: f.fix, message: f.message })), left: list.length });
    }
    return { spec: cur, steps, findings: list };
}
