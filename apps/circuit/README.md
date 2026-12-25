# Circuit

A circuit said in words or drawn by hand, which runs while it is changed, down to the board. It is `lib/circuit` with a page over it.
Run it with `bro apps/circuit`.

**In words**, at the left: `a lamp that fades when it gets dark, from a USB plug`, `a red light that blinks twice a second from 9 V`,
`a lamp with a button`, `a dimmer`, `a thermometer with a display`, `a counter`, `a servo with a knob`, `a 3.3 V supply`,
`a headphone amplifier`. These circuits are in `recipes.js`, their programs in `programs.js`. Then what is there is changed:
`R1 is 4k7`, `add a 10k resistor from light to GND`, `join U1.PB1 to led`, `cut R1.2`, `take R3 out`, `call n1 light`, `VCC is 4.5 V`,
`mend it`; worked: `probe light`, `make it dark`, `5 lux`, `press SW1`, `turn RV1 to 30 %`, `it is 30 degrees`, `run 2 s`, `stop`; and
asked about: `what is wrong?`, `what is the voltage on light?`, `how much current goes through D1?`, `what is U1?`. These are fixed forms
(`words.js`); what fits none is refused, with examples.

**By hand.** Parts are dragged from the row above onto the sheet, VCC and GND onto a pin. A wire is drawn from a pin to another pin or
to a wire; the right button on a pin takes it off its net. A sign is dragged to its place; R turns the picked one, M mirrors it, Delete
takes it out. *Tidy up* has the page draw it all anew. Dragging the empty sheet shifts it, the wheel goes nearer. The picked part has its
value at the right, as a field and as a slider: while it is turned the circuit goes on running with it.

**As it runs.** A click on a wire or a pin places a probe there, whose voltage is drawn below as time goes on; the pointer in the curves
reads them. The buttons, knobs, light sensors, thermometers and supplies at the right are pressed and turned meanwhile; a button also by
its sign on the sheet while it runs. LEDs glow by the current through them, displays show what the program writes, servos turn. A circuit
with a microcontroller runs its program, with the parts round it calculated. That can be slower than real time, which the clock says.
For fast things there are speeds down to 10,000 times slower.

**What is wrong** stands at the left in a sentence each, with a button that mends it where that needs no decision. A circuit
runs from its supplies without a plug; that a board would want one is said as a doubt.

**Board** places and joins the parts in a Worker: from above or below with its copper, and in the round. Its size and mounting holes can be
set. *Save Gerber files* writes them with the drills, the places and the parts as one .zip, but not of a board that breaks a rule.
**Program** has the assembly that runs, to be changed, and C for the board as it is wired, which is compiled where there is an avr-gcc.
**Parts** is the order list. *Save as* writes the circuit (.json, or .txt as `lib/circuit` reads it), the schematic (.svg, .png), the
parts (.csv) or the Gerber files (.zip). Undo and Redo go through every change.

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
`boardview.js` the board, `side.js` the right side. `bash scripts/validate.sh apps/circuit` runs the tests.
