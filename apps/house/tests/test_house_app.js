// The page as a person uses it: sentences, a wall, a door and a chair dragged, findings mended, the walk, files, undo.
//
// Run: bash scripts/validate.sh apps/house
import { check, clickOn, done, eq, frames, near, press, setValue, shot, test, text, throws, typeInto, waitFor } from '/lib/kit/test.js';
import { bungalow } from '/lib/building/examples/houses.js';
import { check as inspect, mend, pullWall, resize, wrongs, worse } from '/lib/building/index.js';
import { understand } from '/app/words.js';

const { desk, plan, space, sample } = globalThis.__house, { house } = globalThis;
const fs = require('fs'), path = require('path'), dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'bro-house-'));
const tell = (s) => { const before = desk.now; typeInto('#words', s); clickOn('#say button'); waitFor(() => desk.now !== before && !desk.busy, `${s} (${text('#status')})`, 90000); frames(3); };
const refused = (s, how) => { const before = desk.now; typeInto('#words', s); clickOn('#say button'); frames(5); check(desk.now === before, `${s} changed something`); check(how.test(text('#log p:last-child')), text('#log p:last-child')); };
/** A place of the plan in the page. */
const page = (p) => { const r = document.querySelector('.plan').getBoundingClientRect(), [x, y] = plan.pixels(p); return [r.left + x, r.top + y]; };
function drag(from, to, { release = true } = {}) {
    const [x, y] = page(from), [X, Y] = page(to);
    mouseMove(x, y); mouseDown(x, y); frames(1); mouseMove((x + X) / 2, (y + Y) / 2); frames(1); mouseMove(X, Y); frames(1);
    if (release) { mouseUp(X, Y); frames(3); }
}
const inner = () => desk.building.plan(0).net.edges.filter((e) => !e.exterior && !e.wall.height).sort((a, b) => b.length - a.length);
/** A place on an edge that no opening is near. */
function bare(e) { for (let s = e.s0 + 0.25; s < e.s1 - 0.2; s += 0.05) if (!e.wall.openings.some((o) => Math.abs(o.at - s) < o.width / 2 + 0.12)) return e.wall.a.map((v, i) => v + e.dir[i] * s); return null; }

waitFor(() => desk.building && plan.view, 'the first house', 30000);
frames(20);

await test('an example stands there, on paper, in space and with its cost', () => {
    check(document.querySelectorAll('#floors button').length === desk.building.storeys.length, 'a tab for each floor');
    check(/EUR/.test(text('#total')), text('#total'));
    waitFor(() => space.stage, 'the house in space', 30000);
    frames(60); shot('first');
});
await test('sentences are taken apart, or refused', () => {
    const b = bungalow(), kinds = (s) => understand(s, b).kind;
    eq(['undo', 'a house for four, 120 m2', 'what does it cost?', 'mend it', 'another plan', 'for 3 people', 'hip roof', 'flat roof', 'make the house 1 m longer'].map(kinds), ['undo', 'design', 'ask', 'mend', 'more', 'people', 'change', 'change', 'change']);
    throws(() => understand('make it nicer', b).act(b.clone(), {}), /no room|Not understood/);
    throws(() => understand('make the kitchen bigger', null), /no house yet/);
});
await test('a sentence makes a room larger; undo and redo go through it', () => {
    const room = desk.building.rooms.filter((r) => r.use === 'bedroom' || r.use === 'main bedroom')[0], area = room.area, now = () => desk.building.rooms.find((r) => r.id === room.id).area;
    tell(`make the ${room.name} bigger`);
    check(now() > area + 0.3, `${area} to ${now()}`); check(/instead of/.test(text('#log')), text('#log'));
    clickOn('#undo'); near(now(), area, 1e-6); clickOn('#redo'); check(now() > area, 'done again'); clickOn('#undo');
});
await test('what is not understood changes nothing and says what can be said', () => refused('paint it with stars', /Not understood[^]*kitchen/));
await test('a wall is dragged, its rooms follow, and it stops at a rule', () => {
    const before = desk.building, base = wrongs(before), e = inner().find((k) => bare(k) && pullWall(before, k.wall.id).to(0.3).by > 0.2), from = bare(e);
    drag(from, from.map((v, i) => v + e.normal[i] * 0.3));
    check(desk.building !== before, 'the wall moved'); check(!worse(base, wrongs(desk.building)), 'no rule broken'); shot('wall');
    clickOn('#undo'); check(desk.building === before, 'and back');
    drag(from, from.map((v, i) => v + e.normal[i] * 4), { release: false });
    check(plan.pulling && plan.pulling.tag.bad, 'it says what stops it'); shot('stopped');
    press('Escape'); frames(2); mouseUp(5, 5); frames(2); check(desk.building === before, 'let go where it was');
});
await test('a door goes along its wall', () => {
    const before = desk.building, o = before.plan(0).openings.find((k) => k.kind === 'door' && [0.2, -0.2].some((v) => pullable(before, k, v))), by = pullable(before, o, 0.2) ? 0.2 : -0.2;
    drag(o.middle, o.middle.map((v, i) => v + o.edge.dir[i] * by));
    near(desk.building.need(o.id).item.at, o.data.at + by, 0.06, 'where it went'); clickOn('#undo');
});
function pullable(b, o, by) { const next = b.clone(); next.set(o.id, { at: o.data.at + by }); return !worse(wrongs(b), wrongs(next)); }
await test('a finding stands at its place, and is mended', async () => {
    const door = desk.building.plan(0).openings.find((o) => o.kind === 'door' && !o.exterior);
    await house.change([['set', door.id, { width: 0.6 }]]); frames(5);
    const fault = desk.now.checked.faults.find((f) => f.id === door.id); check(fault, 'too narrow a door is found');
    check(document.querySelector('.mark'), 'it is marked'); plan.tellFault(fault); frames(3); check(/wide/.test(text('.card')), text('.card')); shot('finding');
    clickOn('.card .fault button'); frames(5);
    check(!desk.now.checked.faults.some((f) => f.id === door.id && f.rule === 'door'), 'mended'); clickOn('#undo'); clickOn('#undo');
});
await test('the library moves the wall that does it, and mends what a pull cannot', () => {
    const b = bungalow(), room = b.rooms.find((r) => r.use === 'living'), r = resize(b, room.id, room.area + 2);
    check(r.area > room.area + 1, `${room.area} to ${r.area}`);
    const o = b.plan(0).openings.find((k) => k.kind === 'door'); b.set(o.id, { width: 0.6 });
    const m = mend(b, inspect(b).faults.find((f) => f.id === o.id && f.rule === 'door')); check(m && m.building.need(o.id).item.width > 0.7, 'the door is wider');
});
await test('one stands in a room and walks through all', () => {
    const room = desk.building.rooms.find((r) => r.use === 'living');
    setValue('#rooms', room.id); waitFor(() => space.eye, 'an eye in the room', 20000); check(plan.eye && plan.eye.floor === 0, 'the plan shows where'); frames(130); shot('room');
    clickOn('#modes [data-mode=walk]'); frames(3); check(space.tour && !document.querySelector('#walkbar').hidden, 'a walk'); clickOn('#play'); const t = space.t; frames(30); check(space.t > t, 'it goes on'); clickOn('#play');
    clickOn('#modes [data-mode=open]'); frames(60); shot('open'); clickOn('#modes [data-mode=outside]'); frames(10); eq(plan.eye, null);
});
await test('three plans come from a sentence, and one is chosen', () => {
    tell('a bungalow for a couple, 80 m2, garden to the west');
    check(document.querySelectorAll('#cards button').length >= 2, 'plans to choose from'); const first = desk.building; frames(30); shot('plans');
    clickOn('#cards button:nth-child(2)'); frames(3); check(desk.building !== first, 'the second one'); eq(desk.options.people, 2);
});
await test('questions are answered', () => {
    check(/EUR/.test(house.ask('what does it cost?')), 'cost'); check(/m²/.test(house.ask('how big is the kitchen?')), 'size'); check(/kWh/.test(house.ask('how much does it take to heat?')), 'heat'); check(/21 March/.test(house.ask('where does the sun shine in?')), 'sun');
});
await test('an agent says, changes, drags, looks and prints', async () => {
    const before = desk.building; await house.say('hip roof'); eq(house.building.roof.kind, 'hip');
    let wrong = null; try { await house.say('make the ballroom bigger'); } catch (e) { wrong = e; } check(wrong && /ballroom/.test(wrong.message), 'it throws what cannot be');
    const png = path.join(dir, 'plan.png'), view = path.join(dir, 'outside.png'); house.view('floor 0', { path: png }); house.view('outside', { path: view, width: 320, height: 200, settle: 4 });
    check(fs.statSync(png).size > 5000 && fs.statSync(view).size > 2000, 'pictures'); const [pdf] = house.sheets(path.join(dir, 'house.pdf')); check(fs.readFileSync(pdf).subarray(0, 4).toString() === '%PDF', 'a PDF');
    house.save(path.join(dir, 'house.json')); const { area } = house.building; house.undo(); check(house.building === before, 'undone'); house.open(path.join(dir, 'house.json')); near(house.building.area, area, 1e-6); eq(house.building.roof.kind, 'hip');
});
await test('the other example', async () => { await sample('A cabin'); frames(60); shot('cabin'); for (const f of ['amounts', 'heat', 'cost']) { clickOn(`#facts [data-facts=${f}]`); check(document.querySelector('#table table'), f); } });

fs.rmSync(dir, { recursive: true, force: true });
done('house');
