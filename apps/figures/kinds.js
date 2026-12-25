// apps/figures/kinds.js — the kinds of figure one can choose, what each needs of
// a table's columns, and which of them suits a table best.

/** `needs`: what goes on x and y: 'n' a number, 'c' a category, 'any', '' nothing. `d` draws its button, 24 by 24. */
export const KINDS = [
    { id: 'dot', name: 'Points', needs: ['any', 'n'], size: true, d: '<circle cx="6" cy="17" r="2"/><circle cx="10" cy="11" r="2"/><circle cx="15" cy="14" r="2"/><circle cx="18" cy="6" r="2"/>' },
    { id: 'line', name: 'Line', needs: ['any', 'n'], d: '<path d="M3 17l5-6 5 3 8-9" fill="none"/>' },
    { id: 'bar', name: 'Bars', needs: ['c', 'n'], turns: true, d: '<path class="f" d="M4 12h4v8H4zM10 5h4v15h-4zM16 9h4v11h-4z"/>' },
    { id: 'area', name: 'Area', needs: ['any', 'n'], d: '<path class="f" d="M3 20v-6l5-5 5 3 8-7v15z"/>' },
    { id: 'pie', name: 'Ring', needs: ['c', 'n'], own: true, d: '<circle cx="12" cy="12" r="7" fill="none" stroke-width="4"/><path d="M12 12L12 2M12 12l8 5" class="cut"/>' },
    { id: 'histogram', name: 'Histogram', needs: ['n', ''], d: '<path class="f" d="M3 15h3v5H3zM7 10h3v10H7zM11 5h3v15h-3zM15 9h3v11h-3zM19 16h2v4h-2z"/>' },
    { id: 'density', name: 'Density', needs: ['n', ''], d: '<path d="M2 19c5 0 5-13 9-13s4 13 11 13" fill="none"/>' },
    { id: 'box', name: 'Boxes', needs: ['c', 'n'], turns: true, d: '<path d="M7 4v4m0 8v4M4 8h6v8H4zm0 4h6M17 6v3m0 6v3M14 9h6v6h-6zm0 3h6" fill="none"/>' },
    { id: 'violin', name: 'Violins', needs: ['c', 'n'], turns: true, d: '<path class="f" d="M7 3c1 5 3 6 3 9s-2 5-3 9c-1-4-3-6-3-9s2-4 3-9zM17 5c1 4 3 5 3 7s-2 3-3 7c-1-4-3-5-3-7s2-3 3-7z"/>' },
    { id: 'cell', name: 'Heat map', needs: ['c', 'c'], value: true, d: '<path class="f" d="M4 4h5v5H4zM15 4h5v5h-5zM9.500 9.500h5v5h-5zM4 15h5v5H4z"/><path d="M4 4h16v16H4z" fill="none"/>' },
];
export const kindOf = (id) => KINDS.find((k) => k.id === id);

const isDate = (v) => v instanceof Date;

/** The columns of the data a figure has, `{ name, type: 'number' | 'date' | 'text', distinct }`; at most 5,000 rows are looked at. */
export function columnsOf(table) {
    return table.names.map((name) => {
        const all = table.column(name), v = Array.from({ length: Math.min(5000, table.n) }, (_, i) => all[i]).filter((q) => q !== null && q !== undefined && q === q && q !== '');
        const type = v.length && v.every((q) => typeof q === 'number' || typeof q === 'bigint') ? 'number' : v.length && v.every((q) => isDate(q) || (typeof q === 'string' && /^\d{4}-\d\d(-\d\d)?(T|$)/.test(q))) ? 'date' : 'text';
        return { name, type, distinct: new Set(v.map((q) => (isDate(q) ? +q : q))).size, n: v.length, calendar: type === 'text' && inOrder(v), most: type === 'number' ? v.reduce((m, q) => Math.max(m, Math.abs(Number(q))), 0) : 0 };
    });
}
// Months, weekdays or quarters, which have an order of their own.
const CALENDAR = /^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?|mon(day)?|tue(s(day)?)?|wed(nesday)?|thu(rs(day)?)?|fri(day)?|sat(urday)?|sun(day)?|q[1-4])\.?( ?'?\d{2,4})?$/i;
const inOrder = (v) => v.length > 1 && v.every((q) => CALENDAR.test(String(q).trim()));

/** The number columns that can stand on one axis with the first of them: none is lost beside another. */
const together = (nums) => nums.filter((c) => c.most > nums[0].most / 8 && c.most < nums[0].most * 8).slice(0, 6).map((c) => c.name);

const groups = (cols, not = []) => cols.filter((c) => !not.includes(c.name) && c.type === 'text' && c.distinct > 1 && c.distinct <= 8 && c.distinct < c.n);
const looksLikeYears = (c) => c.type === 'number' && /^(year|jahr|date|month|week|day|hour|time)\b/i.test(c.name);

/** Which figure to begin with: `{ kind, x, y, color }`; `y` is a list where several columns stand beside each other. */
export function suits(cols) {
    const when = cols.find((c) => c.type === 'date') || cols.find(looksLikeYears), nums = cols.filter((c) => c.type === 'number' && c !== when), names = cols.filter((c) => c.type === 'text');
    const beside = nums.length > 1 ? together(nums) : [], several = beside.length > 1 ? beside : nums[0]?.name;
    if (when && nums.length) { const color = groups(cols)[0]?.name; return { kind: 'line', x: when.name, y: color || when.distinct < when.n ? nums[0].name : several, color }; }
    const cat = names.find((c) => c.distinct > 1 && c.distinct <= 40), once = cat && cat.distinct === cat.n;
    // A row for each name: the columns are what is told of it, in the order of the year where they have one.
    if (once && cat.calendar && nums.length) return { kind: cat.n > 4 ? 'line' : 'bar', x: cat.name, y: several };
    if (once && Array.isArray(several) && cat.n <= 12 && several.length <= 4) return { kind: 'bar', x: cat.name, y: several };
    if (once && nums.length) return { kind: 'bar', x: nums[0].name, y: cat.name };
    if (nums.length > 1) return { kind: 'dot', x: nums[0].name, y: nums[1].name, color: groups(cols)[0]?.name };
    if (cat && nums.length) return { kind: 'box', x: nums[0].name, y: cat.name };
    if (nums.length) return { kind: 'histogram', x: nums[0].name };
    if (cat) return { kind: 'bar', y: cat.name };
    return { kind: 'dot', x: cols[0]?.name, y: cols[1]?.name };
}

/** What x, y and colour have to be for a kind, as near to what they are as may be. */
export function fit(kind, { x, y, color }, cols) {
    const k = kindOf(kind), col = (n) => cols.find((c) => c.name === n), num = (n) => col(n)?.type === 'number', known = [x, y, color].filter((n) => col(n));
    const number = known.filter((n) => n !== color).find(num) ?? known.find(num) ?? cols.find((c) => c.type === 'number')?.name;
    const cats = [...known.filter((n) => !num(n)), ...cols.filter((c) => c.type !== 'number').map((c) => c.name), ...known, ...cols.map((c) => c.name)].filter((n, i, a) => n !== number && a.indexOf(n) === i);
    if (kind === 'cell') return { x: cats[0], y: cats[1], color: number };
    if (k.needs[1] === '') return { x: number, y: undefined, color: num(color) ? undefined : color };
    if (k.needs[0] === 'c') {
        // Names lie easier beside bars than under them; what stands already stays.
        const names = (n) => col(n)?.type === 'text' || (kind === 'bar' && col(n)?.type === 'date');
        const cat = known.find(names) ?? cols.find((c) => names(c.name))?.name ?? cats[0], up = !k.turns || (cat === x && x !== undefined);
        return { x: up ? cat : number, y: up ? number : cat, color: kind === 'pie' || num(color) ? undefined : color };
    }
    // A line goes through time where the table has one.
    const when = cols.find((c) => c.type === 'date');
    if (kind !== 'dot' && when && num(x)) return { x: when.name, y: num(y) ? y : number, color };
    if (num(y) || !k.needs[1]) return { x: x ?? cats[0], y, color };
    return { x: y ?? cats[0], y: number, color };
}
