// The rules without a page: a whole night by mates, the bank it knows, coming and going.
import { BANKS, KEYS, NIGHT, QUAY, dry, newNight, step } from '../rules.js';
import { GO, WISH, game } from '../game.js';
const count = (s) => s.night.home + s.night.it.on + s.night.loose.length + s.night.players.reduce((a, p) => a + p.load, 0);
const run = (s, k, held = [0, 0, 0, 0]) => { for (let i = 0; i < k; i++) game.step(s, held, [null, null, null, null]); }, say = (s, seat, c) => game.step(s, [0, 0, 0, 0], [0, 1, 2, 3].map((i) => (i === seat ? c : null)));
const table = (seed, mates, sea) => { const s = game.begin(seed); game.sit(s, 0, 'Ann', null); say(s, 0, [WISH, mates, sea]); say(s, 0, [GO]); return s; };
// Somebody who does nothing at all still sees a night through, and no lamp is ever lost or made.
for (const sea of [0, 1, 2]) { const a = table(5, 2, sea), b = table(5, 2, sea); while (!a.night.over) { run(a, 1); run(b, 1); assert(count(a) === a.night.all, `lamps at ${a.night.f}: ${count(a)}`); } assert(JSON.stringify(a) === JSON.stringify(b), 'the same twice'); assert(a.night.home > 0, 'the mates bring some home'); console.log(`sea ${sea}: ${a.night.home} of ${a.night.all} at ${Math.round(a.night.f / 60)} s`); }
// It runs onto a dry bank behind which somebody called, and not onto the same one again.
const n = newNight(3, 1, 0), p = n.players[0], it = n.it; p.here = true; n.f = 700; const b = BANKS[0]; const set = () => { Object.assign(it, { x: b.x, y: 620, dx: 0, dy: -1, does: 'roam', t: 0, gone: 0 }); p.x = b.x; p.y = 210; p.stun = 0; p.was = 0; };
set(); assert(dry(n, 0), 'dry'); step(n, [KEYS.act]); for (let i = 0; i < 200 && it.does !== 'stuck'; i++) step(n, [0]); assert(it.does === 'stuck' && it.bank === 0 && it.slack === 2, `aground: ${it.does}`);
p.x = it.x + 70; p.y = it.y; for (let i = 0; i < 140; i++) step(n, [KEYS.act]); assert(p.load === 2 && it.slack === 0 && it.on === n.all - 2, `two lamps: ${p.load}`); p.y = QUAY + 20; step(n, [0]); assert(n.home === 2 && n.score === 30, 'home');
for (let i = 0; i < 900 && it.does !== 'roam'; i++) step(n, [0]); assert(it.wary[0] === 0, 'it knows the bank'); n.f = 700; set(); step(n, [KEYS.act]); for (let i = 0; i < 200 && it.does !== 'rest'; i++) { step(n, [0]); assert(it.does !== 'stuck', 'not twice'); }
// Whoever comes is one more, whoever goes keeps what they carried, and nobody else is worse off.
const s = table(9, 2, 1); run(s, 60); const here = () => s.night.players.filter((q) => q.here).length; assert(here() === 3, 'three'); game.sit(s, 1, 'Ben', null); assert(here() === 4, `four: ${here()}`); game.sit(s, 2, 'Cid', null); assert(here() === 4, 'still four'); s.night.players[1].load = 3; s.night.it.on -= 3; const had = s.night.home; game.leave(s, 1); assert(s.night.home === had + 3 && s.night.players[1].load === 0 && count(s) === s.night.all, 'kept'); run(s, 600); assert(count(s) === s.night.all, 'none lost');
game.leave(s, 0); game.leave(s, 2); assert(!s.on, 'nobody there: it rests'); assert(NIGHT < 60 * 300, 'under five minutes'); console.log('rules: ok');
