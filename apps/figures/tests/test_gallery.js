// Every example runs in both themes, shows something, says what it shows and has
// no fault that misleads; a table becomes a figure; the controls and the code are
// one; undo goes back over both; a saved figure is the same when opened again.
//
// Run: bash scripts/validate.sh apps/figures
import { check, clickOn, done, eq, frames, q, setValue, shot, test, text, tier, typeInto, waitFor } from "/lib/kit/test.js";
import { Call } from "/app/call.js";
import { EXAMPLES } from "/app/examples.js";
import { KINDS } from "/app/kinds.js";
import { renamed } from "/app/table.js";

frames(5);
const { run, state, editor, show, openPath } = globalThis.__figures, fs = require('fs'), os = require('os'), path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'figures-')), csv = path.join(dir, 'sales.csv');
const key = (k, o) => { keyDown(k, o); keyUp(k, o); frames(2); };
fs.writeFileSync(csv, 'month,shop,sales,visitors\n' + ['Harbour', 'Station'].flatMap((s, k) => Array.from({ length: 6 }, (_, m) => `2025-0${m + 1}-01,${s},${1000 * (k + 1) + 130 * m * m},${300 + 40 * m + 90 * k}`)).join('\n') + '\n');

test('thirty examples or more, each with its own name and picture', () => {
    check(EXAMPLES.length >= 30, `${EXAMPLES.length} examples`);
    check(new Set(EXAMPLES.map((e) => e.id)).size === EXAMPLES.length, 'two examples share an id');
    for (const im of document.querySelectorAll('#wall img')) check(fs.existsSync(`apps/figures/small/${im.src.split('/').pop()}`) || im.naturalWidth > 0, `no picture ${im.src}`);
});

for (const theme of tier(['light'], ['light', 'dark'])) for (const ex of EXAMPLES) test(`${ex.id}, ${theme}`, () => {
    const code = theme === 'light' ? ex.code : new Call(ex.code).set('theme', "'dark'"), fig = run(code), out = fig.drawn, faults = fig.check(), said = fig.describe().text;
    if (theme === 'dark') eq(fig.spec.theme, 'dark');
    check(out.items.length > 3, 'nothing was drawn');
    check(said.length > 40 && !/undefined|NaN|\[object/.test(said), 'describe() says: ' + said);
    const errors = faults.filter((f) => f.severity === 'error');
    check(!errors.length, errors.map((f) => f.what).join(' '));
    for (const f of faults) if (f.severity === 'warning') console.log(`       ${ex.id}: ${f.what}`);
    const c = fig.canvas(1), px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = new Set();
    for (let i = 0; i < px.length; i += 4 * 7) seen.add((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
    check(seen.size > 8, `only ${seen.size} colours on the canvas`);
});

test('one option is changed in the text, and nothing else', () => {
    const code = "// figure( not this\nconst t = 'figure(';\nreturn figure(t, {\n  x: 'a', // across\n  title: 'It\\'s, {so}',\n  marks: [dot({ r: 2 }), text({ text: `a${1}` })],\n});";
    const c = new Call(code);
    eq(c.plain('title'), "It's, {so}"); eq(c.plain(['x', 'value']), 'a'); eq(c.marks.map((m) => m.name).join(), 'dot,text');
    eq(c.set(['x', 'label'], "'A'"), code.replace("x: 'a'", "x: { value: 'a', label: 'A' }"));
    eq(c.set('title', null), code.replace("  title: 'It\\'s, {so}',\n", ''));
    eq(c.set('theme', "'dark'"), code.replace('` })],', "` })],\n  theme: 'dark',"));
    eq(new Call('return figure(rows, {});').set('x', "'a'"), "return figure(rows, { x: 'a' });");
    eq(new Call('return figure(rows, { x: 1, y: 2 });').set('y', null), 'return figure(rows, { x: 1 });');
});

test('an example is taken from the wall, with its code and what is said of it', () => {
    clickOn('#wall [data-id="bars"]'); frames(3);
    check(editor.value.includes('data.crops'), 'its code is in the editor');
    check(text('#describe').includes('Sugar beet'), text('#describe'));
    check(q('#on .figure canvas'), 'the figure is on the sheet');
    check(q('#kinds [data-kind=bar]').classList.contains('active'), 'bars are marked');
    shot('bars');
});

test('an edit draws the figure again, and a fault in it is said', () => {
    const before = state.fig;
    editor.value = editor.value.replace('Root crops weigh the most', 'Beet weighs the most');
    waitFor(() => state.fig !== before, 'the figure to follow');
    eq(state.fig.spec.title, 'Beet weighs the most'); eq(q('#text-title').value, 'Beet weighs the most');
    const good = state.fig;
    editor.value = 'return figure(data.crops, { x: "nothing" })';
    waitFor(() => !q('#wrong').hidden, 'the fault to show');
    check(/no column "nothing"/.test(text('#wrong')), text('#wrong')); check(state.fig === good, 'the last good figure stays');
});

test('columns beside each other are series beside each other', () => {
    let copied = false;
    navigator.clipboard.writeText('Month\tBakery\tCafé\tStaff\nJan\t1,204\t890\t4\nFeb\t1,310\t940\t4\nMar\t1,480\t1,105\t5\nApr\t1,390\t1,220\t5\nMay\t1,612\t1,408\t6\n').then(() => { copied = true; });
    waitFor(() => copied, 'the cells');
    clickOn('#paste');
    waitFor(() => state.name === 'Pasted table', 'the figure');
    frames(3);
    const c = () => new Call(state.code), chip = (name) => [...document.querySelectorAll('.beside button')].find((b) => b.textContent.endsWith(name));
    eq([c().names('x'), c().names('y'), c().marks[0].name], [['Month'], ['Bakery', 'Café'], 'line'], 'Staff is of another size');
    check(!state.fig.check().some((f) => f.severity !== 'note' && f.id !== 'no-title'), state.fig.check().text);
    clickOn('#kinds [data-kind=bar]'); frames(2);
    eq([c().names('y'), c().get('marks')], [['Bakery', 'Café'], "[bar({ layout: 'dodge' })]"]);
    clickOn(chip('Café')); frames(2);
    eq(c().names('y'), ['Bakery']);
    clickOn(chip('Staff')); frames(2);
    eq(c().names('y'), ['Bakery', 'Staff']);
    clickOn('#kinds [data-kind=pie]'); frames(2);
    check(q('#wrong').hidden, text('#wrong')); eq(c().names('y'), ['Bakery'], 'a ring has one');
});

test('a table becomes a figure, of every kind there is', () => {
    openPath(csv); frames(3);
    eq(new Call(state.code).marks[0].name, 'line'); eq(q('#field-x').value, 'month'); eq(q('#field-y').value, 'sales'); eq(q('#field-color').value, 'shop');
    const first = state.code;
    for (const k of KINDS) {
        clickOn(`#kinds [data-kind=${k.id}]`); frames(2);
        check(q('#wrong').hidden, `${k.id}: ${text('#wrong')}`); eq(new Call(state.code).marks[0].name, k.id);
        const errors = state.fig.check().filter((f) => f.severity === 'error');
        check(!errors.length, `${k.id}: ${errors.map((f) => f.what).join(' ')}`);
    }
    while (!q('#undo').disabled) clickOn('#undo');
    eq(state.code, first);
});

test('a title is typed in one step; colours and the log axis are chosen', () => {
    typeInto('#text-title', 'Two shops'); frames(2); eq(state.fig.spec.title, 'Two shops');
    clickOn('#undo'); eq(state.fig.spec.title, undefined); clickOn('#redo'); eq(state.fig.spec.title, 'Two shops');
    clickOn('#log-y'); eq(state.fig.spec.y.type, 'log'); setValue('#field-color', ''); eq(state.fig.spec.color, undefined);
    shot('controls');
});

test('the table is changed in its cells, and an empty row is no part of the figure', () => {
    clickOn('#tabs [data-tab=data]'); frames(4);
    clickOn('#add-row'); frames(2); eq(state.rows.get('shop').length, 13); eq(state.fig.prepared.table.n, 12);
    textInput('2025-07-01'); key('Enter'); eq(state.rows.get('month')[12], '2025-07-01'); eq(state.fig.prepared.table.n, 13);
    clickOn('#undo'); clickOn('#undo'); eq(state.rows.get('shop').length, 12);
    clickOn('#tabs [data-tab=chart]');
});

test('columns named by years keep their place, are renamed in a list, and become rows', () => {
    const mine = csv.replace('sales', 'rents'), was = csv;
    fs.writeFileSync(mine, 'City,2023,2024,2025\nOslo,1420,1510,1595\nBergen,1130,1190,1240\n'); openPath(mine); frames(3);
    eq([...state.rows.keys()], ['City', '2023', '2024', '2025']); eq(new Call(state.code).names('y'), ['2023', '2024', '2025']);
    typeInto('#text-title', 'Rents'); clickOn('#tabs [data-tab=data]'); frames(4); clickOn('#turn'); frames(3);
    eq([...state.rows.keys()], ['Year', 'Oslo', 'Bergen']); eq([...state.rows.get('Year')], [2023, 2024, 2025]); eq(state.rows.get('Bergen'), [1130, 1190, 1240]);
    eq(state.fig.spec.title, 'Rents'); eq(new Call(state.code).marks[0].name, 'line'); eq(new Call(state.code).names('y'), ['Oslo', 'Bergen']); shot('turned');
    eq(new Call(renamed(state.code, 'Oslo', 'Oslo west')).names('y'), ['Oslo west', 'Bergen']);
    clickOn('#undo'); eq([...state.rows.keys()], ['City', '2023', '2024', '2025']); clickOn('#tabs [data-tab=chart]');
    openPath(was); frames(3);
});

test('a figure is saved with its table, opened again, and exported', () => {
    const file = path.join(dir, 'mine.figure'), png = path.join(dir, 'mine.png');
    setPickedFiles(file); key('s', { ctrlKey: true }); waitFor(() => fs.existsSync(file), 'the file');
    const code = state.code;
    show('bars'); openPath(file); eq(state.code, code); eq(state.rows.get('month')[0], '2025-01-01'); eq(state.fig.prepared.table.n, 12);
    setPickedFiles(png); clickOn('#export'); clickOn('#menu .row'); waitFor(() => fs.existsSync(png), 'the picture');
    check(fs.statSync(png).size > 10000, 'the picture is empty');
});

fs.rmSync(dir, { recursive: true });
done('figures');
