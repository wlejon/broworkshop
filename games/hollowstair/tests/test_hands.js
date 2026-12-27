// Many Hands: a set that two people add to in one turn is stronger, and only for that turn.
// Banner: the longest set is stronger. The first is offered only where there are several.
import { game, lay, undo, forecast, SEATS, PICK, READY, SWAPS } from '/app/rules.js';
import { CHARMS, muster } from '/app/beats.js';
const id = (c, n) => c * 9 + n - 1, run = (c, a, b) => Array.from({ length: b - a + 1 }, (_, i) => id(c, a + i)), none = Array(SEATS).fill(null);
const begin = (people) => { const s = game.begin(5); for (let i = 0; i < people; i++) game.sit(s, i, 'p' + i, null); s.keeper = { ...s.keeper, habits: [], fears: 0, life: 900, full: 900, might: 1, turn: 0, drowsy: false }; s.table = [run(0, 2, 4)]; s.started = [run(0, 2, 4)]; s.past = []; s.charms = []; return s; };
const s = begin(2);
s.seats[0].hand = [id(0, 5), id(0, 6)]; s.seats[1].hand = [id(0, 1)];
const dealt = (charms) => forecast({ ...s, charms }).dealt;
assert(lay(s, 0, [run(0, 2, 5)]).ok && lay(s, 0, [run(0, 2, 6)]).ok, 'one adds twice');
assert(dealt(['hands']) === dealt([]), 'one person alone is no two');
assert(lay(s, 1, [run(0, 1, 6)]).ok, 'another adds');
assert(dealt(['hands']) === dealt([]) + 6 * 3 && dealt(['hands', 'hands']) === dealt([]) + 6 * 6, 'each of the six is stronger: ' + dealt([]) + ', ' + dealt(['hands']));
assert(undo(s, 1) && dealt(['hands']) === dealt([]), 'taken back, it is gone');
lay(s, 1, [run(0, 1, 6)]); s.charms = ['hands'];
for (let n = 0; n < 3000 && s.keeper.turn < 1; n++) game.step(s, [2, 2, 0, 0], s.phase === 'plan' ? [[READY, 1], [READY, 1], null, null] : none);
assert(s.keeper.turn === 1 && s.seats.every((p) => !p.fresh.length), 'and with the next turn it begins again');
console.log('PASS hands');
const q = muster([run(0, 1, 5), run(1, 1, 3)], ['banner']).flat(), plain = muster([run(0, 1, 5), run(1, 1, 3)], []).flat();
assert(q.every((c, i) => c.q === plain[i].q + (c.size === 5 ? 3 : 0)), 'the longest only');
console.log('PASS banner');
for (const people of [1, 3]) {
    let seen = 0;
    for (let seed = 0; seed < 60; seed++) { const g = game.begin(seed); for (let i = 0; i < people; i++) game.sit(g, i, 'p' + i, null); g.keeper.life = 1; g.table = [run(0, 1, 5)]; g.started = []; for (let n = 0; n < 900 && g.phase !== 'spoils'; n++) game.step(g, [2, 2, 2, 0], g.phase === 'plan' ? none.map((_, i) => (i < people ? [READY, 1] : null)) : none); if (g.offer.includes('hands')) seen++; }
    assert(people > 1 ? seen > 0 : seen === 0, people + ' people: offered ' + seen + ' times');
}
for (const people of [1, 2]) for (const floor of [2, 3]) {
    let seen = 0;
    for (let seed = 0; seed < 12; seed++) { const g = game.begin(seed); for (let i = 0; i < people; i++) game.sit(g, i, 'p' + i, null); g.floor = floor; g.keeper.great = false; g.keeper.life = 1; g.table = [run(0, 1, 5)]; g.started = []; for (let n = 0; n < 900 && g.phase !== 'spoils'; n++) game.step(g, [2, people > 1 ? 2 : 0, 0, 0], g.phase === 'plan' ? [[READY, 1], people > 1 ? [READY, 1] : null, null, null] : none); if (g.offer.includes('hands')) seen++; }
    assert(seen === (people > 1 ? 12 : 0), people + ' people on floor ' + floor + ': offered ' + seen + ' of 12 times');
}
console.log('PASS offered');
