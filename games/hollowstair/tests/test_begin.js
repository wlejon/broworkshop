// After a fall everybody sees how it ended for as long as they like, and most say where the
// next climb begins; and whoever gets up between two floors takes along what goes home.
import { game, begins, waits, STRAIGHT, AGAIN, PICK, SEATS } from '/app/rules.js';
import { view } from '/app/main.js';

const none = Array(SEATS).fill(null), held = [2, 2, 2, 0];
const step = (s, ...c) => game.step(s, held, [...c, ...none].slice(0, SEATS));
const fallen = (people, best = 0, from = 1) => {
    const s = game.begin(7);
    for (let i = 0; i < people; i++) game.sit(s, i, 'p' + i, { bank: 0, best, album: [], from });
    for (let n = 0; n < 9 && s.skip; n++) step(s, ...s.seats.map((p) => (p.in ? [PICK, 0, 0] : null)));
    s.keeper.might = 500; s.keeper.life = s.keeper.full = 5000;
    for (let n = 0; n < 4000 && s.phase !== 'fallen'; n++) { for (const p of s.seats) p.ready = true; step(s); }
    return s;
};
let s = fallen(2);
assert(s.phase === 'fallen' && s.ended.came > 0 && s.ended.left > 0, 'it says what struck: ' + s.ended.came + ' on beat ' + s.ended.beat);
assert(begins(s).join() === '1', 'who has seen little begins at the foot');
step(s, [AGAIN, 1]); assert(s.phase === 'fallen', 'one alone does not take the page from the other');
step(s, null, [AGAIN, 9]); assert(s.phase === 'fallen', 'there is no beginning on floor 9');
step(s, null, [AGAIN, 1]); assert(s.phase === 'plan' && s.floor === 1, 'when both have seen it, on they go');

s = fallen(3, 12, 11);
assert(begins(s).join() === '1,4,11', 'three places to begin: ' + begins(s));
step(s, [AGAIN, 11], [AGAIN, 4], [AGAIN, 4]);
assert(s.phase === 'spoils' && s.skip === 3 && s.offer.length >= 3, 'most want the fourth floor: charms first');
for (let n = 1; n <= 3; n++) step(s, [PICK, 0, 0], [PICK, 0, 0], [PICK, 0, 0]);
assert(s.phase === 'plan' && s.floor === STRAIGHT && s.charms.length === 3 && s.keeper.floor === 4 && s.seats[1].hand.length > 3, 'then the fourth floor, with three of them: ' + s.floor + ', ' + s.charms);
assert(game.keep(s, 0).from === 11, 'the story reached stays reached');

s = fallen(2, 12, 11); s.seats[1].still = 1e6; step(s, [AGAIN, 1]); assert(s.phase === 'fallen', 'nobody is left out unasked');
game.leave(s, 1); step(s); assert(s.phase === 'plan', 'who gets up is not waited for');

const orders = new Set(); for (let m = 0; m < 32; m += 2) { const l = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((f) => waits({ mixed: m }, f)); assert(new Set(l).size === 10 && l[0] === 1 && l[9] === 10, 'each keeper once: ' + l); orders.add(l.join()); }
assert(orders.size === 16, 'and in other orders: ' + orders.size);

const page = (ms) => { for (let t = 0; t < ms; t += 50) { advanceTime(50); flush(); } };
view.kept.best = 12; view.kept.from = 11; view.alone(12, 0); page(600); view.party(true); page(100);
const row = [...document.querySelectorAll('#party .mates')].at(-1);
assert(row.children.length === 3, 'the first page asks as well'); row.children[1].click(); page(600);
assert(view.s.skip === 3 && !document.querySelector('#over').hidden && document.querySelector('#over h2').textContent === 'Straight to floor 4', 'and leads there');
for (let n = 0; n < 3; n++) { document.querySelector('#over .offer button').click(); page(100); document.querySelector('#over .go').click(); page(400); }
assert(view.s.floor === 4 && view.s.phase === 'plan', 'three clicks later one stands on it');
console.log('PASS begin');
