// Whoever gets up reads what was done there: whom one saw fall, and what comes home.
import { view } from '/app/main.js';
import { nameOf } from '/app/names.js';
const go = (ms) => { for (let t = 0; t < ms; t += 50) { advanceTime(50); flush(); } };
view.party(false); view.alone(17, 1); go(800);
const s = view.s, who = nameOf(s.keeper.who);
s.keeper.life = 1; document.querySelector('#ready').click();
for (let i = 0; i < 400 && s.phase !== 'spoils'; i++) { go(50); for (const p of s.seats) if (s.phase === 'plan' && p.mate) p.ready = true; }
go(400);
view.leave(); go(200);
const p = document.querySelector('#party');
assert(!p.hidden && p.querySelector('h2').textContent === 'You left on floor 1', 'the floor');
assert([...p.querySelectorAll('.fallen span')].map((e) => e.textContent).join() === who, 'and who fell: ' + who);
p.querySelector('.go').click(); go(200);
assert(!p.hidden && !p.querySelector('.fallen') && p.querySelector('input'), 'then the first page');
console.log('PASS leave');
