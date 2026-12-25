// The pictures that go with test_doing.js, to be looked at: the twelve SENTENCES (paint-doing-<first>.png, four to a
// sheet), every animal (paint-animals.png) and every thing (paint-things.png), in tests/out/shots.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_doing_sheets.js -- [animals | things | <n>]
//      `animals` or `things` alone, or the sentence of that number (1 to 12) alone, to doing-<n>.png; everything when it is left out.
import { createPainting } from '/lib/paint/painting.js';
import { looker, together } from '/lib/paint/look.js';
import { posed, solid } from '/lib/paint/solid.js';
import { camera } from '/lib/paint/plan.js';
import { underpaint } from '/lib/paint/passage.js';
import { gather, paintGroup } from '/lib/paint/group.js';
import { BIRDS, FOUR, creature } from '/lib/paint/creatures.js';
import { THINGS, object } from '/lib/paint/things.js';
import { paintingOf } from '/lib/paint/scene.js';
import { SENTENCES } from '/lib/paint/examples/sentences.js';

let failed = 0;
const only = globalThis.scriptArgs?.[0] ?? null, wants = (what) => only === null || only === what;
const check = (ok, what, seen) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ': ' + JSON.stringify(seen)}`); };
const boxed = (s) => { const q = s.outlines().flat(), xs = q.map((v) => v[0]), ys = q.map((v) => v[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
if (only !== null && !['animals', 'things'].includes(only) && !SENTENCES[Number(only) - 1]) throw new Error(`no '${only}'; there are animals, things, and 1 to ${SENTENCES.length}`);

/** Each of a list [name, sheet, paint(p), plan()] painted, and all of them written on one page. */
async function page(list, path, across, scale) {
    const out = [];
    let look = null;
    for (const [name, size, paint, plan] of list) {
        const began = Date.now(), p = await createPainting({ ...size, scale, keeps: 0 });
        paint(p);
        look = looker(p, plan ? { plan: plan() } : {});
        const im = p.image(), range = look.values().range;
        console.log(`  ${name}: ${p.ops.length} strokes, ${Date.now() - began} ms`);
        // (A row of white animals on one ground has not the range that a picture has, and a thing alone on it next to none.)
        const [first, last] = name.split(' to ');
        check(p.ops.length > 30 && (first === last || range > (plan ? 0.15 : 0.1)), `${name}: it is painted`, { marks: p.ops.length, range });
        out.push({ name, image: new ImageData(im.data.slice(), im.width, im.height) });
        p.destroy();
    }
    look.write(together(out, { across }), path);
}
/** Things each by itself on a plain ground, eight across and sixteen to a picture, each as large as its place. */
const inRows = (made) => {
    const sheet = { width: 1600, height: 640, surface: 'board', palette: ['ochre', 'vermilion', 'crimson', 'burntSienna', 'ultramarine', 'viridian', 'umber', 'white'] };
    return Array.from({ length: Math.ceil(made.length / 16) }, (_, n) => made.slice(n * 16, n * 16 + 16)).map((some, n) => [`${some[0].called} to ${some[some.length - 1].called}`, sheet, (p) => {
        underpaint(p, '#a39b8b', { how: 'flat', medium: 'gouache' });
        p.use({ medium: 'gouache', brush: 'filbert', layer: 'things' });
        some.forEach((it, i) => {
            // (Measured turned as it is painted, and put with its middle in the middle of its place.)
            const s = boxed(solid(posed(it.thing.parts, { turn: [0.6, 0, 0] }), { scale: 100, cells: 50 })).map((v) => v / 100), big = Math.max(s[2] - s[0], s[3] - s[1], 0.1), away = Math.max(6, big * 5), px = 160 / big, focal = px * away, high = 1.2 * Math.min(1, big), foot = 280 + (i >> 3) * 310, cam = camera({ horizon: foot - high * px, center: 100 + (i % 8) * 200 - (s[0] + s[2]) / 2 * px, height: high, focal });
            paintGroup(p, gather(cam, [{ called: it.called, thing: it.thing, at: [0, away], face: 0.6 }], { page: [1600, 640], cells: 170 }), { looks: { [it.called]: it.looks }, much: 0, seed: i + n });
        });
    }]);
};

if (!bro.kernel?.gpu) console.log('  nothing is painted without a GPU');
else {
    if (wants('animals')) await page(inRows([...Object.keys(FOUR), ...Object.keys(BIRDS)].flatMap((k, i) => ['stand', 'sleep', ['eat', 'run', 'sit', 'walk'][i % 4]].map((doing) => ({ called: `${k}${doing}`, ...creature(k, { doing, seed: i }) })))), 'tests/out/shots/paint-animals.png', 1, 1);
    if (wants('things')) await page(inRows(Object.keys(THINGS).map((k) => ({ called: k, ...object(k) }))), 'tests/out/shots/paint-things.png', 1, 1);
    const one = (said, n) => { const it = paintingOf(said); return [`${n}`, it.sheet, it.paint, it.plan]; };
    if (only === null) for (let i = 0; i < SENTENCES.length; i += 4) await page(SENTENCES.slice(i, i + 4).map((s, k) => one(s, i + k + 1)), `tests/out/shots/paint-doing-${i + 1}.png`, 2, 0.5);
    else if (Number(only)) await page([one(SENTENCES[Number(only) - 1], only)], `tests/out/shots/doing-${only}.png`, 1, 0.6);
}

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS');
if (failed) throw new Error(`${failed} failed`);
