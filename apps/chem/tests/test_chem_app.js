// The page as a person uses it: molecules drawn with the mouse and keys, or said in words; the model, the facts and the spectra
// that light one another; reactions balanced and counted; files written and read again; and `chem`, for agents.
//
// Run: bash scripts/validate.sh apps/chem
import { check, clickOn, done, eq, frames, near, press, setValue, shot, test, text, throws, typeInto, waitFor } from '/lib/kit/test.js';
import { sameMolecule, smiles } from '/lib/chem/index.js';
import { amountsIn, elementOf, understand } from '/app/words.js';

const { desk, paper, space, plot } = globalThis.__chem, { chem } = globalThis;
const fs = require('fs'), path = require('path'), dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'bro-chem-'));
const settled = () => { waitFor(() => !desk.busy && (desk.slow || !desk.sketch.size), 'the name and the model', 120000); frames(4); };
const is = (s) => check(sameMolecule(desk.sketch.molecule, smiles(s)), `${s} was wanted, there is ${desk.sketch.molecule.source}`);
const tell = (s) => { typeInto('#words', s); clickOn('#doit'); waitFor(() => document.querySelectorAll('#log > div:first-child p').length > 1 && text('#log > div:first-child').startsWith(s), s); frames(2); return text('#log > div:first-child'); };
const tool = (name) => clickOn(`[data-tool="${name}"]`), at = (what) => { mouseMove(...paper.page(what)); frames(1); return paper.page(what); }, on = (what) => { click(...at(what)); frames(1); };
const drag = (from, to) => { mouseMove(...from); mouseDown(...from); frames(1); mouseMove((from[0] + to[0]) / 2, (from[1] + to[1]) / 2); frames(1); mouseMove(...to); frames(1); mouseUp(...to); frames(2); };
const middle = () => { const r = document.querySelector('#sheet').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, away = () => { mouseMove(5, 5); frames(1); };
const bondOf = (a, b) => ({ bond: desk.sketch.bondOf(a, b) });

settled();

await test('it begins with aspirin: drawing, model, facts, spectrum', () => {
    is('CC(=O)Oc1ccccc1C(=O)O'); eq(text('#formula'), 'C9H8O4'); check(/acetyloxy/i.test(text('#name')), text('#name')); check(/180\.1/.test(text('#side')), text('#side')); eq(space.balls.length, 21); check(/usual lengths and angles/.test(text('#modelsays')), text('#modelsays'));
    check(document.querySelectorAll('#peaks button').length >= 5, 'peaks'); check(/increments/.test(text('#unsure')), text('#unsure')); frames(20); shot('first');
});
await test('drawn with the mouse: a ring, bonds, an atom, a charge, erased, undone', () => {
    clickOn('#fresh'); eq(desk.sketch.size, 0); check(/Nothing is drawn/.test(text('#side')), 'nothing');
    tool('benzene'); click(...middle()); frames(1); is('c1ccccc1'); tool('single'); on({ atom: 0 }); is('Cc1ccccc1');
    tool('O'); on({ atom: 6 }); is('Oc1ccccc1'); tool('N'); const [x, y] = paper.page({ atom: 2 }), far = paper.page({ atom: 5 }), [cx, cy] = [(x + far[0]) / 2, (y + far[1]) / 2]; drag([x, y], [x + (x - cx) * 0.8, y + (y - cy) * 0.8]); is('Oc1cccc(N)c1');
    tool('plus'); on({ atom: 7 }); is('Oc1cccc([NH3+])c1'); away(); frames(3); shot('drawn'); tool('erase'); on({ atom: 7 }); is('Oc1ccccc1'); clickOn('#undo'); clickOn('#undo'); is('Oc1cccc(N)c1'); clickOn('#redo'); is('Oc1cccc([NH3+])c1');
});
await test('bonds in turn: single, double, triple, as far as their atoms allow', () => {
    clickOn('#fresh'); tool('single'); click(...middle()); frames(1); is('CC'); on(bondOf(0, 1)); is('C=C'); on(bondOf(0, 1)); is('C#C'); on(bondOf(0, 1)); is('CC');
    tool('O'); on({ atom: 1 }); is('CO'); tool('single'); on(bondOf(0, 1)); is('C=O'); on(bondOf(0, 1)); is('CO');
    tool('triple'); on(bondOf(0, 1)); check(/Oxygen 2 has 3 bonds/.test(text('#side')), text('#side')); check(/more bonds/.test(text('#modelsays')), text('#modelsays')); away(); shot('wrong'); clickOn('#undo');
});
await test('with keys, for what is under the mouse', () => {
    chem.draw('CCC'); frames(1); at({ atom: 2 }); press('o'); is('CCO'); press('n'); is('CCN'); at({ atom: 0 }); press('a'); is('NCc1ccccc1'); at(bondOf(1, 2)); press('2'); is('N=Cc1ccccc1'); clickOn('#undo'); at({ atom: 2 }); press('Delete'); is('Cc1ccccc1'); away(); press('s'); eq(paper.tool[0], 'S'); press('Escape'); eq(paper.tool[0], 'move');
});
await test('wedges say R and S; the mirror image is the other', () => {
    chem.draw('CC(N)C(=O)O'); frames(1); check(/not said/.test(text('#side')), text('#side')); tool('wedge'); on(bondOf(1, 2)); const hand = () => chem.facts().centres[0].hand, first = hand(); check(/^[RS]$/.test(first), first);
    tool('hashed'); on(bondOf(1, 2)); check(hand() !== first && /^[RS]$/.test(hand()), hand()); settled(); check(/^\(2[RS]\)/i.test(text('#name')), text('#name')); away(); frames(10); shot('wedge'); const now = hand(); chem.say('mirror'); check(hand() !== now, 'mirrored'); clickOn('#tools .wide'); check(hand() !== now, 'laid out anew it keeps its hand');
});
await test('atoms are moved, and joined where they meet', () => { chem.draw('CCCCC'); frames(1); tool('move'); const a = paper.page({ atom: 0 }), before = desk.sketch.atoms[0].y; drag(a, [a[0], a[1] - 40]); check(desk.sketch.atoms[0].y > before + 0.4, 'moved'); is('CCCCC'); drag(paper.page({ atom: 0 }), paper.page({ atom: 4 })); is('C1CCC1'); chem.say('clean up'); is('C1CCC1'); });
await test('sentences are taken apart, or refused', () => {
    eq(understand('replace atom 3 by nitrogen'), { do: 'atom', at: 3, change: { el: 'N' } }); eq(understand('put a nitro group on atom 4').do, 'attach'); eq(understand('charge atom 2 +'), { do: 'atom', at: 2, change: { charge: 1 } }); eq(understand('make bond 2-3 double'), { do: 'bond', a: 2, b: 3, change: { order: 2, wedge: '' } });
    eq(understand('carbon nmr of ethyl acetate'), { do: 'spectrum', kind: '13C', of: 'ethyl acetate' }); eq(understand('show the ester', ['ester', 'phenol']), { do: 'light', group: 'ester' }); eq(understand('how many moles is 5 g?'), { do: 'convert', amount: '5 g' }); eq(understand('draw aspirin'), { do: 'draw', text: 'aspirin' }); eq(understand('C#N').do, 'draw');
    eq(understand('ethanol + O2 ->[Cu; heat for 2 h] acetaldehyde + water with 5 g ethanol and 3 g of O2'), { do: 'react', text: 'ethanol + O2 ->[Cu; heat for 2 h] acetaldehyde + water', given: { ethanol: '5 g', O2: '3 g' }, at: 1 }); eq(amountsIn('10 g of aspirin at 80 %'), { given: { aspirin: '10 g' }, at: 0.8 }); eq(amountsIn('25 mL of 0.1 mol/L NaOH, 8 ml acetic anhydride at 1.08 g/mL').given, { NaOH: '25 mL of 0.1 mol/L', 'acetic anhydride': '8 mL at 1.08 g/mL' });
    eq([elementOf('chlorine'), elementOf('na'), elementOf('ester')], ['Cl', 'Na', null]); for (const s of ['make aspirin', 'how do I make aspirin?', 'synthesis of aspirin']) throws(() => understand(s), /does not say how/);
});
await test('said in words: names, SMILES, formulas, changes, questions', () => {
    check(/194\.19/.test(tell('caffeine')), 'its mass'); is('Cn1cnc2c1c(=O)n(C)c(=O)n2C'); settled(); frames(20); shot('caffeine'); tell('toluene'); check(/nitro was put on atom/i.test(tell('put nitro on atom 5')), 'a group'); is('Cc1ccc([N+](=O)[O-])cc1');
    check(/does not say how the atoms are joined/.test(tell('formula C4H10O')), 'a formula alone'); check(/methanol|SMILES/.test(tell('CO')), 'read as SMILES'); check(/water/.test(tell('H2O')), 'water'); is('O');
    tell('paracetamol'); check(/mol/.test(tell('how many moles is 5 g?')), 'moles'); check(/not a value for this molecule/.test(tell('what is its pKa?')), 'a range'); check(/phenol/i.test(tell('where is the phenol?')) && desk.lit.size === 1, 'lit'); shot('lit');
    const no = tell('gribblyfoo'); check(/Not understood/.test(no) && document.querySelector('#log .refused .bad'), no); check(/does not say how/.test(tell('make aspirin')), 'refused'); is('CC(=O)Nc1ccc(O)cc1');
});
await test('peaks light their atoms, and atoms their peaks, in every picture', () => {
    chem.draw('CC(=O)OCC'); setValue('#turning', false); clickOn('#tab-1H'); settled(); const { spectrum } = plot; eq(spectrum.peaks.length, 3);
    for (const p of spectrum.peaks) { mouseMove(...plot.page(p.letter)); frames(1); eq([...desk.lit].sort(), p.atoms.slice().sort(), p.letter); check(space.balls.filter((b) => b.lit && b.atom.el !== 'H').length === p.atoms.length, 'in the model'); eq(document.querySelectorAll('#peaks button.lit').length, 1); }
    shot('peak'); away(); eq(desk.lit.size, 0); at({ atom: 0 }); const lit = Array.from(document.querySelectorAll('#peaks button.lit')); eq(lit.length, 1); check(lit[0].textContent.includes('3H'), lit[0].textContent); away();
    mouseMove(...space.page(0)); frames(1); eq(desk.lit.size, 1, 'pointed at in the model'); away(); setValue('#turning', true);
});
await test('all spectra, each with what it rests on', () => { chem.draw('butan-2-one'); for (const kind of ['1H', '13C', 'IR', 'MS']) { clickOn(`#tab-${kind}`); frames(2); check(plot.spectrum && plot.spectrum.kind === kind, kind); check(text('#unsure').length > 40, kind); shot(`spectrum-${kind}`); } clickOn('#tab-MS'); chem.draw('[Na+].[Cl-]'); check(/No spectrum/.test(text('#unsure')), text('#unsure')); chem.undo(); });
await test('a reaction: balanced, drawn, counted, with what limits', () => {
    clickOn('#tab-react'); typeInto('#reacts', 'salicylic acid + acetic anhydride -> aspirin + acetic acid'); clickOn('#work'); frames(2); const cell = (r, c) => text(`#amounts tr:nth-child(${r + 1}) td:nth-child(${c})`), give = (r, v) => { setValue(`#amounts tr:nth-child(${r + 1}) input`, v); frames(1); };
    eq(document.querySelectorAll('#amounts tr').length, 5); check(document.querySelector('#scheme'), 'a scheme'); give(1, '5 g'); give(2, '8 mL'); check(/Salicylic acid runs out first/.test(text('#outcome')), text('#outcome')); check(/small table of rounded densities/.test(text('#outcome')), 'said where the density is from'); near(Number(cell(3, 5)), 6.52, 0.02); give(3, '5.2 g'); check(/yield of aspirin is 79\.\d %/.test(text('#outcome')), text('#outcome')); check(/not known here/.test(text('#outcome')), 'what it cannot say'); shot('reaction');
    clickOn('#how'); check(document.querySelectorAll('.work math').length > 4, 'the steps'); shot('worked'); give(1, 'plenty'); check(document.querySelector('#outcome .bad'), 'no amount'); clickOn('#undo'); check(!document.querySelector('#outcome .bad'), 'undone');
    clickOn('#amounts tr:nth-child(4) button'); is('CC(=O)Oc1ccccc1C(=O)O');
    const said = tell('ethanol + acetic acid ->[H2SO4] ethyl acetate for 10 g ethyl acetate at 60 %'); check(/Water was added/.test(said) && /8\.7\d? g ethanol/.test(said), said); shot('esterification'); check(/does not balance/.test(tell('ethanol -> benzene')), 'no balance');
    const long = tell('Fe2O3 + CO -> Fe + CO2 with 100 g Fe2O3'); check(/69\.9 g Fe/.test(long), long);
});
await test('written, and read again', () => {
    chem.draw('N[C@@H](C)C(=O)O'); settled(); const file = (n) => path.join(dir, n), size = (n) => fs.statSync(file(n)).size;
    for (const n of ['m.svg', 'm.png', 'm.pdf', 'm.mol', 'm.smi']) chem.save(file(n)); check(/^<svg/.test(fs.readFileSync(file('m.svg'), 'utf8')), 'SVG'); check(fs.readFileSync(file('m.pdf')).slice(0, 5).toString() === '%PDF-', 'PDF'); check(size('m.png') > 1000, 'PNG');
    chem.save(file('model.mol'), 'model'); chem.save(file('model.png'), 'model'); check(size('model.png') > 3000, 'the model'); chem.spectrum('13C'); chem.save(file('s.svg'), 'spectrum'); chem.save(file('r.pdf'), 'scheme'); check(size('s.svg') > 2000 && size('r.pdf') > 1000, 'spectrum and scheme');
    for (const n of ['m.mol', 'm.smi']) { clickOn('#fresh'); chem.open(file(n)); is('N[C@@H](C)C(=O)O'); } chem.open(file('model.mol')); check(sameMolecule(desk.sketch.molecule, smiles('NC(C)C(=O)O')), 'from the model'); throws(() => chem.save(file('m.xyz')), /saved as/);
});
await test('an agent draws, asks, counts and looks', () => {
    check(/60\./.test(chem.draw('CC(C)O')), 'its mass'); eq(chem.molecule.formula.hill, 'C3H8O'); chem.setAtom(4, { el: 'N' }); is('CC(N)C'); chem.grow(4); is('CC(NC)C'); throws(() => chem.setAtom(9, { el: 'O' }), /no atom 9/); chem.draw(chem.data()); is('CC(NC)C'); chem.light(1, 2); eq([...desk.lit], [0, 1]);
    eq(chem.react('Al + Fe2O3 -> Al2O3 + Fe', { Al: '10 g', Fe2O3: '30 g' }).limiting, ['Al']); check(/C4H11N|C₄H₁₁N/.test(chem.describe()), chem.describe()); throws(() => chem.ask('will it rain?'), /No answer/); chem.undo(); chem.redo();
});
await test('large and crowded ones', () => { for (const [n, s] of [['morphine', 'CN1CC[C@]23[C@H]4[C@H]1Cc5c2c(c(cc5)O)O[C@H]3[C@H](C=C4)O'], ['glucose', 'OC[C@H]1OC(O)[C@H](O)[C@@H](O)[C@@H]1O'], ['naproxen', 'C[C@@H](c1ccc2cc(ccc2c1)OC)C(=O)O']]) { chem.draw(s); chem.spectrum('1H'); away(); settled(); check(desk.slow.model.fair, `${n}: ${desk.slow.model.why}`); frames(20); shot(n); } });

fs.rmSync(dir, { recursive: true, force: true });
done('chem');
