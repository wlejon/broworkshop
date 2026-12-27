// Two people at a table with partners: one comes later, goes in the middle, and all have the same game.
//   bro-headless --no-gpu --grant declared games/vault games/vault/tests/test_table.js
// @realtime
import { NIGHT } from "/app/game.js";

const PORT = 29700 + Date.now() % 90, worker = () => new Worker('/app/tests/worker.js');
const ask = (w, m = {}) => { let got = null; w.onmessage = (e) => { got = e.data; }; w.postMessage(m); const end = Date.now() + 8000; while (!got && Date.now() < end) { wallSleep(3); advanceTime(3); } assert(got, 'a worker answers'); return got; };
const until = (what, f) => { const end = Date.now() + 60000; let v; while (!(v = f()) && Date.now() < end) { wallSleep(20); advanceTime(20); } assert(v, what); return v; };
const table = worker(), a = worker(), b = worker(), kinds = (s) => s.players.map((p) => (p.on ? (p.computer ? 'c' : 'p') : '-')).join('');

ask(table, { table: PORT });
assert(ask(a, { join: PORT, name: 'Ada' }).seat === 0, 'the first sits');
until('and the game knows', () => ask(a).seated);
ask(a, { say: [NIGHT, 2, 80] });
until('a night with two partners', () => kinds(ask(a)) === 'pcc-');
ask(b, { join: PORT, name: 'Bo' });
until('who comes takes a seat', () => { const s = ask(b); return s.seated && kinds(s)[s.seat] === 'p'; });
const seat = ask(b).seat;
until('they get through the first round', () => ask(table).round >= 2);
const t0 = Date.now(), f0 = ask(a).frame;
wallSleep(2500); advanceTime(2500);
const speed = (ask(a).frame - f0) / ((Date.now() - t0) / 1000);
assert(speed > 54 && speed < 66, `the game keeps its pace: ${speed.toFixed(1)}`);
const had = ask(table).players[seat].bank;
ask(b, { close: 1 });
until('the computer goes on for them, and nothing is lost', () => { const s = ask(a); return kinds(s)[seat] === 'c' && s.players[seat].bank >= had; });
until('and the others play on', () => ask(table).round >= 3);
const s = ask(table);
assert(s.stats.diverged === 0, 'all had the same game');
console.log(`RESULT a table of the Vault: round ${s.round}, ${speed.toFixed(1)} frames a second, ${JSON.stringify(ask(a).stats)}`);
for (const w of [a, b, table]) w.terminate();
