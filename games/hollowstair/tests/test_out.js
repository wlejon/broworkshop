// One sent out alone acts, costs the creature, and is never lost: not by leaving, not by a turn.
import { game, sendOut, takeBack, forecast, READY, MATES } from '/app/rules.js';
import { PIECES, numberOf, colourOf } from '/lib/together/table.js';
const all = (s) => { const ids = [...s.bag, ...s.table.flat(), ...s.seats.flatMap((p) => [...p.hand, ...(p.out >= 0 ? [p.out] : [])])]; return ids.length === PIECES && new Set(ids).size === PIECES; };
const none = [null, null, null, null], step = (s, c = none) => game.step(s, [0, 0, 0, 0], c);
const s = game.begin(5); game.sit(s, 0, 'a', null); game.sit(s, 1, 'b', null);
assert(all(s), 'all there at first');
const ember = s.seats[0].hand.find((id) => colourOf(id) === 0) ?? s.seats[0].hand[0], n = numberOf(ember), was = forecast(s).beats[n - 1].who.length;
assert(sendOut(s, 0, ember) && forecast(s).beats[n - 1].who.length === was + 1, 'it stands on its beat');
assert(!sendOut(s, 0, s.seats[0].hand[0]), 'one a turn');
assert(takeBack(s, 0, ember) && s.seats[0].hand.includes(ember) && all(s), 'back in the hand');
sendOut(s, 0, ember); sendOut(s, 1, s.seats[1].hand[0]);
game.leave(s, 1); assert(all(s), 'whoever leaves takes nobody along');
step(s, [[READY, 1], null, null, null]);
for (let i = 0; i < 3000 && s.phase !== 'act'; i++) step(s, [[READY, 1], null, null, null]);
for (let i = 0; i < 3000 && s.phase === 'act'; i++) step(s);
assert(s.phase === 'plan' || s.phase === 'spoils', 'the turn is over');
assert(s.seats[0].out < 0 && !s.seats[0].hand.includes(ember) && all(s), 'gone to the bag after the turn');
if (s.phase === 'plan') { step(s, [[MATES, 0], null, null, null]); assert(all(s), 'partners sent away leave theirs'); }
console.log('PASS out');
// A fall tires the keepers, and somebody who comes back finds the stair as they left it.
const t = game.begin(9); game.sit(t, 0, 'a', { bank: 0, best: 12, album: [], from: 11, tired: 2 });
assert(t.floor === 11 && t.tired === 2 && game.keep(t, 0).from === 11 && game.keep(t, 0).tired === 2, 'as far as they have been');
console.log('PASS kept');
