// apps/data/samples.js — tables to try things on, made up here, with the faults
// that tables have; and programs that work on them.

/** Numbers that look random and are the same each time. */
function chance(seed) {
    let s = seed >>> 0;
    const next = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    return { next, int: (a, b) => a + Math.floor(next() * (b - a + 1)), of: (list) => list[Math.floor(next() * list.length)], near: (m, sd) => m + sd * Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()) };
}
const csv = (rows) => { const names = Object.keys(rows[0]); return `${names.join(',')}\n${rows.map((r) => names.map((k) => { const v = r[k]; return v === null || v === undefined ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v; }).join(',')).join('\n')}\n`; };
const day = (n) => new Date(Date.UTC(2025, 0, 1) + n * 86400000).toISOString().slice(0, 10);
const two = (x) => Math.round(x * 100) / 100;

const CITIES = [['Oslo', 'NO'], ['Bergen', 'NO'], ['Malmö', 'SE'], ['Uppsala', 'SE'], ['Aarhus', 'DK'], ['Odense', 'DK']];

function shop() {
    const r = chance(7), customers = [], orders = [], products = [];
    for (let i = 1; i <= 240; i++) { const [city, land] = r.of(CITIES); customers.push({ customer_id: `C${String(i).padStart(4, '0')}`, city: r.next() < 0.06 ? city.toUpperCase() : r.next() < 0.03 ? `${city} ` : city, country: land, since: day(-r.int(20, 1400)) }); }
    // One customer was entered twice.
    customers.push({ ...customers[17], since: day(-3) });
    const goods = [['Kettle', 39, 1.2], ['Lamp', 59, 2.1], ['Rug', 149, 6.5], ['Chair', 89, 4.8], ['Mug', 9, 0.35], ['Clock', 45, 0.9], ['Shelf', 119, 11], ['Vase', 29, 1.6]];
    goods.forEach(([title, price], i) => products.push({ sku: `P-${100 + i}`, title, price, maker: i % 3 ? 'Nordlys' : 'Hav' }));
    for (let i = 1; i <= 3000; i++) {
        const g = r.int(0, goods.length - 1), pieces = r.next() < 0.8 ? 1 : r.int(2, 6), c = customers[r.int(0, 239)].customer_id, site = r.next() < 0.2 ? 'Tromsø' : r.of(['Oslo', 'Malmö']);
        // The new storehouse writes grams where the others write kilograms, and some till types ids by hand.
        const kg = goods[g][2] * pieces * (1 + 0.04 * r.next());
        orders.push({ order_id: 10000 + i, day: day(Math.floor(i / 8.3)), customer_id: r.next() < 0.03 ? c.toLowerCase() : r.next() < 0.01 ? 'C9999' : c, sku: `P-${100 + g}`, pieces, amount: r.next() < 0.004 ? -999 : two(goods[g][1] * pieces * (r.next() < 0.15 ? 0.8 : 1)), status: r.next() < 0.86 ? 'paid' : r.next() < 0.6 ? 'returned' : 'open', storehouse: site, weight: site === 'Tromsø' ? Math.round(kg * 1000) : two(kg) });
    }
    orders.push(orders[40], orders[41], orders[42]);
    return { 'shop/orders.csv': csv(orders), 'shop/customers.csv': csv(customers), 'shop/products.csv': csv(products) };
}

function meters() {
    const r = chance(11), out = {}, houses = Array.from({ length: 12 }, (_, i) => ({ id: `H${i + 1}`, base: 6 + r.next() * 9 }));
    let kept = [];
    for (let m = 0; m < 6; m++) {
        const rows = [], first = (Date.UTC(2025, m, 1) - Date.UTC(2025, 0, 1)) / 86400000, last = (Date.UTC(2025, m + 1, 1) - Date.UTC(2025, 0, 1)) / 86400000;
        // Each month's file begins with the last days of the one before.
        rows.push(...kept);
        for (let d = first; d < last; d++) for (const h of houses) { if (r.next() < 0.012) continue; const cold = 8 * Math.cos((d / 365) * 2 * Math.PI) + r.near(0, 2); rows.push({ day: day(d), house: h.id, kwh: two(Math.max(0.4, h.base + 0.9 * cold + r.near(0, 1))), outside: `${(6 - cold).toFixed(1)}` }); }
        kept = rows.slice(-24);
        out[`meters/2025-${String(m + 1).padStart(2, '0')}.csv`] = csv(rows);
    }
    out['meters/houses.json'] = JSON.stringify(houses.map((h, i) => ({ house: h.id, floor: 60 + i * 9, built: 1950 + ((i * 17) % 70), heating: ['electric', 'heat pump', 'district'][i % 3] })));
    return out;
}

function plants() {
    const r = chance(23), rows = [], kinds = [['Maple', 'sun', 11], ['Fern', 'shade', 6], ['Birch', 'sun', 14], ['Hosta', 'shade', 5]];
    for (let i = 1; i <= 160; i++) { const [kind, light, speed] = r.of(kinds), bed = r.of(['A', 'B', 'C']), row = { plant: i, kind, light, bed }; let h = r.near(12, 2); for (const w of ['week2', 'week4', 'week6', 'week8']) { h += Math.max(0.2, r.near(speed / 2, 1.2)) * (bed === 'C' ? 0.7 : 1); row[w] = r.next() < 0.03 ? null : two(h); } row.pot = r.next() < 0.5 ? `${r.int(10, 30)} cm` : `${r.int(4, 12)} in`; rows.push(row); }
    return { 'plants/heights.jsonl': `${rows.map((x) => JSON.stringify(x)).join('\n')}\n` };
}

export const SAMPLES = [
    { id: 'shop', title: 'A shop\'s orders', about: 'Three tables with a key between each; two storehouses that weigh in different units', files: shop, code: `// A shop's orders, its customers and its goods.
const orders = data.open('shop/orders.csv');
const customers = data.open('shop/customers.csv');
const products = data.open('shop/products.csv');

// -999 was typed where the till had no amount; returned and open orders are no sales.
const sales = data.step('Sales', orders, (t) => t
    .distinct()
    .filter('status == "paid"', 'amount != -999')
    .derive({ month: 'date_trunc(day, "1mo")', customer_id: 'upper(customer_id)' }));

// Each customer once, each city written one way.
const people = data.step('Each customer once', customers, (t) => t
    .sort('since').distinct('customer_id')
    .derive({ city: (r) => r.city.trim()[0] + r.city.trim().slice(1).toLowerCase() }));

const full = data.step('Sales with customer and goods', sales, people, products, (t, p, g) => t
    .join(p, { on: 'customer_id', how: 'left', validate: 'many-to-one' })
    .join(g, { on: 'sku', how: 'left', validate: 'many-to-one' }));

const byCity = data.step('By city', full, (t) => t
    .groupBy('country', 'city')
    .agg({ orders: 'count()', sales: 'sum(amount)', each: 'mean(amount)' })
    .sort('sales desc'));

const byMonth = data.step('By month', full, (t) => t
    .groupBy('month', 'maker').agg({ sales: 'sum(amount)' }).sort('month'));

data.figure('Sales by city', byCity, { x: 'sales', y: 'city', color: 'country', mark: 'bar' });
data.figure('Sales by month', byMonth, { x: 'month', y: 'sales', color: 'maker', mark: 'line' });
` },
    { id: 'meters', title: 'Meters, a file a month', about: 'Six files as one, whose ends overlap; weeks, and one column for each kind of heating', files: meters, code: `// Electricity meters read every day, a file for each month.
const readings = data.open('meters/2025-*.csv', { name: 'readings' });
const houses = data.open('meters/houses.json');

// Each file begins with the last days of the one before it.
const once = data.step('Each reading once', readings, (t) => t.distinct('day', 'house'));

const known = data.step('With the house', once, houses, (t, h) => t
    .join(h, { on: 'house', how: 'left', validate: 'many-to-one' })
    .derive({ perArea: 'kwh / floor' }));

const weeks = data.step('By week', known, (t) => t
    .resample({ time: 'day', every: '1w', by: 'heating', agg: { kwh: 'mean(kwh)', perArea: 'mean(perArea)' } }));

const table = data.step('Months beside heating', known, (t) => t
    .derive({ month: 'month(day)' })
    .pivot({ index: 'month', columns: 'heating', values: 'kwh', agg: 'mean' }));

data.figure('Use falls as it grows warm', weeks, { x: 'day', y: { value: 'kwh', label: 'kWh a day' }, color: 'heating', mark: 'line' });
` },
    { id: 'plants', title: 'Plants, a column a week', about: 'Wide to long, growth from one row to the next, and a pot\'s size in cm or inches', files: plants, code: `// The height of 160 plants in cm, a column for each week they were measured.
const heights = data.open('plants/heights.jsonl');

const long = data.step('A height a row', heights, (t) => t
    .unpivot({ columns: ['week2', 'week4', 'week6', 'week8'], names: 'week', values: 'height' })
    .derive({ week: 'number(substr(week, 4))' })
    .dropMissing('height'));

const growth = data.step('Growth in two weeks', long, (t) => t
    .window({ grown: 'diff(height)' }, { by: 'plant', order: 'week' })
    .dropMissing('grown'));

const beds = data.step('By kind and bed', growth, (t) => t
    .groupBy('kind', 'bed').agg({ plants: 'nunique(plant)', grown: 'mean(grown)' })
    .sort('kind', 'bed'));

data.figure('Bed C grows least', growth, { x: 'bed', y: { value: 'grown', label: 'cm in two weeks' }, color: 'bed', facet: 'kind', mark: 'box' });
data.compare('Do the beds differ in the eighth week?', heights, 'week8 ~ bed');
// A plant was measured several times, so its rows are not each a plant of its own.
data.model('Growth by kind and bed', growth, 'grown ~ kind + bed + (1 | plant)');
` },
];
const made = new Map();
/** The files of all samples as a Map, each made when it is first asked for. */
export const sampleFiles = () => { if (!made.size) for (const s of SAMPLES) for (const [k, v] of Object.entries(s.files())) made.set(k, v); return made; };
