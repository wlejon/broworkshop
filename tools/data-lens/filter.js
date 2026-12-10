// filter.js — spec.where: the rows a view is about, as a bro.table predicate
// and as the sentence the view must show (a filtered view that doesn't say
// so misstates the data, and heal reports it).
//
//   where: [{ field, op: '=' | '!=' | '>' | '>=' | '<' | '<=' | 'contains', value }]

export const OPS = ['=', '!=', '>', '>=', '<', '<=', 'contains'];

const TRUE = ['true', 'yes', '1'], FALSE = ['false', 'no', '0'];

/** A where value as the field's own type: a number, a boolean, or text. */
export function valueFor(f, value) {
    if (f.kind === 'bool') {
        const s = String(value).trim().toLowerCase();
        if (TRUE.includes(s)) return true;
        if (FALSE.includes(s)) return false;
        throw new Error(`where: ${f.name} is true or false, not "${value}"`);
    }
    if (f.kind === 'number' || f.kind === 'id') {
        const n = Number(value);
        if (!Number.isFinite(n)) throw new Error(`where: ${f.name} is a number, not "${value}"`);
        return n;
    }
    return String(value);
}

function clause(q, c, prof) {
    const f = prof.byName[c.field];
    if (!f) throw new Error(`where: no field "${c.field}"`);
    const v = valueFor(f, c.value);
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

/** The rows applyWhere leaves out: those failing some condition, or empty where it looks. */
export function applyRest(table, where, prof) {
    const q = bro.table;
    const fails = where.map((c) => q.or(q.not(clause(q, c, prof)), q.isNull(q.col(c.field))));
    return table.query().where(fails.reduce((a, b) => q.or(a, b))).run();
}

export function describeWhere(where) {
    if (!where || !where.length) return '';
    const show = (v) => (typeof v === 'number' || (v !== '' && Number.isFinite(Number(v))) ? String(Number(v)) : `"${v}"`);
    return 'where ' + where.map((c) => `${c.field} ${c.op} ${show(c.value)}`).join(' and ');
}
