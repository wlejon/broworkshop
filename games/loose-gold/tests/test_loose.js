// The rules of Loose Gold, and the page by its real controls.
//   bro-headless --no-gpu --grant declared,files games/loose-gold games/loose-gold/tests/test_loose.js [-- <folder for pictures>]
import { createState, tick, PLAY, CLEAR, OVER, JEWELS, LEAST, catcher, gains, sit, leave } from "/app/rules.js";
import { U, ROOMS, towards, far, steps, fits } from "/app/rooms.js";
import { game, RUN } from "/app/game.js";
import { think } from "/app/partner.js";
const last = bro.app.argv.at(-1) || '', folder = last.startsWith('/') && !last.endsWith('.js') ? last : '', shot = (n) => { if (folder) { flush(); screenshot(`${folder}/loose-${n}.png`); } };
const ok = (v, what) => { if (!v) throw new Error('not so: ' + what); }, same = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), `${what}: ${JSON.stringify(a)}, not ${JSON.stringify(b)}`);
const two = () => { const s = createState(3, [{ name: 'Ann' }, { name: 'Ben' }, { name: 'Cid' }]); s.coins = [{ x: 19 * U, y: 10.8 * U, wait: 1e9 }]; s.half = 0; s.wardens = [{ x: 0.5 * U, y: 10.5 * U, home: { x: U / 2, y: 10.5 * U }, face: 0, after: -1, busy: 1e9 }]; return s; };
const run = (s, n, held = []) => { for (let i = 0; i < n; i++) tick(s, held); }, set = (p, x, y, more = {}) => Object.assign(p, { x: x * U, y: y * U, ...more });
for (const [k, r] of ROOMS.entries()) ok(r.free.every((c) => steps(k, c, r.hatch) < 99) && steps(k, r.jewel, r.hatch) < 99 && r.people.length === 4 && r.people.every((p) => fits(k, p.x, p.y, 330)) && r.wardens.every((p) => fits(k, p.x, p.y, 400)), `room ${k}: everything can be reached`);
{ // A bag that is caught by new hands is worth as much again as lies in it; by the same ones it is not.
    const s = two(), [a, b, c] = s.players; set(a, 2, 1, { bag: 6, worth: 6, hands: 1 }); set(b, 7, 1); set(c, 12, 1); const right = towards(1, 0);
    ok(catcher(s, { ...a, face: right }) === b, 'it goes to whoever stands there'); run(s, 1, [right | 128]); same([a.bag, s.flying.length, s.flying[0].more], [0, 1, 6], 'it flies'); run(s, 60, [right | 128]);
    same([b.bag, b.worth, b.hands], [6, 12, 3], 'caught, and worth twice as much'); run(s, 60, [0, right | 128]); same([c.bag, c.worth], [6, 18], 'and once more with a third'); const left = towards(-1, 0); run(s, 60, [0, 0, left | 128]); same([b.bag, b.worth], [6, 18], 'but not with hands that have held it');
    set(a, 7 + (LEAST - 60) / U, 1); b.hands = 2; ok(gains(s, b, a) === 0, 'nor when it is handed over from beside');
    const { hatch } = ROOMS[0]; b.hands = 2; Object.assign(a, { x: hatch.x - 2 * U, y: hatch.y }); set(b, 8, 10); ok(gains(s, b, a) === 0, 'nor close to the hatch'); }
{ // One bag is one throw, however long the button is held.
    const s = two(), [a, b] = s.players; set(a, 2, 1, { bag: 3, worth: 3, hands: 1 }); set(b, 6, 1); run(s, 200, [128]); same([a.did.thrown, b.bag], [1, 3], 'one throw'); }
{ // A warden goes for the fullest, takes nothing for good but a third of the coins, and lets whoever it caught go.
    const s = two(), [a, b] = s.players; set(a, 4.5, 9.5, { bag: 9, worth: 27, hands: 7 }); set(b, 10, 1.5, { bag: 4, worth: 4, hands: 2 }); s.wardens[0].busy = 0; run(s, 5); ok(s.wardens[0].after === 0, 'it is after the fullest bag');
    for (let i = 0; i < 400 && !a.did.struck; i++) tick(s, []); same([a.bag, a.did.struck, s.lost, s.coins.length], [0, 1, 3, 7], 'the bag bursts and a third is lost'); ok(s.wardens[0].busy > 0 && a.dazed > 0 && a.safe > 0, 'and it stands still for a moment'); run(s, 80); ok(s.wardens[0].after === 1, 'then it is after the other bag'); ok(!a.dazed, 'and one is oneself again'); }
{ // So little that no warden cares.
    const s = two(), [a] = s.players, [w] = s.wardens; set(a, 4.5, 9.5, { bag: 3, worth: 3, hands: 1 }); w.busy = 0; Object.assign(w, { x: a.x, y: a.y }); run(s, 30); same([a.bag, a.did.struck, w.after], [3, 0, -1], 'three coins are left alone'); a.bag = a.worth = 4; Object.assign(w, { x: a.x, y: a.y, busy: 0 }); run(s, 30); same([a.bag, a.did.struck], [0, 1], 'four are not'); }
{ // A warden in the way strikes a throw down; the coins lie there.
    const s = two(), [a, b] = s.players; set(a, 2, 1, { bag: 6, worth: 6, hands: 1 }); set(b, 9, 1); set(s.wardens[0], 5.5, 1); run(s, 40, [towards(1, 0) | 128]); same([a.bag, b.bag, s.lost, s.coins.length, a.dazed], [0, 0, 2, 5, 0], 'struck down, and nobody is hurt'); }
{ // The hatch, the jewel, and on to the next room.
    const s = two(), [a] = s.players, { hatch, jewel } = ROOMS[0]; s.coins = []; set(a, hatch.x / U, hatch.y / U, { bag: 5, worth: 15, hands: 3 }); run(s, 1); same([s.sum, a.bag, a.did.brought, s.up], [15, 0, 15, true], 'what reaches the hatch counts, and then the jewel is there');
    for (const w of s.wardens) w.busy = 1e9; Object.assign(a, { x: jewel.x, y: jewel.y }); run(s, 1); same([a.jewel, a.worth, s.jewel], [true, JEWELS[0], null], 'one lifts it'); Object.assign(a, { x: hatch.x, y: hatch.y }); run(s, 1); same([s.sum, s.phase], [15 + JEWELS[0], CLEAR], 'and the room is done'); run(s, 200); same([s.room, s.phase], [1, PLAY], 'the next one'); }
{ // Whoever goes leaves their bag; the same run gives the same everywhere.
    const s = two(), [a] = s.players; a.bag = a.worth = 4; const n = s.coins.length; leave(s, 0); ok(s.coins.length === n + 4 && !a.on, 'the coins stay'); sit(s, 0, { name: 'Dee' }); ok(a.on && !a.bag, 'and somebody else may come');
    const whole = () => { const o = createState(9, Array.from({ length: 4 }, () => ({ name: 'x', computer: true })), 1); while (o.phase !== OVER && o.frame < 60000) tick(o, []); return o; }, x = whole(), y = whole(); ok(x.phase === OVER && x.sum > 300, 'computers play it to the end: ' + x.sum); same(x, y, 'and the same twice'); }
{ // Alone and doing nothing, the run waits.
    const g = game.begin(4), step = (n, held, c = null) => { for (let i = 0; i < n; i++) game.step(g, [held, 0, 0, 0], [i ? null : c, null, null, null]); }; game.sit(g, 0, 'Ann', null); step(1, 0, [RUN, 3, 1]); same(g.s.players.map((p) => (p.on ? (p.computer ? 'c' : 'p') : '-')).join(''), 'pcc-', 'two computers come along'); step(900, 0); const at = g.s.frame; step(300, 0); same(g.s.frame, at, 'it waits'); step(5, 64); ok(g.s.frame > at, 'and goes on'); }

// --- the page ---
ok(waitUntil(() => globalThis.loose, 60000), 'the page is there'); const { view } = loose, $ = (id) => document.getElementById(id); loose.running = false;
const go = (n = 1) => { for (let i = 0; i < n; i++) loose.step(); advanceTime(17); flush(); }; for (let i = 0; i < 20; i++) { advanceTime(17); flush(); } shot('start');
loose.begin({ many: 3, level: 1, seed: 4 }); go(3); const s = loose.state, p = s.players[0]; ok($('start').hidden && !$('out').hidden && p.on, 'a run begins');
const point = (o) => { const [x, y] = view.at(o); mouseMove(x, y); return [x, y]; };
{ const to = s.coins.toSorted((a, b) => far(p, a) - far(p, b))[0]; for (let i = 0; i < 240 && !p.bag; i++) { point(to); go(); } ok(p.bag > 0, 'one runs where the pointer is, and has a coin'); shot('coins'); }
Object.assign(p, { x: 3 * U, y: 1.5 * U, bag: 8, worth: 8, hands: 1, safe: 0, dazed: 0 }); const o = s.players[1]; Object.assign(o, { x: 8 * U, y: 1.5 * U, bag: 0, worth: 0, dazed: 0 }); for (const w of s.wardens) Object.assign(w, { x: 17 * U, y: 9 * U });
{ point(o); go(2); shot('aim'); click(...point(o)); go(4); ok(s.flying.length === 1, "a click throws it"); const { bag } = s.flying[0]; shot('flies'); for (let i = 0; i < 40 && s.flying.length; i++) go(); { const e = s.events.findLast((q) => q.what === "catch"); same([e.p, e.from, e.more], [1, 0, bag], "caught, and it is worth more by all that lay in it"); }; go(6); shot('caught'); }
{ const x = p.x; Object.assign(p, { y: 6.5 * U, x: 2 * U }); keyDown('ArrowRight'); go(20); keyUp('ArrowRight'); ok(p.x > 2.5 * U, 'arrows do as well'); ok(x !== p.x, 'one has moved'); }
$('out').click(); ok(!$('start').hidden && $('resume').classList.contains('first') && $('go').textContent === 'New', 'the menu'); $('resume').click(); ok($('start').hidden, 'and back');
for (let n = 0; s.phase !== OVER && n < 60000; n++) { loose.room.once(think(s, p)); if (n % 1500 === 0) { go(); if (n && s.phase === PLAY) shot('run' + n / 1500); } } go(3);
ok(s.phase === OVER && !$('over').hidden && Number($('sum').textContent) === s.sum, 'the end, with what it was worth'); shot('over');
$('again').click(); go(4); ok($('over').hidden && loose.state !== s && loose.state.phase === PLAY && loose.state.sum === 0, 'and again');
console.log('RESULT Loose Gold: all is as it should be');
