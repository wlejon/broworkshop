// A partner beside people: gives what a begun set needs, waits while somebody is busy,
// leaves their sets as they made them, and changes nothing once the strike is called.
import { game, forecast, neededBy, BUSY, GIVE, PICK, READY, SHOW, SEATS } from '/app/rules.js';
import { planToBytes } from '/lib/together/commands.js';

const id = (colour, number, copy = 0) => copy * 36 + colour * 9 + number - 1, none = Array(SEATS).fill(null);
function begun(hand, theirs, table = []) {
    const s = game.begin(9);
    game.sit(s, 0, 'Ada', null); game.sit(s, 1, 'x', null); Object.assign(s.seats[1], { mate: true, name: 'Bracken' });
    Object.assign(s, { table, started: [], charms: [] });
    s.seats[0].hand = hand; s.seats[1].hand = theirs; s.seats[1].wait = 0; s.keeper.life = 900; s.keeper.habits = [];
    return s;
}
const run = (s, frames, held = 0, first = null) => { for (let f = 0; f < frames; f++) game.step(s, [held, 0, 0, 0], [f ? null : first, ...none.slice(1)]); };
const show = (...sets) => [SHOW, ...planToBytes(sets)];

// Whoever sits down between two floors holds nobody up; alone with computers they choose.
{
    const w = game.begin(9);
    game.sit(w, 0, 'Ada', null); game.sit(w, 1, 'Bo', null);
    w.floor = 2; w.keeper.life = 1; w.table = [[1, 2, 3]]; w.started = [[1, 2, 3]];
    game.step(w, [0, 0, 0, 0], [[READY, 1], [READY, 1], null, null]);
    for (let i = 0; i < 3000 && w.phase !== 'spoils'; i++) game.step(w, [0, 0, 0, 0], none);
    assert(w.phase === 'spoils', 'a floor is won');
    game.sit(w, 2, 'Cy', null);
    game.step(w, [0, 0, 0, 0], [[PICK, 0, 0], null, null, null]);
    assert(w.phase === 'spoils', 'Bo is waited for');
    game.step(w, [0, 0, 0, 0], [null, [PICK, 0, 0], null, null]);
    for (let i = 0; i < 5; i++) game.step(w, [0, 0, 0, 0], none);
    assert(w.phase === 'plan' && w.floor === 3 && w.seats[2].hand.length > 0, 'Cy is not, and has a hand: ' + w.phase);
}

let s = begun([id(0, 4), id(1, 4), id(2, 8)], [id(3, 4), id(2, 1)]);
run(s, 90, BUSY, show([id(0, 4), id(1, 4)]));
assert(s.seats[0].hand.includes(id(3, 4)) && s.seats[1].hand.join() === String(id(2, 1)), 'it gives the one that is needed');
assert(s.log.some((o) => o.t === 'give' && o.to === 0 && o.id === id(3, 4)), 'and that is said');

// People give each other too, and only what they have.
s.seats[1].mate = false; s.seats[1].show = [[id(2, 7), id(2, 9)]];
assert(neededBy(s, 0, id(2, 8)) === 1 && neededBy(s, 0, id(0, 4)) === -1, 'one sees who needs it');
run(s, 1, 0, [GIVE, id(2, 8), 1]); run(s, 1, 0, [GIVE, id(1, 9), 1]); run(s, 1, 0, [GIVE, id(0, 4), 3]);
assert(s.seats[1].hand.includes(id(2, 8)) && !s.seats[1].hand.includes(id(1, 9)) && s.seats[0].hand.includes(id(0, 4)), 'giving');

// Fire 1 to 5 and a third fire 3: taken apart it would be two sets, but it is theirs.
const long = [1, 2, 3, 4, 5].map((n) => id(0, n)), six = id(0, 6);
s = begun([id(1, 9)], [id(0, 3, 1), six], [long]);
run(s, 1200, BUSY);
assert(s.table[0].length === 5 && !s.seats[1].moves, 'nothing while somebody is busy');
run(s, 1800);
assert(s.table.length === 1 && s.table[0].length === 6 && s.table[0].includes(six), 'when they rest it adds, and takes nothing apart');

s = begun([id(1, 9)], [six], [long]);
const seen = forecast(s).dealt;
run(s, 1, 0, [READY, 1]);
for (let f = 0; f < 200 && s.phase === 'plan'; f++) run(s, 1);
assert(s.phase === 'act' && s.turn.dealt === seen && s.table[0].length === 5, 'what was shown before the strike is what happens');

s = begun([id(1, 9)], [six], [long]);
s.keeper.life = 60; s.us.light = 5; s.keeper.habits = ['pound']; s.keeper.might = 40; s.keeper.roll = [0, 2, 0];
assert(forecast(s).light === 0 && !forecast(s).won, 'here the light would go out');
run(s, 1, 0, [READY, 1]); run(s, 400);
console.log('PASS along: ' + s.phase + ', it added ' + s.seats[1].laid);
