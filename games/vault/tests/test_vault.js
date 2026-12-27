// test_vault.js — the rules by themselves, and the page by its own controls.
//   bro-headless --grant declared games/vault games/vault/tests/test_vault.js [-- <folder for pictures>]
import { apart } from '/app/houses.js';
import { createState, tick, order, forces, forecast, foresee, whyNotUp, join, leave, faults, onBench, handOf, aimAt, OPS, HOME, SWEEP, QUIET, OVER, DOORS, BENCHES } from '/app/rules.js';
import { pieceOf, isCircuit, DRILL, BRACE, LURE, COIL } from '/app/sets.js';
import { asLaidOut } from '/app/plans.js';
import { lackSigns } from '/app/signs.js';
import { think } from '/app/partner.js';
import { feats } from '/app/finale.js';
import { game as whole, NIGHT, WITHOUT, ANSWER, others } from '/app/game.js';
import { YES, NO } from '/lib/together/again.js';
import { STILL, isStill } from '/lib/together/still.js';

let n = 0;
const ok = (is, what) => { if (!is) throw new Error('not so: ' + what); n++; };
const same = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), `${what}: ${JSON.stringify(a)} is not ${JSON.stringify(b)}`);
const last = bro.app.argv.at(-1) || '', folder = last.startsWith('/') && !last.endsWith('.js') ? last : '';
const shot = (name) => { if (folder) { advanceTime(17); flush(); screenshot(`${folder}/vault-${name}.png`); } };

// (Most of it is about one night: that one stands here for the table it is played at.)
const tables = new WeakMap(), of = (s) => { if (vaultOnPage() === s) return globalThis.vault.room.state; return tables.get(s); }, vaultOnPage = () => globalThis.vault?.room && globalThis.vault.state;
const game = { begin: (seed) => { const g = whole.begin(seed); tables.set(g.vaults[0], g); return g.vaults[0]; }, sit: (s, ...a) => whole.sit(of(s), ...a), leave: (s, i) => whole.leave(of(s), i), step: (s, ...a) => whole.step(of(s), ...a) };
{
    // One against another: the same house, hand and warden for both, each at their own pace, and nothing said of the other that one has not come to.
    const none = [null, null, null, null], still = [0, 0, 0, 0], g = whole.begin(12), ask = [NIGHT, 0, 60, 0, 1], step = (k, say = none) => { for (let i = 0; i < k; i++) whole.step(g, still, say); }, both = (f) => same(f(g.vaults[0]), f(g.vaults[1]), 'the same for both');
    whole.sit(g, 0, 'Ann', null); whole.sit(g, 1, 'Ben', null); step(1, [ask, ask, null, null]);
    same([g.vaults.length, g.at.slice(0, 2), g.vaults.map((s) => s.players.filter((p) => p.on).length)], [2, [0, 1], [1, 1]], 'one in each vault');
    const seen = (s) => [s.strikes.map((q) => [q.beat, q.need, q.habit]), s.where.map((w) => (w >= 100 ? 100 : w)), s.lock.need]; both(seen);
    step(30); step(1, [[OPS.DONE], null, null, null]); step(1500); same(g.vaults.map((s) => s.round), [2, 1], 'each goes at their own pace');
    same([others(g, 1).then, others(g, 0).then], [null, null], 'neither sees more of the other than they have come to');
    step(1, [null, [OPS.DONE], null, null]); step(1500); both(seen); ok(others(g, 1).then.gold === g.vaults[0].sums[0].gold && others(g, 1).mine.round === 1, 'and then one sees how the other did');
    const hand = (s, i) => handOf(s, i).length, had = hand(g.vaults[0], 0);
    whole.sit(g, 2, 'Cid', null); same([g.vaults.map((s) => s.players.filter((p) => p.on).length), g.at[2], hand(g.vaults[0], 0)], [[2, 2], 0, had], 'whoever comes makes both sides one more');
    whole.sit(g, 3, 'Dot', null); same([g.vaults.map((s) => s.players.filter((p) => p.on && !p.computer).length), g.at[3]], [[2, 2], 1], 'or takes the computer\'s place, where fewer people are'); ok(hand(g.vaults[1], 3) > 0 && !g.vaults.some(faults), 'with what it held, and all is in order');
    whole.leave(g, 3); same(g.vaults[1].players.filter((p) => p.on).map((p) => p.computer), [false, true], 'and it goes on for whoever goes');
    // After a duel one gets up, and the other begins a night with everybody in one vault: no seat stays in a vault that is gone.
    { const d = whole.begin(5), go = (k, say = none) => { for (let i = 0; i < k; i++) whole.step(d, still, say); }; whole.sit(d, 0, 'Ann', null); whole.sit(d, 1, 'Ben', null); go(1, [ask, ask, null, null]); go(20); d.counted = true; for (const s of d.vaults) s.phase = OVER; go(5);
        whole.leave(d, 1); go(5); go(1, [[NIGHT, 1, 60, 0, 0], null, null, null]); go(30); same([d.vaults.length, d.at, d.vaults[0].phase, d.vaults[0].players.filter((p) => p.on).length], [1, [0, 0, 0, 0], QUIET, 2], 'whoever is left begins another night alone');
        whole.sit(d, 1, 'Cid', null); go(5); same(d.vaults[0].players[1].name, 'Cid', 'and whoever comes then sits in it'); }
    // Against the computer, to the end: it waits for people, and the one with more gold wins.
    const h = whole.begin(31), on = (k, say = none) => { for (let i = 0; i < k; i++) whole.step(h, still, say); }; whole.sit(h, 0, 'Ann', null); on(1, [[NIGHT, 0, 60, 0, 1], null, null, null]);
    const [mine, theirs] = h.vaults; on(4000); same([mine.round, theirs.round <= 2], [1, true], 'a side of computers does not hurry ahead');
    for (let i = 0; i < 60000 && !(mine.phase === OVER && theirs.phase === OVER); i++) on(1, [mine.phase === QUIET && !mine.players[0].done && mine.t > 5 ? [OPS.DONE] : mine.phase === DOORS && mine.players[0].door < 0 ? [OPS.DOOR, 0] : null, null, null, null]);
    on(2); ok(others(h, 0).ended && whole.result(h).sums.length === 2, 'both nights end'); same([mine.players[0].book.duels.nights, mine.players[0].book.duels.won], [1, mine.sum > theirs.sum ? 1 : 0], 'and it goes into the book');
}

// --- the rules -------------------------------------------------------------------------------
const seats = (k) => [0, 1, 2, 3].map((i) => (i < k ? { name: 'P' + i } : null)), run = (kind, from, to, copy = 0) => Array.from({ length: to - from + 1 }, (_, k) => pieceOf(kind, from + k, copy));
/** A room with just these circuits, and one strike. */
function set(circuits, strike, many = 1) {
    const s = createState(5, seats(many));
    s.where.fill(-1);
    circuits.forEach((ids, b) => ids.forEach((id) => { s.where[id] = b; }));
    s.strikes = strike ? [{ need: 1, habit: 0, target: -1, x: 0, y: 0, locked: false, braced: false, lured: false, done: false, ...strike }] : [];
    return s;
}
{
    ok(isCircuit(run(DRILL, 1, 4)) && isCircuit([0, 1, 2].map((k) => pieceOf(k, 5))) && !isCircuit([pieceOf(0, 5), pieceOf(0, 5, 1), pieceOf(1, 5)]), 'what a circuit is');
    same(forecast(set([run(DRILL, 1, 4)])).coins, 16, 'four drills in one circuit give four each');
    same(forecast(set([run(DRILL, 1, 4), run(COIL, 2, 4)])).coins, 28, 'a coil doubles its beat');
    {   // Two halves of a circuit, from two hands, are one; and each may take back what was theirs.
        const s = set([run(DRILL, 1, 4)], null, 3), [a, b, c] = [DRILL, BRACE, COIL].map((k) => pieceOf(k, 7)), give = (id, i) => { s.where[id] = 100 + i; }; give(a, 0); give(b, 0); give(c, 1);
        order(s, s.players[0], [OPS.STAGE, a, 5]); order(s, s.players[0], [OPS.STAGE, b, 5]); same([onBench(s, 5).length, s.players[0].plan.length], [0, 2], 'two of three lie there as laid out');
        same([forecast(s).coins, forecast(s, asLaidOut(s)).coins], [16, 16], 'and count for nothing yet');
        order(s, s.players[1], [OPS.STAGE, c, 5]); same([onBench(s, 5).length, s.players[0].plan.length, s.players[1].plan.length], [3, 0, 0], 'the third, from another hand, makes it whole');
        same([s.players[0].did.laid, s.players[1].did.laid, s.events.findLast((e) => e.what === 'landed').with], [2, 1, [0]], 'each has laid their own');
        order(s, s.players[1], [OPS.STAGE, c, HOME]); same(onBench(s, 5).length, 3, 'one of them alone cannot break it');
        s.players[1].plan = []; for (const id of [a, b, c]) order(s, s.players[id === c ? 1 : 0], [OPS.STAGE, id, HOME]); same([s.where[a], s.where[c], onBench(s, 5).length], [100, 101, 0], 'both together take it back, each into their own hand');
        // Three hands, one piece each; and a piece that two want on different benches stands on neither.
        give(b, 2); s.players.slice(0, 3).forEach((p, i) => order(s, p, [OPS.STAGE, [a, c, b][i], 6])); same(onBench(s, 6).length, 3, 'three hands make one too'); ok(!faults(s), 'and nothing is broken');
        const t = set([run(LURE, 1, 4)], null, 2), end = pieceOf(LURE, 4); t.where[pieceOf(DRILL, 4)] = 100; t.where[pieceOf(BRACE, 4)] = 101;
        order(t, t.players[0], [OPS.STAGE, end, 5]); t.players[1].plan = [[end, 0, 6]]; order(t, t.players[0], [OPS.STAGE, pieceOf(DRILL, 4), 5]); order(t, t.players[1], [OPS.STAGE, pieceOf(BRACE, 4), 5]); ok(onBench(t, 5).length === 0 && !faults(t), 'a piece that two lay on different benches holds both up');
    }
    {   // A row that has gone off as it lies can be taken up, one by each at every bell.
        const s = set([run(DRILL, 1, 4), run(LURE, 2, 5), run(BRACE, 1, 3)], null, 2), p = s.players[0]; order(s, p, [OPS.UP, 0]); same(onBench(s, 0).length, 4, 'a new row stays');
        s.old = [...s.where]; same([forecast(s).coins, whyNotUp(s, p, 0)], [8, ''], 'an old one pays half'); order(s, p, [OPS.UP, 0]); same([onBench(s, 0).length, handOf(s, 0).length, p.fresh.length], [0, 4, 0], 'and comes into the hand');
        order(s, p, [OPS.UP, 1]); same(onBench(s, 1).length, 4, 'one at each bell'); order(s, s.players[1], [OPS.UP, 1]); same(handOf(s, 1).length, 4, 'and one for each player');
        order(s, p, [OPS.STAGE, pieceOf(DRILL, 4), 2]); ok(whyNotUp(s, s.players[1], 2).length > 0, 'none from under somebody\'s hand'); ok(!faults(s), 'nothing is broken');
        const full = set([run(DRILL, 1, 9)]); full.old = [...full.where]; for (const id of run(LURE, 1, 6)) full.where[id] = 100; ok(whyNotUp(full, full.players[0], 0).includes('14'), 'nor more than a hand holds');
    }
    const again = set([run(DRILL, 1, 4)]); again.old = [...again.where];
    same(forecast(again).coins, 8, 'the same circuit gives half the second time');
    { const less = { ...again, where: [...again.where] }, more = { ...again, where: [...again.where] }; less.where[pieceOf(DRILL, 4)] = -1; more.where[pieceOf(DRILL, 5)] = 0; same([forecast(less).coins, forecast(more).coins], [6, 25], 'also with a piece fewer, but all with one more'); }
    again.where = again.where.map((w) => (w === 0 ? 5 : w));
    same(forecast(again).coins, 8, 'and on another bench too');
    again.where[pieceOf(DRILL, 2)] = -1; again.where[pieceOf(DRILL, 2, 1)] = 5;
    same(forecast(again).coins, 8, 'and with the other copy of a piece in it');
    again.where[pieceOf(DRILL, 5)] = 5;
    same(forecast(again).coins, 25, 'with a piece more it is a new one');
    const hit = forecast(set([run(DRILL, 1, 4)], { beat: 3, n: 3 }));
    same([hit.coins, hit.falls[0].lost], [12, 4], 'what goes off on the beat of the blow has gone off');
    ok(foresee(set([run(DRILL, 1, 4), run(BRACE, 3, 5)]), { habit: 0, beat: 3, n: 3, need: 1 }).braced, 'a brace holds');
    ok(!foresee(set([run(BRACE, 3, 5)]), { habit: 0, beat: 3, n: 3, need: 2 }).braced, 'one brace does not hold a heavy one');
    same(foresee(set([run(DRILL, 1, 5), run(LURE, 3, 5)]), { habit: 0, beat: 4, n: 4, need: 1 }).target, 1, 'a lure draws it');
    same([[pieceOf(0, 2), pieceOf(0, 4)], [pieceOf(0, 2), pieceOf(0, 3)], [pieceOf(0, 5), pieceOf(0, 5, 1), pieceOf(1, 5)], [pieceOf(0, 5)]].map(lackSigns), ['{3d?}', '{1d?} / {4d?}', '{5d}{5d}{no}', '{_}{_}'], 'what is wrong is shown');
}
{
    // Each circuit counts by itself, and what is none waits.
    const s = set([run(DRILL, 1, 4), run(DRILL, 6, 8)], null, 2), [p, q] = s.players, lay = (id, b, who = p) => order(s, who, [OPS.STAGE, id, b]);
    [pieceOf(DRILL, 5), pieceOf(LURE, 2)].forEach((id) => { s.where[id] = 100; });
    lay(pieceOf(LURE, 2), 5); lay(pieceOf(DRILL, 5), 0);
    same([onBench(s, 0), p.plan.length], [run(DRILL, 1, 5), 1], 'a whole circuit stands although another is not finished');
    order(s, p, [OPS.DONE]);
    ok(!p.done && s.events.some((e) => e.what === 'open'), 'not done while something is laid out');
    lay(pieceOf(LURE, 2), HOME); same(p.plan, [], 'taken back');
    for (const id of run(DRILL, 6, 8)) lay(id, 0);
    same([onBench(s, 0), onBench(s, 1)], [run(DRILL, 1, 8), []], 'one circuit joined to another, piece by piece');
    lay(pieceOf(DRILL, 5), HOME);
    ok(s.where[pieceOf(DRILL, 5)] === 100 && !p.plan.length, 'what one laid comes back to the hand, and both halves still stand') ;
}
{
    // What one has laid out and somebody else makes whole stands too; what somebody is at work with nobody else moves.
    const s = set([], null, 2), [p, q] = s.players, ones = [COIL, DRILL, LURE, BRACE].map((k) => pieceOf(k, 1));
    s.where[ones[0]] = 101; for (const id of ones.slice(1)) s.where[id] = 100;
    order(s, q, [OPS.STAGE, ones[0], 0]); same(q.plan.length, 1, 'one coil is no circuit'); order(s, p, [OPS.STAGE, ones[0], 3]); same([q.plan.length, s.events.at(-1).what], [1, 'theirs'], 'and is theirs');
    for (const id of ones.slice(1)) order(s, p, [OPS.STAGE, id, 0]);
    same([onBench(s, 0).length, q.plan, p.plan, q.fresh], [4, [], [], [ones[0]]], 'somebody else\'s three make it one, and all four stand');
    order(s, q, [OPS.DONE]); ok(q.done, 'and nobody is kept from being done');
}
{
    // A bench is theirs who is at work on it, for a while; what goes with what they have laid there may still be laid to it.
    const s = set([run(DRILL, 1, 4)], null, 2), [p, q] = s.players, d5 = pieceOf(DRILL, 5), c9 = pieceOf(COIL, 9), four = pieceOf(DRILL, 4), wait = (n) => { for (let i = 0; i < n; i++) tick(s, [0, 0, 0, 0]); };
    s.where[d5] = 100; s.where[c9] = 100;
    order(s, q, [OPS.HANDS, 0]); order(s, p, [OPS.STAGE, d5, 0]); same([s.where[d5], s.events.at(-1).what, s.events.at(-1).by], [100, 'hands', 1], 'nobody lays to a bench somebody has a hand on');
    order(s, p, [OPS.STAGE, four, 5]); same(p.plan, [], 'or takes from it'); order(s, p, [OPS.HANDS, 0]); same(s.holds[0][0], 1, 'or takes it over');
    wait(300); order(s, p, [OPS.STAGE, d5, 0]); same(onBench(s, 0).length, 5, 'after a while it is free again');
    order(s, q, [OPS.STAGE, d5, 5]); same(q.plan, [], 'and what has just been laid is not taken away at once'); wait(200); order(s, q, [OPS.STAGE, d5, 5]); same(q.plan.length, 1, 'but later');
    order(s, q, [OPS.CLEAR]); wait(1000); order(s, p, [OPS.STAGE, c9, 6]); s.where[pieceOf(LURE, 2)] = 101; s.where[pieceOf(BRACE, 9)] = 101;
    order(s, q, [OPS.STAGE, pieceOf(LURE, 2), 6]); same(q.plan, [], 'what does not go with it is not laid to what somebody has begun'); order(s, q, [OPS.STAGE, pieceOf(BRACE, 9), 6]); same(q.plan.length, 1, 'what does, is');
    order(s, p, [OPS.CLEAR]); order(s, p, [OPS.HANDS, 6]); order(s, p, [OPS.DONE]); order(s, q, [OPS.CLEAR]); order(s, q, [OPS.STAGE, pieceOf(LURE, 2), 6]); same(q.plan.length, 1, 'whoever is done holds nothing');
}
{
    // Two who point at different gifts: none is taken until one changes over, or asks chance.
    const none = [0, 0, 0, 0], no = [null, null, null, null], at = () => { const s = game.begin(5); game.sit(s, 0, 'Ann', null); game.sit(s, 1, 'Ben', null); Object.assign(s, { phase: DOORS, t: 50, toss: false, doors: [{ gift: 'sharp' }, { gift: 'arms' }, { gift: 'boots', bold: true }] }); s.lock.open = true; for (const p of s.players) p.door = -1; return { s, step: (n, c = no) => { for (let i = 0; i < n; i++) game.step(s, none, c); } }; };
    const one = at(); one.step(1, [[OPS.DOOR, 0], [OPS.DOOR, 1], null, null]); one.step(200); same([one.s.phase, one.s.gifts], [DOORS, []], 'two gifts pointed at, and none is taken'); one.step(1, [[OPS.DOOR, 1], null, null, null]); one.step(1); same(one.s.gifts, ['arms'], 'one changes over, and it is');
    const two = at(); two.step(1, [[OPS.DOOR, 9], [OPS.DOOR, 1], null, null]); two.step(1, [[OPS.DOOR, 0], null, null, null]); two.step(5); same(two.s.phase, DOORS, 'chance decides nothing before all have pointed'); two.step(1, [[OPS.DOOR, 9], null, null, null]); two.step(1); ok(['sharp', 'arms'].includes(two.s.gifts[0]), 'and then one of the two');
}
{
    // Somebody who has not stirred for long can be gone on without, by whoever is ready; they lose nothing, and their first movement ends it.
    const s = game.begin(5), none = [0, 0, 0, 0], no = [null, null, null, null], step = (n, held = none, c = no) => { for (let i = 0; i < n; i++) game.step(s, held, c); };
    game.sit(s, 0, 'Ann', null); game.sit(s, 1, 'Ben', null); const [a, b] = s.players;
    step(STILL + 10); step(1, none, [[WITHOUT, 1], null, null, null]); ok(!b.away, 'whoever is not done themselves goes on without nobody');
    step(1, none, [[OPS.DONE], null, null, null]); step(1, [0, 1, 0, 0]); step(1, none, [[WITHOUT, 1], null, null, null]); ok(!b.away, 'nor without somebody who has moved');
    step(STILL + 10, [1, 0, 0, 0]); same([s.phase, isStill(b)], [QUIET, true], 'nothing goes on by itself'); b.haul = 40; b.times = 4;
    step(1, none, [[WITHOUT, 1], null, null, null]); step(60, [1, 0, 0, 0]); same([b.away, s.phase], [true, SWEEP], 'then the bell rings');
    for (let i = 0; i < 2000 && s.phase === SWEEP; i++) step(1, [200, 0, 0, 0]);
    ok(b.haul >= 40 && !b.did.hit && b.away, 'and they lose nothing'); step(1, [0, 1, 0, 0]); ok(!b.away, 'and are asked again once they move');
    if (s.phase === QUIET) { step(1, none, [[OPS.DONE], null, null, null]); step(300, [1, 0, 0, 0]); same(s.phase, QUIET, 'and waited for'); }
}
{
    const s = createState(8, seats(1));
    for (let i = 0; i < 9000; i++) tick(s, [0, 0, 0, 0]);
    same([s.phase, s.round], [QUIET, 1], 'nobody is hurried: after two and a half minutes nothing has happened');
    order(s, s.players[0], [OPS.DONE]); for (let i = 0; i < 40; i++) tick(s, [0, 0, 0, 0]);
    same(s.phase, SWEEP, 'the bell rings when all are done');
    join(s, 2); ok(s.players[2].on && handOf(s, 2).length > 4, 'whoever comes has a hand');
    s.players[2].haul = 10; s.players[2].times = 4; leave(s, 2);
    same([s.players[2].bank, handOf(s, 2).length, faults(s)], [20, 0, ''], 'whoever goes keeps what they carried');
}
{
    // Dawn with the vault shut: only what is banked is theirs. The Hunter goes along with its runner until shortly before the blow.
    const dawn = (banks) => { const s = createState(8, seats(1)), [p] = s.players; s.round = 9; p.haul = 40; p.times = 6; if (banks) order(s, p, [OPS.BANK]); order(s, p, [OPS.DONE]); for (let i = 0; i < 4000 && s.phase !== OVER; i++) tick(s, [0, 0, 0, 0]); return [s.phase, p.bank >= 120, p.did.left >= 120]; };
    // Banking strikes the lock with the multiplier that is given up: once, and as hard by two as by one.
    const blow = (many, half) => { const s = createState(8, seats(many)), { got, need } = s.lock; for (const p of s.players) if (p.on) { p.haul = 10; p.times = half; order(s, p, [OPS.BANK]); order(s, p, [OPS.DONE]); } const said = s.players.reduce((a, p) => a + (p.on ? forces(s, p) : 0), 0); for (let i = 0; i < 40; i++) tick(s, [0, 0, 0, 0]); return [s.phase === SWEEP, s.lock.got - got === said, Math.abs(said - need * 0.06 * (half - 2)) <= many, s.players[0].times, s.players[0].bank]; };
    same([blow(1, 2), blow(1, 6), blow(2, 8)], [[true, true, true, 2, 10], [true, true, true, 2, 30], [true, true, true, 2, 40]], 'who banks strikes the lock');
    same([dawn(false), dawn(true)], [[OVER, false, true], [OVER, true, false]], 'what is not banked at dawn stays behind');
    { const at = apart([{ i: 0, on: true, x: 5, y: 5 }, { i: 1, on: true, x: 5, y: 5 }, { i: 2, on: true, x: 9, y: 5 }], 1); same(at.map((o) => [o.x, o.y]), [[4.2, 5], [5, 5], [9, 5]], 'two on one spot are drawn beside each other, oneself where one is'); }
    { const s = createState(8, seats(1)), [p] = s.players; s.round = 9; p.haul = 40; p.times = 6; s.lock.need = 1e6; s.lock.got = 5e5; s.where = s.where.map((w) => (w >= 0 && w < 10 ? -1 : w)); order(s, p, [OPS.DONE]); for (let i = 0; i < 4000 && s.phase !== OVER; i++) tick(s, [0, 0, 0, 0]); same([p.bank, p.did.kept, p.did.left], [70, 70, 70], 'before a lock that is half full one keeps half'); }
    const s = set([], { beat: 5, n: 5, habit: 3 }), [p] = s.players; p.haul = 40; s.phase = SWEEP; s.t = 0; const at = 90 + 4 * 66;
    while (s.t < at - 50) tick(s, [aimAt(13, 7), 0, 0, 0]); ok(!s.strikes[0].locked, 'the Hunter still follows'); while (s.t < at - 40) tick(s, [aimAt(13, 7), 0, 0, 0]); ok(s.strikes[0].locked, 'and then its blow is settled');
    while (s.t < at + 1) tick(s, [aimAt(3, 7), 0, 0, 0]); ok(!p.did.hit, 'whoever runs at once is out of it');
}
{
    // Hit: a quarter falls down, and the lock has had it already.
    const s = set([], { beat: 2, n: 2, habit: 3 }), [p] = s.players; p.haul = 40; p.times = 4; s.phase = SWEEP; s.t = 0;
    for (let i = 0; i < 400 && !p.did.hit; i++) tick(s, [0, 0, 0, 0]);
    same([p.haul, p.times, s.coins.reduce((a, c) => a + c.v, 0)], [30, 3, 10], 'a quarter of what one carries falls down, and half of what the multiplier had grown is gone');
    p.stun = 0; Object.assign(s.coins[0], { x: p.x, y: p.y }); tick(s, [0, 0, 0, 0]);
    ok(p.haul > 30 && s.lock.got === 0, 'it can be picked up again, and is not new to the lock');
}
{
    // The warden learns: of what comes after a bell with four held, two are held by nothing, but a lure draws them.
    const s = createState(8, seats(3)); s.room = 3; s.lock.got = 0; s.where.fill(-1); s.phase = SWEEP; s.t = 100000; s.held = 4; s.strikes = []; s.coins = [];
    tick(s, [0, 0, 0, 0]); same([s.phase, s.strikes.filter((q) => q.bare).length], [QUIET, 2], 'for every two blows held one comes that nothing holds');
    const b = set([run(DRILL, 1, 5), run(BRACE, 3, 5), run(LURE, 3, 5)], { habit: 0, beat: 4, n: 4, bare: true });
    same([foresee(b, b.strikes[0]).braced, foresee(b, b.strikes[0]).target, forecast(b).falls[0].held], [false, 2, false], 'no brace holds it, a lure draws it');
    b.phase = SWEEP; b.t = 0; for (let i = 0; i < 700 && !b.strikes[0].done; i++) tick(b, [0, 0, 0, 0]);
    same([onBench(b, 2), onBench(b, 0).length, b.held], [[], 5, 0], 'and it falls there');
}
{
    // Once people are done, partners add from their hands and move nothing.
    for (let seed = 1; seed < 9; seed++) {
        const s = game.begin(seed); game.sit(s, 0, 'Ann', null); game.step(s, [0, 0, 0, 0], [[NIGHT, 3, 90], null, null, null]);
        for (let i = 0; i < 5; i++) game.step(s, [0, 0, 0, 0], [null, null, null, null]);
        const lay = [...s.where]; order(s, s.players[0], [OPS.DONE]);
        for (let i = 0; i < 400 && s.phase === QUIET; i++) { if (lay.some((w, id) => w >= 0 && w < 10 && s.where[id] !== w)) throw new Error('not so: nothing is moved after Done, seed ' + seed); game.step(s, [0, 0, 0, 0], [null, null, null, null]); }
    }
    n++;
}
{
    // Through game.js: the computer keeps pace with a person, and the same words give the same night.
    const night = () => {
        const s = game.begin(77); game.sit(s, 0, 'Ann', null); game.step(s, [0, 0, 0, 0], [[NIGHT, 2, 70], null, null, null]);
        for (let i = 0; i < 3000; i++) game.step(s, [0, 0, 0, 0], [null, null, null, null]);
        return s;
    };
    const s = night();
    // (Of a hand that fits nowhere nothing is laid.)
    { const laid = s.players.filter((p) => p.computer).map((p) => p.turns); ok(Math.max(...laid) === 1, 'no partner has laid more than once, and all wait: ' + laid); }
    ok(JSON.stringify(s) === JSON.stringify(night()), 'two runs agree');
    game.sit(s, 1, 'Ben', null); ok(!s.players[1].computer && s.players[1].on, 'whoever comes takes over from the computer');
    s.players[1].haul = 7; game.leave(s, 1); ok(s.players[1].computer && s.players[1].bank === 7, 'and it goes on for whoever goes');
}

// --- the houses ------------------------------------------------------------------------------
{
    // One and the same table in each: a run of drills 1 to 3 and a group of 5.
    const five = [pieceOf(DRILL, 5), pieceOf(BRACE, 5), pieceOf(COIL, 5)], table = (house) => {
        const s = createState(5, seats(1), house);
        s.where.fill(-1); run(DRILL, 1, 3).forEach((id) => { s.where[id] = 0; }); five.forEach((id) => { s.where[id] = 2; });
        s.strikes = []; s.gifts = [];
        return s;
    }, strike = (s, beat, n, need) => { s.strikes = [{ beat, n, need, habit: 0, target: -1, x: 0, y: 0, done: false }]; return s; };
    same([0, 2].map((h) => forecast(table(h)).by[5]), [6, 18], 'in the Foundry a group pays three times');
    same([0, 2].map((h) => forecast(table(h)).by[1]), [3, 3], 'and a run as ever');
    // A blow on 2, at the run: in the Mirror House 3 and 2 have gone off by then, elsewhere 1 and 2.
    same([[0, 2], [1, 8]].map(([h, beat]) => { const { by } = forecast(strike(table(h), beat, 2, 1)); return [by[1], by[2], by[3]]; }), [[3, 3, 0], [0, 3, 3]], 'in the Mirror House nine goes off first');
    const held = (h) => forecast(strike(table(h), 5, 5, 1)).by[5] - forecast(table(h)).by[5];
    same([held(0), held(5)], [8, 32], 'in the Deep Vault a held strike pays four times');
    ok(Array.from({ length: 30 }, (_, i) => createState(i + 1, seats(2), 5)).every((s) => s.strikes.every((q) => q.need === 2)), 'and every strike needs both braces');
    ok(Array.from({ length: 30 }, (_, i) => createState(i + 1, seats(2), 4)).every((s) => s.strikes.every((q) => q.habit === 2)), 'in the Restless House all go for the newest');
    const narrow = createState(9, seats(1), 3), id = handOf(narrow, 0)[0];
    order(narrow, narrow.players[0], [OPS.STAGE, id, 5]); same(narrow.players[0].plan, [], 'nothing can be laid on a bench that is shut');
    // The way through the town.
    const s = game.begin(3); game.sit(s, 0, 'Ann', { nights: 1, best: {}, marks: [1, 0, 0, 0, 0, 0] });
    // (All of them say so.)
    const to = (h) => { game.step(s, [0, 0, 0, 0], s.players.map((p) => (p.on && !p.computer ? [NIGHT, 0, 50, h] : null))); return s.house; };
    same([to(5), to(0)], [1, 0], 'no further than the last house that is open');
    game.sit(s, 1, 'Ben', { nights: 9, best: {}, marks: [1, 1, 3, 0, 0, 0] }); same(to(3), 3, 'whoever has got further takes the others along');
    { const { nights } = s, none = [null, null, null, null]; game.step(s, [0, 0, 0, 0], [[NIGHT, 0, 50, 2], null, null, null]); same([s.nights, s.house], [nights, 3], 'one alone does not end the night of the others'); game.step(s, [0, 0, 0, 0], [null, [NIGHT, 0, 50, 0], null, null]); same([s.nights, s.house, of(s).led],[nights + 1, 2, 0], 'both do, as the first would have it'); game.step(s, [0, 0, 0, 0], none); }
    game.sit(s, 2, 'Cid', { nights: 4, best: { 1: 50 } }); same(to(1), 1, 'a book from before there were houses is still good');
    s.lock.open = true; s.room = s.opened = 4; s.players[0].did.best = 5; s.round = 7; s.phase = SWEEP; s.t = 100000; s.lock.open = true; s.flood = 1;
    game.step(s, [0, 0, 0, 0], [null, null, null, null]);
    same([s.phase, s.players.slice(0, 3).map((p) => p.book.marks[1]), s.players.slice(0, 3).map((p) => p.had)], [OVER, [7, 7, 7], [0, 1, 0]], 'marks are everybody\'s who is there');
}

{
    // After a night each is told another thing they did best, and nobody nothing.
    const one = (i, did) => ({ i, on: true, did: { landed: 0, laid: 0, moved: 0, best: 0, grabbed: 0, hit: 1, banked: 0, ...did } }), said = (...p) => [...feats(p).entries()].sort((a, b) => a[0] - b[0]).map((o) => o[1]);
    same(said(one(0, { best: 7, moved: 30 }), one(1, { best: 5, moved: 22 }), one(2, {})), ['{swap}7 {star}', '{swap}22', '{p}'], 'what each did best');
    same(said({ ...one(0, {}), on: false }, one(1, { hit: 0 })), ['{hammer}{no}'], 'and only of who is there');
}

// --- the page --------------------------------------------------------------------------------
ok(waitUntil(() => globalThis.vault, 20000), 'the page is there');
shot('start'); document.getElementById('how').click(); shot('rules');
document.getElementById('go').click();
ok(waitUntil(() => vault.state), 'Start starts');
vault.begin({ partners: 0, seed: 11 });
vault.running = false;
{
    const go = (k) => { for (let i = 0; i < k; i++) vault.step(); advanceTime(17); flush(); }, settle = () => { for (let i = 0; i < 40; i++) go(1); };
    go(10);
    const { state, view } = vault, me = () => state.players[0];
    state.where.fill(-1);
    run(DRILL, 1, 4).forEach((id) => { state.where[id] = 0; });
    run(DRILL, 6, 8).forEach((id) => { state.where[id] = 6; });
    [pieceOf(DRILL, 5), pieceOf(LURE, 2), pieceOf(COIL, 9)].forEach((id) => { state.where[id] = 100; });
    state.strikes = [{ beat: 4, n: 4, need: 1, habit: 0, target: -1, x: 0, y: 0, locked: false, braced: false, lured: false, done: false }];
    settle();
    const drag = (id, x, y) => { const a = view.pieceAt(id); mouseMove(a.x, a.y); mouseDown(a.x, a.y); mouseMove((a.x + x) / 2, (a.y + y) / 2); mouseMove(x, y); mouseUp(x, y); go(12); };
    const bench = (b) => view.toScreen(...BENCHES[b]), hand = () => [300, innerHeight - 70], said = () => document.getElementById('say').dataset.signs || '', press = (id) => { const r = document.getElementById(id).getBoundingClientRect(); click(r.left + r.width / 2, r.top + r.height / 2); go(12); };
    drag(pieceOf(LURE, 2), ...bench(3));
    same(me().plan, [[pieceOf(LURE, 2), 100, 3]], 'dragged to an empty bench it is laid out'); settle(); shot('open');
    press('done'); ok(!me().done && said().startsWith('{_}{_} ') && vault.ui.wrong.has(3), 'Done says why not, and where'); settle(); shot('wrong');
    drag(pieceOf(LURE, 2), ...hand());
    same(me().plan, [], 'dragged back it is in the hand');
    const five = view.pieceAt(pieceOf(DRILL, 5)); settle(); click(five.x, five.y); go(12);
    same([onBench(state, 0), onBench(state, 6)], [run(DRILL, 1, 4), run(DRILL, 5, 8)], 'a click puts it where it fits, and of two benches where it brings more: at the other it would be struck');
    // (What is left in the hand does not move together when a piece leaves it, wherever the pointer is.)
    { const xs = () => [pieceOf(LURE, 2), pieceOf(COIL, 9)].map((id) => Math.round(view.pieceAt(id).x)); mouseMove(700, 420); settle(); const was = xs(); state.where[pieceOf(LURE, 2)] = -1; settle(); same(xs()[1], was[1], 'the hand keeps its places'); state.where[pieceOf(LURE, 2)] = 100; settle(); same(xs(), was, 'and what comes back takes the gap'); }
    // Once a first piece lies, and until a bell has rung, it is shown what the pointer does after the bell.
    ok(vault.ui.runs, 'the first run is shown beforehand'); for (let i = 0; i < 70; i++) go(1); shot('runs');
    settle(); drag(pieceOf(DRILL, 5), ...bench(0)); same(onBench(state, 0), run(DRILL, 1, 5), 'dragged it goes where one likes');
    settle(); drag(pieceOf(DRILL, 5), ...hand());
    same([onBench(state, 0), state.where[pieceOf(DRILL, 5)]], [run(DRILL, 1, 4), 100], 'what one laid can be taken back into the hand');
    settle(); drag(pieceOf(DRILL, 1), ...hand());
    ok(state.where[pieceOf(DRILL, 1)] === 0 && said().startsWith('{hand}{no}'), 'what lay there stays');
    settle(); drag(pieceOf(DRILL, 5), ...bench(0)); settle();
    // Under the pointer nothing slides away; once it is gone the pieces close up.
    const two = view.pieceAt(pieceOf(DRILL, 2)); mouseMove(two.x, two.y); go(2); const at_ = () => [1, 2, 3, 4].map((n) => Math.round(view.pieceAt(pieceOf(DRILL, n)).x)), lay = at_();
    state.where[pieceOf(DRILL, 5)] = 100; settle(); same(at_(), lay, 'while the pointer is there the pieces of a bench stay'); mouseMove(...view.toScreen(8, 6)); settle(); ok(Math.abs(at_()[0] - lay[0]) > 5, 'then they close up'); state.where[pieceOf(DRILL, 5)] = 0; settle();
    // With Shift the first of a circuit brings the rest along.
    const six = view.pieceAt(pieceOf(DRILL, 6)), [bx, by] = bench(0);
    keyDown('Shift'); mouseMove(six.x, six.y); mouseDown(six.x, six.y); mouseMove(six.x + 40, six.y); mouseMove(bx, by); mouseUp(bx, by); keyUp('Shift'); go(30);
    same(onBench(state, 0), run(DRILL, 1, 8), 'a whole circuit is joined to another'); settle(); shot('long');
    settle(); drag(pieceOf(COIL, 9), ...view.chuteAt());
    same(me().trade, [pieceOf(COIL, 9)], 'given back for another');
    // What the pointer rests on is explained.
    const s0 = state.strikes[0], old = state.strikes; if (!s0) state.strikes = [{ beat: 4, n: 4, need: 1, habit: 0, target: -1, x: 0, y: 0, done: false }];
    const { beat } = state.strikes[0]; let row = 0; for (let yy = 0; yy < innerHeight && !row; yy += 6) if (view.rowAt(innerWidth - 60, yy) === beat) row = yy + 9;
    mouseMove(innerWidth - 60, row); go(2); ok(said().startsWith(`{hammer}${beat} {to} {long}`) && said().includes(`{${beat}b} holds`) && said().includes(`{${beat}l} draws`), 'a strike is explained: ' + said());
    mouseMove(700, 420); go(2); same(said(), '', 'and no longer when the pointer goes'); state.strikes = old;
    me().haul = 9; go(2);
    const over = document.getElementById('bank').getBoundingClientRect(); mouseMove(over.left + 20, over.top + 10); go(2); ok(said().startsWith('{bank} 9 safe'), 'so is Bank: ' + said());
    me().times = 6; press('bank'); go(2); ok(me().banking && /\{lock\}\+\d/.test(document.getElementById('bank').dataset.signs), 'Bank says what it does to the lock'); shot('done'); me().times = 2; press('done'); go(60);
    ok(state.phase === SWEEP && me().bank === 9, 'at the bell it is banked');
    let got = 0;
    for (let i = 0; i < 900 && state.phase === SWEEP; i++) { const c = state.coins[0]; if (c) { const [cx, cy] = view.toScreen(c.x, c.y); mouseMove(cx, cy); } if (i === 330) { settle(); shot('sweep'); } if (i % 6) vault.step(); else go(1); got = Math.max(got, me().haul); }
    ok(got > 10, 'the runner follows the pointer to the gold');
    ok(state.phase === QUIET && state.round === 2, 'and the next round begins');
    keyDown('h'); keyUp('h'); go(4); ok(vault.ui.hint || said().startsWith('Nothing to add'), 'a hint'); settle(); shot('hint');
}
{
    // A whole night: the person's seat played by the computer too, seen through the page.
    // First the lock and the doors, by hand.
    // (A picture of every ninth step is enough, and takes a ninth of the time.)
    let steps = 0; const go = (k) => { for (let i = 0; i < k; i++) { vault.step(); if (steps++ % 9 === 0) { advanceTime(17); flush(); } } };
    vault.begin({ partners: 0, seed: 12 }); go(5);
    let s = vault.state; const p = s.players[0], through = () => { order(s, p, [OPS.DONE]); for (let i = 0; i < 1200 && (s.phase === SWEEP || p.done); i++) go(1); };
    order(s, p, [OPS.DONE]); for (let i = 0; i < 90 && s.phase !== SWEEP; i++) go(1);
    const x = p.x; keyDown('ArrowLeft'); go(40); keyUp('ArrowLeft'); go(6);
    const stands = p.x; go(12); ok(stands < x - 1 && Math.abs(p.x - stands) < 0.3, `the arrow keys steer too, and let go they stop: ${x}, ${stands}, ${p.x}`);
    through(); same([s.phase, s.round], [QUIET, 2], 'the first bell of a room'); s.lock.got = s.lock.need - 1; s.where.fill(-1); run(DRILL, 1, 4).forEach((id) => { s.where[id] = 0; }); s.strikes = [];
    const was = p.bank, { pays } = s.lock; order(s, p, [OPS.DONE]);
    for (let i = 0; i < 1200 && s.phase !== DOORS; i++) { if (s.coins[0]) mouseMove(...vault.view.toScreen(s.coins[0].x, s.coins[0].y)); go(1); if (s.lock.open && p.haul && !p.seenLock) { p.seenLock = true; go(12); shot('unlocked'); } }
    ok(s.phase === DOORS && p.bank === was + pays && s.opened === 1, 'enough gold opens the lock, and it pays'); go(30); shot('doors');
    const { gift } = s.doors[2], r = document.querySelectorAll('.door')[2].getBoundingClientRect(); click(r.left + 50, r.top + 50); go(60);
    ok(s.phase === QUIET && s.round === 3 && s.gifts[0] === gift && s.lock.bold && !s.lock.open, 'the bold door: its gift, and a harder lock');
    s.where.fill(-1); s.strikes = []; through(); const { alarm } = s; const { need } = s.lock; s.lock.got = 20; s.where.fill(-1); s.strikes = []; through();
    same([s.round, s.room, s.lock.need, s.lock.got >= 20, s.alarm], [5, 2, need, true, alarm], 'a lock that holds keeps what it has, and nothing gets harder');
    // The last lock, with four bells left: the night is won there and then.
    s.room = 4; s.opened = 3; s.lock.open = false; s.lock.got = s.lock.need - 1; s.where.fill(-1); run(DRILL, 1, 4).forEach((id) => { s.where[id] = 0; }); s.strikes = []; p.haul = 0; p.times = 2;
    const had = p.bank, { pays: last } = s.lock; order(s, p, [OPS.DONE]);
    let poured = 0;
    for (let i = 0; i < 1800 && s.phase !== OVER; i++) { if (s.flood) poured++; if (poured === 200) { for (let k = 0; k < 60; k++) { vault.step(); advanceTime(17); flush(); } shot('flood'); poured++; } if (s.coins[0]) mouseMove(...vault.view.toScreen(s.coins[0].x, s.coins[0].y)); go(1); }
    ok(poured > 300 && p.did.banked > 20, 'the open vault pours out gold, and it can be gathered: ' + p.did.banked);
    go(30); const words = document.getElementById('locks').dataset.says;
    ok(s.phase === OVER && p.bank >= had + last + 4 * Math.floor(last / 2) && words.includes('4 bells to spare'), 'the last lock ends the night, and bells that are left pay: ' + words); shot('won');
    vault.begin({ partners: 3, wit: 80, seed: 31 }); vault.step(); vault.step(); vault.step(); vault.step();
    s = vault.state; const play = () => { if (s.phase === DOORS && s.players[0].door < 0) order(s, s.players[0], [OPS.DOOR, 0]); game.step(s, [think(s, s.players[0], 0.8), 0, 0, 0], [null, null, null, null]); };
    ok(s.players.every((p) => p.on), 'three partners');
    for (let i = 0; i < 60000 && s.phase !== OVER; i++) { play(); if (folder && ((s.round === 4 && s.phase === QUIET && s.t > 30 && s.t < 95) || (s.round === 5 && s.phase === SWEEP && s.t > 330 && s.t < 405))) { advanceTime(17); if (s.round === 4 && s.phase === QUIET && s.t === 90) shot('late'); if (s.round === 5 && s.phase === SWEEP && s.t === 400) shot('late-sweep'); } }
    vault.running = true;
    ok(s.players.every((p) => p.did.grabbed > 100), 'everybody gets some of the gold: ' + s.players.map((p) => p.did.grabbed));
    ok(waitUntil(() => !document.getElementById('over').hidden), 'the night ends with its sums'); shot('over');
    ok(s.players[0].book.nights >= 1 && JSON.parse(localStorage.getItem('vault')).book.nights === s.players[0].book.nights, 'and goes into the book');
}
{
    // A night that is on is never thrown away by somebody's wish: not when another is gone on without, gets up, or has not answered.
    const none = [null, null, null, null], still = [0, 0, 0, 0], at = () => { const s = game.begin(77); game.sit(s, 0, 'Ann', null); game.sit(s, 1, 'Ben', null); game.step(s, still, [[NIGHT, 0, 50], [NIGHT, 0, 50], null, null]); s.strikes = []; return s; };
    const step = (s, k, say = none, held = still) => { for (let i = 0; i < k; i++) game.step(s, held, say); }, wants = (i) => none.map((_, k) => (k === i ? [NIGHT, 0, 50] : null));
    { const s = at(), { nights } = s; step(s, 1, wants(0)); step(s, 1, [[OPS.DONE], null, null, null]); step(s, STILL + 10); step(s, 1, [[WITHOUT, 1], null, null, null]); const { away } = s.players[1]; step(s, 5, none, [1, 0, 0, 0]); same([away, s.nights], [true, nights], 'gone on without somebody, it is the same night'); }
    { const s = at(), { nights } = s; step(s, 1, wants(0)); game.leave(s, 1); step(s, 5); same([s.nights, s.players[0].next], [nights, null], 'and when the other one gets up'); }
    { const s = at(), { nights } = s; step(s, 1, wants(0)); s.round++; step(s, 3); same([s.nights, !!s.players[0].next], [nights, true], 'a wish waits, also after a bell'); step(s, 1, [null, [ANSWER, NO], null, null]); same([s.nights, s.players[0].next], [nights, null], 'until somebody says no'); step(s, 1, wants(0)); step(s, 1, [null, [ANSWER, YES], null, null]); same(s.nights, nights + 1, 'or yes'); }
    { const s = at(); step(s, 1, wants(0)); step(s, 1, wants(0)); same(s.players[0].next, null, 'said once more it is taken back'); }
    { const s = at(), { nights } = s; s.phase = OVER; step(s, 1); s.players[1].away = true; step(s, 1, wants(0)); same(s.nights, nights + 1, 'after the end whoever is away is not waited for'); }
}
{
    // A partner played by the computer who is asked for a piece lays it where it fits, or says why not.
    const ask = (hand, lies) => { const s = set(lies, null, 2); s.players[1].computer = true; for (const id of hand) s.where[id] = 101; order(s, s.players[0], [OPS.WANT, 5, BRACE]); return s; };
    const brace = pieceOf(BRACE, 5), words = (s) => s.events.filter((e) => e.what === 'cannot').map((e) => e.has);
    { const s = ask([brace], [run(BRACE, 2, 4)]); same([s.where[brace], words(s), s.players[1].done], [0, [], false], 'to a run it goes on with'); }
    { const s = ask([brace, pieceOf(DRILL, 5), pieceOf(COIL, 5)], []); ok(s.where[brace] >= 0 && s.where[brace] < 10 && s.where[pieceOf(COIL, 5)] === s.where[brace] && faults(s) === '', 'or with two more of its hand'); }
    { const s = ask([brace], []); same([s.where[brace], words(s)], [101, [true]], 'it has it, and it fits nowhere'); }
    same(words(ask([], [])), [false], 'nobody has it');
}
console.log(`RESULT ${n} things hold`);
