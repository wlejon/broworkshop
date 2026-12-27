// A set that has struck sleeps until somebody changes it, and whoever is ready stays so
// while others go on, unless a change lets the turn end worse.
import { game, forecast, asleep, lay, READY, SEATS } from '/app/rules.js';
import { turn } from '/app/beats.js';

const id = (colour, number, copy = 0) => copy * 36 + colour * 9 + number - 1, same = (a, b) => JSON.stringify([...a].sort((x, y) => x - y)) === JSON.stringify([...b].sort((x, y) => x - y));
const s = game.begin(5), none = Array(SEATS).fill(null), step = (c = []) => game.step(s, [0, 0, 0, 0], none.map((_, i) => c[i] || null));
game.sit(s, 0, 'Ada', null); game.sit(s, 1, 'Bo', null);
const fire = [id(0, 2), id(0, 3), id(0, 4)], stone = [id(2, 4), id(2, 5), id(2, 6)];
Object.assign(s, { table: [fire, stone], started: [fire, stone], charms: [] });
s.keeper = { ...s.keeper, habits: ['learn'], life: 500, full: 500, sore: 0, turn: 0 };
s.seats[0].hand = [id(0, 5), id(3, 1)]; s.seats[1].hand = [id(1, 9), id(0, 9)];

assert(!asleep(s).length, 'on the first turn of a floor nobody sleeps');
const first = forecast(s).dealt;
step([[READY, 1], [READY, 1]]);
for (let i = 0; i < 2000 && !(s.phase === 'plan' && s.keeper.turn === 1); i++) step();
assert(s.keeper.life === 500 - first, 'they strike');
assert(same(asleep(s), [...fire, ...stone]), 'and sleep');
const idle = forecast(s);
assert(idle.dealt === 0 && idle.beats.some((b) => b.guard > 0), 'asleep they strike nothing and still guard');

step([null, [READY, 1]]);
assert(s.seats[1].ready, 'one is ready');
s.seats[0].hand.push(id(0, 5));
assert(lay(s, 0, [[...fire, id(0, 5)]]).ok, 'the other adds to a set');
assert(same(asleep(s), stone) && forecast(s).dealt > 0, 'that set is awake, the other not');
assert(s.seats[1].ready && !s.seats[0].ready, 'and whoever was ready still is');

// A turn that is won, and a change that lets the keeper stand.
s.keeper.life = forecast(s).dealt;
assert(forecast(s).won, 'it would fall');
assert(lay(s, 1, [fire.slice(), [id(0, 5)]]).ok === false, 'a set cannot be broken');
s.seats[0].fresh = [id(0, 5)]; s.seats[1].ready = true;
game.step(s, [0, 0, 0, 0], [[5, id(0, 5)], null, null, null]);
assert(!forecast(s).won && !s.seats[1].ready, 'the win is gone, and the other is asked again');
assert(s.log.some((o) => o.t === 'worse' && o.who === 0 && o.won), 'and told by whom');

const t = turn([fire], { ...s.keeper, life: 50 }, { light: 9, full: 50 }, [], 0, [], fire);
assert(t.dealt === 0, 'the same said to turn() itself');
// Twins that only trade places change nothing; a new set just like one that struck is awake.
{
    const w = game.begin(5), reds = [0, 1, 2, 3], ones = [36, 9, 18];
    game.sit(w, 0, 'Ada', null);
    w.started = [reds, ones]; w.keeper.turn = 1; w.charms = [];
    assert(asleep(w, [[36, 1, 2, 3], [0, 9, 18]]).length === 7, 'twins that traded places wake nobody');
    w.started = [reds];
    assert(asleep(w, [[36, 37, 38, 39], reds]).join() === reds.join(), 'only the one that struck sleeps');
    w.charms = ['restless']; w.started = [reds, ones]; w.keeper.habits = []; w.keeper.life = 900;
    const five = (t) => forecast(w, t).beats[4].hit;
    assert(five([[36, 1, 2, 3], [0, 9, 18]]) === 0 && five([[1, 2, 3], [0, 36 + 9, 9, 18]]) > 0, 'nor count for Restless');
}
console.log('PASS sleep: ' + first + ' dealt awake, 0 asleep');
