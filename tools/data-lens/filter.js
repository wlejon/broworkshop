// filter.js — spec.where: the rows a view is about, as a bro.table predicate
// and as the sentence the view must show (a filtered view that doesn't say
// so misstates the data, and heal reports it).
//
//   where: [{ field, op: '=' | '!=' | '>' | '>=' | '<' | '<=' | 'contains', value }]
//   value may name another field of the same kind: { field: 'removed', op: '>', value: 'added' }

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

/**
 * The other field a condition compares with, when its value names one:
 * "removed > added" is the rows that remove more than they add. Only numbers
 * with numbers and times with times, where no plain value is spelled so.
 */
export function otherField(c, prof) {
    const f = prof.byName[c.field], g = prof.byName[c.value];
    const sort = (x) => (x.kind === 'id' ? 'number' : x.kind);
    return f && g && f !== g && c.op !== 'contains' && sort(f) === sort(g) && ['number', 'time'].includes(sort(f)) ? g.name : null;
}

function clause(q, c, prof) {
    const f = prof.byName[c.field];
    if (!f) throw new Error(`where: no field "${c.field}"`);
    const other = otherField(c, prof);
    const v = other ? q.col(other) : valueFor(f, c.value);
    switch (c.op) {
        case '=': return q.eq(c.field, v);
        case '!=': return q.ne(c.field, v);
        case '>': return q.gt(c.field, v);
        case '>=': return q.ge(c.field, v);
        case '<': return q.lt(c.field, v);
        case '<=': return q.le(c.field, v);
        // Either case: who asks for "fix" means "Fix the pen" too.
        case 'contains': return q.icontains(c.field, String(c.value));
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
    const empty = (c) => [c.field, otherField(c, prof)].filter(Boolean).map((n) => q.isNull(q.col(n))).reduce((a, b) => q.or(a, b));
    const fails = where.map((c) => q.or(q.not(clause(q, c, prof)), empty(c)));
    return table.query().where(fails.reduce((a, b) => q.or(a, b))).run();
}

/**
 * Where the text a condition asks for is found, when no row meets it: each
 * field with rows that contain it, most first: [{ field, rows }]. "vulkan" is
 * no module, and is in the path of 237 files.
 */
export function foundIn(c, table, prof) {
    const text = String(c.value).trim(), f = prof.byName[c.field];
    if (!['=', 'contains'].includes(c.op) || !f || !['category', 'text'].includes(f.kind) || text.length < 2) return [];
    if (applyWhere(table, [c], prof).stats().rowCount) return [];   // it is another condition that fails
    const q = bro.table;
    return prof.fields.filter((g) => g.kind === 'category' || g.kind === 'text')
        .map((g) => ({ field: g.name, rows: table.query().where(q.icontains(g.name, text)).run().stats().rowCount }))
        .filter((g) => g.rows).sort((a, b) => b.rows - a.rows);
}

export function describeWhere(where, prof) {
    if (!where || !where.length) return '';
    const show = (v) => (typeof v === 'number' || (v !== '' && Number.isFinite(Number(v))) ? String(Number(v)) : `"${v}"`);
    return 'where ' + where.map((c) => `${c.field} ${c.op} ${(prof && otherField(c, prof)) || show(c.value)}`).join(' and ');
}
