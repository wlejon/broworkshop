// How a large folder is read: the scanner, what of a folder is left out, and the index, which
// is saved while it grows, goes on where it was stopped, and is the same with Workers.
//
// Run: scripts/validate.sh lib-tests

import { check, done, eq, test } from '/lib/kit/test.js';
import { calls, modules, Sources } from '/lib/diagram/from-code/index.js';
import { parseCode } from '/lib/diagram/from-code/js.js';
import { scanJs, scanPython, scanRust } from '/lib/diagram/from-code/scan.js';
import { isIgnored, rulesOf } from '/lib/diagram/from-code/sources.js';
import { Index } from '/lib/diagram/from-code/store.js';

const fs = require('fs'), path = require('path');
// What goes wrong outside of a test, or never comes to an end, is said here: the run ends after 30 s.
let at = 'the beginning';
for (const t of ['error', 'unhandledrejection']) window.addEventListener(t, (e) => console.log(`  FAIL outside of a test, after ${at}: ${e.message || (e.reason && (e.reason.stack || e.reason.message)) || e.reason || t}`));
setTimeout(() => console.log(`  FAIL not done after 25 s: ${at}`), 25000);
const said = (toks) => toks.map((t) => t.t), kind = (toks, t) => (toks.find((q) => q.t === t) || {}).k;

// --- the scanner ---------------------------------------------------------------------------------------

test('JavaScript: templates, patterns and divisions, comments, places', () => {
    eq(said(scanJs('const a = `x${b}y` / 2;')), ['const', 'a', '=', '`x', '{', 'b', '}', 'y`', '/', '2', ';']);
    eq(said(scanJs('`a${`b${c}`}d`')), ['`a', '{', '`b', '{', 'c', '}', '`', '}', 'd`'], 'one in another');
    const r = scanJs('x = /a[/]b/g; y = a / b / c'); eq(said(r), ['x', '=', '/a[/]b/g', ';', 'y', '=', 'a', '/', 'b', '/', 'c']); eq(kind(r, '/a[/]b/g'), 'regexp');
    const [b] = scanJs('/* a\n */ b // c'); eq([b.t, b.line, b.col, b.nl], ['b', 1, 4, true]);
    eq(said(scanJs('a?.b ?? c ??= d => 0x1f + 1.5e3 ... e')), ['a', '?.', 'b', '??', 'c', '??=', 'd', '=>', '0x1f', '+', '1.5e3', '...', 'e']);
    const k = scanJs('get(of); a.class; class Box {}'); eq([kind(k, 'get'), k.find((t) => t.t === 'class').k, kind(k, 'Box')], ['word', 'property', 'type']);
});
test('JSX is told from less-than and from types', () => {
    eq(said(scanJs('return <Box a="1">{f(x)} it\'s</Box>;')), ['return', '<', 'Box', 'a', '=', '"1"', '>', '{', 'f', '(', 'x', ')', '}', '</Box>', ';']);
    eq(said(scanJs('a < b; c > d')), ['a', '<', 'b', ';', 'c', '>', 'd']); eq(said(scanJs('const f = <T,>(x: T) => x;', { ts: true })), ['const', 'f', '=', '<', 'T', ',', '>', '(', 'x', ':', 'T', ')', '=>', 'x', ';']);
});
test('Python and Rust: strings of many kinds, lifetimes, attributes', () => {
    eq(said(scanPython('f"a{b:>3}c" + x')), ['f"a', '{', 'b', '}', 'c"', '+', 'x']); const d = scanPython('"""a\nb"""\nx  # no'); eq(said(d), ['"""a\nb"""', 'x']); eq(d[1].line, 2);
    eq(said(scanPython("a = r'\\d' if b else 'c'")), ['a', '=', "r'\\d'", 'if', 'b', 'else', "'c'"]);
    eq(said(scanRust(`fn a<'b>(s: &'b str) { r#"x"y"#; 'c' }`)), ['fn', 'a', '<', '>', '(', 's', ':', '&', 'str', ')', '{', 'r#"x"y"#', ';', "'c'", '}']); eq(said(scanRust('#[x(")]")] fn /* a /* b */ c */ d')), ['fn', 'd']);
});
test('text that is broken off ends the scan', () => { for (const t of ['`a${', '"a', '/* a', '<A b="', '<A>{', 'a = /b', '}}', '`${`']) { scanJs(t); parseCode(t, 'x.js'); } for (const t of ['f"{a', '"""a', "f'''{", 'f"{(', '\\']) scanPython(t); for (const t of ['r#"a', "'", '#[a', '/* /*', 'b"']) scanRust(t); });

// --- folders ---------------------------------------------------------------------------------------------

test('the rules of a .gitignore', () => {
    const rules = rulesOf('# no\n*.log\n/gen\nout.d/\nsrc/**/made_*.js\n!keep.log\n'), out = (p, folder = false) => isIgnored(rules, p, p.split('/').pop(), folder);
    eq([out('a/x.log'), out('keep.log'), out('gen', true), out('a/gen', true), out('a/out.d', true), out('a/out.d'), out('src/a/b/made_1.js'), out('src/made_1.js'), out('made_1.js')], [true, false, true, false, true, false, true, true, false]);
    const under = rulesOf('/x.js\n', 'a/b/'); eq([isIgnored(under, 'a/b/x.js', 'x.js', false), isIgnored(under, 'a/b/c/x.js', 'x.js', false)], [true, false]);
});

/** A folder in the system's own for such, gone afterwards. */
async function within(files, fn) {
    at = `a folder of ${Object.keys(files).length} files: ${String(fn).replace(/\s+/g, ' ').slice(0, 90)}`;
    const root = path.join(require('os').tmpdir(), `bro-diagram-large-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`).replace(/\\/g, '/');
    try {
        for (const [p, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(`${root}/src/${p}`), { recursive: true }); fs.writeFileSync(`${root}/src/${p}`, t); }
        await fn(`${root}/src`, `${root}/kept`);
    } finally { try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* the system clears it */ } }
}

await test('what is built, ignored, minified or too large is left out and told of', () => within({
    '.gitignore': '*.out.js\n', 'a.js': "import './b.min.js';\nimport './big.js';\nimport './c.js';\n", 'c.js': 'export const c = 1;\n', 'b.min.js': 'x();', 'd.out.js': 'x();', 'generated/e.js': 'x();', 'big.js': `// ${'x'.repeat(1000100)}\n`,
}, (src) => {
    const s = Sources.folder(src); new Index(s, '').all();
    eq(s.paths, ['.gitignore', 'a.js', 'b.min.js', 'big.js', 'c.js']); eq(modules(s).facts.missing, [], 'what is not read is there all the same');
    eq(s.leftOut(), 'Left out: 1 folder of what is built, generated or brought in (generated); 1 file that git ignores; 1 minified file; 1 file over 1 MB.');
}));

// --- the index ---------------------------------------------------------------------------------------------

const MANY = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`m${i}.js`, `import { f${(i + 1) % 40} } from './m${(i + 1) % 40}.js';\n// ${'-'.repeat(400)}\nexport function f${i}() { return f${(i + 1) % 40}(); }\n`]));
const links = (s) => calls(s).facts.calls.map((l) => `${l.from} -> ${l.to}:${l.line}`).sort();

await test('one that is stopped has a head start, and half a line does no harm', () => within(MANY, (src, kept) => {
    const n = 40, open = () => new Index(Sources.folder(src), kept, { least: 0, slice: 1 }), steps = open().fill();
    for (let i = 0; i < 13; i++) steps.next();
    const b = open().all(); eq([b.known, b.fresh], [13, n - 13]);
    const [file] = fs.readdirSync(kept); fs.appendFileSync(`${kept}/${file}`, 'm1.js\t1\t2');
    fs.writeFileSync(`${src}/m3.js`, 'export function f3() {}\n');
    const c = open().all(); eq([c.known, c.fresh], [n - 1, 1]); const d = open().all(); eq([d.known, d.fresh, d.listed], [n, 0, true], 'from the short list alone');
    eq(d.src.packed.at, null, 'the index was not opened'); check(d.src.packed.get('m1.js').startsWith('m1.js\t') && d.src.packed.at, 'until it was asked');
    check(d.key && d.key === c.key && d.key !== b.key, 'its key is another when a file is');
}));
await test('a file whose line was spoilt is read itself', () => within(MANY, (src, kept) => {
    new Index(Sources.folder(src), kept, { least: 0 }).all();
    const [name] = fs.readdirSync(kept), file = `${kept}/${name}`; fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^(m5\.js\t.*)\]$/m, '$1'));
    const s = Sources.folder(src), i = new Index(s, kept, { least: 0 }).all(); eq(i.fresh, 0); eq(links(s).length, 40);
}));
await test('in Workers it is the same', () => within(MANY, async (src, kept) => {
    const read = async (dir, workers) => { const s = Sources.folder(src), i = new Index(s, dir, { least: 0, few: 0 }); let last = null; for await (const step of i.read({ workers })) last = step; eq([last.done, last.of], [40, 40]); eq(s.notes, []); return [i, s]; };
    const [a, s] = await read(kept, 2), here = Sources.folder(src); new Index(here, '').all();
    eq([a.fresh, a.known], [40, 0]); eq(links(s), links(here)); eq(s.kept.get('lines\nm1.js'), 3);
    const [b] = await read(kept, 2), c = new Index(Sources.folder(src), kept, { least: 0 }).all(); eq([b.fresh, b.known, c.fresh], [0, 40, 0], 'a time is the same however it is asked for'); eq(b.key, a.key);
    const [d] = await read('', 0); eq(d.fresh, 40, 'and without Workers');
}));

done('lib/diagram large folders');
