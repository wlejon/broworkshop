// Tests for lib/kit/plainly.js: politeness, numbers, units, "it" and one wrong letter.
//
// Run: scripts/validate.sh lib-tests/test_plainly.js

import { done, eq, test, throws } from '/lib/kit/test.js';
import { dayed, heard, Lost, meaning, mended, metric, near, numbered, plainly } from '/lib/kit/plainly.js';

const each = (fn, pairs) => { for (const [a, b] of pairs) eq(fn(a), b, a); };

await test('what is only polite goes, and what is asked stays asked', () => each(plainly, [
    ['Could you please make it brighter?', 'make it brighter'], ['can you add a garage?', 'add a garage'], ['Can you tell me how long the battery will last?', 'how long the battery will last?'],
    ['please put box 1 on the pallet, thanks', 'put box 1 on the pallet'], ["I'd like a shelf for books", 'a shelf for books'], ['I want to know how big it is', 'how big it is?'], ['how big is it?', 'how big is it?'],
    ['I want it longer', 'make it longer'], ['it should be longer', 'make it longer'], ['it is too long', 'make it shorter'], ["it's not bright enough", 'make it brighter'], ['it is too green', 'it is too green'], ['way too fast', 'make it slower'],
    ['can you reach the red box?', 'can you reach the red box?'], ['will it hold 40 kg?', 'will it hold 40 kg?'], ['right 5 cm', 'right 5 cm'], ['Please.', 'Please'], ['ok, now make it wider!', 'make it wider'], ['can I have a red light?', 'a red light'],
]));
await test('numbers in words', () => each(numbered, [
    ['twenty-five boxes', '25 boxes'], ['three and a half inches', '3.5 inches'], ['a dozen eggs', '12 eggs'], ['half a metre', '0.5 metre'], ['the green one', 'the green one'], ['one inch', '1 inch'], ['a metre and a half', '1.5 metre'],
    ['1 1/2 inch', '1.5 inch'], ['3/4" thick', '0.75" thick'], ['on 3/4', 'on 3/4'], ['2\u00bd cups', '2.5 cups'], ['a hundred kilos', '100 kilos'], ['three hundred and fifty', '350'], ['two thousand', '2000'], ['a couple of days', '2 days'],
]));
await test('inches, pounds and cups', () => each(metric, [
    ['3 feet long', '91.44 cm long'], ['5\'6" tall', '167.6 cm tall'], ['6 ft 2 in', '188 cm'], ['2 by 4 inches', '5.08 by 10.16 cm'], ['12 x 24 x 1 inches', '30.48 x 60.96 x 2.54 cm'], ['a 6-foot beam', 'a 182.9 cm beam'], ['20 lbs', '9.072 kg'], ['2 cups', '473.2 mL'],
    ['1200 square feet', '111.5 m2'], ['70 degrees F', '21.11 °C'], ['4 in the kitchen', '4 in the kitchen'], ['4 in wide', '10.16 cm wide'], ['20 cm', '20 cm'],
]));
await test('days', () => {
    // 2026-03-05 is a Thursday.
    each((t) => dayed(t, '2026-03-05'), [['buy paint on Monday', 'buy paint on 2026-03-09'], ['move it to Thursday', 'move it to 2026-03-05'], ['next Thursday', '2026-03-12'], ['last friday', '2026-02-27'], ['by fri', 'by 2026-03-06'], ['3 on Early on mon-fri', '3 on Early on mon-fri'],
        ['tomorrow', '2026-03-06'], ['in 2 weeks', '2026-03-19'], ['2 days ago', '2026-03-03'], ['a month ago', '2026-02-05'], ['due March 20th', 'due 20 March'], ['the 3rd of April', '3 April'], ['by the end of the month', 'by 2026-03-31'], ['may I sit', 'may I sit'], ['add Monday meeting', 'add Monday meeting'], ['it takes 3 days', 'it takes 3 days']]);
    each((t) => dayed(t, '2026-03-05', { past: true }), [['on Monday', 'on 2026-03-02'], ['on Friday', 'on 2026-02-27'], ['next Friday', '2026-03-06'], ['yesterday', '2026-03-04']]);
});
await test('it', () => each((t) => meaning(t, 'box 2'), [['put it on the table', 'put box 2 on the table'], ['how heavy is it', 'how heavy is box 2'], ['move that to the left', 'move box 2 to the left'], ['that box', 'that box']]));
await test('one wrong letter in a known word', () => {
    eq([near('kichen', 'kitchen'), near('ktichen', 'kitchen'), near('kitten', 'kitchen')], [true, true, false]);
    eq(mended('pik up box 1', ['pick up the red box', 'pink']).text, 'pick up box 1');
    eq(mended('make the kichen bigger', ['kitchen', 'bedroom']).text, 'make the kitchen bigger'); eq(mended('two windws', ['window', 'windows']).text, 'two windows');
    eq(mended('make the kitchen bigger', ['kitchen']), null); eq(mended('a male lamp', ['make', 'lamp']).text, 'a make lamp'); eq(mended('take the lift', ['light', 'gift']), null, 'a common word stays'); eq(mended('a lams', ['lamp', 'lamb', 'lame']), null, 'two may be meant');
    const read = (t) => { if (!/kitchen/.test(t)) throw new Lost(t, 'Try the kitchen.'); return 'done'; };
    eq(heard('Please paint the kichen', read, { known: ['kitchen'] }), { got: 'done', took: '\u201ckichen\u201d was read as \u201ckitchen\u201d.', text: 'paint the kitchen' }); throws(() => heard('dance', read, { known: ['kitchen'] }), /Not understood: \u201cdance\u201d\. Try/);
});
done('plainly');
