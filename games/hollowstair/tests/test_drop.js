// Two that go together, dropped on the same place, stand together, though the
// first has moved aside for whoever stands there.
import { view } from '/app/main.js';

const go = (ms) => { for (let t = 0; t < ms; t += 50) { advanceTime(50); flush(); } };
const ev = (t, x, y) => (document.elementFromPoint(x, y) || document.body).dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0 }));
const middle = (id) => { const r = view.pieces[id].firstChild.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
function drag(id, to) { const [x, y] = middle(id); ev('pointerdown', x, y); ev('pointermove', x + 8, y + 8); ev('pointermove', ...to); ev('pointerup', ...to); go(500); }
const id = (c, n, k = 0) => k * 36 + c * 9 + n - 1, crowd = [[0, 1, 2, 3].map((c) => id(c, 4)), [0, 1, 2].map((c) => id(c, 7)), [1, 2, 3].map((n) => id(1, n)), [5, 6, 7, 8].map((n) => id(3, n))];

let aside = 0;
for (const [a, b, c] of [[id(2, 5, 1), id(2, 6, 1), id(2, 4, 1)], [id(0, 5, 1), id(1, 5, 1), id(3, 5, 1)]]) for (const up of [0, 60, 130, 200, 260]) {
    view.alone(3, 0); go(800);
    const s = view.s;
    s.table = crowd.map((t) => [...t]); s.started = s.table.map((t) => [...t]); s.keeper.life = s.keeper.full = 500; s.seats[0].hand = [a, b, c, id(3, 1, 1)];
    go(600);
    const [x, y] = middle(crowd[0][2]), place = [x + 150, y - up + 60];
    drag(a, place);
    const own = view.draft.sets.find((o) => o.includes(a));
    if (!own || own.length > 1) continue;
    const [nx, ny] = middle(a);
    if (Math.hypot(nx - place[0], ny - place[1]) > 45) aside++;
    drag(b, place);
    assert(view.draft.sets.some((o) => o.includes(a) && o.includes(b)), `the second joins the first, dropped at ${place.map(Math.round)}: ${JSON.stringify(view.draft.sets)}`);
    drag(c, place);
    assert(view.s.table.some((o) => o.length === 3 && [a, b, c].every((q) => o.includes(q))), 'and the third makes it whole');
}
assert(aside > 0, 'some moved aside');
console.log('PASS drop: ' + aside + ' moved aside');
