// The ready-made things: each kind is let into a world as it is, two worlds
// having half of them each.
// Run: scripts/validate.sh demos/valley
import { check, eq, test, done } from "/lib/kit/test.js";
import { KINDS, moduleOf, over } from "/app/make/kinds.js";
import { beastFrame } from "/app/make/beast.js";
import { wrongWithDoes } from "/app/world/roles.js";
import { createLand } from "/app/world/land.js";
import { made } from "/app/tests/worlds.js";

const land = createLand([]), WATER = ['bridge', 'ship', 'boat'], hosts = await Promise.all([0, 1].map(() => made(null, 20000).open()));

await test('no two kinds have one name', () => {
    const text = require('fs').readFileSync(`${bro.app.dir}/make/kinds.js`, 'utf8'), own = text.slice(text.indexOf('export const KINDS = {'));
    const names = [...own.slice(0, own.indexOf('\n};')).matchAll(/^    (?:'([^']+)'|(\w+)): /gm)].map(([, a, b]) => a ?? b);
    eq(names.filter((n, i) => names.indexOf(n) !== i), []);
    eq(names.filter((n) => !KINDS[n]).concat(Object.keys(KINDS).filter((n) => !names.includes(n))), [], 'all of them are looked at');
    eq([KINDS.wagon.make, KINDS['coal wagon'].make], ['cart', 'train']);
});
await test('every kind can be put there as it is', async () => {
    const wrong = [], kinds = Object.keys(KINDS);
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

await test('what is said otherwise of one goes into its groups', async () => {
    eq(over({ a: 1, b: { c: 2, d: [3] } }, { b: { d: [4] }, e: 5 }), { a: 1, b: { c: 2, d: [4] }, e: 5 });
    check(/mane: ?\[1,0,0\]|"mane":\[1,0,0\]/.test(moduleOf('horse', { colors: { mane: [1, 0, 0] } })), moduleOf('horse', { colors: { mane: [1, 0, 0] } }));
});
await test('a horse wears its skin, in its own coat or another; one of another shape has the body made for it', async () => {
    const worn = async (options) => { const t = await hosts[0].try({ thing: 'one', put: { name: 'horse', text: moduleOf('horse', options), x: 28, z: 10, yaw: 0, does: {} } }), { skin } = t.recipe.beast; t.drop(); return skin; };
    eq(await worn({}), { name: 'horse', coat: 'own' });
    eq(await worn({ high: 1.2, long: 1.75 * 1.2 / 1.6 }), undefined, 'smaller, with its neck and head as they were');
    eq(await worn({ tint: [0.9, 0.9, 0.88] }), { name: 'horse', coat: 'dyed' });
    eq(await worn({ horns: { long: 0.4 } }), undefined);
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
