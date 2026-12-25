// apps/circuit/wishes.js: what is wished of a whole circuit and not of one part: brighter, in another colour, faster, fed
// from something else, one light more; and how long a battery lasts. Each does it to the desk and gives the reply.

import { design, isGround, mark, nearest, show } from '/lib/circuit/index.js';
import { free, freshNet } from './mends.js';
import { build, sourceOf } from './recipes.js';

const error = (text) => new Error(text), K = '\u03a9', MOST = 0.02;
const listed = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0] || '');
const leds = (d) => [...d.parts.values()].filter((p) => p.def.led);

/** Each LED that has a resistor of its own: { led, r, net (between them), amps }, `amps` when it is lit, from the highest supply. */
function lamps(d) {
    const nets = d.nets(), volts = d.volts(), high = Math.max(0, ...[...volts].filter(([n]) => !isGround(n)).map(([, v]) => v)), regulated = [...d.parts.values()].find((p) => p.def.gives), feed = regulated ? regulated.def.gives : high;
    return leds(d).flatMap((led) => {
        for (const net of new Set(led.nets.values())) {
            const on = nets.get(net) || [], r = on.map((o) => o.part).find((p) => p.kind === 'R');
            if (r && on.length === 2 && !volts.has(net)) return [{ led, r, net, amps: Math.max(0, (feed - led.def.drop) / r.value) }];
        }
        return [];
    });
}
/** The circuit as it was asked for in words, while nothing else was changed of it, or null. */
export const asked = (desk) => { const { made, text } = desk.now || {}; return made && made.text === text ? made : null; };
/** Remembers what the circuit was asked for with. */
export const remember = (desk, { name, options, source, bare }, bright = 1) => { desk.now.made = { name, options, source, bare, bright, text: desk.now.text }; };

/** The same circuit once more with something else about it, as one step. */
function again(desk, m, { options = {}, source = m.source }, said) {
    const next = build(m.name, { ...m.options, ...options }, source, m.bare), d = design(next.text);
    if (m.bright !== 1) dim(d, m.bright);
    desk.push({ d, text: next.text, places: null, program: next.program, main: next.main, uses: next.uses, probes: next.probes, about: next.about }, said);
    remember(desk, next, m.bright);
    return next;
}
/** Gives every LED `by` times the light, as far as it bears it: what was changed, [{ r, from, to, amps }]. */
function dim(d, by) {
    return lamps(d).flatMap(({ r, led, amps }) => {
        const to = Math.min(MOST, amps * by), least = Math.max(0.3e-3, to), value = nearest((r.value * amps) / least, 'E12', by > 1 ? 'up' : ''), from = r.value;
        if (value === from) return [];
        r.value = value;
        return [{ r: r.ref, led: led.ref, from, to: value, amps: (amps * from) / value }];
    });
}

/** Brighter or less bright, by the resistors of its LEDs. */
export function brighter(desk, by) {
    const d = design(desk.now.text), all = lamps(d), m = asked(desk);
    if (!leds(d).length) throw error('There is no light in it');
    if (!all.length) throw error(`${leds(d)[0].ref} has no resistor of its own that could be changed; put one in: “add a 220 resistor”`);
    const done = dim(d, by);
    if (!done.length || (by > 1 && done.every((x) => x.to >= x.from))) throw error(by > 1 ? `${listed(all.map((x) => x.led.ref))} ${all.length > 1 ? 'get' : 'gets'} about ${show(all[0].amps, 'A', 2)} already, and ${show(MOST, 'A')} is what such an LED bears. For more light: “add another light”` : 'It is as dim as it goes');
    desk.push({ d }, by > 1 ? 'brighter' : 'less bright', { same: true });
    if (m) remember(desk, m, m.bright * by);
    const [x] = done;
    return `${listed(done.map((o) => o.r))} ${done.length > 1 ? 'are' : 'is'} ${mark(x.to, K)} now, not ${mark(x.from, K)}: about ${show(x.amps, 'A', 2)} through ${done.length > 1 ? 'each light' : x.led}.`;
}

/** Its lights in another colour. A resistor goes with it, for the same current. */
export function coloured(desk, color) {
    const { d } = desk.now, all = leds(d), next = design(desk.now.text);
    if (!all.length) throw error('There is no light in it');
    if (all.every((p) => p.def.name === `LED-${color}`)) throw error(`${all.length > 1 ? 'They are' : 'It is'} ${color} already`);
    const m = asked(desk);
    if (m && m.options.other === undefined && m.name !== 'turns') { again(desk, m, { options: { color } }, `${color} lights`); return `${listed(all.map((p) => p.ref))} ${all.length > 1 ? 'are' : 'is'} ${color} now, with the resistor for that.`; }
    const was = new Map(lamps(next).map((x) => [x.led.ref, x]));
    for (const p of all) {
        const nets = Object.fromEntries(p.nets), x = was.get(p.ref), order = [...next.parts];
        next.parts.delete(p.ref); next.add(p.ref, `LED-${color}`, nets);
        const fresh = next.parts.get(p.ref); next.parts = new Map(order.map(([k, o]) => [k, k === p.ref ? fresh : o]));
        if (x) { const now = lamps(next).find((y) => y.led.ref === p.ref); if (now && now.amps > 0) next.part(x.r.ref).value = nearest((x.r.value * now.amps) / x.amps, 'E12', 'up'); }
    }
    desk.push({ d: next }, `${color} lights`);
    return `${listed(all.map((p) => p.ref))} ${all.length > 1 ? 'are' : 'is'} ${color} now.`;
}

/** Blinks at another rate, or keeps its time for longer: `by` is how many times as fast, `hertz` or `seconds` say it outright. */
export function paced(desk, { by = 1, hertz = null, seconds = null }) {
    const m = asked(desk);
    if (m && (m.name === 'blink' || m.name === 'turns')) {
        const from = m.options.hertz || 1, to = hertz ?? (seconds !== null ? 1 / seconds : from * by);
        again(desk, m, { options: { hertz: to } }, `blinks ${to >= 1 ? `${show(to)} times a second` : `every ${show(1 / to, 's')}`}`);
        return `It blinks ${to >= 1 ? `${show(to, '', 2)} time${to === 1 ? '' : 's'} a second` : `once in ${show(1 / to, 's', 2)}`} now, by other values of R1, R2 and C1.`;
    }
    if (m && m.name === 'timer') {
        const to = seconds ?? (hertz === null ? (m.options.seconds || 10) / by : null);
        if (to === null) throw error('It keeps a time and does not blink; say how long: “make it 30 seconds”');
        again(desk, m, { options: { seconds: to } }, `on for ${show(to, 's')}`);
        return `The light stays on for ${to >= 60 ? `${+(to / 60).toFixed(1)} minutes` : show(to, 's', 2)} now, by other values of R1 and C1.`;
    }
    throw error([...desk.now.d.parts.values()].some((p) => p.def.name === 'NE555') ? 'The circuit was changed since it was made: its pace goes by R1, R2 and C1, so say “R2 is 47k”' : 'Nothing in it blinks or keeps a time; ask for one: “a red light that blinks twice a second”');
}

/** The same circuit from another source. */
export function fedFrom(desk, words) {
    const m = asked(desk), source = sourceOf(words);
    if (!m) { const nets = [...desk.now.d.supplies.keys()].filter((n) => !isGround(n)); throw error(nets.length === 1 ? `The circuit was changed since it was made, so it is not built anew. Its supply can be set: “${nets[0]} is ${source.volts} V”` : 'Say which supply, as in “VCC is 9 V”'); }
    again(desk, m, { source: words }, `from ${source.says}`);
    return `It is fed from ${source.says} now, and its resistors go with that.${desk.trouble ? ` ${desk.trouble}` : ''}`;
}

/** One light more beside one that is there, with a resistor like it. */
export function another(desk, count = 1) {
    const d = design(desk.now.text), [like] = lamps(d);
    if (!like) throw error('There is no light with a resistor in it that could be had twice; say “add a red led”');
    const { led, r, net, amps } = like, far = (p) => p.pins.map((q) => p.nets.get(q.n)).find((n) => n !== net), pins = [far(r), far(led)].flatMap((n) => (d.nets().get(n) || []).filter((o) => o.part.def.mcu)), sharing = lamps(d).filter((x) => far(x.led) === far(led) && far(x.r) === far(r)).length;
    if (pins.length && (sharing + count) * amps > 0.04) throw error(`A pin of ${pins[0].part.ref} gives 40 mA at most, so no more lights go on it`);
    const added = [];
    for (let k = 0; k < count; k++) {
        const own = freshNet(d), a = free(d, 'R'), swap = (p) => p.pins.map((q) => { const n = p.nets.get(q.n); return n === net ? own : n; });
        d.add(a, r.value, swap(r));
        const b = free(d, 'D'); d.add(b, led.def.name, swap(led));
        added.push(b, a);
    }
    desk.push({ d }, `${count > 1 ? `${count} lights` : 'a light'} more`);
    return `${listed(added)} ${added.length > 2 ? 'are' : 'are'} beside ${led.ref} and ${r.ref}, and light up with ${led.ref}.`;
}

/** How long a battery lasts: `words` is one that was named, else the one that feeds it. */
export function lasting(desk, words = '') {
    const { d, made } = desk.now, { found } = (desk.faults, desk.now), named = /^(\d+(?:\.\d+)?) ?m ?ah?\b/i.exec(words.trim());
    if (!found.rest) throw error(found.notes[0] || 'Nothing could be calculated');
    let source = sourceOf(words && !named ? words : made ? made.source : ''), guess = '';
    if (!source.mAh && !named) {
        // A plug never runs down; what a battery of that voltage would do is still worth knowing.
        const volts = Math.max(...Object.keys(found.rest.feeds).map((n) => d.supplies.get(n) || 0));
        source = volts > 6.5 ? { ...sourceOf('battery'), says: 'a battery of 9 V' } : sourceOf('batteries');
        guess = 'It has no battery. On ';
    }
    const mAh = named ? Number(named[1]) : source.mAh, rest = Object.values(found.rest.feeds).reduce((a, i) => a + Math.max(0, i), 0), own = lamps(d), lit = own.reduce((a, x) => a + x.amps, 0), now = own.reduce((a, x) => a + Math.abs((found.rest.part(x.led.ref) || { amps: 0 }).amps || 0), 0), off = Math.max(0, rest - now), on = off + lit;
    const says = (amps) => { const h = mAh / (amps * 1000); return h < 1.5 ? `${Math.max(1, Math.round(h * 60))} minutes` : h < 72 ? `${Math.round(h)} hours` : h < 24 * 60 ? `${Math.round(h / 24)} days` : `${Math.round(h / 24 / 30)} months`; };
    const what = `${named ? `a battery of ${mAh} mAh` : `${source.says} (${mAh} mAh taken)`}`, always = made && made.name === 'light' && lit > 0, blinks = made && (made.name === 'blink' || made.name === 'turns');
    if (!(rest > 1e-7 || on > 1e-7)) return 'It takes next to nothing: the battery wears out by itself first.';
    const about = blinks ? `about ${says(made.name === 'turns' ? on - lit / 2 : (on + off) / 2)}, taking ${show(made.name === 'turns' ? on - lit / 2 : (on + off) / 2, 'A', 2)} on the average` : !lit || always ? `about ${says(always ? Math.max(rest, lit) : rest)}, taking ${show(always ? Math.max(rest, lit) : rest, 'A', 2)}` : `about ${says(on)} with the light on (${show(on, 'A', 2)})${off > 1e-6 ? ` and ${says(off)} with it off (${show(off, 'A', 2)})` : ''}`;
    return `${guess}${guess ? what : `${what[0].toUpperCase()}${what.slice(1)}`} ${guess ? 'it would last' : `last${/batteries/.test(what) ? '' : 's'}`} ${about}.`;
}
