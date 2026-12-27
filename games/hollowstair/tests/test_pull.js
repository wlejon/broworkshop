// Whom one takes hold of is whom one points at, by the number or by the body, also in the
// row behind. One pulled out of its set goes to a set it completes, though its own is nearer; put
// down again where it was it stays, and says so. Two who send the same set up mean the same.
import { view } from '/app/main.js';
import { game, send } from '/app/rules.js';

const go = (ms) => { for (let t = 0; t < ms; t += 50) { advanceTime(50); flush(); } };
const ev = (t, x, y) => (document.elementFromPoint(x, y) || document.body).dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0 }));
const middle = (id) => { const r = view.pieces[id].firstChild.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
function drag(id, to) { const [x, y] = middle(id); ev('pointerdown', x, y); ev('pointermove', x + 8, y + 8); ev('pointermove', ...to); ev('pointerup', ...to); go(400); }
const id = (c, n) => c * 9 + n - 1, all = (n) => [0, 1, 2, 3].map((c) => id(c, n)), tide = [id(1, 1), id(1, 2), id(1, 3)], blue = id(1, 4);

const begin = () => {
    view.alone(3, 0); go(800);
    const s = view.s;
    s.table = [tide, all(4), [id(0, 6), id(1, 6), id(3, 6)]].map((t) => [...t]);
    s.started = s.table.map((t) => [...t]); s.keeper.life = s.keeper.full = 500; s.seats[0].hand = [id(2, 9)];
    go(600);
    return s;
};
const joined = (s) => s.table.some((t) => t.length === 4 && tide.every((x) => t.includes(x)) && t.includes(blue));

let s = begin();
for (const x of s.table.flat()) for (const up of [0, 15, 29, 40]) {
    const [px, py] = middle(x);
    ev('pointerdown', px, py - up);
    const held = view.held;
    ev('pointerup', px, py - up);
    assert(held === x, `${up} px above the number of ${x} one holds ${held}`);
}
const [x, y] = middle(blue);
drag(blue, [x + 14, y + 6]);
assert(s.table.some((t) => t.length === 4 && t.includes(blue) && t.includes(id(0, 4))), 'hardly moved, it stays');
assert(document.querySelector('#note').textContent.includes('back in its set'), 'and says so: ' + document.querySelector('#note').textContent);

// From its own set towards the run it completes: every place from half way on is the run's.
for (const part of [0.5, 0.7, 1]) {
    s = begin();
    const from = middle(blue), to = middle(id(1, 3)), near = [from[0] + (to[0] + 60 - from[0]) * part, from[1] + (to[1] - from[1]) * part];
    drag(blue, near);
    assert(joined(s), `let go ${part} of the way: ` + JSON.stringify(s.table) + document.querySelector('#note').textContent);
}

// Dropped on a name, one of the hand goes to whoever it is.
view.alone(3, 1); go(1200);
{
    const t = view.s, mine = t.seats[0].hand[0], r = document.querySelector('#seats [data-seat="1"]').getBoundingClientRect();
    drag(mine, [r.left + r.width / 2, r.top + r.height / 2]);
    assert(!t.seats[0].hand.includes(mine) && (t.seats[1].hand.includes(mine) || t.table.flat().includes(mine)), 'given by dropping it on a name');
}

const g = game.begin(4); game.sit(g, 0, 'Ada', null); game.sit(g, 1, 'Bo', null);
g.table = [[...tide]]; g.carry = []; g.phase = 'spoils'; g.keeper.great = false;
assert(send(g, 0, blue - 1, 1) && !send(g, 1, blue - 2, 1) && g.carry.length === 1, 'both send it up, and up it goes');
assert(send(g, 1, blue - 1, 2) && !g.carry.length, 'and home again');
console.log('PASS pull');
