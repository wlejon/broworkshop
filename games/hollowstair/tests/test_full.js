// A set too many on a full stair waits, says so, and is laid by itself as soon as two
// others have been made into one.
import { view } from '/app/main.js';
import { kindOf } from '/lib/together/table.js';

const go = (ms) => { for (let t = 0; t < ms; t += 50) { advanceTime(50); flush(); } };
const ev = (t, x, y) => (document.elementFromPoint(x, y) || document.body).dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0 }));
const middle = (id) => { const r = view.pieces[id].firstChild.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
function drag(id, to) { const [x, y] = middle(id); ev('pointerdown', x, y); ev('pointermove', x + 8, y + 8); ev('pointermove', ...to); ev('pointerup', ...to); go(400); }
function empty() { const rows = new Set(view.places.at.flatMap((o) => o.cells.map((c) => c.row))); let r = 0; while (rows.has(r) || rows.has(r + 1)) r++; const [x, y] = view.spot({ col: 5, row: r }); return [x + 30, y + 30]; }
const id = (c, n) => c * 9 + n - 1, run = (c, from) => [id(c, from), id(c, from + 1), id(c, from + 2)], ready = () => document.querySelector('#ready').textContent;

view.alone(3, 0); go(800);
const s = view.s;
s.table = [run(0, 1), run(0, 4), run(1, 1), run(2, 1), run(3, 1), run(1, 7)];
s.started = s.table.map((t) => [...t]); s.keeper.life = s.keeper.full = 500;
s.seats[0].hand = [id(0, 8), id(2, 8), id(3, 8), id(2, 5)];
go(400);
const eights = [id(0, 8), id(2, 8), id(3, 8)];
drag(eights[0], empty());
drag(eights[1], middle(eights[0])); drag(eights[2], middle(eights[0]));
assert(s.table.length === 6 && ready() === 'One set too many', 'six is all it holds: ' + ready());
for (const n of [3, 2, 1]) drag(id(0, n), middle(id(0, 4)));
go(400);
assert(view.draft.empty && s.table.length === 6 && s.table.every(kindOf), 'two made into one, and all of it is laid: ' + ready());
assert(s.table.some((t) => t.length === 6) && s.table.some((t) => eights.every((x) => t.includes(x))), 'the long run and the eights');
console.log('PASS full');
