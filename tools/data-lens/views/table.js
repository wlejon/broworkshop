// views/table.js — the rows themselves, one column a field.
//
// spec: { rowLimit, wrap: [field...], decimals: { field: n }, columns: [field...] }
// The manifest says which rows and fields were drawn, whether the page says
// how many it left out, and per numeric field how many distinct values the
// formatting kept.

import { h, clear } from '/lib/kit/index.js';
import { fmtNum, defaultDecimals, precisionCheck } from './format.js';

const NUMERIC = ['i32', 'u32', 'i64', 'u64', 'f32', 'f64'];

export const tableView = {
    name: 'table',
    render(host, data, spec) {
        const { table, prof } = data;
        const limit = spec.rowLimit || 100;
        const fields = (spec.columns && spec.columns.length ? spec.columns : prof.fields.map((f) => f.name))
            .filter((n) => prof.byName[n]);
        const sort = spec.sort && prof.byName[spec.sort.field] ? spec.sort : null;
        let query = table.query();
        if (sort) query = query.orderBy(sort.field, sort.dir === 'asc' ? 'asc' : 'desc');
        const rows = query.limit(limit).toArray();
        const wrap = new Set(spec.wrap || []);
        const decimals = (f) => (spec.decimals && spec.decimals[f] != null ? spec.decimals[f] : defaultDecimals(prof.byName[f]));

        clear(host);
        const head = h('tr', null, ...fields.map((f) => h('th', { dataset: { field: f } },
            h('span.lens-th-name', null, f), h('span.lens-th-kind', null, prof.byName[f].kind))));
        const body = rows.map((r) => h('tr', null, ...fields.map((f) => {
            const fld = prof.byName[f];
            const v = r[f];
            const num = NUMERIC.includes(fld.type);
            const text = v == null ? '—' : num ? fmtNum(v, decimals(f), fld.year) : String(v);
            return h('td' + (num ? '.num' : '') + (wrap.has(f) ? '.wrap' : '') + (v == null ? '.null' : ''),
                { dataset: { field: f }, title: num || v == null ? undefined : String(v) }, text);
        })));
        const total = table.stats().rowCount;
        const parts = [];
        if (rows.length < total) parts.push(`rows 1–${rows.length} of ${total.toLocaleString('en-US')}`);
        const notice = parts.length ? h('div.lens-notice', null, parts.join(' · ')) : null;
        host.appendChild(h('div.lens-table-wrap', null, h('table.lens-table', null, h('thead', null, head), h('tbody', null, ...body))));
        if (notice) host.appendChild(notice);

        const precision = {};
        for (const f of fields) {
            if (!NUMERIC.includes(prof.byName[f].type)) continue;
            precision[f] = Object.assign({ decimals: decimals(f) }, precisionCheck(rows.map((r) => r[f]), decimals(f)));
        }
        return {
            view: 'table',
            rowsShown: rows.length,
            rowsTotal: total,
            notice: !!notice,
            fieldsShown: fields,
            fieldsTotal: prof.fields.length,
            precision,
            series: rows.slice(0, 12).map((r) => fields.map((f) => r[f])),
            sort,
            // Header cells' x ranges, so a finding at a rect maps to its field.
            columns: Array.from(host.querySelectorAll('th')).map((th) => {
                const r = th.getBoundingClientRect();
                return { field: th.dataset.field, left: r.left, right: r.right };
            }),
        };
    },
};
