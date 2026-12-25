// A shop's orders as a CSV with the usual faults, then what an agent does with
// it: look, put right, ask, model, draw. The data are made up.
import { boot, ids } from '/lib/kit/index.js';
import { figure, line, rule } from '/lib/figure/index.js';
import { decompose, linear, parseTable, Random } from '/lib/frame/index.js';

const app = boot(), el = ids('rows', 'profile', 'query', 'model', 'figures'), DAY = 86400000;

/** Orders over two years: weekends busier, a slow rise, three cities; a few cells spoilt. */
function orders(n) {
    const r = new Random(12), from = Date.UTC(2023, 0, 1), cities = ['Oslo', 'Bergen', 'Bodø'], out = ['order,day,city,qty,price,discount'];
    for (let i = 0; i < n; i++) {
        let d = Math.floor(730 * Math.sqrt(r.uniform() * 0.8 + 0.2 * r.uniform()));
        const week = new Date(from + d * DAY).getUTCDay();
        if (week > 0 && week < 5 && r.uniform() < 0.35) d += 6 - week;
        const c = r.int(3), discount = r.int(4) * 5, qty = 1 + Math.floor(-Math.log(1 - r.uniform()) * (1.5 + discount * 0.08)), price = 80 + 25 * c + 12 * r.normal() - discount;
        const city = i % 997 === 5 ? cities[c].toLowerCase() : cities[c], day = i % 5003 === 9 ? '1970-01-01' : new Date(from + d * DAY).toISOString().slice(0, 10);
        out.push(`${i + 1},${day},${city},${i % 1999 === 3 ? -99 : qty},${i % 301 === 7 ? '' : price.toFixed(2)},${discount}%`);
    }
    return out.join('\n');
}

function run() {
    const text = orders(Number(el.rows.value)), t0 = performance.now(), raw = parseTable(text, { format: 'csv' }), t1 = performance.now();
    el.profile.textContent = raw.profile().text;

    const t2 = performance.now(), sales = raw.filter('qty > 0', 'day > "2000-01-01"').dropMissing('price').derive({ city: 'upper(substr(city, 0, 1)) + substr(city, 1)', sales: 'qty * price' });
    const daily = sales.resample({ time: 'day', every: '1d', agg: { sales: 'sum(sales)', orders: 'count()' }, fill: 0 }).window({ week: 'rolling_mean(sales, 7)' }, { order: 'day' });
    const byCity = sales.groupBy('city').agg({ orders: 'count()', sales: 'sum(sales)', median: 'median(sales)' }).sort('sales desc'), answer = byCity.text(), days = daily.rowCount, t3 = performance.now();
    el.query.textContent = `${byCity.explain()}\n\n${answer}`;
    el.model.textContent = linear(sales.sample({ n: 5000, seed: 2 }), 'qty ~ discount + city').text;

    const parts = decompose(daily.column('sales'), { period: 7 }), week = daily.derive({ trend: parts.trend });
    el.figures.replaceChildren();
    const add = (data, spec) => figure(data, { width: 620, height: 320, theme: 'dark', ...spec }).mount(el.figures, { fit: true });
    add(week, { x: 'day', y: 'week', marks: [line(), line({ y: 'trend', color: '#e8a33d' }), rule({ y: 0 })], title: 'Sales a day', subtitle: 'mean of the week before, and the trend with the week taken out' });
    add(byCity, { x: 'city', y: 'sales', mark: 'bar', title: 'Sales by city' });
    app.status.ok(`${raw.rowCount} rows: read in ${(t1 - t0).toFixed(0)} ms, asked in ${(t3 - t2).toFixed(0)} ms (${days} days)`);
}
el.rows.addEventListener('change', run);
run();
