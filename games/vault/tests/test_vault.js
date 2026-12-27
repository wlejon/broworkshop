// test_vault.js — the rules by themselves, and the page by its own controls.
//   bro-headless --no-gpu --grant declared games/vault games/vault/tests/test_vault.js [-- <folder for pictures>]
import { createState, tick, preview, forecast, foresee, join, leave, faults, onBench, handOf, OPS, SWEEP, QUIET, OVER, BENCHES, EXIT } from '/app/rules.js';
import { pieceOf, isCircuit, DRILL, BRACE, LURE, COIL } from '/app/sets.js';
import { createPartner } from '/app/partner.js';
import { Outbox } from '/lib/together/commands.js';

let n = 0;
const ok = (is, what) => { if (!is) throw new Error('not so: ' + what); n++; };
const same = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), `${what}: ${JSON.stringify(a)} is not ${JSON.stringify(b)}`);
const last = bro.app.argv.at(-1) || '', folder = last.startsWith('/') && !last.endsWith('.js') ? last : '';
const shot = (name) => { if (folder) { advanceTime(17); flush(); screenshot(`${folder}/vault-${name}.png`); } };

// --- the rules -------------------------------------------------------------------------------
const seats = (k) => [0, 1, 2, 3].map((i) => (i < k ? { team: 0 } : null));
/** A room with just these circuits, and one strike. */
function set(circuits, strike) {
    const s = createState(5, seats(1));
    s.where.fill(-1);
    circuits.forEach((ids, b) => ids.forEach((id) => { s.where[id] = b; }));
    s.strikes = strike ? [{ need: 1, habit: 0, target: -1, x: 0, y: 0, locked: false, braced: false, lured: false, done: false, ...strike }] : [];
    return s;
}
const run = (kind, from, to, copy = 0) => Array.from({ length: to - from + 1 }, (_, k) => pieceOf(kind, from + k, copy));
{
    ok(isCircuit(run(DRILL, 1, 4)) && isCircuit([0, 1, 2].map((k) => pieceOf(k, 5))) && !isCircuit([pieceOf(0, 5), pieceOf(0, 5, 1), pieceOf(1, 5)]), 'what a circuit is');
    same(forecast(set([run(DRILL, 1, 4)])).coins, 16, 'four drills in one circuit give four each');
    same(forecast(set([run(DRILL, 1, 4), run(COIL, 2, 4)])).coins, 28, 'a coil doubles its beat');
    const hit = forecast(set([run(DRILL, 1, 4)], { beat: 3 }));
    same([hit.coins, hit.falls[0].lost], [12, 4], 'what goes off on the beat of the blow has gone off');
    ok(foresee(set([run(DRILL, 1, 4), run(BRACE, 3, 5)], { beat: 3 }), { habit: 0, beat: 3, need: 1 }).braced, 'a brace holds');
    ok(!foresee(set([run(BRACE, 3, 5)]), { habit: 0, beat: 3, need: 2 }).braced, 'one brace does not hold a heavy one');
    same(foresee(set([run(DRILL, 1, 5), run(LURE, 3, 5)]), { habit: 0, beat: 4, need: 1 }).target, 1, 'a lure draws it');
}
{
    // A command through the player's own int32, and a plan that lands at once.
    const s = set([run(DRILL, 1, 4), run(DRILL, 6, 8)]), p = s.players[0], out = new Outbox(0), go = (k) => { for (let i = 0; i < k; i++) tick(s, [out.input(p.box, 0), 0, 0, 0]); };
    s.where[pieceOf(DRILL, 5)] = 100;
    out.send([OPS.STAGE, pieceOf(DRILL, 5), 0]); go(4);
    for (const id of run(DRILL, 6, 8)) out.send([OPS.STAGE, id, 0]);
    go(12);
    ok(preview(s, p).ok && onBench(s, 0).length === 4, 'planned, and nothing moved yet');
    out.send([OPS.LAND]); go(200);
    same(onBench(s, 0), run(DRILL, 1, 8), 'landed whole');
    out.send([OPS.STAGE, pieceOf(DRILL, 4), 2]); out.send([OPS.LAND]); go(200);
    same(onBench(s, 0).length, 8, 'a plan that leaves no circuit does not land');
}
{
    // Coming and going in the middle of it.
    const s = createState(8, seats(1));
    for (let i = 0; i < 500; i++) tick(s, [0, 0, 0, 0]);
    join(s, 2); ok(s.players[2].on && handOf(s, 2).length > 4, 'whoever comes has a hand');
    s.players[2].haul = 10; s.players[2].times = 4; leave(s, 2);
    same([s.players[2].bank, handOf(s, 2).length, faults(s)], [20, 0, ''], 'whoever goes keeps what they carried');
}
{
    // The same inputs give the same night.
    const night = () => { const s = createState(77, seats(3)), who = [0, 1, 2].map((i) => createPartner(i, { wit: 0.7, seed: 4 })); for (let i = 0; i < 9000 && s.phase !== OVER; i++) tick(s, [...who.map((w) => w(s)), 0]); return JSON.stringify(s); };
    ok(night() === night(), 'two runs agree');
}

// --- the page --------------------------------------------------------------------------------
ok(waitUntil(() => globalThis.vault, 20000), 'the page is there');
shot('start');
document.getElementById('go').click();
ok(waitUntil(() => vault.state), 'Start starts');
vault.begin({ partners: 0, seed: 11 });
vault.running = false;
{
    const { state, view } = vault, go = (k) => { for (let i = 0; i < k; i++) vault.step(); advanceTime(17); flush(); };
    state.where.fill(-1);
    run(DRILL, 1, 4).forEach((id) => { state.where[id] = 0; });
    run(DRILL, 6, 8).forEach((id) => { state.where[id] = 6; });
    [pieceOf(DRILL, 5), pieceOf(LURE, 2), pieceOf(COIL, 9)].forEach((id) => { state.where[id] = 100; });
    for (let i = 0; i < 40; i++) go(1);
    const drag = (id, x, y) => { const a = view.pieceAt(id); mouseMove(a.x, a.y); mouseDown(a.x, a.y); mouseMove((a.x + x) / 2, (a.y + y) / 2); mouseMove(x, y); mouseUp(x, y); go(6); };
    const bench = (b) => view.toScreen(...BENCHES[b]), hand = () => [600, innerHeight - 70];
    drag(pieceOf(LURE, 2), ...bench(3));
    same(state.players[0].plan, [[pieceOf(LURE, 2), 100, 3]], 'dragged to an empty bench it is planned');
    ok(!preview(state, state.players[0]).ok, 'and it is no circuit'); shot('open');
    drag(pieceOf(LURE, 2), ...hand());
    same(state.players[0].plan, [], 'dragged back it is out of the plan');
    const five = view.pieceAt(pieceOf(DRILL, 5)); click(five.x, five.y); go(4);
    same(state.players[0].plan[0].slice(1), [100, 0], 'a click puts it where it fits'); shot('planned');
    go(300);
    same(onBench(state, 0), run(DRILL, 1, 5), 'and it lands by itself');
    // Hold Shift and drag the first of the other circuit: all of it comes along.
    const six = view.pieceAt(pieceOf(DRILL, 6));
    keyDown('Shift');
    mouseMove(six.x, six.y); mouseDown(six.x, six.y, { shiftKey: true }); mouseMove(six.x + 40, six.y, { shiftKey: true }); mouseMove(...bench(0), { shiftKey: true }); mouseUp(...bench(0), { shiftKey: true });
    keyUp('Shift'); go(400);
    same(onBench(state, 0), run(DRILL, 1, 8), 'a whole circuit is joined to another');
    drag(pieceOf(COIL, 9), innerWidth - 120, innerHeight - 70);
    same(state.players[0].trade, [pieceOf(COIL, 9)], 'given back for another');
    state.players[0].haul = 9;
    const [x, y] = view.toScreen(...EXIT); mouseMove(x, y); click(x, y); keyDown('r'); keyUp('r');
    go(400);
    ok(state.phase === SWEEP && state.players[0].bank === 9, 'who stands on BANK at the bell has banked');
    let got = 0;
    for (let i = 0; i < 700 && state.phase === SWEEP; i++) { const c = state.coins[0]; if (c) { const [cx, cy] = view.toScreen(c.x, c.y); mouseMove(cx, cy); } if (i === 330) shot('sweep'); go(1); got = Math.max(got, state.players[0].haul); }
    ok(got > 10, 'the runner follows the pointer to the gold');
    ok(state.phase === QUIET && state.round === 2, 'and the next round begins');
}
if (folder) {
    // A night in full, seen by its pictures: everybody is the computer.
    vault.begin({ partners: 3, wit: 0.95, seed: 31 }); vault.running = false;
    const s = vault.state, all = [0, 1, 2, 3].map((i) => createPartner(i, { wit: 0.95, seed: 9 }));
    for (let i = 0; i < 40000 && s.phase !== OVER; i++) { tick(s, all.map((w) => w(s))); if (s.round === 4 || s.round === 5) advanceTime(17); if (s.round === 4 && s.phase === QUIET && s.t === 500) shot('late'); if (s.round === 5 && s.phase === SWEEP && s.t === 400) shot('late-sweep'); }
    vault.running = true;
}
console.log(`RESULT ${n} things hold`);
