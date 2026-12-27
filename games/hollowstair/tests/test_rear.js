// A great keeper rears up at half its life: nothing hurts it any more on that
// turn, everybody on the stair wakes, and it strikes harder from then on.
import { game, forecast, asleep, READY, SEATS } from '/app/rules.js';
import { turn, REARED_MIGHT } from '/app/beats.js';
const id = (c, n, k = 0) => k * 36 + c * 9 + n - 1, row = (c, a, b, k = 0) => Array.from({ length: b - a + 1 }, (_, i) => id(c, a + i, k));

const k = { life: 40, full: 40, might: 10, habits: [], roll: [1, 1, 1], turn: 0, sore: 0, great: true }, us = { light: 50, full: 50 }, sets = [row(0, 1, 9), row(0, 1, 9, 1)];
let t = turn(sets, k, us, []);
assert(t.life === 20 && t.reared && !t.won, 'no further than half: ' + t.life);
const at = t.beats.findIndex((b) => b.rears);
assert(at >= 0 && t.beats.slice(at + 1).every((b) => b.hit === 0), 'and nothing hurts it after that');
assert(turn(sets, { ...k, life: 20, reared: 1 }, us, []).won, 'the second time it falls');
assert(turn(sets, { ...k, great: false }, us, []).won, 'the others fall in one turn');
assert(!turn([row(0, 1, 3)], k, us, []).reared, 'little does not rouse it');
console.log('PASS half');

const s = game.begin(5), none = Array(SEATS).fill(null), step = (...c) => game.step(s, Array(SEATS).fill(2), [...c, ...none].slice(0, SEATS));
game.sit(s, 0, 'a', { bank: 0, best: 0, album: [] });
Object.assign(s.keeper, { great: true, habits: [], might: 8, life: 40, full: 40 });
s.table = sets.map((o) => [...o]); s.started = s.table.map((o) => [...o]);
assert(forecast(s).reared, 'it is told beforehand');
step([READY, 1]);
for (let n = 0; n < 3000 && !(s.phase === 'plan' && s.keeper.turn === 1); n++) step();
assert(s.keeper.turn === 1 && s.keeper.life === 20 && s.keeper.might === Math.round(8 * REARED_MIGHT), 'it stands, and strikes harder: ' + s.keeper.life + ', ' + s.keeper.might);
const sore = s.keeper.sore, then = forecast(s);
assert(asleep(s).length === 0 && then.dealt > 0, 'its roar woke all: they strike again');
assert(sore > 0 && then.beats[sore - 1].does.shell && !then.beats[sore - 1].hit, 'but the beat that hurt it most is armoured: ' + sore);
s.keeper.turn = 2;
assert(!forecast(s).beats[sore - 1].does.shell && asleep(s).length === 18, 'for that one turn');
console.log('PASS wakes');

// However strong what stood there was: untouched, it does not bring it down on the next turn.
for (const charms of [[], ['flint', 'flint', 'longsong', 'longsong'], ['wakeful', 'undertow', 'avalanche', 'needle', 'midnight', 'dawn']]) for (const extra of [[], [row(2, 1, 9)], [row(3, 1, 9), row(1, 1, 9)]]) {
    const w = game.begin(9);
    game.sit(w, 0, 'a', { bank: 0, best: 0, album: [] });
    w.charms = [...charms];
    w.table = [...sets, ...extra].map((o) => [...o]); w.started = w.table.map((o) => [...o]);
    Object.assign(w.keeper, { great: true, habits: ['pound'], might: 1, life: 9999, full: 9999 });
    const does = forecast(w).dealt;
    w.keeper.life = w.keeper.full = Math.round(does * 1.2);
    const go = (c) => game.step(w, Array(SEATS).fill(2), [c, ...none].slice(0, SEATS));
    go([READY, 1]);
    for (let n = 0; n < 3000 && !(w.phase === 'plan' && w.keeper.turn === 1); n++) go(null);
    const t = forecast(w);
    assert(w.keeper.reared === 1 && !t.won, charms + ': ' + w.keeper.life + ' left, ' + t.dealt + ' done by what stands there, armoured ' + w.keeper.hides);
    assert(t.dealt > 0 && w.keeper.hides.length <= 5, 'and it is not all in vain');
}
console.log('PASS hides');
