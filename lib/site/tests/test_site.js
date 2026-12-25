// Sites from Markdown and data: the parts by themselves, a whole site, the disk and the server.
import { check, eq, test, throws, done } from '/lib/kit/test.js';
import { columnsFor, compare, contrast, design, frontMatter, h, hero, listing, LOOKS, markdown, mend, questions, readFolder, readSite, serve, site, slug, writeSite } from '/lib/site/index.js';
import { linksOf, mapLinks, resolve, tagsOf } from '/lib/site/html.js';
import { atRest, partsOf, prune, takeSide } from '/lib/site/sheet.js';
import { searchIndex } from '/lib/site/client.js';
import { fileAt } from '/lib/site/judge/frame.js';
import { difference } from '/lib/site/compare.js';
import { bakery } from '/lib/site/examples/bakery.js';
import { manual } from '/lib/site/examples/manual.js';
import { personal } from '/lib/site/examples/personal.js';

const fs = require('fs'), path = require('path'), root = path.join(require('os').tmpdir(), `bro-site-test-${Date.now()}`);
const small = (more = {}) => site({ name: 'Corner', url: 'https://corner.example', description: 'A corner.', pages: { '/': { title: 'Home', markdown: 'Hello, [about](/about/).' }, '/about/': { title: 'About', markdown: 'We are here.' } }, ...more });

test('markup', () => {
    eq(String(h`<p title="${'a"b'}">${'<i>'}${[h`<b>${1}</b>`, null, false]}</p>`), '<p title="a&quot;b">&lt;i&gt;<b>1</b></p>');
    eq(slug('Cr\u00e8me br\u00fbl\u00e9e, at last'), 'creme-brulee-at-last');
    const html = '<!-- <a href="/no"> --><a href="/x?a=1&amp;b=2">x</a><img src=a.png srcset="/a.png 1x, /b.png 2x"><script>"<a href=/no>"</script>';
    eq(linksOf(html).map((l) => l.url), ['/x?a=1&b=2', 'a.png', '/a.png', '/b.png']);
    eq(mapLinks('<p>a</p><a  href="/x">x</a>', (u) => `/y${u}`), '<p>a</p><a href="/y/x">x</a>');
    eq(tagsOf('<title>a <b> c</title>').map((t) => [t.name, t.text]), [['title', 'a <b> c']]);
    eq([resolve('../b/#c', '/a/x/'), resolve('https://o.example/q/', '/', 'https://o.example'), resolve('mailto:a@b.c', '/'), resolve('#k', '/a/')], [{ path: '/a/b/', hash: 'c' }, { path: '/q/', hash: '' }, null, { path: '/a/', hash: 'k' }]);
});

test('what a search engine is told of a page without a description', () => {
    const told = (b, file) => b.files.get(file).match(/<meta name="description" content="([^"]*)"/)?.[1];
    const long = 'a word '.repeat(40), b = small({ pages: { '/': { title: 'Home', markdown: 'Hello.', description: 'Its own.' }, '/a/': { title: 'A', markdown: '## Head\n\nThe *first* words.\n\nMore.' }, '/l/': { title: 'L', markdown: long }, '/n/': { title: 'N', markdown: '' } }, collections: { dates: { title: 'Dates', layout: 'event', items: [{ title: 'Concert', start: '2031-06-07T19:00', end: '2031-06-07T21:00', place: 'The hall' }] } } }).build();
    eq(told(b, '/index.html'), 'Its own.'); eq(told(b, '/a/index.html'), 'The first words.'); eq(told(b, '/n/index.html'), 'A corner.');
    check(told(b, '/l/index.html').length <= 160 && told(b, '/l/index.html').match(/\w\u2026$/), told(b, '/l/index.html'));
    const date = told(b, '/dates/concert/index.html'); check(/7 June 2031|June 7, 2031/.test(date) && date.endsWith(', The hall') && !/class="lead"/.test(b.files.get('/dates/concert/index.html')), date);
});

test('Markdown', () => {
    const { html, headings } = markdown('## One *two*\n\nA "word" -- `a<b` and [link](/x).\n\n- a\n  - b\n- c\n\n| a | n |\n|---|--:|\n| 1 | 2 |\n\n> [!TIP]\n> Do it.\n\nText[^n].\n\n[^n]: A note.\n\n## One two'), s = String(html);
    eq(headings.map((x) => [x.level, x.id]), [[2, 'one-two'], [2, 'one-two-2']]);
    for (const part of ['One <em>two</em>', '\u201cword\u201d \u2013 <code>a&lt;b</code>', '<a href="/x">link</a>', '<td class="end">2</td>', 'class="note tip"', 'href="#note-1"', 'id="note-1"']) check(s.includes(part), `${part} in ${s}`);
    check(/<ul>\s*<li>a\s*<ul>\s*<li>b<\/li>\s*<\/ul><\/li>\s*<li>c<\/li>\s*<\/ul>/.test(s), `nested list: ${s}`);
    check(!/<a[^>]*javascript/.test(String(markdown('[x](javascript:alert(1))').html)), 'no link that runs something');
    eq(String(markdown('{{hi "there" n=2}}', { partial: (name, a) => `${name} ${a._[0]} ${a.n}` }).html).trim(), 'hi there 2');
    eq(frontMatter('---\ntitle: "A: b"\ndraft: true\ntags: [x, y]\nlist:\n  - one\n  - 2\n---\nBody'), { data: { title: 'A: b', draft: true, tags: ['x', 'y'], list: ['one', 2] }, body: 'Body' });
});

test('design: contrast holds for every look and hue, on both sides', () => {
    for (const look in LOOKS) eq(design({ look }).faults, [], look);
    for (let hue = 0; hue < 360; hue += 30) eq(design({ hue, chroma: 0.18, tint: 0.015 }).faults, [], `hue ${hue}`);
    check(Math.abs(contrast('#000000', '#ffffff') - 21) < 0.01, 'black on white is 21 to 1');
    check(design({ colors: { light: { ink: '#aaaaaa' } } }).faults.length > 0, 'a colour that is given is measured too');
    throws(() => design({ color: 1 }), /has no color/);
});

test('columns leave no card alone', () => {
    for (let n = 2; n <= 13; n++) {
        const c = columnsFor(n), wide = Number(c.match(/w(\d)/)[1]), middle = Number(c.match(/m(\d)/)[1]);
        check(n % wide !== 1 || c.includes('wx'), `${n} cards: ${c}`);
        check(n % middle !== 1 || c.includes('mx'), `${n} cards: ${c}`);
    }
});

test('style sheets', () => {
    eq(partsOf('a:is(b, c), d'), ['a:is(b, c)', 'd']);
    eq([atRest('a:hover'), atRest('.a:not(:focus)::before'), atRest(':focus-visible'), atRest('ul > :first-child')], ['a', '.a', '*', 'ul > :first-child']);
    const out = prune('.a, .b { x: 1; } @media (min-width: 1px) { .b { y: 1; } } .is-on { z: 1; } p[title] { q: 1; }', { classes: new Set(['a']), ids: new Set(), tags: new Set(['p']), attrs: new Set() });
    check(/\.a \{/.test(out) && !/\.b/.test(out) && /is-on/.test(out) && !/@media/.test(out) && !/title/.test(out), out);
    eq(takeSide('@media (prefers-color-scheme: dark) {}', true), '@media (min-width: 0px) {}');
});

test('a site: its files, links and what it says to machines', () => {
    const built = small({ menu: [['About', '/about/']], redirects: { '/old/': '/about/' }, collections: { blog: { title: 'Blog', feed: true, perPage: 1, items: [{ title: 'First', date: '2026-01-02', markdown: 'One. [Home](/)' }, { title: 'Second & last', date: '2026-02-03', markdown: 'Two.' }, { title: 'Not yet', draft: true, markdown: '' }] } } }).build(), get = (f) => String(built.files.get(f));
    for (const f of ['/index.html', '/about/index.html', '/404.html', '/site.css', '/sitemap.xml', '/robots.txt', '/icon.svg', '/_redirects', '/old/index.html', '/blog/index.html', '/blog/page/2/index.html', '/blog/first/index.html', '/blog/second-last/index.html', '/blog/feed.xml']) check(built.files.has(f), `${f} is there`);
    check(!built.files.has('/blog/not-yet/index.html'), 'a draft is not written');
    eq(built.collections, undefined);
    check(get('/blog/index.html').includes('Second &amp; last') && !get('/blog/index.html').includes('>First<'), 'the newest is on the first page');
    check(get('/blog/feed.xml').includes('Tue, 03 Feb 2026') && get('/blog/feed.xml').includes('https://corner.example/blog/second-last/'), 'the feed');
    check(get('/blog/feed.xml').includes('<a href="https://corner.example/">Home</a>'), 'addresses in the feed are whole');
    check(!get('/sitemap.xml').includes('404') && get('/sitemap.xml').includes('<loc>https://corner.example/about/</loc>'), 'the sitemap');
    check(/aria-current="page"[^>]*>About/.test(get('/about/index.html')), 'the menu says where one is');
    check(!/<script(?! type="application\/ld)/.test(get('/index.html')), 'no script where none is asked for');
    const graph = JSON.parse(get('/blog/first/index.html').match(/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'];
    eq(graph.map((g) => g['@type']).sort(), ['BlogPosting', 'BreadcrumbList']);
});

test('what is wrong is said when it is built', () => {
    throws(() => site({ name: 'x', url: 'https://x.example', pages: {}, colour: 1 }), /no option colour/);
    throws(() => small({ pages: { '/': { title: 'a', layout: 'none' } } }).build(), /layout none/);
    throws(() => small({ pages: { '/a': { title: 'a' }, '/a/': { title: 'b' } } }).build(), /two pages/);
    throws(() => small({ pages: { '/': { title: 'a', markdown: '![x](nothing)' } } }).build(), /no picture nothing/);
    throws(() => small({ pages: { '/': { title: 'a', sections: [hero({ title: 'a', picture: 'p' })] } }, images: { p: '<svg viewBox="0 0 4 3"></svg>' } }).build(), /no alt/);
    throws(() => small({ pages: { '/': { title: 'a', sections: [listing({ title: 'a', from: 'nowhere' })] } } }).build(), /no collection nowhere/);
});

test('pictures in several sizes', () => {
    const draw = (g, w, hi) => { g.fillStyle = '#c04020'; g.fillRect(0, 0, w, hi); }, built = small({ images: { red: { width: 1000, height: 500, draw } }, pages: { '/': { title: 'a', markdown: '![Red](red "All red")' } } }).build(), html = built.files.get('/index.html'), files = [...built.files.keys()].filter((f) => f.startsWith('/images/'));
    eq(files.map((f) => f.replace(/\.\w+\./, '.')), ['/images/red-400.jpg', '/images/red-800.jpg', '/images/red-1000.jpg', '/images/red-400.webp', '/images/red-800.webp', '/images/red-1000.webp']);
    check(/<picture><source type="image\/webp"/.test(html) && /<figcaption>All red/.test(html) && /<img [^>]*srcset="[^"]*400w, [^"]*800w, [^"]*1000w"/.test(html) && /width="1000" height="500"/.test(html), html.match(/<img[^>]*>/)[0]);
    for (const f of files) check(html.includes(f), `${f} is named`);
    eq(files.map((f) => { const p = bro.image.probeDimensions(built.files.get(f)); return [p.width, p.height]; }), [[400, 200], [800, 400], [1000, 500], [400, 200], [800, 400], [1000, 500]]);
});

test('under a base, and from a disk', () => {
    const under = small({ url: 'https://corner.example/shop/' }).build(), disk = small({ relative: true }).build();
    check(under.files.get('/index.html').includes('href="/shop/about/"') && under.files.get('/index.html').includes('https://corner.example/shop/'), 'links go under the base');
    check(disk.files.get('/index.html').includes('href="about/index.html"') && disk.files.get('/about/index.html').includes('href="../index.html"'), 'links go from file to file');
    for (const built of [under, disk]) for (const p of built.pages) for (const l of linksOf(built.files.get(p.file))) { const at = fileAt(built, l.url, p.file); check(!at || at.file, `${l.url} on ${p.path}`); }
});

test('the search index', () => {
    const { pages, words } = searchIndex([{ url: '/a/', title: 'Rye bread', html: 'Sour dough' }, { url: '/b/', title: 'Wheat', html: 'No rye here' }]);
    eq(pages.map((p) => p[0]), ['/a/', '/b/']);
    check(words.rye[0] === 0 && words.rye[2] === 1 && words.rye[1] > words.rye[3], 'a word in the title weighs more');
});

test('the examples: every address leads somewhere', () => {
    for (const make of [bakery, manual, personal]) {
        const built = make().build();
        for (const p of built.pages) for (const l of linksOf(built.files.get(p.file))) { const at = fileAt(built, l.url, p.file); check(!at || at.file, `${built.name}: ${l.url} on ${p.path}`); }
        check(built.files.get('/site.css').length < 40000, `${built.name}: ${built.files.get('/site.css').length} letters of CSS`);
    }
    eq(JSON.parse(small({ pages: { '/': { title: 'a', sections: [hero({ title: 'a' }), questions({ title: 'q', items: [['Why?', 'So **that**.']] })] } } }).build().files.get('/index.html').match(/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'].at(-1).mainEntity[0].acceptedAnswer.text, 'So that.');
});

test('mend', () => {
    const files = new Map([['/index.html', '<html lang="de"><head><title>a</title><link rel="stylesheet" href="/a.css"></head><body><img src="/p.svg" alt=""><a href="/b" tabindex="3">b</a><a href="/old/">c</a></body></html>'], ['/b/index.html', '<html><head><title>b</title></head><body><p class="x">b</p></body></html>'], ['/p.svg', '<svg viewBox="0 0 40 30"></svg>'], ['/a.css', '.x { color: red; } .y, p { color: blue; } .z { color: green; }']]);
    const { built, did } = mend({ name: 'x', origin: 'https://x.example', base: '/', files, redirects: { '/old/': '/b/' }, pages: [{ path: '/', file: '/index.html' }, { path: '/b/', file: '/b/index.html' }] }), a = built.files.get('/index.html'), css = built.files.get('/a.css');
    check(/width="40" height="30"/.test(a) && /tabindex="0"/.test(a) && (a.match(/href="\/b\/"/g) || []).length === 2 && /charset/.test(a) && /viewport/.test(a) && /canonical/.test(a), a);
    check(/<html lang="de">/.test(built.files.get('/b/index.html')), 'the language of the others');
    check(/\.x/.test(css) && !/\.y/.test(css) && !/\.z/.test(css) && /p \{/.test(css) && /height: auto/.test(css), css);
    check(did.length >= 9 && files.get('/index.html') !== a, 'it says what it did, and leaves what it was given');
    eq(mend(built).did, []);
});

test('two pictures', () => {
    const page = (rows) => ({ width: 32, height: rows.length, data: new Uint8ClampedArray(rows.flatMap((c) => Array.from({ length: 32 }, () => [c, c, c, 255]).flat())) }), a = Array.from({ length: 60 }, (_, i) => i);
    check(difference(page(a), page(a)).same, 'the same');
    const d = difference(page(a), page([...a.slice(0, 20), 250, 251, 252, ...a.slice(20)]));
    eq([d.top, d.a, d.b], [20, 20, 23]);
});

test('the disk', () => {
    const src = path.join(root, 'src'), out = path.join(root, 'out');
    fs.mkdirSync(path.join(src, 'notes'), { recursive: true });
    fs.writeFileSync(path.join(src, 'index.md'), '# Home\n\nHello.');
    fs.writeFileSync(path.join(src, 'notes', 'index.md'), '---\ntitle: All notes\n---\n');
    fs.writeFileSync(path.join(src, 'notes', '2026-03-04-a-note.md'), '---\ntitle: A note\n---\nText.');
    const read = readFolder(src, { collections: { notes: { feed: true } } }), make = (more) => site({ name: 'x', url: 'https://x.example', ...read, ...more }).build(), built = make();
    check(built.files.has('/notes/a-note/index.html') && built.files.get('/notes/index.html').includes('All notes'), 'the folder is a site');
    eq(writeSite(built, out).written.length, built.files.size);
    eq([writeSite(built, out).written, writeSite(built, out).removed], [[], []]);
    fs.writeFileSync(path.join(out, 'mine.txt'), 'x');
    eq(writeSite(make({ collections: {} }), out).removed.includes('/notes/a-note/index.html'), true);
    check(fs.existsSync(path.join(out, 'mine.txt')), 'what another put there stays');
    throws(() => writeSite(built, src), /did not write/);
    eq(readSite(out).pages.map((p) => p.path).sort(), ['/', '/404.html']);
});

await test('the server', async () => {
    const http = require('http'), s = await serve(small({ redirects: { '/old/': '/about/' } }));
    const get = (at, headers = {}) => new Promise((ok, no) => { http.get({ host: '127.0.0.1', port: s.port, path: at, headers }, (res) => { let text = ''; res.on('data', (d) => { text += d; }); res.on('end', () => ok({ status: res.statusCode, to: res.headers.location, type: res.headers['content-type'], text })); }).on('error', no); });
    try {
        const home = await get('/');
        eq([home.status, home.type], [200, 'text/html; charset=utf-8']);
        check(home.text.includes('/__version') && home.text.includes('Hello'), 'the page, which reloads itself');
        eq([(await get('/about')).to, (await get('/old/')).to, (await get('/none/')).status, (await get('/site.css')).type], ['/about/', '/about/', 404, 'text/css; charset=utf-8']);
        eq((await get('/', { Host: 'evil.example' })).status, 403);
        const before = (await get('/__version')).text;
        s.update(() => { throw new Error('a comma is missing'); });
        check((await get('/')).text.includes('a comma is missing') && (await get('/__version')).text !== before, 'a site that cannot be made says so on the page');
    } finally { await s.close(); }
});

await test('compare', async () => {
    // Longer than the window, which is what a picture is at least as high as.
    const text = `Hello, [about](/about/).\n\n${Array.from({ length: 40 }, (_, i) => `Line ${i}.`).join('\n\n')}`, about = { title: 'About', markdown: 'We are here.' };
    const a = small({ pages: { '/': { title: 'Home', markdown: text }, '/about/': about } }), b = small({ pages: { '/': { title: 'Home', markdown: `${text}\n\nThis is new.` }, '/about/': about, '/more/': { title: 'More', markdown: 'More.' } } });
    const r = await compare(a, b, { widths: [360] });
    eq(r.pages.map((p) => [p.path, p.kind]), [['/', 'changed'], ['/more/', 'new']]);
    eq(r.pages[0].words, [{ type: 'add', text: 'This is new.' }]);
    check(r.pages[0].views[0].heights[1] > r.pages[0].views[0].heights[0] && /longer/.test(r.text), r.text);
    check((await compare(a, a, { widths: [360] })).same, 'nothing differs from itself');
});

fs.rmSync?.(root, { recursive: true, force: true });
done('site');
