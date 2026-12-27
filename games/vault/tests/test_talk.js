// The page at somebody else's table: it points at a bench, sees where the other points, and hears their word.
//   bro-headless --grant declared games/vault games/vault/tests/test_talk.js [-- <folder for pictures>]
// @realtime
import { WORDS } from '/lib/together/talk.js';
import { OPS } from '/app/rules.js';
const PORT = 29700 + Date.now() % 90, last = bro.app.argv.at(-1) || '', folder = last.startsWith('/') && !last.endsWith('.js') ? last : '';
const ask = (w, m = {}) => { let got = null; w.onmessage = (e) => { got = e.data; }; w.postMessage(m); const end = Date.now() + 8000; while (!got && Date.now() < end) { wallSleep(3); advanceTime(3); } assert(got, 'a worker answers'); return got; };
const until = (what, f) => { const end = Date.now() + 30000; let v; while (!(v = f()) && Date.now() < end) { wallSleep(8); advanceTime(8); flush(); } assert(v, what); return v; };
const $ = (id) => document.getElementById(id), table = new Worker('/app/tests/worker.js'), other = new Worker('/app/tests/worker.js');

assert(waitUntil(() => globalThis.vault, 60000), 'the page is there');
ask(table, { table: PORT }); ask(other, { join: PORT, name: 'Ada' });
until('the other has laid something', () => ask(other).players[0].laid > 2);
$('name').value = 'Bo'; $('where').value = '127.0.0.1:' + PORT; $('join').click();
const { ui, view } = vault;
until('the page sits at the table', () => vault.room && vault.room.seated && vault.state.players[ui.me].on);
const seat = ask(other).seat;
until('and has buttons for its words', () => document.querySelectorAll('#talk button').length === 1 + Object.keys(WORDS).length);
assert(!($('say').dataset.signs || '').includes('{hand} {to} {_}'), 'what happened before is no news');

ask(other, { pass: { point: { bench: 6 } } }); ask(other, { pass: { word: 'wait' } });
until('the other points, and says a word', () => ui.points.some((o) => o.by === seat && o.b === 6) && ui.word(seat) === 'Wait');
ask(other, { pass: { word: 'back' } }); until('what is to be taken back is what they pointed at', () => ui.points.some((o) => o.by === seat && o.b === 6 && o.text === 'Take this back'));
const [x, y] = view.toScreen(13.4, 1.7);
mouseMove(x, y); $('room').dispatchEvent(new MouseEvent('contextmenu', { clientX: x, clientY: y, button: 2, bubbles: true, cancelable: true }));
const choose = (text) => { const b = until('one can say ' + text, () => [...document.querySelectorAll('#wish button')].find((o) => o.textContent.includes(text) && !$('wish').hidden)); if (folder) { flush(); screenshot(`${folder}/vault-wish-${text.slice(0, 4)}.png`); } b.click(); };
choose('I take this one');
until('a right click says something about a bench', () => ui.points.some((o) => o.by === ui.me && o.b === 3 && o.text === 'I take this one'));
until('and the other hears of it', () => ask(other, { told: 1 }).some((m) => m && m.point && m.point.bench === 3 && m.point.say === 1));
// One asks for something on a beat, and shows a piece one holds.
const right = (x, y) => { mouseMove(x, y); $('room').dispatchEvent(new MouseEvent('contextmenu', { clientX: x, clientY: y, button: 2, bubbles: true, cancelable: true })); };
until('a quiet', () => vault.state.phase === 0 && vault.state.strikes.length); const { beat } = vault.state.strikes[0];
ask(other, { pass: { point: { beat } } }); until('the other asks for a beat', () => (ui.asks.get(seat)?.text || '').endsWith('please'));
let row = 0; for (let y = 200; y < innerHeight && view.rowAt(innerWidth - 40, y) !== beat; y += 5) row = y + 5; until('a quiet again', () => vault.state.phase === 0); right(innerWidth - 40, row + 8); choose('Coil');
until('a right click on a row asks for a piece', () => ask(other, { told: 1 }).some((m) => m && m.point && m.point.beat && m.point.kind === 3) && ui.asks.get(ui.me)?.text.startsWith('Coil '));
const held = vault.state.where.findIndex((w, id) => w === 100 + ui.me && view.pieceAt(id).seen), piece = view.pieceAt(held); right(piece.x, piece.y);
until('and on a piece of the hand shows it', () => ask(other, { told: 1 }).some((m) => m && m.point && m.point.have === held) && ui.asks.get(ui.me)?.text.startsWith('I have '));
if (folder) { flush(); screenshot(folder + '/vault-asks.png'); }
// Which bench one has a hand on is seen by the others, both ways.
until('one sees where the other is at work', () => { ask(other, { say: [OPS.HANDS, 8] }); return vault.state.phase === 0 && vault.state.holds[8]?.[0] === seat; }); if (folder) { flush(); screenshot(folder + '/vault-busy.png'); }
{
    // (A partner may take the piece away just before: then another is tried.)
    let a = null, lay = -1, since = -1e9;
    until('and the bench one takes a piece from is one\'s own', () => {
        if (vault.state.phase !== 0) return false;
        if (a && vault.state.holds[lay]?.[0] === ui.me) return true;
        if (Date.now() - since < 1500) return false;
        if (a) mouseUp(a.x + 14, a.y);
        const from = vault.state.where.findIndex((w, id) => w >= 0 && w < 10 && !vault.state.holds[w] && view.pieceAt(id).seen); if (from < 0) return false;
        since = Date.now(); a = view.pieceAt(from); lay = vault.state.where[from];
        mouseMove(a.x, a.y); mouseDown(a.x, a.y); mouseMove(a.x + 9, a.y); mouseMove(a.x + 14, a.y); return false;
    });
    mouseUp(a.x + 14, a.y);
}
// What one has between one's fingers is seen by the other on its way, and what they have by oneself.
until('a quiet', () => vault.state.phase === 0); const mine = vault.state.where.findIndex((w, id) => w === 100 + ui.me && view.pieceAt(id).seen), h = view.pieceAt(mine), [hx, hy] = view.toScreen(8, 6.4);
mouseMove(h.x, h.y); mouseDown(h.x, h.y); mouseMove(h.x + 9, h.y); mouseMove(hx, hy); until('one\'s own hand is told', () => ask(other, { told: 1 }).some((m) => m && m.hold && m.hold.ids[0] === mine && Math.abs(m.hold.x - 8) < 0.1)); mouseMove(h.x, h.y); mouseUp(h.x, h.y);
until('and that it is empty again', () => ask(other, { told: 1 }).findLast((m) => m && m.hold !== undefined).hold === null);
let theirs = -1; const [tx, ty] = view.toScreen(7, 6.3); until('a piece in the other\'s hand', () => { theirs = vault.state.phase === 0 ? vault.state.where.indexOf(100 + seat) : -1; if (theirs < 0) return false; ask(other, { pass: { hold: { ids: [theirs], x: 7, y: 6.3 } } }); const a = view.pieceAt(theirs); return a.seen && Math.hypot(a.x - tx, a.y - ty) < 6; }); if (folder) { flush(); screenshot(folder + '/vault-hand.png'); }
const says = () => document.querySelector('.comings').textContent;
until('one reads who is there', () => says().includes('+ Ada')); const talks = () => document.querySelector('.talk').getBoundingClientRect().height > 0; assert(talks(), 'and has words for them');
if (folder) { flush(); screenshot(folder + '/vault-talk.png'); }
// Whoever comes back in the middle of a night reads how far the others are.
let pressed = 0;
until('the second bell', () => { if (Date.now() - pressed < 700) return false; pressed = Date.now(); if (vault.state.phase === 0 && !vault.state.players[ui.me].done && !vault.state.players[ui.me].plan.length) $('done').click(); if (vault.state.phase === 3) document.querySelector('.door')?.click(); return vault.state.round > 1; });
$('out').click(); $('join').click(); until('up from the table', () => !vault.room); $('join').click();
until('and down again', () => vault.room && vault.room.seated && ($('say').dataset.signs || '').startsWith('Ada + You    {lock}')); if (folder) { flush(); screenshot(folder + '/vault-late-join.png'); }
ask(other, { close: 1 }); other.terminate();
until('and who has gone', () => says().includes('− Ada')); until('among computers nothing is said', () => !talks());
const banked = vault.state.players[ui.me].bank; table.terminate();
until('when the table is gone the night goes on here', () => vault.room && vault.room.where === 'here' && $('say').textContent.startsWith('The table is gone'));
{ const s = vault.state, { frame } = s; assert($('start').hidden && s.players[ui.me].on && s.players[ui.me].bank >= banked, 'with what one had'); until('and moves', () => vault.state.frame > frame + 20); }
console.log('RESULT the page points and is pointed to');
