// test_bellcourt.js — the rules by themselves, and the page by its own controls.
//   bro-headless --grant declared games/bellcourt games/bellcourt/tests/test_bellcourt.js [-- <folder for pictures>]
import { PIKE, FAN, SLING, RAM, RINGER, DRUM, PUSH, TURN, SWAP, PULL, WIDE, ring, reach, strike, act, walk, copy, stands } from '/app/court.js';
import { lookahead } from '/app/intent.js';
import { createState, order, OPS, PLAY, BELL, DOORS, OVER, faults } from '/app/rules.js';
import { game } from '/app/game.js';
import { search } from '/app/partner.js';

let n = 0;
const ok = (is, what) => { if (!is) throw new Error('not so: ' + what); n++; };
const same = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), `${what}: ${JSON.stringify(a)} is not ${JSON.stringify(b)}`);
const last = bro.app.argv.at(-1) || '', folder = last.startsWith('/') && !last.endsWith('.js') ? last : '';
const shot = (name) => { if (folder) { advanceTime(17); flush(); screenshot(`${folder}/bell-${name}.png`); } };

const mask = (id, kind, x, y, face, hp = 3) => ({ id, kind, x, y, face, hp, most: hp });
const court = (masks, players = [[0, 0, 0]], lamps = [[4, 3]], boons = []) => ({ masks, boons, fell: 0, lamps: lamps.map(([x, y]) => ({ x, y, lit: true })), players: players.map(([x, y, role], i) => ({ i, on: true, role, x, y, steps: 3, deeds: 2, reels: false })) });
const left = (c) => c.masks.map((m) => [m.id, m.hp]);
{
    same(left(ring(court([mask(1, PIKE, 1, 5, 1), mask(2, FAN, 3, 5, 0)])).court), [[1, 3], [2, 1]], 'a pike reaches two squares and takes two hearts');
    same(left(ring(court([mask(1, PIKE, 1, 5, 1), mask(2, PIKE, 2, 5, 3, 2)])).court), [[1, 3]], 'whoever strikes first stops the other');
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
    // Whoever rang while all lanterns held is asked again when one no longer does.
    s.masks = [mask(70, PIKE, 2, 3, 1)]; Object.assign(p, { x: 6, y: 3 }); Object.assign(q, { x: 3, y: 3, deeds: 2 }); s.back = [];
    order(s, p, [OPS.DONE]); order(s, q, [OPS.DEED, TURN, 70, 1]); order(s, q, [OPS.DONE]); same([p.done, q.done, s.events.at(-1).what], [false, true, 'again'], 'a lantern goes out that held when one rang'); order(s, p, [OPS.DONE]); same([p.done, q.done], [true, true], 'and one may ring all the same');
    // A deed is meant for a mask as one saw it.
    order(s, p, [OPS.DONE]); q.deeds = 2; const saw = stands(s.masks[0]); order(s, q, [OPS.DEED, TURN, 70, 1, saw]); order(s, q, [OPS.DEED, TURN, 70, 1, saw]); same([s.masks[0].face, q.deeds, s.events.at(-1).what], [3, 1, 'moved'], 'and is not done to one that has turned meanwhile');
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
    square(3, 4); same([p.x, p.y, p.steps], [3, 4, 2], 'a click walks');
    square(4, 3); same([p.x, p.y, bellcourt.ui.chosen], [4, 3, -1], 'also to the stone a mask stands before'); press('undo');
    square(4, 4); settle(); ok(bellcourt.ui.chosen === 91 && view.buttons().length === 8, 'a click on a mask gives what can be done to it'); shot('wheel');
    const turn = view.buttons().find((b) => b.deed === TURN && b.turn === 1); mouseMove(turn.x, turn.y); settle(); shot('trying');
    same(s.masks[0].face, 0, 'to point at a button only shows it'); tap(turn.x, turn.y); same([s.masks[0].face, p.deeds], [1, 1], 'a click does it');
    same(bellcourt.ui.chosen, -1, 'and the buttons are gone'); press('undo'); same([s.masks[0].face, p.deeds], [0, 2], 'Undo takes it back');
    // Just beside a button nothing happens: whoever misses one does not walk away.
    square(4, 4); settle(); const rim = view.buttons()[0], was = [p.x, p.y]; tap(rim.x - rim.r - 6, rim.y); same([p.x, p.y, bellcourt.ui.chosen], [...was, 91], 'a click just beside a button does nothing');
    keyDown('e'); keyUp('e'); go(8); same(s.masks[0].face, 1, 'by its key');
    // From too far away one walks there first; the push to the left is made from the right.
    press('undo'); s.masks[0].face = 0; s.back = []; Object.assign(p, { x: 3, y: 4, steps: 4, deeds: 2 }); if (bellcourt.ui.chosen !== 91) square(4, 4); settle();
    const left_ = view.buttons().find((b) => b.deed === PUSH && b.f === 3); same(left_.to, { x: 5, y: 4, steps: 4 }, 'the way round to the other side'); mouseMove(left_.x, left_.y); settle(); shot('walks');
    tap(left_.x, left_.y); same([s.masks[0].x, p.x, p.steps, p.deeds], [2, 5, 0, 1], 'one click walks and pushes');
    press('undo'); press('undo'); same([s.masks[0].x, p.x, p.steps], [4, 3, 4], 'and both can be taken back');
    s.masks[0].face = 1; bellcourt.ui.chosen = -1;
    s.reserve = [mask(1, FAN, 0, 0, 0)].map(() => FAN); press('done'); go(60); ok(s.phase === BELL || s.phase > PLAY, 'the bell'); go(30); shot('bell');
    for (let i = 0; i < 1500 && s.phase !== PLAY; i++) go(1);
    ok(s.points === 10 && s.bell === 2, 'the pike has felled the fan: ' + s.points);
    press('hint'); ok(document.getElementById('say').textContent.startsWith('It would'), 'a hint');
    // A court cleared: the doors.
    s.masks = []; s.reserve = []; s.coming = []; press('done');
    for (let i = 0; i < 600 && s.phase !== DOORS; i++) go(1);
    ok(document.getElementById('doors').hidden, 'first one sees how the court ended'); go(90); ok(document.getElementById('lit').textContent.includes('lit: +'), 'and is told'); shot('doors'); const door = document.querySelectorAll('.door')[1].getBoundingClientRect(); tap(door.left + 60, door.top + 60);
    for (let i = 0; i < 60 && s.court === 1; i++) go(1);
    ok(s.court === 2 && s.worth === 2 && s.boons.length === 1, 'the door one points at opens');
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
