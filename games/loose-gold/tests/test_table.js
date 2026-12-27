// People at a table of Loose Gold, of whom some come late and go early; and the page sits down there too.
//   bro-headless --no-gpu --grant declared,files,net games/loose-gold games/loose-gold/tests/test_table.js
// @realtime
import { RUN } from "/app/game.js";
const PORT = 29500 + Date.now() % 90, worker = () => new Worker('/app/tests/worker.js'), $ = (id) => document.getElementById(id);
const ask = (w, m = {}) => { let got = null; w.onmessage = (e) => { got = e.data; }; w.postMessage(m); const end = Date.now() + 8000; while (!got && Date.now() < end) { wallSleep(3); advanceTime(3); } assert(got, 'a worker answers'); return got; };
const until = (what, f) => { const end = Date.now() + 40000; let v; while (!(v = f()) && Date.now() < end) { wallSleep(12); advanceTime(12); flush(); } assert(v, what); return v; };
const table = worker(), a = worker(), b = worker();
ask(table, { table: PORT });
assert(ask(a, { join: PORT, name: 'Ada' }).seat === 0, 'the first sits'); until('and is seated', () => ask(a).seated);
ask(a, { say: [RUN, 3, 1] }); until('a run with two computers', () => ask(a).kinds === 'pcc-');
until('it brings gold', () => ask(a).sum > 0);
assert(ask(b, { join: PORT, name: 'Bo' }).seat === 1, 'the second takes a computer\'s place'); until('in the middle of the run', () => ask(b).kinds === 'ppc-');
const was = ask(table).sum; until('and the run goes on', () => ask(table).sum > was);
ask(b, { close: 1 }); until('the computer goes on for whoever went', () => ask(a).kinds === 'pcc-');
assert(waitUntil(() => globalThis.loose, 60000), 'the page is there');
$('name').value = 'Cid'; $('where').value = '127.0.0.1:' + PORT; $('join').click();
until('the page sits down', () => loose.room?.seated && loose.state.players[loose.ui.me].on && !loose.state.players[loose.ui.me].computer);
assert($('start').hidden && !$('out').hidden, 'and sees the room');
until('with somebody else there one can talk', () => document.querySelectorAll('#talk button').length > 3 && !document.querySelector('.talk').hidden);
until('whoever does nothing is played by the computer', () => ask(a).kinds[loose.ui.me] === 'a');
$('floor').dispatchEvent(new PointerEvent('pointermove', { clientX: 400, clientY: 300, bubbles: true }));
until('until they move', () => ask(a).kinds[loose.ui.me] === 'p');
ask(a, { say: [RUN, 2, 0] }); until('one is asked for another run', () => document.querySelectorAll('.asking button').length === 3);
const run = ask(a).runs; document.querySelector('.asking button').click(); until('and says yes', () => ask(a).runs === run + 1);
$('out').click(); $('join').click(); until('one leaves', () => !ask(a).kinds.slice(1).includes('p'));
const s = ask(table); assert(s.stats.diverged === 0, 'all had the same game');
console.log(`RESULT a table of Loose Gold: ${JSON.stringify(s.stats)}`);
for (const w of [a, b, table]) w.terminate();
