# Tailor

Clothes of `lib/tailor` that one says in words, sees worn, and changes on their pattern. Run it with `bro apps/tailor`.

**In words**, at the left. `a knee-length half-circle skirt with pockets, in linen, for 68 / 96` makes one: two numbers are waist and hip for a
skirt, trousers or an apron, chest and waist for what is worn above; three are chest, waist and hip. `size 40`, `for a man, chest 102, neck 40`, `for a girl of 6`
say for whom as well. Then `5 cm longer`, `looser`, `without pockets`, `in dark green corduroy`, `gingham`, `waist 72`,
`let the side out 1 cm`, `as drafted` (without what was moved by hand). Questions are answered: `how much cloth does it take?`, `where is it tight?`. What is not
understood is refused, with what can be said. *New garment* has the list of patterns and some examples.

**Measures** are below. Those in grey are worked out from the others; the tip of each says how it is taken. One that is emptied is worked out again.

**The pattern**, in the middle. Seams, corners, the points of darts and a pocket are dragged; the arrows move what was clicked by 0.5 cm (Shift: 2),
Escape lets go. The other side of a seam goes along, facings and linings too, and bands, collars and sleeves get as much longer as the edge they are sewn to. A hem, a
sleeve's end, the flare and a neckline change their number instead. Pieces on the fold are drawn as one half. Seams that no longer fit each other are red, and what is
wrong stands above the pattern.

**The cloth**: name, print and colour are chosen above the pattern. The tab *Cloth* shows the pieces laid on it with the print they are cut from: match points
lie on its repeat, so that stripes meet at the seams. How much to buy stands at the right, with shrinking counted in. *Sewing* has what to buy and the steps with their drawings.

**The figure**, at the right, wears it. It is hung off the page's thread: some seconds for another garment or body, much less for a change of the cut, which is made where it
hangs, also while one drags. *Strain* colours the cloth by how it is pulled across. Below stands where it pulls or sags. What this picture leaves out is in
[lib/tailor/README.md](../../lib/tailor/README.md): one half is worked out and mirrored, pockets are lines, laps and facings are not there.

*Pattern as PDF* writes it in its true size, over pages of A4 (or the paper chosen) with frames, signs where they meet and a square to measure; A0 is for a copy
shop. *SVG* and *DXF* are in true size as well. *Save as* also writes the garment (.json, to be opened again) and the booklet (.html).

An agent drives it through `tailor`:

```js
tailor.say('a gathered dress in viscose, size 40');           // the reply; throws what cannot be
tailor.measure({ waist: 72, hip: null });                     // cm; null is worked out again
tailor.set({ length: 60, fit: 'loose' });
tailor.look({ cloth: 'linen', print: 'gingham', color: '#4574a4' });
tailor.drag({ piece: 'front', edge: 'side' }, [1, 0]);        // cm; tailor.grips lists what there is
await tailor.worn();                                          // { levels, hem, words } once it hangs
await tailor.view('back', { path: 'back.png', strain: true }); // 'front', 'side', degrees, 'pattern', 'cloth', 'sewing'
tailor.save('skirt.pdf', { paper: 'A4' });                    // .svg, .dxf, .html, .json
tailor.undo();
```

`tailor.garment` is the `Garment` of `lib/tailor`, `tailor.problems` what is wrong with it, `tailor.describe()` all of it in text.

`bash scripts/validate.sh apps/tailor` runs the tests.
