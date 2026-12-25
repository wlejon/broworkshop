# Circuit

A circuit drawn by hand or said in words, which runs while it is changed, down to the board. It is `lib/circuit` with a page over it.
Run it with `bro apps/circuit`.

**The sheet.** Parts are dragged from the left onto it, and so are *Plus* and *Ground*: on a pin or a wire they join it, elsewhere they stay and wait for a wire. Pins that touch are joined; a click puts a part into a free place, and
*All parts…* has the rest. A wire is drawn from a pin to another pin or to a wire. A click on a wire or a pin shows its voltage below as
time goes on, another one hides it. The right button has what else can be done with a wire (join it to a supply, rename it, feed it, take
the pin off) or a part. A sign is dragged to its place; R turns the picked one, M mirrors it, Delete takes it out. *Tidy up* has the page
draw it all anew. Dragging the empty sheet shifts it, the wheel goes nearer, *Show all* shows all of it.

**At the right** is what is wrong, a row each, with *Mend* where that needs no decision (a click on the row says it whole); the picked part
with its value, as a field and as a slider, or the parts that can stand in its place; displays and servos as they are seen; and the
buttons, knobs, light sensors, thermometers and supplies, to be pressed and turned as it runs. A circuit runs from its supplies without
a plug; that a board would want one is worth a look, no fault.

**As it runs** LEDs glow by the current through them, displays show what the program writes, servos turn. A circuit with a processor runs
its program, with the parts round it calculated. That can be slower than real time, which the clock says. For fast things there are
speeds down to 10,000 times slower.

**Board** places and joins the parts in a Worker: either side with its copper, and in the round. Its size and mounting holes can be set.
*Files for ordering…* writes the Gerber files with the drills, the places and the parts as one .zip, but not of a board that breaks a rule.
**Program**, where there is a processor, has the assembly that runs, to be changed, and C for the board as it is wired, which is compiled
where there is an avr-gcc. **Parts list** is what to order. *Export* writes the drawing (.png, .svg), the parts (.csv), the board (.zip) and
the net list (.txt, as `lib/circuit` reads it). Undo and Redo go through every change, also from one circuit back to the one before, each with
its own file. What was open is there again the next time.

**In words**, in the box at the top: `a lamp that fades when it gets dark, from a USB plug`, `a red light that blinks twice a second from 9 V`,
`a thermometer with a display`. These circuits are in `recipes.js`, their programs in `programs.js`. Then what is there is changed:
`R1 is 4k7`, `add a 10k resistor from light to GND`, `join U1.PB1 to led`, `cut R1.2`, `take R3 out`, `call n1 light`, `VCC is 4.5 V`,
`mend it`; or the whole of it (`wishes.js`): `make it brighter`, `make it blue`, `blink 3 times a second`, `run it on 3 AA batteries`,
`add another light`; worked: `probe light`, `make it dark`, `5 lux`, `press SW1`, `turn RV1 to 30 %`, `it is 30 degrees`, `run 2 s`, `stop`; and
asked about: `what is wrong?`, `what is the voltage on light?`, `how much current goes through D1?`, `what is U1?`,
`how long will the battery last?`. These are fixed forms (`words.js`); what fits none is refused in one line, and what was taken for
granted is said. Nothing is made for the mains.

An agent drives it through `circuit`:

```js
await circuit.say('a lamp that fades when it gets dark');    // the reply; throws what is not understood
circuit.set('supply VCC 5V\nR1 1k VCC a\nD1 LED-red a GND', { probes: ['a'] });    // lib/circuit's text
circuit.faults();  circuit.mend(0);  circuit.mend();         // what is wrong; mends one, or all that need no decision
circuit.light('LDR1', 0.5);  circuit.run(1.5);               // on by that time at once: { t, and the voltage of each probe }
circuit.v('light');  circuit.glow('D1');  circuit.history('lamp', { from: 1, to: 1.01 });
circuit.press('SW1');  circuit.run(0.05);  circuit.release('SW1');  circuit.peer('U2').screen.text;
(await circuit.board({ size: [50, 40], holes: true })).ok;  await circuit.save('lamp.zip');
circuit.view('lamp.png');  circuit.undo();
```

`circuit.text`, `circuit.parts()`, `circuit.code()` and `circuit.describe()` say how it stands; `agent.js` has the rest. What
`lib/circuit` does not know, its README says: land patterns, pin numbers and ratings are from memory and to be held against the makers' sheets.

`desk.js` holds the states, `run.js` what runs, `mends.js` the mends, `sheet.js` the schematic by hand, `scope.js` the curves,
`boardview.js` the board, `palette.js` the parts at the left, `side.js` and `faults.js` the right side. `bash scripts/validate.sh apps/circuit` runs the tests.
