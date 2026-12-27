// The rules by themselves: same keys same night, going back and playing on, who leaves keeps what they carried, and each creature's use.
import { createNight, tick, KEYS, worthOf, headUp } from '../rules.js';
import { createMate } from '../mates.js';
import { FPS, WALL, floodsAt, levelAt, lengthOf, tideOf } from '../shore.js';

const H = KEYS.here, same = (a, b) => JSON.stringify(a) === JSON.stringify(b), copy = (s) => JSON.parse(JSON.stringify(s)), kinds = (s) => s.moments.map((m) => m.kind);
/** An empty shore with one runner standing on dry sand while the sea is far out. */
function bare(f, x = 800, y = 640) { const s = createNight({ seed: 17, seats: 2 }); tick(s, [H, H | 1 << 7]); s.items = []; s.herons = []; s.seals = []; s.f = f; s.players[0].x = x; s.players[0].y = y; return s; }

{   // The same keys give the same night; and a state that went through JSON plays on the same.
    const a = createNight({ seed: 3, seats: 3 }), mates = [0, 1, 2].map((n) => createMate(n, { skill: 0.6 })), keys = []; let mid = null;
    for (let i = 0; i < 4000; i++) { const k = mates.map((m) => m(a)); keys.push(k); tick(a, k); if (i === 1999) mid = copy(a); }
    const b = createNight({ seed: 3, seats: 3 }); for (const k of keys) tick(b, k); assert(same(a, b), 'the same keys gave another night');
    for (const k of keys.slice(2000)) tick(mid, k); assert(same(a, mid), 'played on from the middle it came out otherwise');
}
{   // Who leaves keeps what they carried; who comes back stands at the wall.
    const s = bare(12 * FPS); s.players[0].load = [{ kind: 0, num: 5 }, { kind: 1, num: 4 }]; tick(s, [0, H]); assert(s.players[0].bank === 9 && !s.players[0].load.length, 'a leaver lost the load'); tick(s, [H, H]); assert(s.players[0].here && s.players[0].y > WALL, 'back at the wall');
}
{   // The sea only rises on its way home, reaches its height, and floodsAt agrees with it.
    for (let n = 1; n <= 7; n++) { const t = tideOf(n), from = t.ebb + t.slack; for (let f = from; f < from + t.back; f++) assert(levelAt(n, f + 1) >= levelAt(n, f) - 1e-9, `tide ${n} fell at ${f}`); assert(Math.abs(levelAt(n, from) - t.low) < 1e-6 && levelAt(n, from + t.back) > 0.859, `tide ${n} ends`); const at = floodsAt(n, 0.6); assert(levelAt(n, at) > 0.6 && levelAt(n, at - 2) <= 0.6, `floodsAt in tide ${n}`); assert(lengthOf(n) < 60 * FPS, 'a tide is under a minute'); }
}
{   // A heron with its head down lets one walk by; with its head up it strikes a mover, and a chest under its beak opens.
    const s = bare(10 * FPS); s.herons = [{ x: 800, y: 560, t: 0, up: 0, aim: null }]; for (let i = 0; i < 90; i++) tick(s, [H | (i % 40 < 20 ? 1 : 2), H]); assert(!kinds(s).includes('strike'), 'struck with its head down');
    for (let i = 0; i < 20; i++) tick(s, [H, H]); assert(headUp(s.herons[0])); for (let i = 0; i < 60; i++) tick(s, [H, H]); assert(!kinds(s).includes('strike'), 'struck at one who stood still');
    s.players[0].x = 800; s.players[0].y = 640; tick(s, [H | 2, H]); const aim = s.herons[0].aim; assert(aim, 'did not see a mover'); s.items = [{ id: 900, x: aim.x, y: aim.y, kind: 0, num: 0, fake: 0, chest: 1, ask: 0 }]; for (let i = 0; i < 40; i++) tick(s, [H | 1, H]);
    assert(kinds(s).includes('beak') && s.items.length === 3, 'the beak opens a chest'); assert(!kinds(s).includes('struck'), 'and who turned round was not hit');
}
{   // A seal woken from the sea's side, when the sea is coming home, brings a chest to the wall.
    const t = tideOf(4), s = bare(0, 800, 500); s.tide = 4; s.f = t.ebb + t.slack + 5; s.grey = null; s.seals = [{ x: 800, y: 570, wake: 0, run: 0, dir: -1, drift: 0 }]; s.items = [{ id: 900, x: 800, y: 640, kind: 0, num: 0, fake: 0, chest: 1, ask: 0 }];
    for (let i = 0; i < 170; i++) tick(s, [H, H]); assert(kinds(s).includes('shoved') && s.players[0].bank >= 24, `the seal did not bring it: ${kinds(s)}`);
}
{   // Posts: nothing before the bell, and all three rows make three times as much.
    const s = bare(10 * FPS); s.posts = [0, 1, 2].map((row) => ({ x: 800, y: 640, row })); s.players[0].load = [{ kind: 0, num: 9 }]; tick(s, [H, H]); assert(worthOf(s.players[0]) === 9, 'lit before the bell'); const t = tideOf(1); s.f = t.ebb + t.slack; tick(s, [H, H]); assert(worthOf(s.players[0]) === 27, 'three rows');
}
console.log('low water: rules hold');
