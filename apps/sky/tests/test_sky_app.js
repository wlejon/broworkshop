// The page as a person uses it: the sky turned, zoomed and pointed at, time that runs, questions, a way, a sundial, a year,
// red light; and `sky`, for agents.
//
// Run: bash scripts/validate.sh apps/sky
import { check, clickOn, done, eq, frames, near, press, setValue, shot, test, text, throws, typeInto, waitFor } from '/lib/kit/test.js';
import { DAY, observe, townNamed } from '/lib/sky/index.js';
import { anglesOf, vecOf } from '/app/dome.js';
import { spanOf } from '/app/night.js';
import { momentIn, nextDay, understand, wallTo } from '/app/words.js';

const { desk, dome, open } = globalThis.__sky, { sky } = globalThis;
const fs = require('fs'), path = require('path'), dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'bro-sky-'));
// What a person keeps here is put back at the end.
const kept = localStorage.getItem('sky');
const OSLO = townNamed('Oslo'), reply = () => text(document.querySelector('#answer').hidden ? '#status' : '#answer');
function tell(s) { typeInto('#words', s); press('Enter'); waitFor(() => !/^Looking it up/.test(text('#status')), s, 120000); frames(2); const said = reply(); frames(45); return said; }
const pick = (button, words) => { clickOn(button); frames(1); clickOn([...document.querySelectorAll('#menu .row')].find((r) => r.textContent.includes(words))); };
const middle = () => { const r = document.querySelector('#dome').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
const go = (place, t, az, alt, fov = 95) => { desk.playing = false; desk.follow = null; desk.picked = null; desk.way = null; desk.comet = null; sky.goTo({ place, t }); sky.look({ az, alt, fov }); frames(4); };
/** The mean colour of a part of the sky, as [r, g, b]. */
function colorAt(x, y, n = 12) { const c = document.querySelector('#dome'), k = c.width / c.clientWidth, d = c.getContext('2d').getImageData(Math.round((x - n / 2) * k), Math.round((y - n / 2) * k), n, n).data, s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) s[j] += d[i + j]; return s.map((v) => v / (n * n)); }

frames(20);

await test('directions go on the picture and back', () => {
    dome.aim({ az: 200, alt: 30, fov: 90 }, 900, 600);
    for (const [az, alt] of [[200, 30], [170, 5], [235, 60], [200, 89]]) { const p = dome.project(vecOf({ az, alt })), back = anglesOf(dome.unproject(p[0], p[1])); near(back.az, az, 1e-6); near(back.alt, alt, 1e-6); }
    const [x, y] = dome.project(vecOf({ az: 200, alt: 30 })), right = dome.project(vecOf({ az: 210, alt: 30 })), up = dome.project(vecOf({ az: 200, alt: 40 })); near(x, 450, 1e-6); near(y, 300, 1e-6); check(right[0] > x && up[1] < y, 'west is to the right of south, up is up');
});
await test('sentences are taken apart, or refused', () => {
    const now = { place: OSLO, t: Date.parse('2026-12-24T12:00Z'), birthday: { month: 5, day: 3 } }, of = (s) => understand(s, now), what = (s) => of(s).do;
    eq(['What can I see tonight?', 'faster', 'stop', 'now', 'night mode', 'back', 'the calendar of 2027', 'what is up?', 'Mars', 'go to Madrid', 'when is the next full moon?'].map(what), ['tonight', 'rate', 'play', 'now', 'red', 'back', 'calendar', 'describe', 'look', 'go', 'when']);
    eq(of('My birthday is 3 May'), { do: 'birthday', month: 5, day: 3 }); eq(of('Where does the sun set on my birthday?').question, 'where does the sun set on 2027-05-03'); eq(of('sunset on 24 december').question, 'sunset on 2026-12-24');
    eq(of('a sundial for a wall facing 195').dial, { kind: 'wall', facing: 195 }); eq(of('a sundial for the garden, 30 x 20 cm').dial, { kind: 'table', width: 300, height: 200 }); eq(of('a sundial for my south-west wall').dial, { kind: 'wall', facing: 225 });
    const way = of('The way of Mars from November 2026 to June 2027'); eq([way.what, way.from, way.to], ['mars', Date.parse('2026-10-31T23:00Z'), Date.parse('2027-06-30T22:00Z')]);
    const comet = of('the way of Halley'); eq(comet.what.name, 'Halley'); near((comet.to - comet.from) / DAY, 150, 0.1);
    eq(of('go to 61.2, 10.4').place.lat, 61.2); eq(of('go to Madrid on 21 june at 23:30').t, Date.parse('2027-06-21T21:30Z')); eq(of('show Vega at 22:00').thing.star.name, 'Vega');
    eq([of('moonrise on 2 January').do, of('moonset tomorrow').do, of('14 March 1961 at 22:15').do, of('go to 21 June at noon').do], ['when', 'when', 'go', 'go'], 'no word is passed over'); eq(of('a party on 2 January').do, 'when');
    eq([of('go to 47.05, 8.31').place.zone !== undefined, of('go to -20, -120').place.zone], [true, undefined], 'clocks of a town, or none near');
    eq(momentIn('tomorrow at 6:00', OSLO, now.t), Date.parse('2026-12-25T05:00Z')); eq(nextDay({ year: null, month: 2, day: 29 }, OSLO, now.t), '2028-02-29'); eq(wallTo(OSLO, 2027, 7, 1), Date.parse('2027-06-30T22:00Z'));
    throws(() => of('show the piano'), /called "the piano"/); throws(() => of('the way of Vega'), /no way of its own/); throws(() => of('my birthday is soon'), /Which day/); throws(() => of('31 february'), /no day/); throws(() => of('what can I see from Atlantis'), /Atlantis|atlantis/); throws(() => understand('sunset on my birthday', { ...now, birthday: null }), /my birthday is/);
});
await test('a winter night over Oslo: Orion, names, the Milky Way', () => {
    go('Oslo', '2027-01-08T21:30Z', 165, 32); check(/8 January 2027/.test(text('#status')) && /Oslo/.test(text('#status')), text('#status')); const seen = dome.hits, names = seen.map((x) => x.name);
    for (const n of ['Sirius', 'Betelgeuse', 'Rigel', 'Aldebaran']) check(names.includes(n), n);
    for (const hit of seen.filter((x) => ['Betelgeuse', 'Rigel'].includes(x.name))) { const o = observe(hit.name, OSLO, desk.t), a = anglesOf(dome.unproject(hit.x, hit.y)); near(a.az, o.az, 0.05, hit.name); near(a.alt, o.seen, 0.05, hit.name); }
    check(!names.includes('Vega') || dome.hits.every((x) => x.y < 2000), 'whole'); shot('winter-night');
    const n = seen.filter((x) => x.kind === 'star').length; pick('#view', 'Milky Way'); pick('#view', 'Names'); frames(3); check(!desk.show.milkyway && !desk.show.names, 'put away'); shot('winter-plain'); pick('#view', 'Milky Way'); pick('#view', 'Names'); check(desk.show.milkyway && desk.show.names, 'back');
    sky.look('Orion', { fov: 24 }); frames(4); const close = dome.hits.filter((x) => x.kind === 'star' && x.magnitude > 4.5).length; check(close > 0 && n > 60, `${n} stars, ${close} faint ones near by`); shot('orion');
});
await test('the summer Milky Way with its dark lane', () => { go('Athens', '2026-08-12T20:30Z', 190, 35, 110); shot('milky-way'); const a = dome.kept.galactic[0], p = dome.project(a); check(p, 'the middle of the Milky Way'); go('Sydney', '2026-07-14T12:00Z', 180, 60, 120); shot('sydney'); check(dome.hits.some((x) => x.name === 'Acrux'), 'the Southern Cross'); });
await test('dusk is brighter on the side of the sun, and day hides the stars', () => {
    go('Madrid', '2026-06-12T20:20Z', 295, 20); shot('dusk'); const [x, y] = [400, document.querySelector('#dome').clientHeight * 0.55], west = colorAt(x, y); check(dome.hits.some((h) => h.body === 'venus') && dome.hits.some((h) => h.body === 'jupiter'), 'Venus and Jupiter');
    sky.look({ az: 115, alt: 20 }); frames(3); const east = colorAt(x, y); check(west[0] > east[0] + 15, `${west} and ${east}`); shot('dusk-east');
    go('Madrid', '2026-06-12T12:00Z', 180, 50); check(!dome.hits.some((h) => h.kind === 'star') && dome.hits.some((h) => h.body === 'sun'), 'only the Sun'); check(colorAt(x, y)[2] > 100, 'blue'); shot('day');
});
await test('dragged, zoomed, pointed at', () => {
    go('Oslo', '2027-01-08T21:30Z', 165, 32); const [x, y] = middle(), { az, alt } = desk;
    mouseMove(x, y); mouseDown(x, y); frames(1); mouseMove(x + 60, y); frames(1); mouseMove(x + 120, y + 60); frames(1); mouseUp(x + 120, y + 60); frames(3); check(desk.az < az - 5 && desk.alt > alt + 3, `${desk.az}, ${desk.alt}`);
    const canvas = document.querySelector('#dome'), r = canvas.getBoundingClientRect(), hit = dome.hits.find((h) => h.name === 'Betelgeuse'), fov = desk.fov;
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -200, clientX: r.left + hit.x, clientY: r.top + hit.y, bubbles: true, cancelable: true })); frames(3); check(desk.fov < fov * 0.8, 'nearer'); const now = dome.hits.find((h) => h.name === 'Betelgeuse'); near(now.x, hit.x, 6, 'under the pointer'); near(now.y, hit.y, 6, 'under the pointer');
    const p = [r.left + now.x, r.top + now.y]; mouseMove(...p); frames(1); check(/Betelgeuse/.test(text('#point')), text('#point')); mouseDown(...p); mouseUp(...p); frames(3); check(!document.querySelector('#card').hidden && /Betelgeuse/.test(text('#card h2')) && /Rises, sets/.test(text('#card')), text('#card')); shot('card');
    canvas.focus(); const before = desk.az; press('ArrowRight'); frames(2); check(desk.az > before, 'by the keys'); press('Escape'); frames(2); check(document.querySelector('#card').hidden, 'put away');
});
await test('time runs, fast, slow and backwards, and by its slider', () => {
    go('Oslo', '2027-01-08T18:00Z', 120, 30); setValue('#rate', '3600'); clickOn('#play'); const t = desk.t; frames(30); check(desk.t > t + 600000, 'it runs'); clickOn('#ways'); const u = desk.t; frames(30); check(desk.t < u, 'backwards'); clickOn('#ways'); clickOn('#play'); const v = desk.t; frames(10); eq(desk.t, v);
    setValue('#hour', 23 * 60 + 15); eq(text('#clock'), '23:15'); setValue('#date', '2027-07-01'); eq(new Date(desk.t).toISOString(), '2027-07-01T21:15:00.000Z'); tell('slower'); eq(desk.rate, 600); eq(document.querySelector('#rate').value, '600'); tell('a day a second'); const w = desk.t; frames(60); check(desk.t > w && Math.abs(((desk.t - w) / DAY) % 1) < 1e-6, 'by whole days'); tell('stop');
    sky.goTo({ t: '2027-01-08T20:00Z' }); desk.lookAt({ star: dome.hits.find((h) => h.name === 'Betelgeuse')?.star || observe('Betelgeuse', OSLO, desk.t).body }, { follow: true, atOnce: true }); setValue('#hour', 22 * 60 + 30); frames(3); near(desk.az, observe('Betelgeuse', OSLO, desk.t).az, 0.1, 'followed'); desk.follow = null;
});
await test('what can I see tonight?', () => {
    go('Oslo', '2026-12-13T17:00Z', 180, 30); const said = tell('What can I see tonight?'); check(/Oslo, 13 December 2026/.test(said), said); const items = document.querySelectorAll('#night button.item'); check(items.length >= 3 && /Geminids/.test(text('#night')), text('#night')); shot('tonight');
    for (const row of items) check(row.title.length > 20 && /\d\d:\d\d/.test(row.querySelector('b').textContent), row.textContent);
    // A bar says what lib/sky says of the time something is up.
    const [from, to] = spanOf(desk.night), jupiter = desk.night.items.find((i) => i.what === 'jupiter'), up = Array.from(items).find((b) => /^Jupiter/.test(b.textContent.trim())).querySelector('.up').style; near(parseFloat(up.left), (jupiter.from - from) / (to - from) * 100, 0.1); near(parseFloat(up.width), (Math.min(to, jupiter.to) - jupiter.from) / (to - from) * 100, 0.1);
    const planet = Array.from(items).find((b) => /^Jupiter|^Saturn/.test(b.textContent.trim())); clickOn(planet); frames(45); check(/Jupiter|Saturn/.test(desk.picked) && dome.hits.some((h) => h.name === desk.picked), desk.picked); shot('tonight-planet'); clickOn('#back'); frames(3);
    check(/Tromsø/.test(tell('What can I see tonight in Tromsø?')) && document.querySelectorAll('#answer button.item').length > 1 && desk.place.name === 'Oslo', reply());
});
await test('when is the next eclipse in Madrid? It goes there', () => {
    go('Oslo', '2026-08-01T10:00Z', 180, 30); const said = tell('When is the next eclipse in Madrid?'); check(/12 August 2026/.test(said), said); eq(desk.place.name, 'Madrid'); check(dome.hits.some((h) => h.body === 'sun'), 'the Sun is there'); waitFor(() => document.querySelector('#answer canvas'), 'the map', 60000); frames(3); shot('eclipse-madrid');
    clickOn('#back'); eq(desk.place.name, 'Oslo');
    // Where it is total the Sun is black and stars are out.
    go('Luxor', '2027-08-02T10:05Z', 180, 60, 60); check(dome.kept.total, 'total at Luxor'); frames(3); sky.look('sun', { fov: 60 }); frames(3); shot('totality'); sky.look('sun', { fov: 6 }); frames(3); shot('corona');
});
await test('where does the sun set on my birthday?', () => {
    go('Oslo', '2026-12-24T12:00Z', 180, 30); tell('My birthday is 3 May'); const said = tell('Where does the sun set on my birthday?'), o = observe('sun', OSLO, desk.t); check(/3 May 2027/.test(said) && /to the right of west/.test(said), said); check(o.az > 295 && o.az < 318 && Math.abs(o.alt) < 1.5, `${o.az}, ${o.alt}`); check(dome.hits.some((h) => h.body === 'sun'), 'the Sun just before'); near(desk.az, o.az, 3); shot('birthday-sunset');
});
await test('a planet goes back among the stars, and a comet has its way', () => {
    go('Oslo', '2027-02-19T22:00Z', 180, 40); const said = tell('The way of Mars from November 2026 to June 2027'); check(/It goes backwards from (?:9|10|11) January 2027 to (?:31 March|1 April|2 April) 2027/.test(said), said); check(!document.querySelector('#way').hidden && /Mars/.test(text('#waytext')), text('#waytext')); shot('way-mars');
    tell('the way of Neowise'); eq(desk.way.name, 'Comet NEOWISE'); frames(5); check(dome.hits.some((h) => h.kind === 'comet'), 'the comet is there'); shot('comet'); clickOn('#wayhide'); check(!desk.way, 'hidden');
    setValue('#wayof', 'jupiter'); setValue('#wayfrom', '2026-09-01'); setValue('#waylong', 6); clickOn('#wayshow'); frames(45); eq(desk.way.what, 'jupiter'); near((desk.way.to - desk.way.from) / DAY, 182.6, 1);
    const c = sky.comet('0001P         1986 02  9.4590  0.587104  0.967277  111.8657   58.8601  162.2422  19860219   5.5  4.0  1P/Halley                                               MPC 10634'); eq(c.name, '1P/Halley'); check(/1P/.test(document.querySelector('#wayof').value), document.querySelector('#wayof').value); desk.comet = null;
});
await test('planets near by: Saturn with its rings, Jupiter with its moons, the Moon', () => {
    go('Oslo', '2026-10-20T21:00Z', 180, 30); sky.look('Saturn', { fov: 0.04 }); frames(3); shot('saturn'); check(dome.hits.some((h) => h.body === 'saturn'), 'Saturn');
    go('Oslo', '2027-02-10T23:00Z', 180, 30); sky.look('Jupiter', { fov: 0.2 }); frames(3); check(dome.hits.some((h) => h.kind === 'moon of Jupiter'), 'moons'); shot('jupiter');
    go('Oslo', '2027-01-16T20:00Z', 180, 30); sky.look('moon', { fov: 1.4 }); frames(3); check(dome.hits.find((h) => h.body === 'moon').r > 80, 'large'); shot('moon');
});
await test('a sundial for a wall, to print and to cut', () => {
    const drawn = () => document.querySelector('#plan').getAttribute('aria-label');
    go('Oslo', '2027-01-08T12:00Z', 180, 30); const said = tell('A sundial for a wall facing 195'); check(/facing south \(195°\)/.test(said), said); check(!document.querySelector('#dial').hidden && /leaves the plate/.test(drawn()), drawn()); shot('sundial');
    setValue('#kind', 'leaning'); setValue('#tilt', 60); check(!document.querySelector('#tiltrow').hidden && /leaning, 60°/.test(drawn()), drawn()); setValue('#width', 20); eq(desk.dialOf.width, 140, 'a plate too small is refused'); eq(document.querySelector('#width').value, '140');
    sky.dial({ kind: 'table' }); const of = (n) => path.join(dir, n); for (const n of ['dial.pdf', 'dial.svg', 'dial.png', 'dial.dxf', 'dial.stl']) { sky.dial({}, of(n)); check(fs.statSync(of(n)).size > 3000, n); } check(/<svg[^>]*width="[\d.]+mm"/.test(fs.readFileSync(of('dial.svg'), 'utf8')), 'in true size');
    for (const kind of ['table', 'wall', 'leaning']) { sky.dial({ kind }, of('page.pdf')); const file = bro.pdf.open(of('page.pdf')), page = file.page(1); eq(file.pageCount, 1, kind); check(/true size|sundial/i.test(page.text()), page.text().slice(0, 80)); near(page.width, 595.3, 1, kind); near(page.height, 841.9, 1, kind); } throws(() => sky.dial({}, of('dial.doc')), /saved as/);
});
await test('a year of events, listed and saved for a calendar', async () => {
    go('Oslo', '2027-01-08T12:00Z', 180, 30); open('calendar'); setValue('#year', 2027); waitFor(() => desk.calendar && desk.calendar.done, 'the year', 120000); frames(5); const items = document.querySelectorAll('#events button.event'); eq(items.length, desk.calendar.events.length); check(items.length > 60, `${items.length} events`); check(!document.querySelector('#yearsave').disabled, 'it can be saved'); shot('year');
    const eclipse = Array.from(items).find((b) => /eclipse of the Sun/.test(b.textContent)); eq(eclipse.querySelector('b').textContent, '2'); setValue('#kinds', 'eclipse'); check(document.querySelectorAll('#events button.event').length < 6 && /August/.test(text('#events')), text('#events')); clickOn('#events .event.next'); frames(45); check(dome.hits.some((h) => h.body === 'sun') && /Sun/.test(text('#status')), text('#status'));
    const file = path.join(dir, 'year.ics'), events = await sky.calendar(2027, file); eq(bro.calendar.open(file).events.length, events.length);
});
await test('all in red', () => { go('Oslo', '2027-01-08T21:30Z', 165, 32); clickOn('#red'); frames(3); check(document.body.classList.contains('red'), 'the page'); const c = document.querySelector('#dome'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let most = 0; for (let i = 0; i < d.length; i += 4) most = Math.max(most, d[i + 1], d[i + 2]); check(most < 60, `green or blue up to ${most}`); shot('red'); tell('night mode off'); check(!document.body.classList.contains('red'), 'off'); });
await test('what the light of the day hides is said to be, with when it can be seen', () => {
    go('Madrid', '2027-08-02T08:51Z', 180, 30); const said = tell('Show Saturn');
    check(/too bright to see it. It stands highest in the dark at \d\d:\d\d/.test(said), said);
    clickOn(document.querySelector('#answer .try')); frames(45);
    check(dome.hits.some((h) => h.name === 'Saturn') && desk.picked === 'Saturn', 'there it is');
    go('Madrid', '2027-08-02T08:51Z', 180, 30); check(!/bright/.test(tell('Show the Moon')), 'the Moon is seen by day');
});
await test('what is not understood is said, and stays to be mended', () => { const said = tell('sing a song'); check(/not understood/.test(said) && said.length < 60, said); eq(document.querySelector('#words').value, 'sing a song'); });
await test('another place is gone to by its name and where it lies', () => { setValue('#place', 'Another place…'); frames(2); typeInto('#ask-at', 'nowhere'); press('Enter'); frames(2); check(/Two numbers/.test(text('#dialog')), text('#dialog')); typeInto('#ask-name', 'The hut'); typeInto('#ask-at', '-41.3, 174.8'); eq(document.querySelector('#ask-clocks').value, 'Pacific/Auckland', 'the clocks of the nearest town'); press('Enter'); waitFor(() => desk.place.name === 'The hut', 'the hut'); near(desk.place.lat, -41.3, 1e-9); eq(document.querySelector('#place').value, 'The hut'); setValue('#place', 'Oslo'); frames(3); eq(JSON.parse(localStorage.getItem('sky')).own['The hut'].lat, -41.3, 'kept for the next time'); });
await test('an agent says, looks, asks and draws', async () => {
    const { text: said } = await sky.say('go to Madrid'); check(/Madrid/.test(said), said); let wrong = null; try { await sky.say('show the piano'); } catch (e) { wrong = e; } check(wrong && /piano/.test(wrong.message), 'it throws');
    sky.goTo({ place: { lat: 61.2, lon: 10.4, zone: 'Europe/Oslo', name: 'the cabin' }, t: '2027-01-08T21:30Z' }); eq(document.querySelector('#place').value, 'the cabin'); check(/overhead|up in the|below/.test(sky.look('Capella')), 'look'); check(/21 June 2027|June/.test(sky.ask('sunset on 21 june')), 'ask'); check(/It is dark/.test(sky.describe()), sky.describe());
    sky.look({ az: 180, alt: 30, fov: 90 }); const seen = sky.visible({ width: 800, height: 500 }); check(seen.length > 40 && seen.every((x, i) => !i || x.magnitude >= seen[i - 1].magnitude), 'the brightest first'); check(sky.tonight().items.length > 0, 'the night');
    const png = path.join(dir, 'sky.png'), svg = path.join(dir, 'sky.svg'); sky.view(png, { width: 640, height: 400 }); check(fs.statSync(png).size > 5000, 'a picture'); sky.view(svg); check(/<svg/.test(fs.readFileSync(svg, 'utf8')), 'a chart'); sky.back();
});

if (kept === null) localStorage.removeItem('sky'); else localStorage.setItem('sky', kept);
fs.rmSync(dir, { recursive: true, force: true });
done('sky');
