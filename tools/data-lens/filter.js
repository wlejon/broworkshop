// filter.js — spec.where: the rows a view is about, as a bro.table predicate
// and as the sentence the view must show (a filtered view that doesn't say
// so misstates the data, and heal reports it).
//
//   where: [{ field, op: '=' | '!=' | '>' | '>=' | '<' | '<=' | 'contains', value }]

export const OPS = ['=', '!=', '>', '>=', '<', '<=', 'contains'];

function clause(q, c, prof) {
    const f = prof.byName[c.field];
    if (!f) throw new Error(`where: no field "${c.field}"`);
    const numeric = f.kind === 'number' || f.kind === 'id';
    const v = numeric ? Number(c.value) : String(c.value);
    switch (c.op) {
        case '=': return q.eq(c.field, v);
        case '!=': return q.ne(c.field, v);
        case '>': return q.gt(c.field, v);
        case '>=': return q.ge(c.field, v);
        case '<': return q.lt(c.field, v);
        case '<=': return q.le(c.field, v);
        case 'contains': return q.contains(c.field, String(c.value));
        default: throw new Error(`where: unknown op "${c.op}"`);
    }
}

/** The rows of `table` that pass spec.where (the table itself when there is none). */
export function applyWhere(table, where, prof) {
    if (!where || !where.length) return table;
    const q = bro.table;
    const exprs = where.map((c) => clause(q, c, prof));
    const expr = exprs.length === 1 ? exprs[0] : exprs.reduce((a, b) => q.and(a, b));
    return table.query().where(expr).run();
}

export function describeWhere(where) {
    if (!where || !where.length) return '';
    const show = (v) => (typeof v === 'number' || (v !== '' && Number.isFinite(Number(v))) ? String(Number(v)) : `"${v}"`);
    return 'where ' + where.map((c) => `${c.field} ${c.op} ${show(c.value)}`).join(' and ');
}
