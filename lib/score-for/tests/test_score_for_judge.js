// judge() finds what was planted, and lets be what is well.
import { check, done, eq, test } from '/lib/kit/test.js';
import { Sheet, chords, figure, hands, line } from '/lib/compose/index.js';
import { judge, report, sectionsOf } from '../index.js';

const rules = (score, options) => judge(score, options).map((f) => f.rule);
const TIME = '4/4';
/** A tune of eight bars over plain chords. */
function song(tune, options) {
    const { harmony = 'C | F | G | C | Am | F | G | C', parts = ['Flute', 'Piano'], more } = options || {}, l = line(tune, { time: TIME }), h = hands(chords(harmony, { time: TIME })), s = new Sheet({ title: 'x', time: TIME, tempo: 100, parts, bars: 8 }).put(0, l).put(1, figure(h, '0 - 1 2 3 - 2 1', { unit: '1/8' }));
    s.dynamics(0, '1 p; 5 mf; 7 p');
    if (more) more(s);
    return s.score();
}
const GOOD = 'E5:4 F5 G5:2 | A5:4 G5 F5:2 | D5:4 E5 F5 D5 | E5:2. r:4 | E5:4 A5 C6:2 | A5:4 G5 F5 A5 | G5 F5 E5 D5 | C5:1';

await test('a good tune is let be', () => {
    const found = judge(song(GOOD));
    console.log(report(found));
    for (const rule of ['no-goal', 'no-close', 'same-summit', 'mud', 'same-section', 'crossing']) check(!found.some((f) => f.rule === rule), rule);
});

await test('every finding can be acted on', () => {
    for (const f of judge(song('E5:4 E5 E5 E5 | E5 E5 E5 E5 | E5 E5 E5 E5 | E5 E5 E5 E5 | E5 E5 E5 E5 | E5 E5 E5 E5 | E5 E5 E5 E5 | E5 E5 E5 E5'))) check(Number.isInteger(f.bar) && f.text && f.why && f.try !== undefined, f.rule);
});

await test('a phrase without a goal', () => {
    const f = judge(song('E5:4 F5 E5 F5 | E5 F5 E5 F5 | E5 F5 E5 F5 | E5:2. r:4 | E5:4 A5 C6:2 | A5:4 G5 F5 A5 | G5 F5 E5 D5 | C5:1')).find((x) => x.rule === 'no-goal');
    check(f && f.bar === 0 && f.voices[0] === 'Flute', 'the first and not the second');
});

await test('an end that does not close', () => {
    const f = judge(song(GOOD.replace('| C5:1', '| r:4. D5:8 r:2'))).find((x) => x.rule === 'no-close');
    check(f && f.bar === 7, 'in the last bar');
    check(/tonic chord/.test(f.text) && /shorter/.test(f.text) && /between the beats/.test(f.text), f.text);
    check(rules(song(GOOD.replace('G5 F5 E5 D5 | C5:1', 'r:1 | r'))).some((r) => r === 'no-close') || rules(song(GOOD, { harmony: 'C | F | G | C | Am | F | G | G' })).includes('open-end'), 'or stops short');
});

await test('mud, crossing, harmony standing still', () => {
    const low = song(GOOD, { parts: ['Flute', 'Piano', 'Cello', 'Bassoon'], more: (s) => s.put('Cello', line('C3+G3:1 | C3+G3 | r | r | r | r | r | r', { time: TIME }), { bar: 1 }).put('Bassoon', line('E3:1 | E3 | r | r | r | r | r | r', { time: TIME }), { bar: 1 }).put('Piano', line('E2+A3:1 | E2+A3', { time: TIME }), { bar: 1, staff: 1 }) });
    const mud = judge(low).find((f) => f.rule === 'mud');
    check(mud && mud.bar === 0 && mud.count === 2, 'two bars of mud');
    const crossed = song(GOOD, { parts: ['Flute', 'Piano', 'Violin', 'Viola'], more: (s) => s.put('Violin', line('G4:1 | A4 | B4 | C5 | C5 | C4 | B4 | C5', { time: TIME })).put('Viola', line('E4:1 | F4 | G4 | G4 | E4 | A4 | G4 | E4', { time: TIME })) });
    const c = judge(crossed).find((f) => f.rule === 'crossing' && f.voices.includes('Viola') && f.voices.includes('Violin'));
    check(c && c.bar === 5, 'the viola over the violin in bar 6');
    check(rules(song(GOOD, { harmony: 'C | C | C | C | C | C | C | C' })).some((r) => r === 'static-bass' || r === 'static-harmony'), 'one chord');
});

await test('sections that are the same', () => {
    const l = line(GOOD, { time: TIME }), h = hands(chords('C | F | G | C | Am | F | G | C', { time: TIME })), under = figure(h, '0 - 1 2 3 - 2 1', { unit: '1/8' });
    const two = (second) => { const s = new Sheet({ title: 'x', time: TIME, tempo: 100, parts: ['Flute', 'Piano'], bars: 16 }).put(0, l).put(1, under).put(0, second ? l.up('-P8') : l, { bar: 9 }); s.put(1, second ? figure(h, '0 - - - 3 - - -', { unit: '1/8' }) : under, { bar: 9 }).about(9, { rehearsal: 'B' }).dynamics(0, second ? '1 f; 9 p' : '1 mf').dynamics(1, second ? '1 mf; 9 pp' : '1 mp'); return s.score(); };
    const same = two(false);
    eq(sectionsOf(same), [0, 8]);
    const f = judge(same).find((x) => x.rule === 'same-section');
    check(f && f.bar === 8, 'at the second');
    check(!rules(two(true)).includes('same-section'), 'not when it is changed');
    check(!rules(same, { allow: ['same-section'] }).includes('same-section'), 'nor when it is allowed');
});

done('lib/score-for judge');
