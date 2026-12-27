// What was carried up never wins by itself: with several people it sleeps, and the one set that
// Wakeful lets strike on does it half as hard each turn. And a sign on a set picks it like its creatures do.
import { view } from '/app/main.js';
import { forecast, game } from '/app/rules.js';
const go = (ms) => { for (let t = 0; t < ms; t += 50) { advanceTime(50); flush(); } };
const id = (c, n) => c * 9 + n - 1, run = (c, a, b) => Array.from({ length: b - a + 1 }, (_, i) => id(c, a + i));

for (const people of [1, 2, 3]) for (const charms of [[], ['wakeful'], ['wakeful', 'flint', 'flint', 'longsong', 'longsong', 'undertow', 'dawn', 'needle']]) for (let floor = 2; floor < 10; floor++) {
    const w = game.begin(floor * 7 + people);
    for (let i = 0; i < people; i++) game.sit(w, i, 'p' + i, null);
    w.floor = floor - 1; w.phase = 'spoils'; w.offer = ['keep']; w.table = [run(0, 1, 9), run(3, 2, 9)]; w.carry = [0, 1]; w.whose = []; w.charms = [...charms]; w.roused = 0;
    for (const p of w.seats) { p.took = 'keep'; p.late = false; }
    game.step(w, [2, 2, 2, 0], [null, null, null, null]);
    assert(w.phase === 'plan' && w.floor === floor && w.table.length === 2, 'up on floor ' + floor);
    assert(!forecast(w).won, people + ' people, floor ' + floor + ', ' + charms + ': nobody has moved, and it falls');
    // Nor turn after turn: what strikes in its sleep does so half as hard each time.
    if (people > 1) {
        let sum = 0;
        for (let n = 0; n < 6; n++) { w.keeper.turn = n; w.keeper.roll = [n, n * 2 + floor, n + floor]; w.keeper.life = 9999; sum += forecast(w).dealt; }
        assert(sum < w.keeper.full, people + ' people, floor ' + floor + ', ' + charms + ': six turns asleep do ' + sum + ' of ' + w.keeper.full);
    }
}

view.alone(5, 0); go(800);
const s = view.s;
s.keeper.life = 1; document.querySelector('#ready').click();
for (let i = 0; i < 400 && s.phase !== 'spoils'; i++) go(50);
go(400);
const signs = () => [...document.querySelectorAll('.why.picks')], before = s.carry.length, one = signs().find((e) => e.textContent === 'climbs');
assert(one && signs().length === s.table.length, 'each set says where it goes');
one.click(); go(300);
assert(s.carry.length === before - 1, 'a click on the sign sends it home instead');
console.log('PASS carried');
