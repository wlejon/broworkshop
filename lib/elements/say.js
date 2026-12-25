// lib/elements/say.js — what all elements answer with: numbers, faults and one text.

export const RAD = Math.PI / 180;
/** A number as it is read: three figures, no more. */
export const three = (v) => (v === Infinity ? 'no end of' : Math.abs(v) >= 1000 ? String(Math.round(v)) : String(+v.toPrecision(3)));
export const mm = (v) => String(+v.toFixed(3));
export const need = (table, key, what) => { const r = table[key]; if (!r) throw new RangeError(`elements.${what}: '${key}' is not one of ${Object.keys(table).join(', ')}`); return r; };
export const above = (v, what) => { if (!(v > 0) || !Number.isFinite(v)) throw new RangeError(`elements: ${what} is a number above nothing`); return v; };
/** A straight line through rows of [x, y, ...], held at its ends. */
export function between(rows, x, k = 1) {
    if (x <= rows[0][0]) return rows[0][k];
    for (let i = 1; i < rows.length; i++) if (x <= rows[i][0]) { const [a, b] = [rows[i - 1], rows[i]]; return a[k] + (b[k] - a[k]) * (x - a[0]) / (b[0] - a[0]); }
    return rows[rows.length - 1][k];
}
/** An answer: `values`, with `faults` in sentences, `ok` and `text`. */
export function answer(values, lines, faults) {
    return { ...values, faults, ok: !faults.length, text: [...lines, ...(faults.length ? ['To be put right:', ...faults.map((s) => `  - ${s}`)] : [])].join('\n') };
}
/** Outlines of [distance from the axis, height], turned about z. */
export const turned = (path, name) => bro.cad.revolve(path, { axis: 'y', plane: { origin: [0, 0, 0], normal: [0, -1, 0], x: [1, 0, 0] }, name });
