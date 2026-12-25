// The page as a person uses it: circuits in words, all of them right as they come; the lamp that fades, run in light and dark;
// parts dragged and wired, probes, a value turned while it runs; faults and their mends; the display, the servo and the
// blinker; the board and its files; the program; files; and `circuit`, for agents.
//
// Run: bash scripts/validate.sh apps/circuit
import { check, clickOn, done, eq, frames, near, setValue, shot, test, text, throws, typeInto, waitFor } from '/lib/kit/test.js';
import { design, examine } from '/lib/circuit/index.js';
import { mendAll } from '/app/mends.js';
import { recipeOf } from '/app/recipes.js';
import { Run } from '/app/run.js';
import { EXAMPLES, respond } from '/app/words.js';

const { desk, sheet, scope, board, starting } = globalThis.__circuit, { circuit } = globalThis;
const fs = require('fs'), path = require('path'), dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'bro-circuit-'));
const reply = () => text('#answer');
/** Says a sentence as a person does, and waits for what comes of it. */
function tell(s) { let over = false; const box = document.querySelector('#words'); typeInto('#words', s); box.focus(); frames(1); keyDown('Enter'); keyUp('Enter'); waitFor(() => { over = over || box.value === '' || document.querySelector('#note').classList.contains('bad'); return over; }, s); box.blur(); frames(2); return reply(); }
const halt = () => { if (desk.wish) clickOn('#run'); check(!desk.wish, 'it stands still'); };
/** Where a pin is on the page. */
function pinAt(ref, name) { const s = sheet.signOf(ref), n = desk.now.d.part(ref).find(name)[0].n, p = s.sign.pins.find((q) => q.n === n), r = document.querySelector('#sheet').getBoundingClientRect(), [x, y] = sheet.spot([s.x + p.x, s.y + p.y]); return [r.left + x, r.top + y]; }
function drag(from, to) { mouseMove(...from); mouseDown(...from); frames(1); mouseMove((from[0] + to[0]) / 2, (from[1] + to[1]) / 2); frames(1); mouseMove(...to); frames(1); mouseUp(...to); frames(2); }
const button = (name) => { const b = Array.from(document.querySelectorAll('#palette button')).find((o) => o.textContent === name), r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

waitFor(() => document.querySelector('#start button') || desk.now, 'the start screen', 30000);
frames(3);

await test('it opens with the lamp for the dark, which runs', () => {
    localStorage.removeItem('circuit.v1'); starting(); frames(2); check(document.querySelector('#body').hidden, 'nothing but what to begin with'); shot('start'); clickOn([...document.querySelectorAll('#start button')].find((b) => b.textContent === 'Lamp for the dark')); frames(3);
    check(/Lamp for the dark/.test(text('#title')), text('#title')); check(desk.wish && desk.run.rig, desk.trouble); eq(desk.now.probes, ['light', 'lamp']); eq(desk.faults.map((f) => f.says), []); check(!text('#wrong'), 'nothing is wrong');
    check(document.querySelector('#controls [data-of="LDR1"]') && document.querySelector('#controls [data-of="VCC"]'), 'the light and the supply can be turned'); frames(5); check(desk.run.t > 0, 'time goes on'); shot('first'); halt();
});
await test('every circuit in words is right as it comes, and is drawn', () => {
    const more = ['a red light from 12 V', 'a night light from 9 V', 'a green lamp with a button', 'a light that blinks every 5 seconds', 'a 5 V supply', 'a speech filter', 'an AVR board', 'a white lamp with a knob from a battery', 'a night light that turns on when it is dark', 'an egg timer', 'two lights that blink alternately', 'a light that stays on for 30 seconds', 'a red light on 2 AA batteries', 'a battery powered light', 'a phone charger from 12 V'];
    for (const s of [...EXAMPLES.make.slice(0, -1), ...more]) {
        const r = recipeOf(s); check(r, `not known: ${s}`);
        const e = examine(design(r.text)); eq(e.faults.filter((f) => f.level === 'wrong').map((f) => f.says), [], s); check(e.rest, `${s}: ${e.notes}`);
        for (const n of r.probes) check(design(r.text).nets().has(n), `${s} has no ${n}`);
    }
    throws(() => recipeOf('a lamp with a knob from 30 V'), /5 V/); throws(() => recipeOf('a red light from a lemon'), /no source/);
});
await test('all programs assemble and run for 50 ms', () => {
    for (const s of ['a night light', 'a dimmer', 'a lamp with a button', 'a thermometer', 'a counter', 'a servo with a knob']) { const r = recipeOf(s), run = new Run(design(r.text), { program: r.program }); check(run.rig, s); run.step(0.05); eq(run.fault, null, s); }
});
await test('in the light the lamp is out, in the dark it comes up over a second', () => {
    tell('a lamp that fades when it gets dark, from a USB plug'); halt();
    circuit.light('LDR1', 1000); circuit.run(0.3); check(circuit.glow('D1') < 1e-4, `${circuit.glow('D1')} A in the light`);
    circuit.light('LDR1', 0.5); circuit.run(0.2); const some = circuit.glow('D1'); circuit.run(1); circuit.run(0.1); const all = circuit.glow('D1');
    check(some < all && all > 4e-3, `${some} A, then ${all} A in the dark`); check(circuit.v('light') < 1, `${circuit.v('light')} V`); eq(circuit.check().problems, []); frames(2); shot('dark');
});
await test('what is not understood is refused with examples', () => {
    const said = tell('make me a sandwich'); check(/Not understood: “make me a sandwich”/.test(said), said); check(document.querySelector('#note.bad'), 'in red'); check(/no part "R99"/.test(tell('take R99 out')), reply()); tell('what is wrong?'); check(!/R99/.test(reply()), 'what was refused goes away');
});
await test('wishes of the whole circuit: brighter, another colour, batteries, one light more', () => {
    const ohms = (r) => desk.now.d.part(r).value, wrongs = () => desk.faults.filter((f) => f.level === 'wrong').map((f) => f.says);
    tell('can you make me a night light that turns on when it is dark?'); halt(); const first = ohms('R5');
    tell('make it brighter'); check(ohms('R5') < first, `${first} to ${ohms('R5')}`); tell('too bright'); check(ohms('R5') >= first, 'as before'); check(wrongs().length === 0, wrongs().join());
    tell('make it blue'); eq(['D1', 'D2', 'D3'].map((r) => desk.now.d.part(r).def.name), ['LED-blue', 'LED-blue', 'LED-blue']);
    tell('run it on three AA batteries'); near(desk.now.d.supplies.get('VCC'), 4.5, 1e-9); eq(desk.now.d.part('D1').def.name, 'LED-blue'); eq(wrongs(), []);
    const said = tell('how long will the battery last?'); check(/\d+ hours/.test(said), said);
    tell('add another light'); check(desk.now.d.parts.has('D4'), 'a fourth light'); eq(wrongs(), []); clickOn('#undo'); check(!desk.now.d.parts.has('D4'), 'undone');
    const was = desk.now; tell('make it darker'); check(document.querySelector('#note.bad') && desk.now === was, 'the room or the lamp?'); tell('it is night'); eq(desk.set.lux.LDR1, 0.5);
    tell('usb phone charger'); check(document.querySelector('#note.bad') && desk.now === was, 'nothing for the mains');
});
await test('a blinker goes at the pace that is said, and a timer keeps its time', () => {
    const flips = (s) => { let n = 0, on = null; for (let k = 0; k < s * 100; k++) { circuit.run(0.01); const now = circuit.glow('D1') > 1e-3; if (on !== null && now && !on) n++; on = now; } return n; };
    tell('a blinking red light'); halt(); tell('blink 4 times a second'); halt(); circuit.run(0.5); near(flips(3), 12, 1); tell('make it slower'); halt(); circuit.run(1); near(flips(3), 6, 1);
    tell('a light that stays on for 2 seconds'); halt(); circuit.run(0.2); tell('press SW1'); circuit.run(1); check(circuit.glow('D1') > 1e-3, 'on after a second'); circuit.run(1.5); circuit.glow('D1'); circuit.run(0.1); check(circuit.glow('D1') < 1e-4, 'off after three');
    throws(() => respond(desk, 'make it blink faster and louder'), /./);
});
await test('a value is changed by words and by its slider while it runs', () => {
    tell('a red light'); halt(); circuit.run(0.01); const { run } = desk, before = circuit.part('D1').amps; near(before, 8e-3, 3e-3);
    tell('R1 is 2k2'); check(desk.run === run, 'it goes on'); circuit.run(0.01); near(circuit.part('D1').amps, 1.4e-3, 5e-4); check(/2.2 k/.test(desk.now.d.part('R1').text), 'it is 2k2');
    sheet.pick('R1'); frames(1); const bar = document.querySelector('#part input[type=range]'); setValue(bar, Math.log10(1000)); eq(desk.now.d.part('R1').value, 1000); check(desk.run === run, 'still the same run'); clickOn('#undo'); eq(desk.now.d.part('R1').value, 2200); sheet.pick(null);
});
await test('drawn by hand: signs stay where they are dropped, and pins that touch are joined', () => {
    clickOn('#new'); frames(1); clickOn([...document.querySelectorAll('#menu .row')][0]); frames(2);
    const box = () => document.querySelector('#sheet').getBoundingClientRect(), at = (u, v) => { const r = box(); return [r.left + u * r.width, r.top + v * r.height]; };
    const free = (net) => sheet.drawing.signs.find((s) => s.free && s.net === net), tip = (net, down = 0) => { const s = free(net), r = box(), [x, y] = sheet.spot([s.x, s.y]); return [r.left + x, r.top + y + down * 10 * sheet.view.k]; };
    drag(button('Plus'), at(0.2, 0.2)); drag(button('Ground'), at(0.8, 0.7)); eq([free('VCC').bare, free('GND').bare], [true, true]); eq(desk.now.d.parts.size, 0);
    // The second part is let go with its pin on the first one's: one step, and one to undo.
    desk.add('R', { at: [10, 10] }); const before = desk.at; sheet.on.attempt(() => desk.touching(() => desk.add('LED-red', { at: [16, 10] }), (s) => s.part.ref === 'D1')); eq(desk.at, before + 1);
    check(/Ground has no wire/.test(text('#wrong')) && !/No ground/.test(text('#wrong')), text('#wrong'));
    const n = desk.now.d.part('R1').net('2'); check(n && n === desk.now.d.part('D1').net('A'), 'they are joined'); eq(sheet.drawing.named, []);
    sheet.fit(); drag(tip('VCC'), pinAt('R1', '1')); drag(pinAt('D1', 'K'), tip('GND', 0.8)); eq([desk.now.d.part('R1').net('1'), desk.now.d.part('D1').net('K')], ['VCC', 'GND']); eq([free('VCC').bare, free('GND').bare], [false, false]);
    shot('signs'); eq(desk.faults.filter((f) => f.level === 'wrong').map((f) => f.says), []);
    // Taken away, a sign takes along what it joined; undone, both are back.
    const [x, y] = tip('GND', 0.8); mouseMove(x, y); click(x, y); frames(1); keyDown('Delete'); keyUp('Delete'); frames(1); eq([free('GND'), desk.now.d.part('D1').net('K')], [undefined, null]); clickOn('#undo'); eq(desk.now.d.part('D1').net('K'), 'GND'); check(free('GND'), 'it is back');
});
await test('drawn by hand: parts are dragged onto the sheet and wired', () => {
    clickOn('#new'); frames(1); clickOn([...document.querySelectorAll('#menu .row')][0]); frames(2); eq(desk.now.d.parts.size, 0); shot('empty');
    const r = document.querySelector('#sheet').getBoundingClientRect(), at = (u, v) => [r.left + u * r.width, r.top + v * r.height];
    drag(button('Resistor'), at(0.35, 0.4)); drag(button('LED'), at(0.6, 0.4)); eq([...desk.now.d.parts.keys()], ['R1', 'D1']); frames(2);
    eq([...document.querySelectorAll('#wrong .what')].map((e) => e.textContent), ['No ground', 'Loose endsR1, D1'], 'one row for all loose ends, and none for a supply that is not there yet');
    drag(pinAt('R1', '2'), pinAt('D1', 'A')); const net = desk.now.d.part('R1').net('2'); check(net && net === desk.now.d.part('D1').net('A'), 'they are joined');
    drag(button('Plus'), pinAt('R1', '1')); drag(button('Ground'), pinAt('D1', 'K')); eq([desk.now.d.part('R1').net('1'), desk.now.d.part('D1').net('K')], ['VCC', 'GND']); eq(desk.faults.filter((f) => f.level === 'wrong').map((f) => f.says), []); shot('by-hand');
    // It runs from the VCC of the sheet; for a board it is offered a plug.
    circuit.run(0.01); check(circuit.part('D1').amps > 1e-4, `${circuit.part('D1').amps} A`); const bare = desk.faults.findIndex((f) => f.kind === 'plug'); check(bare >= 0, 'nothing brings VCC'); circuit.mend(bare); eq(desk.now.d.part('J1').net('VBUS'), 'VCC'); check(!desk.faults.some((f) => f.kind === 'plug'), 'now it is brought'); clickOn('#undo'); frames(1);
    // A sign is moved; what it is joined to stays.
    const s = sheet.signOf('R1'), was = [s.x, s.y], from = ((b) => [b.left + sheet.spot(was)[0], b.top + sheet.spot(was)[1]])(document.querySelector('#sheet').getBoundingClientRect()), step = 10 * sheet.view.k;
    halt(); drag(from, [from[0], from[1] + 4 * step]); eq([sheet.signOf('R1').x, sheet.signOf('R1').y], [was[0], was[1] + 4]); eq(desk.now.d.part('R1').net('2'), net); clickOn('#undo'); eq(sheet.signOf('R1').y, was[1]);
    // A click on a pin places a probe on its net, and takes it off.
    const [x, y] = pinAt('D1', 'A'); mouseMove(x, y); click(x, y); frames(2); eq(desk.now.probes, [net]); shot('probe'); click(x, y); frames(2); eq(desk.now.probes, []);
    throws(() => circuit.join('R1.1', 'D1.K'), /short/); circuit.cut('D1.K'); check(desk.faults.length > 0, 'a loose end is a fault');
});
await test('what is wrong is said in a sentence and mended', () => {
    circuit.set('title Wrong\nsupply VCC 5V\nJ1 USB-5V VCC GND\nD1 LED-red VCC GND\nU1 NE555 GND=GND TRIG=cap OUT=out RESET=VCC CTRL=ctrl THRES=cap DISCH=dis VCC=VCC\nR1 10k VCC dis\nR2 47k dis cap\nC1 10u cap GND\nC2 10n ctrl GND\nR3 1k out x');
    frames(2); check(/Short circuit/.test(text('#wrong')) && /D1/.test(text('#wrong')), text('#wrong')); check(document.querySelectorAll('#wrong .fault > button:not(.what)').length >= 2, 'mends'); clickOn('#wrong .what'); check(reply().length > 20, 'the whole sentence on a click'); shot('wrong');
    const n = desk.now.d.parts.size, said = circuit.mend(); check(desk.now.d.parts.size > n, said); check(!desk.faults.some((f) => ['led', 'short', 'decoupling'].includes(f.kind)), desk.faults.map((f) => f.says).join(' ')); circuit.undo(); eq(desk.now.d.parts.size, n);
    const d = design('supply VCC 5V\nU1 ATtiny85 VCC=VCC GND=GND PB0=a\nD1 LED-red a GND'); mendAll(d); check([...d.parts.values()].some((p) => p.def.name === 'USB-5V'), 'a plug'); eq(examine(d).faults.map((f) => f.says), []);
});
await test('the blinker swings by itself, and can be watched', () => {
    tell('a red light that blinks twice a second'); halt(); circuit.run(2); const h = circuit.history('out', { from: 0.5, to: 2, columns: 300 }).filter(Boolean); check(Math.min(...h.map((p) => p[1])) < 0.5 && Math.max(...h.map((p) => p[2])) > 3, 'it goes up and down');
    let turns = 0; for (let i = 1; i < h.length; i++) if ((h[i][1] > 1.5) !== (h[i - 1][1] > 1.5)) turns++; check(turns >= 4 && turns <= 8, `${turns} turns in 1.5 s`); scope.draw(); shot('blinker');
});
await test('the button counts on the display', () => {
    tell('a counter'); halt(); circuit.run(0.6); const screen = circuit.peer('U2').screen; check(screen.on, 'the display is on'); const first = screen.rows.join('\n'); check(first.includes('#'), 'a figure is lit');
    circuit.press('SW1'); circuit.run(0.05); circuit.release('SW1'); circuit.run(0.05); check(screen.rows.join('\n') !== first, 'another figure'); eq(circuit.check().problems, []); frames(2); shot('counter');
});
await test('the thermometer shows what it is told', () => { tell('a thermometer with a display'); halt(); circuit.celsius('U3', 23.5); circuit.run(1.6); const { screen } = circuit.peer('U2'); check(screen.on && screen.count > 100, `${screen.count} points`); eq(circuit.check().problems, []); shot('thermometer'); });
await test('the servo follows the knob', () => { tell('a servo with a knob'); halt(); circuit.turn('RV1', 1); circuit.run(0.5); const a = circuit.peer('U2').angle; circuit.turn('RV1', 0); circuit.run(0.6); const b = circuit.peer('U2').angle; check(Math.abs(a - b) > 150, `from ${a} to ${b} degrees`); shot('servo'); });
await test('the program is changed, or refused by its line', () => {
    tell('a lamp with a button'); halt(); clickOn('#tabs [data-view="code"]'); check(/PINB/.test(document.querySelector('#asm').value), 'the assembly'); check(/board_init/.test(document.querySelector('#ctext').value), 'the C'); shot('program');
    const asm = document.querySelector('#asm'), whole = asm.value, note = document.querySelector('#note');
    setValue(asm, `${whole}\nwobble r16\n`); clickOn('#runasm'); frames(2);
    check(/Line \d+: 'wobble' is no instruction/.test(note.textContent), note.textContent); eq(asm.value.slice(asm.selectionStart, asm.selectionEnd), 'wobble r16');
    clickOn('#langs [data-lang="c"]'); clickOn('#langs [data-lang="asm"]');
    setValue(asm, whole); frames(1); check(note.hidden, 'the note goes as the line is mended'); asm.blur();
    circuit.program('        sbi DDRB, 0\n        sbi PORTB, 0\n    here:   rjmp here'); circuit.stop(); circuit.run(0.01); check(circuit.v('lamp') > 3.5, `${circuit.v('lamp')} V`);
    throws(() => circuit.program('        jump nowhere'), /[Ll]ine 1/); circuit.undo(); clickOn('#tabs [data-view="sheet"]');
});
await test('the board is laid out, seen in both ways, and its files are written', async () => {
    circuit.stop(); tell('a red light that blinks once a second'); halt(); clickOn('#tabs [data-view="board"]'); waitFor(() => desk.board || desk.boards.error, 'the board', 240000); eq(desk.boards.error, ''); frames(10);
    check(desk.board.ok, desk.board.problems.join(' ')); check(/can be made/.test(text('#boardsays')), text('#boardsays')); check(board.canvas, 'in the round'); shot('board'); clickOn('#over'); frames(5); shot('board-below');
    const zip = await circuit.save(path.join(dir, 'board.zip')), names = Object.keys(bro.zip.unpack(fs.readFileSync(zip))); check(names.some((n) => /F_Cu\.gbr$/.test(n)) && names.some((n) => /PTH\.drl$/.test(n)), names.join(', '));
    clickOn('#tabs [data-view="parts"]'); check(document.querySelectorAll('#parts tr').length >= 8, 'the order list'); shot('parts'); clickOn('#tabs [data-view="sheet"]');
});
await test('it is saved, and is the same when it is opened', async () => {
    circuit.move('R1', { x: sheet.signOf('R1').x + 3 }); const { text: was } = desk.now, file = await circuit.save(path.join(dir, 'mine.json')), places = JSON.stringify(desk.now.places); circuit.set('title Other\nsupply VCC 5V\nR1 1k VCC GND'); circuit.open(file); eq(desk.now.text, was); eq(JSON.stringify(desk.now.places), places); check(/^mine/.test(text('#title')), text('#title')); clickOn('#undo'); check(!/mine/.test(text('#title')), 'the one before is not that file'); clickOn('#redo'); check(/^mine/.test(text('#title')), 'and this one is');
    for (const e of ['svg', 'png', 'csv', 'txt']) check(fs.statSync(await circuit.save(path.join(dir, `mine.${e}`))).size > 100, e); circuit.stop();
});
await test('changes in words, one after another', async () => {
    const say = (s) => circuit.say(s); await say('an empty sheet'); circuit.stop(); await say('add a 10k resistor from VCC to mid'); await say('add a 10k resistor from mid to GND'); near(circuit.v('mid'), 2.5, 0.01); check(/2\.5 V/.test(await say('what is the voltage on mid?')), 'asked');
    await say('VCC is 9 V'); circuit.run(0.01); near(circuit.v('mid'), 4.5, 0.01); await say('add a 100n capacitor'); await say('join C1.1 to mid'); await say('join C1.2 to GND'); eq(desk.now.d.part('C1').net('1'), 'mid'); await say('call mid half'); check(desk.now.d.nets().has('half') && !desk.now.d.nets().has('mid'), 'its name'); await say('cut C1.1'); eq(desk.now.d.part('C1').net('1'), null); await say('take C1 out'); await say('undo'); check(desk.now.d.parts.has('C1'), 'undone');
    let wrong = null; try { await say('dance'); } catch (e) { wrong = e; } check(wrong && /Not understood/.test(wrong.message), 'it throws what is not understood'); throws(() => respond(desk, 'R1'), /Not understood/);
});

await test('a wire has a menu, and a click puts parts beside each other', () => {
    circuit.set('title Menu\nsupply VCC 5V\nR1 1k VCC a\nD1 LED-red a GND'); frames(2); const [x, y] = pinAt('D1', 'A'); mouseMove(x, y); mouseDown(x, y, 2); mouseUp(x, y, 2); frames(1);
    clickOn([...document.querySelectorAll('#menu .row')].find((e) => /Take the pin off/.test(e.textContent))); frames(1); eq(desk.now.d.part('D1').net('A'), null);
    for (let k = 0; k < 2; k++) { const at = button('Coil'); mouseMove(...at); click(...at); frames(2); } const [a, b] = ['L1', 'L2'].map((n) => sheet.signOf(n)); check(Math.hypot(a.x - b.x, a.y - b.y) >= 4, `${a.x}, ${a.y} and ${b.x}, ${b.y}`);
});

fs.rmSync(dir, { recursive: true, force: true });
done('circuit');
