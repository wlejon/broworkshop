# chem

Chemistry as a school or a lab asks for it: formulas, balanced equations, amounts, pH, and molecules drawn from SMILES. Counting is exact (fractions and whole numbers of `lib/algebra`), and answers come with a `check` and with `steps()` in the form `{ tex, why, check }` that `lib/algebra` uses.

```js
import { balance, buffer, drawMolecule, formula, functionalGroups, moleculeSVG, react, smiles, solution } from '/lib/chem/index.js';

formula('CuSO4.5H2O').weight.toNumber();                                  // 249.677
String(balance('MnO4- + Fe2+ + H+ -> Mn2+ + Fe3+ + H2O').value);          // MnO₄⁻ + 5 Fe²⁺ + 8 H⁺ → Mn²⁺ + 5 Fe³⁺ + 4 H₂O
react('Al + Fe2O3 -> Al2O3 + Fe', { Al: '10 g', Fe2O3: '30 g' }).limiting; // [Al]
solution({ CH3COOH: '0.1 mol/L', NaCH3COO: '0.05 mol/L' }).pH;             // 4.46
moleculeSVG(drawMolecule(smiles('CC(=O)Oc1ccccc1C(=O)O')));
```

What is wrong in a text throws a `ChemError` with `reason`, `source` and `at`.

## Formulas

| | |
|---|---|
| `formula(text)` | a `Formula`: `Fe2(SO4)3`, `CuSO4.5H2O`, `[Cu(NH3)4]2+`, `SO4^2-`, `[13C]H4`, `D2O`, `NaCl(aq)`, `e-`; small and raised digits are read too |
| `.counts` `.count(el)` `.elements` `.charge` `.state` | what is in it (`counts` holds exact fractions, isotopes apart as `13C`) |
| `.weight` `.molarMass` `.composition` `.rough` | g/mol as an exact fraction, as a quantity, the part of each element in the mass, and whether a weight is only a mass number |
| `.toText()` `.toString()` `.toTex()` `.toHTML()` `.hill` `.same(f)` | written; `toText` can be read again |
| `fromCounts({ C: 2, H: 6, O: 1 }, charge)` | a formula from numbers |
| `oxidationStates(f)` | `{ Mn: 7, O: -2 }` by the school's rules, null where they do not settle it; averages, so 8/3 for the iron of Fe3O4 |

A charge after `^` or a space is certain. Without it `Fe3+` is Fe³⁺, `NO3-` is NO₃⁻, `SO42-` is SO₄²⁻ and `O2-` is oxide.

## Equations and amounts

| | |
|---|---|
| `balance(text, { medium })` | `{ value, check, steps(), ways }`. `medium` `'acid'` or `'base'` lets water and H⁺ or OH⁻ come in. Where several sets of numbers balance it, `ways` holds the simplest reactions it is made of; `value` is the smallest set with everything in it if that is simpler than each of them, else null |
| `Reaction` | `left`, `right`, `coefficient(f)`, `redox` (which atoms change their state), `toText()`, `toString()`, `toTex()` |
| `react(equation, { Al: '10 g', ... }, { T, p })` | `{ reaction, limiting, extent, rows, yield, check, steps() }`. Amounts are masses, moles, `25 mL of 0.1 mol/L`, or volumes of a gas with `T` and `p`. A product given beside reactants is what was got |
| `molesOf(f, amount, { T, p })` | one amount in moles |
| `empirical({ C: 40, H: 6.7, O: 53.3 }, molarMass)` | the simplest formula of an analysis, and the molecule's |

## pH

`solution(solutes, { acids, Kw })` gives `{ pH, h, oh, species, ionicStrength, check, steps() }`. The solutes are strong acids and bases, salts, and the acids and bases of the table `ACIDS` by formula or name; `acids: { C9H8O4: 3.49 }` adds others by the formula of the acid. Nothing is left out: the whole balance of charges is solved, water included. It only rises with [H⁺], so it has one root, and that root is settled by exact fractions on both sides of it (`check` is `proved`).

| | |
|---|---|
| `titration(sample, volume, titrant, { upTo, count, acids })` | `{ points, equivalence, at(V) }`, volumes in litres |
| `buffer(name, { pH, total })` | how much of the acid and its base make that pH |

Constants are for 25 °C and dilute solutions, and concentrations stand for activities: at an ionic strength above about 0.1 mol/L a measured pH differs by some tenths. Metal ions that act as acids (Al³⁺, Fe³⁺) and precipitates are not covered.

## Molecules

| | |
|---|---|
| `smiles(text)` | a `Molecule`: `atoms`, `bonds`, `near`, `rings` (a smallest set), `pieces`, `formula`, `charge` |
| `functionalGroups(m)` `groupNames(m)` | `[{ name, atoms }]`, and the same in one line |
| `drawMolecule(m, { bond, width, height, mark })` | a skeletal formula as shapes; `mark` sets off atoms, or a functional group by name |
| `moleculeCanvas` `moleculeSVG` `paintMolecule` | the drawing on a canvas, as a file, on a context |
| `place(m)` | the positions alone, bonds of length 1 |
| `toSMILES(m)` | a SMILES that reads back as the same molecule; not a canonical one |
| `sameMolecule(a, b, { hands })` | whether two are one, however written; with `hands: false` but for their arrangement in space |
| `handOf(m, i)` `sideOf(m, mark)` | `'R'` or `'S'` for an atom, `'E'` or `'Z'` for one of `sideMarks(m)`; null where two neighbours are equal |

Aromatic rings are drawn with alternating double bonds. Centres written with `@` get a wedge or a hashed bond, and `/` and `\` are kept outside of rings. Norbornane, bicyclo[2.2.2]octane, tropane's skeleton, adamantane, cubane and morphinan (morphine, codeine), with any elements in them, stand in perspective: a bond that passes behind another is open there, and where the picture itself shows the hand of a bridgehead it gets no wedge.

## Names

```js
moleculeOf('ethyl (2E)-but-2-enoate').formula.hill;         // C6H10O2
nameOf(smiles('CC(=O)Oc1ccccc1C(=O)O')).name;               // 2-(acetyloxy)benzoic acid
molecule('caffeine'); molecule('CCO');                      // a name or a SMILES
```

`moleculeOf(name)` reads chains to 30 carbons, rings, bicyclo and spiro skeletons, the ring systems of `RINGS` in `nomen.js`, double and triple bonds, the usual prefixes and suffixes, groups in brackets, `N-` places, R/S and E/Z, esters, salts of acids with alkali metals, anhydrides, halides, ethers and ketones of two words, and the common names in `nomen.js`. A name is built in every way it can be read, missing numbers at every place; when that gives more than one molecule it is refused, as dichlorobenzene is.

`nameOf(m)` gives `{ name, check }`. The name is read back, and only one that gives the same molecule is returned (`check` is `proved`). That proves the name fits this molecule and no other here; it does not prove that it is the name IUPAC prefers. Refused with a reason are ions and salts, isotopes, silicon, phosphorus and metals, ring systems outside of the table (purines, steroids), and centres told apart only by the hands of others. R/S and E/Z go by atomic numbers alone.

## Schemes

```js
moleculeSVG(scheme('salicylic acid + acetic anhydride ->[H2SO4][85 °C, 15 min] aspirin as aspirin (82%) + acetic acid', { width: 800 }));
```

Substances stand between ` + ` and arrows (`->`, `<=>`, `<->`, `=>`), each a name, a SMILES, a formula or a `"text"` written as it is; a number before one, ` as caption` and `(82%)` behind it. The first brackets at an arrow go over it, the second under it, `;` begins a new line there. `scheme` gives a drawing like `drawMolecule`'s, in as many rows as `width` asks for; `readScheme` gives the parts. Schemes are drawn as written: whether they balance is for `balance`.

## Spectra

```js
const s = protonNMR(molecule('ethyl acetate'));
s.peaks.map((p) => peakText('1H', p));                       // 4.10 (q, J = 7.1 Hz, 2H), 2.05 (s, 3H), 1.26 (t, J = 7.1 Hz, 3H)
moleculeSVG(drawSpectrum(s, { show: 'a' }));                 // the atoms of peak a set off
whichOf({ '1H': '3.71 (s, 8H)' }, ['ethyl acetate', '1,4-dioxane']).best.candidate;   // 1,4-dioxane
```

| | |
|---|---|
| `protonNMR(m, { mhz })` | signals with shift, protons, couplings and lines (400 MHz unless said). An ion is refused, here and by `carbonNMR`: the tables have no charged groups |
| `carbonNMR(m)` | signals with shift, number of carbons and `C`, `CH`, `CH2` or `CH3` |
| `infrared(m)` | the bands of its groups: `from`, `to`, `at`, `strength`, `name` |
| `massSpectrum(m)` | electron impact: the molecule's own peak, main fragments, their isotopes; `base` is the highest |
| `isotopePattern(f, { least })` `exactMass(f)` | for any formula of the elements in `ISOTOPES` (`spectra/mass.js`) |
| `drawSpectrum(s, { width, height, molecule, show, from, to })` | a drawing like `drawMolecule`'s, the molecule above its spectrum |
| `whichOf(spectrum, candidates)` | `{ best, clear, ranking }`; the spectrum holds any of `'1H'`, `'13C'`, `'IR'`, `'MS'` and `formula` |
| `readPeaks(kind, text)` | `7.26 (d, J = 8.0 Hz, 2H), 2.35 (s, 3H)` as a list |
| `accuracy()` | predicted shifts beside measured ones |

Every peak has a `letter` and its `atoms`; a drawing has the letter at both.

What rests on what:

- **Shifts** are sums of increments for CDCl3. `accuracy()` holds them against 31 simple compounds in `spectra/known.js` (solvents, and benzenes with one substituent), whose measured values were written down from memory of the usual tables. For protons (55 shifts) the mean distance is 0.035 ppm, nine in ten lie within 0.08, and the worst is 0.11 off; for carbon (72 shifts) it is 0.55 ppm, nine in ten within 1.7, and the worst 4.8 off (1,2-dichloroethane). `tests/test_spectra.js` prints this. The increments were chosen with such compounds in view, so molecules with several groups close together, strained or stacked rings and rings outside of the table are farther off; `spread` at a peak says how far is common, and is itself an estimate. Protons on O and N come anywhere in a wide range.
- **Couplings** are typical values, and multiplets are of the first order. A `tight` signal is so near its partner that measured lines lean and shift. The two protons of a CH2 beside a centre with a hand are not told apart, nor are the two methyls of an amide.
- **Isotope patterns** are worked out in full from the isotopes' masses and shares. **Fragments** follow the common rules, and their heights are guesses.
- **Infrared bands** are the ranges in which groups are looked for, not a calculation of the molecule's vibrations.
- **`whichOf`** gives the best of the candidates it is given and cannot say that the right one is missing. `clear` is false where the second fits nearly as well; `ranking[k].parts` shows which peak was laid on which.

## Drawn by hand

```js
let s = new Sketch().ring(6, { x: 0, y: 0 }, true).grow(0).grow(6, 'O');    // each change gives another Sketch
s.molecule.formula.hill;  s.faults;                                          // C7H8O, []
moleculeSVG(s.draw());  toMolfile(s);  fromMolfile(text).molecule;
```

| | |
|---|---|
| `new Sketch()` `Sketch.of(m)` `Sketch.from(data)` | atoms with places and bonds with wedges; `toJSON()` gives the data |
| `.molecule` `.faults` `.draw(options)` | what it says, `[{ atom, says, mild }]`, and the drawing where it stands |
| `.add` `.grow` `.join` `.ring` `.attach` `.setAtom` `.setBond` `.move` `.remove` `.clean` `.mirror` | changes |
| `toMolfile(sketch, { title })` `fromMolfile(text)` | MDL molfiles, V2000, with charges, isotopes and wedges |
| `inSpace(m)` `modelMolfile(model, m)` | all atoms in angstroms: `{ atoms, bonds, fair, why }` |
| `about(m)` | mass, unsaturation, donors and acceptors, centres, double bonds, groups, usual ranges of pKa |
| `commonWith(f)` | molecules with a common name here that have a formula |
| `commonName(m)` | the common name of a molecule, or `null` |

Hydrogens are counted from the bonds. Hands are read from wedges, E and Z from where atoms stand. A molfile with places in space gives only what is joined to what; its hands are left open.

`inSpace` gives one shape by the usual lengths and angles, with rings, hands and sides kept and atoms off each other. It is not the one of least energy, and `fair` is false where it could not be made well.

## Preparations

`prepare(text, given, { at, T, p })` takes a reaction by names, SMILES or formulas, balances it and works its amounts out:

```js
prepare('salicylic acid + acetic anhydride -> aspirin + acetic acid', { 'salicylic acid': '5 g', 'acetic anhydride': '8 mL' }).limiting;   // ['salicylic acid']
```

`parts` holds each substance with `mol`, `grams`, `mL` and what is left; `at` is the yield counted on. Where the atoms do not come out, one of a few small molecules is added and `notes` says so. Volumes of about thirty liquids are turned into grams by rounded densities (`densityOf`). It counts, and knows nothing of whether or how a reaction goes.

## Files

| | |
|---|---|
| `elements.js` | the elements, standard atomic weights, isotopes |
| `formula.js` | formulas and oxidation states |
| `equation.js` | the null space of the table of atoms |
| `amounts.js` | stoichiometry, gases, analyses |
| `acids.js` | acids and bases, solutions, titrations, buffers |
| `smiles.js` `groups.js` | molecules, and their functional groups |
| `layout.js` `cages.js` `skeletal.js` | where atoms stand, cages in perspective, and the drawing |
| `write.js` `same.js` `embed.js` `cip.js` | SMILES written, molecules compared, one graph laid on another, R/S and E/Z |
| `names.js` `naming.js` `nomen.js` | names read, names given, and the words for both |
| `scheme.js` `prepare.js` | reactions drawn, and their amounts |
| `sketch.js` `molfile.js` `space.js` `about.js` | molecules drawn by hand, their files, their shape in space, what is read off them |
| `spectra/` | `kinds.js` groups as the tables see them, `shifts.js` the tables, `nmr.js`, `ir.js`, `mass.js`, `draw.js`, `which.js`, `known.js` measured shifts |
| `tests/` | `test_formulas.js`, `test_acids.js`, `test_molecules.js`, `test_names.js`, `test_spectra.js`, `test_sketch.js` |
