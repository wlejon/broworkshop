// One's own last change is taken back, whatever the others have done since elsewhere; what
// climbs on arrives asleep where two or more play; a fast win rouses the next keeper.
import { game, changedBy, lay, undo, undoable, takeBack, sendOut, asleep, forecast, PICK, READY, SEATS } from '/app/rules.js';

const id = (colour, number, copy = 0) => copy * 36 + colour * 9 + number - 1, look = (t) => JSON.stringify(t.map((o) => [...o].sort((a, b) => a - b)).sort((a, b) => a[0] - b[0]));
const none = Array(SEATS).fill(null), step = (s, c = []) => game.step(s, [0, 0, 0, 0], none.map((_, i) => c[i] || null));
const s = game.begin(5);
game.sit(s, 0, 'Ada', null); game.sit(s, 1, 'Bo', null);
const fire = [id(0, 2), id(0, 3), id(0, 4)], stone = [id(2, 4), id(2, 5), id(2, 6)], tide = [id(1, 4), id(1, 5), id(1, 6)];
Object.assign(s, { table: [fire, stone, tide], started: [fire, stone, tide], charms: [], past: [] });
s.keeper = { ...s.keeper, habits: [], life: 500, full: 500, turn: 0 };
s.seats[0].hand = [id(0, 5), id(3, 1), id(3, 4)]; s.seats[1].hand = [id(1, 7), id(0, 6)];
const first = look(s.table);
assert(!undoable(s, 0), 'nothing to undo yet');
assert(lay(s, 0, [[...fire, id(0, 5)]]).ok && lay(s, 1, [[...tide, id(1, 7)]]).ok, 'both add');
assert(undo(s, 0) && s.seats[0].hand.includes(id(0, 5)) && !s.seats[0].fresh.length && s.table.some((t) => t.includes(id(1, 7))), 'one takes theirs back, the other\'s stays');
assert(undo(s, 1) && look(s.table) === first && !undo(s, 1), 'and all is as it was');
assert(lay(s, 0, [[...fire, id(0, 5)]]).ok && lay(s, 1, [[...fire, id(0, 5), id(0, 6)]]).ok, 'one builds on the other');
assert(!undoable(s, 0) && !undo(s, 0), 'what somebody has built on stays');
assert(undo(s, 1) && undo(s, 0) && look(s.table) === first, 'until they take theirs back');
assert(lay(s, 0, [[...fire, id(0, 5)]]).ok && takeBack(s, 0, id(0, 5)) && look(s.table) === first, 'back to the hand');
assert(undo(s, 0) && s.table.some((t) => t.includes(id(0, 5))) && !s.seats[0].hand.includes(id(0, 5)), 'and that is undone too');
assert(sendOut(s, 0, id(3, 1)) && s.seats[0].out === id(3, 1) && undo(s, 0) && s.seats[0].out === -1 && s.seats[0].hand.includes(id(3, 1)), 'one sent alone comes back as well');
assert(sendOut(s, 0, id(3, 1)) && takeBack(s, 0, id(3, 1)) && !s.past.some((e) => e.out), 'dragged back there is nothing of it to undo');
const all = [...s.table.flat(), ...s.seats[0].hand, ...s.seats[1].hand];
assert(new Set(all).size === all.length && all.length === 14, 'nobody is lost or there twice');

// Whoever is ready is asked again when somebody makes the turn end with much less light.
{
    const g = game.begin(5); game.sit(g, 0, 'Ada', null); game.sit(g, 1, 'Bo', null);
    const lit = [id(1, 7), id(1, 8), id(1, 9)], hit = [id(0, 1), id(0, 2), id(0, 3)];
    Object.assign(g, { table: [hit, lit], started: [], charms: [], past: [] });
    g.keeper = { ...g.keeper, habits: [], life: 500, full: 500, turn: 0 }; g.us.light = g.us.full * 0.6; g.seats[0].hand = [id(3, 1)]; g.seats[1].hand = [id(2, 1)];
    let asked = 0, kept = 0;
    for (const less of [0.02, 0.5]) {
        g.seats[0].ready = true; g.us.light = g.us.full * 0.6;
        const was = { ...forecast(g), light: forecast(g).light + g.us.full * less };
        changedBy(g, 1, was);
        if (g.seats[0].ready) kept++; else asked++;
    }
    assert(kept === 1 && asked === 1, 'a little less light asks nobody again, much less does');
    const word = g.log.findLast((o) => o.t === 'worse');
    assert(word && word.who === 1 && word.light[0] > word.light[1], 'and says who and how much');
}

const climb = (people) => {
    const g = game.begin(9);
    for (let i = 0; i < people; i++) game.sit(g, i, 'p' + i, null);
    g.floor = 2; g.us.light = g.us.full; g.keeper.life = 1;
    const own = (t) => t.some((x) => x % 36 < 9);
    assert(g.table.some(own), 'somebody strikes');
    step(g, Array(people).fill([READY, 1]));
    for (let i = 0; i < 3000 && g.phase !== 'spoils'; i++) step(g);
    g.us.light = g.us.full;
    const roused = g.roused;
    g.offer = ['dawn'];
    step(g, Array(people).fill([PICK, 0, 0]));
    assert(g.phase === 'plan' && g.floor === 3 && g.table.length > 0, 'the next floor');
    return [roused, g.keeper.roused, asleep(g).length === g.table.flat().length, asleep(g).length, forecast(g).dealt];
};
const two = climb(2), one = climb(1);
assert(two[0] === 1 && two[1] === 1, 'a win in one turn with the light left rouses the next');
assert(two[2] && two[4] === 0, 'what climbs on with two arrives asleep');
assert(one[3] === 0, 'with somebody alone it is awake');
console.log('PASS undo');
