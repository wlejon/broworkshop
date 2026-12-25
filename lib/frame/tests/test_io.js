// Reading and writing: what type detection makes of awkward files, every format
// there and back, and bro.table's own writers and readers as a second opinion.
import { check, eq, near, throws, test, done } from '/lib/kit/test.js';
import { formatTable, frame, fromSQLite, parseTable, Random, readBytes, readTable, scan, toBroTable, writeTable } from '/lib/frame/index.js';

const fs = require('fs'), dir = 'tests/out/frame';
fs.mkdirSync(dir, { recursive: true });
const csv = (text, o) => parseTable(text, { format: 'csv', ...o });
const types = (t) => t.schema.map((c) => c.type);

test('CSV: types and why', () => {
    const t = csv('id,name,price,when,zip,ok\n1,"Smith, J",2.5,2024-01-05,01234,yes\n2,"say ""hi""",NA,2024-02-29,98765,no\n3,,1e3,,00501,yes\n');
    eq(types(t), ['i32', 'string', 'f64', 'date', 'string', 'bool']);
    eq(t.column('name').toArray(), ['Smith, J', 'say "hi"', null]);
    eq(t.column('price').toArray(), [2.5, null, 1000]);
    eq(t.column('zip').toArray(), ['01234', '98765', '00501']);
    eq(t.column('ok').toArray(), [true, false, true]);
    check(/zeros in front/.test(t.notes.types.zip.why), t.notes.types.zip.why);
    check(t.notes.header === true, 'a header');
});
test('CSV: a few odd cells keep a column text, and it says which', () => {
    const t = csv('x\n1\n2\nn/a?\n4\n5\n');
    eq(types(t), ['string']);
    check(/"n\/a\?" \(row 2\)/.test(t.notes.types.x.why), t.notes.types.x.why);
    eq(csv('x\n1\n2\nn/a?\n4\n5\n', { types: { x: 'number' } }).column('x').toArray(), [1, 2, null, 4, 5]);
});
test('CSV: delimiters, decimal commas, currency, percent', () => {
    const t = csv('a;b\n1,5;x\n2,25;y\n');
    eq(t.notes.delimiter, ';'); eq(t.column('a').toArray(), [1.5, 2.25]);
    const u = csv('p,q\n"$1,200.50",45%\n($3.00),5%\n');
    eq(u.column('p').toArray(), [1200.5, -3]); eq(u.column('q').toArray(), [0.45, 0.05]);
    eq(types(parseTable('a\tb\n1\t2\n', { format: 'tsv' })), ['i32', 'i32']);
});
test('CSV: as a shop\'s till or a bank writes it, with a title, empty rows, a sum and decimal commas', () => {
    const file = 'Umsatz Hofladen;;;\nZeitraum: 01.10.2026 - 14.10.2026;;;\n;;;\nDatum;Artikel;Menge;Betrag\n01.10.2026;Eier;12;30,00\n;;;\n03.10.2026;Kartoffeln;1.200;2.520,00\n14.10.2026;Eier;18;6,30\n;;;\nSumme;;1.230;2.556,30\n', t = csv(file);
    eq(t.names, ['Datum', 'Artikel', 'Menge', 'Betrag']); eq(types(t), ['date', 'string', 'i32', 'f64']); eq(t.column('Menge').toArray(), [12, 1200, 18]); eq(t.column('Betrag').toArray(), [30, 2520, 6.3]);
    eq(t.notes.above, ['Umsatz Hofladen', 'Zeitraum: 01.10.2026 - 14.10.2026']); check(t.notes.warnings.some((w) => /"Summe", is the sum/.test(w)), t.notes.warnings.join('; ')); eq(csv(file, { total: true }).rowCount, 4);
    eq(csv('a,b\nHonig ,1\n Honig,2\n"Honig ",3\n').column('a').toArray(), ['Honig', 'Honig', 'Honig ']);
    // A last row that is no sum stays, and is told of.
    const u = csv('item,n\na,1\nb,2\nc,3\nTotal,9\n'); eq(u.rowCount, 4); check(/counted twice/.test(u.notes.warnings.join()), u.notes.warnings.join('; '));
    // What only looks like a title: names of which some are lacking, and a short first line of data.
    eq(csv('x,,,\n1,2,3,4\n5,6,7,8\n').names[0], 'x'); eq(csv('a,b\n1,2\n3,1.200\n').column('b').toArray(), [2, 1.2]);
});
test('CSV: which number is the day', () => {
    eq(csv('d\n25/12/2023\n01/02/2024\n').column('d').toArray()[1].toISOString().slice(0, 10), '2024-02-01');
    const t = csv('d\n03/04/2024\n01/02/2024\n');
    check(/dayFirst/.test(t.notes.types.d.why), t.notes.types.d.why);
    check(t.notes.warnings.length === 1, 'a warning');
    eq(csv('d\n03/04/2024\n01/02/2024\n', { dayFirst: true }).column('d').toArray()[0].toISOString().slice(0, 10), '2024-04-03');
});
test('CSV: long numbers, no header, uneven rows, line ends, UTF-16', () => {
    const t = csv('id\n12345678901234567890\n12345678901234567891\n');
    eq(t.column('id').toArray(), ['12345678901234567890', '12345678901234567891']);
    const u = csv('1,2\r\n3,4\r\n');
    eq([u.notes.header, u.rowCount], [false, 2]);
    const w = csv('a,b\n1,2\n3\n4,5,6\n');
    eq(w.column('b').toArray(), [2, null, 5]); check(/2 rows/.test(w.notes.problems[0]), w.notes.problems[0]);
    const s = '\ufeffa,b\n1,æ\n', b = new Uint8Array(s.length * 2);
    for (let i = 0; i < s.length; i++) { b[2 * i] = s.charCodeAt(i) & 255; b[2 * i + 1] = s.charCodeAt(i) >> 8; }
    eq(csv(b).row(0), { a: 1, b: 'æ' });
});

const n = 5000, r = new Random(5);
const table = () => frame({
    i: Array.from({ length: n }, (_, k) => (k % 7 ? k - 2500 : null)), x: Float64Array.from({ length: n }, () => (r.uniform() < 0.1 ? NaN : r.normal() * 1e6)),
    s: Array.from({ length: n }, (_, k) => (k % 11 ? `tøy ${k % 300}` : null)), b: Array.from({ length: n }, (_, k) => (k % 5 ? k % 2 === 0 : null)),
    d: Array.from({ length: n }, (_, k) => (k % 13 ? new Date(Date.UTC(1960, 0, 1 + k)) : null)), t: Array.from({ length: n }, (_, k) => new Date(1.7e12 + k * 1234)),
    whole: Int32Array.from({ length: n }, (_, k) => k), one: Array.from({ length: n }, () => 'same'),
});
const same = (a, b) => { eq(b.schema, a.schema); for (const { name } of a.schema) eq(b.column(name).toArray(), a.column(name).toArray(), name); };

test('every format there and back', () => {
    const t = table();
    for (const [format, o] of [['csv', {}], ['tsv', {}], ['jsonl', {}], ['json', {}], ['arrow', {}], ['arrow', { stream: true }], ['parquet', {}], ['parquet', { compress: 'gzip', rowGroup: 700 }], ['parquet', { compress: 'none' }]]) {
        const back = parseTable(formatTable(t, format, o), { format });
        try { same(t, back); } catch (e) { throw new Error(`${format} ${JSON.stringify(o)}: ${e.message.slice(0, 300)}`); }
        if (format === 'arrow' || format === 'parquet') check(back.column('d').day && !back.column('t').day, 'days stay days');
    }
    same(t.head(0).table(), parseTable(formatTable(t.head(0), 'arrow'), {}));
    eq(parseTable(formatTable(t.head(0), 'parquet'), {}).rowCount, 0);
    eq(csv(formatTable({ a: [1, null, 3] }, 'csv')).column('a').toArray(), [1, null, 3], 'one column, one cell missing');
});
test('files, and scan() reading only what is asked', () => {
    const t = table();
    for (const end of ['csv', 'csv.gz', 'parquet', 'arrow', 'jsonl']) { const p = `${dir}/t.${end}`; writeTable(t, p); eq(readTable(p).rowCount, n, end); }
    const q = scan(`${dir}/t.parquet`).filter('i > 0').agg({ m: 'mean(i)', n: 'count()' });
    check(/columns i\b/.test(q.explain()), q.explain());
    const want = t.filter('i > 0').agg({ m: 'mean(i)', n: 'count()' });
    eq(q.rows(), want.rows());
    eq(scan(`${dir}/t.csv`).filter('i > 0').agg({ m: 'mean(i)', n: 'count()' }).rows(), want.rows());
});
test('bro.table reads and writes the same Arrow and Parquet', () => {
    const plain = frame({ a: Int32Array.of(1, 2, 3), x: Float64Array.of(1.5, -2, 3e10), s: ['p', 'q', 'p'] }), theirs = bro.table.create([['a', 'i32'], ['x', 'f64'], ['s', 'dict']]);
    theirs.insertMany({ a: Int32Array.of(1, 2, 3), x: Float64Array.of(1.5, -2, 3e10), s: ['p', 'q', 'p'] });
    const rows = (t) => t.select('a', 'x', 's').rows();
    eq(rows(parseTable(theirs.toArrowIpc(), { format: 'arrow' })), plain.rows());
    eq(rows(parseTable(theirs.toParquetBytes({ compress: false }), { format: 'parquet' })), plain.rows());
    eq(rows(parseTable(theirs.toParquetBytes({ compress: true }), { format: 'parquet' })), plain.rows());
    eq(rows(frame(bro.table.fromArrowIpc(formatTable(plain, 'arrow', { stream: true })))), plain.rows());
    eq(rows(frame(toBroTable(plain))), plain.rows());
});
test('a bro.table there and back keeps types, days and what is missing', () => {
    const t = table(), b = toBroTable(t);
    same(t, frame(b)); eq(b.schema.map((c) => c.type).slice(4, 6), ['date', 'timestamp']); check(frame(b.snapshot()).column('d').day, 'of a snapshot too');
    eq(toBroTable(t.head(0)).schema.length, t.names.length);
    const own = bro.table.create({ u: 'u32', l: 'i64', q: 'bool', s: 'string' });
    own.insertMany([{ u: 4000000000, l: 5n, q: true, s: 'a' }, { u: null, l: null, q: null, s: null }]);
    eq(frame(own).rows(), [{ u: 4000000000, l: 5, q: true, s: 'a' }, { u: null, l: null, q: null, s: null }]);
});
test('the bytes of a Parquet column', () => {
    const words = ['abc', null, 'tøy', 'abc', ''], b = formatTable({ s: words, v: [1, 2, 3, 4, 5] }, 'parquet'), text = new TextDecoder();
    fs.writeFileSync(`${dir}/bytes.parquet`, b);
    for (const from of [b, `${dir}/bytes.parquet`]) { const cells = readBytes(from, 's'); eq(cells.map((x) => x && text.decode(x)), words); check(cells[0] instanceof Uint8Array && cells[2].length === 4, 'as bytes'); }
    throws(() => readBytes(b, 'v'), /numbers, not bytes/); throws(() => readBytes(b, 'w'), /no column "w"/);
});
test('JSON: nested, wrapped, by column, damaged lines', () => {
    const t = parseTable('{"id":1,"at":{"x":1.5},"tags":["a"]}\n{"id":2,"at":{"x":2}}\nnot json\n', { format: 'jsonl' });
    eq(t.schema.map((c) => c.name), ['id', 'at.x', 'tags']); eq(t.rowCount, 2); check(/line 3/.test(t.notes.problems[0]), t.notes.problems[0]);
    eq(parseTable('{"ok":true,"data":[{"d":"2024-01-02"}]}', { format: 'json' }).schema, [{ name: 'd', type: 'date' }]);
    eq(parseTable('{"a":[1,2],"b":["x","y"]}', { format: 'json' }).rowCount, 2);
    throws(() => parseTable('[1, 2', { format: 'json' }), /cannot be read/);
});
test('SQLite', () => {
    const { DatabaseSync } = require('sqlite'), db = new DatabaseSync(':memory:');
    db.exec("CREATE TABLE t(a INTEGER, b TEXT); INSERT INTO t VALUES (1, 'x'), (2, NULL)");
    eq(fromSQLite(db, 'SELECT * FROM t WHERE a > ?', 0).rows(), [{ a: 1, b: 'x' }, { a: 2, b: null }]);
    db.close();
});
test('a large CSV, and how long it takes', () => {
    const m = 200000, lines = ['id,x,city'], cities = ['Oslo', 'Bergen', 'Bodo'];
    for (let i = 0; i < m; i++) lines.push(`${i},${(i * 0.37).toFixed(2)},${cities[i % 3]}`);
    const text = lines.join('\n'), t0 = performance.now(), t = csv(text), ms = performance.now() - t0;
    eq(types(t), ['i32', 'f64', 'string']); near(t.get(m - 1, 'x'), Number(((m - 1) * 0.37).toFixed(2)), 0);
    console.log(`  ${(text.length / 1e6).toFixed(1)} MB of CSV in ${ms.toFixed(0)} ms`);
});
done('frame/io');
