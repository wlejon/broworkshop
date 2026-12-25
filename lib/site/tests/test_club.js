// What a shop or a club needs: dates with calendars, languages, Atom, searching in a page, forms with their answers, and looking again later.
import { check, eq, test, throws, done } from '/lib/kit/test.js';
import { answers, contact, crawl, formsOf, judge, serve, site, watch } from '/lib/site/index.js';
import { linksOf } from '/lib/site/html.js';
import { fileAt } from '/lib/site/judge/frame.js';
import { isoIn } from '/lib/site/events.js';
import { spamOf } from '/lib/site/answers.js';
import { still } from '/lib/site/watch.js';
import { club } from '/lib/site/examples/club.js';

const fs = require('fs'), path = require('path'), root = path.join(require('os').tmpdir(), `bro-club-test-${Date.now()}`), built = club().build(), get = (f) => { check(built.files.has(f), `${f} is there`); return String(built.files.get(f)); };
const graphOf = (html) => JSON.parse(html.match(/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'];

test('dates: by the clocks of their place, again and again', () => {
    eq([isoIn(new Date('2026-04-11T08:00:00Z'), 'Europe/Berlin'), isoIn(new Date('2026-01-11T08:00:00Z'), 'America/New_York'), isoIn(new Date('2026-01-11T08:00:00Z'), 'UTC')], ['2026-04-11T10:00:00+02:00', '2026-01-11T03:00:00-05:00', '2026-01-11T08:00:00Z']);
    const list = get('/dates/index.html'), at = (iso) => list.includes(`datetime="${iso}"`);
    check(at('2026-04-11T10:00:00+02:00') && at('2026-10-10T10:00:00+02:00') && at('2026-04-14T18:00:00+02:00') && at('2026-06-20'), 'the dates are there');
    check(!at('2026-07-14T18:00:00+02:00') && at('2026-07-21T18:00:00+02:00'), 'one that is left out is not');
    const months = (html) => [...html.matchAll(/<h2 id="[^"]*">([^<]*)<\/h2>/g)].slice(0, 3).map((m) => m[1]);
    eq([months(list), months(get('/de/dates/index.html'))], [['April 2026', 'May 2026', 'June 2026'], ['April 2026', 'Mai 2026', 'Juni 2026']]);
    check(list.includes('href="webcal://rowing.example/dates/calendar.ics"'), 'a calendar to follow');
    const e = graphOf(get('/dates/regatta/index.html')).find((x) => x['@type'] === 'Event');
    eq([e.startDate, e.endDate, e.location.name], ['2026-06-20', '2026-06-21', 'The boathouse']);
});

test('the .ics is read back as what it was, and is the same each time', () => {
    const text = get('/dates/calendar.ics'), c = bro.calendar.open(text);
    eq(c.events.length, 3); eq(bro.calendar.between(c, '2026-04-01', '2026-05-01', { zone: 'Europe/Berlin' }).map((x) => x.start.toISOString()), ['2026-04-11T08:00:00.000Z', '2026-04-14T16:00:00.000Z', '2026-04-21T16:00:00.000Z', '2026-04-28T16:00:00.000Z']);
    const lines = text.split(/\r?\n/), again = club().build().files.get('/dates/calendar.ics').split(/\r?\n/);
    eq(again.filter((l, i) => l !== lines[i]), [], 'lines that differ when it is built again');
    eq(bro.calendar.open(get('/dates/try/event.ics')).events.length, 1);
    throws(() => site({ name: 'x', url: 'https://x.example', pages: {}, collections: { d: { layout: 'event', items: [{ title: 'When?' }] } } }).build(), /When\? has no start/);
});

test('languages know of each other', () => {
    const en = get('/join/index.html'), de = get('/de/join/index.html');
    for (const page of [en, de]) for (const [lang, url] of [['en', 'https://rowing.example/join/'], ['de', 'https://rowing.example/de/join/'], ['x-default', 'https://rowing.example/join/']]) check(page.includes(`<link rel="alternate" hreflang="${lang}" href="${url}">`), `${lang} in ${page.slice(0, 1500)}`);
    check(/<html lang="de">/.test(de) && de.includes('<a href="/join/" lang="en" hreflang="en">English</a>') && en.includes('<a href="/de/join/" lang="de" hreflang="de">Deutsch</a>'), 'and lead to each other');
    check(de.includes('Zum Inhalt springen') && de.includes('href="/de/dates/"') && de.includes('action="/de/answers/join"'), 'the words and addresses are its own');
    check(get('/de/dates/index.html').includes('April 2026') && /Samstag/.test(get('/de/dates/index.html')), 'so are the dates');
    check(get('/robots.txt').includes('https://rowing.example/de/sitemap.xml') && !built.files.has('/de/robots.txt'), 'machines find both');
    const disk = club({ relative: true }).build();
    check(disk.files.get('/de/join/index.html').includes('href="../../join/index.html"') && disk.files.get('/join/index.html').includes('href="../de/join/index.html"'), 'from a disk too');
    for (const b of [built, disk]) for (const p of b.pages) for (const l of linksOf(b.files.get(p.file))) { if (l.tag === 'form') continue; const at = fileAt(b, l.url, p.file); check(!at || at.file, `${l.url} on ${p.path}`); }
    throws(() => site({ name: 'x', url: 'https://x.example', pages: { '/': { title: 'a' } }, languages: { de: { pages: { '/': { title: 'a', markdown: '![x](none)' } } } } }).build(), /^de: .*no picture none|de: .*none/);
});

test('Atom', () => {
    const text = get('/news/atom.xml'), doc = new DOMParser().parseFromString(text, 'application/xml');
    eq([doc.querySelectorAll('entry').length, doc.querySelector('entry > updated').textContent, doc.querySelector('entry > id').textContent], [1, '2026-03-08T00:00:00Z', 'https://rowing.example/news/new-boat/']);
    check(!built.files.has('/news/feed.xml') && get('/news/index.html').includes('type="application/atom+xml"'), 'only what was asked for');
});

test('searching in a page has its index and its words', () => {
    const home = get('/de/index.html');
    check(/data-find/.test(home) && /src="\/de\/search-index\.js/.test(home) && /data-none="Zu /.test(home), 'the field');
    check(!/search-index/.test(get('/join/index.html')), 'other pages do not load it'); check(/Schnupperrudern/.test(get('/de/search-index.js')) && !/Schnupperrudern/.test(get('/search-index.js')), 'each language has its own');
    check(club({ relative: true }).build().files.get('/dates/index.html').includes('Dates'), 'and it is built from a disk');
});

test('forms: mail with the address under it, or a server of one\u2019s own', () => {
    const mail = site({ name: 'x', url: 'https://x.example', pages: { '/': { title: 'a', sections: [contact({ title: 'Write', action: 'mailto:me@x.example' })] } } }).build();
    check(/enctype="text\/plain"/.test(mail.files.get('/index.html')) && />me@x\.example<\/a>/.test(mail.files.get('/index.html')) && !/name="website"/.test(mail.files.get('/index.html')), 'mail'); eq(formsOf(mail), {});
    const forms = formsOf(built); eq(Object.keys(forms), ['join']); eq(forms.join.fields.map((f) => [f.name, f.type, f.required]), [['name', 'text', true], ['email', 'email', true], ['before', 'select', true], ['more', 'textarea', false]]);
    check(get('/join/index.html').includes('name="website"'), 'the field that nobody sees');
});

test('answers are looked at and kept', () => {
    let t = Date.parse('2026-04-01T10:00:00Z'); const file = path.join(root, 'private', 'answers.jsonl'), told = [], a = answers({ file, forms: formsOf(built), perHour: 3, now: () => t, onAnswer: (x) => told.push(x.fields.name) }), good = { name: 'Ann', email: 'ann@x.example', before: 'Never', more: '=1+1', stray: 'x' };
    eq(a.take('join', good, 'one').status, 303); eq([a.take('none', good).status, a.take('constructor', good).status], [404, 404]);
    check(/email is no address/.test(a.take('join', { ...good, email: 'ann' }, 'one').why) && /name is empty/.test(a.take('join', { ...good, name: ' ' }, 'one').why), 'what is not whole is said'); eq(a.take('join', good, 'one').status, 429);
    t += 36e5 + 1; eq(a.take('join', { ...good, name: 'Bo' }, 'one').status, 303);
    eq(a.take('join', { ...good, website: 'x' }).status, 303); eq([a.list().map((x) => x.fields.name), a.list({ spam: true }).length, told], [['Ann', 'Bo'], 1, ['Ann', 'Bo']]);
    check(!('stray' in a.list()[0].fields), 'only what the form asks for'); eq(a.csv('join').split('\r\n')[1], "2026-04-01T10:00:00.000Z,Ann,ann@x.example,Never,'=1+1");
    check(spamOf({ name: 'x', more: '[url=http://a]b[/url]' }).score >= 3 && spamOf({ name: 'x', more: 'See https://a.example, that is my boat' }).score < 3, 'one link is no spam');
});

await test('a form sent through the server', async () => {
    const file = path.join(root, 'sent.jsonl'), a = answers({ file, forms: formsOf(built), thanks: '/thanks/' }), s = await serve(built, { answers: a }), http = require('http');
    const post = (at, body, headers = {}) => new Promise((ok, no) => { const req = http.request({ host: '127.0.0.1', port: s.port, path: at, method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': body.length, ...headers } }, (res) => { let text = ''; res.on('data', (d) => { text += d; }); res.on('end', () => ok({ status: res.statusCode, to: res.headers.location, text })); }); req.on('error', no); req.end(body); });
    try {
        const body = 'name=J%C3%B6rg+B&email=j%40x.example&before=Never&more=&website=';
        const r = await post('/de/answers/join', body); eq([r.status, r.to], [303, '/de/thanks/']); eq(a.list()[0].fields, { name: 'J\u00f6rg B', email: 'j@x.example', before: 'Never' });
        eq((await post('/answers/join', body, { Origin: 'https://evil.example' })).status, 403); eq((await post('/answers/join', '{}', { 'Content-Type': 'application/json' })).status, 415); eq((await post('/answers/join', 'name=x')).status, 422); eq((await post('/', body)).status, 405);
    } finally { await s.close(); }
});

/** A web of pages in memory, asked as fetch is. */
const web = (pages) => async (url) => { const u = new URL(url), hit = pages[u.origin === 'https://x.example' ? u.pathname : url]; if (hit === undefined) return { status: 404, url, headers: { get: () => 'text/html' }, text: async () => 'no' }; if (hit instanceof Error) throw hit; const to = hit.to || u.pathname, body = hit.to ? pages[hit.to] : hit; return { status: 200, url: hit.to ? `https://x.example${to}` : url, headers: { get: (k) => (k === 'content-type' ? (/\.css$/.test(to) ? 'text/css' : 'text/html; charset=utf-8') : null) }, text: async () => body, arrayBuffer: async () => new TextEncoder().encode(body).buffer }; };
const doc = (title, body) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><meta name="description" content="About ${title}"><link rel="stylesheet" href="/a.css"></head><body><main><h1>${title}</h1>${body}</main></body></html>`;

await test('a site gone through by its links', async () => {
    const c = await crawl('https://x.example/', { take: web({ '/': doc('Home', '<a href="/about">a</a> <a href="/gone/">b</a> <a href="https://y.example/z">c</a><script>globalThis.__ran = 1</script>'), '/about': { to: '/about/' }, '/about/': doc('About', '<p onclick="x()">x</p>'), '/a.css': 'h1 { color: #111111; }' }) });
    eq([c.built.pages.map((p) => p.path).sort(), c.broken.map((b) => [b.url, b.status, b.pages]), c.away.map((a) => a.url), c.cut], [['/', '/about/'], [['/gone/', 404, ['/']]], ['https://y.example/z'], false]);
    check(!/onclick/.test(still('<p onclick="x()">x</p>')) && /type="text\/plain"/.test(still('<script src="/x.js"></script>')) && !/javascript/.test(still('<a href=" javascript:x()">x</a>')), 'nothing of it runs');
    eq((await crawl('https://x.example/', { most: 1, take: web({ '/': doc('Home', '<a href="/about/">a</a>'), '/about/': doc('About', '') }) })).cut, true);
});

await test('what broke since the last time', async () => {
    const file = path.join(root, 'last.json'), pages = { '/': doc('Home', '<p><a href="/about/">About us</a> and what we do all day.</p>'), '/about/': doc('About', '<p>Text.</p>'), '/a.css': 'h1 { color: #111111; }' }, look = (p, day) => watch('https://x.example/', { file, take: web(p), widths: [360], now: new Date(`2026-04-0${day}T09:00:00Z`) });
    const one = await look(pages, 1); eq([one.first, one.ok, one.broke], [true, true, []]);
    const two = await look({ ...pages, '/': pages['/'].replace('</main>', '<img src="/b.png"></main>') }, 2); check(!two.ok && two.broke.some((f) => f.fault === 'alt') && two.broke.some((f) => f.fault === 'link' && /b\.png answers 404/.test(f.what)), two.text); eq(two.pages.changed, ['/']);
    const down = await look({ '/': new Error('refused') }, 3); check(down.down && !down.ok && /cannot be reached/.test(down.text), down.text);
    const three = await look({ ...pages, '/': pages['/'].replace('</main>', '<img src="/b.png"></main>') }, 4); eq([three.ok, three.still.length === two.broke.length], [true, true]); check(/answers again/.test(three.text), three.text);
    const four = await look({ ...pages, '/new/': doc('New', '<p>x</p>'), '/': pages['/'].replace('</main>', '<p>See <a href="/new/">what is new</a> in our shop this week.</p></main>') }, 5); eq([four.mended.length, four.pages.new], [two.broke.length, ['/new/']]);
    let said = ''; try { await watch('https://other.example/', { file, take: web({}) }); } catch (e) { said = e.message; } check(/a file of its own/.test(said), said);
});

await test('the club: nothing above a note', async () => { const r = await judge(built); check(r.ok, r.text); });

fs.rmSync(root, { recursive: true, force: true });
done('site for a club');
