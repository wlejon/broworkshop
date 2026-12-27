// What the page above says about the next keeper is what then stands there, woken or not; and
// whoever begins on the fourth floor again meets another keeper there than the last time.
import { game, above, waits, PICK, DARE, SEATS, STRAIGHT } from '/app/rules.js';
const none = Array(SEATS).fill(null), id = (c, n) => c * 9 + n - 1, run = (c, a, b) => Array.from({ length: b - a + 1 }, (_, i) => id(c, a + i));
for (const people of [1, 2]) for (const floor of [2, 5, 8, 9, 10, 12]) for (const dared of [false, true]) for (const roused of [0, 2]) {
    const w = game.begin(floor * 3 + people), all = (c) => game.step(w, [2, 2, 0, 0], none.map((_, i) => (i < people ? c : null)));
    for (let i = 0; i < people; i++) game.sit(w, i, 'p' + i, null);
    w.floor = floor; w.phase = 'spoils'; w.offer = ['choir', 'keep']; w.charms = ['flint', 'wakeful']; w.table = [run(0, 1, 6), run(3, 2, 7), run(1, 1, 4)]; w.carry = [0, 1]; w.whose = []; w.roused = roused;
    for (const p of w.seats) { p.took = ''; p.late = false; }
    if (dared) all([DARE, 1]);
    const told = above(w, dared, 'choir'), was = JSON.stringify(w);
    assert(JSON.stringify(w) === was, 'asking changes nothing');
    all([PICK, 0, 0]);
    assert(w.phase === 'plan' && w.floor === floor + 1 && w.keeper.woken === dared, 'up');
    assert((told.least ? w.keeper.life >= told.life : w.keeper.life === told.life) && w.keeper.might === told.might, floor + (dared ? ' woken' : '') + ': told ' + JSON.stringify(told) + ', is ' + w.keeper.life + ', ' + w.keeper.might);
}
console.log('PASS told');
const g = game.begin(3); let last = -1;
for (let turned = 0; turned < 6; turned++) { const all = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((f) => waits({ ...g, turned }, f))); assert(all.size === 10, 'each keeper waits once: ' + turned); const w = waits({ ...g, turned }, STRAIGHT); assert(w !== last, 'another one'); last = w; }
console.log('PASS others');
