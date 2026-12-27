// Charms: one had twice counts twice and takes one place; the rare ones come after a great
// keeper only, and do what they say.
import { game, forecast, asleep, shelf, PICK, CHARMS_MOST, SEATS } from '/app/rules.js';
import { turn, CHARMS } from '/app/beats.js';

const id = (colour, number, copy = 0) => copy * 36 + colour * 9 + number - 1, us = { light: 30, full: 50 };
const keeper = { floor: 5, habits: [], life: 900, full: 900, might: 10, roll: [0, 0, 0], turn: 0, sore: 0 };
const fire = [1, 2, 3].map((n) => id(0, n)), high = [7, 8, 9].map((n) => id(0, n)), dealt = (table, charms, k = keeper) => turn(table, k, us, charms).dealt;
assert(dealt([fire], []) === 9 && dealt([fire], ['flint']) === 12 && dealt([fire], ['flint', 'flint']) === 15, 'twice counts twice');
assert(dealt([fire, high], ['echo']) === 18 + 3, 'beat 9 strikes what beat 1 struck once more');
const tide = [1, 2, 3].map((n) => id(1, n));
assert(dealt([tide], ['undertow']) === dealt([tide], []) + 6, 'the Tide strike for what they heal');
const stone = [1, 2, 3].map((n) => id(2, n));
assert(dealt([stone], ['avalanche']) === 3 + 9, 'half the guard left over strikes on the next beat');

const s = game.begin(3), none = Array(SEATS).fill(null), pick = (list) => { s.phase = 'spoils'; s.seats[0].took = ''; s.offer = list; game.step(s, [0, 0, 0, 0], [[PICK, 0, 2], ...none.slice(1)]); };
game.sit(s, 0, 'Ada', null);
Object.assign(s, { table: [[...fire, id(0, 4)], tide], started: [[...fire, id(0, 4)], tide], charms: ['wakeful'] });
s.keeper.turn = 1;
assert(asleep(s).join() === tide.join(), 'the longest set does not sleep');
const even = structuredClone(s); even.table = [tide, fire.slice(0, 3)].map((t) => [...t]); even.started = even.table.map((t) => [...t]);
assert(asleep(even).join() === tide.join(), 'of two as long, the one that strikes');

s.charms = ['flint', 'moss', 'choir', 'trio', 'dawn', 'thorns'];
pick(['flint']);
assert(shelf(s).length === CHARMS_MOST && s.charms.filter((c) => c === 'flint').length === 2, 'a second one takes no place');
pick(['needle']);
assert(!s.charms.includes('choir') && s.charms.includes('needle') && shelf(s).length === CHARMS_MOST, 'for a new one the chosen one goes');

// Whatever is won: rare ones are offered after great keepers and nowhere else.
let great = 0, small = 0;
for (let i = 0; i < 60; i++) {
    const w = game.begin(i * 31 + 1);
    game.sit(w, 0, 'Ada', null);
    w.floor = i % 2 ? 10 : 4; w.keeper.great = !!(i % 2); w.keeper.life = 1; w.keeper.habits = [];
    for (let f = 0; f < 900 && w.phase !== 'spoils'; f++) game.step(w, [0, 0, 0, 0], [f ? null : [2, 1], ...none.slice(1)]);
    assert(w.phase === 'spoils' && w.offer.length === 3 && new Set(w.offer).size === 3, 'three to choose from');
    const rare = w.offer.filter((c) => CHARMS[c].rare).length;
    if (i % 2) great += rare === 3; else small += rare;
}
assert(great === 30 && small === 0, `rare ones after great keepers only: ${great} of 30, ${small}`);
{
    // Two heavy strikes never meet on one beat, whatever the dice say.
    const { intent, muster } = await import('/app/beats.js');
    for (const habits of [['pound', 'weigh'], ['weigh', 'pound']]) for (let r = 0; r < 27; r++) {
        const plan = intent({ life: 90, full: 90, might: 20, habits, roll: [r % 3, Math.floor(r / 3) % 3, 0], turn: 0, sore: 0, few: true }, muster([], []));
        assert(plan.filter((p) => p.strike).length === 3 && Math.max(...plan.map((p) => p.strike)) === 20, 'three beats, none struck twice: ' + JSON.stringify(plan.map((p) => p.strike)));
    }
}
console.log('PASS charms');
