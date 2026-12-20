// test_spells.js — what is cast in a world: that it lands, meets what it
// should, leaves everything as it was, and can be cast wrongly by no one to
// anybody's harm. (`bro-headless --no-gpu demos/valley demos/valley/tests/test_spells.js -- world`)
import { KINDS, moduleOf } from "/app/make/kinds.js";
import { createActs } from "/app/world/acts.js";
import { wrongWithDoes } from "/app/world/roles.js";
import { FALLS, SPELLS, arcOf, meets, movedBy, wrongWithCast } from "/app/world/spells.js";
import { live, made, refused } from "/app/tests/worlds.js";
import { check, done, eq, near, test } from "/lib/kit/test.js";

const POST = 'export function look(kit) { kit.box([0.4, 1.6, 0.4], { at: [0, 0.8, 0], of: "oak" }); }';
const put = (host, id, x, z, text = POST, does = {}) => host.change({ thing: id, put: { name: `the ${id}`, text, x, z, yaw: 0, does } });

await test('a bolt flies to what it is cast at, meets it, and is gone; what it met is where it was', async () => {
    const w = made(), host = await w.open();
    await put(host, 'post', 40, -60);
    const before = JSON.stringify(host.world.things.post);
    host.cast({ spell: 'bolt', from: [40, 2, -80], to: 'post', key: 'mine' });
    await live(w, host, 0.2, () => null, 0.25);
    const [c] = host.world.casts;
    check(c?.id === 'mine' && c.by === 'visitor' && c.lands > 0.6 && c.lands < 0.9, JSON.stringify(c));
    await live(w, host, 1, () => null, 0.25);
    check(host.world.casts[0]?.met.join() === 'post', JSON.stringify(host.world.casts));
    await live(w, host, 5, () => null, 0.5);
    check(Array.isArray(host.world.casts) && host.world.casts.length === 0, 'it is still there');
    check(JSON.stringify(host.world.things.post) === before, 'the post is otherwise than it was');
    host.close();
});

await test('a shield stops it before what it was cast at', async () => {
    const w = made(), host = await w.open();
    await put(host, 'post', 40, -60);
    host.cast({ spell: 'shield', to: { x: 40, z: -60 }, size: 3 });
    await live(w, host, 0.5, () => null, 0.25);
    const { y } = host.world.things.post;
    host.cast({ spell: 'fire', from: [40, y + 1.5, -80], to: 'post' });
    await live(w, host, 2, () => null, 0.25);
    const c = host.world.casts.find((o) => o.spell === 'fire'), s = host.world.casts.find((o) => o.spell === 'shield');
    check(c?.stopped === s.id && c.met.length === 0 && Math.abs(Math.hypot(...c.at.map((v, i) => v - s.at[i])) - 3) < 0.01, JSON.stringify([c, s]));
    check(meets([0, 0, 0], [10, 0, 0], [0.5, 0, 0], 2) === null, 'one within it is stopped by it');
    host.close();
});

await test('the deer run from what goes off by them, and not from what goes off far away', async () => {
    const w = made(), host = await w.open(), { herd } = host.world, [x, z] = herd.home;
    host.cast({ spell: 'shot', from: [x + 150, 3, z], to: { x: x + 160, z }, takes: 0.3 });
    await live(w, host, 2, () => null, 0.25);
    check(!(host.world.herd.fled > 0) && !host.world.herd.each.some((d) => d.run), 'they ran from one 160 m off');
    host.cast({ spell: 'shot', from: [x + 60, 3, z], to: { x: x + 25, z }, takes: 1 });
    await live(w, host, 3, () => null, 0.25);
    check(host.world.herd.fled > 0 && host.world.herd.each.some((d) => d.run), 'they did not run');
    check(Math.hypot(host.world.herd.home[0] - x - 25, host.world.herd.home[1] - z) > 35, `they ran to it: ${host.world.herd.home}, from ${[x + 25, z]}`);
    host.close();
});

await test('what is shot falls as a stone does, for as long as was said, and a shield stops it', async () => {
    const w = made(), host = await w.open(), from = [40, 3, -80], v = [0, 12, 10], takes = 2;
    const at = (t) => from.map((c, i) => c + v[i] * t - (i === 1 ? 0.5 * FALLS * t * t : 0)), to = at(takes);
    host.cast({ spell: 'shot', from, to, takes });
    await live(w, host, 0.2, () => null, 0.2);
    const [c] = host.world.casts;
    eq(c.lands, takes);
    for (const f of [0, 0.3, 0.5, 1]) near(c.from[1] + f * (c.at[1] - c.from[1]) + arcOf(c, f), at(f * takes)[1], 1e-6);
    host.cast({ spell: 'shield', to: { x: 40, z: -60 }, size: 3 });
    await live(w, host, 0.5, () => null, 0.25);
    const { at: [, y] } = host.world.casts.find((o) => o.spell === 'shield');
    host.cast({ spell: 'stone', from: [40, y, -80], to: [40, y, -60], takes: 9, key: 'late' });
    await live(w, host, 0.5, () => null, 0.25);
    const late = host.world.casts.find((o) => o.id === 'late');
    check(late.stopped && late.lands < 2, JSON.stringify(late));
    check(/takes must be/.test(wrongWithCast('shot', { takes: 'long' })), 'it may take any time');
    host.close();
});

await test('a thing casts by its code and by its role, answers being struck, and is held by frost', async () => {
    const w = made(), host = await w.open();
    await put(host, 'bell', 40, -60, `${POST}\nexport function step(me) { me.n = (me.n ?? 0) + 1; if (me.struck) { me.hit = me.struck.spell; me.light = 0; } }`);
    await put(host, 'trap', 46, -60, POST, { casts: { spell: 'gust', every: 2, to: 'bell' } });
    await live(w, host, 4, () => null, 0.25);
    check(host.world.things.bell.hit === 'gust', JSON.stringify(host.world.things.bell));
    check(host.world.things.bell.struck === undefined, 'it is struck for ever');
    host.cast({ spell: 'frost', from: [40, 1, -64], to: 'bell', lasts: 4 });
    await live(w, host, 1, () => null, 0.25);
    const n = host.world.things.bell.n;
    await live(w, host, 2, () => null, 0.25);
    check(host.world.things.bell.n === n, 'frost did not hold it');
    await live(w, host, 4, () => null, 0.25);
    check(host.world.things.bell.n > n, 'it never thawed');
    check(wrongWithDoes({ casts: {} }) && wrongWithDoes({ casts: { spell: 'doom' } }) && !wrongWithDoes({ carried: {}, casts: { spell: 'fire' } }), 'the role is checked wrongly');
    host.close();
});

await test('fire lights a fire that is out, and frost puts it out', async () => {
    const w = made(), host = await w.open();
    await put(host, 'hearth', 40, -60, 'export function look(kit) { kit.box([1, 0.2, 1], { at: [0, 0.1, 0] }); kit.fire({ at: [0, 0.2, 0], wide: 0.4 }); }');
    for (const [spell, fire] of [['frost', 0], ['fire', 1]]) {
        host.cast({ spell, from: [40, 1, -64], to: 'hearth', lasts: 1 });
        await live(w, host, 1.5, () => null, 0.25);
        check(host.world.things.hearth.fire === fire, `${spell}: ${JSON.stringify(host.world.things.hearth)}`);
    }
    host.close();
});

await test('whatever is cast wrongly is refused to who cast it, and the world goes on', async () => {
    const w = made(), host = await w.open(), act = createActs(host);
    await put(host, 'post', 40, -60);
    for (const c of [{ spell: 'doom', to: [0, 0, 0] }, { spell: 'bolt' }, { spell: 'bolt', to: [NaN, 0, 0] }, { spell: 'bolt', to: [0, 1, 0], size: NaN }, { spell: 'bolt', to: [0, 1, 0], color: [2, 0, 0] }, null]) {
        let no = null;
        try { host.cast(c); } catch (e) { no = e; }
        check(no, `taken: ${JSON.stringify(c)}`);
    }
    host.cast({ spell: 'burst', to: [1e9, 1e9, -1e9], size: 1e9, power: 1e9, lasts: 1e9 });
    host.cast({ spell: 'bolt', to: 'nobody' });
    await live(w, host, 1, () => null, 0.25);
    const [c] = host.world.casts;
    check(host.world.casts.length === 1 && c.at.every((v) => Math.abs(v) <= 560) && c.size === 12 && c.power === 4 && c.lasts === 600, JSON.stringify(host.world.casts));
    // One that casts without end is heeded so far and no farther, and one that casts wrongly stands still.
    await put(host, 'mad', 50, -60, `${POST}\nexport function step(me, world) { for (let i = 0; i < 100; i++) world.cast('light', { to: { x: i, z: -40 } }); }`);
    await live(w, host, 3, () => null, 0.25);
    check(host.world.casts.length === 40 && !host.world.faults?.length, `${host.world.casts.length} casts, ${JSON.stringify(host.world.faults)}`);
    const no = await refused(put(host, 'bad', 55, -60, `${POST}\nexport function step(me, world) { world.cast('bolt', { to: { x: NaN, z: 1 } }); }`));
    check(/place/.test(no.message), no.message);
    check((await act({ do: 'cast', spell: 'stars', x: 40, z: -50 })).quiet && (await refused(act({ do: 'cast', spell: 'bolt' }))), 'the act is taken wrongly');
    check(host.things.post && host.things.mad && host.past.length === 2, 'a spell is a change, or took something away');
    host.close();
});

await test('casts are over when hours have gone by, and what they do to a thing ends', async () => {
    const w = made(), host = await w.open();
    host.cast({ spell: 'light', to: [40, 2, -60] });
    await live(w, host, 0.3, () => null, 0.25);
    check(host.world.casts.length === 1, 'it was not cast');
    host.skip(7200);
    await live(w, host, 4, () => null, 2);
    check(host.world.casts.length === 0, 'it burns for ever');
    for (const spell of Object.keys(SPELLS)) {
        const c = { spell, at: [0, 1, 0], from: [0, 1, -8], lands: 0.5, lasts: SPELLS[spell].lasts, power: 4, size: 2 };
        for (let t = 0; t < c.lasts + 3; t += 0.05) for (const v of Object.values(movedBy(c, { x: 0.2, y: 0, z: 0.1, yaw: 1 }, [0.5, 1, 0.5], t) ?? {})) check(v === false || (Number.isFinite(v) && Math.abs(v) < 8), `${spell} at ${t}: ${v}`);
        const end = movedBy(c, { x: 0.2, y: 0, z: 0.1, yaw: 1 }, [0.5, 1, 0.5], c.lasts + 0.5);
        check(!end || Object.values(end).every((v) => Math.abs(v) < 0.02), `${spell} leaves it ${JSON.stringify(end)}`);
        check(!wrongWithCast(spell), spell);
    }
    host.close();
});

await test('what answers being struck does so with no code, is heard, and comes to rest', async () => {
    const w = made(), host = await w.open(), at = (id) => host.world.things[id];
    for (const [kind, x] of [['gong', 40], ['target', 46], ['crystals', 52]]) await host.change({ thing: kind, put: { name: kind, text: moduleOf(kind), x, z: -60, yaw: 0, does: KINDS[kind].does } });
    await live(w, host, 1, () => null, 0.25);
    check(!at('gong').parts?.gong?.tilt && at('crystals').light < 0.8, 'they move before they are struck');
    for (const [id, x] of [['gong', 40], ['target', 46], ['crystals', 52]]) host.cast({ spell: 'bolt', from: [x, 2, -66], to: id });
    const most = { gong: 0, target: 0, crystals: 0 }, heard = new Set();
    for (let t = 0; t < 4; t += 0.25) {
        await live(w, host, 0.25, () => null, 0.25);
        most.gong = Math.max(most.gong, Math.abs(at('gong').parts.gong.tilt));
        most.target = Math.max(most.target, Math.abs(at('target').parts.target.tilt));
        most.crystals = Math.max(most.crystals, at('crystals').light);
        for (const c of host.world.casts) if (c.spell === 'sound') heard.add(`${c.by} ${c.what}`);
    }
    check(most.gong > 0.1 && most.gong < 1.2 && most.target > 1.3 && most.crystals > 1.5, JSON.stringify(most));
    eq([...heard].sort(), ['crystals chime', 'gong gong', 'target thud']);
    await live(w, host, 30, () => null, 0.25);
    check(Math.abs(at('gong').parts.gong.tilt) < 0.02 && Math.abs(at('target').parts.target.tilt) < 0.01 && at('crystals').light < 0.8, JSON.stringify(['gong', 'target', 'crystals'].map((id) => [at(id).parts, at(id).light])));
    check(host.world.casts.length === 0, 'it is heard for ever');
    host.close();
});

await test('a chest opens to a spell, shines as it does, and shuts again', async () => {
    const w = made(), host = await w.open(), at = () => host.world.things.chest;
    await host.change({ thing: 'chest', put: { name: 'chest', text: moduleOf('chest'), x: 40, z: -60, yaw: 0, does: KINDS.chest.does } });
    await live(w, host, 1, () => null, 0.25);
    check(Math.abs(at().parts?.lid?.tilt ?? 0) < 1e-9 && at().light === 0, `shut, ${JSON.stringify(at())}`);
    host.cast({ spell: 'charm', from: [40, 2, -54], to: 'chest' });
    await live(w, host, 4, () => null, 0.25);
    near(at().parts.lid.tilt, -1.85, 1e-6, 'open');
    eq(at().light, 1);
    await live(w, host, 18, () => null, 0.25);
    check(Math.abs(at().parts.lid.tilt) < 1e-9 && at().light === 0, `shut again, ${JSON.stringify(at().parts)}`);
    host.close();
});

await test('a thing is heard by its code; what there is not to be heard is its own fault', async () => {
    const w = made(), host = await w.open(), heard = [];
    await put(host, 'clock', 40, -60, `${POST}\nexport function step(me, world) { if (!me.rang) { me.rang = true; world.sound('toll', { loud: 1.5, pitch: 0.8 }); } }`);
    for (let t = 0; t < 2; t += 0.25) { await live(w, host, 0.25, () => null, 0.25); for (const c of host.world.casts) if (!heard.includes(c.id)) { heard.push(c.id); check(c.what === 'toll' && c.by === 'clock' && c.pitch === 0.8, JSON.stringify(c)); } }
    eq(heard.length, 1);
    await refused(put(host, 'siren', 46, -60, `${POST}\nexport function step(me, world) { world.sound('siren'); }`), /there is no siren to be heard/);
    check(wrongWithCast('sound'), 'a visitor can cast a sound as a spell');
    check(wrongWithDoes({ answers: {} }) && wrongWithDoes({ answers: { how: 'sings' } }), 'the role is checked wrongly');
    host.close();
});

done('valley: spells');
