// One against one at a real table: both lose their run, one asks for another, and the other goes.
//   bro-headless --grant declared,files,net games/bellcourt games/bellcourt/tests/test_again.js -- [folder for pictures]
// @realtime
import { OPS, PLAY, DOORS, OVER } from "/app/rules.js";

const out = scriptArgs[0], $ = (id) => document.getElementById(id), worker = () => new Worker('/app/tests/worker.js'), PORT = 29300 + Date.now() % 90;
const rest = (n = 10) => { wallSleep(n); advanceTime(n); };
const ask = (w, m = {}) => { let got = null; w.onmessage = (e) => { got = e.data; }; w.postMessage(m); const end = Date.now() + 8000; while (!got && Date.now() < end) rest(3); assert(got, 'a worker answers'); return got; };
const until = (what, f, long = 40000) => { const end = Date.now() + long; let v; while (!(v = f()) && Date.now() < end) rest(16); assert(v, what); if (!v) throw new Error('not so: ' + what); return v; };
const shot = (name) => { if (out) { flush(); screenshot(`${out}/${name}.png`); } };

assert(waitUntil(() => globalThis.bellcourt, 20000), 'the page is there');
const page = globalThis.bellcourt, table = worker(), bo = worker();
ask(table, { table: PORT });
$('name').value = 'Ada'; $('where').value = `127.0.0.1:${PORT}`; $('join').click();
until('the page sits at the table', () => page.room && page.room.seated);
until('and is in a run', () => page.state && page.state.phase === PLAY);
ask(bo, { still: 1, join: PORT, name: 'Bo' });
until('Bo sits', () => ask(bo).seated);
const both = () => page.room.state.runsOf, mine = () => page.room.seat;
const from = both()[0].runs;
page.begin({ mode: 1, courts: 3, wit: 0 }); ask(bo, { say: [OPS.RUN, 0, 0, 1, 3] });
until('a run of one against one', () => both().length === 2 && both()[0].runs > from);
// Nobody does anything but ring, until the lanterns are out in both.
const seat = ask(bo).seat;
let bell = '', his = '';
until('both have come to the end', () => {
    const s = page.state, o = both()[page.room.state.at[seat]], now = [s.court, s.bell, s.phase].join(), then = [o.court, o.bell, o.phase].join();
    if (now !== bell && s.t > 15) { bell = now; if (s.phase === PLAY) $('done').click(); if (s.phase === DOORS) page.room.say([OPS.DOOR, 1]); }
    if (then !== his && o.t > 15) { his = then; ask(bo, { say: o.phase === DOORS ? [OPS.DOOR, 1] : [OPS.DONE] }); }
    return both().every((x) => x.phase === OVER);
}, 100000);
until('the last page comes up', () => !$('over').hidden);
shot('end');
const { runs } = both()[0];
$('again').click(); for (let i = 0; i < 40; i++) rest(16);
shot('asked');
console.log('asked', JSON.stringify([$('over').hidden, $('waits').textContent, both()[0].runs - runs, page.state.players[mine()].next]));
assert(!$('over').hidden && $('waits').textContent.includes('Bo'), 'the last page stays, and says who is waited for');
ask(bo, { close: 1 });
until('Bo is gone', () => page.room.who.filter(Boolean).length === 1);
for (let i = 0; i < 100; i++) rest(16);
shot('gone');
console.log('gone', JSON.stringify([$('over').hidden, $('waits').textContent, both()[0].runs - runs, page.state.phase, page.state.players[mine()].next]));
assert(!$('over').hidden && $('waits').textContent.includes('once more'), 'the last page is still there to ask from, and says so');
$('again').click();
until('and another run begins', () => both()[0].runs > runs && page.state.phase === PLAY && $('over').hidden, 5000);
assert(both().length === 2, 'of the same kind');
console.log('RESULT asking for another run at a table');
for (const w of [bo, table]) w.terminate();
