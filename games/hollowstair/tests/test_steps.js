// Undo takes back one move a click: a set laid piece by piece goes back piece by piece.
import { view } from '/app/main.js';
const go = (ms) => { for (let t = 0; t < ms; t += 50) { advanceTime(50); flush(); } };
const ev = (t, x, y) => (document.elementFromPoint(x, y) || document.body).dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0 }));
const middle = (id) => { const r = view.pieces[id].firstChild.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
function drag(id, to) { const [x, y] = middle(id); ev('pointerdown', x, y); ev('pointermove', x + 8, y + 8); ev('pointermove', ...to); ev('pointerup', ...to); go(400); }
const id = (c, n) => c * 9 + n - 1, run = (c, from) => [id(c, from), id(c, from + 1), id(c, from + 2)];
view.alone(3, 0); go(800);
const s = view.s, mine = s.seats[0], eights = [id(0, 8), id(2, 8), id(3, 8)];
s.table = [run(0, 1), run(1, 1)]; s.started = s.table.map((t) => [...t]); s.past = []; s.keeper.life = s.keeper.full = 500;
mine.hand = [...eights, id(0, 4)]; mine.fresh = [];
go(400);
const spot = view.spot({ col: 5, row: 5 });
drag(eights[0], [spot[0], spot[1]]); drag(eights[1], middle(eights[0])); drag(eights[2], middle(eights[0]));
assert(view.draft.empty && s.table.length === 3 && mine.hand.length === 1, 'three moves lay a set');
drag(id(0, 4), middle(id(0, 3)));
assert(s.table.some((t) => t.length === 4) && !mine.hand.length, 'and a fourth adds to another');
const undo = () => { document.querySelector('#undo').click(); go(400); }, begun = () => view.draft.sets.flat().length;
undo(); assert(mine.hand.length === 1 && s.table.length === 3 && !begun(), 'first the fourth comes back, alone');
undo(); assert(s.table.length === 2 && begun() === 2 && !view.draft.sets.flat().includes(eights[2]), 'then the third of the set, and two of it lie there still: ' + begun());
undo(); assert(begun() === 1, 'then the second: ' + begun());
undo(); assert(!begun() && mine.hand.length === 4 && document.querySelector('#undo').disabled, 'then the first, and nothing is left to undo');
console.log('PASS steps');
