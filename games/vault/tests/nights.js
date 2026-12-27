// nights.js — whole nights played by the computer, and what they show: what is
// broken, unwinnable or lopsided. (Whether it is fun they cannot show.)
//   bro-headless --grant declared,files games/vault games/vault/tests/nights.js -- [nights] [wit] [house, 0 to 5] [person | slow | stands] [bank=2..9]
// With `person` the first seat counts as one, whom the others wait for and leave gold to; with
// `slow` they stand and look for most of the sweep.
import { createState, tick, order, faults, OPS, DOORS, OVER, SWEEP, ROUNDS, BENCHES, aimAt, onBench, handOf, foresee } from "/app/rules.js";
import { best, isRun, kindOf, DRILL } from "/app/sets.js";
import { think, remakings, dares } from "/app/partner.js";

const args = bro.app.argv.slice(bro.app.argv.indexOf('--') + 1), NIGHTS = Number(args[0]) || 12, WIT = Number(args[1]) || 0.8, HOUSE = Number(args[2]) || 0, SLOW = args[3] === 'slow', PERSON = SLOW || args[3] === 'person', STANDS = args[3] === 'stands';
// (`bank=4` as the last word: all bank from that multiplier on, in halves; 9 is never.)
const from_ = /^bank=(\d)$/.exec(args.at(-1)); if (from_) dares.fill(Number(from_[1]));
/** With `stands` nobody runs: each goes to the bench (of those left) that drills most and stays there, to see what running is worth. */
function stands(state, p) {
    const by = BENCHES.map(([x, y], b) => ({ x, y, v: onBench(state, b).filter((id) => kindOf(id) === DRILL).length })).sort((a, b) => b.v - a.v)[p.i];
    return aimAt(by.x, by.y + (by.y < 5 ? 1.35 : -1.35));
}
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0), f = (v, d = 1) => v.toFixed(d);

for (const many of [1, 2, 4]) {
    let thrown = 0, got = 0, crushed = 0, longest = 0, early = 0, stroke = 0;
    const bells = [[], [], [], []], share = [];
    const rooms = [0, 0, 0, 0], total = [], byRound = Array.from({ length: ROUNDS }, () => []), table = Array.from({ length: ROUNDS }, () => []), held = [], struck = [], hits = [], hand = [], secs = [], spent = [], direct = [], remake = [], stuck = [], benches = [], alarm = [], moved = [], t0 = Date.now();
    for (let g = 0; g < NIGHTS; g++) {
        const state = createState(1000 + g * 77 + many, Array.from({ length: 4 }, (_, i) => (i < many ? { computer: i > 0 || !PERSON } : null)), HOUSE);
        let was = 0, seen = 0;
        for (let i = 0; i < 60 * 60 * 12 && state.phase !== OVER; i++) {
            const phase = state.phase, round = state.round;
            const from = Date.now();
            // (A person takes the first gift.)
            if (PERSON && state.phase === DOORS && state.players[0].door < 0) order(state, state.players[0], [OPS.DOOR, 0]);
            tick(state, state.players.map((p) => (!p.on ? 0 : STANDS && state.phase === SWEEP ? stands(state, p) : SLOW && !p.i && state.phase === SWEEP && state.frame % 180 > 70 ? aimAt(p.x, p.y) : think(state, p, WIT))));
            longest = Math.max(longest, Date.now() - from);
            for (const e of state.events) if (e.id > seen) {
                seen = e.id;
                if (e.what === 'held') held.push(1);
                if (e.what === 'unlocked') { rooms[state.room - 1]++; bells[state.room - 1].push(state.tries + 1); }
                if (e.what === 'struck' && e.ids.length) { struck.push(e.ids.length); spent.push(e.spent / e.ids.length); }
            }
            if (phase !== state.phase) {
                const wrong = faults(state); if (wrong) throw new Error(`night ${g} round ${state.round}: ${wrong}`);
                if (state.phase === SWEEP) {
                    table[round - 1].push(state.where.filter((w) => w >= 0 && w < 10).length);
                    benches.push(new Set(state.where.filter((w) => w >= 0 && w < 10)).size);
                } else if (phase === SWEEP) {
                    const now = state.players.reduce((a, p) => a + p.did.grabbed, 0);
                    byRound[round - 1].push(now - was); was = now;
                    // (Not of the last bell of a night that is won: then the vault itself pours.)
                    if (state.phase !== OVER) thrown += state.tally.thrown, got += state.tally.got; crushed += state.tally.crushed;
                    // What was just dealt: does a piece go straight down, only by remaking, or not at all?
                    if (g < 4) for (const p of state.players.slice(0, many)) for (const id of handOf(state, p.i)) {
                        const lies = state.where.map((w, k) => (w >= 0 && w < 10 ? k : -1)).filter((k) => k >= 0);
                        if (remakings(state, [id]).some((m) => m.length === 1 && m[0][0] === id)) direct.push(1);
                        else if (best(lies, [id], 10)?.laid === 1) remake.push(1); else stuck.push(1);
                    }
                }
            }
        }
        if (state.phase !== OVER) throw new Error('a night that does not end');
        total.push(state.players.reduce((a, p) => a + p.bank, 0)); secs.push(state.frame / 60); alarm.push(state.alarm);
        if (state.opened === rooms.length && ROUNDS - state.round >= 2) early++;
        if (state.players.some((p) => p.did.best >= 5)) stroke++;
        share.push(state.players[0].did.grabbed / Math.max(1, state.players.reduce((a, p) => a + p.did.grabbed, 0)));
        for (const p of state.players.slice(0, many)) { hits.push(p.did.hit); hand.push(handOf(state, p.i).length); moved.push(p.did.moved); }
    }
    const all = direct.length + remake.length + stuck.length;
    console.log(`RESULT house ${HOUSE}, ${many} playing: of the gold ${f(100 * got / thrown, 0)}% picked up, ${f(100 * crushed / thrown, 0)}% crushed; banked ${f(mean(total), 0)} (${Math.min(...total)}-${Math.max(...total)}), locks opened ${rooms.map((r) => f(100 * r / NIGHTS, 0) + '%').join(' ')} in ${bells.map((b) => f(mean(b))).join(' ')} bells, a night ${f(mean(secs) / 60)} min; by round ${byRound.map((r) => f(mean(r), 0)).join(' ')}; pieces down at the bell ${table.map((r) => f(mean(r), 0)).join(' ')} on ${f(mean(benches))} benches; held ${f(held.length / NIGHTS)}, struck ${f(struck.length / NIGHTS)} of ${f(mean(struck))} pieces, ${f(100 * mean(spent), 0)}% gone off before; the first grabbed ${f(100 * mean(share), 0)}% of the gold; hit ${f(mean(hits))} each, alarm ${f(mean(alarm))}; hand at the end ${f(mean(hand))}; pieces moved ${f(mean(moved))} each; a piece in hand goes down straight ${f(100 * direct.length / all, 0)}%, by remaking ${f(100 * remake.length / all, 0)}%, not at all ${f(100 * stuck.length / all, 0)}%; marks: two bells to spare ${f(100 * early / NIGHTS, 0)}%, five remade at one go ${f(100 * stroke / NIGHTS, 0)}%; longest frame ${f(longest)} ms; ${f((Date.now() - t0) / 1000)} s`);
}
