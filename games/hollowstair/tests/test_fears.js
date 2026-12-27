// Every second keeper fears another kind than embers, and says so a floor ahead; and a
// partner played by the computer does what it is asked to, or says that it cannot.
import { turn, EMBER, TIDE, STONE, DUSK } from '/app/beats.js';
import { game, fearsOf, forecast, isStill, ASK, READY, SEATS } from '/app/rules.js';
import { view } from '/app/main.js';

const id = (colour, number, copy = 0) => copy * 36 + colour * 9 + number - 1, run = (c, from) => [0, 1, 2].map((k) => id(c, from + k));
const keeper = (fears) => ({ life: 500, full: 500, might: 0, habits: [], roll: [0, 0, 0], turn: 0, sore: 0, fears }), us = { light: 50, full: 50 };
const does = (sets, fears, asleep = []) => turn(sets, keeper(fears), us, [], 0, [], asleep).dealt;

assert(does([run(EMBER, 1)], 0) === 9 && does([run(TIDE, 1)], 0) === 3, 'embers strike, others for 1');
for (const k of [TIDE, STONE, DUSK]) assert(does([run(k, 1)], k) >= 9 && does([run(EMBER, 1)], k) === 6, 'what it fears strikes, embers half as hard: ' + k);
assert(does([run(TIDE, 1)], TIDE, run(TIDE, 1)) === 0, 'not asleep');
assert(turn([run(STONE, 1)], { ...keeper(STONE), might: 0 }, us, []).beats[0].guard === 6, 'and it guards as ever');
assert(does([run(DUSK, 1), run(TIDE, 7)], TIDE) > does([run(TIDE, 7)], TIDE) + 3, 'dusks make what strikes stronger');
const floors = Array.from({ length: 30 }, (_, i) => fearsOf(i + 1));
assert([1, 2, 3, 5, 10, 20].every((f) => !floors[f - 1]) && new Set(floors).size === 4, 'none at first nor in a great one, and all kinds come: ' + floors);

// A partner beside somebody.
const none = Array(SEATS).fill(null), begun = (mine, theirs, table) => {
    const s = game.begin(5); game.sit(s, 0, 'Ada', null); game.step(s, [0, 0, 0, 0], [[7, 1], null, null, null]);
    Object.assign(s, { table: table.map((t) => [...t]), started: table.map((t) => [...t]), charms: [], past: [], log: [] }); s.keeper = { ...s.keeper, ...keeper(0) };
    s.seats[0].hand = mine; s.seats[1].hand = theirs; return s;
};
const go = (s, n, c) => { for (let i = 0; i < n; i++) game.step(s, [2, 0, 0, 0], i ? none : [c, null, null, null]); };
let s = begun([id(1, 9)], [id(STONE, 7), id(TIDE, 2)], [run(STONE, 4)]);
go(s, 1, [ASK, 7, 1]); go(s, 120);
assert(s.table[0].includes(id(STONE, 7)), 'asked to guard 7 it brings its stone there');
s = begun([id(1, 9)], [id(EMBER, 5), id(TIDE, 2)], [run(STONE, 4)]);
go(s, 1, [ASK, 5, 0]); go(s, 120);
assert(s.seats[1].out === id(EMBER, 5), 'asked for a strike it sends one alone');
s = begun([id(1, 9)], [id(EMBER, 4), id(TIDE, 8)], [run(EMBER, 1), run(TIDE, 5)]);
go(s, 1, [ASK, 0, id(TIDE, 6)]); go(s, 120);
assert(s.table.some((t) => t.includes(id(TIDE, 8))) && s.seats[1].hand.includes(id(EMBER, 4)), 'pointed at a set it adds to that one');
s = begun([id(1, 9)], [id(TIDE, 2)], [run(STONE, 4)]);
go(s, 1, [ASK, 0, id(STONE, 5)]); go(s, 120);
assert(s.log.some((o) => o.t === 'cannot'), 'or says that it has nothing for it');
s = begun([id(1, 9)], [id(TIDE, 2)], [run(STONE, 4)]);
go(s, 1, [ASK, 7, 1]); go(s, 120);
assert(s.log.some((o) => o.t === 'cannot' && o.who === 1) && s.seats[1].hand.length, 'or says that it cannot');
s = begun([id(1, 9)], [id(STONE, 7)], [run(STONE, 4)]);
Object.assign(s.keeper, { habits: ['twin'], might: 12 }); s.us.light = 3;
assert(forecast(s).light === 0, 'here the light would go out');
go(s, 1, [READY, 1]); go(s, 900);
assert(s.log.some((o) => o.t === 'cannot') || s.seats[1].moves, 'it does not go along with that without a word');

const page = (ms) => { for (let t = 0; t < ms; t += 50) { advanceTime(50); flush(); } };
view.alone(12, 0); page(800);
view.s.keeper.fears = TIDE; view.s.us.light -= 1; view.s.seats[0].hand.pop(); page(300);
assert(document.querySelector('#habits [data-says^="Fears ● tides"]')?.textContent.startsWith('●→'), 'it is said at the keeper');
Object.assign(view.s, { floor: 3, phase: 'spoils', offer: ['dawn'] }); page(3500);
assert(document.querySelector('#over .above [data-says^="Fears ● tides"]'), 'and a floor ahead');
// Where somebody has begun a set their name stands, and goes when they let it be.
view.alone(12, 1); page(800);
const other = view.s.seats[1], on = view.s.table[0].slice(0, 2);
other.hand = []; other.show = [on]; page(300);
const named = () => document.querySelectorAll('[data-busy]').length;
assert(named() === 1, 'it says who builds there: ' + named());
other.show = [on]; view.s.frame += 31 * 60; page(300);
assert(named() === 0, 'but not for ever');
console.log('PASS fears');
