// Two people at a table with mates: one goes while the sea is out, comes back, and all have the same game.
// @realtime
import { GO, READY, WISH } from '../game.js';
const PORT = 29900 + Date.now() % 90, ask = (w, m = {}) => { let got = null; w.onmessage = (e) => { got = e.data; }; w.postMessage(m); const end = Date.now() + 8000; while (!got && Date.now() < end) { wallSleep(3); advanceTime(3); } assert(got, 'a worker answers'); return got; };
const until = (what, f) => { const end = Date.now() + 40000; let v; while (!(v = f()) && Date.now() < end) { wallSleep(20); advanceTime(20); } assert(v, what); return v; }, worker = () => new Worker('/app/tests/worker.js');
const table = worker(), a = worker(), b = worker(); ask(table, { table: PORT }); assert(ask(a, { join: PORT, name: 'Ada' }).seat === 0, 'the first sits'); ask(a, { say: [WISH, 3, 1, 1] }); ask(a, { say: [GO] });
until('a night begins, with two mates', () => { const s = ask(a); return s.nights === 1 && s.here.join() === '1,1,1,0'; });
ask(b, { join: PORT, name: 'Bo' }); until('who comes is one more, both mates stay', () => { const s = ask(b); return s.seated && s.seat === 1 && s.here.join() === '1,1,1,1'; });
until('somebody brings something home', () => ask(table).bank.some((v) => v > 0)); const t0 = Date.now(), f0 = ask(a).f; wallSleep(3000); advanceTime(3000); const speed = (ask(a).f - f0) / ((Date.now() - t0) / 1000); assert(speed > 54 && speed < 66, `the sea keeps its pace: ${speed.toFixed(1)}`);
const had = ask(table).bank[1]; ask(b, { close: 1 }); until('a mate takes over, and nothing is lost', () => { const s = ask(a); return s.who[1] === '' && s.here.join() === '1,1,1,0' && s.bank[1] >= had; });
until('the sea is home, and the wall is built by mates and people alike', () => ask(a).phase === 'wall');
until('a mate lays something', () => ask(a).laid.some((v) => v > 0)); wallSleep(2500); advanceTime(2500); assert(ask(a).at === -1, 'the wave waits for the players'); ask(a, { say: [READY, 1] }); until('and comes when they say so', () => ask(a).at === 1); wallSleep(2500); advanceTime(2500); assert(ask(a).at === 1, 'and waits again before the next strike');
const s = ask(table); assert(s.stats.diverged === 0, 'all had the same game'); console.log(`low water at a table: tide ${s.tide}, a player's line is busy ${(ask(a).busy * 100).toFixed(1)} % of the time; ${JSON.stringify(ask(a).stats)}`); for (const w of [a, b, table]) w.terminate();
