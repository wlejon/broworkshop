// What the page says about the others: whom one waits for, who gave what, whose choice a
// charm was, and that a plain click gives a creature somebody needs.
import { view } from '/app/main.js';

const run = (ms) => { for (let t = 0; t < ms; t += 16) advanceTime(16); }, $ = (q) => document.querySelector(q);
const id = (c, n) => c * 9 + n - 1, note = () => $('#note').textContent;
view.alone(4243, 1); run(600);
const s = view.s, [me, fay] = s.seats;
fay.mate = false; fay.name = 'Fay';
me.hand = [id(0, 8), id(1, 2)]; fay.hand = [id(3, 5)]; fay.show = [[id(1, 8), id(2, 8)]];
run(200);
const piece = $(`.piece[data-id="${id(0, 8)}"]`);
assert(piece.dataset.wants === 'Fay needs it: click to give', 'it says who needs it: ' + piece.dataset.wants);
const r = piece.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
mouseDown(x, y); run(60); mouseUp(x, y); run(300);
assert(fay.hand.includes(id(0, 8)) && !me.hand.includes(id(0, 8)), 'and a click gives it');
const on = s.table[0]; fay.show = [[on[0], id(3, 9)]]; fay.hand.push(id(1, 1)); run(200);
assert($(`.piece[data-id="${on[0]}"]`).dataset.busy === 'Fay builds here', 'who is building with a creature of the stair');
$('#ready').click(); run(100);
assert(me.ready && $('#ready').textContent === 'Waiting for Fay', 'whom one waits for: ' + $('#ready').textContent);
s.phase = 'spoils'; s.offer = ['dawn', 'keep', 'lantern']; me.took = 'dawn'; fay.took = ''; run(100);
fay.took = 'dawn'; run(200);
assert(waitUntil(() => s.phase === 'plan' && s.charms.includes('dawn')), 'the next floor');
run(60);
assert(/chosen by you and Fay$/.test(note()), 'whose choice it was: ' + note());
// Every sign and figure of a beat says in words what it is.
{
    const signs = [...document.querySelectorAll('.far span, .theirs span, .ours b')];
    assert(signs.every((o) => o.dataset.says && o.dataset.says.length > 8), 'a sign without words: ' + signs.filter((o) => !o.dataset.says).map((o) => o.textContent).join());
}
// The hand stands still: whoever leaves keeps their place free, and whoever comes takes it. A column is asked for with the right button.
view.alone(11, 0); run(2500);
{
    const h = view.s.seats[0].hand, left = () => h.map((x) => Math.round(view.pieces[x].getBoundingClientRect().left)), was = new Map(h.map((x, k) => [x, left()[k]]));
    const sorted = [...h].sort((a, b) => a % 36 - b % 36); assert(sorted.every((x, k) => !k || was.get(sorted[k - 1]) < was.get(x)), 'the hand is in order');
    const [gone] = h.splice(2, 1), fresh = Array.from({ length: 72 }, (_, x) => x).find((x) => x !== gone && !h.includes(x) && !view.s.table.flat().includes(x));
    const [x, y] = view.spot({ col: 3, row: 6 }); (document.elementFromPoint(x + 30, y + 40) || document.body).dispatchEvent(new PointerEvent('pointerdown', { clientX: x + 30, clientY: y + 40, button: 2, bubbles: true })); run(300);
    assert(document.querySelector('.ask').textContent.startsWith('You: '), 'one asks for something on a beat');
    h.push(fresh); document.querySelector('#hint').click(); run(900);
    assert(h.slice(0, -1).every((o) => Math.abs(Math.round(view.pieces[o].getBoundingClientRect().left) - was.get(o)) < 3), 'nobody else has moved');
    assert(Math.abs(view.pieces[fresh].getBoundingClientRect().left - was.get(gone)) < 3, 'and the one who came stands in the free place');
}
// Where the light goes out is said, and what the keeper would do after is not "beaten".
view.alone(12, 1); for (let t = 0; t < 1500; t += 50) advanceTime(50);
Object.assign(view.s.keeper, { life: 200, full: 200 }); view.s.us.light = 3; view.s.seats[0].hand.pop(); view.s.seats[1].hand = [];
for (let t = 0; t < 1500; t += 50) advanceTime(50);
flush();
assert(document.querySelector('#ready').textContent === 'Strike and fall', 'the turn would end it: ' + document.querySelector('#ready').textContent);
const dark = [...document.querySelectorAll('.theirs .out')].map((e) => e.textContent);
assert(dark.includes('light out') && document.querySelectorAll('.far .out').length === 1, 'one beat is where the light goes out: ' + dark);
assert(document.querySelectorAll('.far.after').length > 0 && ![...document.querySelectorAll('.far span')].some((e) => (e.dataset.says || '').includes('beaten')), 'nothing after it claims that the keeper is beaten');
console.log('PASS words');
