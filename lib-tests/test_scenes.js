// What a sentence alone comes to (lib/paint/scene.js): who, where, when and doing what are read from it, and six
// sentences are painted from nothing else. Each is left in tests/out/shots/scene-<n>.png, and all six on one sheet,
// two across, in tests/out/shots/paint-sentences.png.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_scenes.js
import { createPainting } from '/lib/paint/painting.js';
import { looker } from '/lib/paint/look.js';
import { paintingOf, readScene } from '/lib/paint/scene.js';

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
}

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS');
if (failed) throw new Error(`${failed} failed`);
