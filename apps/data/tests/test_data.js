// The parts of the app without its page: reading a program, opening files of each
// kind, what a step did, what may be wrong, remedies, and tables made again from
// their provenance.
//
// Run: bash scripts/validate.sh apps/data
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { frame, readTable, writeTable } from '/lib/frame/index.js';
import { formatTable } from '/lib/frame/index.js';
import { parquetSchema } from '/lib/frame/parquet.js';
import { findKeys, nearMisses, profileOf } from '/app/about.js';
import { boxOf, readCentres } from '/lib/frame/geoparquet.js';
import { hashFile, remake } from '/app/provenance.js';
import { columnsFor, figureOf, figureText, questionOf, questionText, remedyFor, statement, withRemedy } from '/app/remedies.js';
import { firstStep, STEPS } from '/app/forms.js';
import { SAMPLES, sampleFiles } from '/app/samples.js';
import { append, insertAfter, instrument, mask, nameFor, scan } from '/app/scan.js';
import { Data } from '/app/session.js';
import { openSource, packTable, unpackTable } from '/lib/frame/open.js';
import { mixedUnits, unitIn } from '/app/units.js';

const fs = require('fs'), path = require('path'), dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'bro-data-')).replace(/\\/g, '/');
const has = (list, kind, column) => list.find((f) => f.kind === kind && (column === undefined || f.column === column));
const need = (list, kind, column) => { const f = has(list, kind, column); check(f, `no "${kind}"${column ? ` of ${column}` : ''} in:\n${list.text || JSON.stringify(list)}`); return f; };
const given = (files, code) => new Data({ files: new Map(Object.entries(files)) }).run(code);

// --- the program as text ---
test('texts, comments and expressions of a program are blanked where they stand', () => {
    const code = "a('data.step(', `x${b(\"}\")}y`, /[/'\"]/.test(c)) // data.open(\n/* data.x */ d / e / f", m = mask(code).code;
    eq(m.length, code.length); check(!/data|x\$|y/.test(m), m); check(m.includes('b(') && m.includes('.test(c)') && m.includes('d / e / f'), m);
});
test('each call is found with its line, variable, note and what it is made from', () => {
    const p = scan("const a = data.open('a.csv');\n\n// Without\n// the tests\nconst b = data.step('Real', a, (t) => t.filter('x') // one\n    .agg({ a: 'sum(a)' }));\ndata.figure('F', b, { x: 'a' });\nconst c = data.step('C', b, (t) => t.agg({ a: 'count()' }));\n");
    eq(p.calls.map((c) => [c.kind, c.variable, c.line, c.note, c.deps]), [['open', 'a', 1, '', []], ['step', 'b', 5, 'Without the tests', [0]], ['figure', null, 7, '', [1]], ['step', 'c', 8, '', [1]]]);
    eq(instrument(p).split('\n').length, p.code.split('\n').length); check(instrument(p).includes("const b = data.at_(1).step('Real'"), instrument(p));
});
test('a call is done again when its text or what it uses changed, and else not', () => {
    const text = (x, y, k = '') => `const a = data.open('a.csv');${k}\nconst b = data.step('B', a, (t) => t.filter('v > ${x}'));\nconst c = data.step('C', a, (t) => t.filter('v > ${y}'));\nconst d = data.step('D', b, (t) => t.head(3));`;
    const keys = (s) => scan(s).calls.map((c) => c.key), one = keys(text(1, 2)), two = keys(text(5, 2));
    eq(one.map((k, i) => k === two[i]), [true, false, true, false]); eq(keys(text(1, 2, ' // said')), one);
    check(keys(`${text(1, 2)}\nconst limit = 3;`).every((k, i) => k !== one[i]), 'what stands outside may matter to all');
});
test('steps are put into the text, and what follows takes the new table', () => {
    const code = "const orders = data.open('o.csv'); // here\nconst b = data.step('B', orders, (t) => t.derive({ orders: 'x' }));\n", r = insertAfter(code, 0, "const o2 = data.step('Clean', orders, (t) => t);", ['orders', 'o2']);
    eq(r.code, "const orders = data.open('o.csv'); // here\nconst o2 = data.step('Clean', orders, (t) => t);\nconst b = data.step('B', o2, (t) => t.derive({ orders: 'x' }));\n"); eq(r.code.slice(r.at, r.at + 8), 'const o2');
    eq([nameFor('Paid orders, 2024'), nameFor('Paid', ['paid', 'paid2']), nameFor('Añadir más'), nameFor('2024'), nameFor('new')], ['paidOrders2024', 'paid3', 'anadirMas', 't2024', 'tNew']);
    check(insertAfter("const a = data.open('a.csv'),\n    b = 2;\nf(a);", 0, 'g();').code.includes('b = 2;\ng();\nf(a);'), 'not into the middle of a statement');
    eq(append('', 'a;'), 'a;\n'); eq(append('a;\n\n', 'b;'), 'a;\n\nb;\n');
});

// --- files ---
test('several files are one table that says where each row is from', () => {
    const files = new Map([['m/a-1.csv', 'k,v\n1,2\n2,3\n'], ['m/a-2.csv', 'k,v,w\n2,3,x\n3,4,y\n'], ['m/a-10.csv', 'k,v\n9,none\n']]), t = openSource('m/a-*.csv', {}, { files });
    eq(t.columnArray('file'), ['a-1.csv', 'a-1.csv', 'a-2.csv', 'a-2.csv', 'a-10.csv']); eq(t.notes.files.map((f) => f.rows), [2, 2, 1]);
    check(t.notes.warnings.some((w) => /^w is not in a-1\.csv, a-10\.csv/.test(w)), t.notes.warnings.join('; '));
    eq(openSource(['m/a-1.csv'], { file: false }, { files }).names, ['k', 'v']); throws(() => openSource('m/b*.csv', {}, { files, root: dir }), /no file is named/);
});
test('a workbook is read from the row its names are in', () => {
    const file = `${dir}/book.xlsx`;
    bro.sheet.from({ Sales: [['Sales of the year', null, null], [null, null, null], ['city', 'day', 'amount'], ['Oslo', new Date(Date.UTC(2025, 0, 2)), 12.5], ['Bergen', new Date(Date.UTC(2025, 0, 3)), 7], ['Total', null, 19.5]], Other: [['a'], [1]] }).save(file);
    const t = openSource(file); eq(t.names, ['city', 'day', 'amount']); eq(t.schema.map((c) => c.type), ['string', 'date', 'f64']); eq(t.rowCount, 2); eq(openSource(file, { total: true }).rowCount, 3);
    check(t.notes.warnings.some((w) => /row 3/.test(w)) && t.notes.warnings.some((w) => /"Other"/.test(w)) && t.notes.warnings.some((w) => /last row, "Total", is the sum/.test(w)), t.notes.warnings.join('; '));
    eq(openSource(file, { sheet: 'Other' }).columnArray('a')[0], 1);
});
test('JSON lines, Parquet and GeoJSON', () => {
    const t = frame({ id: [1, 2, 3], name: ['a', 'b', null] }); writeTable(t, `${dir}/t.parquet`); fs.writeFileSync(`${dir}/t.jsonl`, formatTable(t, 'jsonl'));
    for (const f of ['t.parquet', 't.jsonl']) { const r = openSource(f, {}, { root: dir }); eq(r.rows(), t.rows(), f); check(r.notes.files[0].size > 0 && r.notes.files[0].modified, 'its size and time'); }
    fs.writeFileSync(`${dir}/p.geojson`, JSON.stringify({ type: 'FeatureCollection', features: [[10, 60], [5, 61]].map((c, i) => ({ type: 'Feature', properties: { name: `p${i}`, day: `2025-01-0${i + 1}` }, geometry: { type: 'Point', coordinates: c } })) }));
    const g = openSource(`${dir}/p.geojson`); eq(g.names, ['name', 'day', 'shape', 'lon', 'lat']); near(g.get(0, 'lon'), 10, 1e-6); near(g.get(1, 'lat'), 61, 1e-6); eq(g.column('day').type, 'date'); eq(g.get(0, 'shape'), 'Point');
});
test('the shapes of a GeoParquet file are found in its bytes', () => {
    // A point at (2, 8) has only bytes that are letters too, so that it can be written as a text.
    const wkb = (x, y) => { const b = new Uint8Array(21), v = new DataView(b.buffer); b[0] = 1; v.setUint32(1, 1, true); v.setFloat64(5, x, true); v.setFloat64(13, y, true); return b; }, text = (b) => String.fromCharCode(...b), file = `${dir}/g.parquet`;
    writeTable({ id: [1, 2, 3, 4], geometry: [text(wkb(2, 8)), null, text(wkb(8, 2)), text(wkb(2, 8))] }, file);
    const b = new Uint8Array(fs.readFileSync(file)), read = (o, n) => b.slice(o, o + n), at = readCentres(read, { ...parquetSchema(read, b.length), column: 'geometry' });
    eq([at.x.get(0), at.y.get(0), at.x.get(1), at.x.get(2), at.y.get(3)], [2, 8, null, 8, 8]); eq(at.type.toArray(), ['Point', null, 'Point', 'Point']);
    const line = new Uint8Array(41), v = new DataView(line.buffer), box = []; line[0] = 1; v.setUint32(1, 2, true); v.setUint32(5, 2, true); [1, 2, -3, 5].forEach((q, i) => v.setFloat64(9 + 8 * i, q, true)); eq(boxOf(v, 0, box), 2); eq(box, [-3, 2, 1, 5]);
});
test('a table goes to a worker and back', () => { const t = openSource('shop/orders.csv', {}, { files: sampleFiles() }), p = packTable(t), { transfer, ...rest } = p, r = unpackTable(rest); eq(r.rows(5), t.rows(5)); eq(r.notes.files[0].path, 'shop/orders.csv'); check(transfer.length === t.names.length, 'a buffer for each column'); });

// --- steps ---
const ORDERS = { 'o.csv': `id,city,amount\n${Array.from({ length: 40 }, (_, i) => `${i + 1},${i % 4 ? 'Oslo' : 'Bergen'},${i % 10 ? 10 + i : ''}`).join('\n')}\n`, 'c.csv': 'city,people\nOslo,700\nBergen,280\nOslo,1\n' };
test('a step says what it did', () => {
    const d = given(ORDERS, "const o = data.open('o.csv');\nconst a = data.step('Oslo', o, (t) => t.filter('city == \"Oslo\"').derive({ half: 'amount / 2' }).rename({ id: 'order' }));\nconst b = data.step('Filled', o, (t) => t.fillMissing({ amount: 0 }));\nconst c = data.step('By city', o, (t) => t.groupBy('city').agg({ n: 'count()' }));");
    eq(d.error, null); const [, a, b, c] = d.items; eq(a.effect.rows, [40, 30]); eq(a.effect.added.includes('half'), true); check(/30 of 40 rows left \(75%\)/.test(a.effect.text), a.effect.text); check(a.effect.shifts.some((s) => s.column === 'city'), 'the shares of the cities moved');
    eq(b.effect.missing, [{ column: 'amount', before: 4, after: 0 }]); check(/40 rows became 2/.test(c.effect.text), c.effect.text); eq(c.inputs.map((i) => i.name), ['o']);
});
test('only what changed is done again', () => {
    const d = given(ORDERS, "const o = data.open('o.csv');\nconst a = data.step('A', o, (t) => t.head(9));\nconst b = data.step('B', o, (t) => t.head(3));"), [o, a, b] = d.items.map((i) => i.table);
    d.run(d.code.replace('head(3)', 'head(4)')); eq(d.items.map((i) => i.table === { o, A: a, B: b }[i.name]), [true, true, false]); eq(d.items[2].table.rowCount, 4);
    d.files.set('o.csv', `${ORDERS['o.csv']}41,Oslo,5\n`); d.run(); eq(d.items[0].table.rowCount, 41); check(d.items[1].table !== a, 'a changed file goes on into the steps');
});
test('in a loop one call makes a table each time', () => { const d = given(ORDERS, "const o = data.open('o.csv');\nfor (const c of ['Oslo', 'Bergen']) data.step(c, o, (t) => t.filter(`city == \"${c}\"`));"); eq(d.error, null); eq(d.items.map((i) => i.table.rowCount), [40, 30, 10]); d.run(); eq(d.items.map((i) => i.table.rowCount), [40, 30, 10]); });
test('a fault is told with its line, and what came before it stays', () => {
    const d = given(ORDERS, "const o = data.open('o.csv');\n\nconst a = data.step('A', o, (t) => t.filter('citty == 1'));"); eq(d.items.length, 1); eq(d.error.line, 3); check(/the step "A": no column "citty"; is it "city"/.test(d.error.message), d.error.message); check(/^STOPPED at line 3/.test(d.describe()), d.describe());
    const e = (code) => given(ORDERS, `const o = data.open('o.csv');\n${code}`).error.message; check(/gives nothing back/.test(e("data.step('A', o, (t) => { t.head(1); });")), 'nothing'); check(/needs an \.agg/.test(e("data.step('A', o, (t) => t.groupBy('city'));")), 'groupBy'); check(/named "o" already/.test(e("data.step('o', o, (t) => t);")), 'a name twice'); check(given({}, 'const = 3;').error.message.length > 3, 'no program');
});
test('a program may call its variables as marks are called', () => { eq(given(ORDERS, "const line = data.open('o.csv'), bar = 1, area = data.step('A', line, (t) => t.head(bar));").error, null); });

// --- what may be wrong ---
test('joins that lose or multiply rows are named', () => {
    const d = given({ ...ORDERS, 'k.csv': `key,v\n${Array.from({ length: 20 }, (_, i) => `a${i},${i}`).join('\n')}`, 'l.csv': `key,w\n${Array.from({ length: 40 }, (_, i) => `${i % 2 ? 'A' : ' a'}${i % 20},${i}`).join('\n')}` }, "const o = data.open('o.csv'), c = data.open('c.csv');\nconst j = data.step('J', o, c, (t, c) => t.join(c, { on: 'city' }));\nconst k = data.open('k.csv'); const l = data.open('l.csv');\nconst m = data.step('M', l, k, (t, u) => t.join(u, { on: 'key', how: 'left' }));");
    eq(d.error, null); const f = need(d.check('J'), 'many to many'); eq(f.level, 'high');
    const r = need(d.check('J'), 'rows multiplied'); check(/40 rows became 70/.test(r.message) && /sum of amount is now/.test(r.message), r.message);
    need(d.check('M'), 'unmatched'); const w = need(d.check('M'), 'keys written differently'); check(/"A1" is "a1" there/.test(w.message) || /is "a\d+" there/.test(w.message), w.message);
});
test('units that are mixed are named, however they were mixed', () => {
    const n = 60, by = frame({ site: Array.from({ length: n }, (_, i) => 'ABC'[i % 3]), weight: Array.from({ length: n }, (_, i) => (i % 3 === 2 ? 1000 : 1) * (2 + (i % 7) / 10)) }), g = need(mixedUnits(by), 'units', 'weight'); eq([g.more.by, g.more.value, g.more.factor], ['site', 'C', 0.001]);
    const clump = frame({ w: Array.from({ length: n }, (_, i) => (i % 10 ? 1 : 1000) * (70 + (i % 7))) }), c = need(mixedUnits(clump), 'units', 'w'); eq([c.more.how, c.more.few, c.more.factor], ['clumps', 'high', 0.001]);
    const text = frame({ pot: Array.from({ length: n }, (_, i) => (i % 3 ? `${10 + i} cm` : `${4 + i} in`)) }), t = need(mixedUnits(text), 'units', 'pot'); eq(t.level, 'high'); check(/40 in cm, 20 in in/.test(t.message), t.message);
    const money = frame({ price: Array.from({ length: n }, (_, i) => 5 + (i % 9)), currency: Array.from({ length: n }, (_, i) => (i % 4 ? 'EUR' : 'SEK')) }); need(mixedUnits(money), 'units', 'price');
    eq([unitIn('12.5 kg'), unitIn('$4'), unitIn('7'), unitIn('EUR 9'), unitIn('hello'), unitIn('ABC12')], ['kg', '$', '', 'EUR', null, null]);
    // Things that only differ much are not taken for units.
    const wide = frame({ kind: Array.from({ length: n }, (_, i) => 'ab'[i % 2]), v: Array.from({ length: n }, (_, i) => Math.exp((i * 7919) % 11)) }); eq(mixedUnits(wide), []);
    const d = given({}, 'const m = data.open(' + JSON.stringify(money.rows()) + ", { name: 'm' });\nconst s = data.step('S', m, (t) => t.agg({ all: 'sum(price)' }));\nconst r = data.step('R', m, (t) => t.groupBy('currency').agg({ all: 'sum(price)' }));"); eq(d.error, null); need(d.check('S'), 'units summed', 'price'); check(!has(d.check('R'), 'units summed'), 'each currency by itself is right');
});
test('keys between tables are found, and written ones that are nearly alike', () => {
    const files = sampleFiles(), items = ['orders', 'customers', 'products'].map((name) => ({ name, table: openSource(`shop/${name}.csv`, {}, { files }) })), k = findKeys(items), to = (a, b) => k.find((x) => x.from.name === a && x.to.name === b);
    eq([to('orders', 'customers').from.column, to('orders', 'products').from.column, to('orders', 'products').kind], ['customer_id', 'sku', 'many-to-one']); near(to('orders', 'products').share, 1, 1e-9); check(!to('customers', 'products'), 'nothing leads from customers to products');
    const m = nearMisses(items[0].table.column('customer_id'), items[1].table.column('customer_id')); check(m.found > 10 && m.pairs.every(([a, b]) => a.toUpperCase() === b), JSON.stringify(m.pairs[0]));
});
test('findings can be accepted, with a reason', () => {
    const d = given({ 'a.csv': `id,v\n${Array.from({ length: 30 }, (_, i) => `${i + 1},${i === 5 ? 9000 : 10 + (i % 5)}`).join('\n')}` }, "const a = data.open('a.csv');"); need(d.check(), 'outliers', 'v'); eq(d.check().ok, false);
    d.add("data.accept('a.v', 'outliers', 'a wholesale order');"); eq([d.error, need(d.check(), 'outliers', 'v').level], [null, 'accepted']); d.add("data.accept('a.v', 'outliers');"); check(/say why/.test(d.error.message), d.error.message);
});

// --- the samples, and what is proposed for them ---
for (const s of SAMPLES) test(`${s.id}: runs, and each figure is drawn`, () => {
    const d = new Data({ files: sampleFiles() }).run(s.code); eq(d.error, null); check(d.items.every((i) => i.table.rowCount > 0), 'no table is empty');
    for (const f of d.figures) check(f.fig, `${f.title}: ${f.answer && f.answer.sentence}`);
    for (const f of d.figures) eq(f.fig.check().filter((x) => x.severity === 'error').map((x) => x.what), [], f.title); check(d.describe().length > 200, 'described');
});
test('the shop\'s faults are found, and the steps leave none of them', () => {
    const d = new Data({ files: sampleFiles() }).run(SAMPLES[0].code), o = d.check('orders'), c = d.check('customers');
    need(o, 'duplicates'); need(o, 'sentinel', 'amount'); eq(need(o, 'units', 'weight').more.value, 'Tromsø'); need(c, 'spelling', 'city'); need(c, 'repeated key', 'customer_id');
    const full = d.table('Sales with customer and goods'), sales = d.table('Sales'); eq(full.rowCount, sales.rowCount); near(full.agg({ s: 'sum(amount)' }).get(0, 's'), d.table('By city').agg({ s: 'sum(sales)' }).get(0, 's'), 1e-6); check(new Set(d.table('Each customer once').columnArray('city')).size === 6, 'six cities');
    need(new Data({ files: sampleFiles() }).run(SAMPLES[1].code).check('readings'), 'files overlap');
});
test('every remedy that is proposed runs, and meets its finding', () => {
    let tried = 0;
    for (const s of SAMPLES) {
        const d = new Data({ files: sampleFiles() }).run(s.code);
        for (const i of d.items) for (const f of d.check(i.name)) {
            const r = remedyFor(f, i);
            if (!r) continue;
            const next = withRemedy(d.code, i, r, d.items.map((x) => x.name)), e = new Data({ files: sampleFiles() }).run(next.code); tried++;
            check(!e.error || !e.error.message.includes(`"${next.name}"`), `${r.label} of ${i.name}: ${e.error && e.error.message}`);
            if (['duplicates', 'sentinel', 'spelling', 'units', 'files overlap', 'repeated key', 'spaces'].includes(f.kind) && f.level === 'high') { e.add(`const zz = data.open(data.table(${JSON.stringify(next.name)}).rows(), { name: 'zz' });`); const again = has(e.check('zz'), f.kind, f.column); check(!again || again.message !== f.message, `${r.label} of ${i.name} left it: ${f.message}`); }
        }
    }
    check(tried >= 6, `${tried} remedies`);
});
test('each kind of step and figure can be begun from a table', () => {
    const begun = new Set();
    for (const s of SAMPLES) {
        const d = new Data({ files: sampleFiles() }).run(s.code), item = d.items[0];
        for (const v of STEPS) { let step = null; try { step = firstStep(v, item, d.items, d.keys); } catch { continue; } begun.add(v); const t = statement(scan(d.code), `new ${v}`, item.variable, step), e = new Data({ files: sampleFiles() }).run(append(d.code, t.text(t.variable))); eq(e.error, null, `${s.id} ${v}: ${step.body}`); }
        const names = item.table.names, sets = [...names.map((k) => [k]), ...names.slice(1).map((k, i) => [names[i], k])];
        for (const c of sets) { const f = figureOf(item, c); if (!f) continue; const e = new Data({ files: sampleFiles() }).run(append(d.code, figureText(f, item.variable))); eq(e.error, null, `${s.id} ${c}: ${figureText(f, item.variable)}`); }
    }
    // A new column has no formula to begin with.
    eq(STEPS.filter((v) => !begun.has(v)), ['Add a column']);
});

// --- questions ---
test('questions are answered in a sentence, once for a table, and refused with a reason', () => {
    const rows = `g,v,w,k\n${Array.from({ length: 60 }, (_, i) => `${i % 2 ? 'new' : 'old'},${(i % 2 ? 14 : 10) + (i % 7) / 3},${i % 5},${i % 3 ? 'yes' : 'no'}`).join('\n')}\n`;
    const d = given({ 'a.csv': rows }, "const a = data.open('a.csv');\ndata.compare('Does v differ?', a, 'v ~ g');\ndata.related('With v', a, 'v');\ndata.model('v by w', a, 'v ~ w + g');\ndata.compare('One group', a, 'v ~ \"x\"');\ndata.note('done');"); eq(d.error, null);
    const [one, two, three, four] = d.figures; check(/^v is 4\.\d+ higher for new than for old/.test(one.answer.sentence), one.answer.sentence); check(one.fig && one.of.name === 'a', 'its figure and table'); check(/^With v goes most of all g/.test(two.answer.sentence), two.answer.sentence); eq(three.answer.kind, 'regression');
    check(four.fig === null && /^Not answered: .*1 group/.test(four.answer.sentence), four.answer.sentence); check(d.describe().includes(one.answer.sentence), d.describe());
    const was = one.answer; d.add('// more'); check(d.figures[0].answer === was, 'not worked out again'); d.add("data.compare('x', a, 'vv ~ g');"); check(/no column "vv"/.test(d.error.message), d.error.message);
});
test('the chosen columns make a question', () => {
    const d = new Data({ files: sampleFiles() }).run(SAMPLES[0].code), item = d.item('orders'), q = (kind, ...k) => { const r = questionOf(kind, item, k); return r.why ? null : questionText(r, 'orders'); };
    eq(q('compare', 'storehouse', 'amount'), "data.compare('amount by storehouse', orders, 'amount ~ storehouse');"); eq(q('compare', 'status', 'storehouse'), "data.compare('status by storehouse', orders, 'status ~ storehouse');"); eq(q('compare', 'amount', 'weight'), "data.model('amount by weight', orders, 'amount ~ weight');");
    eq(q('related', 'amount'), "data.related('What goes with amount', orders, 'amount');"); eq([q('compare', 'amount'), q('compare', 'amount', 'day')], [null, null]);
    for (const text of [q('compare', 'storehouse', 'amount'), q('compare', 'status', 'storehouse'), q('related', 'amount'), q('together')]) { d.run(append(SAMPLES[0].code, text)); eq(d.error, null, text); const f = d.figures[d.figures.length - 1]; check(f.fig, `${text}: ${f.answer.sentence}`); }
});

test('a short table has its numbers offered, and a summary is drawn as bars of its figure', () => {
    const d = given({ 'v.csv': 'no,site,visitors,takings\n1,North,120,10.5\n2,Old,45,3\n3,North,98,9\n4,Old,143,15\n' }, "const v = data.open('v.csv');\nconst s = data.step('Sums', v, (t) => t.groupBy('site').agg({ rows: 'count()', takings: 'sum(takings)' }));"); eq(d.error, null);
    eq(columnsFor(d.item('v').table).numbers, ['visitors', 'takings']); const f = figureOf(d.item('Sums'), ['site']); eq(f.title, 'takings by site'); check(/mark: 'bar'/.test(f.spec) && f.prepare === '', f.spec);
    eq(figureOf(d.item('v'), ['site']).title, 'Rows of each site');
});

// --- where a table is from ---
test('an exported table is made again from its provenance', () => {
    fs.writeFileSync(`${dir}/o.csv`, ORDERS['o.csv']);
    const d = new Data({ root: dir }).run("const o = data.open('o.csv');\n// Bergen is left to others\nconst a = data.step('Oslo', o, (t) => t.filter('city == \"Oslo\"').derive({ day: (r, i) => new Date(Date.UTC(2025, 0, 1 + i)) }));\nconst b = data.step('Not this', o, (t) => t.head(1));"); eq(d.error, null);
    const r = d.export('Oslo', `${dir}/oslo.parquet`), p = JSON.parse(fs.readFileSync(r.beside, 'utf8'));
    eq([p.result.rows, p.steps.map((s) => s.name), p.steps[0].note, p.sources[0].files[0].sha256], [30, ['Oslo'], 'Bergen is left to others', hashFile(`${dir}/o.csv`)]); eq(readTable(`${dir}/oslo.parquet`).rowCount, 30); eq(p.result.sha256, hashFile(`${dir}/oslo.parquet`));
    eq(remake(new Data(), r.beside).same, true); fs.writeFileSync(`${dir}/o.csv`, ORDERS['o.csv'].replace('Oslo,11', 'Oslo,12')); const again = remake(new Data(), r.beside); eq([again.same, again.sources[0].state], [false, 'changed'], again.text);
});
test('a workbook has the story on its second sheet, and texts stay texts', () => {
    const d = new Data({ files: new Map([['f.csv', 'name,v\n=1+1,3\nb,4\n']]) }).run("const f = data.open('f.csv');"); d.export('f', `${dir}/f.xlsx`, { beside: false });
    const b = bro.sheet.open(`${dir}/f.xlsx`); eq(b.sheets.map((s) => s.name), ['Data', 'How it was made']); eq(b.sheet('Data').rows(), [['name', 'v'], ['=1+1', 3], ['b', 4]]); check(b.sheet(1).rows().some((r) => r[0] === 'source'), 'its source'); check(!fs.existsSync(`${dir}/f.xlsx.provenance.json`), 'nothing beside it');
});
test('a long table is profiled by a sample, and says so', () => { const n = 1200000, t = frame({ v: Float64Array.from({ length: n }, (_, i) => i % 1000) }), p = profileOf(t); eq([p.sampled, p.rows], [1000000, 1000000]); });

fs.rmSync(dir, { recursive: true, force: true });
done('data');
