// Whom one takes hold of is whom one points at, by the number or by the body, also in the
// row behind. One pulled out of its set goes to a set it completes, though its own is nearer; put
// down again where it was it stays, and says so. Two who send the same set up mean the same.
import { view } from '/app/main.js';
import { game, send } from '/app/rules.js';
import { crowding } from '/app/places.js';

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

// A run is cut by pulling its middle out: what is left on both sides stays where it lay, so that
// others can be put where those had stood. (Several drags, one right after another.)
{
    view.alone(3, 0); go(800);
    const t = view.s, fire = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => id(0, n)), four = id(0, 4) + 36, six = id(0, 6) + 36, nine = id(0, 9);
    t.table = [fire, [six, id(1, 6), id(2, 6), id(3, 6)]]; t.started = t.table.map((o) => [...o]); t.keeper.life = t.keeper.full = 500; t.seats[0].hand = [four, nine];
    go(900);
    const quick = (x, to) => { const [a, b] = middle(x); ev('pointerdown', a, b); ev('pointermove', a + 8, b + 8); ev('pointermove', ...to); ev('pointerup', ...to); go(100); };
    const row = (x) => view.places.at.flatMap((o) => o.cells).find((c) => c.id === x).row, was = row(fire[7]), where = fire.map(middle);
    const used = new Set(view.places.at.flatMap((o) => o.cells.map((c) => c.row))); let r = 0; while (used.has(r)) r++;
    const up = (n) => { const [a, b] = view.spot({ col: n, row: r }); return [a + 30, b + 40]; }, note = document.querySelector('#note');
    note.textContent = '';
    quick(fire[5], up(6)); go(500);
    const high = middle(fire[5])[1], beside = (n) => [where[n - 1][0], high];
    quick(fire[4], beside(5));
    assert(!note.textContent.includes('back in its set'), 'it went out of its set, so nobody says it is back: ' + note.textContent);
    assert(row(fire[7]) === was && row(fire[0]) === was, 'both ends stay in their row: ' + row(fire[0]) + ' and ' + row(fire[7]) + ', not ' + was);
    quick(four, beside(4)); quick(six, where[5]); quick(nine, [where[7][0] + (where[7][0] - where[6][0]), where[7][1]]); go(600);
    const has = (...ids) => t.table.some((o) => o.length === ids.length && ids.every((x) => o.includes(x)));
    assert(has(four, fire[4], fire[5]) && has(six, fire[6], fire[7], nine) && has(...fire.slice(0, 4)), 'all five drags come out as they were meant: ' + JSON.stringify(t.table));
}

// A set that grew right before another covers it. While somebody plans nothing shifts; when a
// new turn begins the sets make room for each other.
{
    view.alone(3, 0); go(800);
    const t = view.s, stones = [id(2, 4), id(2, 5), id(2, 6)], fours = [id(0, 4), id(1, 4), id(3, 4)];
    t.table = [stones, fours].map((o) => [...o]); t.started = t.table.map((o) => [...o]); t.keeper.life = t.keeper.full = 500; t.us.light -= 1;
    go(200);
    const [x1, x2] = view.places.at; x2.row = x1.row + x1.high; x2.cells.forEach((c) => { c.row = x2.row + c.down; });
    assert(crowding(view.places.at) === 1, 'the fours stand before the run');
    t.us.light -= 1; go(300);
    assert(crowding(view.places.at) === 1, 'and stay there while one plans');
    t.keeper.turn++; t.us.light -= 1; go(300);
    assert(crowding(view.places.at) === 0, 'the next turn finds them apart: ' + view.places.at.map((o) => o.row));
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
assert(!send(g, 1, blue - 1, 2) && send(g, 0, blue - 1, 2) && !g.carry.length, 'and home again, if whoever chose it says so');

// Somebody else's creature dragged to one's hand changes nothing, least of all one's own plan.
view.alone(3, 0); go(800);
{
    const t = view.s, theirs = t.table[0][0];
    t.seats[0].fresh = []; const before = JSON.stringify([t.table, t.seats[0].hand]);
    drag(theirs, [960, 1040]);
    assert(JSON.stringify([t.table, t.seats[0].hand]) === before && document.querySelector('#note').textContent.startsWith('Only what you laid'), 'one reads why');
}
console.log('PASS pull');
