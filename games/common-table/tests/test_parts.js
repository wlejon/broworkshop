// What is whole counts at once, whatever lies unfinished besides.
import { Draft } from '/lib/together/draft.js';
import { game } from '/app/main.js';
const p = (n, c, copy = 0) => copy * 36 + c * 9 + n - 1;
const table = [[p(2, 0), p(3, 0), p(4, 0), p(5, 0)], [p(7, 0), p(7, 1), p(7, 2)]];
const hand = [p(1, 3), p(2, 3), p(3, 3), p(9, 1), p(5, 1), p(5, 2), p(7, 3), p(8, 3)];
const d = new Draft();
d.sets = [[p(9, 1)], [p(1, 3), p(2, 3), p(3, 3)]];
assert(JSON.stringify(d.part(table, hand)) === JSON.stringify([d.sets[1]]), 'a good set lands beside an unfinished one');
d.sets = [[p(9, 1), p(8, 3)], [p(5, 0), p(5, 1), p(5, 2)]];
assert(d.part(table, hand)[0] === d.sets[1], 'also one that takes from the table');
d.sets = [[p(3, 0), p(9, 1)], [p(5, 0), p(5, 1), p(5, 2)]];
assert(d.part(table, hand)[0] === d.sets[1], 'even from a set that is being taken apart besides');
d.sets = [[p(4, 0), p(5, 1)]];
assert(d.part(table, hand) === null, 'what is no set does not land');

// The same through the page: a set laid while another piece lies about.
flush(); game.start(7); flush();
const s = game.state;
s.table = table; s.seats[0].hand = [...hand]; s.seats[1].level = '';
game.draft.put([p(9, 1)], null, s.table);
game.draw(); advanceTime(300); flush();
const at = (id) => { const r = game.pieces[id].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
const ev = (t, x, y) => (document.elementFromPoint(x, y) || document.body).dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0 }));
const drag = (id, to) => { const a = at(id); ev('pointerdown', ...a); ev('pointermove', a[0] + 9, a[1] + 9); ev('pointermove', ...to); ev('pointerup', ...to); advanceTime(300); flush(); };
const free = document.querySelector('#table').getBoundingClientRect();
drag(p(1, 3), [free.left + 300, free.bottom - 90]);
assert(document.querySelector('#notes').textContent.includes('needs 2 more'), 'an open set says what it needs: ' + document.querySelector('#notes').textContent);
drag(p(2, 3), at(p(1, 3)));
if (globalThis.SHOT) screenshot(SHOT);
drag(p(3, 3), at(p(2, 3)));
assert(s.seats[0].laid === 3 && s.seats[0].hand.length === 5, 'three laid, at once: ' + s.seats[0].laid);
assert(game.draft.sets.length === 1 && s.seats[0].hand.includes(p(9, 1)), 'the piece lying about is still the hand’s');
console.log('PASS parts');
