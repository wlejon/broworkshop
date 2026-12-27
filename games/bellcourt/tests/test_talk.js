// The page at somebody else's table: it points at a stone, sees where the other points, and hears their word.
//   bro-headless --grant declared games/bellcourt games/bellcourt/tests/test_talk.js [-- <folder for pictures>]
// @realtime
import { approach, stands, TURN } from '/app/court.js';
import { OPS } from '/app/rules.js';
import { WORDS } from '/lib/together/talk.js';

const PORT = 29600 + Date.now() % 90, last = bro.app.argv.at(-1) || '', folder = last.startsWith('/') && !last.endsWith('.js') ? last : '';
const ask = (w, m = {}) => { let got = null; w.onmessage = (e) => { got = e.data; }; w.postMessage(m); const end = Date.now() + 8000; while (!got && Date.now() < end) { wallSleep(3); advanceTime(3); } assert(got, 'a worker answers'); return got; };
const until = (what, f) => { const end = Date.now() + 30000; let v; while (!(v = f()) && Date.now() < end) { wallSleep(8); advanceTime(8); flush(); } assert(v, what); return v; };
const $ = (id) => document.getElementById(id), table = new Worker('/app/tests/worker.js'), other = new Worker('/app/tests/worker.js');

assert(waitUntil(() => globalThis.bellcourt, 60000), 'the page is there');
ask(table, { table: PORT }); ask(other, { join: PORT, name: 'Ada', still: true });
$('name').value = 'Bo'; $('where').value = '127.0.0.1:' + PORT; $('join').click();
const { ui, view } = bellcourt;
until('the page sits at the table', () => bellcourt.room && bellcourt.room.seated && bellcourt.state.players[ui.me].on);
const seat = ask(other).seat;
// (Yes and No are only for a game that asks questions.)
until('and has buttons for its words', () => document.querySelectorAll('#talk button').length === Object.keys(WORDS).length - 1);

ask(other, { pass: { point: { square: 22 } } }); ask(other, { pass: { word: 'wait' } });
until('the other points, and says a word', () => ui.points.some((o) => o.by === seat && o.square === 22) && ui.word(seat) === 'Wait');
const free = () => { const s = bellcourt.state; for (let k = 40; k < 63; k++) if (![...s.masks, ...s.players, ...s.lamps].some((o) => o.y * 9 + o.x === k || o.y * 9 + o.x === k + 9)) return k; return 0; };
const square = free(), [x, y] = view.centre(square % 9, Math.floor(square / 9));
mouseMove(x, y); $('court').dispatchEvent(new MouseEvent('contextmenu', { clientX: x, clientY: y, button: 2, bubbles: true, cancelable: true }));
until('a right click points', () => ui.points.some((o) => o.by === ui.me && o.square === square));
until('and the other hears of it', () => ask(other, { told: 1 }).some((m) => m && m.point && m.point.square === square));
// A deed is proposed on a button about a mask, both ways.
const target = bellcourt.state.masks[0]; ask(other, { say: [OPS.ASK, TURN, target.id, 1, stands(target), 0] });
until('the other asks for a deed', () => ui.asks.some((o) => o.by === seat && o.id === target.id && o.deed === 1));
if (folder) { flush(); screenshot(folder + '/bell-proposed.png'); }
{
    const down = (x, y) => $('court').dispatchEvent(new PointerEvent('pointerdown', { clientX: x, clientY: y, button: 0, bubbles: true })), spot = () => { for (let a = 0; a < innerWidth; a += 12) for (let b = 0; b < innerHeight; b += 12) if (view.askAt(a, b)) return [a, b]; return null; };
    down(...until('its sign can be found', spot)); assert(ui.chosen === target.id && ui.hint && ui.hint.deed === TURN && $('say').dataset.said.startsWith('Ada: {cw}{'), 'a click on it brings up the buttons, and says whose wish it is: ' + $('say').textContent);
    for (let i = 0; i < 12; i++) { wallSleep(8); advanceTime(16); flush(); } if (folder) screenshot(folder + '/bell-asked.png'); ui.chosen = -1; ui.hint = null;
}
ui.chosen = target.id; const b = until('the buttons stand about a mask', () => view.buttons()[0]), before = JSON.stringify(bellcourt.state.masks);
mouseMove(b.x, b.y); $('court').dispatchEvent(new MouseEvent('contextmenu', { clientX: b.x, clientY: b.y, button: 2, bubbles: true, cancelable: true }));
until('a right click on a button asks for it', () => ui.asks.some((o) => o.by === ui.me && o.id === target.id && o.deed === b.deed));
assert(JSON.stringify(bellcourt.state.masks) === before && ui.chosen === -1, 'and does nothing itself');
{
    const m = bellcourt.state.masks.at(-1), [mx, my] = view.centre(m.x, m.y), right = () => $('court').dispatchEvent(new MouseEvent('contextmenu', { clientX: mx, clientY: my, button: 2, bubbles: true, cancelable: true }));
    mouseMove(mx, my); right(); until('a right click on a mask says one takes it', () => bellcourt.state.takes[ui.me] === m.id);
    for (let i = 0; i < 60; i++) { wallSleep(8); advanceTime(16); flush(); } if (folder) screenshot(folder + '/bell-takes.png');
    right(); until('and a second one takes that back', () => !bellcourt.state.takes[ui.me]);
}
{
    // While the buttons stand about a mask the other turns it: they go, a click on its way does nothing, and the proposal that was made of it goes too.
    const s = () => bellcourt.state, other_ = s().players[seat], both = s().masks.filter((m) => approach(s(), other_, TURN, m)), target = both.find((m) => approach(s(), s().players[ui.me], TURN, m)) || both[0], mask = () => s().masks.find((m) => m.id === target.id), at = target && stands(target), near = target && approach(s(), other_, TURN, target);
    assert(near, 'the other can get to a mask');
    {
        ask(other, { say: [OPS.ASK, TURN, target.id, 3, at, 0] }); until('the other asks for it', () => ui.asks.some((o) => o.by === seat && o.id === target.id && o.turn === 3));
        ui.chosen = target.id; const c = until('the buttons stand', () => view.buttons().find((q) => q.id === target.id)), spot = { x: c.x, y: c.y }, had = JSON.stringify([s().players[ui.me].x, s().players[ui.me].y, s().players[ui.me].deeds, s().players[ui.me].steps]);
        if (near.steps) ask(other, { say: [OPS.WALK, near.x, near.y] }); ask(other, { say: [OPS.DEED, TURN, target.id, 1] });
        until('the other turns it', () => stands(mask()) !== at); until('the buttons go', () => ui.chosen === -1); const now = stands(mask());
        $('court').dispatchEvent(new PointerEvent('pointerdown', { clientX: spot.x, clientY: spot.y, button: 0, bubbles: true })); for (let i = 0; i < 30; i++) { wallSleep(8); advanceTime(8); flush(); }
        assert(stands(mask()) === now && JSON.stringify([s().players[ui.me].x, s().players[ui.me].y, s().players[ui.me].deeds, s().players[ui.me].steps]) === had, 'and a late click does nothing: ' + $('say').textContent);
        assert(!ui.asks.some((o) => o.id === target.id), 'what is done is no longer asked for');
        // The mask says who has turned it, and the same thought a moment later is asked about once.
        assert(ui.lately.get(target.id)?.by === seat, 'the mask is marked as turned by the other');
        for (let i = 0; i < 12; i++) { wallSleep(8); advanceTime(16); flush(); } if (folder) screenshot(folder + '/bell-lately.png');
        ui.lately.get(target.id).at = performance.now(); ui.chosen = target.id; until('the buttons stand again', () => view.buttons().some((q) => q.id === target.id)); const again = view.buttons().find((q) => q.id === target.id && q.ok);
        if (!again) console.log('(the page cannot get to that mask in this court: asking once is not tried)'); else {
        const hit = () => $('court').dispatchEvent(new PointerEvent('pointerdown', { clientX: again.x, clientY: again.y, button: 0, bubbles: true })), deeds = s().players[ui.me].deeds;
        mouseMove(again.x, again.y); for (let i = 0; i < 150; i++) { wallSleep(2); advanceTime(2); } hit(); for (let i = 0; i < 20; i++) { wallSleep(8); advanceTime(8); flush(); }
        assert(s().players[ui.me].deeds === deeds && $('say').textContent.includes('Again?'), 'the first click asks: ' + $('say').textContent);
        hit(); until('the second does it', () => s().players[ui.me].deeds === deeds - 1); }
    }
}
// Out to the first page and in again.
$('out').click(); assert(!$('start').hidden && !$('resume').hidden, 'the menu'); $('resume').click(); assert($('start').hidden && !$('acts').hidden && bellcourt.room.seated, 'and on with the run');
const says = () => document.querySelector('.comings').textContent;
until('one reads who is there', () => says().includes('+ Ada')); const talks = () => document.querySelector('.talk').getBoundingClientRect().height > 0; assert(talks(), 'and has words for them');
if (folder) { flush(); screenshot(folder + '/bell-talk.png'); }
ask(other, { close: 1 }); other.terminate();
until('and who has gone', () => says().includes('− Ada')); until('among computers nothing is said', () => !talks());
const had = bellcourt.state.points; table.terminate();
until('when the table is gone the run goes on here', () => bellcourt.room && bellcourt.room.where === 'here' && $('say').textContent.startsWith('The table is gone'));
{ const s = bellcourt.state, { frame } = s; assert($('start').hidden && s.points >= had && s.players[ui.me].on && !s.players[ui.me].computer, 'with what one had'); until('and moves', () => bellcourt.state.frame > frame + 20); }
console.log('RESULT the page points and is pointed to');
