// The ready-made things: each kind is let into a world as it is, two worlds
// having half of them each.
// Run: scripts/validate.sh demos/valley
import { check, eq, test, done } from "/lib/kit/test.js";
import { KINDS, moduleOf, over } from "/app/make/kinds.js";
import { skinned } from "/lib/nature/beast.js";
import { beastFrame } from "/app/make/beast.js";
import { kindOf } from "/app/make/bodies.js";
import { createKit } from "/app/make/kit.js";
import { wrongWithDoes } from "/app/world/roles.js";
import { createLand } from "/app/world/land.js";
import { made } from "/app/tests/worlds.js";

const land = createLand([]), WATER = Object.keys(KINDS).filter((k) => KINDS[k].wet), hosts = await Promise.all([0, 1].map(() => made(null, 20000).open()));

await test('no two kinds have one name', () => {
    const text = require('fs').readFileSync(`${bro.app.dir}/make/kinds.js`, 'utf8'), own = text.slice(text.indexOf('export const KINDS = {'));
    const names = [...own.slice(0, own.indexOf('\n};')).matchAll(/^    (?:'([^']+)'|(\w+)): /gm)].map(([, a, b]) => a ?? b);
    eq(names.filter((n, i) => names.indexOf(n) !== i), []);
    eq(names.filter((n) => !KINDS[n]).concat(Object.keys(KINDS).filter((n) => !names.includes(n))), [], 'all of them are looked at');
    eq([KINDS.wagon.make, KINDS['coal wagon'].make], ['cart', 'train']);
});
for (const part of [0, 1]) await test(`every kind can be put there as it is, ${['one half', 'and the other'][part]}`, async () => {
    const wrong = [], kinds = Object.keys(KINDS).filter((_, i) => (i >> 1) % 2 === part);
    await Promise.all(hosts.map(async (host, half) => {
        for (const kind of kinds.filter((_, i) => i % 2 === half)) {
            const z = 10, x = WATER.includes(kind) ? land.middle(z) : 28, bad = wrongWithDoes(KINDS[kind].does);
            if (bad) wrong.push(`${kind}: ${bad}`);
            try {
                const t = await host.try({ thing: 'one', put: { name: kind, text: moduleOf(kind), x, z, yaw: 0, does: KINDS[kind].does } });
                for (const n of t.report.notes) if (n.wrong || /in the air/.test(n.note)) wrong.push(`${kind}: ${n.wrong ?? n.note}`);
                t.drop();
            } catch (e) { wrong.push(`${kind}: ${e.message}`); }
        }
    }));
    eq(wrong, []);
});

await test("a water mill's wheel dips in the stream, clear of its bed, and its house stands on the bank it is asked for", async () => {
    const z = 34, x = land.middle(z), made = async (options) => { const t = await hosts[0].try({ thing: 'one', put: { name: 'watermill', text: moduleOf('watermill', options), x, z, yaw: 0, does: KINDS.watermill.does } }), { recipe, report } = t; t.drop(); eq(report.notes, []); return recipe; };
    const of = async (options) => {
        const r = await made(options), { at } = r.parts.paddles, boards = r.makes.filter((m) => m.part === 'paddles' && m.make === 'beam').flatMap((m) => [m.from, m.to]);
        return { at, reach: Math.max(...boards.map(([, b, c]) => Math.hypot(b, c))), door: r.parts.door.at };
    };
    for (const bank of ['left', 'right']) {
        const { at, reach, door } = await of({ bank });
        check(bank === 'right' ? door[0] > at[0] + 1 : door[0] < at[0] - 1, `${bank}: its door at ${door}, its wheel at ${at}`);
        check(reach > 1.6, `its wheel reaches ${reach} m`);
        // (The stream's surface is the valley's 0.)
        const sunk = -(land.landAt(x, z) + at[1] - reach);
        check(sunk > 0 && sunk < 0.6, `${bank}: its wheel goes ${sunk} m into the water`);
    }
    const far = hosts[0].try({ thing: 'one', put: { name: 'watermill', text: moduleOf('watermill'), x: x + 40, z, yaw: 0, does: {} } });
    let e = null; try { (await far).drop(); } catch (err) { e = err; }
    check(/no water under it/.test(e?.message), e?.message);
});

await test('what is said otherwise of one goes into its groups', async () => {
    eq(over({ a: 1, b: { c: 2, d: [3] } }, { b: { d: [4] }, e: 5 }), { a: 1, b: { c: 2, d: [4] }, e: 5 });
    check(/mane: ?\[1,0,0\]|"mane":\[1,0,0\]/.test(moduleOf('horse', { colors: { mane: [1, 0, 0] } })), moduleOf('horse', { colors: { mane: [1, 0, 0] } }));
});
await test('one told a colour has that very colour on it, as a block told it has', () => {
    const tint = [0.5, 0.6, 0.7], of = (make) => { const { kit, recipe } = createKit({ ground: () => 0, water: 0.2 }); make(kit); return JSON.stringify(recipe()); };
    const seen = JSON.stringify(JSON.parse(of((kit) => kit.box([1, 1, 1], { tint }))).makes[0].tint), without = [];
    // (What is not all of wood or stone by its tint: of these it is the light, or there is nothing of it.)
    const other = /^(sword|potion.*|crystals|cauldron|circle|portal|bridge)$/;
    for (const [name, { make, is }] of Object.entries(KINDS)) if (make && !other.test(name)) {
        try { if (!of((kit) => kit[make]({ ...is, tint })).includes(seen)) without.push(name); } catch (e) { if (!/no option tint/.test(e.message)) without.push(`${name}: ${e.message}`); }
    }
    eq(without, []);
});
await test('a horse wears its skin, in its own coat or another; one of another shape has the body made for it', async () => {
    const worn = async (options) => { const t = await hosts[0].try({ thing: 'one', put: { name: 'horse', text: moduleOf('horse', options), x: 28, z: 10, yaw: 0, does: {} } }), { skin } = t.recipe.beast; t.drop(); return skin; };
    eq(await worn({}), { name: 'horse', coat: 'own' });
    eq(await worn({ high: 1.2, long: 1.75 * 1.2 / 1.6 }), undefined, 'smaller, with its neck and head as they were');
    eq(await worn({ tint: [0.9, 0.9, 0.88] }), { name: 'horse', coat: 'dyed' });
    eq(await worn({ horns: { long: 0.4 } }), undefined);
});
await test("people's eyes are open, their belts go all the way round, and their hats are on their heads", () => {
    const wrong = [], near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.06;
    for (const [kind, { make }] of Object.entries(KINDS)) {
        if (make !== 'figure') continue;
        const { kit, recipe } = createKit({ ground: () => 0 });
        new Function('kit', `${moduleOf(kind).replace('export ', '')}; look(kit);`)(kit);
        const { beast: b, makes, parts } = recipe(), body = kindOf(b), frame = body.frame(b), opts = body.opts(b, frame), hh = b.high * (b.head?.size ?? 0.145);
        const { mesh: { positions: p, colors: c, indices } } = skinned(frame, body.parts(b, frame), { ...opts, cell: 1.5 * opts.cell }), n = p.length / 3, flesh = Array.from({ length: n }, (_, i) => i).filter((i) => c[4 * i + 3] >= 0), eyes = Array.from({ length: n }, (_, i) => i).filter((i) => c[4 * i + 3] < 0);
        // (Nothing of it lies before the middle of either eye.)
        for (const s of [-1, 1]) {
            const eye = eyes.filter((i) => p[3 * i] * s > 0), mid = [0, 1].map((k) => eye.reduce((sum, i) => sum + p[3 * i + k], 0) / eye.length), front = Math.max(...eye.map((i) => p[3 * i + 2]));
            if (flesh.some((i) => Math.hypot(p[3 * i] - mid[0], p[3 * i + 1] - mid[1]) < 0.025 * hh && p[3 * i + 2] > front)) wrong.push(`${kind}: its ${s > 0 ? 'left' : 'right'} eye is covered`);
        }
        const { belt, cloak } = b.wears, on = belt ? flesh.filter((i) => near([c[4 * i], c[4 * i + 1], c[4 * i + 2]], belt)) : [];
        for (const [side, is] of [['before', (i) => p[3 * i + 2] > 0.03 * b.high], ['behind', (i) => p[3 * i + 2] < -0.02 * b.high], ['at its left', (i) => p[3 * i] > 0.05 * b.high]]) if (belt && !(cloak && side !== 'before') && !on.some(is)) wrong.push(`${kind}: no belt ${side}`);
        if (b.hat) {
            const { head } = parts, of = makes.filter((m) => m.part === 'head');
            if (!head || !of.length) wrong.push(`${kind}: no hat`);
        }
        check(indices.length > 0);
    }
    eq(wrong, []);
});
await test('a stag and a hind wear theirs, his with the antlers he was made with', async () => {
    const worn = async (kind, options = {}) => { const t = await hosts[0].try({ thing: 'one', put: { name: kind, text: moduleOf(kind, options), x: 28, z: 10, yaw: 0, does: {} } }), { skin } = t.recipe.beast; t.drop(); return skin; };
    eq(await worn('stag'), { name: 'stag', coat: 'own' });
    eq(await worn('deer', { tint: [0.9, 0.9, 0.88] }), { name: 'hind', coat: 'dyed' });
    eq(await worn('stag', { horns: { long: 0.2 } }), undefined, 'other horns than its skin has');
    eq(await worn('deer', { wings: { span: 3 } }), undefined);
});
await test('a trunk is carried clear of the ground when its head is let down, and tusks, manes and ears that hang are told of as the rest is', async () => {
    const as = async (kind, options = {}) => { const t = await hosts[0].try({ thing: 'one', put: { name: kind, text: moduleOf(kind, options), x: 28, z: 10, yaw: 0, does: {} } }), { beast } = t.recipe; t.drop(); return beast; };
    const elephant = await as('elephant'), lion = await as('lion', { mane: { long: 0.5, full: 1 } });
    eq([lion.mane.long, elephant.tusks.long, elephant.ears.hang], [0.5, 0.9, 1]);
    const turned = (b) => beastFrame(b).neck.down.reduce((sum, v) => sum + v, 0), { trunk, ...without } = elephant;
    check(turned(elephant) < 0.7 * turned(without), `${turned(elephant)} of ${turned(without)}`);
    const worn = await as('horse', { mane: { long: 0.4 } });
    eq(worn.skin, undefined, 'a horse with another mane than its skin has');
});
for (const host of hosts) host.close();
done('valley: the ready-made things');
