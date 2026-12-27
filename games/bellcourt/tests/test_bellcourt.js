// test_bellcourt.js — the rules by themselves, and the page by its own controls.
//   bro-headless --grant declared games/bellcourt games/bellcourt/tests/test_bellcourt.js [-- <folder for pictures>]
import { MASKS, PIKE, FAN, SLING, RAM, RINGER, DRUM, TWICE, PUSH, TURN, SWAP, PULL, WIDE, ring, reach, strike, act, can, walk, copy, stands } from '/app/court.js';
import { lookahead } from '/app/intent.js';
import { createState, order, plan, pays, tick, OPS, PLAY, BELL, MOVE, DOORS, OVER, faults, touched } from '/app/rules.js';
import { game as whole, others, sentOf, byCourt, runOf, WITHOUT } from '/app/game.js';
import { STILL, isStill } from '/lib/together/still.js';
import { search } from '/app/partner.js';

let n = 0;
const ok = (is, what) => { if (!is) throw new Error('not so: ' + what); n++; };
const same = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), `${what}: ${JSON.stringify(a)} is not ${JSON.stringify(b)}`);
const last = bro.app.argv.at(-1) || '', folder = last.startsWith('/') && !last.endsWith('.js') ? last : '';
const shot = (name) => { if (folder) { advanceTime(17); flush(); screenshot(`${folder}/bell-${name}.png`); } };

const mask = (id, kind, x, y, face, hp = 3) => ({ id, kind, x, y, face, hp, most: hp });
const court = (masks, players = [[0, 0, 0]], lamps = [[4, 3]], boons = []) => ({ masks, boons, fell: 0, lamps: lamps.map(([x, y]) => ({ x, y, lit: true })), players: players.map(([x, y, role], i) => ({ i, on: true, role, x, y, steps: 3, deeds: 2, reels: false })) });
const left = (c) => c.masks.map((m) => [m.id, m.hp]);
/** The game with everybody in one court, spoken to by the run in it. */
const tables = new WeakMap(), of = (s) => { if (!tables.has(s)) tables.set(s, { seed: 1, frame: 0, runs: 0, mode: 0, led: -1, counted: false, at: [0, 0, 0, 0], runsOf: [s] }); return tables.get(s); };
const game = { begin: (seed) => { const g = whole.begin(seed); tables.set(g.runsOf[0], g); return g.runsOf[0]; }, sit: (s, ...a) => whole.sit(of(s), ...a), leave: (s, i) => whole.leave(of(s), i), step: (s, ...a) => whole.step(of(s), ...a) };
{
    // One against another: the same masks for both, each at their own pace, and nothing said of the other that one has not come to.
    const none = [null, null, null, null], g = whole.begin(12), run = [OPS.RUN, 0, 60, 1, 3], step = (k, say = none) => { for (let i = 0; i < k; i++) whole.step(g, none, say); }, seen = (s) => JSON.stringify([s.masks.map((m) => [m.kind, m.x, m.y, m.face, m.hp]), s.coming]);
    whole.sit(g, 0, 'Ann', null); whole.sit(g, 1, 'Ben', null); step(1, [run, run, null, null]);
    same([g.runsOf.length, g.at.slice(0, 2), g.runsOf.map((s) => s.players.filter((p) => p.on).length)], [2, [0, 1], [1, 1]], 'one in each court'); same(seen(g.runsOf[0]), seen(g.runsOf[1]), 'with the same masks');
    step(30); step(1, [[OPS.DONE], null, null, null]); step(900); same(g.runsOf.map((s) => s.bell), [2, 1], 'each goes at their own pace');
    same([others(g, 1).then, others(g, 0).then], [null, null], 'neither sees more of the other than they have come to');
    step(1, [null, [OPS.DONE], null, null]); step(900); same(seen(g.runsOf[0]), seen(g.runsOf[1]), 'who does the same meets the same'); ok(others(g, 1).then.points === g.runsOf[0].points && others(g, 1).mine.bell === 1, 'and then one sees how the other did');
    whole.sit(g, 2, 'Cid', null); same([g.runsOf.map((s) => s.players.filter((p) => p.on).length), g.at[2]], [[2, 2], 0], 'whoever comes makes both sides one more');
    whole.sit(g, 3, 'Dot', null); same([g.runsOf.map((s) => s.players.filter((p) => p.on && !p.computer).length), g.at[3]], [[2, 2], 1], 'or takes the computer\'s place, where fewer people are'); ok(!g.runsOf.some(faults), 'and all is in order');
    whole.leave(g, 3); same(g.runsOf[1].players.filter((p) => p.on).map((p) => p.computer), [false, true], 'and it goes on for whoever goes');
    // After a duel one gets up, and the other begins a run with everybody in one court: no seat stays in a court that is gone.
    { const d = whole.begin(5), go = (k, say = none) => { for (let i = 0; i < k; i++) whole.step(d, none, say); }; whole.sit(d, 0, 'Ann', null); whole.sit(d, 1, 'Ben', null); go(1, [run, run, null, null]); go(20); d.counted = true; for (const s of d.runsOf) s.phase = OVER; go(5);
        whole.leave(d, 1); go(5); go(1, [[OPS.RUN, 1, 60, 0, 3], null, null, null]); go(30); same([d.runsOf.length, d.at, d.runsOf[0].phase, d.runsOf[0].players.filter((p) => p.on).length], [1, [0, 0, 0, 0], PLAY, 2], 'whoever is left begins another run alone');
        whole.sit(d, 1, 'Cid', null); go(5); same(runOf(d, 1).players[1].name, 'Cid', 'and whoever comes then sits in it'); }
    // The same with the wish said before the other gets up: it is not forgotten.
    { const d = whole.begin(6), go = (k, say = none) => { for (let i = 0; i < k; i++) whole.step(d, none, say); }; whole.sit(d, 0, 'Ann', null); whole.sit(d, 1, 'Ben', null); go(1, [run, run, null, null]); go(20); d.counted = true; for (const s of d.runsOf) s.phase = OVER; go(5);
        const { runs } = d; go(1, [null, [OPS.RUN, 1, 60, 0, 3], null, null]); go(30); same(d.runs, runs, 'one waits for the other'); whole.leave(d, 0); go(30); same([d.runs, runOf(d, 1).phase], [runs, OVER], 'nothing begins by itself because somebody goes'); go(1, [null, [OPS.RUN, 1, 60, 0, 3], null, null]); go(30); same([d.runs, runOf(d, 1).phase], [runs + 1, PLAY], 'and who is left need only ask'); }
    // The last mask of one court runs to the other: seen there a bell ahead, worth more, and no further.
    const r = whole.begin(12), hop = (k, say = none) => { for (let i = 0; i < k; i++) whole.step(r, none, say); }; whole.sit(r, 0, 'Ann', null); whole.sit(r, 1, 'Ben', null); hop(1, [run, run, null, null]);
    const [a, b] = r.runsOf, lone = (s, x) => { s.reserve = []; s.coming = []; s.masks = [{ ...mask(90, PIKE, x, 0, 0), stray: false }]; };
    hop(20); lone(a, 8); hop(1, [[OPS.DONE], null, null, null]); hop(600);
    ok(a.phase === DOORS && a.events.some((e) => e.what === 'flees' && e.over), 'the last one runs, and it is said where to'); same([b.guests, r.sent], [[PIKE], [1, 0]], 'and waits before the other court');
    hop(1, [null, [OPS.DONE], null, null]); hop(600); same(b.coming.filter((o) => o.stray).map((o) => o.kind), [PIKE], 'where it is seen a bell ahead');
    b.masks = [{ ...mask(91, PIKE, 0, 0, 0), stray: false }, { ...mask(92, PIKE, 8, 6, 0), stray: false }]; hop(1, [null, [OPS.DONE], null, null]); hop(600);
    const over = b.masks.find((m) => m.stray); ok(over && b.strays === 1,'then it stands there'); const had = b.points; b.masks = b.masks.filter((m) => m !== over); b.fell = 1; hop(1, [null, [OPS.DONE], null, null]); hop(600);
    same(others(r, 0).told.at(-1), { what: 'fell', kind: PIKE, got: 20 }, 'and those it ran from hear what became of it');
    { const { points } = a; b.told.push({ what: 'out', kind: PIKE }); hop(1); same(a.points, points + 50, 'and have points for a lantern it puts out'); }
    ok(b.events.some((e) => e.what === 'sum' && e.stray === 1 && e.got >= 30) && b.points >= had + 30, 'and whoever fells it has twenty more'); ok(!r.runsOf.some(faults), 'all is in order');
    ok(over.most === MASKS[PIKE].hp + 1, 'it comes with a heart more');
    // Whoever comes to somebody who is still in the first court begins with them; not one who only comes back, nor later.
    { const d = whole.begin(8), go = (k, say = none) => { for (let i = 0; i < k; i++) whole.step(d, none, say); }; whole.sit(d, 0, 'Ann', null); go(1, [[OPS.RUN, 0, 60, 1, 6], null, null, null]); go(30); d.runsOf[0].bell = 2; const { runs } = d; whole.sit(d, 1, 'Ben', null);
        same([d.runs, d.runsOf.map((s) => [s.court, s.bell, s.courts])], [runs + 1, [[1, 1, 6], [1, 1, 6]]], 'both begin at the first bell'); ok(d.runsOf.every((s) => s.events.some((e) => e.what === 'together')), 'and are told so');
        whole.leave(d, 1); whole.sit(d, 1, 'Ben', null); same(d.runs, runs + 1, 'whoever comes back goes on'); for (const s of d.runsOf) s.court = 2; whole.sit(d, 2, 'Cid', null); same(d.runs, runs + 1, 'later nothing begins again'); }
    // Those it ran from hear of all of it; and when the run over there ends before it was felled, that counts too.
    { const was = b.told; b.told = [...was, { what: 'came', kind: 0 }, { what: 'came', kind: PIKE }, { what: 'fell', kind: 0, got: 20 }, { what: 'fell', kind: PIKE, got: 20 }]; same(sentOf(r, 0).slice(-2).map((o) => [o.kind, o.what]), [[0, 'fell'], [PIKE, 'fell']], 'of two that stand there each is told by its own kind'); b.told = was; }
    same(sentOf(r, 0)[0], { kind: PIKE, what: 'fell', out: 0, brought: 0, cost: 20 }, 'what became of it is known in one piece'); b.told.splice(-1, 1); b.paid--; same(others(r, 0).told[0], { what: 'came', kind: PIKE }, 'and that it has come');
    { const { points } = a; r.sent[0]++; a.ranKind = PIKE; same(sentOf(r, 0).at(-1).what, 'way', 'the next is on its way'); b.guests.push(PIKE); b.coming = []; b.reserve = []; for (const l of b.lamps) l.lit = false; b.masks = [mask(93, PIKE, 0, 0, 0), mask(94, PIKE, 8, 6, 0)]; hop(1, [null, [OPS.DONE], null, null]); hop(600); same([b.phase, a.points - points, sentOf(r, 0).at(-1).what], [OVER, 25, 'stays'], 'one that nobody could fell any more brings something'); }
    // Against the computer, to the end: it waits for people, and the one with more points wins.
    const h = whole.begin(31), on = (k, say = none) => { for (let i = 0; i < k; i++) whole.step(h, none, say); }; whole.sit(h, 0, 'Ann', null); on(1, [[OPS.RUN, 0, 95, 1, 3], null, null, null]); on(3000);
    same(h.runsOf.map((s) => [s.court, s.bell]), [[1, 1], [1, 2]], 'the computer does not hurry ahead');
    const [mine, theirs] = h.runsOf; for (let i = 0; i < 60000 && !(mine.phase === OVER && theirs.phase === OVER); i++) on(1, [mine.phase === PLAY && !mine.players[0].done && mine.t > 5 ? [OPS.DONE] : mine.phase === DOORS && mine.t === 40 ? [OPS.DOOR, 0] : null, null, null, null]);
    on(2); ok(others(h, 0).ended && theirs.court <= 3 && whole.result(h).points.length === 2, 'both runs end');
    for (const s of h.runsOf) { const by = byCourt(s); same([by.reduce((a, v) => a + (v === '-' ? 0 : v), 0), by.at(-1)], [s.points, s.won ? 100 * s.lamps.filter((l) => l.lit).length : 0], 'every point is accounted for, the lanterns at the end apart'); } same([mine.players[0].book.duels.runs, mine.players[0].book.duels.won], [1, mine.points > theirs.points ? 1 : 0], 'and it goes into the book'); ok(mine.players[0].book.best['1/3'] !== undefined, 'a short run has a best of its own');
}
{
    // A great mask against a lantern: at half its hearts it takes no more, and from the next bell on it can fall.
    { const c = court([{ ...mask(1, TWICE, 3, 3, 0, 5), rears: 3 }], [[2, 3, 0]]), log = []; c.players[0].deeds = 9; for (let k = 0; k < 4; k++) act(c, c.players[0], PUSH, 1, 1, log); same([left(c), log.filter((e) => e.what === 'rears').length, log.filter((e) => e.what === 'holds').length], [[[1, 3]], 1, 2], 'a great mask rears up at half its hearts');
        c.masks[0].rears = 0; log.length = 0; for (let k = 0; k < 3; k++) act(c, c.players[0], PUSH, 1, 1, log); same([c.masks.length, log.some((e) => e.what === 'rears')], [0, false], 'and falls at a later one'); }
    same(left(ring(court([mask(1, PIKE, 1, 5, 1), mask(2, FAN, 3, 5, 0)])).court), [[1, 3], [2, 1]], 'a pike reaches two squares and takes two hearts');
    same(left(ring(court([mask(1, PIKE, 1, 5, 1), mask(2, PIKE, 2, 5, 3, 2)])).court), [[1, 3]], 'whoever strikes first stops the other');
    { const c = ring(court([mask(1, PIKE, 1, 5, 1), mask(2, PIKE, 2, 5, 3, 2)])).court; same([c.fell, c.struck, pays(1, 1), pays(2, 0), pays(3, 2)], [1, 1, 30, 40, 130], 'one felled by another mask brings twenty more'); }
    ok(!ring(court([mask(1, SLING, 0, 3, 1)])).court.lamps[0].lit && ring(court([mask(1, SLING, 0, 3, 1), mask(2, FAN, 2, 3, 0)])).court.lamps[0].lit, 'a sling hits the first thing in its line');
    const ram = ring(court([mask(1, RAM, 0, 5, 1, 4), mask(2, FAN, 5, 5, 0)])).court;
    same(ram.masks.map((m) => [m.id, m.x, m.hp]), [[1, 4, 4], [2, 6, 1]], 'a ram runs up, hits, and shoves on');
    same(left(ring(court([mask(1, RAM, 2, 5, 3, 4)])).court), [[1, 3]], 'into the wall it hurts itself');
    same(left(ring(court([mask(1, PIKE, 1, 5, 1), mask(3, DRUM, 1, 6, 0), mask(2, FAN, 3, 5, 0, 5)])).court), [[1, 3], [3, 3], [2, 1]], 'beside a drum it strikes twice as hard');
    same(left(ring(court([mask(1, RINGER, 2, 2, 0), mask(2, FAN, 3, 3, 1)])).court), [[1, 3], [2, 2]], 'a ringer strikes all around');
}
{
    const c = court([mask(1, PIKE, 1, 0, 1)], [[0, 0, 1], [0, 1, 0]]), [p] = c.players;
    ok(act(c, p, PUSH, 1) && c.masks[0].x === 2 && p.deeds === 1, 'a push');
    ok(!act(c, p, PUSH, 1), 'not from afar'); ok(act(c, p, TURN, 1, 2) && c.masks[0].face === 3, 'the Wrist turns from afar');
    ok(!act(c, p, TURN, 1), 'no more deeds than there are');
    const d = court([mask(1, PIKE, 8, 5, 0)], [[7, 5, 0]]); act(d, d.players[0], PUSH, 1); same(left(d), [[1, 2]], 'against the wall it loses a heart');
    d.players[0].deeds = 2; act(d, d.players[0], PUSH, 1); same(left(d), [[1, 2]], 'but not twice at one bell');
    { const e = court([mask(1, PIKE, 7, 5, 0), mask(2, PIKE, 8, 5, 0)], [[6, 5, 0]]); e.players[0].deeds = 3; act(e, e.players[0], PUSH, 1); act(e, e.players[0], PUSH, 1); same(left(e), [[1, 1], [2, 1]], 'while masks hurt each other every time'); }
    const e = court([mask(1, PIKE, 3, 0, 0)], [[0, 0, 2]]); act(e, e.players[0], SWAP, 1); same([e.players[0].x, e.masks[0].x], [3, 0], 'the Heel changes places from afar');
    const f = court([mask(1, PIKE, 4, 0, 0)], [[0, 0, 3]]); act(f, f.players[0], PULL, 1); same(f.masks[0].x, 3, 'the Caller calls it closer');
    const g = court([mask(1, PIKE, 1, 0, 0)], [[0, 0, 0], [2, 0, 0]]); const with_ = g.players[0].deeds; ok(!act(g, g.players[0], PUSH, 1), 'a push against a person cannot be done'); same([left(g), g.players[1].x, g.players[0].deeds], [[[1, 3]], 2, with_], 'nobody is pushed or hurt by another person, and it costs nothing');
    ok(!walk(court([]), { x: 0, y: 0, steps: 3 }, 4, 0), 'nobody walks further than they can');
}
{
    // The same words give the same run; and it stands still while people think.
    const play = () => { const s = game.begin(9); game.sit(s, 0, 'Ann', null); const none = [null, null, null, null]; game.step(s, none, [[OPS.RUN, 2, 60], null, null, null]); for (let i = 0; i < 1500; i++) game.step(s, none, none); game.step(s, none, [[OPS.DONE], null, null, null]); for (let i = 0; i < 1200; i++) game.step(s, none, none); return s; };
    const a = play(); same(a.bell, 2, 'one bell, when all people are done'); same(JSON.stringify(a), JSON.stringify(play()), 'two runs agree');
    game.sit(a, 1, 'Ben', null); ok(!a.players[1].computer, 'whoever comes takes over from the computer'); game.leave(a, 1); ok(a.players[1].computer && faults(a) === '', 'and it goes on for whoever goes');
    const s = createState(4, [{ name: 'Ann' }, { name: 'Ben' }]), [p, q] = s.players, was = [p.x, p.y];
    order(s, p, [OPS.WALK, p.x, p.y - 1]); ok(p.y === was[1] - 1, 'a step'); order(s, q, [OPS.UNDO]); ok(p.y === was[1] - 1, 'one takes back only what is one\'s own');
    order(s, p, [OPS.UNDO]); same([p.x, p.y, p.steps], [...was, 4], 'taken back');
    // One's own last deed can come out from under what others did since, unless that rests on it.
    const set = (x) => { s.masks = [mask(70, PIKE, 2, 3, 1), mask(71, FAN, 5, 3, 1)]; Object.assign(p, { x: 2, y: 4, deeds: 2, steps: 4 }); Object.assign(q, { x, y: 4, deeds: 2, steps: 4 }); s.back = []; };
    set(5); order(s, p, [OPS.DEED, TURN, 70, 1]); order(s, q, [OPS.DEED, TURN, 71, 1]); order(s, q, [OPS.WALK, 6, 4]); order(s, p, [OPS.UNDO]);
    same([s.masks.map((m) => m.face), p.deeds, q.deeds, q.x, q.steps, s.back.length], [[1, 2], 2, 1, 6, 3, 2], 'a deed comes out from under another\'s'); order(s, q, [OPS.UNDO]); order(s, q, [OPS.UNDO]); same([s.masks.map((m) => m.face), q.x, q.deeds], [[1, 1], 5, 2], 'and theirs after it');
    set(3); q.y = 3; order(s, p, [OPS.DEED, TURN, 70, 1]); order(s, q, [OPS.DEED, TURN, 70, 1]); order(s, p, [OPS.UNDO]); same([s.masks[0].face, p.deeds, s.events.at(-1).what], [3, 1, 'late'], 'but not when that was done to the same mask');
    set(5); order(s, p, [OPS.WALK, 1, 4]); order(s, q, [OPS.WALK, 2, 4]); order(s, p, [OPS.UNDO]); same([p.x, q.x, s.events.at(-1).what], [1, 2, 'late'], 'nor back to where somebody stands now');
    // Whoever rang while all lanterns held is asked again when one no longer does.
    s.masks = [mask(70, PIKE, 2, 3, 1)]; Object.assign(p, { x: 6, y: 3 }); Object.assign(q, { x: 3, y: 3, deeds: 2 }); s.back = [];
    order(s, p, [OPS.DONE]); order(s, q, [OPS.DEED, TURN, 70, 1]); order(s, q, [OPS.DONE]); same([p.done, q.done, s.events.at(-1).what], [false, true, 'again'], 'a lantern goes out that held when one rang'); order(s, p, [OPS.DONE]); same([p.done, q.done], [true, true], 'and one may ring all the same');
    // A deed is meant for a mask as one saw it.
    order(s, p, [OPS.DONE]); q.deeds = 2; const saw = stands(s.masks[0]); order(s, q, [OPS.DEED, TURN, 70, 1, saw]); order(s, q, [OPS.DEED, TURN, 70, 1, saw]); same([s.masks[0].face, q.deeds, s.events.at(-1).what], [3, 1, 'moved'], 'and is not done to one that has turned meanwhile');
}

{
    // What somebody has said they take a partner leaves alone; what somebody asks for a partner does.
    const s = createState(4, [{ name: 'Ann' }, { computer: true, role: 1 }], { wit: 100 }), [p, q] = s.players, set = () => { s.masks = [mask(70, PIKE, 2, 3, 2)]; Object.assign(p, { x: 7, y: 6 }); Object.assign(q, { x: 3, y: 3, deeds: 2, steps: 3 }); s.back = []; }, does = () => plan(s, q, 100, 1).filter((w) => w[0] === OPS.DEED);
    set(); ok(does().some((w) => w[2] === 70), 'a partner sees to a mask that puts a lantern out');
    order(s, p, [OPS.TAKE, 70]); same([s.takes[0], does()], [70, []], 'but not when somebody has said they take it'); order(s, p, [OPS.TAKE, 70]); same(s.takes[0], 0, 'which can be taken back');
    order(s, p, [OPS.ASK, TURN, 70, 3, stands(s.masks[0]), 0]); same(does()[0], [OPS.DEED, TURN, 70, 3], 'what somebody asks for comes first');
    order(s, q, [OPS.DEED, TURN, 70, 1]); ok(s.asks[0] && !does().some((w) => w[3] === 3 && w[1] === TURN && s.masks[0].face !== 2), 'and is over once the mask stands another way');
    set(); s.asks = [null, null, null, null]; Object.assign(p, { x: 3, y: 3, deeds: 2, steps: 4 }); q.x = 1; order(s, p, [OPS.DEED, TURN, 70, 1]); same(touched(s), [70], 'what a person has done something to is known'); s.theirs = touched(s); same(does(), [], 'and a partner leaves it as it is'); s.theirs = [];
    set(); q.steps = 4; order(s, p, [OPS.ASK, PUSH, 70, 1, stands(s.masks[0]), 1 + 1]); { const c = copy(s); for (const [op, a, b, t] of plan(s, q, 100, 1).slice(0, 2)) if (op === OPS.WALK) walk(c, c.players[1], a, b); else act(c, c.players[1], a, b, t); same([c.masks[0].x, c.masks[0].y], [3, 3], 'also when it has to walk round for it'); }
}
{
    // From the sixth bell on masks tire: the last two run, and a great one is left its last heart.
    const at = (bell, masks) => { const s = createState(4, [{ name: 'Ann' }]); Object.assign(s, { bell, masks, reserve: [], coming: [], phase: BELL, t: 19, queue: [], fell: 0, great: masks.some((m) => m.kind === 7) ? 7 : 0 }); tick(s); return s.masks.map((m) => m.hp); }, two = () => [mask(70, PIKE, 0, 0, 1, 3), mask(71, PIKE, 8, 0, 1, 3)];
    same([at(5, two()).length, at(6, two()).length], [2, 0], 'the last two run once they tire');
    same([at(6, [mask(70, 7, 4, 0, 2, 5)])[0], at(6, [mask(70, 7, 4, 0, 2, 2)])[0]], [3, 1], 'a great one tires, and does not fall by itself');
}
{
    // Of two courts: whoever is chosen runs over after the bell, if it still stands, and none twice before one came back.
    const g = whole.begin(3), none = [null, null, null, null]; whole.sit(g, 0, 'Ann', null); whole.sit(g, 1, 'Ben', null); whole.step(g, none, [[OPS.RUN, 0, 60, 1], null, null, null]); whole.step(g, none, [null, [OPS.RUN, 0, 60, 1], null, null]); whole.step(g, none, none);
    const s = g.runsOf[g.at[0]], o = g.runsOf[1 - g.at[0]], two = () => [mask(70, PIKE, 0, 0, 0, 3), mask(71, PIKE, 8, 0, 0, 3), mask(72, PIKE, 4, 0, 0, 3)];
    ok(s.beside, 'one may run'); s.masks = two(); s.reserve = [PIKE]; s.coming = [];
    order(s, s.players[0], [OPS.SEND, 71]); same(s.send, 71, 'chosen'); order(s, s.players[0], [OPS.SEND, 71]); same(s.send, 0, 'or not after all'); order(s, s.players[0], [OPS.SEND, 71]);
    s.phase = BELL; s.queue = []; s.t = 19; tick(s); same([s.ran, s.masks.some((m) => m.id === 71), s.masks.some((m) => m.id === 70), s.beside], [[PIKE], false, true, false], 'it is on its way');
    whole.step(g, none, none); same([o.guests, s.beside, o.beside], [[PIKE], false, true], 'and gets there'); s.phase = PLAY; order(s, s.players[0], [OPS.SEND, 70]); same(s.send, 0, 'no second one before one comes back');
    o.masks = [mask(70, 7, 4, 0, 2, 5)]; order(o, o.players[1], [OPS.SEND, 70]); same(o.send, 0, 'no great one');
}
{
    // Gifts: each choice offers different ones to the end, and oil only where a lantern is out.
    for (let seed = 1; seed < 12; seed++) {
        const s = createState(seed, [{ name: 'Ann' }]); let n = 0;
        while (s.phase !== OVER && n < 9) { s.masks = []; s.reserve = []; s.coming = []; s.great = 0; s.phase = MOVE; s.t = 39; if (n === 3) s.lamps[0].lit = s.lamps[1].lit = false; tick(s); if (s.phase !== DOORS) break; n++; const b = s.doors.map((d) => d.boon); if (new Set(b).size < 3 || (b[0] === 'oil') === s.lamps.every((l) => l.lit) || b.slice(1).some((o) => s.boons.includes(o))) ok(false, `court ${s.court} offers ${b}`); order(s, s.players[0], [OPS.DOOR, 1 + n % 2]); for (let i = 0; i < 60 && s.phase === DOORS; i++) tick(s); }
        same([n, s.boons.length], [8, 8], 'eight choices of different gifts');
    }
    // Two who point at different doors: none opens until one changes over, or asks chance.
    { const s = createState(4, [{ name: 'Ann' }, { name: 'Ben' }]), [p, q] = s.players, on = (k) => { for (let i = 0; i < k; i++) tick(s); }; Object.assign(s, { masks: [], reserve: [], coming: [], phase: MOVE, t: 39 }); on(1); order(s, p, [OPS.DOOR, 0]); order(s, q, [OPS.DOOR, 1]); on(200); same(s.phase, DOORS, 'two doors pointed at, and none opens'); order(s, q, [OPS.DOOR, 9]); on(1); ok(s.court === 2, 'until chance is asked'); }
    const c = court([mask(1, PIKE, 4, 1, 2)], [[0, 0, 0]], [[4, 2], [4, 3]], ['shutters']); c.shut = true; const once = ring(c).court; same(once.lamps.map((l) => l.lit), [true, false], 'shutters hold for the first lantern struck'); ok(c.shut && !once.shut, 'once');
    const far = court([mask(1, PIKE, 4, 4, 2)], [[2, 4, 0]]); ok(!can(far, far.players[0], TURN, far.masks[0]), 'two squares are too far to turn'); far.boons = ['arms']; ok(can(far, far.players[0], TURN, far.masks[0]), 'but not with long arms');
}
{
    // What a page shows of the partners beforehand is what they do, and what the bell then brings.
    const still = [null, null, null, null], seen = (s) => JSON.stringify([s.masks.map((m) => [m.id, m.x, m.y, m.face, m.hp]), s.lamps.map((l) => l.lit), s.players.map((p) => [p.x, p.y])]);
    let bells = 0, longest = 0; const wrong = [];
    for (const wit of [30, 60, 95]) {
        const s = game.begin(40 + wit); game.sit(s, 0, 'Ann', null); game.step(s, still, [[OPS.RUN, 3, wit], null, null, null]);
        for (let turn = 0; turn < 7 && s.phase !== OVER; turn++) {
            for (let i = 0; i < 3000 && s.phase !== PLAY && s.phase !== OVER; i++) game.step(s, still, [s.phase === DOORS && s.t === 40 ? [OPS.DOOR, 1] : null, null, null, null]);
            if (s.phase === OVER) break;
            const view = lookahead(); let plan = null;
            while (!plan) { const t = Date.now(); plan = view.look(s, s); longest = Math.max(longest, Date.now() - t); }
            for (const w of plan.mates.flatMap((m) => m.steps)) if (!w.to && !w.says) wrong.push('a step without a word');
            game.step(s, still, [[OPS.DONE], null, null, null]);
            for (let i = 0; i < 3000 && s.phase !== BELL; i++) game.step(s, still, still);
            const after = ring(s).court; bells++;
            if (seen(after) !== seen(plan.after.court)) wrong.push(`wit ${wit}, turn ${turn}`);
        }
    }
    same(wrong, [], `partners do what was shown, at ${bells} bells`); console.log(`the longest thought of a partner: ${longest.toFixed(0)} ms`);
    const s = createState(3, [{ name: 'Ann' }]); Object.assign(s, { great: 6, masks: [], reserve: [FAN], fell: 1, worth: 2, phase: BELL, t: 19, queue: [], points: 0 });
    game.step(s, still, still); same([s.points, s.great], [220, 0], 'a great mask is worth a hundred more');
    const g = createState(3, [{ name: 'Ann' }]); Object.assign(g, { great: 6, masks: [mask(5, PIKE, 4, 4, 0), mask(6, FAN, 6, 4, 0)], reserve: [FAN], fell: 1, phase: BELL, t: 19, queue: [] });
    game.step(g, still, still); same([g.masks.length, g.reserve.length], [0, 0], 'and once it has fallen the others run');
}
{
    // Whoever sits down during a bell plays, and is not put back outside when somebody takes something back.
    const none = [null, null, null, null], s = game.begin(5); game.sit(s, 0, 'Ann', null); game.step(s, none, [[OPS.RUN, 0, 60], null, null, null]);
    for (let i = 0; i < 300 && s.phase !== PLAY; i++) game.step(s, none, none);
    const p = s.players[0], from = [p.x, p.y]; order(s, p, [OPS.WALK, p.x, p.y - 1]); game.sit(s, 2, 'Lou', null); const q = s.players[2];
    ok(q.x >= 0 && q.steps > 0 && q.deeds > 0, 'whoever comes stands in the court and has something to do');
    order(s, p, [OPS.UNDO]); ok(q.x >= 0 && q.steps > 0, 'whatever is taken back'); ok(p.x !== from[0] || p.y !== from[1], '(what was done before they came stays)');
    order(s, q, [OPS.ROLE, 3]); same(q.role, 3, 'and has the role they chose'); order(s, q, [OPS.ROLE, p.role]); same(q.role, 3, 'but not one that a person has');
    // One's own walk can be taken back although somebody else has done something since; a deed cannot.
    const at = [q.x, q.y], ways = (o) => [...reach(s, o)].filter(([, d]) => d === 1).map(([k]) => [k % 9, Math.floor(k / 9)]);
    order(s, q, [OPS.WALK, ...ways(q)[0]]); const w = ways(p).find(([x, y]) => x !== at[0] || y !== at[1]); order(s, p, [OPS.WALK, ...w]);
    order(s, q, [OPS.UNDO]); same([q.x, q.y, p.x, p.y], [...at, ...w], 'a walk is taken back, and the other stays where they went');
    order(s, p, [OPS.UNDO]); same([q.x, q.y], at, 'nor does the other\'s Undo move them'); ok(faults(s) === '', 'and all is in order');
    // A new run needs both of them.
    { const { runs } = s, a = [OPS.RUN, 0, 60]; game.step(s, none, [a, null, null, null]); same(s.runs, runs, 'one alone does not end the run of the others'); const t = game.begin(6); game.sit(t, 0, 'Ann', null); game.sit(t, 1, 'Ben', null); game.step(t, none, [null, a, null, null]); game.step(t, none, [a, null, null, null]); same(t.runs, 1, 'both do'); }
    // Before an empty court the bell rings by itself.
    s.masks = []; s.t = 0; for (let i = 0; i < 95; i++) game.step(s, none, none); ok(s.phase !== PLAY, 'with nobody standing there nobody has to ring');
}

{
    // Of two ways to the same a partner takes the shorter: The Twice, which strikes to both sides alike, is turned once and not three times.
    let turned = 0;
    for (let x = 0; x < 9; x++) for (let y = 0; y < 7; y++) for (const face of [0, 1]) {
        const c = court([{ ...mask(1, TWICE, 4, 3, face, 7), rears: 7 }], [[x, y, 1]], face ? [[2, 3], [6, 3]] : [[4, 1], [4, 5]]); c.players[0].steps = 4; c.players[0].deeds = 3;
        if ((x === 4 && y === 3) || c.lamps.some((l) => l.x === x && l.y === y)) continue;
        const turns = search(c, c.players[0], 5).words.filter((w) => w[0] === OPS.DEED && w[1] === TURN).length; turned = Math.max(turned, turns);
        ok(turns < 2, `from ${x},${y} it is turned ${turns} times`);
    }
    same(turned, 1, 'it is turned at all');
}

// --- the page ---------------------------------------------------------------------------------
ok(waitUntil(() => globalThis.bellcourt, 20000), 'the page is there'); shot('start');
document.getElementById('go').click();
ok(waitUntil(() => bellcourt.state), 'Start starts');
bellcourt.begin({ partners: 0, seed: 3 }); bellcourt.running = false;
{
    const go = (k) => { for (let i = 0; i < k; i++) bellcourt.step(); advanceTime(17); flush(); }, settle = () => { for (let i = 0; i < 30; i++) go(1); };
    go(12);
    const { state: s, view } = bellcourt, p = s.players[0], tap = (x, y) => { mouseMove(x, y); click(x, y); go(8); }, square = (x, y) => tap(...view.centre(x, y)), press = (id) => { const r = document.getElementById(id).getBoundingClientRect(); tap(r.left + r.width / 2, r.top + r.height / 2); };
    settle(); shot('first');
    s.masks = [mask(91, PIKE, 4, 4, 0), mask(92, FAN, 6, 4, 0, 2)]; s.masks[0].id = 91; Object.assign(p, { x: 3, y: 3, role: 0, steps: 3, deeds: 2 }); s.back = [];
    settle();
    // (A lantern under the pointer says who strikes it.)
    { const { x, y, face } = s.masks[0]; Object.assign(s.masks[0], { x: 2, y: 3, face: 2 }); const [lx, ly] = view.centre(2, 5); mouseMove(lx, ly); settle(); same(view.aims(), [91], 'a lantern under the pointer says who strikes it'); shot('lantern'); Object.assign(s.masks[0], { x, y, face }); }
    square(3, 4); same([p.x, p.y, p.steps], [3, 4, 2], 'a click walks');
    { const [a, b, u] = view.centre(4, 3); tap(a, b + u * 0.15); } same([p.x, p.y, bellcourt.ui.chosen], [3, 4, 91], 'a click on a figure means the figure, also where a stone lies behind it'); keyDown('Escape'); keyUp('Escape'); go(8); settle();
    { const [a, b] = view.centre(4, 3), [c] = view.centre(5, 3); tap(a + (c - a) * 0.42, b); } same([p.x, p.y, bellcourt.ui.chosen], [4, 3, -1], 'and one beside the figure walks to that stone'); press('undo');
    square(4, 4); settle(); ok(bellcourt.ui.chosen === 91 && view.buttons().length === 8, 'a click on a mask gives what can be done to it'); shot('wheel');
    // While the hand that shows the first deed rests on its button, the court shows what it would do.
    { const { sign } = view.buttons().find((b) => b.ok), all = () => view.trying(); bellcourt.ui.lesson = { id: 91, sign }; bellcourt.ui.hint = null; mouseMove(5, 5); let seen = 0, not = 0; for (const end = Date.now() + 3600; Date.now() < end;) { go(1); if (bellcourt.ui.chosen === 91 && all()) seen++; else not++; } ok(seen > 10 && not > 10, `the hand shows it, and does not all the time: ${seen}, ${not}`); bellcourt.ui.lesson = null; }
    const turn = view.buttons().find((b) => b.deed === TURN && b.turn === 1); mouseMove(turn.x, turn.y); settle(); shot('trying');
    same(s.masks[0].face, 0, 'to point at a button only shows it'); tap(turn.x, turn.y); same([s.masks[0].face, p.deeds], [1, 1], 'a click does it');
    same(bellcourt.ui.chosen, -1, 'and the buttons are gone'); press('undo'); same([s.masks[0].face, p.deeds], [0, 2], 'Undo takes it back');
    // Just beside a button nothing happens: whoever misses one does not walk away.
    square(4, 4); settle(); const rim = view.buttons()[0], was = [p.x, p.y]; tap(rim.x - rim.r - 6, rim.y); same([p.x, p.y, bellcourt.ui.chosen], [...was, 91], 'a click just beside a button does nothing');
    // Another mask under a button that can do nothing is what the click means.
    { const { x, y, steps } = p, two = s.masks[1], [a, b] = [two.x, two.y]; Object.assign(p, { x: 0, y: 0, steps: 0 }); Object.assign(two, { x: 5, y: 4 }); settle(); square(5, 4); same(bellcourt.ui.chosen, two.id, 'a click on the next mask chooses it, though the buttons of the first are open'); square(4, 4); Object.assign(p, { x, y, steps }); Object.assign(two, { x: a, y: b }); if (bellcourt.ui.chosen !== 91) square(4, 4); settle(); }
    keyDown('e'); keyUp('e'); go(8); same(s.masks[0].face, 1, 'by its key');
    // With no hand left the hint is to ring, and says what that costs.
    { const { deeds, x, y } = p, m = s.masks[0], had = [m.x, m.y, m.face]; keyDown('Escape'); keyUp('Escape'); Object.assign(m, { x: 2, y: 3, face: 2 }); p.deeds = 0; settle(); same(view.outs(), 1, 'a lantern will go out'); press('hint'); const told = document.getElementById('say').dataset.said || document.getElementById('say').textContent; ok(told.includes('Nothing better'), 'the hint knows of the lantern: ' + told); p.deeds = deeds; Object.assign(p, { x, y }); [m.x, m.y, m.face] = had; bellcourt.ui.hint = null; settle(); }
    // From too far away one walks there first; the push to the left is made from the right.
    press('undo'); s.masks[0].face = 0; s.back = []; Object.assign(p, { x: 3, y: 4, steps: 4, deeds: 2 }); if (bellcourt.ui.chosen !== 91) square(4, 4); settle();
    const left_ = view.buttons().find((b) => b.deed === PUSH && b.f === 3); same(left_.to, { x: 5, y: 4, steps: 4 }, 'the way round to the other side'); mouseMove(left_.x, left_.y); settle(); shot('walks');
    tap(left_.x, left_.y); same([s.masks[0].x, p.x, p.steps, p.deeds], [2, 5, 0, 1], 'one click walks and pushes');
    press('undo'); same([s.masks[0].x, p.x, p.steps], [4, 3, 4], 'and one Undo takes both back');
    // What a hint marks is done from the square it marks, though another is nearer.
    s.masks[0].face = 0; s.back = []; Object.assign(p, { x: 3, y: 4, steps: 4, deeds: 2 }); if (bellcourt.ui.chosen !== 91) square(4, 4); settle(); bellcourt.ui.hint = { walk: [4, 3], deed: TURN, id: 91, turn: 1, f: -1 }; mouseMove(700, 300); settle();
    { const turn = view.buttons().find((b) => b.deed === TURN && b.turn === 1); same(turn.to, { x: 4, y: 3, steps: 2 }, 'the hint says from where'); tap(turn.x, turn.y); same([p.x, p.y, s.masks[0].face], [4, 3, 1], 'and there one goes'); press('undo'); }
    s.masks[0].face = 1; bellcourt.ui.chosen = -1;
    s.reserve = [mask(1, FAN, 0, 0, 0)].map(() => FAN); press('done'); go(60); ok(s.phase === BELL || s.phase > PLAY, 'the bell'); go(30); shot('bell');
    for (let i = 0; i < 1500 && s.phase !== PLAY; i++) go(1);
    ok(s.points === 30 && s.bell === 2, 'the pike has felled the fan: ' + s.points);
    press('hint'); ok(/^\{hint\} .*\{(n|e|s|w|cw|ccw|round|swap)\}\{\w+\}/.test(document.getElementById('say').dataset.said), 'a hint, with what it would do: ' + document.getElementById('say').dataset.said);
    shot('hint');
    // A court cleared: the doors.
    s.masks = []; s.reserve = []; s.coming = []; press('done');
    for (let i = 0; i < 600 && s.phase !== DOORS; i++) go(1);
    ok(document.getElementById('doors').hidden, 'first one sees how the court ended'); go(90); ok(/^\{lantern\}4 \+100/.test(document.getElementById('lit').dataset.said), 'and is told: ' + document.getElementById('lit').dataset.said); shot('doors'); const door = document.querySelectorAll('.door')[1].getBoundingClientRect(); tap(door.left + 60, door.top + 60);
    for (let i = 0; i < 60 && s.court === 1; i++) go(1);
    ok(s.court === 2 && s.worth === 2 && s.boons.length === 1, 'the door one points at opens');
}
{
    // Somebody does not stir for long: whoever has rung may go on without them, and the computer plays for them.
    const none = [null, null, null, null], s = game.begin(9), step = (k, held = [0, 0, 0, 0], say = none) => { for (let i = 0; i < k; i++) game.step(s, held, say); }, say = (...w) => [w, null, null, null];
    game.sit(s, 0, 'Ada'); game.sit(s, 1, 'Bo'); step(1, [0, 0, 0, 0], [[OPS.RUN, 0, 90], [OPS.RUN, 0, 90], null, null]); step(30); const b = s.players[1];
    step(1, [0, 0, 0, 0], say(OPS.DONE)); step(1, [0, 0, 0, 0], say(WITHOUT, 1)); ok(!b.away, 'not before they have long been still'); step(STILL + 2); ok(isStill(b) && s.phase === PLAY, 'one waits for them');
    const { runs } = s, at = s.bell, did = b.did.deeds; step(1, [0, 0, 0, 0], say(OPS.RUN, 0, 60)); step(1, [0, 0, 0, 0], say(WITHOUT, 1)); step(3); same([s.runs, b.away], [runs, true], 'a wish for a new run does not end this one when one goes on without the other'); for (let i = 0; i < 4000 && s.bell === at && s.phase !== OVER; i++) step(1, [1, 0, 0, 0]); ok(s.bell === at + 1 && b.away && b.did.deeds > did, 'the bell rings, and the computer has played for them');
    step(1, [0, 1, 0, 0]); ok(!b.away && !b.done, 'their first movement brings them back'); step(30); step(1, [0, 0, 0, 0], say(OPS.DONE)); step(600); ok(s.phase === PLAY && s.bell === at + 1, 'and they are waited for again');
}
{
    // With partners: what they are going to do is on the court and in words. A click on a stone walks, also with a mask chosen.
    bellcourt.begin({ partners: 2, wit: 60, seed: 8 }); for (let i = 0; i < 90; i++) { bellcourt.step(); advanceTime(17); flush(); }
    shot('mates');
    const s = bellcourt.state, p = s.players[0], stone = [...reach(s, p)].find(([, d]) => d === 1)[0], at = bellcourt.view.centre(stone % 9, Math.floor(stone / 9)).slice(0, 2);
    bellcourt.ui.chosen = s.masks[0].id; for (let i = 0; i < 4; i++) { bellcourt.step(); advanceTime(17); flush(); }
    if (!bellcourt.view.buttonAt(...at)) { mouseMove(...at); click(...at); for (let i = 0; i < 9; i++) bellcourt.step(); same([p.y * 9 + p.x, bellcourt.ui.chosen], [stone, -1], 'one click walks, whatever was chosen'); }
}
{
    // A whole run, the person's seat played by the computer through the same words.
    bellcourt.begin({ partners: 2, wit: 95, seed: 12 }); for (let i = 0; i < 5; i++) bellcourt.step();
    const s = bellcourt.state, p = s.players[0]; let shots = 0;
    for (let i = 0; i < 200000 && s.phase !== OVER; i++) {
        if (s.phase === PLAY && !p.done && s.t === 20) { for (const w of search(s, p, 4).words) bellcourt.room.say(w); bellcourt.room.say([OPS.DONE]); }
        if (s.phase === DOORS && p.door < 0 && s.t === 40) bellcourt.room.say([OPS.DOOR, 1]);
        bellcourt.step();
        if (folder && s.court === 5 && s.bell === 2) { advanceTime(17); if (s.phase === PLAY && s.t === 15) shot('late'); if (s.phase === BELL && s.t === 70 && !shots++) shot('late-bell'); }
        if (s.phase === OVER) break;
    }
    ok(s.phase === OVER && faults(s) === '', 'a run ends'); bellcourt.running = true;
    ok(waitUntil(() => !document.getElementById('over').hidden), 'with its sums'); shot('over');
    ok(JSON.parse(localStorage.getItem('bellcourt')).book.runs === p.book.runs, 'and goes into the book');
}
console.log(`RESULT ${n} things hold`);
