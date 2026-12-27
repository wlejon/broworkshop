// Two people at a table of Gustwork, one of whom comes late and goes early; and the page sits down there too.
//   bro-headless --grant declared games/gustwork games/gustwork/tests/test_table.js
// @realtime
const PORT = 29800 + Date.now() % 90, worker = () => new Worker('/app/tests/worker.js');
const ask = (w, m = {}) => { let got = null; w.onmessage = (e) => { got = e.data; }; w.postMessage(m); const end = Date.now() + 8000; while (!got && Date.now() < end) { wallSleep(3); advanceTime(3); } assert(got, 'a worker answers'); return got; };
const until = (what, f) => { const end = Date.now() + 60000; let v; while (!(v = f()) && Date.now() < end) { wallSleep(12); advanceTime(12); flush(); } assert(v, what); return v; };
const $ = (id) => document.getElementById(id), table = worker(), a = worker(), b = worker();
ask(table, { table: PORT });
assert(ask(a, { join: PORT, name: 'Ada' }).seat === 0, 'the first sits');
until('and the game knows', () => ask(a).seated);
ask(b, { join: PORT, name: 'Bo' });
const seat = until('who comes takes a seat', () => { const s = ask(b); return s.seated && s.kinds[s.seat] === 'p' && s; }).seat, far = ask(table).far;
until('a gust goes by with both', () => ask(table).far > far);
ask(b, { close: 1 });
until('the computer goes on for whoever went', () => ask(a).kinds[seat] === 'c');
assert(waitUntil(() => globalThis.gustwork, 60000), 'the page is there');
$('name').value = 'Cid'; $('where').value = '127.0.0.1:' + PORT; $('join').click();
until('the page sits at the table', () => gustwork.room && gustwork.room.where !== 'here' && gustwork.room.seated && gustwork.state.players[gustwork.room.seat].on);
const from = gustwork.state.gust; until('and plays along', () => { if (!gustwork.state.players[gustwork.room.seat].done && gustwork.state.phase === 0) $('done').click(); return gustwork.state.gust > from || gustwork.state.phase === 2; });
assert($('side').textContent.includes('Ada'), 'it says who is there');
for (const w of [table, a]) assert(!(ask(w).stats?.desyncs > 0), 'nobody\'s game came apart');
console.log('PASS  at a table');
