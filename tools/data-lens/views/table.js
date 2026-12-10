// views/table.js — the rows themselves, one column a field.
//
// spec: { rowLimit, wrap: [field...], decimals: { field: n }, columns: [field...],
//         sort: { field, dir }, group: field, agg: 'sum'|'avg'|'max'|'min' }
// The manifest says which rows and fields were drawn, whether the page says
// how many it left out, and per numeric field how many distinct values the
// formatting kept.

import { h, clear } from '/lib/kit/index.js';
import { fmtNum, defaultDecimals, missingSpan, precisionCheck } from './format.js';
import { AGGS, tableAgg, rowsBefore } from './agg.js';
import { timed } from '../derive.js';

const NUMERIC = ['i32', 'u32', 'i64', 'u64', 'f32', 'f64'];

// Runs of missing time between the values present: [last before, first after]
// wherever the step is over 1.5 times the usual one.
function timeGaps(values) {
    const ts = values.map((v) => ({ v, t: Date.parse(v) })).filter((p) => !isNaN(p.t)).sort((a, b) => a.t - b.t);
    if (ts.length < 3) return [];
    const steps = ts.slice(1).map((p, i) => p.t - ts[i].t).sort((a, b) => a - b);
    const usual = steps[Math.floor(steps.length / 2)];
    const out = [];
    for (let i = 1; i < ts.length; i++) if (usual > 0 && ts[i].t - ts[i - 1].t > usual * 1.5) out.push([String(ts[i - 1].v), String(ts[i].v)]);
    return out;
}

// The missing stretch, and when filtered, what the unfiltered data holds in it.
export function gapText(g) {
    const [a, b, n, days] = g;
    if (n == null) return missingSpan(a, b);
    return `${missingSpan(a, b)} (${n ? `the unfiltered data has ${n.toLocaleString('en-US')} rows on ${days} days in between` : 'the unfiltered data has none in between either'})`;
}

// The rows the manifest lists; of a longer table they are only its start.
const SAMPLE = 12;

// How many of all the table's rows each value of its category columns has, the
// most first: what the rows listed can't say of the rest.
function tallies(table, fields) {
    return fields.filter((f) => f.kind === 'category').slice(0, 4).map((f) => {
        const counts = table.query().groupBy(f.name).agg({ n: bro.table.count() }).toArray()
            .filter((g) => g[f.name] != null && g[f.name] !== '')
            .map((g) => [String(g[f.name]), Number(g.n)]).sort((a, b) => b[1] - a[1]);
        return { field: f.name, values: counts.length, counts: counts.slice(0, 20) };
    });
}

export const tableView = {
    name: 'table',
    render(host, data, spec) {
        const { table, prof } = data;
        const limit = spec.rowLimit || 100;
        // Grouped: with spec.group, one row per value of that field, and each
        // numeric column summed or averaged over its rows, beside how many
        // rows each holds.
        const gx = spec.group;
        const grouped = !!(gx && prof.byName[gx]);
        let fields = (spec.columns && spec.columns.length ? spec.columns : prof.fields.filter((f) => !(f.derivedFrom && f.derivedFrom.unit)).map((f) => f.name))   // a date says its own month
            .filter((n) => prof.byName[n]);
        const sort = spec.sort && (prof.byName[spec.sort.field] || (grouped && spec.sort.field === 'rows')) ? spec.sort : null;
        let rows, total, gaps = null;
        if (grouped) {
            const q = bro.table, how = AGGS[tableAgg(spec)];
            const measures = fields.filter((f) => f !== gx && NUMERIC.includes(prof.byName[f].type));
            const spec2 = { rows: q.count() };
            measures.forEach((f, i) => { spec2['m' + i] = how.of(q, f); });
            rows = table.query().groupBy(gx).agg(spec2).toArray()
                .map((g) => Object.assign({ [gx]: g[gx], rows: Number(g.rows) }, ...measures.map((f, i) => ({ [f]: g['m' + i] == null ? null : Number(g['m' + i]) }))));
            total = rows.length;
            // Grouped by a time: the days with no rows at all, which a list of
            // the days that have them can't show.
            if (prof.byName[gx].kind === 'time') {
                gaps = timeGaps(rows.map((r) => r[gx]));
                // Filtered: does the rest of the data have rows in each gap?
                // That tells a gap in this subset from a gap in the recording.
                if (data.all && data.all !== table && gaps.length) {
                    const all = data.all.query().groupBy(gx).agg({ n: q.count() }).toArray();
                    gaps = gaps.map(([a, b]) => {
                        const ta = Date.parse(a), tb = Date.parse(b);
                        const inGap = all.filter((g) => { const t = Date.parse(g[gx]); return t > ta && t < tb; });
                        return [a, b, inGap.reduce((s, g) => s + Number(g.n), 0), inGap.length];
                    });
                }
            }
            // By a time the natural order is time; otherwise the biggest groups first.
            const timeKey = timed(prof.byName[gx]);
            const key = sort ? sort.field : timeKey ? gx : 'rows', dir = sort ? (sort.dir === 'asc' ? 1 : -1) : timeKey ? 1 : -1;
            rows.sort((a, b) => ((a[key] > b[key]) - (a[key] < b[key])) * dir);
            rows = rows.slice(0, limit);
            fields = [gx, 'rows'].concat(measures);
        } else {
            let query = table.query();
            if (sort) query = query.orderBy(sort.field, sort.dir === 'asc' ? 'asc' : 'desc');
            rows = query.limit(limit).toArray();
            total = table.stats().rowCount;
        }
        const aggName = tableAgg(spec);
        // Under a filter, a group's rows are some of those it has.
        const before = grouped ? rowsBefore(data, spec, gx) : null;
        const ROWS = { name: 'rows', kind: 'count', type: 'i64', decimals: 0 };
        const fieldOf = (f) => (f === 'rows' && grouped ? ROWS : prof.byName[f]);
        const label = (f) => (grouped && f !== gx && f !== 'rows' ? `${aggName} ${f}` : f);
        const wrap = new Set(spec.wrap || []);
        // An average carries a decimal more than the values it averages.
        const decimals = (f) => (spec.decimals && spec.decimals[f] != null ? spec.decimals[f]
            : defaultDecimals(fieldOf(f)) + (grouped && aggName === 'avg' && f !== 'rows' && f !== gx ? 1 : 0));

        clear(host);
        const head = h('tr', null, ...fields.map((f) => h('th', { dataset: { field: f } },
            h('span.lens-th-name', null, label(f)), h('span.lens-th-kind', null, fieldOf(f).kind))));
        // Highlighted rows: those whose text cells name a highlight value.
        const hlWanted = (spec.highlight || []).map((s) => String(s).toLowerCase()).filter(Boolean);
        const hlHit = new Set();
        const isHl = (r) => {
            let hit = false;
            for (const f of fields) {
                const v = r[f];
                if (typeof v !== 'string') continue;
                const lv = v.toLowerCase();
                for (const w of hlWanted) if (lv === w) { hlHit.add(w); hit = true; }
            }
            return hit;
        };
        const body = rows.map((r) => h('tr' + (hlWanted.length && isHl(r) ? '.hl' : ''), null, ...fields.map((f) => {
            const fld = fieldOf(f);
            const v = r[f];
            const num = NUMERIC.includes(fld.type);
            const of = f === 'rows' && before ? before.get(String(r[gx])) : null;
            const text = v == null ? '—' : of != null ? `${fmtNum(v, 0)} of ${fmtNum(of, 0)}` : num ? fmtNum(v, decimals(f), fld.year) : String(v);
            return h('td' + (num ? '.num' : '') + (wrap.has(f) ? '.wrap' : '') + (v == null ? '.null' : ''),
                { dataset: { field: f }, title: num || v == null ? undefined : String(v) }, text);
        })));
        const parts = [];
        if (grouped) parts.push(`one row per ${gx}` + (fields.length > 2 ? `, ${aggName} of each measure over its rows` : '') +
            (before ? `, how many of its rows the filter keeps` : ''));
        if (gaps && gaps.length) parts.push(`no rows ${gaps.slice(0, 3).map(gapText).join('; ')}${gaps.length > 3 ? ` and ${gaps.length - 3} more gaps` : ''}`);
        if (rows.length < total) parts.push(`${grouped ? gx + ' values' : 'rows'} 1–${rows.length} of ${total.toLocaleString('en-US')}`);
        const notice = parts.length ? h('div.lens-notice', null, parts.join(' · ')) : null;
        host.appendChild(h('div.lens-table-wrap', null, h('table.lens-table', null, h('thead', null, head), h('tbody', null, ...body))));
        if (notice) host.appendChild(notice);

        const precision = {};
        for (const f of fields) {
            if (!NUMERIC.includes(fieldOf(f).type)) continue;
            precision[f] = Object.assign({ decimals: decimals(f) }, precisionCheck(rows.map((r) => r[f]), decimals(f)));
        }
        return {
            view: 'table',
            rowsShown: rows.length,
            rowsTotal: total,
            notice: !!notice,
            fieldsShown: fields.map(label),
            groupedBy: grouped ? gx : null,
            gaps,
            outOf: before ? rows.slice(0, 40).filter((r) => r[gx] != null).map((r) => [String(r[gx]), r.rows, before.get(String(r[gx]))]) : null,
            rowsHighlighted: host.querySelectorAll('tr.hl').length,
            highlightMissing: (spec.highlight || []).filter((s) => String(s) && !hlHit.has(String(s).toLowerCase())),
            fieldsTotal: prof.fields.length,
            precision,
            series: rows.slice(0, SAMPLE).map((r) => fields.map((f) => r[f])),
            tallies: grouped || total <= SAMPLE ? [] : tallies(table, fields.map((f) => prof.byName[f])),
            sort,
            // Header cells' x ranges, so a finding at a rect maps to its field.
            columns: Array.from(host.querySelectorAll('th')).map((th) => {
                const r = th.getBoundingClientRect();
                return { field: th.dataset.field, left: r.left, right: r.right };
            }),
        };
    },
};
