// Two people at a table: one comes later and goes in the middle of a turn; a partner of
// the computer's goes on for them, nobody waits, and all have the same game.
//   bro-headless --no-gpu --grant net games/hollowstair games/hollowstair/tests/test_table.js
// @realtime
import { MATES } from '/app/rules.js';
const PORT = 29800 + Date.now() % 90, worker = () => new Worker('/app/tests/worker.js');
const ask = (w, m = {}) => { let got = null; w.onmessage = (e) => { got = e.data; }; w.postMessage(m); const end = Date.now() + 8000; while (!got && Date.now() < end) { wallSleep(3); advanceTime(3); } assert(got, 'a worker answers'); return got; };
const until = (what, f) => { const end = Date.now() + 45000; let v; while (!(v = f()) && Date.now() < end) { wallSleep(20); advanceTime(20); } assert(v, what); return v; };
const table = worker(), a = worker(), b = worker(), who = (s) => s.seats.map((p) => (p.in ? (p.mate ? 'c' : 'p') : '-')).join('');

ask(table, { table: PORT });
assert(ask(a, { join: PORT, name: 'Ada' }).seat === 0, 'the first sits');
until('and the game knows', () => ask(a).seated);
ask(a, { say: [MATES, 1] });
until('a partner beside them', () => /^pc/.test(who(ask(a))));
ask(b, { join: PORT, name: 'Bo' });
const seat = until('who comes takes a seat', () => { const s = ask(b); return s.seated && who(s)[s.seat] === 'p' && s; }).seat;
let seen = '', turns = 0;
// (They play as chance has it: a game that goes on may take its time, one that stands still for 45 seconds may not.)
for (const won = () => seen && seen.floor > 1 && seen.seats[seat].laid > 0, late = Date.now() + 85000; !won(); turns++) {
    assert(Date.now() < late, 'they win a floor together: ' + turns + ' turns, ' + JSON.stringify(seen));
    until('the game goes on', () => { const s = ask(table), next = s.turn !== seen.turn || s.floor !== seen.floor || s.runs !== seen.runs; seen = s; return next || won(); });
}
ask(b, { close: 1 });
until('whoever goes holds nobody up', () => who(ask(a))[seat] !== 'p');
const f = ask(table);
until('and it goes on', () => { const s = ask(table); return s.floor > f.floor || s.runs > f.runs || s.turn > f.turn; });
const s = ask(table);
assert(s.stats.diverged === 0, 'all had the same game');
console.log('RESULT a table of Hollowstair: floor ' + s.floor + ', ' + JSON.stringify(ask(a).stats));
for (const w of [a, b, table]) w.terminate();
