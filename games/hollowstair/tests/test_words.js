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
console.log('PASS words');
