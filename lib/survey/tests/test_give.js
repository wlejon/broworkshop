// A questionnaire given as pages, over its server and on paper; the answers kept, and nobody singled out.

import { check, done, eq, test, throws } from '/lib/kit/test.js';
import { Random } from '/lib/frame/random.js';
import { Answers, NONE, give, hiddenGroups, madeUp, paper, savePaper, scrub, survey, typed } from '/lib/survey/index.js';
import { begin, nextPage, orderOf, take } from '/lib/survey/give/page.js';
import { isNear } from '/lib/survey/give/server.js';

const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'survey-'));

const S = survey(`# Lunch at work
about: To choose what the kitchen cooks.
asker: The kitchen
anonymous: 5
eats. Do you eat here?
must
( ) Yes
( ) No
( ) other: At times
why. What keeps you away?
if: eats is "No"
text: 2
food. How good or poor is the food?
if: eats is not "No"
scale: good
none: Don't know
rows. How far do you agree or disagree?
- It is warm.
- reversed: It is dull.
scale: agree
likes. What do you like?
shuffle
[ ] Soup
[ ] Bread
[ ] Rice
[ ] alone: None of these
team. Where do you work?
background
( ) Office
( ) Workshop
age. How old are you?
background
( ) Under 40
( ) 40 or older
first. Which comes first?
rank: 2
- Price
- Taste
- Speed
duel. Which would you rather have?
pairs: 3
- Soup
- Rice
- Salad
`);

const form = (o) => { const f = new URLSearchParams(); for (const [k, v] of Object.entries(o)) for (const x of [].concat(v)) f.append(k, x); return f; };

test('pages end where an answer decides what follows', () => {
    let state = begin(5);
    eq(nextPage(S, state), ['eats']);
    ({ state } = take(S, state, form({})));
    eq(state.pages, [['eats']]);
    let r = take(S, state, form({}));
    check(/needs an answer/.test(r.faults.eats) && !r.finished, 'must be answered');
    r = take(S, state, form({ eats: '1' }));
    eq(r.state.pages[1], ['why', ...[]]);
    r = take(S, state, form({ 'eats.other': 'on Fridays' }));
    eq(r.state.answers.eats, { other: 'on Fridays' });
    eq(r.state.pages[1], ['food']);
    const on = take(S, r.state, form({ food: 'none' }));
    eq([on.state.answers.food, on.state.pages[2]], [NONE, ['rows']]);
    const open = take(S, on.state, form({ 'rows.0': '4' }));
    eq([open.nudge, open.state.pages.length], [1, 3], 'what is open is mentioned once');
    const past = take(S, open.state, form({ 'rows.0': '4' }));
    eq([past.nudge, past.state.pages[3]], [0, ['likes', 'team', 'age']]);
    const wrong = take(S, past.state, form({ likes: ['0', '3'], team: '0', age: '1' }));
    check(/None of these/.test(wrong.faults.likes), 'none of these stands alone');
    const back = take(S, past.state, form({ go: 'back', team: '0' }));
    eq([back.state.pages.length, back.state.answers.team], [3, 'Office'], 'what was filled in is there again');
});

test('shuffled answers keep their last ones last', () => {
    const q = S.questions.find((x) => x.id === 'likes'), seen = new Set();
    for (let i = 0; i < 40; i++) { const o = orderOf(q, q.options, begin(i * 12)); eq(o[3], 3); seen.add(o.join()); }
    check(seen.size >= 4, `orders: ${seen.size}`);
});

test('answers are kept without a sign of whose they are', () => {
    const file = path.join(root, 'answers.json'), a = new Answers(S, { path: file, how: 'everyone', population: 60 }), dice = new Random(2);
    const codes = a.invite(20);
    eq([new Set(codes).size, a.codeState(codes[0]), a.codeState('x')], [20, 'free', 'unknown']);
    for (let i = 0; i < 4; i++) a.add(madeUp(S, dice), { code: codes[i] });
    throws(() => a.add({ eats: 'Yes' }, { code: codes[0] }), /answered already/);
    throws(() => a.waiting(), /anonymous/);
    a.add(madeUp(S, dice), { code: codes[4] });
    eq(a.waiting().length, 15);
    check(a.rows.every((r) => Object.keys(r).sort().join() === 'answers,from'), 'nothing but the answers');
    const b = Answers.load(file);
    eq([b.count, b.how, b.population, b.rows], [5, 'everyone', 60, a.rows]);
    check(/5 people answered, 25% of the 20 asked/.test(b.turnout().sentence), b.turnout().sentence);
    eq(a.add({ eats: 'Maybe' }).kept, false);
});

test('small groups are hidden, and cannot be worked out', () => {
    eq([...hiddenGroups({ a: 20, b: 9, c: 3 }, 5)].sort(), ['b', 'c'], 'the next smallest too, or c is the total less the rest');
    eq([...hiddenGroups({ a: 20, b: 9, c: 1, d: 1 }, 5)].sort(), ['b', 'c', 'd']);
    eq([...hiddenGroups({ a: 20, b: 9, c: 3, d: 4 }, 5)].sort(), ['c', 'd']);
    eq([...hiddenGroups({ a: 20, b: 9, c: 0 }, 5)], []);
    eq(scrub('Call me: 0123 456 7890 or ann@example.org, see www.example.org'), 'Call me: [number] or [e-mail address], see [address]');
});

test('rows given away single nobody out', () => {
    const a = new Answers(S), put = (n, team, age) => { for (let i = 0; i < n; i++) a.add({ eats: 'Yes', team, age, why: 'x' }); };
    put(9, 'Office', 'Under 40'); put(8, 'Workshop', '40 or older'); put(2, 'Office', '40 or older'); put(1, 'Workshop', 'Under 40');
    eq([a.singledOut().few, a.singledOut().alone], [3, 1]);
    const r = a.release(), size = new Map();
    for (const row of r.rows) { const k = `${row.team}|${row.age}`; size.set(k, (size.get(k) || 0) + 1); }
    check([...size].every(([k, n]) => n >= 5 || k === 'undefined|undefined'), JSON.stringify([...size]));
    eq(r.rows.length, 20); check(r.blanked >= 3 && r.rows.every((x) => x.why === undefined), r.sentence);
});

test('on paper, and typed in', () => {
    const html = paper(S, { version: 2 });
    check(/Only if you answered &quot;No&quot; to question 1/.test(html) && /anonymous/.test(html) && /Form 2/.test(html), 'who answers what is said');
    const a = typed(S, 'eats 1\nfood 0\nrows 4 -\nlikes 1 3\nteam 2\nfirst - 1 2\nduel 1 2 -', { version: 2 });
    eq(a, { eats: 'Yes', food: NONE, rows: { 0: 4 }, likes: ['Soup', 'Rice'], team: 'Workshop', first: [1, 2], duel: { version: 1, picks: [0, 1, null] } });
    eq(typed(S, 'eats 3: when it rains').eats, { other: 'when it rains' });
    let e = null;
    try { typed(S, 'eats 7\nnope 1\nrows 4'); } catch (x) { e = x; }
    eq(e.faults.length, 3, e.message);
    const pdf = savePaper(path.join(root, 'lunch.pdf'), S), bytes = fs.readFileSync(pdf);
    check(bytes.length > 2000 && bytes.subarray(0, 4).toString() === '%PDF', 'a PDF');
});

await test('over the server, from the first page to the thanks', async () => {
    const a = new Answers(S), g = await give(a);
    const ask = (at, body, headers = {}) => new Promise((ok, no) => {
        const r = http.request({ host: '127.0.0.1', port: g.port, path: at, method: body ? 'POST' : 'GET', headers: { ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } : {}), ...headers } }, (res) => { let t = ''; res.setEncoding('utf8'); res.on('data', (d) => { t += d; }); res.on('end', () => ok({ status: res.statusCode, text: t })); });
        r.on('error', no); r.end(body);
    });
    try {
        const at = new URL(g.url).pathname;
        eq([(await ask('/')).status, (await ask(at, null, { Host: 'evil.example' })).status], [404, 403]);
        let p = await ask(at);
        check(p.status === 200 && /Your answers are anonymous/.test(p.text) && /Asked by The kitchen/.test(p.text) && !/<script/.test(p.text), 'who asks and what is kept is said first');
        const state = () => /name="state" value="([^"]+)"/.exec(p.text)[1], send = async (o) => { p = await ask(at, form({ state: state(), go: 'on', ...o }).toString()); };
        await send({});
        check(/Do you eat here/.test(p.text));
        await send({ eats: '0' }); check(/How good or poor/.test(p.text));
        await send({ food: '4' }); await send({ 'rows.0': '4', 'rows.1': '2' }); await send({ likes: ['0', '1'], team: '0', age: '0' });
        await send({ 'first.0': '1', 'first.2': '1' }); check(/one thing alone/.test(p.text), 'a wrong answer is asked again');
        await send({ 'first.0': '1', 'first.2': '2' }); check(/>Send</.test(p.text), 'the last page sends');
        const again = state();
        await send({ 'duel.0': '0', 'duel.1': '1', 'duel.2': '0' });
        check(/Your answers are kept/.test(p.text) && a.count === 1, p.text.slice(-300));
        eq(a.rows[0].answers.first, [0, 2]); eq(a.rows[0].answers.rows, { 0: 4, 1: 2 });
        p = await ask(at, form({ state: again, go: 'on', 'duel.0': '0', 'duel.1': '1', 'duel.2': '0' }).toString());
        eq([a.count, a.begun], [1, 1], 'sent twice is kept once');
        check(/1 person has answered/.test(g.sentence), g.sentence);
    } finally { await g.close(); }
});

await test('with codes, once each', async () => {
    const a = new Answers(S), [code] = a.invite(2), g = await give(a);
    const get = (url) => new Promise((ok, no) => { http.get(url, (res) => { let t = ''; res.on('data', (d) => { t += d; }); res.on('end', () => ok(res.statusCode + t)); }).on('error', no); });
    try {
        check(/^404/.test(await get(g.url)) && /^200.*Begin/s.test(await get(g.link(code))));
        a.add({ eats: 'Yes' }, { code });
        check(/Answered already/.test(await get(g.link(code))));
    } finally { await g.close(); }
    eq([isNear('192.168.1.7'), isNear('::ffff:10.0.0.2'), isNear('fe80::1%4'), isNear('8.8.8.8'), isNear('172.40.0.1'), isNear(undefined)], [true, true, true, false, false, false]);
});

fs.rmSync(root, { recursive: true, force: true });
done('lib/survey give');
