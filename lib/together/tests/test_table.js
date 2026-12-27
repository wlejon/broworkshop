// What may be laid and what may not, and that nothing is ever lost of the table.
import { PIECES, kindOf, strays, land, landAt, withPlan, find, arrange } from '/lib/together/table.js';
import { spotsToBytes, spotsFromBytes } from '/lib/together/commands.js';

/** The piece of a number and a colour; `copy` 0 or 1. */
const p = (n, c, copy = 0) => copy * 36 + c * 9 + n - 1;
const run = (from, to, c, copy = 0) => Array.from({ length: to - from + 1 }, (_, i) => p(from + i, c, copy));
const same = (a, b, what) => assert(JSON.stringify(a) === JSON.stringify(b), what + ': ' + JSON.stringify(a) + ' for ' + JSON.stringify(b));

same([kindOf(run(2, 5, 1)), kindOf([p(4, 0), p(4, 1), p(4, 2)]), kindOf([p(4, 0), p(4, 0, 1), p(4, 2)]), kindOf(run(2, 3, 1)), kindOf([p(8, 0), p(9, 0), p(1, 0)])], ['run', 'group', '', '', ''], 'sets');
same(strays([...run(2, 5, 1), p(9, 3)]), [p(9, 3)], 'the odd one is pointed at');

const table = [run(2, 7, 0), [p(5, 1), p(5, 2), p(5, 3)]];
let r = land(table, [p(4, 0, 1)], [[...run(2, 4, 0)], [p(4, 0, 1), p(5, 0), p(6, 0), p(7, 0)]]);
assert(r.ok && r.table.length === 3 && !r.hand.length && r.moved === 3, 'a run is split round a second four: ' + JSON.stringify(r));
r = land(table, [p(6, 1)], [[p(5, 1), p(6, 1), p(7, 0)]]);
assert(!r.ok && r.why === 'sets', 'nonsense does not land');
assert(land(table, [], [run(2, 4, 0)]).why === 'nothing' && land(table, [], [[p(9, 3), p(8, 3), p(7, 3)]]).why === 'pieces', 'only what one has');
assert(withPlan(table, [[p(4, 0)]]).filter((s) => s.from === 'left').length === 2, 'a run falls into its stretches');

const wall = [{ place: 0, ids: run(1, 4, 0) }, { place: 3, ids: [p(7, 0), p(7, 1), p(7, 2)] }];
let w = landAt(wall, [], [{ place: 5, ids: run(1, 4, 0) }]);
assert(w.ok && w.moved === 4 && w.spots.map((s) => s.place).join() === '3,5', 'a set is carried to another place');
w = landAt(wall, [p(5, 0)], [{ place: 0, ids: run(1, 5, 0) }]);
assert(w.ok && w.moved === 0 && w.laid.length === 1, 'a set grows where it stands');
assert(landAt(wall, [], [{ place: 3, ids: run(1, 4, 0) }]).why === 'place', 'where one stands no other can');
assert(landAt(wall, [], [{ place: 5, ids: run(2, 4, 0) }]).why === 'sets', 'nothing is left lying');
assert(landAt(wall, [], [{ place: 0, ids: run(1, 4, 0) }]).why === 'nothing', 'as it was is no plan');
same(spotsFromBytes(spotsToBytes(w.spots)), w.spots, 'places survive being bytes');
assert(spotsFromBytes([3]) === null && spotsFromBytes([3, 4, 1]) === null, 'nonsense is no plan');

// Whole games of whatever find() proposes.
let seed = 3, landings = 0, remakes = 0;
const rnd = (n) => { seed = seed * 48271 % 2147483647; return seed % n; };
for (let g = 0; g < 20; g++) {
    const bag = Array.from({ length: PIECES }, (_, i) => i);
    for (let i = bag.length - 1; i > 0; i--) { const j = rnd(i + 1); [bag[i], bag[j]] = [bag[j], bag[i]]; }
    let t = [], hand = bag.splice(0, 10);
    while (bag.length) {
        const f = find(t, hand, { deep: 2, tries: 400 });
        if (!f) { hand.push(bag.pop()); continue; }
        const l = land(t, hand, f.plan), all = [...t.flat(), ...hand].sort();
        assert(l.ok && l.table.every(kindOf), 'what is found lands');
        same([...l.table.flat(), ...l.hand].sort(), all, 'no piece comes or goes');
        landings++; remakes += l.moved > 0;
        t = l.table; hand = l.hand;
    }
    assert(arrange(t.flat(), { most: 1 }), 'what lies can be laid afresh');
}
console.log('PASS table: ' + landings + ' landings, ' + remakes + ' remakes');
