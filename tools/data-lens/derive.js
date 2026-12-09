// derive.js — categories hidden inside path-like text. Real data keeps them
// in ids and file names: "libraries/d3/cases/01-select" holds the library
// (d3) and the suite (libraries). For each text field whose values split on
// "/" into the same shape, every part that varies but repeats (2 to 60
// values, none unique to a row) becomes a category field: id[0], id[1].
//
//   const { table, derived } = deriveFields(table, tableOf);
//   // derived = [{ name: 'id[1]', from: 'id', part: 1, distinct }]

const MAX_ROWS = 200000;
const MAX_VALUES = 60;

export function deriveFields(table, tableOf) {
    const n = table.stats().rowCount;
    if (!n || n > MAX_ROWS) return { table, derived: [] };
    const cols = table.schema.filter((c) => c.type === 'string' || c.type === 'dict');
    if (!cols.length) return { table, derived: [] };
    const rows = table.toArray();
    const derived = [];
    for (const { name } of cols) {
        const parts = [];
        let pathy = 0;
        for (const r of rows) {
            const v = r[name];
            if (typeof v !== 'string' || !v.includes('/')) { parts.push(null); continue; }
            pathy++;
            parts.push(v.split('/'));
        }
        if (pathy < n * 0.9) continue;
        const depth = Math.max(...parts.filter(Boolean).map((p) => p.length));
        for (let k = 0; k < depth; k++) {
            const counts = new Map();
            for (const p of parts) if (p && p[k] != null && p[k] !== '') counts.set(p[k], (counts.get(p[k]) || 0) + 1);
            if (counts.size < 2 || counts.size > MAX_VALUES) continue;
            // A part that's one row's own (a case name) isn't a category.
            const singles = Array.from(counts.values()).filter((c) => c === 1).length;
            if (singles > counts.size / 2) continue;
            const field = `${name}[${k}]`;
            if (table.schema.some((c) => c.name === field)) continue;
            derived.push({ name: field, from: name, part: k, distinct: counts.size });
            rows.forEach((r, i) => { r[field] = parts[i] && parts[i][k] != null && parts[i][k] !== '' ? parts[i][k] : null; });
        }
    }
    if (!derived.length) return { table, derived };
    return { table: tableOf(rows), derived };
}
