// Whoever has a later story to begin at brings the partners along there, too.
// The table one sits at goes away in the middle of a climb: it goes on here from where it was,
// with one's own hand, and the computer in the others' places.
// @realtime
import { view } from '/app/main.js';
const PORT = 29900 + Date.now() % 90, w = new Worker('/app/tests/worker.js');
const until = (what, f) => { const end = Date.now() + 30000; let v; while (!(v = f()) && Date.now() < end) { wallSleep(16); advanceTime(16); flush(); } assert(v, what); return v; };
let up = null; w.onmessage = (e) => { up = e.data; }; w.postMessage({ table: PORT }); until('a table', () => up);
view.kept.mates = 2; view.kept.best = 12; view.kept.from = 11; view.party(true);
const [name, , where] = document.querySelectorAll('#party input'); name.value = 'Ada'; where.value = '127.0.0.1:' + PORT;
[...document.querySelectorAll('#party button')].find((b) => b.textContent === 'Sit down').click();
until('one sits there', () => view.room.where !== 'here' && view.room.seated && view.s.keeper);
until('and the two partners chosen at home come along', () => view.s.seats.filter((p) => p.mate).length === 2);
assert(view.s.skip > 0 && view.s.floor === 11, 'while the charms for floor 11 are chosen');
until('and up they go', () => { if (view.s.phase === 'plan') return true; const b = document.querySelector('#over .offer button:not(.on)'), g = document.querySelector('#over .go'); if (b && !view.s.seats[view.room.seat].took) { b.click(); if (g) g.click(); } return false; });
assert(view.s.floor === 11 && view.s.charms.length === 3 && view.s.seats.filter((p) => p.mate && p.hand.length > 3).length === 2, 'all three with a hand');
// What somebody else drags over the stair bears their name, until they let go.
{
    const bo = new Worker('/app/tests/worker.js'); let got = null; bo.onmessage = (e) => { got = e.data; };
    bo.postMessage({ join: PORT, name: 'Bo' });
    const sits = () => view.s.seats.findIndex((p) => p.in && !p.mate && p.name === 'Bo');
    until('Bo sits there too', () => got && sits() >= 0);
    const id = view.s.table[0][0], e = document.querySelector('.piece[data-id="' + id + '"]');
    bo.postMessage({ pass: { hold: { id } } }); until('Bo has it', () => e.dataset.busy === 'Bo has this');
    bo.postMessage({ pass: { hold: null } }); until('and lets go', () => e.dataset.busy !== 'Bo has this');
    bo.postMessage({ close: 1 }); until('and goes', () => sits() < 0); bo.terminate();
}
const seat = view.room.seat, hand = view.s.seats[seat].hand.join(), keeper = view.s.keeper.life;
w.terminate();
until('the climb goes on here', () => view.room.where === 'here');
assert(view.s.seats[view.room.seat].hand.join() === hand && view.s.keeper.life === keeper, 'from where it was');
assert(document.querySelector('#note').textContent.startsWith('The table is gone') && document.querySelector('#party').hidden, 'and one is told');
const { frame } = view.s; until('and moves', () => view.s.frame > frame + 20);
document.querySelector('#ready').click(); until('one can strike', () => view.s.phase !== 'plan' || view.s.keeper.turn > 0);
console.log('PASS gone');
