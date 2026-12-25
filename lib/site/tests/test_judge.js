// The judge: each fault is planted once and found, a sound page is left alone, and the examples come out clean.
import { check, eq, test, throws, done } from '/lib/kit/test.js';
import { judge } from '/lib/site/index.js';
import { bakery } from '/lib/site/examples/bakery.js';
import { manual } from '/lib/site/examples/manual.js';
import { personal } from '/lib/site/examples/personal.js';

const HEAD = '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>A page</title><meta name="description" content="What it is."><link rel="canonical" href="https://x.example/">';
const page = (body, css = '', head = HEAD) => ({ name: 'planted', origin: 'https://x.example', base: '/', design: null, redirects: {}, pages: [{ path: '/', file: '/index.html' }], files: new Map([['/index.html', `<!DOCTYPE html><html lang="en"><head>${head}<style>body { margin: 0; font: 16px sans-serif; color: #111111; background: #ffffff; } p, h1, h2 { margin: 16px 0; } ${css}</style></head><body><main><h1>A page</h1>${body}</main></body></html>`]]) });
const LONG = 'Words that go on and on, so that a line of them is filled and another one after it. '.repeat(8);

/** What is found on a page, by fault. */
const found = async (body, css, { head, ...options } = {}) => (await judge(page(body, css, head), { widths: [360, 1280], ...options })).faults;
const only = async (fault, body, css, options) => (await found(body, css, options)).filter((f) => f.fault === fault);

await test('a sound page has nothing', async () => {
    eq(await found('<p>Short and plain, with <a href="https://y.example/">a link to another place</a> in it.</p><h2>More</h2><p>Text.</p>'), []);
});

await test('sideways, with the element that does it', async () => {
    const f = await only('sideways', '<div class="a"><div class="b">wide</div></div>', '.b { width: 600px; }');
    eq([f.length, f[0]?.widths, f[0]?.severity, f[0]?.selector], [1, [360], 'error', 'div.b']);
    eq(await only('sideways', '<div class="a" tabindex="0"><div class="b">wide</div></div>', '.a { overflow-x: auto; } .b { width: 600px; }'), []);
});

await test('text cut off, and text over text', async () => {
    check((await only('cut', '<p class="a">One line and another that is longer than its box</p>', '.a { width: 120px; height: 20px; overflow: hidden; }')).length === 1, 'cut');
    const over = await only('over', '<p>The first line of it</p><p class="b">The second line of it</p>', '.b { margin-top: -30px; }');
    check(over.length === 1 && /by \d+ by \d+ px/.test(over[0].what), JSON.stringify(over));
});

await test('answers that are folded away are not looked at, and open ones are', async () => {
    const answers = (open) => ['One', 'Two', 'Three'].map((q) => `<details${open}><summary>${q}, and what of it?</summary><p class="a">The answer to it, in a few words.</p></details>`).join(''), css = '.a { color: #aaaaaa; } summary { padding: 8px 0; }';
    eq(await found(answers(''), css), []);
    eq((await found(answers(' open'), css)).map((f) => f.fault), ['contrast']);
});

await test('a sheet that asks for a width in rem is judged as a phone shows it', async () => {
    eq(await only('sideways', '<div class="a">Wide windows only</div>', '@media (min-width: 48rem) { .a { width: 700px; } }'), []);
    eq((await only('sideways', '<div class="a">Phones only</div>', '@media (max-width: 47.99rem) { .a { width: 700px; } }')).map((f) => f.widths), [[360]]);
});

await test('targets', async () => {
    const small = '<button class="t">a</button><button class="t">b</button>', css = '.t { width: 16px; height: 16px; padding: 0; border: 0; }';
    check((await only('target', small, css)).length > 0, 'two small ones side by side');
    eq(await only('target', '<button class="t">a</button>', css), []);
    eq(await only('target', '<p>A sentence with <a href="https://y.example/">one</a> or <a href="https://z.example/">two</a> links within its many words.</p>'), []);
});

await test('contrast: on a colour, in the dark, over a picture, and what would do', async () => {
    const f = await only('contrast', '<p class="a">Pale words</p>', '.a { color: #aaaaaa; }');
    check(f.length === 1 && f[0].severity === 'error' && /2\.32 to 1/.test(f[0].what) && /^#/.test(f[0].better), JSON.stringify(f));
    const dark = await only('contrast', '<p class="a">Words</p>', '@media (prefers-color-scheme: dark) { body { background: #111111; color: #eeeeee; } .a { color: #333333; } }');
    eq([dark.length, dark[0]?.sides], [1, ['dark']]);
    eq((await only('contrast', '<p class="a">Words over a gradient</p>', '.a { color: #ffffff; background: linear-gradient(#dddddd, #eeeeee); }')).length, 1);
    eq(await only('contrast', '<p class="a">Words over a gradient</p>', '.a { color: #ffffff; background: linear-gradient(#111111, #333333); }'), []);
});

await test('the document: headings, names, labels, ids', async () => {
    const f = await found('<h3>Too deep</h3><img src="data:image/svg+xml,x" width="10" height="10"><input name="q" placeholder="Search"><button></button><a href="https://y.example/">click here</a><p id="k">a</p><p id="k">b</p><span tabindex="4">x</span>', '', {}), has = (fault, text) => check(f.some((x) => x.fault === fault && text.test(x.what)), `${fault} ${text}: ${JSON.stringify(f.map((x) => [x.fault, x.what]))}`);
    has('headings', /heading 2 is left out/);
    has('alt', /no alt/);
    has('label', /placeholder/);
    has('label', /no name/);
    has('label', /nothing of where/);
    has('id', /another element/);
    has('order', /tabindex 4/);
    check((await only('lang', '')).length === 0 && (await judge({ ...page(''), files: new Map([['/index.html', '<title>x</title><p>x</p>']]) }, { widths: [360] })).faults.some((x) => x.fault === 'lang'), 'lang');
});

await test('the focus', async () => {
    eq((await only('focus', '<button class="a">Press</button>', '.a:focus { outline: none; }')).length, 1);
    eq(await only('focus', '<button class="a">Press</button>', '.a:focus { outline: none; box-shadow: 0 0 0 3px #000000; }'), []);
    eq(await only('focus', '<button class="a">Press</button>', '.a:focus:not(:focus-visible) { outline: none; }'), []);
    eq((await only('focus', '<button class="a">Press</button>', '.a:focus-visible { outline: 2px solid #eeeeee; }')).length, 1);
});

await test('addresses, meta and structured data', async () => {
    const f = await found('<a href="/nowhere/">There</a><a href="#none">Part</a><a href="#">Up</a>', '', { head: '<title>A page</title><script type="application/ld+json">{"@type":"Product"}</script><script type="application/ld+json">{,}</script>' }), of = (k) => f.filter((x) => x.fault === k).length;
    eq([of('link'), of('data')], [3, 2]);
    check(f.some((x) => x.fault === 'meta' && /viewport/.test(x.what)) && f.some((x) => x.fault === 'meta' && /description/.test(x.what)), JSON.stringify(f));
});

await test('reading, spaces, cards, pictures without size', async () => {
    eq((await only('long', `<p>${LONG}</p>`)).map((f) => f.widths), [[1280]]);
    eq((await only('small', '<p class="a">Tiny</p>', '.a { font-size: 9px; }')).length, 1);
    check(/19 px as margin/.test((await only('spacing', '<div class="a">x</div>', '.a { margin-top: 19px; }'))[0]?.what), 'a margin off the scale');
    const cards = '<div class="g">' + '<div class="c">card</div>'.repeat(4) + '</div>', css = '.g { display: grid; gap: 16px; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); max-width: 1000px; } .c { height: 80px; }';
    eq((await only('orphan', cards, css)).map((f) => f.widths), [[1280]]);
    eq((await only('jump', '<img alt="x" src="data:image/svg+xml,x">')).length, 1);
});

await test('unused rules, and what is meant to be so', async () => {
    const built = page('<p class="a">x</p>');
    built.files.set('/a.css', '.a { color: #000000; } .b { color: #000000; } .a:hover { color: #222222; }');
    built.files.set('/index.html', built.files.get('/index.html').replace('<style>', '<link rel="stylesheet" href="/a.css"><style>'));
    const f = (await judge(built, { widths: [360] })).faults;
    check(f.length === 1 && f[0].fault === 'unused' && /1 rule .*: \.b$/.test(f[0].what), JSON.stringify(f));
    eq((await judge(built, { widths: [360], fine: ['unused'] })).faults, []);
    const pale = page('<p class="a">x</p><p class="b">y</p>', '.a, .b { color: #aaaaaa; }');
    eq((await judge(pale, { widths: [360], fine: [{ fault: 'contrast', selector: 'p' }] })).faults, []);
    let said = '';
    try { await judge(pale, { fine: ['ugly'] }); } catch (e) { said = e.message; }
    check(/no fault is called ugly/.test(said), said);
});

for (const [name, make] of Object.entries({ bakery, manual, personal })) await test(`${name}: nothing above a note`, async () => {
    const r = await judge(make());
    // On one line, so that a log cut after the first still says which it was.
    check(r.ok, r.faults.filter((f) => f.severity !== 'note').map((f) => `${f.severity} ${f.fault}, ${f.where}: ${f.what} [${f.selector}]`).join(' | '));
});

done('site judge');
