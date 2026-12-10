// profile.js — what each field of a table holds: its kind, nulls, distinct
// values, range and longest text. Views pick their fields from it and the
// heal report checks what a view drew against it.
//
// kind: 'number' (a quantity), 'category' (a few repeated labels), 'text'
// (mostly unique strings), 'bool', 'time' (ISO dates/times as text), 'id'
// (a number unique per row, counting rather than measuring).

export const ISO =/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

export function profile(table) {
    const q = bro.table;
    const rows = table.stats().rowCount;
    const fields = table.schema.map(({ name, type }) => {
        const numeric = ['i32', 'u32', 'i64', 'u64', 'f32', 'f64'].includes(type);
        const agg = table.query().agg({ n: q.count(q.col(name)) }).toArray()[0];
        const f = { name, type, rows, nulls: rows - Number(agg.n), distinct: 0, min: null, max: null, maxLen: 0, sample: [] };
        if (numeric) {
            const r = table.query().agg({ lo: q.min(name), hi: q.max(name) }).toArray()[0];
            f.min = Number(r.lo);
            f.max = Number(r.hi);
        }
        const groups = table.query().groupBy(name).agg({ c: q.count() }).toArray();
        f.distinct = groups.filter((g) => g[name] != null).length;
        f.top = groups.filter((g) => g[name] != null).sort((a, b) => b.c - a.c).slice(0, 8)
            .map((g) => ({ value: g[name], count: g.c }));
        if (!numeric) {
            for (const g of groups) if (g[name] != null) f.maxLen = Math.max(f.maxLen, String(g[name]).length);
        }
        f.sample = f.top.slice(0, 3).map((t) => t.value);
        // Decimals the data itself carries (to 4): a view shows no more than that.
        f.decimals = 0;
        if (type === 'f32' || type === 'f64') {
            for (const g of groups.slice(0, 4096)) {
                const v = g[name];
                if (v == null) continue;
                const s = String(+Number(v).toPrecision(12));
                const d = s.includes('e') ? 4 : (s.split('.')[1] || '').length;
                if (d > f.decimals) f.decimals = Math.min(4, d);
            }
        }
        // A maximum far above every other value is usually a mistake (a
        // price typed 100x): name it, with how many rows hold it.
        if (numeric && groups.length > 2) {
            const vals = groups.filter((g) => g[name] != null).map((g) => ({ v: Number(g[name]), c: g.c })).sort((a, b) => b.v - a.v);
            if (vals.length > 2 && vals[1].v > 0 && vals[0].v > 5 * vals[1].v) f.outlier = { value: vals[0].v, next: vals[1].v, rows: vals[0].c };
        }
        // Years read as labels, not amounts: no thousands separator.
        f.year = numeric && /year|founded|built|born|^yr$/i.test(name) && f.min >= -9999 && f.max <= 9999;
        f.kind = kindOf(f, numeric, groups);
        if (f.kind === 'time') {
            const ts = groups.map((g) => g[name]).filter((v) => v != null).map((v) => Date.parse(v)).filter(Number.isFinite);
            f.min = Math.min(...ts);
            f.max = Math.max(...ts);
        }
        return f;
    });
    return { rows, fields, byName: Object.fromEntries(fields.map((f) => [f.name, f])) };
}

function kindOf(f, numeric, groups) {
    const present = f.rows - f.nulls;
    if (f.type === 'bool') return 'bool';
    if (numeric) {
        // Integers each row has its own of, rising with the row: a count, not a measure.
        if ((f.type === 'i32' || f.type === 'i64') && f.distinct === present && present > 20 && /(^|_|\b)id$/i.test(f.name)) return 'id';
        return 'number';
    }
    const vals = groups.map((g) => g[f.name]).filter((v) => v != null).slice(0, 64);
    if (vals.length && vals.every((v) => ISO.test(String(v)))) return 'time';
    return f.distinct <= Math.max(24, present / 5) ? 'category' : 'text';
}

/** Fields of the given kinds, most informative first (fewest nulls, then name order). */
export function fieldsOf(prof, kinds) {
    return prof.fields.filter((f) => kinds.includes(f.kind)).sort((a, b) => a.nulls - b.nulls);
}
