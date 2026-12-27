// Two people at a table of Ghost Supper, one of whom comes late and goes early; and the page sits down there too.
//   bro-headless --no-gpu --grant declared games/ghost-supper games/ghost-supper/tests/test_table.js [-- <folder for pictures>]
// @realtime
import { OPS } from "/app/rules.js";

const PORT = 29600 + Date.now() % 90, worker = () => new Worker('/app/tests/worker.js'), last = bro.app.argv.at(-1) || '', folder = last.startsWith('/') && !last.endsWith('.js') ? last : '';
const ask = (w, m = {}) => { let got = null; w.onmessage = (e) => { got = e.data; }; w.postMessage(m); const end = Date.now() + 8000; while (!got && Date.now() < end) { wallSleep(3); advanceTime(3); } assert(got, 'a worker answers'); return got; };
const until = (what, f) => { const end = Date.now() + 90000; let v; while (!(v = f()) && Date.now() < end) { wallSleep(12); advanceTime(12); flush(); } if (!v) throw new Error('not so: ' + what); return v; };
const $ = (id) => document.getElementById(id), table = worker(), a = worker(), b = worker(), far = (s) => s.runs * 100 + s.night;

ask(table, { table: PORT });
until('the first sits', () => { const s = ask(a, { join: PORT, name: 'Ada' }); return s.seat === 0; });
until('and the game knows', () => ask(a).seated);
ask(a, { say: [OPS.RUN, 2, 40] });
until('a festival with two partners', () => ask(a).kinds === 'p---cc--');
ask(b, { join: PORT, name: 'Bo' });
until('who comes takes over from a partner', () => ask(b).kinds === 'pp---c--');
const from = far(ask(table)); until('a night goes by', () => far(ask(table)) > from);
ask(b, { close: 1 });
until('the computer goes on for whoever goes', () => ask(table).kinds === 'pc---c--');

// The page sits down.
$('name').value = 'Cid'; $('where').value = '127.0.0.1:' + PORT; $('join').click();
const seat = until('the page is at the table', () => supper.room && supper.room.seated && supper.state.players[supper.ui.me].on && supper.ui.me + 1) - 1;
until('it says who is there', () => document.querySelector('.comings').textContent.includes('Ada is here'));
assert(!$('acts').hidden && $('start').hidden, 'and one can act');
until('a day', () => supper.state.phase === 0 && (supper.state.t > 60 || supper.state.night < 2) && !supper.state.players[seat].late);
if (folder) { flush(); screenshot(folder + '/supper-table.png'); }
ask(a, { pass: { point: { of: seat, at: 10 } } });
until('one is pointed at a plot', () => supper.ui.points.some((o) => o.by === 0 && o.of === seat && o.at === 10));
ask(a, { pass: { word: 'back' } }); until('"Take that back" is about what they have just pointed at', () => $('say').textContent.includes('take back what was done where they point'));
{ const end = performance.now() + 12500; while (performance.now() < end) { wallSleep(50); advanceTime(50); } }
$('gong').click(); until('the gong is heard by all', () => supper.state.players[seat].gong);
ask(a, { pass: { word: 'back' } }); until('and what is to be taken back is named', () => $('say').textContent.includes('asks you to take back a stroke of the gong'));
$('done').click(); if (!supper.state.players[seat].done) { flush(); advanceTime(30); if (document.getElementById('say').textContent.includes('Press once more')) $('done').click(); }
until('and the night comes', () => supper.state.phase !== 0);
$('out').click(); $('join').click(); assert($('table-says').textContent.startsWith('You have left the table'), 'one leaves it: ' + $('table-says').textContent);
until('and the computer goes on', () => ask(table).kinds[seat] === 'c');
$('join').click(); until('and one comes back', () => supper.room && supper.room.seated && ask(table).kinds[seat] === 'p');
ask(a, { close: 1 }); table.terminate();
until('when the table is gone it goes on here', () => supper.room && supper.room.where === 'here');
const { night, phase, t } = supper.state; until('and time with it', () => supper.state.t !== t || supper.state.night !== night || supper.state.phase !== phase);
console.log('RESULT people come and go, and nothing is lost');
