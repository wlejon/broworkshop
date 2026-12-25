// apps/circuit/words.js: a sentence turned into a circuit, a change of the one that is there, something done to it as it
// runs, or a question. Plain forms, matched one after another from beginning to end; what fits none is refused with
// examples, never guessed at.

import { isGround, partNamed, partsList, show, value } from '/lib/circuit/index.js';
import { COLORS, recipeOf } from './recipes.js';

export const EXAMPLES = {
    make: ['a lamp that fades when it gets dark, from a USB plug', 'a lamp that fades when it gets dark, without a chip', 'a red light that blinks twice a second', 'a lamp with a button', 'a dimmer', 'a thermometer with a display', 'a counter', 'a servo with a knob', 'a 3.3 V supply', 'a headphone amplifier', 'an empty sheet'],
    change: ['R1 is 4k7', 'add a 10k resistor from light to GND', 'add a NE555', 'join U1.PB1 to led', 'take R3 out', 'cut R1.2', 'call n1 light', 'VCC is 4.5 V', 'mend it', 'tidy up', 'undo'],
    run: ['run', 'stop', 'probe light', 'make it dark', '5 lux', 'press SW1', 'turn RV1 to 30 %', 'it is 30 degrees'],
    board: ['make the board', 'the board is 60 by 40 mm', 'the board has holes', 'put J1 at 4, 20 on the board'],
    ask: ['what is wrong?', 'what is the voltage on light?', 'how much current goes through D1?', 'how much does it take?', 'what is in it?', 'what does it do?'],
};
const error = (text) => new Error(text), listed = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0] || ''), quote = (l) => l.map((e) => `"${e}"`).join(', ');

/** The name of a part as the design has it, whatever the size of its letters; null where there is none. */
const refIn = (d, w) => [...d.parts.keys()].find((k) => k === w) || [...d.parts.keys()].find((k) => k.toLowerCase() === w.toLowerCase()) || null;
export function partOf(d, w) { const r = refIn(d, w); if (!r) throw error(`There is no part "${w}"; there are ${listed([...d.parts.keys()].slice(0, 40)) || 'none yet'}`); return r; }
export function netOf(d, w, more = []) {
    const all = [...new Set([...d.nets().keys(), ...d.supplies.keys(), ...more])], word = /^(?:the )?ground$/i.test(w) ? all.find(isGround) || 'GND' : w, n = all.find((k) => k === word) || all.find((k) => k.toLowerCase() === word.toLowerCase());
    if (n) return n;
    if (isGround(word)) return 'GND';
    throw error(`There is no net "${w}"; there are ${listed(all.slice(0, 30)) || 'none yet'}`);
}
/** One end of a wire: "R1.2", "U1 PB3", or a net. */
function endOf(d, words) { const m = /^(\w+)(?:\.| pin | )(\S+)$/.exec(words.trim()), ref = m && refIn(d, m[1]); if (ref) { const p = d.part(ref); if (!p.find(m[2]).length) p.net(m[2]); return { ref, pin: p.find(m[2])[0].n }; } if (m) partOf(d, m[1]); return { net: netOf(d, words.trim()) }; }

const WORDS = { resistor: 'R', capacitor: 'C', inductor: 'L', coil: 'L', button: 'button', switch: 'button', knob: 'pot', potentiometer: 'pot', pot: 'pot', 'light sensor': 'LDR', ldr: 'LDR', diode: '1N4148', transistor: '2N3904', mosfet: 'AO3400', fuse: 'fuse', crystal: 'crystal', thermometer: 'DS18B20', display: 'OLED-128x64', servo: 'servo', timer: 'NE555', 'usb plug': 'USB-5V', 'usb socket': 'USB-5V', 'test point': 'testpoint' };
/** What is to be added: { what, value }. */
function thingOf(words) {
    const w = words.trim(), m = /^(\S+) (.+)$/.exec(w), low = w.toLowerCase(), led = new RegExp(`^(?:(${COLORS.join('|')}) )?(?:led|light|lamp)$`).exec(low);
    if (led) return { what: `LED-${led[1] || 'red'}` };
    if (WORDS[low]) return { what: WORDS[low] };
    if (partNamed(w)) return { what: partNamed(w).name };
    if (m && WORDS[m[2].toLowerCase()] && Number.isFinite(value(m[1]))) return { what: WORDS[m[2].toLowerCase()], value: value(m[1]) };
    throw error(`There is no part "${w}" here. There are those by name, as in "add a NE555", and ${listed(Object.keys(WORDS).slice(0, 12))}, with a value before it, as in "add a 10k resistor"`);
}

const N = String.raw`(-?\d+(?:\.\d+)?)`;
const FORMS = [
    // ---- Questions ----
    [`(?:what is|what's|is there anything|is anything|is something) (?:wrong|amiss)(?: with it)?|check(?: it)?|is it right`, (desk) => { const f = desk.faults; return f.length ? f.map((x, i) => `${i + 1}. ${x.says}. ${x.remedy}.`).join('\n') : 'Nothing is wrong with it, as far as it is looked at: what is joined, and voltages, currents and heat at rest.'; }],
    [`(?:what is |what's |how high is )?(?:the )?voltage (?:of|on|at) (\\S+?)`, (desk, [, n]) => { const net = netOf(desk.now.d, n); return `${net} has ${show(desk.live.v(net), 'V')} ${desk.wish ? `at ${show(desk.run.t, 's')}` : 'as it stands'}.`; }],
    [`(?:what is the current|how much current (?:goes|flows|is there)|what current (?:goes|flows)) (?:through|in) (\\w+)`, (desk, [, r]) => { const ref = partOf(desk.now.d, r), p = desk.live.part(ref), lit = desk.now.d.part(ref).def.led ? desk.live.glow(ref) : 0; if (p.amps === null) throw error(`The current through ${ref} is not calculated: only that of parts with two ends is`); return `${show(p.amps, 'A')} goes through ${ref}, with ${show(p.volts, 'V')} across it.${lit && Math.abs(lit - p.amps) > 0.05 * lit ? ` On the average it is ${show(lit, 'A')}.` : ''}`; }],
    [`how much (?:does it (?:take|draw|need)|current does it (?:take|draw|need)|power does it (?:take|draw|need))`, (desk) => { const { found } = (desk.faults, desk.now); if (!found.rest) throw error(found.notes[0] || 'Nothing could be calculated'); const feeds = Object.entries(found.rest.feeds).map(([n, i]) => `${show(i, 'A')} from ${n}`); return `At rest ${listed(feeds) || 'nothing'}.${desk.chip ? ' The chip is counted with what it takes itself; what its pins switch on comes on top of that.' : ''}`; }],
    [`what is in it|(?:the |show the )?(?:order|parts) list|what (?:do i|must i|has to be) (?:buy|order|bought|ordered)`, (desk, m, ui) => { ui.view('parts'); return partsList(desk.now.d).map((r) => `${r.count} x ${r.value ? `${r.value} ` : ''}${r.what} (${r.refs.join(', ')})`).join('\n') || 'Nothing yet.'; }],
    [`(?:what does it do|how does it work|describe it)`, (desk) => desk.describe()],
    [`what is (\\w+)`, (desk, [, w]) => { const { d } = desk.now, ref = refIn(d, w); if (ref) { const p = d.part(ref); return `${ref} is ${/^[aeiou]/i.test(p.text) ? 'an' : 'a'} ${p.text}: ${p.pins.filter((q) => p.nets.has(q.n)).map((q) => `${q.name === q.n ? `pin ${q.n}` : q.name} on ${p.nets.get(q.n)}`).join(', ') || 'joined to nothing'}.`; } const net = netOf(d, w); return `${net} joins ${listed((d.nets().get(net) || []).map(({ part, pin }) => `${part.ref} ${pin.name}`))}.`; }],

    // ---- As it runs ----
    [`(?:run|start|go|turn it on|switch it on)`, (desk) => { desk.start(); if (!desk.run) throw error(desk.trouble); return desk.now.probes.length ? 'It runs.' : 'It runs. Click a wire to place a probe on it.'; }],
    [`(?:stop|halt|pause|turn it off)`, (desk) => { desk.stop(); return 'It stands still.'; }],
    [`run (?:it )?(?:for )?${N} ?(ms|milliseconds?|s|seconds?)`, (desk, [, n, u]) => { const { live } = desk; live.step(Number(n) * (/^m/.test(u) ? 1e-3 : 1)); live.mean(); desk.tell('live'); if (live.fault) throw error(live.fault); return `${show(live.t, 's')} have gone by.${desk.now.probes.length ? ` ${desk.now.probes.map((p) => `${p} ${show(live.v(p), 'V')}`).join(', ')}.` : ''}`; }],
    [`(?:(?:put |place )?(?:a |the )?probe (?:on |at )?|watch )(\\S+)`, (desk, [, n]) => { const net = netOf(desk.now.d, n); desk.probe(net, true); return `There is a probe on ${net}.`; }],
    [`(?:take|remove) (?:the )?probe (?:off|from) (\\S+)|(?:take|remove) (?:the |all )?probes(?: off| away)?`, (desk, [, n]) => { if (!n) { desk.push({ probes: [] }, 'no probes', { same: true }); return 'There are no probes any more.'; } desk.probe(netOf(desk.now.d, n), false); return 'It is off.'; }],
    [`(?:press|push) (\\w+)(?: for ${N} ?(ms|s))?`, (desk, [, r, n, u]) => { const ref = partOf(desk.now.d, r); desk.press(ref, true); desk.live.step(n ? Number(n) * (u === 'ms' ? 1e-3 : 1) : 0.1); desk.press(ref, false); return `${ref} was pressed for ${show(n ? Number(n) * (u === 'ms' ? 1e-3 : 1) : 0.1, 's')}.`; }],
    [`(hold|let go of|release) (\\w+)`, (desk, [, how, r]) => { const ref = partOf(desk.now.d, r), down = /^hold/i.test(how); desk.press(ref, down); return `${ref} is ${down ? 'held down' : 'let go'}.`; }],
    [`(?:turn|set) (\\w+) to ${N} ?(?:%|percent)`, (desk, [, r, n]) => { const ref = partOf(desk.now.d, r); desk.turn(ref, Number(n) / 100); return `${ref} stands at ${n} %.`; }],
    [`(?:make it |it is |it gets |let it be |turn the light )(dark|dusk|bright|day|light|night)|(?:the light is |set the light to |it has )?${N} ?lux`, (desk, [, how, n]) => { const list = [...desk.now.d.parts.values()].filter((p) => p.def.light), lux = n !== undefined ? Number(n) : { dark: 0.5, night: 0.5, dusk: 8, bright: 1000, day: 1000, light: 100 }[how.toLowerCase()]; if (!list.length) throw error('Nothing here looks at the light'); for (const p of list) desk.light(p.ref, lux); return `${listed(list.map((p) => p.ref))} has ${lux} lux.`; }],
    [`(?:it is |make it |the temperature is |set the temperature to )?${N} ?(?:°c|° c|degrees|°|c)`, (desk, [, n]) => { const list = [...desk.now.d.parts.values()].filter((p) => p.def.name === 'DS18B20'); if (!list.length) throw error('There is no thermometer here'); for (const p of list) desk.warm(p.ref, Number(n)); return `${listed(list.map((p) => p.ref))} is at ${n} degrees.`; }],

    // ---- What is changed ----
    [`(?:mend|fix|repair)(?: it| everything| all| all of it)?`, (desk) => desk.mendAll()],
    [`(?:mend|fix|repair) (?:number )?(\\d+)`, (desk, [, n]) => desk.mend(Number(n) - 1)],
    [`undo`, (desk) => { const { said } = desk.now; if (!desk.step(-1)) throw error('There is nothing to undo'); return `Undone: ${said}.`; }],
    [`redo`, (desk) => { if (!desk.step(1)) throw error('There is nothing to do again'); return `Done again: ${desk.now.said}.`; }],
    [`(?:tidy(?: it)?(?: up)?|draw it (?:again|anew))`, (desk) => { desk.tidy(); return 'It is drawn anew.'; }],
    [`(?:an? )?(?:empty|new|blank) (?:sheet|circuit|page)|clear(?: it| everything)?|start over`, (desk) => { desk.clear(); return 'An empty sheet, with a supply VCC of 5 V. Drag parts onto it, or say what to add.'; }],
    [`add (?:a |an |another )?(.+?)(?: called (\\w+))?(?: (?:from|between) (\\S+) (?:to|and) (\\S+))?`, (desk, [, words, ref, a, b]) => {
        const t = thingOf(words), { d } = desk.now, fresh = (w) => { try { return netOf(d, w); } catch { if (/^[^\s,=#.]+$/.test(w)) return w; throw error(`"${w}" is no name for a net`); } }, nets = a ? [fresh(a), fresh(b)] : [];
        if (ref && refIn(d, ref)) throw error(`There is a ${ref} already`);
        const name = desk.add(t.what, { nets, ...(ref ? { ref } : {}) });
        if (t.value !== undefined) desk.value(name, t.value);
        return `${name} is there: ${desk.now.d.part(name).text}${a ? ` from ${nets[0]} to ${nets[1]}` : '. Join its pins by wires, or say "join ' + name + '.1 to ..."'}.`;
    }],
    [`(?:remove|delete|take out|take away) (\\w+)|take (\\w+) (?:out|away)`, (desk, [, p, q]) => { const ref = partOf(desk.now.d, p || q); desk.remove(ref); return `${ref} is gone.`; }],
    [`(?:join|connect|wire) (.+?) (?:to|and|with) (.+)`, (desk, [, a, b]) => { const { d } = desk.now, net = desk.join(endOf(d, a), endOf(d, b)); return `They are joined on ${net}.`; }],
    [`(?:cut|unjoin|disconnect) (.+)`, (desk, [, a]) => { const end = endOf(desk.now.d, a); if (end.net) throw error('Say which pin to take off, as in "cut R1.2"'); desk.unjoin(end.ref, end.pin); return `${end.ref} is off that net.`; }],
    [`(?:call|rename) (?:the net )?(\\S+) (?:to |into )?(\\S+)`, (desk, [, a, b]) => { const net = netOf(desk.now.d, a); desk.name(net, b); return `${net} is called ${b}.`; }],

    // ---- The board ----
    [`(?:make|lay out|show|build|draw)(?: me)? (?:the |a )?(?:board|pcb)|(?:the )?board`, async (desk, m, ui) => { ui.view('board'); const b = await desk.lay(); return b.says.split('\n').slice(0, b.ok ? 2 : 6).join(' '); }],
    [`(?:the |make the )?board (?:is|be|of) ${N} ?(?:by|x) ?${N}(?: ?mm)?`, (desk, [, w, h]) => { if (!(w >= 8 && h >= 8 && w <= 400 && h <= 400)) throw error('A board has sides of 8 to 400 mm'); desk.push({ board: { ...desk.now.board, size: [Number(w), Number(h)] } }, `the board is ${w} by ${h} mm`, { same: true }); return `The board is to be ${w} by ${h} mm. Say "make the board".`; }],
    [`(?:the )?board (?:has|gets|with) (no )?(?:mounting )?holes|(?:the )?board (without) holes|(?:the )?board is as small as (?:it )?can be`, (desk, [all, no, without]) => { const board = { ...desk.now.board }; if (/small/.test(all)) delete board.size; else if (no || without) delete board.holes; else board.holes = true; desk.push({ board }, /small/.test(all) ? 'the smallest board' : board.holes ? 'a hole in each corner' : 'no holes', { same: true }); return /small/.test(all) ? 'It takes the smallest that everything goes on.' : board.holes ? 'It gets a hole of 3.2 mm in each corner.' : 'It gets no holes.'; }],
    [`put (\\w+) at ${N}[ ,]+${N}(?: ?mm)? on the board(?:,? turned (?:by )?(90|180|270)(?: degrees)?)?`, (desk, [, r, x, y, turn]) => { const ref = partOf(desk.now.d, r); desk.change((d) => { const { options } = d.part(ref); options.at = [Number(x), Number(y)]; if (turn) options.turn = Number(turn); }, `${ref} at ${x}, ${y} mm on the board`, {}, { same: true }); return `${ref} is to stand at ${x}, ${y} mm, from the lower left corner.`; }],
    [`(?:show|open)(?: me)? (?:the )?(schematic|sheet|program|firmware|code)`, (desk, [, what], ui) => { ui.view(/sch|she/i.test(what) ? 'sheet' : 'code'); return 'There it is.'; }],
    [`(?:set |make |change )?(\\w+)(?: is| to|:| =|=| ) ?(\\S+(?: ?(?:v|volts?|ohms?|k\u03a9|\u03a9|[munp]f|[mun]h))?)`, (desk, [, name, to]) => {
        const { d } = desk.now, ref = refIn(d, name), v = to.replace(/ /g, '').replace(/volts?$/i, 'V').replace(/v$/, 'V').replace(/ohms?$/i, '');
        if (ref) { desk.value(ref, v); return `${ref} is ${d.part(ref).def === desk.now.d.part(ref).def ? '' : 'now '}${/^[aeiou]/i.test(desk.now.d.part(ref).text) ? 'an' : 'a'} ${desk.now.d.part(ref).text}.`; }
        const net = [...d.nets().keys(), ...d.supplies.keys()].find((n) => n.toLowerCase() === name.toLowerCase());
        if (!net || !/V$/.test(v) || !Number.isFinite(value(v))) return null;
        desk.supply(net, v); return `${net} is fed with ${show(value(v), 'V')}.`;
    }],
].map(([form, act]) => [new RegExp(`^(?:${form})$`, 'i'), act]);

/** Does what a sentence says: the reply, or a promise of it. `ui.view(name)` brings something to the front. */
export function respond(desk, sentence, ui = { view() {} }) {
    const s = sentence.trim().replace(/\s+/g, ' ').replace(/[?.!]+$/, '').replace(/^(?:please|now) /i, ''), made = recipeOf(s);
    if (made) { desk.wish = true; desk.make(made); ui.view('sheet'); return `${made.about}${desk.trouble ? ` ${desk.trouble}` : ''}`; }
    if (!desk.now) throw error(`Not understood. Try ${quote([EXAMPLES.make[2], EXAMPLES.make[5]])}`);
    for (const [form, act] of FORMS) {
        const m = form.exec(s);
        if (!m) continue;
        const reply = act(desk, m, ui);
        if (reply !== null) return reply;
    }
    throw error(`Not understood. Try ${quote([EXAMPLES.make[3], EXAMPLES.change[1], EXAMPLES.ask[0]])}`);
}
