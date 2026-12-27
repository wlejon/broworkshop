// The rules of Ghost Supper, and the page by its real controls.
//   bro-headless --no-gpu --grant declared games/ghost-supper games/ghost-supper/tests/test_supper.js [-- <folder for pictures>]
import { COLS, PLOTS, STALLS, GUESTS, CHARMS, BROTH, GRILL, SWEET, TEA, worth, PICKY, VEILED, ABBOT, JUDGE } from '/app/stalls.js';
import { open, walk, wants, throwBun, behind, reckon, rehearse, hunger } from '/app/street.js';
import { lineUp, createState, tick, order, sit, leave, OPS, DAY, NIGHT, CHARM, OVER, ON_STREET, BENCH, LANTERNS, lies, owned, placed, copies, interest, income, present, people, marks, PLACE, whyNot, crowded, strokes, most, queueOf } from '/app/rules.js';
import { game, ONE, TWO, ALLIES, WITHOUT, ANSWER } from '/app/game.js';
import { NO } from '/lib/together/again.js';

const last = bro.app.argv.at(-1) || '', folder = last.startsWith('/') && !last.endsWith('.js') ? last : '';
const shot = (name) => { if (folder) { advanceTime(17); flush(); screenshot(`${folder}/supper-${name}.png`); } };
let checks = 0; const ok = (is, what) => { checks++; if (!is) throw new Error('not so: ' + what); }, same = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), `${what}: ${JSON.stringify(a)} is not ${JSON.stringify(b)}`);
const K = Object.fromEntries(STALLS.map((k, i) => [k.id, i])), on = (id, col, side = 0, level = 1, owner = 0) => ({ kind: K[id], level, grown: 0, owner, col, side });
const street = (stalls, queue, parts = 1) => { const st = { k: 0, parts, lanterns: LANTERNS, stalls, queue, guests: [], points: 0 }; open(st, 1, () => []); return st; }, run = (st, until = () => false) => { const said = []; for (let i = 0; i < 9000 && walk(st, (e) => said.push(e)) && !until(st); i++); return said; };

{   // What neighbours do.
    const two = [on('ladle', 0), on('kettle', 1), on('cup', 0, 1)], w = worth(two, two[0]);
    same([w.row, w.helped > 0, w.table], [1, true, false], 'one of its taste beside it, and tea across the street'); ok(w.food > STALLS[K.ladle].food && w.every < STALLS[K.ladle].every, 'more, and faster');
    const four = [on('ladle', 0), on('skewer', 1), on('bun', 0, 1), on('cup', 1, 1)]; ok(four.every((o) => worth(four, o).table), 'four tastes on two columns are a full table'); ok(!worth(four.slice(1), four[1]).table, 'three are none');
}
{   // A night: guests are filled and go home, or arrive hungry.
    const none = street([], [{ kind: 0, craves: BROTH, at: 1 }, { kind: 2, craves: BROTH, at: 1 }]); const said = run(none); same([none.lanterns, none.hungry, said.filter((e) => e.what === 'hungry').length], [LANTERNS - 3, 2, 2], 'hungry ones blow out lanterns, a glutton two');
    const fed = street([on('ladle', 1, 0, 3), on('ladle', 2, 0, 3)], [{ kind: 0, craves: BROTH, at: 1 }]); run(fed); same([fed.lanterns, fed.full], [LANTERNS, 1], 'one that is fed goes home');
    const picky = (id) => { const st = street([on(id, 1, 0, 3)], [{ kind: PICKY, craves: BROTH, at: 1 }]); run(st); return st.full; }; same([picky('ladle'), picky('skewer')], [1, 0], 'a picky one eats what it craves and nothing else');
    const veiled = street([on('smoker', 1, 0, 1)], [{ kind: VEILED, craves: GRILL, at: 1 }]); let far = 0; run(veiled, (st) => { const q = st.guests[0]; if (q && q.fed && !far) far = Math.abs(q.x - 1); return false; }); ok(far > 0 && far <= GUESTS[VEILED].shy + 0.05, 'a veiled one takes only what is before it: ' + far);
    const hush = street([on('ladle', 1)], [{ kind: ABBOT, craves: GRILL, at: 1 }]); let still = false; run(hush, (st) => { if (st.stalls[0].hush > st.t) still = true; return still; }); ok(still, 'stalls fall silent before the Abbot');
    const buns = street([], [{ kind: 1, craves: BROTH, at: 1 }]); for (let i = 0; i < 30; i++) walk(buns, () => {}); const id = buns.guests[0].id; ok(throwBun(buns, id, 5, () => {}) && buns.guests[0].fed === 5, 'a bun fills'); ok(!throwBun(buns, 99, 5, () => {}), 'and only who is there'); throwBun(buns, id, 500, () => {}); ok(buns.guests[0].home && wants(buns.guests[0]) === 0, 'and may be enough');
}
{   // From both ends: each goes the other way, is stopped by a dream towards where it came from; the Judge comes back.
    const both = street([], [{ kind: 0, craves: BROTH, at: 1 }, { kind: 0, craves: BROTH, at: 1, from: 1 }], 2), ways = []; run(both, (st) => { if (st.t === 200) ways.push(...st.guests.map((q) => q.x)); }); ok(ways[0] < 3.5 && Math.abs(ways[0] + ways[1] - 7) < 0.2, 'they mirror each other: ' + ways); same(both.lanterns, LANTERNS - 2, 'and both ends have lanterns');
    const dream = street([on('moon', 2)], [{ kind: 2, craves: TEA, at: 1, from: 1 }]); let was = 9, back = false; run(dream, (st) => { const q = st.guests[0]; if (q && !q.gone) { if (q.x > was + 0.5) back = true; was = q.x; } return back; }); ok(back, 'dreaming takes one back to the right');
    const judge = street([], [{ kind: JUDGE, craves: TEA, at: 1 }]), told = run(judge); same([told.filter((e) => e.what === 'turns').length, told.at(-1).what, told.at(-1).right, judge.lanterns], [1, 'hungry', false, LANTERNS - GUESTS[JUDGE].out], 'there and back, and only then lanterns go out');
    const cakes = on('fortune', 1, 0, 3), good = street([cakes], [...Array(6)].map((_, k) => ({ kind: 1, craves: SWEET, at: 1 + 60 * k }))); run(good); ok(good.full > 2 && Math.abs(cakes.grown - 0.24) < 1e-9, `once a night: ${good.full} ${cakes.grown}`); for (let n = 0; n < 9; n++) { good.queue = [{ kind: 1, craves: SWEET, at: 1 }]; good.guests = []; good.closed = false; open(good, 1, () => []); run(good); } same(cakes.grown, 1, 'and no better than twice');
    const s = createState(3, [{ name: 'Ann' }, { name: 'Ben' }]); for (const n of [2, 6, 12]) { const g = createState(n * 7, [{ name: 'Ann' }, { name: 'Ben' }]); ok(Math.abs(g.tonight.length - 2 * g.tonight.filter((q) => q.from).length) < 3, 'as many from each end'); } order(s, s.players[1], [OPS.DONE]); order(s, s.players[0], [OPS.GONG]); same(s.events.at(-1).woke, [1], 'who was ready is told why not any more'); same(lineUp(s, s.streets[0]).length, s.tonight.length + 3, 'the gong\'s guests are seen by day');
}
{   // The market: three alike, places, selling, holding, ordering, a present.
    const s = createState(5, [{ name: 'Ann' }, { name: 'Ben' }]), [p, q] = s.players; p.coins = 50; p.offers = [K.ladle, K.ladle, K.ladle, K.skewer, K.moon];
    order(s, p, [OPS.BUY, 0]); order(s, p, [OPS.BUY, 0]); same([p.coins, owned(s, p).length], [49, 1], 'an offer is bought once'); order(s, p, [OPS.MOVE, 0, ON_STREET]); same([lies(s, p, ON_STREET).kind, p.bench[0]], [K.ladle, null], 'and placed');
    order(s, p, [OPS.BUY, 1]); order(s, p, [OPS.BUY, 2]); same([owned(s, p).length, lies(s, p, ON_STREET).level], [1, 2], 'three alike become the next, where one stands on the street');
    order(s, p, [OPS.BUY, 3]); order(s, p, [OPS.MOVE, 0, ON_STREET]); same([lies(s, p, ON_STREET).kind, p.bench[0].level], [K.skewer, 2], 'two change over'); order(s, p, [OPS.SELL, 0]); same([p.bench[0], p.coins], [null, 49], 'sold for what it cost');
    p.bench = Array(BENCH).fill(null).map((_, i) => ({ kind: [K.kettle, K.syrup, K.cup, K.infuser, K.bun, K.griddle][i], level: 1, grown: 0 })); for (let i = 0; i < 4; i++) order(s, p, [OPS.MOVE, i, ON_STREET + 1 + i]); same(placed(s, p).length, p.places, 'no more stand out than there are places'); order(s, p, [OPS.PLACE]); same([p.places, p.coins], [4, 49 - PLACE[3]], 'one more is bought');
    p.bench = Array(BENCH).fill(null).map((_, i) => ({ kind: [K.kettle, K.kettle, K.cup, K.infuser, K.bun, K.griddle][i], level: 1, grown: 0 })); for (const o of [...placed(s, p)]) s.streets[0].stalls.splice(s.streets[0].stalls.indexOf(o), 1); p.offers = [K.kettle, K.moon, -1, -1, -1]; ok(whyNot(s, p, K.moon) && !whyNot(s, p, K.kettle), 'a full bench takes only what makes three'); order(s, p, [OPS.BUY, 0]); ok(p.bench.some((o) => o && o.kind === K.kettle && o.level === 2), 'and does');
    order(s, p, [OPS.GIVE, 1, 2]); same([p.bench[2], q.bench[0].kind], [null, K.cup], 'a present lies on their bench'); const had = p.bench[3]; order(s, p, [OPS.GIVE, 1, 3]); same(p.bench[3], had, 'one a day');
    order(s, p, [OPS.ORDER, K.bun]); order(s, p, [OPS.ORDER, K.moon]); same(p.order, K.bun, 'one orders what one has one of'); const offers = [...q.offers]; order(s, q, [OPS.HOLD]);
    p.coins = 34; same(interest(p), 3, 'each ten bears one'); const c = income({ ...s, night: 2 }, p); s.streets[0].queue = []; s.tonight = []; order(s, p, [OPS.DONE]); order(s, q, [OPS.DONE]); for (let i = 0; i < 90 && s.night < 2; i++) tick(s);
    same([s.night, p.coins, p.offers.includes(K.bun), q.offers], [2, 34 + c.base + c.saved + 1, true, offers], 'the next day: income, a good name, what was ordered, what was kept');
}
{   // Together: a guest whom two have fed pays both; the gong; nobody waits for who is away.
    const s = createState(5, [{ name: 'Ann' }, { name: 'Ben' }]), [p, q] = s.players; s.streets[0].stalls = [on('ladle', 0, 0, 3), { ...on('ladle', 4, 0, 3, 1) }]; s.tonight = [{ kind: 0, craves: GRILL }]; const coins = [p.coins, q.coins];
    order(s, q, [OPS.DONE]); order(s, p, [OPS.GONG]); same(q.done, false, 'who rings the gong asks the others again'); order(s, p, [OPS.GONG, 1]); same(p.gong, 0, 'and may take it back'); order(s, p, [OPS.DONE]); order(s, q, [OPS.DONE]); while (s.phase !== NIGHT) tick(s); s.streets[0].stalls.forEach((o) => { o.food = 11.5; }); for (let i = 0; i < 5000 && s.phase === NIGHT; i++) tick(s);
    ok(p.shared === 0 && s.night === 2, 'the day after'); ok(s.streets[0].last.full === 1, 'it went home full'); same([p.coins - coins[0], q.coins - coins[1]], [6 + 1 + 1, 6 + 1 + 1], 'and paid both');
}
{   // A present that is given back the same day was none.
    const s = createState(9, [{ name: 'Ann' }, { name: 'Ben' }]), [p, q] = s.players; p.bench[0] = { kind: K.cup, level: 2, grown: 0 }; p.bench[1] = { kind: K.bun, level: 1, grown: 0 }; order(s, p, [OPS.GIVE, 1, 0]); same([p.gave, q.bench[0]?.level], [1, 2], 'given'); order(s, p, [OPS.GIVE, 1, 1]); ok(p.bench[1], 'one a day');
    order(s, q, [OPS.GIVE, 0, 0]); same([p.gave, q.gave, p.bench[0]?.level, p.did.gave, q.did.gave], [0, undefined, 2, 0, 0], 'and given back'); order(s, p, [OPS.GIVE, 1, 1]); same(q.bench[0]?.kind, K.bun, 'so another may be given');
}
{   // The gong is struck several times, for hungrier guests each time, and every stroke is a bet by itself.
    const s = createState(8, [{ name: 'Ann' }, { name: 'Ben' }]), [p, q] = s.players, [st] = s.streets; for (let k = 0; k < 4; k++) order(s, p, [OPS.GONG]); order(s, q, [OPS.GONG, 0, 4]); same(q.gong, 0, 'of two who strike at once only one does'); order(s, q, [OPS.GONG, 0, 5]); order(s, q, [OPS.GONG]); same([p.gong, q.gong, strokes(s, 0), most(s, 0)], [4, 1, 5, 5], 'five strokes with two, and no more');
    const line = lineUp(s, st).filter((g) => g.party); same([line.length, line.map((g) => g.party).join(''), line[0].more < line[11].more, line.every((g) => g.craves < 0), lineUp(s, st, true).every((g) => g.craves >= 0)], [15, '111222333444555', true, true, true], 'three guests each, and nobody knows what they crave until the street opens');
    for (const o of [p, q]) o.done = true; while (s.phase !== NIGHT) tick(s); const had = p.coins, seen = []; st.queue = st.queue.filter((g) => g.party === 1 || g.party === 2); st.stalls = [];
    for (let i = 0; i < 9000 && s.phase === NIGHT; i++) { for (const g of st.guests) if (g.party === 1) { g.fed = g.need - 1; throwBun(st, g.id, 9, (e) => { if (e.party) seen.push(e.party); if (e.what === 'full') st.fine[e.party - 1]++; }); } tick(s); } same([st.won, st.gongs, seen.length], [1, 5, 3], 'one of them paid'); ok(p.coins - had >= 2, 'and it is paid');
}
{   // A present that makes three needs no room; the Judge turns round half as full, and does not go home before.
    const s = createState(9, [{ name: 'Ann' }, { name: 'Ben' }]), [p, q] = s.players; p.bench = [{ kind: 2, level: 1 }, null, null, null, null, null]; q.bench = [2, 2, 0, 1, 3, 4].map((kind) => ({ kind, level: 1 })); order(s, p, [OPS.GIVE, 1, 0]); same([p.bench[0], q.bench.map((o) => o && [o.kind, o.level].join('')).join()], [null, ',22,01,11,31,41'], 'three alike free two places');
    p.bench[0] = { kind: 5, level: 1 }; q.bench[0] = { kind: 6, level: 1 }; p.gave = 0; order(s, p, [OPS.GIVE, 1, 0]); ok(p.bench[0], 'another one has no room');
    const way = street([], [{ kind: JUDGE, craves: TEA, at: 1 }]); let most = 0, turned = 0; run(way, (st) => { const [g] = st.guests; if (g && g.turns) { throwBun(st, g.id, 1e6, () => {}); most = g.fed / g.most; } else if (g && !turned) turned = g.fed / g.most; }); same([most, turned, way.lanterns], [1, 0.5, LANTERNS - GUESTS[JUDGE].out], 'full there, and half full again');
}
{   // A bun calls the stalls to whom it hits; and what a great guest would find is known days before.
    const two = street([on('ladle', 1, 0, 3)], [{ kind: 2, craves: SWEET, at: 1 }, { kind: 2, craves: SWEET, at: 40 }]); for (let i = 0; i < 170; i++) walk(two, () => {}); const [a, b] = two.guests, was = [a.fed, b.fed]; throwBun(two, b.id, 1, () => {}); for (let i = 0; i < 100; i++) walk(two, () => {}); ok(b.fed - was[1] > 5 && a.fed === was[0], `the stall serves the one behind first: ${JSON.stringify([was, a.fed, b.fed])}`);
    const alone = (...a) => { const [t, night, ...more_] = a; return reckon(behind(t, night, [], ...more_)); }, none = alone(two, 5, 5, 0, () => []), more = (two.stalls.push(on('griddle', 2, 0, 3)), alone(two, 5, 5, 0, () => [])); ok(none > 0 && more > none && two.guests.length === 2, `more stalls fill more: ${none} ${more}`);
    // (Moon tea sets a great guest back, over and over: the reckoning must come to an end.)
    for (let k = 0; k < 4; k++) two.stalls.push(on('moon', k, 1, 3)); const three = alone(two, 5, 7, 3, () => []); ok(three >= more && three < 4, `with moon tea too: ${three}`);
}
{   // Half way to every great guest comes a crowd, and if none of it stays hungry a lantern is lit again.
    const s = createState(8, [{ name: 'Ann' }]), [st] = s.streets, night = () => { s.players[0].done = true; const n = s.night; for (let i = 0; i < 9000 && s.night === n && s.phase !== OVER; i++) tick(s); }, counts = []; same([1, 2, 3, 4, 5, 8, 13, 15].filter(crowded), [3, 8, 13], 'the crowded nights');
    while (s.night < 3) { st.stalls = [on('griddle', 1, 0, 3), on('ladle', 2, 0, 3)].map((o) => ({ ...o, grown: 9 })); counts.push(s.tonight.length); night(); }
    ok(s.tonight.length > counts[1] * 1.4, `more than on other nights: ${counts} ${s.tonight.length}`); st.lanterns = 5; st.stalls = [on('ladle', 0, 0, 3), on('ladle', 1, 0, 3), on('ladle', 2, 0, 3)].map((o) => ({ ...o, grown: 20 })); s.tonight.forEach((g) => { g.kind = 0; }); night(); same([s.night, st.lanterns, st.last.hungry], [4, 6, 0], 'and a lantern for all of them');
}
{   // Whole festivals with random hands, people coming and going: nothing breaks, nothing is made from nothing.
    let seed = 77; const r = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
    for (let g = 0; g < 14; g++) {
        const table = game.begin(100 + g), none = [null, null, null, null], mode = g % 4; game.sit(table, 0, 'Ann', null); game.step(table, none, [[OPS.RUN, r(4), 60, mode], null, null, null]);
        for (let i = 0; i < 14000; i++) {
            const say = [0, 1, 2, 3].map((k) => (table.s.players[k].on && !table.s.players[k].computer && r(table.s.phase === DAY ? 3 : 40) === 0 ? [r(14), r(20), r(20)].map((n, j) => (j ? n : n === OPS.RUN ? OPS.DONE : n)) : null));
            if (r(900) === 0) { const k = r(4), p = table.s.players[k]; if (p.on && !p.computer) { if (people(table.s).length > 1) game.leave(table, k); } else game.sit(table, k, 'BCDE'[k], null); }
            game.step(table, none, say); const s = table.s;
            for (const st of s.streets) { ok(st.lanterns >= 0 && st.lanterns <= LANTERNS, 'lanterns'); const spots = st.stalls.map((o) => o.col * 2 + o.side); ok(new Set(spots).size === spots.length, `two stalls on one plot: ${g} ${i}`); ok(st.stalls.every((o) => s.players[o.owner].on && s.players[o.owner].street === st.k && o.level >= 1 && o.level <= 3 && o.col >= 0 && o.col < st.parts * COLS + (s.phase === NIGHT ? COLS * 4 : 0)), 'every stall is somebody\'s, and on the street'); }
            for (const p of present(s)) ok(p.coins >= 0 && placed(s, p).length <= p.places && p.places <= PLOTS && p.bench.length === BENCH && p.buns >= 0, `a player's things: ${JSON.stringify([p.coins, p.places, placed(s, p).length])}`);
        }
        ok(table.s.night > 1 || table.s.phase === OVER, 'and it goes on');
    }
}
{   // Sides, and a game's end.
    const none = [null, null, null, null], t = game.begin(4); game.sit(t, 0, 'Ann', null); game.sit(t, 1, 'Ben', null); game.step(t, none, [[OPS.RUN, 0, 60, ONE], null, null, null]); game.step(t, none, [null, [OPS.RUN, 0, 60, ONE], null, null]);
    same([t.s.streets.length, t.s.players[0].street, t.s.players[1].street], [2, 0, 1], 'one against one'); t.s.streets[1].strangers = [{ kind: 0, craves: 1 }];
    for (const p of t.s.players) p.done = p.on; for (let i = 0; i < 9000 && t.s.night < 2; i++) game.step(t, none, none); const left = t.s.streets[0].last.left.length; ok(left > 0 && t.s.streets[1].extra.length === Math.min(6, left), 'whoever went hungry comes to the other street');
    t.s.night = 15; t.s.streets[0].points = 90; for (const p of t.s.players) p.done = p.on; for (let i = 0; i < 9000 && t.s.phase !== OVER; i++) game.step(t, none, none); same([t.s.phase, t.s.first, t.s.players[0].book.duels.won, t.s.players[1].book.duels.won], [OVER, 0, 1, 0], 'who has more points wins');
    const u = game.begin(6); game.sit(u, 0, 'Ann', null); game.step(u, none, [[OPS.RUN, 1, 60, 0], null, null, null]); u.s.streets[0].lanterns = 1; u.s.streets[0].stalls = []; for (const p of u.s.players) p.done = p.on; for (let i = 0; i < 9000 && u.s.phase === DAY; i++) game.step(u, none, none); u.s.streets[0].stalls = []; for (let i = 0; i < 9000 && u.s.phase !== OVER; i++) game.step(u, none, none);
    same([u.s.won, marks(u.s.streets[0], u.s.won)], [false, 0], 'with the last lantern it is over'); game.step(u, none, [[OPS.RUN, 2, 60, 0], null, null, null]); same([u.s.runs, present(u.s).length], [2, 3], 'and begins again');
}
{   // The night walked through beforehand is the night as it comes, gong and all, and leaves the street as it was.
    let nights = 0; const s = createState(77, [{ computer: true, name: 'A' }, { computer: true, name: 'B' }, { name: 'C' }], { wit: 95, level: 3 }), st = s.streets[0]; let fore = null;
    for (let i = 0; i < 60000 && s.phase !== OVER && nights < 8; i++) {
        if (s.phase === DAY && s.t === 1) order(s, s.players[2], [OPS.GONG]);
        if (s.phase === CHARM) s.players[2].pick = 0;
        if (s.phase === DAY && s.t > 20 && s.players.every((p) => !p.on || p.done || p.i === 2)) { s.players[2].done = true; const was = JSON.stringify(st); fore = rehearse(st, s.night, queueOf(s, st, true), (k) => s.players[k].charms, s.level); while (walk(fore, () => {})); if (was !== JSON.stringify(st)) ok(false, 'the street is as it was'); }
        const phase = s.phase, buns = s.players.map((p) => p.buns); tick(s);
        if (s.phase === NIGHT) for (const p of s.players) p.buns = 0;
        st.lanterns = LANTERNS; if (phase === NIGHT && s.phase !== NIGHT) { nights++; same(st.last.left, fore.left, `night ${nights} as foretold`); }
    }
    ok(nights > 5, 'some nights were foretold: ' + nights);
}
{   // Every festival is hungrier than the one below it on every night, and no night is a wall after the one before.
    for (let level = 0; level < 4; level++) for (let n = 1; n <= 15; n++) { if (level && hunger(n, level) <= hunger(n, level - 1) && n % 5 !== 3) ok(false, `level ${level} on night ${n}`); { const from = n % 5 === 4 ? n - 2 : n - 1, up = from > 0 ? hunger(n, level) / hunger(from, level) : 1; if (up > 1.75) ok(false, `a wall on night ${n} at ${level}: ${up}`); } /* (A crowd is many instead of hungry: the night after it is measured by the one before.) */ }
    ok(true, 'how hunger grows');
}
{   // The page.
    const $ = (id) => document.getElementById(id), { ui, view } = supper, frames = (n) => { for (let i = 0; i < n; i++) supper.step(); }, settle = () => { advanceTime(17); flush(); }, at = (x, y) => { $('street').dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true })); }, down = (x, y) => $('street').dispatchEvent(new PointerEvent('pointerdown', { clientX: x, clientY: y, button: 0, bubbles: true })), up = (x, y) => $('street').dispatchEvent(new PointerEvent('pointerup', { clientX: x, clientY: y, button: 0, bubbles: true })), tap = (x, y) => { at(x, y); down(x, y); up(x, y); frames(12); settle(); };
    supper.running = false; settle(); shot('start'); supper.begin({ partners: 1, wit: 60, mode: 0, seed: 9 }); frames(10); settle();
    const s = supper.state, p = s.players[ui.me], L = () => view.slots(), offer = (k) => [L().left + (k + 0.5) * L().cw, L().offers + 60], bench = (k) => [L().left + (k + 0.5) * L().bw, L().bench + 40], plot = (n) => { const q = view.spot(s, p, ON_STREET + n); return [q.x, q.y - q.u * 0.4]; };
    p.coins = 30; p.offers = [K.ladle, K.skewer, K.cup, K.kettle, K.moon]; s.phase = DAY; frames(2); settle();
    at(...offer(0)); settle(); supper.step(); ok(!$('tip').hidden && $('tip').textContent.includes('Ladle'), 'what the pointer is on is explained'); tap(...offer(0)); same(p.bench[0]?.kind, K.ladle, 'a click buys');
    ok(ui.from === 0 && !$('chosen').hidden, 'and has it in hand'); tap(...bench(0)); ok(ui.from < 0, 'a click puts it down'); tap(...bench(0)); ok(ui.from === 0, 'and takes it up again'); shot('chosen'); tap(...plot(2)); same([lies(s, p, ON_STREET + 2)?.kind, ui.from], [K.ladle, -1], 'and a second one places');
    tap(...offer(1)); at(...bench(0)); down(...bench(0)); at(...plot(3)); up(...plot(3)); frames(12); same(lies(s, p, ON_STREET + 3)?.kind, K.skewer, 'so does dragging'); at(...plot(3)); down(...plot(3)); at(...offer(3)); up(...offer(3)); frames(12); same(lies(s, p, ON_STREET + 3), null, 'dragged to the market it is sold');
    tap(...offer(2)); $('order').click(); frames(12); same(p.order, K.cup, 'one like it is ordered'); same(ui.from, -1, 'and it is out of hand'); tap(...bench(0)); $('sell').click(); frames(12); same(p.bench[0], null, 'and it is sold');
    // Dragged out of the market onto a plot, slowly and in one quick pull: bought, and it stands there.
    { const was = [...p.offers], had = p.coins; for (const [n, slow] of [[1, 12], [0, 0]]) { p.offers = [K.ladle, K.smoker, K.cup, K.kettle, K.moon]; p.coins = 30; frames(2); settle(); at(...offer(1)); down(...offer(1)); if (slow) frames(slow); at(...plot(n)); if (slow) frames(3); up(...plot(n)); frames(12); same([lies(s, p, ON_STREET + n)?.kind, ui.from], [K.smoker, -1], 'dragged from the market it stands on its plot' + (slow ? '' : ', quickly too')); tap(...plot(n)); $('sell').click(); frames(12); } p.offers = was; p.coins = had; frames(2); settle(); }
    tap(...offer(3)); $('done').click(); frames(6); ok(!p.done && $('done').classList.contains('asked') && $('say').dataset.signs.includes('{plot}'), 'an idle stall is mentioned'); $('done').click(); frames(6); ok(p.done, 'and one may open anyway');
    for (let i = 0; i < 3000 && s.phase !== NIGHT; i++) supper.step(); for (let i = 0; i < 400 && !s.streets[0].guests.some((q) => q.x > 0.4); i++) supper.step(); settle(); const g = view.ghosts()[0], had = p.buns; tap(g.x + g.w / 2, g.y + g.h / 2); same(p.buns, had - 1, 'a click on a ghost throws a bun'); { const q = view.ghosts()[0]; tap(q.x + q.w / 2, q.y - 30); same(p.buns, had - 2, 'and one beside it as well'); } shot('night');
    for (let i = 0; i < 9000 && s.phase === NIGHT; i++) supper.step(); ok(s.night === 2 && /\{full\} \d|\{hungry\} \d/.test($('say').dataset.signs), 'in the morning one line says how it was: ' + $('say').dataset.signs); shot('morning');
    s.night = 5; s.phase = CHARM; s.t = 0; s.tonight = [{ kind: ABBOT, craves: 0 }]; for (const q of present(s)) { q.choice = [0, 1, 2]; q.pick = -1; } frames(4); ok(!$('charms').hidden && document.querySelectorAll('.charm').length === 3, 'three charms'); shot('charms'); document.querySelectorAll('.charm')[1].click(); for (let i = 0; i < 200 && s.phase === CHARM; i++) supper.step(); same([p.charms, $('charms').hidden], [[CHARMS[1].id], true], 'and one of them is one\'s own');
    s.night = 15; for (const q of present(s)) q.done = true; for (let i = 0; i < 9000 && s.phase !== OVER; i++) supper.step(); supper.step(); ok(!$('over').hidden && $('sum').textContent.includes('points'), 'the last page'); shot('over'); const before = supper.state; $('again').click(); frames(10); same([supper.state !== before, supper.state.phase, supper.state.night, $('over').hidden], [true, DAY, 1, true], 'and again');
}
void [sit, leave, copies, TWO, ALLIES, WITHOUT, ANSWER, NO];
console.log(`RESULT ${checks} checks hold`);
