# Chem

Draw a molecule and see its model in space, what can be read off it and the spectra to expect; balance and count reactions. It is `lib/chem` as a page. Run it with `bro apps/chem`.

*Molecule*, *Spectra* and *Reaction* at the top are its three views.

It draws and calculates. It does not say how a substance is made: a question for that is refused, and a reaction is worked out only as it is written down.

**Drawing.** The chosen tool works on what is pressed: an atom, a bond, or the empty sheet. Pulling from an atom draws a bond, in steps of 15 degrees or on to another atom. The bond tool on a bond goes on to double and triple. A wedge pressed again turns round. With *Move*, an atom let go on another becomes that one. The right button shifts the sheet, the wheel goes nearer. *Group* puts a nitro, a carboxy and so on where one clicks, *Tidy up* lays the drawing out anew, *Mirror* turns it over.

Keys work on what is under the mouse, and choose the tool where nothing is:

| | |
|---|---|
| `c n o s p f i h`, `l` `b` `B` | the element; Cl, Br, boron |
| `+` `-` | the charge |
| `1` `2` `3` | on a bond its order; on an atom `1` and `2` add one |
| `3` to `8`, `a` | a ring of so many, a benzene ring |
| `w` `d` | a wedge towards you, away from you |
| Delete, Escape | take away; the tool *Move* |

Hydrogens are counted from the bonds. An atom with more bonds than it can have is ringed in red, and nothing is worked out until that is put right; a wedge that says nothing is ringed in yellow.

**In words**, in the box at the top: a name, a SMILES, `formula C3H8O`, `put nitro on atom 4`, `replace atom 3 by nitrogen`, `make bond 2-3 double`, `charge atom 2 +`, `clean up`, `mirror`, `carbon nmr of ethyl acetate`, `where is the ester?`, `what is its pKa?`, `how many moles is 5 g?`. *Numbers* shows the atoms' numbers. These are fixed forms (`words.js`). Beside them it takes what one says at home
(`sayings.js`): `alcohol`, `is sugar soluble in water?`, `how much does caffeine weigh?`, `replace the oxygen by nitrogen`, `vinegar and baking soda`,
`mix 2 cups of vinegar with a tablespoon of baking soda`, `burn propane`. The household names, solubilities, melting and boiling points and the
few reactions behind that are tables (`everyday.js`); what is not in them is said to be unknown, and what must not be mixed is refused. A formula does not say how atoms are joined, so what is known with it is offered.

**Peaks and atoms.** Pointing at a peak, in the spectrum or its list, lights its atoms in the drawing and the model; pointing at an atom or a group lights its peaks. In a mass spectrum an atom lights the fragments that still hold it.

**Reactions.** `ethanol + acetic acid ->[H2SO4] ethyl acetate for 10 g ethyl acetate at 60 %`, or in the view *Reaction*, where amounts are written into the table: `5 g`, `0.1 mol`, `8 mL`, `8 mL at 1.08 g/mL`, `25 mL of 0.1 mol/L`. It says what runs out first, what is left, and the yield. Where the atoms do not come out, one small molecule such as water is added, and that is said.

**How sure it is** is told in short beside each thing, and in full when one points at it:

- Balancing and amounts are exact for the equation as written. Whether a reaction goes is not known here.
- A name is given only if, read back, it gives this molecule. IUPAC may prefer another.
- The model is one shape by usual lengths and angles, not a calculated conformation.
- Shifts are estimates with their usual spread, infrared bands are ranges, the heights of fragments are guesses.
- pKa values are ranges for a kind of group. Densities are rounded ones for 20 to 25 °C.

**Files.** *Save* keeps the drawing and the reaction (`.chem`), or the drawing as a molfile. *Export* writes the molecule as `.svg`, `.png`, `.pdf`, `.mol` or `.smi`, the model as `.mol` (angstroms) or `.png`, a spectrum or a reaction as `.svg`, `.png` or `.pdf`. *Open* reads `.chem`, `.mol` (V2000), the first of an `.sdf`, and `.smi`. What was open is there again the next time.

An agent drives it through `chem`:

```js
chem.say('put nitro on atom 5');                       // the reply; throws what is refused
chem.draw('CC(=O)Oc1ccccc1C(=O)O');  chem.setAtom(3, { el: 'N' });  chem.grow(1, 'O');  chem.bond(1, 2, { wedge: 'up' });
chem.facts();                                          // formula, mass, centres, groups, faults; name and model once worked out (chem.busy)
chem.spectrum('1H').peaks;  chem.light(1, 2);
chem.react('Al + Fe2O3 -> Al2O3 + Fe', { Al: '10 g', Fe2O3: '30 g' }).limiting;     // ['Al']
chem.save('m.svg');  chem.save('model.mol', 'model');  chem.save('nmr.pdf', 'spectrum');  chem.save('scheme.png', 'scheme');
chem.open('m.mol');  chem.data();  chem.undo();
```

Atoms are numbered from 1. `chem.sketch` is a `Sketch` of `lib/chem`, `chem.ask(question)` and `chem.describe()` answer in words.

`desk.js` holds the states, `paper.js` the sheet, `space.js` the model, `plot.js` the spectrum, `outcome.js` the reaction, `facts.js` the right side. The name and the model come from a Worker (`worker.js`). `bash scripts/validate.sh apps/chem` runs the tests.
