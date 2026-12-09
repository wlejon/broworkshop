// views/agg.js — how the rows of one group become one value: the choices a
// spec's `agg` has, how each is computed, what it is called, and how the
// groups a chart leaves out become its "other" bar.

const weighted = (gs) => gs.reduce((s, g) => s + g.v * g.n, 0) / gs.reduce((s, g) => s + g.n, 0);
const total = (gs) => gs.reduce((s, g) => s + g.v, 0);

export const AGGS = {
    sum: { word: 'total', of: (q, f) => q.sum(f), rest: total },
    avg: { word: 'average', of: (q, f) => q.avg(f), rest: weighted },
    max: { word: 'highest', of: (q, f) => q.max(f), rest: (gs) => Math.max(...gs.map((g) => g.v)) },
    min: { word: 'lowest', of: (q, f) => q.min(f), rest: (gs) => Math.min(...gs.map((g) => g.v)) },
    count: { word: 'number of rows', of: (q) => q.count(), rest: total },
};

/** The aggregation a chart spec really uses: without a measure, it counts rows. */
export function aggOf(spec) {
    return !spec.y || spec.agg === 'count' ? 'count' : AGGS[spec.agg] ? spec.agg : 'sum';
}

/** What a chart's values are, in words: "highest price", "number of rows". */
export function measureName(spec) {
    const a = aggOf(spec);
    return a === 'count' ? AGGS.count.word : `${AGGS[a].word} ${spec.y}`;
}

/** The aggregation of a grouped table's number columns. */
export function tableAgg(spec) {
    return AGGS[spec.agg] && spec.agg !== 'count' ? spec.agg : 'avg';
}

/**
 * How many rows each value of `field` has before the filter: a count under a
 * filter means little without it (12 diverging cases of 12, or of 16). Null
 * when nothing else is filtered on, so every row of a group is in it.
 */
export function rowsBefore(data, spec, field) {
    if (!data.whereText || !data.all || (spec.where || []).every((w) => w.field === field)) return null;
    return new Map(data.all.query().groupBy(field).agg({ n: bro.table.count() }).toArray()
        .filter((g) => g[field] != null).map((g) => [String(g[field]), Number(g.n)]));
}

// Amounts per unit, shares and levels: adding them up over rows gives a
// number that stands for nothing ("total price", "total growth_pct").
export function addsUp(field) {
    return !/(^|[^a-z])(price|pct|percent|percentage|ratio|rate|temperature|temp|average|avg|mean|median)($|[^a-z])/i.test(String(field).replace(/([a-z])([A-Z])/g, '$1_$2'));
}
