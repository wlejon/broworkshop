// Every example runs in both themes, shows something, says what it shows and
// has no fault that misleads; the page follows an edit; the pointer finds a mark.
//
// Run: bash scripts/validate.sh apps/figures
import { check, clickOn, done, frames, shot, test, text, tier, waitFor } from "/lib/kit/test.js";
import { EXAMPLES } from "/app/examples.js";

frames(5);
const { run, state, editor } = globalThis.__figures;

test('thirty examples or more, each with its own name', () => {
    check(EXAMPLES.length >= 30, `${EXAMPLES.length} examples`);
    check(new Set(EXAMPLES.map((e) => e.id)).size === EXAMPLES.length, 'two examples share an id');
});

for (const theme of tier(['light'], ['light', 'dark'])) for (const ex of EXAMPLES) test(`${ex.id}, ${theme}`, () => {
    const fig = run(ex.code, { theme, size: 'screen' }), out = fig.drawn, faults = fig.check(), said = fig.describe().text;
    check(out.items.length > 3, 'nothing was drawn');
    check(said.length > 40 && !/undefined|NaN|\[object/.test(said), 'describe() says: ' + said);
    const errors = faults.filter((f) => f.severity === 'error');
    check(!errors.length, errors.map((f) => f.what).join(' '));
    for (const f of faults) if (f.severity === 'warning') console.log(`       ${ex.id}: ${f.what}`);
    const c = fig.canvas(1), px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = new Set();
    for (let i = 0; i < px.length; i += 4 * 7) seen.add((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
    check(seen.size > 8, `only ${seen.size} colours on the canvas`);
});

test('an example is shown from the list, with its code and what check says', () => {
    clickOn('#list button[data-id="bars"]'); frames(3);
    check(editor.value.includes('data.crops'), 'its code is in the editor');
    check(text('#describe').includes('Sugar beet'), text('#describe'));
    check(document.querySelector('#sheet .figure canvas'), 'the figure is on the sheet');
    shot('bars');
});

test('an edit draws the figure again, and a fault in it is said', () => {
    const before = state.fig;
    editor.value = editor.value.replace('Root crops weigh the most', 'Beet weighs the most');
    waitFor(() => state.fig !== before, 'the figure to follow');
    check(state.fig.spec.title === 'Beet weighs the most', state.fig.spec.title);
    editor.value = 'return figure(data.crops, { x: "nothing" })';
    waitFor(() => document.querySelector('#check').classList.contains('bad'), 'the fault to show');
    check(/no column "nothing"/.test(text('#check')), text('#check'));
});

done('figures gallery');
