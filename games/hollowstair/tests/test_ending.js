// A story ends on the island: when the great keeper has gone down, the page after it leads to
// the lit huts, those that came home bear a star, and from there the climb goes on.
import { view } from '/app/main.js';

const run = (ms) => { for (let t = 0; t < ms; t += 16) advanceTime(16); }, $ = (q) => document.querySelector(q);
view.party(false); view.alone(17, 2); run(1500);
const s = view.s;
s.floor = 9; s.phase = 'spoils'; s.offer = ['keep']; s.carry = [0]; for (const p of s.seats) { p.took = 'keep'; p.late = false; }
assert(waitUntil(() => { run(100); return s.phase === 'plan' && s.floor === 10; }), 'the tenth floor');
s.table = [[2, 3, 4, 5]]; s.started = []; s.us.light = 50; Object.assign(s.keeper, { drowsy: false, might: 1, life: 1, full: 1, turn: 1, reared: 0 });
assert(waitUntil(() => { for (const p of s.seats) if (s.phase === 'plan') p.ready = true; run(100); return s.phase === 'spoils' && !$('#feast').hidden; }), 'its story is done');
assert(s.keeper.great && $('#over').hidden, 'the end comes before anything is asked');
assert(document.querySelectorAll('#feast .fallen span').length === 3 && document.querySelectorAll('#feast button').length === 1, 'all who were there, and one way on');
$('#feast button').click();
assert(waitUntil(() => { run(100); return document.querySelectorAll('#home .new').length > 0; }), 'the island, with a star over each that came home');
dispatchEvent(new Event('resize')); assert(waitUntil(() => { run(100); return document.querySelectorAll('#home .hill').length === 5; }), 'also in another window');
assert($('#home .go').textContent === 'Climb on', 'the way on: ' + $('#home .go').textContent);
$('#home .go').click(); run(300);
assert($('#home').hidden && $('#feast').hidden && !$('#over').hidden, 'and what is chosen next');
$('#where').click(); assert(waitUntil(() => { run(100); return $('#home .go'); }) && $('#home .go').textContent === 'Back', 'at other times one only goes back');
$('#home .go').click(); run(300); assert($('#feast').hidden && !$('#over').hidden, 'to where one was');
console.log('PASS ending');
