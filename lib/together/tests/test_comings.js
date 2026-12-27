// Who came, who went and whom one waits for, in words.
import { Comings, list } from '/lib/together/comings.js';

const same = (a, b, what) => assert(a === b, `${what}: ${JSON.stringify(a)} for ${JSON.stringify(b)}`);
let clock = 0;
const seat = (name, computer = false, done = false) => ({ on: !!name, name, computer, done }), at = (...s) => [0, 1, 2, 3].map((i) => s[i] || seat(''));
const c = new Comings({ goesOn: true, now: () => clock }), read = () => [...c.box.children].map((p) => p.textContent).join(' | ');

same(list(['Ann']) + '; ' + list(['Ann', 'Ben', 'Cid']), 'Ann; Ann, Ben and Cid', 'names in a row');
c.look(at(seat('Me'), seat('Kit'), seat('Mirre', true)), 0, true); same(read(), 'Kit is here', 'who is there when one comes');
c.look(at(seat('Me'), seat('Kit'), seat('Fay')), 0, true); same(read(), 'Kit is here | Fay has sat down', 'somebody takes over from the computer');
c.look(at(seat('Me', false, true), seat('Kit'), seat('Fay')), 0, true); same(read(), 'Kit is here | Fay has sat down | Waiting for Kit and Fay', 'whom one waits for');
same(c.box.lastChild.className, 'waits', 'and that stands out');
c.look(at(seat('Me', false, true), seat('Kit', false, true), seat('Fay')), 0, false); same(read(), 'Kit is here | Fay has sat down', 'nobody is waited for when it is not that they are done');
clock = 39000; c.look(at(seat('Me'), seat('Osk', true), seat('Fay')), 0, true); same(read(), 'Kit is here | Fay has sat down | Kit has got up: the computer goes on for them, as Osk', 'who goes');
clock = 41000; c.look(at(seat('Me'), seat('Osk', true), seat('Fay')), 0, true); same(read(), 'Kit has got up: the computer goes on for them, as Osk', 'old news goes');
c.look(at(seat('Me'), seat('Osk', true), seat('')), 0, true); same(read().split(' | ').at(-1), 'Fay has got up', 'a seat that is left empty');
console.log('RESULT who came and went, and whom one waits for');
