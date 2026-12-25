# Tailor

Clothes of `lib/tailor`: chosen, made to measure, seen worn, changed on their pattern, and printed in their true size. Run it with `bro apps/tailor`.

**New** has the list of garments and some examples. The name beside it opens and saves the garment (.json). **Print the pattern** writes it as a PDF in its true
size, over pages of A4, Letter or A3 with frames, signs where they meet and a square to measure, or on A0 for a copy shop; also the sewing booklet (.html), and the
pattern as SVG or DXF, in true size as well.

**At the left** is what can be chosen: the garment's shape, sleeves, neckline, darts, lengths, pockets and how it sits, only those that mean something for it; the cloth, its
print, colour and width, from which follows how much to buy; and whom it is made for, by a size or by measures. Measures in grey are worked out from the others; the tip of each says how it is taken. One that is
emptied is worked out again.

**The figure** wears it. It is hung off the page's thread: some seconds for another garment or body, much less for a change of the cut, which is made where it hangs, also while
one drags. *Show tightness* colours the cloth by how it is pulled across. Below stand what is wrong with the pattern or the fit, and how much room there is round each
part. What this picture leaves out is in [lib/tailor/README.md](../../lib/tailor/README.md): one half is worked out and mirrored, pockets are lines, laps and
facings are not there.

**The pattern** is at the right. Seams, corners, the points of darts and a pocket are dragged; the arrows move what was clicked by 0.5 cm (Shift: 2), Escape lets go. The other
side of a seam goes along, facings and linings too, and bands, collars and sleeves get as much longer as the edge they are sewn to. A hem, a sleeve's end, the flare and
a neckline change their number instead. Pieces on the fold are drawn as one half. Seams that no longer fit each other are red. *Cutting* shows the pieces laid on the
cloth with the print they are cut from: match points lie on its repeat, so that stripes meet at the seams. How much to buy stands above, with shrinking counted in.
*Sewing* has what to buy and the steps with their drawings.

**In words**, in the box above, all of it can be said as well. `a knee-length half-circle skirt with pockets, in linen, for 68 / 96` makes one: two numbers are waist and hip
for a skirt, trousers or an apron, chest and waist for what is worn above; three are chest, waist and hip. `size 40`, `for a man, chest 102, neck 40`, `for a girl of 6`
say for whom. Then `5 cm longer`, `looser`, `without pockets`, `in dark green corduroy`, `gingham`, `waist 72`, `let the side out 1 cm`, `as drafted` (without what was
moved by hand). What one says without knowing the trade is put into these words first (`wishes.js`): `add pockets`, `make it longer` (5 cm), `bigger` (the next size), `make the
waist looser`, `darker`, `jeans`, inches, letters for sizes, and American and British sizes; the reply says what was taken. Questions are answered under the figure:
`how much cloth does it take?`, `where is it tight?`, `how long is it?`.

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
