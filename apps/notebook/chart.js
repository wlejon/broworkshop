// chart.js: the first figure of a table, as the text of a JavaScript cell. What to draw is read from the kinds of its
// columns: a number over time, a number of each group, two numbers against each other, or how one is spread.

import { detectDates } from '/lib/frame/dates.js';

const numeric = (c) => ['f64', 'f32', 'i32'].includes(c.type);
const isKey = (name) => /(^|_)(id|no|nr|code|lat|lon)$/i.test(name);
const quoted = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/** The different values of a column, no more than `most` + 1 of them counted. */
function different(c, most) { const seen = new Set(); for (let i = 0; i < c.length && seen.size <= most; i++) if (!c.isNull(i)) seen.add(c.get(i)); return seen.size; }

/** "figure(visits, { x: ..., y: ..., mark: ... })" for a table of `lib/frame` called `name`, or '' where nothing can be drawn. */
export function firstChart(table, name) {
    const column = (k) => table.column(k), numbers = table.names.filter((k) => numeric(column(k)) && !isKey(k)), time = table.names.find((k) => column(k).type === 'date');
    const groups = table.names.filter((k) => column(k).type === 'string').map((k) => [k, different(column(k), 20)]).filter(([k, n]) => n >= 2 && n <= 20 && !detectDates(column(k).dict)).sort((a, b) => a[1] - b[1]), group = groups[0] && groups[0][0], few = groups.find(([, n]) => n <= 8), [y, x] = numbers;
    const text = (spec) => `figure(${name}, { ${Object.entries(spec).filter(([, v]) => v).map(([k, v]) => `${k}: ${quoted(v)}`).join(', ')} })`;
    if (!name || !numbers.length || !table.rowCount) return '';
    if (time) return text({ x: time, y, color: few && few[0], mark: 'line' });
    if (group) return text({ x: y, y: group, mark: groups[0][1] === table.rowCount ? 'bar' : 'box' });
    if (x) return text({ x: y, y: x, mark: 'dot' });
    return text({ x: y, mark: 'histogram' });
}
