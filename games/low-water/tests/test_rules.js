// The rules by themselves: same keys same night, going back and playing on, who leaves keeps what they carried, and each creature's use.
import { createNight, tick, KEYS, headUp, seenBy, stormAhead, under, winner } from '../rules.js';
import { createWall, build, clampOn, costOf, dareTo, ebb, sight, strengthOf, strike } from '../wall.js';
import { kindOf, numberOf } from '/lib/together/table.js';
import { planFor, setsOf } from '../mason.js';
import { blow, blowsOf, makeWave, storm, weakest } from '../wall.js';
import { game } from '../game.js';
import { STILL } from '/lib/together/still.js';
import { spotsToBytes } from '/lib/together/commands.js';
import { createMate } from '../mates.js';
import { FPS, WALL, floodsAt, groundOf, heightAt, levelAt, lengthOf, tideOf } from '../shore.js';

const H = KEYS.here, same = (a, b) => JSON.stringify(a) === JSON.stringify(b), copy = (s) => JSON.parse(JSON.stringify(s)), kinds = (s) => s.moments.map((m) => m.kind);
/** An empty shore with one runner standing on dry sand while the sea is far out. */
function bare(f, x = 800, y = 640) { const s = createNight({ seed: 17, seats: 2 }); tick(s, [H, H | 1 << 7]); s.items = []; s.herons = []; s.seals = []; s.f = f; s.players[0].x = x; s.players[0].y = y; return s; }

{   // The same keys give the same night; and a state that went through JSON plays on the same.
    const a = createNight({ seed: 3, seats: 3 }), mates = [0, 1, 2].map((n) => createMate(n, { skill: 0.6 })), keys = []; let mid = null;
    for (let i = 0; i < 2600; i++) { const k = mates.map((m) => m(a)); keys.push(k); tick(a, k); if (i === 1299) mid = copy(a); }
    const b = createNight({ seed: 3, seats: 3 }); for (const k of keys) tick(b, k); assert(same(a, b), 'the same keys gave another night');
    for (const k of keys.slice(1300)) tick(mid, k); assert(same(a, mid), 'played on from the middle it came out otherwise');
}
{   // Who leaves keeps what they carried; who comes back stands at the wall.
    const s = bare(12 * FPS); s.players[0].load = [{ id: 4, kind: 0, num: 5 }, { id: 12, kind: 1, num: 4 }]; tick(s, [0, H]); assert(s.wall.foot.join() === '4,12' && !s.players[0].load.length, 'a leaver lost the load'); tick(s, [H, H]); assert(s.players[0].here && s.players[0].y > WALL, 'back at the wall');
}
{   // The sea only rises on its way home, reaches its height, and floodsAt agrees with it.
    for (let n = 1; n <= 7; n++) { const t = tideOf(n), from = t.ebb + t.slack; for (let f = from; f < from + t.back; f++) assert(levelAt(n, f + 1) >= levelAt(n, f) - 1e-9, `tide ${n} fell at ${f}`); assert(Math.abs(levelAt(n, from) - t.low) < 1e-6 && levelAt(n, from + t.back) > 0.859, `tide ${n} ends`); const at = floodsAt(n, 0.6); assert(levelAt(n, at) > 0.6 && levelAt(n, at - 2) <= 0.6, `floodsAt in tide ${n}`); assert(lengthOf(n) < 60 * FPS, 'a tide is under a minute'); }
}
{   // A heron with its head down lets one walk by; with its head up it strikes a mover, and a chest under its beak opens.
    const s = bare(10 * FPS); s.herons = [{ x: 800, y: 560, t: 0, up: 0, aim: null }]; for (let i = 0; i < 90; i++) tick(s, [H | (i % 40 < 20 ? 1 : 2), H]); assert(!kinds(s).includes('strike'), 'struck with its head down');
    for (let i = 0; i < 20; i++) tick(s, [H, H]); assert(headUp(s.herons[0])); for (let i = 0; i < 60; i++) tick(s, [H, H]); assert(!kinds(s).includes('strike'), 'struck at one who stood still');
    s.players[0].x = 800; s.players[0].y = 640; tick(s, [H | 2, H]); const aim = s.herons[0].aim; assert(aim, 'did not see a mover'); s.items = [{ id: 900, x: aim.x, y: aim.y, kind: 0, num: 0, fake: 0, chest: 1, ask: 0, holds: [6, 7, 8] }]; for (let i = 0; i < 40; i++) tick(s, [H | 1, H]);
    assert(kinds(s).includes('beak') && s.items.length === 3, 'the beak opens a chest'); assert(!kinds(s).includes('struck'), 'and who turned round was not hit');
}
{   // A seal woken from the sea's side, when the sea is coming home, brings a chest to the wall.
    const t = tideOf(4), s = bare(0, 800, 500); s.tide = 4; s.f = t.ebb + t.slack + 5; s.grey = null; s.seals = [{ x: 800, y: 570, wake: 0, run: 0, dir: -1, drift: 0 }]; s.items = [{ id: 900, x: 800, y: 640, kind: 0, num: 0, fake: 0, chest: 1, ask: 0, holds: [6, 7, 8] }];
    for (let i = 0; i < 170; i++) tick(s, [H, H]); assert(kinds(s).includes('shoved') && s.wall.foot.length === 3, `the seal did not bring it: ${kinds(s)}`);
}
{   // Posts: nothing before the bell; a row lit and three pieces brought home are a clamp each, and with two pieces none.
    const s = bare(10 * FPS), p = s.players[0], three = [0, 1, 2].map((id) => ({ id, kind: 0, num: id + 1 })), t = tideOf(1); s.posts = [0, 1, 2].map((row) => ({ x: 800, y: 640, row })); p.load = three.slice(); tick(s, [H, H]); assert(!p.posts.length, 'lit before the bell');
    s.f = t.ebb + t.slack; tick(s, [H, H]); assert(p.posts.length === 3, 'three rows lit'); p.y = WALL + 5; tick(s, [H, H]); assert(s.wall.clamps === 3 && s.wall.foot.length === 3, 'three clamps'); p.y = 640; p.posts = [0]; p.load = three.slice(0, 2); p.y = WALL + 5; tick(s, [H, H]); assert(s.wall.clamps === 3, 'two pieces bring none');
}
{   // All seventy-two pieces are somewhere, once, for as long as a night goes.
    const s = createNight({ seed: 9, seats: 2, sea: 0, here: [1, 1] }), mates = [0, 1].map((n) => createMate(n, { skill: 0.6 })); let laid = 0;
    for (let i = 0; i < 9000 && s.tide < 3; i++) { if (s.phase === 'wall' && !s.rest) { const plan = planFor(s.wall, [], { skill: 0.6, seat: 0 }); if (plan) { assert(build(s.wall, 0, [], plan).ok, 'a mate\'s plan lands'); laid++; } else s.ready = [1, 1, 1, 1]; } tick(s, mates.map((m) => m(s))); const all = [...s.wall.foot, ...s.wall.spots.flatMap((o) => o.ids), ...s.players.flatMap((p) => p.load.map((q) => q.id)), ...s.items.flatMap((o) => o.holds ?? (o.fake ? [] : [o.id]))]; assert(new Set(all).size === all.length, 'a piece is there twice'); }
    assert(s.tide === 3 && laid > 4, `two tides and two waves: ${s.tide}, ${laid}`);
}
{   // The wave: takes the highest of each set, puts nothing out where the stretch holds, and leaves a clamped set alone.
    const w = createWall(), plain = (weight) => ({ weight, no: -1, half: '', soft: 0 }); w.foot = [0, 1, 2, 3, 13, 14, 15, 70, 71]; sight(w, [plain(10), plain(12), plain(5), plain(5), { ...plain(5), no: 0 }]); assert(dareTo(w, 3) && w.strikes[0].weight === 30 && dareTo(w, 2) && w.strikes[0].weight === 20 && dareTo(w, 1) && w.strikes[0].weight === 10, 'called higher and lower');
    assert(build(w, 0, [], [{ place: 0, ids: [0, 1, 2, 3] }]).ok && build(w, 0, [], [{ place: 3, ids: [13, 14, 15] }]).ok, 'before the wave one lands as often as one likes'); assert(build(w, 0, [], [{ place: 6, ids: [70, 71] }]).why === 'sets', 'two are no set');
    let r = strike(w); assert(!dareTo(w, 2) && w.held === 10, 'no more calling once it strikes'); assert(r.held && r.taken.join() === '3' && w.spots[0].ids.join() === '0,1,2', 'held, and the four went'); w.clamps = 1; assert(clampOn(w, 3) && !w.clamps, 'clamped'); assert(build(w, 0, [], [{ place: 12, ids: [0, 1, 2] }]).ok, 'what stands behind the wave comes in again'); assert(build(w, 0, [], [{ place: 9, ids: [0, 1, 2] }]).why === 'once' && build(w, 1, [], [{ place: 6, ids: [0, 1, 2] }]).ok, 'one landing each');
    r = strike(w); assert(r.held && !r.taken.length, 'clamped, it lost nothing'); r = strike(w); assert(r.held && r.fell.length === 2 && w.foot.includes(0), 'three that lose one fall down'); assert(!strike(w).held, 'nothing stood there'); w.foot = [0, 1, 2]; build(w, 0, [], [{ place: 12, ids: [0, 1, 2] }]); assert(strengthOf(w, 4) === 0 && !strike(w).held, 'it goes through its colour'); ebb(w); assert(w.at === -1 && !w.strikes.length, 'and is over');
}
{   // Mates that leave the deep to people take nothing over five, and open no chest.
    const s = createNight({ seed: 21, seats: 1, sea: 0, here: [1] }), mate = createMate(0, { skill: 0.6, upTo: 5 }); let most = 0, any = 0; while (s.phase === 'run') { tick(s, [mate(s)]); for (const i of s.players[0].load) { any++; most = Math.max(most, i.num); } } assert(any && most <= 5, `it took a ${most}`);
}
{   // Who stands by a seal when it makes for the shore is carried there.
    const t = tideOf(1), s = bare(t.ebb + t.slack + 10, 800, 330); s.seals = [{ x: 800, y: 330, wake: 2, run: 0, dir: 1, drift: 0, by: 0 }]; let rode = 0; for (let i = 0; i < 100; i++) { tick(s, [H, H]); rode ||= s.moments.some((m) => m.kind === 'rode'); } assert(rode && s.players[0].y > 600, `carried to ${s.players[0].y}`);
}
{   // The last hour: two blows where least stands, and a third that stays before one stretch, whatever is built; there everything helps, elsewhere nothing.
    const w = createWall(); w.spots = [{ place: 0, ids: [6, 7, 8] }, { place: 3, ids: [15, 16, 17] }, { place: 6, ids: [24, 25, 26] }, { place: 9, ids: [33, 34, 35] }, { place: 12, ids: [0, 1, 2] }]; storm(w, 7, 1, 0); assert(weakest(w) === 4 && !dareTo(w, 2) && w.at === -1, 'it goes for the weakest'); const r = blow(w); assert(r.stretch === 4 && w.storm === 2 && w.at === -1 && w.hits.length === 1, 'and comes again'); blow(w); assert(w.storm === 3 && w.aim >= 0 && w.strikes.filter((q) => q.weight).length === 1, 'the last is for one'); const aim = w.aim; w.spots = [0, 1, 2].map((r) => ({ place: aim * 3 + r, ids: Array.from({ length: 9 }, (_, i) => r * 9 + i) })); assert(weakest(w) === aim, 'it stays, though that is the strongest now'); const last = blow(w); assert(last.held && last.stretch === aim && w.storm === 4 && w.hits.length === 3, 'three times');
    const [, , one] = blowsOf(7, 3, 1, 1, 1), [, , three] = blowsOf(7, 3, 1, 1, 3); assert(three < one * 2, `called three times the last must stay within reach: ${one}, ${three}`);
}
{   // No chest holds a set; two of it belong together, and what makes them three lies on the same sand.
    for (let seed = 1; seed < 30; seed++) { const s = createNight({ seed, seats: 2, here: [1, 1] }), loose = s.items.filter((i) => !i.chest && !i.fake).map((i) => i.id); for (const c of s.items.filter((i) => i.chest)) assert(!kindOf(c.holds) && loose.some((id) => [0, 1, 2].some((k) => kindOf([...c.holds.filter((_, i) => i !== k), id]))), `a chest of night ${seed}`); }
}
{   // What waits for its third stays: eighteen pieces lie dry, the lowest.
    const w = createWall(); w.foot = Array.from({ length: 24 }, (_, i) => i); const low = [...w.foot].sort((x, y) => numberOf(x) - numberOf(y)).slice(0, 18).map(numberOf); ebb(w); assert(w.foot.length === 18 && Math.max(...w.foot.map(numberOf)) === Math.max(...low), 'eighteen stay');
}
{   // The hand takes what makes a set before what lies nearer, and otherwise the nearest.
    const s = bare(0, 800, 500), p = s.players[0], one = (id, kind, num, x) => ({ id, x, y: 500, kind, num, fake: 0 }); s.items = [one(900, 3, 1, 805), one(901, 0, 9, 822)]; assert(under(s, p).id === 900, 'the nearest'); p.load = [one(902, 1, 9, 0), one(903, 3, 9, 0)]; assert(under(s, p).id === 901, 'the third nine'); p.load = [one(902, 1, 9, 0), one(903, 3, 4, 0)]; assert(under(s, p).id === 900, 'no set, the nearest');
}
{   // The grey one throws itself at the heaviest load; who steps aside gets what it carried.
    for (const dodge of [0, 1]) { const t = tideOf(4), s = bare(t.ebb + t.slack + 40, 800, 560), p = s.players[0]; s.tide = 4; p.load = [{ id: 0, kind: 0, num: 1 }]; s.grey = { x: 800, y: 380, up: 54, lie: 0, wait: 0, by: 0, tx: 800, ty: 560, holds: [8, 17] }; for (let i = 0; i < 54; i++) tick(s, [H | (dodge ? KEYS.right : 0), H]); const got = [8, 17].filter((id) => s.items.some((i) => i.id === id)).length; assert(got === (dodge ? 2 : 0) && s.grey.holds.length === (dodge ? 0 : 2) && (dodge ? p.load.length === 1 : p.held), `dodge ${dodge}: ${got} lie there`); }
}
{   // Two walls: people and mates even out, each side builds its own, both have the same sea, and the tide turns when both are through.
    const at = (walls, mates) => createNight({ seed: 5, seats: 4, here: [1, 1, 1, 1], mates, walls }).players.map((p) => p.side).join(''); assert(at(1, [0, 0, 1, 1]) === '0101', at(1, [0, 0, 1, 1])); assert(at(2, [0, 0, 1, 1]) === '0011', at(2, [0, 0, 1, 1])); assert(at(2, [0, 1, 1, 1]).split('0').length === 3, at(2, [0, 1, 1, 1]));
    const s = createNight({ seed: 5, seats: 2, here: [1, 1], walls: 1 }), go = (n) => { for (let i = 0; i < n; i++) tick(s, [H, H]); }; const w = (q) => q.wall.strikes.map((k) => k.weight).join(); assert(w(s) === w(s.other), 'one sea'); s.players[1].load = [{ id: 4, kind: 0, num: 5 }]; s.players[1].y = WALL + 5; go(1); assert(s.other.wall.foot.join() === '4' && !s.wall.foot.length, 'each to its own wall');
    while (s.phase === 'run') go(1); for (const { wall } of [s, s.other]) { wall.spots = [0, 1, 2, 3, 4].map((i) => ({ place: i * 3, ids: [i, i + 1, i + 2].map((n) => n + 9) })); wall.strikes.forEach((q, i) => Object.assign(q, { weight: 9 + 3 * i, no: -1, half: '', soft: 0 })); } for (let i = 0; i < 900 && !s.done; i++) { s.ready[0] = 1; go(1); } assert(s.done && !s.other.done && s.phase === 'wall' && s.lamps === 5 && s.other.lamps === 10, 'one may be through before the other'); assert(seenBy(s, 1).lamps === 10 && seenBy(s, 1).theirs.lamps === 5, 'each sees its own');
    for (let i = 0; i < 900 && s.phase === 'wall'; i++) { s.ready[1] = 1; go(1); } assert(s.phase === 'run' && s.tide === 2 && !s.done, 'then it goes on'); assert(winner(s) === -1, 'even'); s.lamps++; assert(winner(s) === 0, 'more lamps');
}
{   // The sea remembers what stood: it comes against it, and two sets that change places hold again.
    const spots = [{ place: 0, ids: [6, 7, 8] }, { place: 3, ids: [15, 16, 17] }], quiet = () => 0.5; assert(makeWave(quiet, 1, 1, 0, spots).every((s) => !s.kept), 'nothing to remember at first'); const s = makeWave(quiet, 3, 1, 0, spots); assert(s[0].kept && s[0].no === 0 && s[1].kept && s[1].no === 1, 'against each its colour');
    const w = createWall(); w.spots = spots; sight(w, s); assert(!strengthOf(w, 0) && !strengthOf(w, 1), 'as they stand they withstand nothing'); const plan = planFor(w, [], { skill: 0.6, seat: 0 }); assert(build(w, 0, [], plan).ok && strengthOf(w, 0) && strengthOf(w, 1), 'changed about they do');
}
{   // Who takes a mate's place begins with nothing brought in, and the sum of all stays; who comes back finds theirs.
    const s = game.begin(5), none = [0, 0, 0, 0]; game.sit(s, 0); game.step(s, none, [[2, 3, 1, 0], 0, 0, 0]); game.step(s, none, [[1], 0, 0, 0]); s.night.players[0].bank = 7; s.night.players[1].bank = 30;
    game.sit(s, 1); assert(s.night.players[1].bank === 0 && s.night.players[3].bank === 30 && s.night.players[0].bank === 7, 'a mate\'s points went to a person'); s.night.players[1].bank = 12; game.leave(s, 1); game.sit(s, 1); assert(s.night.players[1].bank === 12, 'who came back lost what was theirs');
    s.night.over = 1; assert(game.result(s).bank === 49, 'the sum of all: ' + game.result(s).bank);
}
{   // Who is ready stays so while others make it better, and is asked again when less holds than before.
    const none = [0, 0, 0, 0], held = [KEYS.here, KEYS.here, 0, 0], s = game.begin(5), n = s.night; game.sit(s, 0); game.sit(s, 1); game.step(s, none, [[2, 2, 1, 0], 0, 0, 0]); game.step(s, none, [[1], 0, 0, 0]);
    const v = s.night, w = v.wall; v.phase = 'wall'; v.rest = 0; w.at = -1; w.spots = [{ place: 0, ids: [0, 1, 2] }]; w.foot = [9, 10, 11]; w.strikes = [6, 6, 30, 30, 30].map((weight) => ({ weight, no: -1, half: '', soft: 0 }));
    game.step(s, held, [[4, 1], 0, 0, 0]); assert(v.ready[0] === 1); game.step(s, held, [0, [3, ...spotsToBytes([{ place: 3, ids: [9, 10, 11] }])], 0, 0]); assert(w.spots.length === 2 && v.ready[0] === 1, 'ready went although more holds');
    game.step(s, held, [0, [3, ...spotsToBytes([{ place: 0, ids: [] }, { place: 4, ids: [0, 1, 2] }].slice(1))], 0, 0]); assert(w.spots.some((o) => o.place === 4), 'the set moved'); assert(v.ready[0] === 0, 'ready stayed although less holds');
    w.at = 1; w.shaken = null; w.landed = [0, 0, 0, 0]; w.spots = [{ place: 0, ids: [0, 1, 2] }, { place: 3, ids: [9, 10, 11] }]; game.step(s, held, [[4, 1], 0, 0, 0]); game.step(s, held, [0, [3, ...spotsToBytes([{ place: 6, ids: [0, 1, 2] }])], 0, 0]); assert(w.spots.some((o) => o.place === 6) && v.ready[0] === 1, 'what stands behind the wave may go on without asking again');
}
{   // The others may go on without somebody who has not stirred for long, and not before; whoever stirs is asked again.
    const none = [0, 0, 0, 0], here = [KEYS.here, KEYS.here, 0, 0], awake = [KEYS.here, KEYS.here | KEYS.power, 0, 0], s = game.begin(5); game.sit(s, 0); game.sit(s, 1); game.step(s, none, [[2, 2, 1, 0], 0, 0, 0]); game.step(s, none, [[1], 0, 0, 0]);
    const v = s.night, ask = (k) => game.step(s, k, [[8, 1], 0, 0, 0]), let_ = () => game.step(s, here, [[4, 1], 0, 0, 0]); v.phase = 'wall'; v.rest = 0; v.wall.at = -1; v.wall.strikes = Array.from({ length: 5 }, () => ({ weight: 1, no: -1, half: '', soft: 0 }));
    let_(); ask(here); assert(!s.calls[1].away && v.wall.at === -1, 'gone on without somebody who was only just there');
    for (let i = 0; i < STILL; i++) game.step(s, i % 600 ? here : awake, [0, 0, 0, 0]); ask(here); assert(!s.calls[1].away, 'gone on without somebody who stirs now and then');
    for (let i = 0; i < STILL; i++) game.step(s, here, [0, 0, 0, 0]); assert(v.wall.at === -1, 'went on by itself, without anybody asking'); ask(here); assert(s.calls[1].away && v.rest > 0, 'the wave did not come');
    while (v.rest) game.step(s, here, [0, 0, 0, 0]); const at = v.wall.at; let_(); assert(v.rest > 0 || v.wall.at > at, 'the next strike waited for them'); while (v.rest) game.step(s, here, [0, 0, 0, 0]);
    game.step(s, awake, [0, 0, 0, 0]); assert(!s.calls[1].away && !v.ready[1], 'back, but not asked'); const then = v.wall.at; let_(); game.step(s, here, [0, 0, 0, 0]); assert(v.wall.at === then && !v.rest, 'not waited for, though back');
}
{   // Asked, a mate goes for that very piece, small or large; at the wall it lays where it was asked to, or says that it cannot.
    const none = [0, 0, 0, 0]; let got = 0; for (let seed = 1; seed <= 6; seed++) {
        const s = game.begin(seed * 77); game.sit(s, 0); game.step(s, none, [[2, 2, 1, 0], 0, 0, 0]); game.step(s, none, [[1], 0, 0, 0]); const n = s.night; for (let i = 0; i < 60 * 25; i++) game.step(s, none, none);
        const o = n.items.filter((i) => !i.chest && !i.fake && i.num >= 6 && heightAt(groundOf(n.seed), i.x, i.y) > levelAt(1, n.f)).sort((a, b) => b.y - a.y)[0] ?? n.items.filter((i) => !i.fake).sort((a, b) => b.y - a.y)[0];
        game.step(s, none, [[9, Math.round(o.x / 1600 * 255), Math.round(o.y / 900 * 255)], 0, 0, 0]); assert(n.moments.some((m) => m.kind === 'yes' || m.kind === 'busy'), 'no answer on the sand'); const id = s.errands[1]?.id; for (let i = 0; i < 60 * 26 && n.phase === 'run' && s.errands[1]; i++) game.step(s, none, none); assert(!s.errands[1], 'an errand without end'); if (id && !n.items.some((i) => i.id === id)) got++;
    } assert(got >= 5, `fetched what it was asked for ${got} of 6 times`);
    const s = game.begin(5); game.sit(s, 0); game.step(s, none, [[2, 2, 1, 0], 0, 0, 0]); game.step(s, none, [[1], 0, 0, 0]); const n = s.night, w = n.wall; n.phase = 'wall'; n.rest = 0; w.at = -1; w.spots = []; w.foot = [0, 1, 2, 6, 7, 8]; w.strikes = Array.from({ length: 5 }, () => ({ weight: 20, no: -1, half: '', soft: 0 })); s.hush = [1, 0]; const at = (x) => game.step(s, none, [[9, Math.round(x / 1600 * 255), 110], 0, 0, 0]);
    at(188 + 2 * 304); assert(w.spots.length === 1 && w.spots[0].place === 6 && w.spots[0].ids.join() === '6,7,8', JSON.stringify(w.spots)); at(188); assert(w.spots.length === 1 && n.moments.at(-1).kind === 'cannot', 'nothing said, or laid what does not hold'); at(188 + 2 * 304); assert(n.moments.at(-1).kind === 'holds');
}
{   // A load the hauler throws over the wall is brought home, with the clamps of the posts it has lit; with fewer than three the posts stay lit.
    for (const count of [4, 2]) { const s = createNight({ seed: 3, seats: 1, here: [1] }), p = s.players[0]; p.role = 1; p.x = 800; p.y = WALL - 120; p.load = [0, 1, 2, 9].slice(0, count).map((id) => ({ id, kind: 0, num: 1 })); p.posts = [0, 1]; s.herons = []; s.seals = []; s.f = tideOf(1).ebb + 60; const had = s.wall.clamps; tick(s, [KEYS.here | KEYS.power]); assert(!p.load.length && s.wall.foot.length === count && s.wall.clamps - had === (count > 2 ? 2 : 0) && p.posts.length === (count > 2 ? 0 : 2), `thrown ${count}: ${s.wall.foot.length} home, ${s.wall.clamps - had} clamps, ${p.posts.length} posts`); }
}
{   // Alone, two stretches stay calm in the first tide and one in the second; with others none does.
    for (const [all, calm] of [[1, [2, 1, 0]], [3, [0, 0, 0]]]) for (let tide = 1; tide <= 3; tide++) { const s = game.begin(7); game.sit(s, 0); game.step(s, [0, 0, 0, 0], [[2, all, 1, 1], 0, 0, 0]); game.step(s, [0, 0, 0, 0], [[1], 0, 0, 0]); const n = s.night; for (let t = 1; t < tide; t++) { let g = 0; while (n.phase !== 'wall' && g++ < 12000) game.step(s, [0, 0, 0, 0], [0, 0, 0, 0]); n.wall.strikes.forEach((q) => { q.weight = 0; }); g = 0; while (n.phase === 'wall' && g++ < 9000) game.step(s, [0, 0, 0, 0], [n.ready[0] ? 0 : [4, 1], 0, 0, 0]); } const got = n.wall.strikes.filter((q) => !q.weight).length; assert(n.tide === tide && got === calm[tide - 1], `all ${all} tide ${n.tide}: ${got} calm`); }
}
{   // Who comes into a running night is one more: the mates stay, with what they brought in, and the wave is no heavier; only with no place free one of them goes.
    const none = [0, 0, 0, 0], s = game.begin(5); game.sit(s, 0); game.step(s, none, [[2, 3, 1, 1], 0, 0, 0]); game.step(s, none, [[1], 0, 0, 0]); for (let i = 0; i < 1500; i++) game.step(s, none, none); const n = s.night, brought = n.players[1].bank + n.players[2].bank; assert(brought > 0, 'mates bring something'); const got = n.players.map((p) => p.bank);
    const mates = () => n.players.filter((p) => p.here && p.mate).length; game.sit(s, 1); game.step(s, none, none); assert(mates() === 2 && n.players[1].bank === 0 && n.players[3].bank >= got[1], `mates ${mates()}, theirs ${n.players[3].bank}`);
    game.sit(s, 2); game.step(s, none, none); assert(mates() === 1 && s.late.join() === '0,1,2,0', `${mates()} ${s.late}`); game.leave(s, 1); game.step(s, none, none); assert(mates() === 1 || mates() === 2, 'after one has left'); game.sit(s, 1); game.step(s, none, none); assert(mates() === 1 && s.late[1] === 1);
    // The next tide asks what it would have asked without them.
    const alike = (late) => { const o = game.begin(9); game.sit(o, 0); game.step(o, none, [[2, 3, 1, 1], 0, 0, 0]); game.step(o, none, [[1], 0, 0, 0]); if (late) { game.sit(o, 1); game.sit(o, 2); } const m = o.night; let g = 0; while (m.phase !== 'wall' && g++ < 12000) game.step(o, none, none); m.rng = 77; m.wall.spots = []; m.wall.strikes.forEach((q) => { q.weight = 0; }); g = 0; while (m.phase === 'wall' && g++ < 9000) game.step(o, none, [0, 1, 2].map((i) => (o.people[i] && !m.ready[i] ? [4, 1] : 0)).concat(0)); return m.wall.strikes.map((q) => q.weight).join(); };
    assert(alike(0) === alike(1), `asks ${alike(1)} instead of ${alike(0)}`);
}
{   // Little came home: the surf brings pieces up to eight, once each.
    const none = [0, 0, 0, 0], s = game.begin(5); game.sit(s, 0); game.step(s, none, [[2, 1, 1, 1], 0, 0, 0]); game.step(s, none, [[1], 0, 0, 0]); const n = s.night; let g = 0; while (n.phase !== 'wall' && g++ < 12000) game.step(s, none, none); assert(n.wall.surf === 8 && n.wall.foot.length === 8 && new Set(n.wall.foot).size === 8, `surf ${n.wall.surf}, ${n.wall.foot}`);
}
{   // What falls costs a lamp, and two when not even half of what it needed stood; and whoever's pieces it hung on is named.
    assert(costOf(10, 10) === 0 && costOf(9, 10) === 1 && costOf(5, 10) === 1 && costOf(4, 10) === 2 && costOf(0, 0) === 0, 'cost');
    const s = createNight({ seed: 5, seats: 2, here: [1, 1] }), w = s.wall; w.at = 0; w.spots = [{ place: 0, ids: [9, 10, 11] }, { place: 1, ids: [2, 11 + 36, 20] }]; w.by = { 9: 0, 10: 0, 11: 0, 2: 1 }; w.strikes[0] = { weight: 11, no: -1, half: '', soft: 0 }; w.masons = { 1: 1 }; const w2 = structuredClone(w); strike(w2); assert(w2.thanks[0].by.join() === '0,1', `built: ${w2.thanks[0].by}`); w.masons = {}; strike(w); assert(w.thanks[0].by.join() === '0', `thanks ${JSON.stringify(w.thanks[0])}`);
}
{   // Between two strikes one's own landing can be taken back until the next strike, by nobody else, and leaves the wall as it was.
    const none = [0, 0, 0, 0], id = (c, n) => c * 9 + n - 1, s = game.begin(5); game.sit(s, 0); game.sit(s, 1); game.step(s, none, [[2, 2, 1, 1], 0, 0, 0]); game.step(s, none, [[1], 0, 0, 0]);
    const n = s.night, w = n.wall; n.phase = 'wall'; n.rest = 0; w.at = 1; w.landed = [0, 0, 0, 0]; w.spots = []; w.foot = [id(1, 3), id(1, 4), id(1, 5)]; w.strikes.forEach((q) => { q.weight = 5; q.no = -1; q.half = ''; q.soft = 0; });
    const before = JSON.stringify([w.spots, w.foot, w.clamps]), laid = n.players[0].laid; game.step(s, none, [[3, ...spotsToBytes([{ place: 3, ids: [id(1, 3), id(1, 4), id(1, 5)] }])], 0, 0, 0]); assert(w.landed[0] && w.spots.length === 1, 'not laid');
    game.step(s, none, [0, [11], 0, 0]); assert(w.spots.length === 1, 'taken back by somebody else'); game.step(s, none, [[11], 0, 0, 0]); assert(!w.landed[0] && JSON.stringify([w.spots, w.foot, w.clamps]) === before && n.players[0].laid === laid, 'not as before');
    game.step(s, none, [[11], 0, 0, 0]); assert(JSON.stringify([w.spots, w.foot, w.clamps]) === before, 'taken back twice');
}
{   // Between two tides something special is offered, each kind at most once a night, and only comes when somebody went for it; after the bet everybody is asked again.
    const none = [0, 0, 0, 0], kinds = new Set(); for (let seed = 1; seed <= 25; seed++) {
        const s = game.begin(seed); game.sit(s, 0); game.sit(s, 1); game.step(s, none, [[2, 2, 1, 1], 0, 0, 0]); game.step(s, none, [[1], 0, 0, 0]); const n = s.night, seen = [], w = () => n.wall;
        for (let tide = 1; tide <= 6; tide++) {
            let g = 0; while (n.phase !== 'wall' && g++ < 60 * 200) game.step(s, none, none); w().strikes.forEach((q) => { q.weight = 0; q.soft = 1; }); g = 0; while ((w().at < 5 || n.rest) && g++ < 6000) game.step(s, none, [n.ready[0] ? 0 : [4, 1], n.ready[1] ? 0 : [4, 1], 0, 0]);
            assert((n.offer >= 0) === (tide < 6), `offer ${n.offer} after tide ${tide}`); if (n.offer >= 0) { assert(!seen.includes(n.offer), 'the same twice'); seen.push(n.offer); }
            const go = tide % 2 && n.offer >= 0, offer = n.offer; if (go) { game.step(s, none, [[4, 1], 0, 0, 0]); game.step(s, none, [0, [10, 1], 0, 0]); assert(n.taken && !n.ready[0] && n.taker === 1, 'not asked again'); } game.step(s, none, [[4, 1], [4, 1], 0, 0]); game.step(s, none, none);
            assert(n.phase === 'run' && n.event === (go ? offer : -1), `came ${n.event}, wanted ${go ? offer : -1}`); if (go) { kinds.add(offer); const chests = n.items.filter((i) => i.chest).length; if (offer === 4) assert(!n.herons.length && !n.seals.length && !n.items.some((i) => i.fake), 'the hush is not quiet'); if (offer === 0) assert(n.wreck && chests >= 3, `wreck with ${chests}`); if (offer === 2) assert(!n.herons.length && n.seals.length >= 4); const ids = [...n.items.flatMap((i) => (i.chest ? i.holds : i.fake ? [] : [i.id])), ...n.wall.foot, ...n.wall.spots.flatMap((o) => o.ids), ...(n.grey?.holds ?? [])]; assert(new Set(ids).size === ids.length, 'a piece twice'); }
            for (const p of n.players) p.load = [];
        }
        if (seed > 5 && kinds.size === 5) break;
    } assert(kinds.size === 5, `only ${[...kinds]}`);
}
{   // A calm sea takes half as long again over a tide.
    const last = (sea) => { const s = createNight({ seed: 3, seats: 1, here: [1], sea }); s.stay = 1e6; let n = 0; while (s.phase === 'run' && n++ < 60 * 200) tick(s, [KEYS.here]); return n; }, long = last(0) / last(1); assert(long > 1.45 && long < 1.55, `a calm tide: ${long.toFixed(2)} times as long`);
}
{   // Mates at the wall answer: nothing while somebody has a piece in hand, one landing for one, and what a person laid stays.
    const s = game.begin(5); game.sit(s, 0); game.step(s, [0, 0, 0, 0], [[2, 3, 2, 0], 0, 0, 0]); game.step(s, [0, 0, 0, 0], [[1], 0, 0, 0]); let g = 0; while (s.night.phase !== 'wall' && g++ < 60 * 200) game.step(s, [0, 0, 0, 0], [0, 0, 0, 0]);
    const w = s.night.wall, on = (hand, frames) => { for (let i = 0; i < frames; i++) game.step(s, [hand, 0, 0, 0], [0, 0, 0, 0]); }; w.foot = [0, 1, 2, 3, 4, 9, 10, 11, 12, 18, 19, 20, 21, 27, 28, 29]; on(16, 60 * 30); assert(w.spots.length === 0, 'nobody lays while a piece is in hand'); on(0, 200); assert(w.spots.length === 1, 'then one begins'); on(0, 60 * 8); assert(w.spots.length === 1, 'and waits');
    const free = setsOf(w.foot)[0], place = [14, 13].find((p) => !w.spots.some((o) => o.place === p)); game.step(s, [0, 0, 0, 0], [[3, ...spotsToBytes([{ place, ids: free }])], 0, 0, 0]); assert(w.spots.some((o) => o.place === place), 'a person lays');
    on(0, 60 * 60); assert(free.every((id) => w.spots.find((o) => o.place === place)?.ids.includes(id)), 'what a person laid stays'); game.step(s, [0, 0, 0, 0], [[4, 1], 0, 0, 0]); g = 0; while (w.at < 0 && g++ < 3000) on(0, 1); assert(w.at === 1, 'and once ready is said, the wave comes');
    // Told to leave the wall to the people they lay nothing; what is said of the grey one before the last wave is what comes.
    const t = game.begin(6); game.sit(t, 0); game.step(t, [0, 0, 0, 0], [[2, 3, 2, 0], 0, 0, 0]); game.step(t, [0, 0, 0, 0], [[1], 0, 0, 0]); g = 0; while (t.night.phase !== 'wall' && g++ < 60 * 200) game.step(t, [0, 0, 0, 0], [0, 0, 0, 0]);
    game.step(t, [0, 0, 0, 0], [[7, 1], 0, 0, 0]); t.night.wall.foot = [0, 1, 2, 3, 9, 10, 11]; for (let i = 0; i < 60 * 30; i++) game.step(t, [0, 0, 0, 0], [0, 0, 0, 0]); assert(t.night.wall.spots.length === 0, 'told to leave it, mates lay nothing');
    t.night.tide = 7; t.night.wall.foot = []; t.night.wall.strikes = t.night.wall.strikes.map((o) => ({ ...o, weight: 0 })); game.step(t, [0, 0, 0, 0], [[6, 2], 0, 0, 0]); const said = stormAhead(t.night).join(); g = 0; while (!t.night.wall.storm && g++ < 4000) game.step(t, [0, 0, 0, 0], [[4, 1], 0, 0, 0]); assert(t.night.wall.storm === 1 && t.night.wall.blows.join() === said, `the grey one comes as was said: ${said}, ${t.night.wall.blows}`);
}
console.log('low water: rules hold');
{   // The sea answers: a step for every tide in a row in which all held, and none after one that broke through. The calm sea begins with it at the fourth tide, and eases after a stretch broke.
    const steps = (sea, broken) => { const s = createNight({ seed: 5, seats: 1, here: [1], sea }), seen = []; let n = 0, tide = 0; while (s.tide < 7 && !s.over && n++ < 60 * 2400) { if (s.tide !== tide) { tide = s.tide; seen.push(s.swell); } if (s.phase === 'wall') { s.wall.strikes.forEach((q, i) => { q.weight = s.tide === broken && !i ? 999 : 0; }); s.ready[0] = 1; } tick(s, [H]); } return [...seen, s.swell].join(''); };
    const strong = steps(1, 4), calm = steps(0, 9); assert(strong.startsWith('012301'), strong); assert(calm.startsWith('000123'), calm); const eased = steps(0, 2); assert(eased.startsWith('00-101'), `the calm sea eases where something broke, and comes back: ${eased}`);
}
{   // When all people are home and say that they have had enough, the tide ends once the mates are home too; one who is still out keeps it going.
    const s = createNight({ seed: 5, seats: 2, here: [1, 1], sea: 1 }), until = (keys, most) => { let n = 0; while (s.phase === 'run' && n < most) { tick(s, keys); n++; } return n; }, t = tideOf(1);
    until([H, H], t.ebb + 10); assert(s.phase === 'run'); assert(until([H | KEYS.act, H], 200) === 200, 'one alone does not end it for the other'); assert(until([H, H | KEYS.act], 200) < 40 && s.phase === 'wall', 'both do, one after the other');
}
{   // A set moved on from where it held asks everybody again, though as many stretches hold as before; and whoever says yes in that moment is not taken at their word.
    const s = game.begin(5); game.sit(s, 0); game.sit(s, 1); const none = [KEYS.here, KEYS.here, 0, 0]; game.step(s, none, [[2, 2, 1, 1], 0, 0, 0]); game.step(s, none, [[1], 0, 0, 0]); let g = 0; while (s.night.phase !== 'wall' && g++ < 60 * 300) game.step(s, none, [0, 0, 0, 0]);
    const n = s.night, w = n.wall; w.spots = [{ place: 0, ids: [0, 1, 2] }]; w.foot = []; w.strikes.forEach((q, i) => Object.assign(q, { weight: i < 2 ? 5 : 99, no: -1, half: '' })); game.step(s, none, [[4, 1], 0, 0, 0]); assert(n.ready[0] === 1, 'said');
    game.step(s, none, [0, [3, ...spotsToBytes([{ place: 3, ids: [0, 1, 2] }])], 0, 0]); assert(w.spots[0].place === 3 && !n.ready[0], 'asked again'); game.step(s, none, [[4, 1], 0, 0, 0]); assert(!n.ready[0] && w.at < 0, 'not in that moment');
    for (let i = 0; i < 70; i++) game.step(s, none, [0, 0, 0, 0]); game.step(s, none, [[4, 1], 0, 0, 0]); assert(n.ready[0] === 1, 'but then');
}
{   // The first calm tide waits at its lowest until everybody has taken a first piece, but not for ever.
    const run = (got) => { const s = createNight({ seed: 5, seats: 2, here: [1, 1], sea: 0 }); let n = 0; while (s.phase === 'run' && n < 60 * 400) { if (got) for (const p of s.players) p.got = 1; tick(s, [H, H]); n++; } return n; }; const quick = run(1), slow = run(0); assert(slow - quick === 90 * 60, `${quick} ${slow}`);
}
{   // Where two people share a wall the mates lay nothing until both have said that the wave may come, then what would fall; beside one person they begin when it is quiet.
    for (const people of [1, 2]) {
        const s = game.begin(5), none = [0, 0, 0, 0]; for (let i = 0; i < people; i++) game.sit(s, i); game.step(s, none, [[2, 3, 1, 0], 0, 0, 0]); game.step(s, none, [[1], 0, 0, 0]);
        const n = s.night, w = n.wall; n.phase = 'wall'; n.rest = 0; w.at = -1; w.spots = []; w.foot = [0, 1, 2, 6, 7, 8]; w.strikes = Array.from({ length: 5 }, () => ({ weight: 5, no: -1, half: '', soft: 0 }));
        for (let i = 0; i < 60 * 60; i++) game.step(s, none, none); assert(!!w.spots.length === (people === 1), `${people} people, a quiet minute: ${w.spots.length} sets`);
        if (people > 1) { game.step(s, none, [[4, 1], [4, 1], 0, 0]); for (let i = 0; i < 60 && !w.spots.length; i++) game.step(s, none, none); assert(w.spots.length, 'both ready: the mates see to it'); }
    }
}
{   // A clamp goes along with its set: moved, or changed with another; taken apart it comes back to hand.
    const s = game.begin(5), none = [0, 0, 0, 0]; game.sit(s, 0); game.step(s, none, [[2, 2, 1, 0], 0, 0, 0]); game.step(s, none, [[1], 0, 0, 0]); const w = s.night.wall; w.at = -1; w.foot = [39, 40]; w.clamps = 1; w.clamped = [];
    w.spots = [{ place: 0, ids: [0, 1, 2] }, { place: 4, ids: [36, 37, 38] }]; w.strikes = Array.from({ length: 5 }, () => ({ weight: 5, no: -1, half: '', soft: 0 })); assert(clampOn(w, 0) && w.clamps === 0, 'clamped');
    assert(build(w, 0, [], [{ place: 0, ids: [36, 37, 38] }, { place: 4, ids: [0, 1, 2] }]).ok && w.clamped.join() === '4' && w.clamps === 0, `two sets change places: the clamp is at ${w.clamped}`);
    assert(build(w, 0, [], [{ place: 7, ids: [0, 1, 2] }]).ok && w.clamped.join() === '7', `moved: the clamp is at ${w.clamped}`);
}
