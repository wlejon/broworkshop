// The page at somebody else's table: it points at a stone, sees where the other points, and hears their word.
//   bro-headless --grant declared games/bellcourt games/bellcourt/tests/test_talk.js [-- <folder for pictures>]
// @realtime
const PORT = 29600 + Date.now() % 90, last = bro.app.argv.at(-1) || '', folder = last.startsWith('/') && !last.endsWith('.js') ? last : '';
const ask = (w, m = {}) => { let got = null; w.onmessage = (e) => { got = e.data; }; w.postMessage(m); const end = Date.now() + 8000; while (!got && Date.now() < end) { wallSleep(3); advanceTime(3); } assert(got, 'a worker answers'); return got; };
const until = (what, f) => { const end = Date.now() + 30000; let v; while (!(v = f()) && Date.now() < end) { wallSleep(8); advanceTime(8); flush(); } assert(v, what); return v; };
const $ = (id) => document.getElementById(id), table = new Worker('/app/tests/worker.js'), other = new Worker('/app/tests/worker.js');

assert(waitUntil(() => globalThis.bellcourt, 60000), 'the page is there');
ask(table, { table: PORT }); ask(other, { join: PORT, name: 'Ada' });
$('name').value = 'Bo'; $('where').value = '127.0.0.1:' + PORT; $('join').click();
const { ui, view } = bellcourt;
until('the page sits at the table', () => bellcourt.room && bellcourt.room.seated && bellcourt.state.players[ui.me].on);
const seat = ask(other).seat;
until('and has buttons for its words', () => document.querySelectorAll('#talk button').length === 3);

ask(other, { pass: { point: { square: 22 } } }); ask(other, { pass: { word: 'wait' } });
until('the other points, and says a word', () => ui.points.some((o) => o.by === seat && o.square === 22) && ui.word(seat) === 'Wait');
const free = () => { const s = bellcourt.state; for (let k = 40; k < 63; k++) if (![...s.masks, ...s.players, ...s.lamps].some((o) => o.y * 9 + o.x === k || o.y * 9 + o.x === k + 9)) return k; return 0; };
const square = free(), [x, y] = view.centre(square % 9, Math.floor(square / 9));
mouseMove(x, y); $('court').dispatchEvent(new MouseEvent('contextmenu', { clientX: x, clientY: y, button: 2, bubbles: true, cancelable: true }));
until('a right click points', () => ui.points.some((o) => o.by === ui.me && o.square === square));
until('and the other hears of it', () => ask(other, { told: 1 }).some((m) => m && m.point && m.point.square === square));
const says = () => document.querySelector('.comings').textContent;
until('one reads who is there', () => says().includes('Ada is here'));
if (folder) { flush(); screenshot(folder + '/bell-talk.png'); }
ask(other, { close: 1 }); other.terminate();
until('and who has gone', () => says().includes('Ada has got up: the computer goes on'));
table.terminate();
console.log('RESULT the page points and is pointed to');
