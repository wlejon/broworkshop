// What a sentence alone comes to (lib/paint/scene.js): who, where, when and doing what are read from it, and six
// sentences are painted from nothing else. Each is left in tests/out/shots/scene-<n>.png, and all six on one sheet,
// two across, in tests/out/shots/paint-sentences.png. The first is painted in each of its compositions
// (paint-compositions.png) and in each of the five styles (paint-styles.png, and each alone in style-<n>.png).
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_scenes.js
import { createPainting } from '/lib/paint/painting.js';
import { looker, together } from '/lib/paint/look.js';
import { COMPOSITIONS, paintingOf, readScene } from '/lib/paint/scene.js';
import { STYLES } from '/lib/paint/styles.js';

let failed = 0;
const check = (ok, what, seen) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ': ' + JSON.stringify(seen)}`); };
const refused = (make) => { try { make(); return ''; } catch (e) { return e.message; } };

const SENTENCES = [
    'An old man mends a net by the harbour at dusk, a child watches.',
    'Two friends talk at a cafe table on a sunny morning.',
    'A woman sweeps the street at noon, a boy walks past with a basket, an old woman watches.',
    'A girl reads alone in the kitchen by lamplight.',
    'Three children run over the fields on a windy afternoon, a farmer leans on a gate.',
    'A mother and a child walk home through the snow at night.',
];

// ── reading ──
{
    const read = SENTENCES.map(readScene), who = (r) => r.people.map((q) => q.noun).join();
    check(read.map((r) => r.place).join() === 'harbour,cafe,street,kitchen,fields,lane', 'where', read.map((r) => r.place));
    check(read.map((r) => r.hour).join() === 'dusk,morning,noon,night,afternoon,night' && read[3].lamplit && read[4].wind && read[5].snow, 'when, and in what weather', read.map((r) => r.hour));
    check(read.map(who).join(' ') === 'man,child friend,friend woman,boy,woman girl child,child,child,farmer mother,child', 'who', read.map(who));
    check(read[0].people[0].like === 'old' && /mend/.test(read[0].people[0].does) && /watch/.test(read[0].people[1].does), 'what each does', read[0].people);
    check(read[5].people[0].group === read[5].people[1].group && read[0].people[0].group !== read[0].people[1].group, 'and who does it together', read[5].people);
    check(readScene('A man waits.').assumed.length === 2, 'what was not said is told', readScene('A man waits.').assumed);
    check(refused(() => readScene('Rain over the sea.')).includes('farmer'), 'a sentence with nobody in it is refused');
}

// ── planned, before a stroke is laid ──
const all = SENTENCES.map((s) => paintingOf(s));
all.forEach((it, i) => {
    console.log(`  "${it.title}"\n    ${it.said.replace(/\n/g, '\n    ')}${it.unread.length ? `\n    not known: ${it.unread.join(', ')}` : ''}`);
    check(!it.unread.length, `${i + 1}: every word is understood`, it.unread);
    check(it.group.members.filter((m) => !m.isThing).length === it.scene.people.length, `${i + 1}: everyone is there`);
    check(!it.group.notes.some((n) => n.kind === 'hidden' || n.kind === 'page'), `${i + 1}: and nobody is hidden or off the page`, it.group.said);
});
{
    const [a, b] = all[5].group.members, hand = (m, k) => m.placed.hands[k].to([0, 0.5, 0]), gap = Math.hypot(...hand(a, 1).map((v, i) => v - hand(b, 0)[i])) / a.placed.metre;
    check(gap < 0.2, 'the mother has the child by the hand', gap);
}

// ── ways to stand before it ──
all.forEach((it, i) => {
    const scores = it.compositions.map((c) => c.score);
    console.log(`  ${i + 1}: ${it.compositions.map((c) => `${c.name} ${c.score}`).join('; ')}: ${it.compositions[it.chosen].name}`);
    check(scores.length === COMPOSITIONS.length && scores.every(Number.isFinite) && scores[it.chosen] === Math.max(...scores), `${i + 1}: the best of its compositions is taken`, scores);
});
check(new Set(all.map((it) => it.chosen)).size > 1, 'and it is not always the same one', all.map((it) => it.chosen));
check(paintingOf(SENTENCES[0], { composition: 2 }).chosen === 2, 'one that is asked for is taken');
check(refused(() => paintingOf(SENTENCES[0], { composition: 7 })).includes(COMPOSITIONS[1].name), 'one there is not is refused');
check(refused(() => paintingOf(SENTENCES[0], { style: 'crayon' })).includes('pastel'), 'and so is a style');

// ── painted ──
if (bro.kernel?.gpu) {
    const made = [];
    for (const [i, it] of all.entries()) {
        const p = await createPainting({ ...it.sheet, scale: 0.6, keeps: 0 });
        it.paint(p);
        const look = looker(p, { plan: it.plan() }), seen = look.compare(), im = p.image();
        console.log(`  ${i + 1}: ${p.ops.length} strokes, masses ${seen.masses}, ordered ${seen.ordered}, range ${look.values().range}`);
        check(p.ops.length > 300 && seen.masses > 0.6 && seen.ordered > 0.6, `${i + 1}: its values are those that were planned`, seen.said);
        look.write(im, `tests/out/shots/scene-${i + 1}.png`);
        made.push({ width: im.width, height: im.height, data: im.data.slice() });
        if (i === 5) {
            const gap = 16, w = made[0].width, h = made[0].height, W = w * 2 + gap * 3, H = h * 3 + gap * 4, out = new ImageData(W, H);
            out.data.fill(238);
            for (let k = 3; k < out.data.length; k += 4) out.data[k] = 255;
            made.forEach((m, n) => { const x = gap + (n % 2) * (w + gap), y = gap + Math.floor(n / 2) * (h + gap); for (let r = 0; r < h; r++) out.data.set(m.data.subarray(r * w * 4, (r + 1) * w * 4), ((y + r) * W + x) * 4); });
            look.write(out, 'tests/out/shots/paint-sentences.png');
        }
        p.destroy();
    }

    const sheetOf = async (list, scale, path, each = null) => {
        const out = [];
        let look = null;
        for (const [i, [name, it]] of list.entries()) {
            const p = await createPainting({ ...it.sheet, scale, keeps: 0 });
            it.paint(p);
            look = looker(p, { plan: it.plan() });
            const im = p.image(), range = look.values().range;
            check(p.ops.length > 3 && range > 0.25, `${name}: painted, from dark to light`, { marks: p.ops.length, range });
            if (each) look.write(im, `tests/out/shots/${each}-${i + 1}.png`);
            out.push({ name, image: new ImageData(im.data.slice(), im.width, im.height) });
            p.destroy();
        }
        look.write(together(out, { across: 2 }), path);
        return out;
    };
    await sheetOf(COMPOSITIONS.map((c, i) => [c.name, paintingOf(SENTENCES[0], { composition: i })]), 0.4, 'tests/out/shots/paint-compositions.png');
    const five = await sheetOf(Object.keys(STYLES).map((style) => [style, paintingOf(SENTENCES[0], { style })]), 0.6, 'tests/out/shots/paint-styles.png', 'style');
    const off = (a, b) => { let sum = 0; for (let i = 0; i < a.data.length; i += 4) sum += Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]); return sum / a.data.length * 4 / 3; };
    check(five.slice(1).every((q) => off(q.image, five[0].image) > 2), 'each style is a picture of its own', five.map((q) => off(q.image, five[0].image)));
}

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS');
if (failed) throw new Error(`${failed} failed`);
