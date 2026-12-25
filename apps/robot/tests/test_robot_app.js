// The page as a person uses it: sentences, joints, the hand and boxes by hand, a motion played with what is under it, what
// stops it, a URDF opened, a floor mapped, undo; and `robot`, for agents.
//
// Run: bash scripts/validate.sh apps/robot
import { check, clickOn, done, eq, frames, near, press, setValue, shot, test, text, throws, typeInto, waitFor } from '/lib/kit/test.js';
import { Room, sixAxis, toURDF } from '/lib/robot/index.js';
import { inWay, onto, solidOf, spotOn, table } from '/app/cell.js';
import { goalsOf } from '/app/pair.js';
import { ROBOTS } from '/app/robots.js';
import { understand } from '/app/words.js';
import { jobsOf } from '/app/work.js';

const { desk, space } = globalThis.__robot, { robot } = globalThis;
const fs = require('fs'), path = require('path'), dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'bro-robot-'));
const reply = () => globalThis.__robot.reply, noted = () => (document.querySelector('#note').hidden ? '' : text('#answer'));
/** Says a sentence as a person does, and waits for what comes of it. */
function tell(s, ms = 120000) { typeInto('#words', s); press('Enter'); waitFor(() => !desk.busy && reply(), `${s} (${text('#status')})`, ms); frames(3); return reply(); }
const thing = (name) => desk.now.things.find((t) => t.name === name);
const change = (name, mass) => robot.things(desk.now.things.map((t) => (t.name === name ? { ...t, mass } : t)));
function drag(from, to) { mouseMove(...from); mouseDown(...from); frames(1); mouseMove((from[0] + to[0]) / 2, (from[1] + to[1]) / 2); frames(1); mouseMove(...to); frames(1); mouseUp(...to); frames(3); }

waitFor(() => desk.now, 'the first robot', 30000);
const kept = globalThis.__robot.prefs.snapshot(); robot.choose('six-axis arm');
frames(20);

await test('the arm stands there among a table, a pallet and three boxes', () => {
    eq(document.querySelectorAll('.joint').length, 6); eq(document.querySelectorAll('.thing').length, 4); eq(document.querySelector('#hand [name=x]').value, '45'); eq(document.querySelectorAll('#facts .k-found').length, 2); check(!document.querySelector('.ring').hidden, 'the ring at the hand'); shot('first');
});
await test('every arm of the list stands free, reaches all boxes and the pile, and can come home', () => {
    for (const name of Object.keys(ROBOTS)) {
        if (!ROBOTS[name].make) continue;
        robot.choose(name); const { arm, things } = desk.now, room = new Room(arm, things.map(solidOf));
        check(room.free(arm.home), `${name} at home`);
        for (const i of [2, 3, 4]) check(robot.can({ to: [things[i].at[0], things[i].at[1], 0.15], only: 'spin' }).stops !== 'the reach', `${name}: ${things[i].name}`);
        frames(3); shot(name.replace(/\W+/g, '-'));
    }
    robot.choose('six-axis arm');
});
await test('sentences are taken apart, or refused', () => {
    const s = desk.now, of = (t) => understand(t, s, robot.robots);
    eq(of('go to 40, 20, 30'), { do: 'go', to: [0.4, 0.2, 0.3] }, 'as in the fields'); eq(of('go to 40, 20, 30 cm').to, [0.4, 0.2, 0.3]);
    eq(of('stack the three boxes on the pallet'), { do: 'carry', way: 'stack', things: [2, 3, 4], on: 1 }); eq(of('put box 2 on box 1'), { do: 'carry', way: 'put', things: [3], on: 2 }); eq(of('put box 1 at 30, 10 cm'), { do: 'carry', way: 'at', things: [2], at: [0.3, 0.1] });
    eq(of('go to 0.4, 0.2, 0.3 with 3 kg in 1 s'), { do: 'go', to: [0.4, 0.2, 0.3], within: 1, hold: 3 }); eq(of('down 5 cm'), { do: 'go', by: [0, 0, -0.05].map((v) => v || 0) }); eq(of('can it reach 0.9, 0.3, 0.4?'), { do: 'go', to: [0.9, 0.3, 0.4], ask: true });
    eq(['go home', 'undo', 'what stops it?', 'how much can it carry?', 'can it carry 5 kg?', 'use the cart', 'take box 3 away', 'the boxes weigh 4 kg'].map((t) => of(t).do), ['joints', 'undo', 'ask', 'ask', 'ask', 'robot', 'change', 'change']);
    throws(() => of('stack the four boxes on the pallet'), /There are three, not four/); throws(() => of('put box 9 on the pallet'), /no "box 9"/); throws(() => of('dance'), /Not understood/); throws(() => of('map this floor'), /choose the cart/);
});
await test('places on a pallet: side by side, piled, and none left', () => {
    const things = table(), side = jobsOf(things, { way: 'put', things: [2, 3, 4], on: 1 }), pile = jobsOf(things, { way: 'stack', things: [2, 3, 4], on: 1 });
    let now = things.slice(); for (const j of side) { const t = { ...now[j.thing], at: j.at, angle: j.angle }; check(!inWay(now, t, { skip: ['pallet'] }), t.name); now[j.thing] = t; }
    eq(onto(now, 1).length, 3); eq(pile.map((j) => +j.at[2].toFixed(6)), [0.04, 0.12, 0.2]);
    eq(spotOn(things, things[1], { ...things[2], size: [0.5, 0.1, 0.1] }), null); throws(() => jobsOf(now, { way: 'put', things: [2], on: 1 }), /there already/);
});
await test('three boxes are stacked on the pallet, played with what is under it', () => {
    const said = tell('stack the three boxes on the pallet');
    const { take } = desk; check(take && take.ok, said); check(!document.querySelector('#under').hidden, 'the motion is shown'); eq(take.strips.map((s) => s.lines.length), [6, 6, 1]);
    check(take.strips.every((s) => !s.limit || s.values.every((v) => v.every((x) => x <= s.limit * 1.001))), 'within speed and torque'); check(take.strips[2].values[0].every((v) => v > 0), 'nothing touches'); check(desk.last.margin.left > 0, JSON.stringify(desk.last.margin));
    const [, , a, b, c] = desk.now.things, tops = [a, b, c].map((t) => t.at[2]).sort((p, q) => p - q); near(tops[0], 0.04, 1e-9); near(tops[2], 0.2, 1e-9); check(Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) < 1e-9, 'one over another');
    // Nothing jumps, and it ends where the state has it.
    let last = take.poses(0); for (let k = 1; k <= 1500; k++) { const n = take.poses((take.duration * k) / 1500); n.forEach((T, i) => check(Math.hypot(T[9] - last[i][9], T[10] - last[i][10], T[11] - last[i][11]) < 0.06, `thing ${i} jumps`)); last = n; }
    desk.now.things.forEach((t, i) => near(last[i][11], t.at[2] + t.size[2] / 2, 1e-6)); take.joints(take.duration).forEach((v, i) => near(v, desk.now.q[i], 1e-6));
    const carry = take.carries[1]; setValue('#along', (carry.from + carry.to) / 2); frames(20); check(!take.playing && take.holds() === carry.thing, 'halted with a box in the hand'); eq(text('#verdict b'), 'Halted'); check(/box/.test(text('#point')), text('#point')); shot('stacking');
    clickOn('#play'); const t = take.t; frames(20); check(take.t > t, 'it goes on'); clickOn('#play'); eq(text('#verdict b'), 'Halted'); desk.play(false, take.duration); frames(20); eq(text('#verdict b'), 'Done'); shot('stacked');
    // Out of the page for a real controller, read back, and the same motion within the same limits.
    for (const ending of ['script', 'json', 'yaml']) { const file = robot.save(path.join(dir, `stacking.${ending}`)), r = robot.readBack(file); check(r.ok && r.limits.ok && r.same.off < 1e-3, `${ending}: ${r.text}`); check(/Not tried on a real robot/.test(noted()), noted()); eq(r.program.steps.filter((x) => x.do === 'grip').map((x) => x.close), [true, false, true, false, true, false]); }
    clickOn('#undo'); near(thing('box 1').at[2], 0, 1e-9); check(document.querySelector('#under').hidden, 'nothing is shown'); clickOn('#redo'); check(thing('box 1').at[2] > 0.03, 'done again');
});
await test('a place to go to; and what stops it, in a sentence', () => {
    tell('go to 0.4, 0.2, 0.3'); const T = desk.now.arm.fk(desk.now.q); near(T[9], 0.4, 1e-6); near(T[11], 0.3, 1e-6);
    tell('up 5 cm'); near(desk.now.arm.fk(desk.now.q)[11], 0.35, 1e-6);
    const q = desk.now.q, far = tell('go to 2, 0, 0.3'); check(/reach/.test(far) && (/reach/.test(noted()) || document.querySelector('#verdict.bad')), far); eq(desk.now.q, q); eq(desk.last.stops, 'the reach');
    const heavy = tell('go to 0.4, -0.2, 0.4 with 80 kg'); check(/80 kg/.test(heavy), heavy); const quick = tell('go to 0.1, -0.5, 0.4 in 0.1 s'); eq(desk.last.stops, 'the time'); check(/allowed/.test(quick) && /Stopped by the time/.test(text('#verdict')), text('#verdict')); eq(desk.now.q, q);
    check(/allowed/.test(robot.ask('what stops it?')), 'asked why'); check(/kg in its hand/.test(robot.ask('how much can it carry?')), robot.ask('how much can it carry?')); check(/^The hand is .*up\.$/.test(robot.ask('where is the hand?')), robot.ask('where is the hand?'));
});
await test('ordinary questions are answered in a line, and things are meant by their colour', () => {
    robot.choose('six-axis arm'); const s = desk.now, of = (t) => understand(t, s, robot.robots), ask = (q, re) => check(re.test(robot.ask(q)), `${q} ${robot.ask(q)}`);
    ask('how heavy is box 1?', /^Box 1 weighs 1\.2 kg\.$/); ask('where is box 2?', /^Box 2 stands on the table, 46 cm forward and 24 cm to the right\.$/); ask('where is the red box?', /^Box 3 stands/); ask('what is on the pallet?', /^Nothing/); ask('what is on the table?', /box 1, box 2.* box 3/i);
    ask('can it lift 10 kg?', /^Yes: \d/); ask('can it lift 500 kg?', /^No: \d/); ask('can it lift box 1?', /^Yes/); ask('how far can it reach?', /^1\.46 m/); ask('how many boxes are there?', /^Box 1, box 2 and box 3\.$/); ask('what is it?', /6 joints, reaches/); throws(() => robot.ask('is it happy?'), /Not understood: “is it happy\?”.* Try “how much can it carry\?” or/);
    eq(of('put the red box on the green one'), { do: 'carry', way: 'put', things: [4], on: 3 }); eq(of('pick up box 1 and put it on box 2'), { do: 'carry', way: 'put', things: [2], on: 3 });    eq(of('move left a bit'), { do: 'go', by: [0, 0.05, 0] }); eq(of('can it lift 10 kg?').do, 'ask'); throws(() => of('dance'), /Not understood: “dance”.*wave/);
    tell('add a box'); check(thing('box 4') && thing('box 4').at[2] === 0, 'a box on the table'); throws(() => understand('take the yellow box away', desk.now).act(desk.now), /may be box 1 and box 4/); tell('a wall'); check(thing('wall 1').size[1] === 0.3, 'a wall'); clickOn('#undo'); clickOn('#undo'); check(!thing('box 4'), 'gone');
});
await test('what people say first: polite, by colour, "it", inches, and what it cannot do', () => {
    robot.choose('six-axis arm'); const s = desk.now, of = (t, topic = []) => understand(t, s, robot.robots, topic), at = (t, ...more) => of(t, ...more).at.map((v) => +v.toFixed(4));
    eq(of('Could you please pick up the red box?'), { do: 'lift', things: [4] }); eq(of('lift box 2 by 4 inches'), { do: 'lift', things: [3], up: 0.1016 }); eq(of('grab the rightmost box').things, [4]); throws(() => of('grab the left box'), /alike in that/); eq(of('pik up box 1').things, [2]); check(/nearest/.test(of('pick up a box').took), 'which one is said');
    eq(of('put it on the pallet', ['box 3']), { do: 'carry', way: 'put', things: [4], on: 1 }); eq(of('put them on the pallet', ['box 1', 'box 3']).things, [2, 4]); eq(of('stack them').things, [2, 3, 4]); throws(() => of('put it on the pallet'), /which one/); eq(of('where is it?', ['box 2']).text, 'where is box 2'); eq(of('where is it?').text, 'where is it'); eq(of('how fast is it?', ['box 2']).text, 'how fast is it');
    eq(at('move box 2 10 cm to the left'), [0.46, -0.14]); eq(at('move it 4 inches forward', ['box 2']), [0.5616, -0.24]); const near_ = of('move box 2 to the left'); eq(near_.at.map((v) => +v.toFixed(4)), [0.46, -0.14]); check(/10 cm/.test(near_.took), 'how far is said'); eq(of('go to 10, 5, 12 inches').to.map((v) => +v.toFixed(3)), [0.254, 0.127, 0.305]);
    eq(at('put box 2 to the right of box 1'), [0.3, -0.38]); eq(of('swap the red box and box 1'), { do: 'carry', way: 'swap', things: [4, 2] }); eq(of('build a tower'), { do: 'carry', way: 'stack', things: [2, 3, 4], on: 1 }); eq(of('wave please').do, 'wave'); eq(of('make it 5 kg', ['box 1']).do, 'change'); eq(of('can it lift box 1?').do, 'ask');
    throws(() => of('throw the box'), /does not throw/); throws(() => of('open the gripper'), /by itself/); throws(() => of('put box 1 on the pallet and then go home'), /One thing after another/); throws(() => of('let go'), /holds nothing/);
    const two = of('add 2 small red boxes').act(s).things.slice(-2); eq(two.map((t) => t.size[0]), [0.06, 0.06]); check(!inWay([...s.things, ...two], two[1], { skip: ['table'] }), 'beside each other');
});
await test('a box is picked up, kept in the hand, carried about and put down', () => {
    robot.choose('six-axis arm'); const was = thing('box 3'), hand = () => desk.now.arm.fk(desk.now.q), over = () => { const T = hand(), t = thing('box 3'); near(t.at[2] + t.size[2], T[11], 1e-3, 'at the hand'); near(t.at[0], T[9], 1e-3); near(t.at[1], T[10], 1e-3); };
    tell('pick up the red box'); eq(desk.now.held, 'box 3'); near(thing('box 3').at[2], 0.15, 1e-6); over(); desk.play(false, desk.take.duration); frames(3); shot('held'); check(/in the hand/.test(robot.ask('where is box 3?')) && /^Box 3/.test(robot.ask('what is it holding?')), robot.ask('where is box 3?'));
    tell('up 5 cm'); near(thing('box 3').at[2], 0.2, 1e-4); over(); eq(desk.now.held, 'box 3'); check(/say first where to put that/i.test(tell('put box 1 on the pallet')), reply()); robot.joints(desk.now.q.map((v, i) => (i ? v : v + 0.1))); over();
    const file = path.join(dir, 'held.robot'); robot.save(file); robot.open(file); eq(desk.now.held, 'box 3'); over();
    tell('put the red box on the pallet'); check(desk.last.ok, desk.last.text); eq(desk.now.held || null, null); near(thing('box 3').at[2], 0.04, 1e-9); check(!inWay(desk.now.things, thing('box 3'), { skip: ['pallet'] }), 'clear of all'); tell('where is it?'); check(/^Box 3 stands on the pallet/.test(reply()), reply());
    tell('put it back on the table'); near(thing('box 3').at[2], 0, 1e-9); tell('lift it'); tell('let go'); near(thing('box 3').at[2], 0, 1e-9); check(Math.hypot(thing('box 3').at[0] - was.at[0], thing('box 3').at[1] - was.at[1]) < 0.6 && !desk.now.held, 'let down');
});
await test('two boxes change places, one is turned, it waves', () => {
    robot.choose('six-axis arm'); const [a, b] = ['box 1', 'box 2'].map((n) => thing(n).at); tell('swap box 1 and box 2'); check(desk.last.ok, desk.last.text); eq([thing('box 1').at, thing('box 2').at], [b, a]);
    const { angle } = thing('box 3'); check(/say which/.test(tell('turn it 45 degrees')), reply()); tell('turn the red box 45 degrees'); near(Math.abs(thing('box 3').angle - angle), Math.PI / 4, 1e-6);
    const { things } = desk.now; tell('wave'); check(desk.last.ok && /waved/.test(desk.last.text), desk.last.text); eq(desk.now.things, things); const tip = [0.35, 0.5, 0.65].map((k) => robot.at(k * desk.take.duration).q); check(tip.some((q) => q.some((v, i) => Math.abs(v - tip[0][i]) > 0.1)), 'to and fro'); check(/° a second/.test(robot.ask('how fast is it?')), robot.ask('how fast is it?'));
});
await test('asked whether it can, it shows it and changes nothing',() => { const { states } = desk, n = states.length, said = tell('can it reach 0.3, 0.4, 0.3?'); check(/Yes/.test(said), said); eq(text('#verdict b'), 'It can'); eq(desk.states.length, n); check(desk.take && desk.take.asked, 'it is shown'); });
await test('things in words: heavier boxes, a wall, one taken away', () => {
    tell('the boxes weigh 90 kg'); const at = thing('box 3').at; const no = tell('put box 3 at 0.3, -0.1'); check(/cannot be taken there/.test(no) && /heavy|torque|%/.test(no), no); eq(thing('box 3').at, at); clickOn('#undo'); near(thing('box 3').mass, 1.2, 1e-9);
    tell('a wall of 0.02 by 0.3 by 0.2 m at 0.55, -0.05'); check(thing('wall 1') && !thing('wall 1').loose, 'a wall'); check(/in the way/.test(tell('a box at 0.5, 0.05')), 'no room in it'); tell('remove wall 1'); check(!thing('wall 1'), 'gone');
});
await test('a joint by its slider, as far as it touches nothing', () => {
    robot.choose('six-axis arm'); frames(3); const slider = document.querySelector('.joint input'); setValue(slider, 25); near(desk.now.q[0], (25 * Math.PI) / 180, 1e-3); check(/^25/.test(text('.joint b')), text('.joint b')); clickOn('#undo'); near(desk.now.q[0], 0, 1e-9);
    // Folded forward it comes to the table.
    const second = document.querySelectorAll('.joint input')[1]; setValue(second, 119); check(desk.now.q[1] < (119 * Math.PI) / 180 - 0.01, 'it went through the table'); check(desk.room.clearance(desk.now.q).left > 0, 'clear'); check(/stopped by/.test(text('#point')), text('#point'));
    const ring = document.querySelector('.ring').getBoundingClientRect(), T = desk.now.arm.fk(desk.now.q), tip = space.pixel([T[9], T[10], T[11]]); near(ring.left + ring.width / 2, tip[0], 2, 'the ring at the tip'); near(ring.top + ring.height / 2, tip[1], 2, 'the ring at the tip'); shot('stopped'); clickOn('#undo');
});
await test('the hand goes where its fields say, and tasks have buttons', () => {
    robot.choose('six-axis arm'); frames(3); for (const [n, v] of [['x', '40'], ['y', '-20'], ['z', '30']]) { clickOn(`#hand [name=${n}]`); textInput(v); } eq(document.querySelector('#hand [name=y]').value, '-20'); clickOn('#hand button'); waitFor(() => !desk.busy && desk.take, 'it goes', 60000);
    const T = desk.now.arm.fk(desk.now.q); near(T[9], 0.4, 1e-6); near(T[10], -0.2, 1e-6); near(T[11], 0.3, 1e-6); desk.play(false, desk.take.duration); frames(3);
    clickOn('#tasks button:nth-child(2)'); waitFor(() => !desk.busy && Math.abs(desk.now.q[0]) < 1e-9, 'it goes home', 60000); desk.play(false, desk.take.duration);
    clickOn('#add'); clickOn('#menu .row'); check(thing('box 4'), 'a box is added'); clickOn('.thing:last-child button'); clickOn('#menu .row:last-child'); check(!thing('box 4'), 'and removed');
});
await test('a scene is saved and opened again, an arm and a cart', () => {
    robot.choose('six-axis arm'); change('box 1', 7); const file = path.join(dir, 'cell.robot'), q = desk.now.q.slice(); robot.save(file); eq(text('#title'), 'cell'); robot.choose('SCARA arm'); eq(text('#title'), 'New scene'); robot.open(file); eq(desk.now.robot, 'six-axis arm'); near(thing('box 1').mass, 7, 1e-9); eq(desk.now.q, q); eq(text('#title'), 'cell');
    robot.choose('cart'); const cart = path.join(dir, 'cart.robot'), { at } = desk.now; robot.save(cart); robot.choose('two arms'); const pair = path.join(dir, 'pair.robot'); robot.save(pair); robot.open(cart); eq(desk.now.at, at); check(desk.now.floor.rooms.length > 1, 'its rooms'); robot.open(pair); eq(desk.now.arms.length, 2); robot.choose('six-axis arm');
});
await test('the hand is dragged by its ring, and moved with the keys', () => {
    const ring = document.querySelector('.ring'), r = ring.getBoundingClientRect(), at = [r.left + r.width / 2, r.top + r.height / 2], before = desk.now.arm.fk(desk.now.q);
    drag(at, [at[0] - 60, at[1] - 30]); const T = desk.now.arm.fk(desk.now.q); check(Math.hypot(T[9] - before[9], T[10] - before[10], T[11] - before[11]) > 0.05, 'it moved'); check(T[11] > before[11], 'upwards'); for (let i = 0; i < 9; i++) near(T[i], before[i], 1e-3, 'turned as before');
    const now = ring.getBoundingClientRect(); near(now.left - r.left, -60, 4); near(now.top - r.top, -30, 4); shot('dragged');
    ring.focus(); press('PageUp'); near(desk.now.arm.fk(desk.now.q)[11], T[11] + 0.01, 1e-4); clickOn('#undo'); clickOn('#undo'); near(desk.now.arm.fk(desk.now.q)[11], before[11], 1e-9);
});
await test('a box is dragged over the table', () => {
    const b = thing('box 3'), p = [b.at[0], b.at[1], b.at[2] + b.size[2] / 2], from = space.pixel(p), to = space.pixel([p[0] + 0.12, p[1] - 0.05, p[2]]);
    eq(space.under(...((r) => [from[0] - r.left, from[1] - r.top])(document.querySelector('#space').getBoundingClientRect())), 4); drag(from, to); const n = thing('box 3'); near(n.at[0], b.at[0] + 0.12, 0.02); near(n.at[1], b.at[1] - 0.05, 0.02); eq(n.at[2], 0); clickOn('#undo');
});
await test('the SCARA arm stacks them as well', () => { setValue('#robots', 'SCARA arm'); eq(document.querySelectorAll('.joint').length, 4); check(/cm$/.test(text('.joint:nth-child(3) b')), 'a slide in centimetres'); const said = tell('stack the three boxes on the pallet'); check(desk.last.ok, said); near(Math.max(...desk.now.things.map((t) => t.at[2])), 0.2, 1e-9); desk.play(false, desk.take.duration / 2); frames(20); shot('scara-stacking'); });
await test('two arms: sentences for both, and what only one arm does is refused', () => {
    setValue('#robots', 'two arms'); frames(20); check(document.querySelector('.ring').hidden, 'no ring'); check(document.querySelector('#onearm').hidden && !document.querySelector('#twoarms').hidden, 'the side of two arms'); eq(document.querySelectorAll('.thing').length, 7); eq(document.querySelectorAll('.each').length, 2); shot('two-arms');
    const of = (t) => understand(t, desk.now, robot.robots), all = [2, 3, 4, 5, 6, 7];
    eq(of('stack the boxes in two piles'), { do: 'share', way: 'piles', piles: 2, things: all }); eq(of('stack boxes 1, 2 and 4 in one pile'), { do: 'share', way: 'piles', piles: 1, things: [2, 3, 5] }); eq(of('stack the six boxes on the pallet in 3 piles in 60 s'), { do: 'share', way: 'piles', piles: 3, things: all, within: 60 }); eq(of('put the boxes back'), { do: 'share', way: 'back', things: all }); eq(of('can they stack the boxes in one pile?').ask, true); eq(of('use the six-axis arm'), { do: 'robot', name: 'six-axis arm' });
    throws(() => of('stack the boxes in five piles'), /one, two or three/); throws(() => of('go to 0.4, 0.2, 0.3'), /choose one arm/); throws(() => of('map this floor'), /choose one arm/); throws(() => goalsOf(desk.now.things, of('put the boxes back')), /there already/);
});
await test('two arms stack six boxes in two piles at one time, and both programmes are saved', () => {
    const said = tell('stack the boxes in two piles', 400000), { take } = desk; check(desk.last.ok && take.kind === 'pair', said); eq(take.strips.map((s) => s.lines.length), [2, 2, 1]); check(take.strips.every((s) => !s.limit || s.values.every((v) => v.every((x) => x <= s.limit * 1.001))), 'within speed and torque'); check(take.strips[2].values[0].every((v) => v > 1.5), 'the arms keep apart'); eq([...new Set(take.carries.map((c) => c.arm))].sort(), [0, 1]);
    const tops = desk.now.things.filter((t) => t.loose).map((t) => t.at[2]).sort((a, b) => a - b); [0.02, 0.02, 0.1, 0.1, 0.18, 0.18].forEach((z, i) => near(tops[i], z, 1e-9));
    let last = take.poses(0); for (let k = 1; k <= 1500; k++) { const n = take.poses((take.duration * k) / 1500); n.forEach((T, i) => check(Math.hypot(T[9] - last[i][9], T[10] - last[i][10], T[11] - last[i][11]) < 0.1, `thing ${i} jumps`)); last = n; } desk.now.things.forEach((t, i) => near(last[i][11], t.at[2] + t.size[2] / 2, 1e-6));
    const c = take.carries[1]; setValue('#along', (c.from + c.to) / 2); frames(20); eq(take.holds(take.t, c.arm), c.thing); check(/box/i.test(document.querySelectorAll('.each p')[c.arm].textContent), 'what each does'); shot('two-arms-stacking');
    for (const ending of ['script', 'json', 'yaml']) {
        const name = path.join(dir, `pair.${ending}`), files = robot.save(name), r = robot.readBack(name); eq(files.map((f) => path.basename(f)), [`pair-left.${ending}`, `pair-right.${ending}`]); check(files.every((f) => fs.existsSync(f)), 'both are written'); check(r.ok && r.both.every((b) => b.limits.ok && b.same.off < 1e-3), `${ending}: ${r.text}`); near(r.both[0].program.duration, r.both[1].program.duration, 1e-3); check(/begin together/.test(reply()), reply());
        if (ending === 'script') check(files.every((f) => /while not get_standard_digital_in\(0\)/.test(fs.readFileSync(f, 'utf8'))), 'both wait for the signal');
    }
    eq(robot.program().length, 2); const s = robot.at(take.duration / 2); eq(s.q.map((q) => q.length), [6, 6]); eq(s.doing.length, 2); const rows = fs.readFileSync(robot.save(path.join(dir, 'pair.csv')), 'utf8').split('\n'); check(/^"time","the left arm, joint 1"/.test(rows[0]), rows[0]); check(/apart|nearer/.test(robot.ask('how near do they come?')), 'asked how near');
    desk.play(false, take.duration); frames(20); shot('two-arms-stacked'); const back = tell('put the boxes back', 400000); check(desk.last.ok, back); check(desk.now.things.filter((t) => t.loose).every((t) => t.at[2] === 0), 'all lie as at first'); clickOn('#undo'); clickOn('#undo'); near(thing('box 5').at[2], 0, 1e-9); check(/allowed/.test(tell('stack the boxes in two piles in 5 s', 400000)), reply()); eq(desk.last.stops, 'the time'); near(thing('box 5').at[2], 0, 1e-9);
});
await test('a URDF is opened, moved, and written again', () => {
    const file = path.join(dir, 'arm.urdf'); fs.writeFileSync(file, toURDF(sixAxis({ gripper: 0.1, name: 'my arm' }))); robot.open(file); eq(desk.now.robot, 'my arm'); eq(document.querySelector('#robots').value, 'my arm'); eq(document.querySelectorAll('.joint').length, 6);
    tell('go to box 2'); check(desk.last.ok, desk.last.text); const out = path.join(dir, 'again.urdf'); robot.save(out); check(/<robot name="my arm">/.test(fs.readFileSync(out, 'utf8')), 'a URDF'); const csv = robot.save(path.join(dir, 'motion.csv')), rows = fs.readFileSync(csv, 'utf8').trim().split('\n'); check(/^"time","joint 1"/.test(rows[0]) && rows.length === desk.take.count + 1, rows[0]);
});
await test('an agent says, sets, asks and looks', async () => {
    robot.choose('six-axis arm'); await robot.say('put box 1 on the pallet'); near(thing('box 1').at[2], 0.04, 1e-9); const s = robot.at(robot.take.duration / 2); eq(s.q.length, 6); eq(s.values.length, 3);
    let wrong = null; try { await robot.say('put the piano on the pallet'); } catch (e) { wrong = e; } check(wrong && /piano/.test(wrong.message), 'it throws what cannot be begun');
    const h = robot.hand([0.45, 0.1, 0.3]); eq(h.stops, null); near(robot.state.arm.fk(h.q)[9], 0.45, 1e-3); check(robot.can({ to: [0.4, 0.2, 0.3] }).ok, 'can'); const png = path.join(dir, 'view.png'); robot.view(png, { width: 320, height: 200, settle: 4 }); check(fs.statSync(png).size > 2000, 'a picture'); check(/three|box 1/.test(robot.describe()), robot.describe()); robot.undo();
});
await test('the cart maps the floor, knows its rooms and drives to one', () => {
    setValue('#robots', 'cart'); check(!document.querySelector('#cartside').hidden, 'the cart\'s side'); check(document.querySelector('.room').disabled, 'no room to go to yet'); frames(30); shot('cart'); check(/map this floor/.test(tell('go to the bunk room')), reply());
    // Wheels that slip wildly: it loses its place, says so in red, and keeps no map.
    eq(understand('map this floor in 60 s', desk.now, robot.robots), { do: 'map', within: 60 }); desk.push({ ...desk.now, cart: { ...desk.now.cart, slip: 1 } }, 'the wheels slip'); const lost = tell('map this floor in 60 s', 400000), color = getComputedStyle(document.querySelector('#verdict b')).color, [red, green] = color.match(/[\d.]+/g).map(Number);
    check(/lost its place/i.test(lost) && !/is mapped/.test(lost), lost); eq(desk.last.stops, 'the loss of its place'); check(/Stopped by the loss of its place/.test(text('#verdict')), text('#verdict')); check(red > green + 40, `the verdict is ${color}`); check(!desk.now.map && document.querySelector('.room').disabled, 'no map is kept'); shot('lost'); clickOn('#undo'); check(!desk.now.cart.slip, 'the wheels hold again');
    const said = tell('map this floor', 400000); check(desk.last.ok, said); check(!/lost/.test(said), said); eq(noted(), ''); check(desk.now.map && !document.querySelector('.room').disabled, 'a map'); const { take } = desk; desk.play(false, take.duration / 3); frames(40); shot('mapping'); const some = take.mapAt().known.open; desk.play(false, take.duration); frames(40); check(take.mapAt().known.open > some, 'the map grows'); shot('mapped');
    tell('go to the bunk room'); check(desk.last.ok, desk.last.text); const ring = desk.now.floor.rooms.find((r) => r.name === 'Bunk room').ring, [x, y] = desk.now.at; check(x > Math.min(...ring.map((p) => p[0])) && x < Math.max(...ring.map((p) => p[0])) && y > Math.min(...ring.map((p) => p[1])) && y < Math.max(...ring.map((p) => p[1])), `it is at ${x}, ${y}`); shot('driven');
    tell('the cart is 140 cm wide'); const no = tell('go back'); check(!desk.last.ok && /narrowest|needs/.test(no), no); check(/choose an arm/.test(tell('stack the boxes on the pallet')), reply());
});

globalThis.__robot.prefs.restore(kept);
fs.rmSync(dir, { recursive: true, force: true });
done('robot');
