// Nobody is held up by somebody who has gone to make tea: whoever is done may go on without
// them. Nothing happens by itself, and the first thing they touch brings them back.
import { view } from '/app/main.js';
import { game, isStill, away, awaited, STILL, AWAKE, READY, PICK, WITHOUT, SEATS } from '/app/rules.js';

const s = game.begin(5), none = Array(SEATS).fill(null);
const step = (n = 1, held = [0, 0, 0, 0], c = []) => { for (let i = 0; i < n; i++) game.step(s, held, none.map((_, j) => (i ? null : c[j] || null))); };
game.sit(s, 0, 'Ada', null); game.sit(s, 1, 'Bo', null);
const [ada, bo] = s.seats;

step(STILL - 10, [AWAKE, 0, 0, 0]);
step(1, [0, 0, 0, 0], [[READY, 1]]);
step(1, [0, 0, 0, 0], [[WITHOUT, 1]]);
assert(!bo.off && s.phase === 'plan', 'not while they may just be thinking');
step(20, [AWAKE, 0, 0, 0]);
assert(isStill(s, bo) && !isStill(s, ada) && s.phase === 'plan', 'offered, and nothing by itself');
ada.ready = false; step(1, [0, 0, 0, 0], [[WITHOUT, 1]]);
assert(!bo.off, 'only by somebody who is done');
step(1, [0, 0, 0, 0], [[READY, 1]]); step(1, [0, 0, 0, 0], [[WITHOUT, 1]]);
assert(bo.off && away(s, bo) && s.phase === 'act', 'the turn goes on');
s.keeper.life = 1e4; s.us.light = 1e4;
for (let i = 0; i < 4000 && s.phase === 'act'; i++) step(1, [AWAKE, 0, 0, 0]);
assert(s.phase === 'plan' && away(s, bo) && bo.in && bo.hand.length, 'they keep their place and their hand');
step(1, [AWAKE, AWAKE, 0, 0]);
assert(!bo.off && s.phase === 'plan', 'the first stir, and they are waited for');
step(2, [0, AWAKE, 0, 0], [[READY, 1]]);
assert(s.phase === 'plan', 'as before');

// Between two floors, and when whoever was there leaves.
Object.assign(s, { phase: 'spoils', offer: ['dawn'] }); ada.took = bo.took = ''; bo.off = true; bo.still = STILL;
assert(!awaited(s, bo) && awaited(s, ada), 'one waits for whoever is there');
game.sit(s, 2, 'Cy', null); assert(s.seats[2].late && awaited(s, s.seats[2]) === false, 'whoever comes in between is not waited for');
game.leave(s, 0); step(1);
assert(s.phase === 'spoils' && awaited(s, s.seats[2]), 'nobody chooses for people: now it is theirs');
game.leave(s, 2); step(1);
assert(s.phase === 'spoils' && awaited(s, bo) && !away(s, bo), 'left alone, the one who was away is waited for');
step(1, [0, 0, 0, 0], [null, [PICK, 0, 0]]);
assert(s.phase === 'plan' && !bo.off, 'and comes back to it');

// The page offers it to whoever is done.
const go = (ms) => { for (let t = 0; t < ms; t += 50) { advanceTime(50); flush(); } };
view.alone(3, 1); go(800);
const v = view.s; Object.assign(v.seats[1], { mate: false, name: 'Eli', ready: false, still: STILL });
go(100);
assert(!document.querySelector('#without button'), 'not before one is done');
view.room.say([READY, 1]); go(200);
const b = document.querySelector('#without button');
assert(b && b.textContent === 'Go on without Eli until they are back', 'a button with the name');
b.click(); go(200);
assert(v.seats[1].off && v.phase !== 'plan', 'and on it goes');

// A click is not lost when somebody else chooses between press and release.
Object.assign(v, { phase: 'spoils', offer: ['dawn', 'choir', 'flint'] }); v.seats[0].took = v.seats[1].took = ''; v.seats[1].off = false; go(3500);
const second = document.querySelectorAll('#over .offer button')[1], press = (t) => second.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, button: 0 }));
press('pointerdown');
v.seats[1].took = 'dawn'; v.carry = [0]; go(100);
assert(second.isConnected, 'the page stands still while one presses');
press('pointerup'); second.click(); go(200);
assert(document.querySelectorAll('#over .offer button')[1].classList.contains('on') && !second.isConnected, 'chosen, and the page shows what is new');
console.log('PASS away');
