// People come to a table and go while the game is on: each one's commands arrive,
// what they had is theirs when they come back, and nobody else notices anything.
// @realtime
import { Room } from '/lib/together/room.js';
import { game } from '/lib/together/tests/tiny.js';

const PORT = 29400 + Date.now() % 400;
const alone = new Room(game, { name: 'Solo' });
alone.say([5, 6, 7]);
for (let i = 0; i < 10; i++) alone.once(1);
assert(alone.state.sums[0] === 18 && alone.state.at[0] === 10, 'alone it works without a net');

const ask = (w, m) => { let got = null; w.onmessage = (e) => { got = e.data; }; w.postMessage(m); const end = Date.now() + 8000; while (!got && Date.now() < end) { wallSleep(3); advanceTime(3); } assert(got, 'an answer to ' + JSON.stringify(m)); return got || {}; };
const until = (what, f) => { const end = Date.now() + 15000; let v; while (!(v = f()) && Date.now() < end) { wallSleep(15); advanceTime(15); } assert(v, what); return v; };
const table = new Worker('/lib/together/tests/table_worker.js');
ask(table, { port: PORT });
const player = () => new Worker('/lib/together/tests/player_worker.js');
const [a, b, c, d] = [player(), player(), player(), player()];
const state = (w) => ask(w, {}).state;

assert(ask(a, { join: PORT, name: 'Ada' }).seat === 0, 'the first sits');
until('and the game knows', () => ask(a, {}).seated);
ask(a, { say: [1, 2, 3, 4], held: 1 });
ask(b, { join: PORT, name: 'Bo', bad: 1 });
until('the second sits in a game going on', () => ask(b, {}).seated);
ask(b, { pass: { word: 'psst' }, to: 0 });
until('one seat can tell another something', () => ask(a, {}).passed.join() === '1:psst');
until('and has what happened before', () => state(b).sums[0] === 10);
for (let i = 0; i < 12; i++) ask(b, { say: [i, 1, 1] });
until('all commands come over a bad line', () => state(a).sums[1] === 90 && state(b).sums[1] === 90 && ask(table, {}).state.sums[1] === 90);
ask(c, { join: PORT, name: 'Ada' });
until('two of one name are told apart', () => state(a).who[2] === 'Ada 2');
assert(/3 seats/.test(ask(d, { join: PORT, name: 'Di' }).why), 'a fourth is told that it is full');
ask(a, { pass: { word: 'all' }, to: null });
until('or all the others', () => ask(b, {}).passed.join() === '0:all' && ask(c, {}).passed.join() === '0:all');
assert(ask(a, {}).passed.length === 1, 'and not itself');

const before = state(a).at[0];
ask(b, { close: 1 });
until('the going is part of the game', () => state(a).went.join() === 'Bo:90');
until('and the others are told of it', () => ask(a, {}).passed.at(-1) === '1 gone');
const t0 = Date.now(), f0 = state(a).frame;
wallSleep(1000); advanceTime(1000);
const ran = (state(a).frame - f0) / ((Date.now() - t0) / 1000);
assert(ran > 50 && ran < 70, 'the others play on at full speed: ' + ran.toFixed(1));
assert(state(a).at[0] > before, 'and keep moving');
ask(d, { join: PORT, name: 'Bo' });
until('who comes back has what was theirs', () => { const s = ask(d, {}); return s.seated && s.state.sums[s.seat] === 90; });
ask(d, { say: [10] });
until('and their commands count from there', () => state(a).sums[1] === 100);
ask(d, { close: 1 });
until('Bo goes once more', () => state(a).went.length === 2);
ask(d, { join: PORT, name: 'Bo', kept: { sum: 7 } });
until('what somebody brings along counts before what the table remembers', () => { const o = ask(d, {}); return o.seated && o.state.sums[o.seat] === 7; });
c.terminate();
until('who is cut off goes too', () => state(a).who[2] === '');
const end = ask(table, {});
assert(end.stats.diverged === 0, 'all had the same game');
console.log('PASS room: ' + end.lines.join('; ') + '; frame ' + end.stats.frame);
// The table goes: whoever sat there plays on from where it was, alone.
const had = state(a); table.terminate();
until('one goes on without a table', () => ask(a, {}).where === 'here');
const now = state(a); assert(now.frame >= had.frame && now.sums[0] === had.sums[0] && now.who.filter(Boolean).join() === 'Ada', 'with what was theirs, and the others gone: ' + JSON.stringify(now.who));
ask(a, { say: [100] }); until('and what they do still counts', () => state(a).sums[0] === had.sums[0] + 100);
for (const w of [a, b, d]) w.terminate();
