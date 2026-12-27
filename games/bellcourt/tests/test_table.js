// Two people at a table with a partner: one comes later and goes in the middle, and all have the same game.
//   bro-headless --no-gpu --grant declared games/bellcourt games/bellcourt/tests/test_table.js
// @realtime
import { OPS } from "/app/rules.js";

const PORT = 29500 + Date.now() % 90, worker = () => new Worker('/app/tests/worker.js');
const ask = (w, m = {}) => { let got = null; w.onmessage = (e) => { got = e.data; }; w.postMessage(m); const end = Date.now() + 8000; while (!got && Date.now() < end) { wallSleep(3); advanceTime(3); } assert(got, 'a worker answers'); return got; };
const until = (what, f) => { const end = Date.now() + 60000; let v; while (!(v = f()) && Date.now() < end) { wallSleep(20); advanceTime(20); } assert(v, what); return v; };
const table = worker(), a = worker(), b = worker(), far = (s) => s.runs * 1000 + s.court * 50 + s.bell;

ask(table, { table: PORT });
assert(ask(a, { join: PORT, name: 'Ada' }).seat === 0, 'the first sits');
until('and the game knows', () => ask(a).seated);
ask(a, { say: [OPS.RUN, 2, 60] });
until('a run with two partners', () => ask(a).kinds === 'pcc-');
ask(b, { join: PORT, name: 'Bo' });
const seat = until('who comes takes a seat', () => { const s = ask(b); return s.seated && s.kinds[s.seat] === 'p' && s; }).seat;
const from = far(ask(table));
until('two bells ring', () => far(ask(table)) >= from + 2);
ask(b, { close: 1 });
until('the computer goes on for whoever went', () => ask(a).kinds[seat] === 'c');
const then = far(ask(table)), stuck = Date.now() + 40000; let told = 0;
until('and the bell rings on', () => far(ask(table)) > then || (Date.now() > stuck && !told++ && console.log('stands at', JSON.stringify([ask(table).at, ask(a).at]))));
const s = ask(table);
assert(s.stats.diverged === 0, 'all had the same game');
console.log(`RESULT a table of Bellcourt: court ${s.court}, bell ${s.bell}, ${JSON.stringify(ask(a).stats)}`);
for (const w of [a, b, table]) w.terminate();
