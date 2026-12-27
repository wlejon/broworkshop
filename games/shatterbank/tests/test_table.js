// Two people at a table of Shatterbank, one of whom comes late and goes early; and the page sits down there too.
//   bro-headless --no-gpu --grant declared games/shatterbank games/shatterbank/tests/test_table.js [-- <folder for pictures>]
// @realtime
import { OPS } from "/app/rules.js";

const PORT = 29400 + Date.now() % 90, worker = () => new Worker('/app/tests/worker.js'), last = bro.app.argv.at(-1) || '', folder = last.startsWith('/') && !last.endsWith('.js') ? last : '';
const ask = (w, m = {}) => { let got = null; w.onmessage = (e) => { got = e.data; }; w.postMessage(m); const end = Date.now() + 8000; while (!got && Date.now() < end) { wallSleep(3); advanceTime(3); } assert(got, 'a worker answers'); return got; };
const until = (what, f) => { const end = Date.now() + 60000; let v; while (!(v = f()) && Date.now() < end) { wallSleep(12); advanceTime(12); flush(); } assert(v, what); return v; };
const $ = (id) => document.getElementById(id), table = worker(), a = worker(), b = worker(), far = (s) => s.runs * 100 + s.bell;

ask(table, { table: PORT });
assert(ask(a, { join: PORT, name: 'Ada' }).seat === 0, 'the first sits');
until('and the game knows', () => ask(a).seated);
ask(a, { say: [OPS.RUN, 2, 40] });
until('a night with two partners', () => ask(a).kinds === 'pcc-');
ask(b, { join: PORT, name: 'Bo' });
const seat = until('who comes takes a seat', () => { const s = ask(b); return s.seated && s.kinds[s.seat] === 'p' && s; }).seat;
const from = far(ask(table));
until('two bells ring', () => far(ask(table)) >= from + 2);
ask(b, { close: 1 });
until('the computer goes on for whoever went', () => ask(a).kinds[seat] === 'c');
// The page sits down as well.
assert(waitUntil(() => globalThis.shatterbank, 60000), 'the page is there');
$('name').value = 'Cid'; $('where').value = '127.0.0.1:' + PORT; $('join').click();
const { ui, view } = shatterbank;
until('the page sits at the table', () => shatterbank.room && shatterbank.room.seated && shatterbank.state.players[ui.me].on && !shatterbank.state.players[ui.me].computer);
ask(a, { pass: { point: { tile: 30 } } }); ask(a, { pass: { word: 'wait' } });
until('sees where another points, and what they say', () => ui.points.some((o) => o.tile === 30) && ui.word(0) === 'Wait');
const [x, y] = view.centre(40); $('floor').dispatchEvent(new MouseEvent('contextmenu', { clientX: x, clientY: y, button: 2, bubbles: true, cancelable: true }));
until('and points by a right click', () => ask(a, { told: 1 }).some((m) => m && m.point && m.point.tile === 40));
{ const [fx, fy] = view.centre(31), right = (kind, px, py) => $('floor').dispatchEvent(new PointerEvent(kind, { clientX: px, clientY: py, button: 2, bubbles: true })); right('pointerdown', fx, fy); right('pointerup', x, y); }
until('and from one tile to another by a drag', () => ask(a, { told: 1 }).some((m) => m && m.point && m.point.tile === 40 && m.point.from === 31));
ask(a, { pass: { hold: { from: 30, to: 31 } } }); until('what another has picked up is seen', () => ui.hands.some((o) => o.by === 0 && o.from === 30 && o.to === 31));
if (folder) { flush(); screenshot(folder + '/shatter-hands.png'); }
// Another wants a new night: it stays on the screen until it is answered.
ask(a, { say: [OPS.RUN, 2, 40] });
until('one is asked, with three answers', () => document.querySelectorAll('.asking button').length === 3);
if (folder) { flush(); screenshot(folder + '/shatter-asked.png'); }
document.querySelectorAll('.asking button')[1].click(); until('after this one', () => document.querySelector('.asking p')?.textContent.startsWith('After this one'));
if (folder) { flush(); screenshot(folder + '/shatter-table.png'); }
$('out').click(); assert(!$('start').hidden && !$('resume').hidden, 'the menu'); $('resume').click(); assert($('start').hidden && !$('acts').hidden && shatterbank.room.seated, 'and on with the night');
$('out').click(); $('join').click(); assert($('table-says').textContent.startsWith('You have left the table'), 'one leaves it there');
until('and the computer goes on', () => !ask(a).kinds.slice(1).includes('p'));
// Two houses against each other: who comes takes the computer's place in the other one.
ask(a, { say: [OPS.RUN, 0, 40, 1] });
until('one against one, the other a computer', () => { const s = ask(a); return s.kinds === 'p---' && s.theirs === 'c---'; });
const d = worker(); ask(d, { join: PORT, name: 'Dee' });
until('who comes is in the other house', () => { const s = ask(d); return s.seated && s.kinds === 'p---' && s.theirs === '-p--'; });
const now = far(ask(table)); until('and their bells ring', () => far(ask(table)) >= now + 2);
ask(d, { close: 1 }); until('and the computer goes on there', () => ask(a).theirs === '-c--'); d.terminate();
const s = ask(table);
assert(s.stats.diverged === 0, 'all had the same game');
console.log(`RESULT a table of Shatterbank: bell ${s.bell}, ${JSON.stringify(ask(a).stats)}`);
for (const w of [a, b, table]) w.terminate();
