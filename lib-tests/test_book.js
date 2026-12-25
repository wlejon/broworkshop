// Moods, characters and picture books (lib/paint: moods, sentence, placing, book): a palette keeps the order of values, whoever has
// a name is the same on every page, and a book is printed with its words. The book itself is painted by lib/paint/examples/book.js.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_book.js
import { bookOf, paintPage, planPage, printed, seenAgain } from '/lib/paint/book.js';
import { STORY } from '/lib/paint/examples/story.js';
import { MOODS, moodFor, moodOf, seenIn } from '/lib/paint/moods.js';
import { labOf, mixer, valueOf } from '/lib/paint/palette.js';
import { addCharacter, readScene } from '/lib/paint/sentence.js';

let failed = 0;
const check = (ok, what, seen) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ': ' + JSON.stringify(seen)}`); };
const refused = (make) => { try { make(); return ''; } catch (e) { return e.message; } };

// ── moods ──
{
    const wrong = [], some = ['#1a1a22', '#4a3a2a', '#3f6f8a', '#a8443a', '#5f7a5c', '#c49a3e', '#cf9c7e', '#ece4d2'];
    for (const name of Object.keys(MOODS)) {
        const see = seenIn(name), before = some.map(valueOf), after = some.map((c) => valueOf(see(c)));
        before.forEach((v, i) => before.forEach((u, k) => { if (v - u > 0.08 && after[i] <= after[k]) wrong.push([name, some[i], some[k]]); }));
        if (labOf(see('#a8443a'))[1] < 0.03) wrong.push([name, 'its red is', see('#a8443a')]);
        const mix = mixer(MOODS[name].pigments), off = Math.max(...some.slice(1).map((c) => mix.near(see(c)).off));
        if (off > 0.12) wrong.push([name, 'cannot be mixed', off]);
    }
    check(!wrong.length, 'every mood keeps lighter lighter and red red, and its pigments can make it', wrong.slice(0, 6));
    check(['A boy waits by the river in the fog.', 'A girl reads in the kitchen by lamplight.', 'A man walks in the lane in the snow at night.', 'A man waits by the harbour at dusk.'].map((s) => moodFor(readScene(s))).join() === 'mist,lamplight,snow light,ember', 'the scene chooses it');
    check(refused(() => moodOf('gloom')).includes('russet'), 'one there is not is refused');
}

// ── characters ──
const book = bookOf(STORY);
{
    const read = book.pages.map((q) => readScene(q.say)), names = read.map((r) => r.cast.filter((u) => u.name).map((u) => u.name).join(' '));
    check(names.join('; ') === 'nell tuppence biscuit; nell tuppence biscuit; otto nell tuppence; otto nell tuppence; nell otto tuppence biscuit; nell otto biscuit; otto nell biscuit tuppence; nell tuppence otto', 'who is on each page', names);
    check(read.map((r) => r.place).join() === 'farmyard,lane,market,street,kitchen,river,lane,garden' && read[6].snow && read[3].weather === 'rain', 'and where', read.map((r) => [r.place, r.hour, r.weather]));
    check(read[0].cast.find((u) => u.noun === 'hen').n === 5 && read[7].cast.find((u) => u.noun === 'gosling')?.n === 4, 'five hens, four goslings');
    check(refused(() => addCharacter('Barrel', { kind: 'dog' })).includes('meaning') && refused(() => addCharacter('Anna', { kind: 'queen' })).includes('grandfather'), 'a name that is a thing is refused, and a kind there is not');
    const plans = [1, 3, 6].map((i) => planPage(book.pages[i])), nells = plans.map((it) => it.group.members.find((m) => m.called === 'nell'));
    check(plans.every((it) => !it.unread.length), 'every word is understood', plans.map((it) => it.unread));
    check(nells.every((m) => Math.abs(m.plain.metres - nells[0].plain.metres) < 1e-9 && m.plain.style === 'braid'), 'Nell is as tall in the snow as in the sun, and has her braid');
    const last = planPage(book.pages[7]).group.members, away = (a, b) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]), by = (n) => last.find((m) => m.called === n), young = last.filter((m) => m.called.startsWith('gosling'));
    check(young.length === 4 && young.every((m) => away(m, by('tuppence')) < away(m, by('nell')) + 0.1 && away(m, by('nell')) > 0.4 && away(m, by('otto')) > 0.4), 'the goslings are round the goose, and in nobody\'s skirt', last.map((m) => [m.called, m.at]));
    check(Array.isArray(by('otto').looks), 'and Otto looks at them', by('otto').looks);
    check(plans.every((it) => it.group.solids.some((q) => q.s.names.includes('scarf tuppence'))), 'and the goose her ribbon', plans.map((it) => it.group.members.map((m) => m.called)));
}

// ── painted and bound ──
if (bro.kernel?.gpu) {
    const small = bookOf({ title: 'Two Pages', cast: STORY.cast, pages: STORY.pages.slice(1, 3) }), made = [];
    for (const page of small.pages) made.push(await paintPage(page, { scale: 0.3 }));
    const bytes = printed(small, made.map((m) => m.image)), sheet = seenAgain(made, 'Nell');
    check(String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-' && bytes.length > 20000, 'the book is a PDF with its pictures in it', bytes.length);
    check(sheet.width > 100, 'and Nell can be looked at on both pages');
    check(refused(() => printed(small, [made[0].image])).includes('2 pages'), 'a page without its picture is refused');
}

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS');
if (failed) throw new Error(`${failed} failed`);
