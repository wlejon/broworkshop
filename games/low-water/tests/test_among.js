// The page at a table with somebody else: words and pointing go both ways, are drawn, and alone there is nothing of it.
// @realtime
import { GO, WISH } from '../game.js';
const PORT = 29800 + Date.now() % 90, ask = (w, m = {}) => { let got = null; w.onmessage = (e) => { got = e.data; }; w.postMessage(m); const end = Date.now() + 8000; while (!got && Date.now() < end) { wallSleep(3); advanceTime(3); } assert(got, 'a worker answers'); return got; };
const until = (what, f) => { const end = Date.now() + 30000; let v; while (!(v = f()) && Date.now() < end) { wallSleep(15); advanceTime(17); } assert(v, what); return v; }, $ = (id) => document.getElementById(id);
advanceTime(50); assert($('talk').hidden && !page.among.company, 'alone there is nobody to talk to');
const table = new Worker('/app/tests/worker.js'), ada = new Worker('/app/tests/worker.js'); ask(table, { table: PORT }); assert(ask(ada, { join: PORT, name: 'Ada' }).seat === 0, 'Ada sits');
$('name').value = 'Bo'; $('where').value = `127.0.0.1:${PORT}`; $('join').click(); until('Bo sits', () => page.room.where !== 'here' && page.room.seat === 1); ask(ada, { say: [WISH, 3, 1, 0, 0] }); ask(ada, { say: [GO] }); until('a night begins', () => page.room.state.on); $('go').click(); until('the buttons are there', () => !$('talk').hidden && $('talk').querySelectorAll('button').length === 3);
[...$('talk').querySelectorAll('button')].find((b) => b.textContent === 'Wait').click(); until('Ada hears it', () => ask(ada).passed.some((p) => p.word === 'wait' && p.seat === 1));
$('view').dispatchEvent(new PointerEvent('pointerdown', { button: 2, clientX: innerWidth / 2, clientY: innerHeight / 2, bubbles: true })); const p = until('and sees where Bo points', () => ask(ada).passed.find((q) => q.point)).point; assert(p.x === 800 && p.y === 450 && p.on.startsWith('run'), JSON.stringify(p));
ask(ada, { pass: { word: 'go' } }); ask(ada, { pass: { point: { x: 500, y: 300, on: p.on } } }); until('Ada\'s word and finger arrive', () => page.among.talk.word(0) === 'go' && page.among.points.has(0)); advanceTime(30); screenshot('/tmp/am_1.png');
ask(ada, { pass: { point: { x: 'far', y: null } } }); ask(ada, { pass: { point: 7 } }); for (let i = 0; i < 20; i++) { wallSleep(10); advanceTime(17); } assert(page.among.points.get(0).x === 500, 'nonsense is left aside');
$('join').click(); until('alone again', () => page.room.where === 'here' && !page.among.company); for (const w of [ada, table]) w.terminate(); console.log('among: both ways');
