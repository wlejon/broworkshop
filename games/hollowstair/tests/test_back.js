// "Take that back" names what the one who says it has just pointed at, else the last thing laid.
import { view } from '/app/main.js';
import { lay } from '/app/rules.js';
const go = (ms) => { for (let t = 0; t < ms; t += 50) { advanceTime(50); flush(); } };
const id = (c, n) => c * 9 + n - 1, run = (c, a) => [id(c, a), id(c, a + 1), id(c, a + 2)];
view.party(false); view.alone(3, 1); go(800);
const s = view.s, other = s.seats.findIndex((p, i) => i > 0 && p.in);
s.table = []; s.started = []; s.past = []; s.keeper.life = s.keeper.full = 500; s.seats[0].hand = [id(3, 1)];
s.seats[other].hand = [...run(0, 2), ...run(1, 6)]; s.seats[other].wait = 1e6;
assert(lay(s, other, [run(0, 2)]).ok && lay(s, other, [run(1, 6)]).ok, 'the other lays two sets');
go(300);
const said = () => document.querySelector('#note').textContent;
view.backWhat(0); assert(said().includes('●6') && !said().includes('▲2'), 'the last one: ' + said());
view.showed.set(0, { id: id(0, 3), f: s.frame });
view.backWhat(0); assert(said().includes('▲2') && !said().includes('●6'), 'the one pointed at: ' + said());
view.showed.set(0, { id: id(0, 3), f: s.frame - 13 * 60 });
view.backWhat(0); assert(said().includes('●6'), 'but not what was pointed at long ago: ' + said());
console.log('PASS back');
