// test_shatterbank.js — the rules by themselves, and the page by its own controls.
//   bro-headless --no-gpu --grant declared games/shatterbank games/shatterbank/tests/test_shatterbank.js [-- <folder for pictures>]
import { TILES, HOLES, CARRY, SHIFT, SMASH, THROWER, HAMMER, BELL, MIRROR, SNEAK, TOLL, ring, act, reach, force, growth, interest, tileAt, sum, copy, WAGERS } from '/app/floor.js';
import { createState, order, OPS, PLAY, MATES, RINGS, GIFTS, OVER, BELLS, playing, lies, roll } from '/app/rules.js';
import { ahead } from '/app/partner.js';
import { RAISE, mayRaise, game, shutters, others, ONE, TWO, ALLIES, WITHOUT, ANSWER } from '/app/game.js';
import { YES, AFTER, NO } from '/lib/together/again.js';
import { STILL, isStill } from '/lib/together/still.js';

let n = 0;
const ok = (is, what) => { if (!is) throw new Error('not so: ' + what); n++; };
const same = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), `${what}: ${JSON.stringify(a)} is not ${JSON.stringify(b)}`);
const last = bro.app.argv.at(-1) || '', folder = last.startsWith('/') && !last.endsWith('.js') ? last : '';
const shot = (name) => { if (folder) { advanceTime(17); flush(); screenshot(`${folder}/shatter-${name}.png`); } };

const floor = (gold = {}, guards = [], thieves = [], cracks = {}) => ({ gold: Array.from({ length: TILES }, (_, t) => gold[t] || 0), cracks: Array.from({ length: TILES }, (_, t) => cracks[t] || 0), guards: guards.map(([kind, at, grown = 0]) => ({ kind, at, grown })), thieves: thieves.map(([kind, door, hearts]) => ({ kind, door, at: -1, late: 0, hearts })), lost: 0, stolen: 0, felled: 0, bears: 0 });
const A = tileAt(4, 3), B = tileAt(5, 3), C = tileAt(2, 3);
{
    let f = ring(floor({ [A]: 6 }, [], [[SNEAK, 0, 3]]));
    same([f.gold[A], f.stolen], [2, 4], 'a thief nobody stops carries off what it can');
    const seen = []; ring(floor({ [A]: 6, [C]: 5 }, [], [[SNEAK, 0, 3]]), (e) => seen.push(e));
    ok(seen.find((e) => e.what === 'take').at === A, 'it goes for the tallest pile, though another is nearer');
    f = ring(floor({ [A]: 6 }, [[THROWER, B, 3]], [[SNEAK, 0, 3]]));
    same([sum(f), f.felled], [8, 1], 'one that falls drops its own gold as well');
    same([ring(floor({ [A]: 9 })).cracks[A], ring(floor({ [A]: 10 })).cracks[A]], [0, 1], 'a heavy pile cracks the floor');
    f = ring(floor({ [A]: 25 })); same([sum(f), f.lost, f.cracks[A]], [0, 25, HOLES], 'too heavy a pile breaks it');
    f = ring(floor({ [A]: 20 })); same([f.bears, f.gold[A]], [interest(20), 20 + interest(20)], 'a tall pile bears interest');
    f = floor({ [A]: 13 }, [[HAMMER, B]]); ok(act(f, SMASH, A, B), 'a pile is smashed');
    same([f.gold[A], f.guards[0].grown, f.cracks[A]], [0, growth(13), HOLES], 'the gold is gone, the guard has grown, the floor is broken');
    ok(!act(floor({ [A]: 3 }, [[HAMMER, B]]), SMASH, A, B) && !act(floor({ [C]: 9 }, [[HAMMER, B]]), SMASH, C, B), 'not too small a one, and not from afar');
    f = floor({ [A]: 9, [C]: 3 }); ok(act(f, CARRY, A, C) && f.gold[C] === 12 && act(f, CARRY, C, A, true) && f.gold[A] === 6 && f.gold[C] === 6, 'piles are carried together, and by halves');
    f = floor({ [A]: 5 }, [[HAMMER, B], [MIRROR, tileAt(5, 2), 2]]); same(force(f, f.guards[0]), 2 + 2 * 3, 'a mirror lends what it has grown, and a Hammer has twice as much of it');
    ok(!reach(f, SHIFT, B).includes(A) && reach(f, CARRY, A).every((t) => t !== B), 'a guard does not stand on gold, nor gold on a guard');
    ok(!reach(floor({ [A]: 5 }, [], [], { [B]: 3, [tileAt(3, 3)]: 3, [tileAt(4, 2)]: 3, [tileAt(4, 4)]: 3 }), CARRY, A).length, 'nothing is carried over a hole');
    f = ring(floor({ [A]: 20 }, [], [[TOLL, 0, 99]])); same([f.stolen, sum(f)], [20, 0], 'the Toll takes a whole pile');
}
{
    // What is shown beforehand is what comes, partners and all; and it is the same each time.
    for (const wit of [30, 95]) {
        const table = game.begin(5), none = [null, null, null, null]; game.sit(table, 0, 'Ann', null); game.step(table, none, [[OPS.RUN, 2, wit], null, null, null]);
        const [s] = table.houses; let bells = 0;
        for (let i = 0; i < 30000 && s.phase !== OVER; i++) {
            let say = null, then = null;
            if (s.phase === PLAY && !s.players[0].done && s.t > 2) { then = ahead(s, s.floor); say = [OPS.DONE]; }
            if (s.phase === GIFTS && s.players[0].gift < 0) say = [OPS.GIFT, 1];
            game.step(table, none, [say, null, null, null]);
            if (!then) continue;
            while (s.phase !== RINGS && s.phase !== OVER) game.step(table, none, none);
            if (JSON.stringify(s.floor.gold) !== JSON.stringify(then.after.gold) || s.floor.stolen !== then.after.stolen) ok(false, `bell ${s.bell} came as it was shown`);
            bells++;
        }
        ok(s.phase === OVER && bells >= 3, `${bells} bells came as they were shown`); ok(s.players[0].book.nights === 1, 'and the night is in the book');
    }
    const none = [null, null, null, null], table = game.begin(6); game.sit(table, 0, 'Ann', null); game.sit(table, 1, 'Ben', null); const run = [OPS.RUN, 1, 60];
    game.step(table, none, [run, null, null, null]); same(table.runs, 0, 'one alone does not end the night of the others'); game.step(table, none, [null, run, null, null]); const [s] = table.houses; same([table.runs,s.players.map((p) => p.on)], [1, [true, true, true, false]], 'both do');
    const t = s.floor.gold.findIndex((g) => g), to = reach(s.floor, CARRY, t)[0], was = JSON.stringify(s.floor), { hands } = s.players[0];
    order(s, s.players[0], [OPS.DEED, CARRY, t, to, 0]); ok(s.players[0].hands === hands - 1 && !s.floor.gold[t], 'a pile is carried'); order(s, s.players[1], [OPS.UNDO]); ok(!s.floor.gold[t], 'nobody takes back what another did'); order(s, s.players[0], [OPS.UNDO]);
    ok(JSON.stringify(s.floor) === was && s.players[0].hands === hands, 'and taken back'); same(s.players[0].did.deeds, 0, 'and is not counted');
    // Two mean the same pile: whoever comes second does nothing by it, and loses nothing.
    { const [a, b] = s.players, saw = lies(s.floor, t), full = b.hands, ways = reach(s.floor, CARRY, t); order(s, a, [OPS.DEED, CARRY, t, ways[0], 1, saw]); const now = JSON.stringify(s.floor); order(s, b, [OPS.DEED, CARRY, t, ways[1], 0, saw]); ok(JSON.stringify(s.floor) === now && b.hands === full && s.events.at(-1).what === 'moved', 'a pile somebody else has halved meanwhile is left alone'); order(s, a, [OPS.UNDO]); }
    // One's own last deed can come out from under what others did since, unless that rests on it.
    { const [a, b] = s.players, keep = JSON.stringify(s.floor), [A, B] = [a.hands, b.hands], n = s.floor.gold[t]; s.back = []; s.held = [t]; s.floor.gold.fill(0); s.floor.cracks.fill(0); s.floor.gold[t] = n; const far = [...Array(TILES).keys()].find((k) => k !== t && k !== to && Math.abs(k - t) > 20 && !s.floor.guards.some((g) => g.at === k)); s.floor.gold[far] = 5; const there = reach(s.floor, CARRY, far).find((k) => k !== t && k !== to);
        order(s, a, [OPS.DEED, CARRY, t, to, 0]); order(s, b, [OPS.DEED, CARRY, far, there, 0]); order(s, a, [OPS.UNDO]); same([s.floor.gold[t], s.floor.gold[to], s.floor.gold[there], a.hands, b.hands, s.held, s.back.length], [n, 0, 5, A, B - 1, [t], 1], 'a deed comes out from under another\'s'); order(s, b, [OPS.UNDO]); same([s.floor.gold[far], b.hands], [5, B], 'and theirs after it');
        order(s, a, [OPS.DEED, CARRY, t, to, 0]); order(s, b, [OPS.DEED, CARRY, to, reach(s.floor, CARRY, to).find((k) => k !== t), 0]); order(s, a, [OPS.UNDO]); same([s.floor.gold[t], a.hands, s.events.at(-1).what], [0, A - 1, 'late'], 'but not when that was done with the same gold');
        s.back = []; s.floor.gold.fill(0); s.floor.gold[t] = n; const q = reach(s.floor, CARRY, t).find((k) => k !== to); s.floor.gold[q] = 5; order(s, a, [OPS.DEED, CARRY, t, to, 0]); order(s, b, [OPS.DEED, CARRY, q, t, 0]); order(s, a, [OPS.UNDO]); same([s.floor.gold[t], s.floor.gold[to], s.events.at(-1).what], [5, n, 'late'], 'nor when somebody has put something where it lay');
        s.floor = JSON.parse(keep); s.held = []; s.back = []; a.hands = A; b.hands = B; }
    // Whoever has rung on a better outcome is asked again.
    { const [a, b] = s.players, f = s.floor, keep = JSON.stringify(f); f.thieves = []; f.gold.fill(0); f.gold[t] = 20; f.cracks.fill(0); f.guards = [{ kind: THROWER, at: t + 1, grown: 0 }]; s.players[2].hands = 0;
        order(s, a, [OPS.DONE]); order(s, b, [OPS.DEED, SMASH, t, t + 1, 0]); order(s, b, [OPS.DONE]); same([a.done, b.done, s.events.at(-1).what], [false, true, 'again'], 'gold is gone that was there when one rang'); order(s, a, [OPS.DONE]); same([a.done, b.done], [true, true], 'and one may ring all the same');
        order(s, a, [OPS.DONE]); order(s, b, [OPS.UNDO]); s.floor = JSON.parse(keep); s.back = []; s.players[2].hands = 1; }
    // What partners are to leave alone.
    { const [first] = ahead(s, s.floor).mates[0].words, { from } = first; order(s, s.players[0], [OPS.HOLD, from]); same(s.held, [from], 'a thing is held'); ok(ahead(s, s.floor).mates[0].words.every((w) => w.from !== from && w.to !== from), 'and partners leave it alone');
        const deed = s.floor.gold[from] ? CARRY : SHIFT, goal = reach(s.floor, deed, from)[0]; order(s, s.players[0], [OPS.DEED, deed, from, goal, 0]); same(s.held, [goal], 'the mark goes along'); order(s, s.players[0], [OPS.UNDO]); same(s.held, [from], 'and comes back'); order(s, s.players[0], [OPS.HOLD, from]); same(s.held, [], 'and is taken off'); }
    game.leave(table, 1); same([s.players[1].on, s.players[1].computer, s.players[1].name], [true, true, 'Mirre'], 'the computer goes on for whoever goes');
    game.sit(table, 1, 'Ben', null); ok(!s.players[1].computer && s.players[1].name === 'Ben', 'and gives the seat back');
}
{
    // Two houses: how people and computers are spread, that the thieves are the same, and who wins.
    const none = [null, null, null, null], kinds = (g) => g.houses.map((h) => h.players.map((p) => (p.on ? (p.computer ? 'c' : 'p') : '-')).join('')), at = (mode, names) => { const g = game.begin(9); names.forEach((name, i) => game.sit(g, i, name, null)); game.step(g, none, names.map(() => [OPS.RUN, 0, 60, mode])); return g; };
    same(kinds(at(ONE, ['Ann'])), ['p---', 'c---'], 'one against a computer'); same(kinds(at(ONE, ['Ann', 'Ben'])), ['p---', '-p--'], 'one against one');
    same(kinds(at(TWO, ['Ann', 'Ben'])), ['pc--', 'cp--'], 'two against two, people in both'); same(kinds(at(ALLIES, ['Ann', 'Ben'])), ['pp--', 'cc--'], 'and people in one');
    same(kinds(at(TWO, ['Ann', 'Ben', 'Cid', 'Dee'])), ['p-p-', '-p-p'], 'four people');
    // After a duel one gets up, and the other begins a night with everybody in one house: no seat stays in a house that is gone.
    { const d = at(ONE, ['Ann', 'Ben']), go = (k, say = none) => { for (let i = 0; i < k; i++) game.step(d, none, say); }; go(20); for (const s of d.houses) s.phase = OVER; go(5);
        game.leave(d, 1); go(5); go(1, [[OPS.RUN, 1, 60, 0], null, null, null]); go(30); same([d.houses.length, d.at, d.houses[0].phase, playing(d.houses[0])], [1, [0, 0, 0, 0], PLAY, 2], 'whoever is left begins another night alone');
        game.sit(d, 1, 'Cid', null); go(5); same(d.houses[0].players[1].name, 'Cid', 'and whoever comes then sits in it'); }
    { // Somebody new against somebody at the first bell: both begin again; later, or somebody who only comes back: not. Whose place it was is known by name.
        const d = at(ONE, ['Ann']), run = d.runs; for (let i = 0; i < 90; i++) game.step(d, none, []);
        game.sit(d, 1, 'Ben', null); same([d.runs, kinds(d), d.houses.map((s) => s.bell)], [run + 1, ['p---', '-p--'], [1, 1]], 'who comes at the first bell begins together with the other');
        game.leave(d, 1); game.sit(d, 1, 'Ben', null); same(d.runs, run + 1, 'whoever comes back does not');
        const e = at(ONE, ['Ann']); for (const s of e.houses) s.bell = 5; e.houses[1].players[0].did.deeds = 3; game.sit(e, 1, 'Ben', null);
        same([e.houses.map((s) => s.bell), e.houses[1].players[1].past], [[5, 5], ['Ilse']], 'nor does one who comes later, and the computer is on the last page by its name'); }
    const g = at(ONE, ['Ann', 'Ben']), kindsOf = (s) => s.floor.thieves.map((t) => t.kind).join();
    game.sit(g, 2, 'Cid', null); same(g.houses.map(playing), [2, 2], 'a third does not make it uneven'); const [a, b] = g.houses;
    game.leave(g, 2);
    let alike = 0; const came = [{}, {}];
    for (let i = 0; i < 60000 && !g.counted; i++) {
        const words = g.houses.map((s, h) => { const p = s.players[h]; return s.phase === PLAY && !p.done && (h === 0 || s.t > 200) ? [OPS.DONE] : s.phase === GIFTS && p.gift < 0 ? [OPS.GIFT, 0] : null; });
        g.houses.forEach((s, h) => { if (s.phase !== PLAY || came[h][s.bell]) return; came[h][s.bell] = kindsOf(s); const there = came[1 - h][s.bell]; if (there) { ok(there === came[h][s.bell], 'the same thieves come to both'); alike++; } });
        if (others(g, 1).rung > b.sums.length) ok(false, 'nobody hears of a bell they have not come to');
        game.step(g, none, [...words, null, null]);
    }
    ok(g.counted && alike > 1, 'both nights end'); const won = [0, 1].map((h) => g.houses[h].players[h].book.duels);
    {
        // After a floor both houses meet before the same four gifts: the poorer one takes first, and nobody waits for a house that is over.
        const m = at(ONE, ['Ann', 'Ben']), [x, y] = m.houses, to = (s, sum) => Object.assign(s, { phase: GIFTS, bell: 4, t: 0, gifts: [], waits: 1, taken: -1, last: { ...s.last, sum } }), go = (n, say = none) => { for (let i = 0; i < n; i++) game.step(m, none, say); };
        x.meets && y.meets || ok(false, 'they are to meet'); to(x, 50); go(90, [[OPS.GIFT, 0], null, null, null]); same([x.phase, x.waits, x.gifts], [GIFTS, 1, []], 'the first to come waits'); to(y, 30); go(1);
        same([x.waits, y.waits, x.gifts.length, `${x.gifts}` === `${y.gifts}`], [2, 0, 4, true], 'four gifts, and the poorer takes first'); go(30); const [, k] = y.gifts; go(1, [[OPS.GIFT, 0], [OPS.GIFT, 1], null, null]); go(4);
        same([y.bell, x.phase, x.waits, x.gifts.includes(k), x.gifts.length, x.taken], [5, GIFTS, 0, false, 3, k], 'then the other, of what is left'); go(30); go(1, [[OPS.GIFT, 2], null, null, null]); go(3); same([x.bell, y.events.some((e) => e.what === 'theirs' && e.k === x.took[1])], [5, true], 'and each hears what the other took');
        to(x, 50); y.phase = OVER; go(1); same([x.waits, x.gifts.length], [0, 3], 'nobody waits for a house that is over');
    }
    {
        // On each floor they wager on something: the better house finds the prize on the next floor, even ones share it; the last prize is counted at dawn.
        const m = at(ONE, ['Ann', 'Ben']), [x, y] = m.houses, go = (n, say = none) => { for (let i = 0; i < n; i++) game.step(m, none, say); };
        same([x.floor.aim, x.floor.aim.prize], [y.floor.aim, 10], 'the same wager in both'); const { kind } = x.floor.aim;
        const meet = (a, b) => { [[x, a], [y, b]].forEach(([s, n]) => Object.assign(s, { phase: GIFTS, bell: 4, t: 0, gifts: [], waits: 1, taken: -1, marks: [0, 0, 0, n], last: { ...s.last, sum: 40 } })); go(1); return [x.prize, y.prize]; };
        same(meet(3, 3), [5, 5], 'even'); same(meet(2, 5), [0, 10], 'the better one'); same(x.wagered.theirs, 5, 'and it is told');
        for (let i = 0; i < 400 && (x.phase === GIFTS || y.phase === GIFTS); i++) go(1, [x, y].map((s, h) => (s.phase === GIFTS && !s.waits && s.players[h].gift < 0 ? [OPS.GIFT, 0] : null)).concat(null, null));
        const best = y, other = x; ok(best.floor.gold.includes(10) && best.prize === 0, 'the prize lies there'); same([best.floor.aim, best.floor.aim.kind === kind, best.floor.aim.prize], [other.floor.aim, false, 20], 'and the next wager is on something else');
        same([WAGERS[1].of({ gold: [3, 9, 1] }), WAGERS[2].of({ gold: [10, 9, 24] })], [9, 2], 'what counts');
        // Each house may raise a floor's wager once, not at its last bell; the other hears of it, also one that comes to the floor later.
        {
            const r = at(ONE, ['Ann', 'Ben']), [a, b] = r.houses, step = (say) => game.step(r, none, say), quiet = [null, null, null, null]; a.phase = b.phase = PLAY; a.bell = 3; b.bell = 1;
            step([[RAISE], null, null, null]); step(quiet); same([a.floor.aim.prize, b.floor.aim.prize, mayRaise(r, 0), mayRaise(r, 1)], [20, 20, false, true], 'one raises, and both have it');
            same([a, b].map((s) => s.events.findLast((e) => e.what === 'raised')?.own), [true, false], 'both hear whose it was'); step([[RAISE], [RAISE], null, null]); step(quiet); same([a.floor.aim.prize, b.floor.aim.prize], [30, 30], 'the other may as well, nobody twice');
            r.raised = [0, 0, 0]; b.bell = 4; step([null, [RAISE], null, null]); same(r.raised, [0, 0, 0], 'not at the last bell of a floor');
        }
        same(createState(5).floor.aim, undefined, 'one house alone has none');
        // At a floor's last bell nobody sees what the other does, until one has rung.
        const see = (p, q, a, b) => { Object.assign(x, { phase: p, bell: a }); Object.assign(y, { phase: q, bell: b }); return shutters(m, 0); };
        same([see(PLAY, PLAY, 7, 7), see(PLAY, PLAY, 8, 8), see(PLAY, GIFTS, 8, 8), see(GIFTS, PLAY, 8, 8), see(PLAY, PLAY, 8, 7), see(OVER, PLAY, 12, 12)], [false, true, true, false, false, false], 'the shutters');
        // The last floor's prize.
        const end = (a, b, won = true) => { [[x, a], [y, b]].forEach(([s, n], h) => { Object.assign(s, { phase: OVER, bell: 12, sum: 100, won: h || won, prize: 0, wagers: [], marks: [...new Array(11).fill(0), n] }); s.floor.ground = 2; s.floor.aim = { kind: 0, prize: 30, rival: null }; }); m.counted = false; go(1); return [x.sum, y.sum]; };
        same([end(9, 4), end(4, 9), end(5, 5), end(9, 4, false)], [[130, 100], [100, 130], [115, 115], [100, 100]], 'the last wager is counted with the gold'); go(3); same(x.sum, 100, 'once'); same(x.wagers.length, 1, 'and it is told');
    }
    same([9, 10, 12, 13, 16, 17].map((n, i) => ring({ ...floor({ [A]: n }), ground: i >> 1 }).cracks[A]), [0, 1, 0, 1, 0, 1], 'each floor bears more than the one before');
    // Half of what falls through one floor lies in the other house at its next bell, and is added to a night that is over.
    {
        const q = at(ONE, ['Ann', 'Ben']), [one, two] = q.houses, t = one.floor.gold.findIndex((n) => n), ring = () => { game.step(q, none, [one.phase === PLAY ? [OPS.DONE] : null, null, null, null]); for (let i = 0; i < 6000 && one.bell === 1; i++) game.step(q, none, none); };
        one.floor.gold[t] = 60; one.floor.thieves = []; ring(); const n = Math.floor(one.last.lost / 2);
        ok(n >= 30, 'the floor broke: ' + one.last.lost); same([two.coming, two.bell], [n, 1], 'and half of it is on its way');
        const had = two.floor.gold.filter((v) => v).length; game.step(q, none, [null, [OPS.DONE], null, null]); for (let i = 0; i < 6000 && two.bell === 1; i++) game.step(q, none, none);
        ok(two.coming === 0 && two.floor.gold.includes(n) && had, 'and then it is there'); two.phase = OVER; two.sum = 5; roll(two, 7); same([two.sum, two.late], [12, 7], 'or it is counted with the rest');
    }
    {
        // Whoever has seen enough of the bell lets it go by quickly, once all in the house want that.
        const long = (say) => { const q = game.begin(9); game.sit(q, 0, 'Ann', null); game.sit(q, 1, 'Ben', null); const [s] = q.houses; game.step(q, none, [[OPS.DONE], [OPS.DONE], null, null]); let k = 0, said = false; for (let i = 0; i < 6000 && s.bell === 1; i++) { const now = s.phase === RINGS && !said; if (s.phase === RINGS) k++; if (now) said = true; game.step(q, none, now ? say : none); } return k; };
        const all = long(none), one = long([[OPS.DONE], null, null, null]), both = long([[OPS.DONE], [OPS.DONE], null, null]);
        ok(one === all && both * 4 < all, `the bell goes by quickly when both want it: ${[all, one, both]}`);
    }
    // A game that is copied after every step stays the same as one that never is: nothing in it is there twice.
    for (const mode of [0, ONE, TWO, ALLIES]) {
        let x = game.begin(4), y = game.begin(4), apart = -1; const both = (f) => { f(x); f(y); };
        both((g) => game.sit(g, 0, 'Ann', null)); both((g) => game.step(g, none, [[OPS.RUN, 2, 60, mode], null, null, null]));
        for (let i = 0; i < 2400 && apart < 0; i++) {
            if (i === 90 || i === 1500) both((g) => game.sit(g, 1, 'Ben', null)); if (i === 700 || i === 2100) both((g) => game.leave(g, 1)); if (i === 1000) both((g) => game.sit(g, 2, 'Cid', null));
            const words = [0, 1, 2, 3].map((k) => { const h = x.houses[x.at[k]], p = h.players[k]; if (!p.on || p.computer) return null; if (h.phase === GIFTS && p.gift < 0) return [OPS.GIFT, 1]; if (h.phase !== PLAY || p.done) return null; const from = h.floor.gold.findIndex((q) => q); return p.hands > 1 && from >= 0 ? [OPS.DEED, CARRY, from, reach(h.floor, CARRY, from)[0] ?? 0, 0] : h.t % 40 ? null : [OPS.DONE]; });
            y = JSON.parse(JSON.stringify(y)); both((g) => game.step(g, none, words));
            if (JSON.stringify(x) !== JSON.stringify(y)) apart = i;
        }
        ok(apart < 0, `mode ${mode} stays the same when copied (apart at step ${apart})`);
    }
    same(won, [{ nights: 1, won: a.sum > b.sum ? 1 : 0 }, { nights: 1, won: b.sum > a.sum ? 1 : 0 }], `and the richer has won, ${a.sum} against ${b.sum}`);
}
{
    // Two who point at different gifts: nothing is taken until one changes over, or asks chance.
    const none = [null, null, null, null], at = () => { const g = game.begin(9), step = (k, say = none) => { for (let i = 0; i < k; i++) game.step(g, [0, 0, 0, 0], say); }; game.sit(g, 0, 'Ada'); game.sit(g, 1, 'Bo'); step(1, [[OPS.RUN, 0, 60, 0], [OPS.RUN, 0, 60, 0], null, null]); const s = g.houses[0]; Object.assign(s, { phase: GIFTS, t: 0, toss: false, gifts: [0, 1, 2], bell: 4 }); return { s, step }; };
    const one = at(); one.step(1, [[OPS.GIFT, 1], null, null, null]); one.step(1, [[OPS.GIFT, 9], [OPS.GIFT, 2], null, null]); one.step(200); same([one.s.phase, one.s.toss], [GIFTS, false], 'two gifts pointed at, and none is taken'); one.step(1, [null, [OPS.GIFT, 1], null, null]); one.step(2); ok(one.s.phase !== GIFTS, 'one changes over, and it is');
    const two = at(); two.step(1, [[OPS.GIFT, 1], [OPS.GIFT, 2], null, null]); two.step(60); two.step(1, [null, [OPS.GIFT, 9], null, null]); two.step(2); ok(two.s.phase !== GIFTS, 'or chance decides');
}
{
    // Somebody wants a new night in the middle of one: yes, no, or after this one, which is also what no answer means.
    const none = [null, null, null, null], still = [0, 0, 0, 0], at = () => { const g = game.begin(9), step = (k, i = -1, ...w) => { for (let n = 0; n < k; n++) game.step(g, still, none.map((_, j) => (j === i ? w : null))); }; game.sit(g, 0, 'Ada'); game.sit(g, 1, 'Bo'); step(1, 0, OPS.RUN, 0, 60, 0); step(1, 1, ANSWER, YES); step(5); return { g, step, night: g.runs, p: (i) => g.houses[0].players[i] }; };
    { const { g, step, night } = at(); ok(night === 1, 'yes, and it begins'); step(1, 1, OPS.RUN, 0, 60, 0); step(5); g.houses[0].bell++; step(5); same([g.runs, !!g.houses[0].players[1].next], [night, true], 'a wish nobody answers stays, also after a bell'); g.houses[0].phase = OVER; step(3); same(g.runs, night, 'when the night is over it waits for the other to press'); step(1, 0, OPS.RUN, 0, 60, 0); step(1); same(g.runs, night + 1, 'who only has to do that'); }
    { const { g, step, night, p } = at(); step(1, 1, OPS.RUN, 0, 60, 0); step(1, 0, ANSWER, AFTER); same([g.runs, p(0).after, !!p(1).next], [night, true, true], 'after this one'); step(1, 0, ANSWER, YES); step(1); same(g.runs, night + 1, 'or now, after all'); }
    { const { g, step, night, p } = at(); step(1, 1, OPS.RUN, 0, 60, 0); step(1, 0, ANSWER, NO); same([g.runs, p(1).next, g.refused.by], [night, null, 0], 'no ends the wish, and it is known who said so'); }
    { const { g, p } = at(); p(1).did.deeds = 7; game.leave(g, 1); ok(p(1).computer && p(1).past.join() === 'Bo', 'what somebody did who got up stays under their name'); }
}
{
    // Somebody does not stir for long: whoever has rung may go on without them, and the computer plays for them.
    const none = [null, null, null, null], g = game.begin(9), step = (k, held = [0, 0, 0, 0], say = none) => { for (let i = 0; i < k; i++) game.step(g, held, say); };
    game.sit(g, 0, 'Ada'); game.sit(g, 1, 'Bo'); step(1, [0, 0, 0, 0], [[OPS.RUN, 0, 60, 0], [OPS.RUN, 0, 60, 0], null, null]); step(20);
    const s = g.houses[0], b = s.players[1]; ok(s.phase === PLAY && s.bell === 1, 'a night of two');
    const say = (...w) => [w, null, null, null];
    step(1, [0, 0, 0, 0], say(OPS.DONE)); step(STILL - 100); step(1, [0, 0, 0, 0], say(WITHOUT, 1)); ok(!b.away, 'not before they have long been still');
    step(120); ok(isStill(b), 'then they are'); step(1, [0, 0, 0, 0], say(WITHOUT, 1)); ok(b.away, 'and are gone on without');
    { const { runs: nights } = g; step(1, [0, 0, 0, 0], say(OPS.RUN, 0, 60, 0)); step(3); same([g.runs,!!s.players[0].next], [nights, true], 'a wish for a new night does not end this one while the other is away'); step(1, [0, 0, 0, 0], say(OPS.RUN, 0, 60, 0)); ok(!s.players[0].next, 'said once more it is taken back'); }
    const at = s.bell; for (let i = 0; i < 4000 && s.bell === at; i++) step(1, [1, 0, 0, 0]); ok(s.bell === at + 1 && b.away && b.did.deeds > 0, 'the bell rings, and the computer has played for them: ' + b.did.deeds);
    step(1, [0, 1, 0, 0]); ok(!b.away && !b.done, 'their first movement brings them back');
    step(1, [0, 0, 0, 0], say(OPS.DONE)); const now = s.bell; step(600); ok(s.bell === now && s.phase === PLAY, 'and they are waited for again');
    // Two houses: one whose only person is away stands still.
    const d = game.begin(9); game.sit(d, 0, 'Ada'); game.sit(d, 1, 'Bo'); game.step(d, [0, 0, 0, 0], [[OPS.RUN, 0, 60, ONE], [OPS.RUN, 0, 60, ONE], null, null]);
    ok(d.houses.length === 2, 'a duel'); const h = d.houses[d.at[1]], q = h.players[1]; q.still = STILL; d.houses[d.at[0]].players[0].done = true; game.step(d, [0, 0, 0, 0], [[WITHOUT, 1], null, null, null]);
    ok(q.away, 'in the other house as well'); const bell = h.bell; for (let i = 0; i < 900; i++) game.step(d, [1, 0, 0, 0], none); ok(h.bell === bell && h.phase === PLAY, 'where nothing is done in their name');
}
{
    ok(waitUntil(() => globalThis.shatterbank, 60000), 'the page is there');
    const page = shatterbank, { view, ui } = page, $ = (id) => document.getElementById(id), said = (id) => $(id).dataset.said || '', canvas = $('floor'); page.running = false;
    const go = (k = 1) => { for (let i = 0; i < k; i++) page.step(); advanceTime(17); flush(); };
    const at = (kind, x, y, button = 0) => canvas.dispatchEvent(new PointerEvent(kind, { clientX: x, clientY: y, button, bubbles: true }));
    // (A real press of the button: it goes to whatever lies on top there.)
    const click = (x, y) => { mouseMove(x, y); mouseDown(x, y); mouseUp(x, y); go(); };
    const looked = () => { const end = Date.now() + 20000; while (!ui.look && Date.now() < end) { go(); wallSleep(5); } go(2); return !!ui.look; };
    shot('start');
    page.begin({ mode: 0, partners: 1, wit: 60, seed: 21 }); go(4);
    let s = page.state; const p = s.players[0];
    ok(looked(), 'the page knows what the bell will bring'); shot('play');
    const t = s.floor.gold.findIndex((g) => g >= 4), [x, y] = view.foot(t);
    click(x, y - 5); ok(ui.from === t, 'a click chooses a pile'); shot('chosen');
    { const b = $('hold'); ok(!b.hidden && !b.disabled, 'with a word to the partners'); b.click(); go(3); ok(s.held.includes(t) && ui.from < 0 && b.disabled && looked(), 'who then leave it alone'); shot('held'); click(x, y - 5); b.click(); go(3); ok(!s.held.length, 'until told otherwise'); click(x, y - 5); }
    const to = reach(s.floor, CARRY, t).find((q) => !s.floor.gold[q] && q % 9 !== t % 9), [bx, by] = view.centre(to); at('pointermove', bx, by); go(); ok(ui.trial && ui.trial.gold[to] === s.floor.gold[t], 'pointing shows what would be: ' + JSON.stringify([t, to, ui.tile, ui.from, ui.still, p.hands, view.buttonAt(bx, by)])); ok(looked(), 'and what the bell would bring then'); shot('trial');
    click(bx, by); go(3); ok(s.floor.gold[to] && !s.floor.gold[t] && ui.from < 0, 'a second click carries it'); go(20);
    $('undo').click(); go(3); ok(s.floor.gold[t], 'Undo'); go(20);
    // Somebody else takes what one has in hand: the click that was still meant for it picks up nothing.
    { const o = s.players[1], hands = o.hands, was = JSON.stringify(s.floor.gold), away = reach(s.floor, CARRY, t).find((k) => k !== to && !s.floor.gold[k]); click(x, y - 5); o.hands = 1; order(s, o, [OPS.DEED, CARRY, t, away, 0]); go(2); ok(ui.from < 0, 'what somebody else moves is no longer in hand');
        s.floor.gold[to] = 3; click(bx, by); ok(ui.from < 0 && said('say').includes('moved it'), 'and the next click does nothing: ' + said('say')); go(20); click(bx, by); ok(ui.from === to, 'but the one after it chooses'); click(bx, by);
        s.floor.gold = JSON.parse(was); s.back = []; o.hands = hands; o.did.deeds--; advanceTime(950); go(3); /* (For a moment nothing can be sent where somebody has just been.) */ }
    { const [ax, ay] = view.foot(t); at('pointermove', ax, ay); at('pointerdown', ax, ay); at('pointermove', bx, by); go(); at('pointerup', bx, by); go(6); ok(s.floor.gold[to] && !s.floor.gold[t], 'dragging does the same'); $('undo').click(); go(22); }
    // By halves.
    click(x, y - 5); for (let k = 0; k < 9; k++) { const b = view.buttons().find((q) => q.half); at('pointermove', x + (b.x - x) * k / 8, y + (b.y - y) * k / 8); go(2); } const half = view.buttons().find((b) => b.half); ok(half && !ui.trial, 'a button for half of it, which stays as one goes there'); const had = s.floor.gold[t]; click(half.x, half.y); click(bx, by); go(3); same([s.floor.gold[t], s.floor.gold[to]], [had - (had >> 1), had >> 1], 'half of it is carried'); $('undo').click(); go(20);
    // Into a guard.
    const o = s.floor.guards[0], side = [o.at - 1, o.at + 1, o.at - 9, o.at + 9].find((q) => !s.floor.gold[q] && !s.floor.guards.some((g) => g.at === q)); s.floor.gold[t] = 0; s.floor.gold[side] = 14; go();
    { const [sx, sy] = view.foot(side); click(sx, sy - 6); ok(ui.from === side && looked(), 'a pile beside a guard'); shot('smash'); const b = view.buttons().find((q) => q.to === o.at); ok(b, 'has a button to smash it'); click(b.x, b.y); go(3); ok(o.grown === growth(14) || s.floor.guards[0].grown === growth(14), 'and the guard grows'); go(6); shot('burst'); go(40); }
    const g = s.floor.guards[1], [gx, gy] = view.foot(g.at); click(gx, gy - 8); ok(ui.from === g.at, 'a guard is chosen'); shot('guard'); const spot = reach(s.floor, SHIFT, g.at)[0]; click(...view.centre(spot)); go(3); ok(s.floor.guards.some((q) => q.at === spot), 'and sent: ' + JSON.stringify([spot, ui.tile, ui.from, p.hands, said('say')]));
    // (Asked on one floor after another, a great pile now here and now there, until it finds something, so that its second press is always tried.)
    const plots = s.floor.gold.map((_, k) => k).filter((k) => !s.floor.guards.some((g) => g.at === k) && !s.floor.holes?.includes?.(k)); p.hands = Math.max(p.hands, 3);
    for (let k = 0; k < 12 && ui.nudge < 0; k++) { if (k) { const at = plots[(k * 17) % plots.length]; s.floor.gold[at] = 6 + k; } say_(); }
    function say_() { go(3); $('hint').click(); ok(waitUntil(() => { go(); wallSleep(3); return said('say').startsWith('{hint}'); }, 20000), 'the hint answers: ' + said('say')); } ok(ui.nudge >= 0 && !ui.hint && !said('say').includes('{ring}'), 'first it only points: ' + said('say')); shot('nudge');
    $('hint').click(); go(); ok(ui.hint && /    ({ring} \d+ {to} \d+.*|for later)$/.test(said('say')), 'and pressed once more shows what, and says why: ' + said('say')); shot('hint');
    looked(); $('done').click(); go(3);
    for (let i = 0; i < 2000 && s.phase !== RINGS; i++) { page.step(); if (i % 20 === 0) go(); } ok(s.phase === RINGS, 'the bell rings'); shot('bell');
    for (const f of [0.3, 0.6, 0.9]) { while (s.t < f * (s.steps + 3) * 16) page.step(); go(); shot('bell-' + f); }
    for (let i = 0; i < 2000 && s.phase !== PLAY; i++) page.step(); go(); ok(s.bell === 2 && s.phase === PLAY, 'and the next quiet comes');
    // On to the gifts, a later floor and the end.
    s.bell = 4; s.t = 10; $('done').click(); page.step(); ok(!s.players[0].done, 'a click that was meant for the bell before rings nothing'); s.t = 60; $('done').click(); page.step(); ok(!s.players[0].done && said('say').endsWith('Ring anyway?'), 'and whoever has done nothing is asked once'); $('done').click(); for (let i = 0; i < 4000 && s.phase !== GIFTS && s.phase !== OVER; i++) page.step(); go(2); ok(s.phase === GIFTS && !$('gifts').hidden, 'after the fourth bell there is something to choose'); shot('gifts');
    { const card = document.querySelector('.gift'), ink = card.children[0].getContext('2d').getImageData(0, 0, card.children[0].width, card.children[0].height).data.some((v) => v); ok(ink && said('have').includes('{thrower}') && $('have').querySelectorAll('canvas').length === s.floor.guards.length, 'with a picture of it, and who one has: ' + said('have')); }
    document.querySelectorAll('.gift')[1].click(); for (let i = 0; i < 200 && s.phase !== PLAY; i++) page.step(); go(2); ok(s.bell === 5 && s.floor.cracks.every((c) => !c) && $('gifts').hidden, 'and the next floor is whole');
    page.begin({ mode: 0, partners: 3, wit: 60, seed: 77 }); go(4); s = page.state;
    for (let i = 0; i < 60000 && s.phase !== OVER; i++) { if (s.phase === PLAY && !s.players[0].done) { if (s.bell === 7 && s.t > 3) { looked(); for (let k = 0; k < 90; k++) page.view.draw(s, ui); shot('late'); const [ax, ay] = page.view.outside(s.floor, 0); ui.x = ax; ui.y = ay - 10; ui.still = false; page.view.draw(s, ui); shot('thief'); ui.still = true; } if (s.t > 46) $('done').click(); } if (s.phase === GIFTS && s.players[0].gift < 0) document.querySelectorAll('.gift')[0]?.click(); page.step(); }
    go(2); ok(s.phase === OVER && !$('over').hidden && $('sum').textContent === String(s.sum), 'the night ends with its sum'); shot('over');
    ok(JSON.parse(localStorage.getItem('shatterbank')).book.nights >= 1, 'which is kept');
    // Against another house.
    $('back').click(); document.querySelector('[data-set="mode=1"]').click(); ok($('mates').hidden && [...document.querySelectorAll('[data-set^="mode="]')].every((b) => b.dataset.says && b.querySelector('canvas')), 'the ways to play show what they are'); shot('modes');
    page.begin({ mode: ONE, wit: 60, seed: 30 }); go(4); s = page.state; Object.assign(s, { phase: GIFTS, waits: 1, gifts: [], t: 0, bell: 4, last: { sum: 20 } }); page.room.state.houses[1].bell = 4; go(2); ok(!$('gifts').hidden && !$('see').hidden, 'whoever waits for the others at the gifts'); shot('waits'); $('see').click(); go(2); ok($('gifts').hidden && !$('watching').hidden, 'can look in on them'); shot('looks-in'); $('enough').click(); go(2); ok($('watching').hidden && !$('gifts').hidden, 'and come back');
    page.begin({ mode: ONE, wit: 60, seed: 31 }); go(4); s = page.state; ok(ui.they && ui.they.many === 1, 'the other house is known');
    for (let i = 0; i < 90000 && !page.room.state.counted; i++) {
        if (s.phase === PLAY && !s.players[0].done && s.t > 46) { if (s.bell === 3 && ui.they.rung === 2) { looked(); shot('against'); } $('done').click(); }
        if (s.phase === GIFTS && s.players[0].gift < 0) document.querySelectorAll('.gift')[0]?.click();
        page.step(); if (s.phase === OVER && !page.room.state.counted && i % 40 === 0) go();
    }
    go(2); ok(page.room.state.counted && !$('against').hidden && / \d+ : \d+ /.test(said('against')), 'and who has won is said: ' + said('against')); same(document.querySelectorAll('.who').length, 2, 'with a column for each'); const got = page.room.state.houses.flatMap((h) => h.got); ok(got.length ? got.every(([bell, c]) => said('than').includes(`${c} {ring}${bell}`)) : !said('than'), 'and what rolled from one house to the other: ' + said('than')); shot('against-over');
    $('look').click(); go(3); ok(!$('watching').hidden && $('over').hidden, 'how the other house ended stays to be seen'); shot('their-end'); $('enough').click(); go(2); ok(!$('over').hidden, 'until one goes back'); page.running = true;
}
console.log(`RESULT ${n} things hold`);
