// A million made-up orders in a grid, or the same asked for a page at a time.

import { Random } from '/lib/frame/index.js';
import { PagedSource, grid } from '/lib/grid/index.js';

const $ = (id) => document.getElementById(id), DAY = 86400000;
const REGIONS = ['North', 'East', 'South', 'West', 'Islands'], PRODUCTS = ['Lamp', 'Chair', 'Table', 'Shelf', 'Rug', 'Mirror', 'Clock', 'Vase'], PRICE = [38, 85, 240, 120, 160, 64, 42, 25];

function orders(n) {
    const r = new Random(7), out = { order: [], date: [], region: [], product: [], price: [], pieces: [], returned: [], note: [] };
    for (let i = 0; i < n; i++) {
        const p = r.int(PRODUCTS.length), late = r.uniform();
        out.order.push(100000 + i); out.date.push(new Date(Date.UTC(2024, 0, 1) + Math.floor(730 * Math.sqrt(late)) * DAY));
        out.region.push(REGIONS[Math.min(4, Math.floor(r.uniform() ** 1.6 * 5))]); out.product.push(PRODUCTS[p]);
        out.price.push(Math.round(PRICE[p] * Math.exp(r.normal() * 0.25) * 100) / 100); out.pieces.push(1 + Math.floor(-Math.log(1 - r.uniform()) * 1.8));
        out.returned.push(r.uniform() < 0.06); out.note.push(r.uniform() < 0.02 ? 'call before delivery' : null);
    }
    return out;
}
const columns = { order: { width: 90, editable: false, pinned: true }, price: { format: '#,##0.00' }, product: { options: PRODUCTS, strict: true }, note: { width: 220 } };

// What a server would answer, from one row's number alone.
const paged = () => new PagedSource({
    columns: [{ key: 'id', type: 'int' }, { key: 'square', type: 'int' }, { key: 'text', type: 'text', width: 260 }],
    page: ({ from, count, sort }) => new Promise((done) => setTimeout(() => {
        const n = 50000000, down = sort[0] && sort[0].desc;
        done({ rowCount: n, rows: Array.from({ length: Math.min(count, n - from) }, (_, i) => { const id = down ? n - from - i : from + i + 1; return { id, square: id * id, text: `row ${id} of fifty million` }; }) });
    }, 120)),
});

let g = null;
function open() {
    if (g) g.dispose();
    const kind = $('rows').value, start = performance.now();
    g = kind === 'paged' ? grid($('grid'), paged(), { label: 'Rows asked for' })
        : grid($('grid'), orders(Number(kind)), { columns, editable: true, distributions: true, totals: { price: 'mean', pieces: 'sum' }, label: 'Orders' });
    globalThis.g = g;
    g.on('select', say); g.on('rows', say); g.on('edit', say);
    if ($('group').value && kind !== 'paged') g.groupBy($('group').value.split(','));
    $('group').disabled = kind === 'paged';
    say();
    $('status').textContent = `${g.rowCount.toLocaleString('en-US')} rows, made and shown in ${Math.round(performance.now() - start)} ms`;
    g.focus();
}
function say() {
    const s = g.summary(), f = (v) => v.toLocaleString('en-US', { maximumFractionDigits: 2 });
    $('sum').textContent = s && s.numbers > 1 ? `${f(s.numbers)} numbers, sum ${f(s.sum)}, mean ${f(s.mean)}` : `${g.rowCount.toLocaleString('en-US')} rows`;
}
$('rows').onchange = open;
$('group').onchange = () => g.groupBy($('group').value ? $('group').value.split(',') : []);
$('clear').onclick = () => { if (g.source.filterBy) g.clearFilters(); };
open();
