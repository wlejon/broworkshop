// lib/circuit/firmware/wiring.js — what each pin of a microcontroller is for, read from the design: a pin with a
// resistor and an LED on it is an output, one with a button an input, two with pull-ups on the two-wire bus a bus.
//
//   const w = wiring(d);
//   w.hertz;  w.pins;        // [{ pin: 'PB0', net: 'light', name: 'light', use: 'led', active: 'high', parts: ['R2', 'D1'], says }]
//   w.bus;  w.serial;  w.spi;        // { sda, scl }, { tx, rx } and { sck, mosi, miso } as pins, or null
//   wiring(d, { uses: { fan: 'pwm', sense: 'analog' } });      // where the design does not say it
//
// Uses: led, switch (a transistor), out, button, in, analog, pwm, sda, scl, tx, rx, mosi, miso, sck, free.

import { isGround } from '../design.js';
import { show } from '../units.js';
import { kindOf } from './chips.js';

export const USES = ['led', 'switch', 'out', 'button', 'in', 'analog', 'pwm', 'sda', 'scl', 'tx', 'rx', 'mosi', 'miso', 'sck', 'free'];

const LINES = { sda: 1, scl: 1, rx: 1, tx: 1, mosi: 1, miso: 1, sck: 1 };

/** The microcontroller of a design; `ref` where there are several. */
export function chipOf(d, ref = null) {
    const all = [...d.parts.values()].filter((p) => p.def.mcu);
    if (ref) { const p = d.part(ref); if (!p.def.mcu) throw new RangeError(`firmware: ${ref} is an ${p.def.name}, no microcontroller`); return p; }
    if (!all.length) throw new RangeError('firmware: there is no microcontroller in the design');
    if (all.length > 1) throw new RangeError(`firmware: there are several microcontrollers, ${all.map((p) => p.ref).join(', ')}: say which by ref`);
    return all[0];
}
/** Its clock: { hertz, crystal }, from the crystal at its pins, else 8 MHz from inside. */
export function clockOf(d, part) {
    const at = (part.def.crystal || []).map((n) => part.net(n));
    for (const p of d.parts.values()) if (p.def.name === 'crystal' && at.length === 2 && p.pins.every((q) => at.includes(p.nets.get(q.n))) && at[0] !== at[1]) return { hertz: p.value, crystal: p.ref };
    return { hertz: 8e6, crystal: null };
}

/** A net's name as one in C: letters, digits and underscores, small. */
export const cName = (net) => { const n = net.replace(/([a-z])([A-Z])/g, '$1_$2').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase(); return /^[a-z]/.test(n) ? n : `n_${n}`; };

/** What the pins are for: { part, chip, hertz, crystal, pins, bus, serial, spi, vcc, doubts }. */
export function wiring(d, { ref = null, uses = {}, hertz = null } = {}) {
    const part = chipOf(d, ref), chip = kindOf(part), FIXED = chip.fixed, clock = clockOf(d, part), nets = d.nets(), volts = d.volts(), doubts = [], pins = [], seen = new Set();
    for (const n in uses) { if (!nets.has(n)) throw new RangeError(`firmware: there is no net ${n} to give a use to`); if (!USES.includes(uses[n])) throw new RangeError(`firmware: there is no use '${uses[n]}': there are ${USES.join(', ')}`); }
    const vcc = volts.get(part.net('VCC')) ?? null, others = (net, not) => (nets.get(net) || []).filter((o) => !not.includes(o.part)), far = (o) => o.part.nets.get(o.part.pins.find((p) => p !== o.pin).n);
    const high = (n) => volts.has(n) && volts.get(n) > 0, held = (n) => volts.has(n);

    /** What hangs on a net: { use, active, parts, says }, going on through one resistor. */
    const look = (net, not, deep = 0) => {
        const on = others(net, not), pull = on.find((o) => o.part.kind === 'R' && held(far(o)) && far(o) !== net), out = [];
        for (const o of on) {
            const { part: p, pin } = o, two = p.pins.length === 2;
            if (p.def.led) {
                const end = far(o), toGround = pin === p.pins[0], after = held(end) ? end : others(end, [p]).filter((q) => q.part.kind === 'R').map(far).find(held);
                if (after !== undefined) out.push({ rank: 9, use: 'led', active: toGround ? 'high' : 'low', parts: [p.ref], says: `lights ${p.ref} when ${toGround ? 'high' : 'low'}` });
            } else if ((p.kind === 'M' && pin.name === 'G') || (p.kind === 'Q' && pin.name === 'B')) {
                const n = /^n/.test(p.def.units[0].shape);
                out.push({ rank: 9, use: 'switch', active: n ? 'high' : 'low', parts: [p.ref], says: `turns ${p.ref} on when ${n ? 'high' : 'low'}` });
            } else if (p.kind === 'SW') {
                const end = far(o);
                if (held(end)) out.push({ rank: 8, use: 'button', active: isGround(end) ? 'low' : 'high', pull: pull ? pull.part.ref : null, parts: [p.ref, ...(pull ? [pull.part.ref] : [])], says: `is pulled ${isGround(end) ? 'down' : 'up'} by ${p.ref}` });
            } else if (p.kind === 'RV' && pin.name === 'W') out.push({ rank: 8, use: 'analog', parts: [p.ref], says: `is the wiper of ${p.ref}` });
            else if (p.def.model?.amp && pin.role === 'out') out.push({ rank: 8, use: 'analog', parts: [p.ref], says: `is given by ${p.ref}` });
            else if (p.kind === 'U' && pin.role === 'in') out.push({ rank: 7, use: 'out', active: 'high', parts: [p.ref], says: `goes to ${pin.name} of ${p.ref}` });
            else if (p.kind === 'U' && (pin.role === 'out' || pin.role === 'oc')) out.push({ rank: 7, use: 'in', active: 'high', pull: pull ? pull.part.ref : pin.role === 'oc' ? null : 'driven', parts: [p.ref], says: `is given by ${pin.name} of ${p.ref}` });
            else if (p.kind === 'R' && two && !held(far(o)) && !deep) { const more = look(far(o), [...not, p], 1); if (more) out.push({ ...more, rank: more.rank - 0.5, parts: [p.ref, ...more.parts] }); }
        }
        // A divider, or a resistor to a sensor, with nothing else on it.
        const rs = on.filter((o) => o.part.kind === 'R' && held(far(o)));
        if (!deep && rs.some((o) => isGround(far(o))) && rs.some((o) => high(far(o)))) out.push({ rank: 6, use: 'analog', parts: rs.map((o) => o.part.ref), says: `is between ${rs.map((o) => o.part.ref).join(' and ')}` });
        else if (!deep && on.some((o) => o.part.kind === 'C' && isGround(far(o))) && on.some((o) => o.part.kind === 'R' && !held(far(o)))) out.push({ rank: 5, use: 'analog', parts: on.map((o) => o.part.ref), says: 'is smoothed by a capacitor' });
        return out.sort((a, b) => b.rank - a.rank)[0] || null;
    };
    const byName = (net) => { const m = /(?:^|_|\W)(sda|scl|tx|txd|rx|rxd|mosi|miso|sck)\d?$/i.exec(net); return m ? m[1].toLowerCase().replace(/^([tr]x)d$/, '$1') : null; };
    const pulled = (net) => (nets.get(net) || []).some((o) => o.part.kind === 'R' && high(far(o)));

    for (const p of part.pins) {
        const net = part.nets.get(p.n);
        if (!net || !/^(P[A-Z]\d+|ADC\d)$/.test(p.name) || volts.has(net)) continue;
        if (clock.crystal && part.def.crystal.includes(p.name)) continue;
        const found = look(net, [part]), said = byName(net), plug = (nets.get(net) || []).filter((o) => o.part.def.connector).map((o) => o.part.ref);
        let one = { pin: p.name, net, name: cName(net), use: 'free', active: 'high', pull: null, parts: plug, says: plug.length ? `goes to ${plug.join(' and ')}` : 'goes to nothing that says what it is for', ...(found || {}) };
        // A bus goes to the chips on it as well as to a plug.
        const on = found && found.parts.length ? [...new Set([...found.parts.filter((r) => d.part(r).kind === 'U'), ...plug])] : plug;
        if (said && FIXED[said] === p.name) one = { ...one, use: said, chip: on.length > plug.length, says: `is ${said.toUpperCase()}${on.length ? `, to ${on.join(' and ')}` : ''}` };
        else if (said && !found) doubts.push(`${net} is on ${p.name}, and the chip has ${FIXED[said] ? `${said.toUpperCase()} on ${FIXED[said]}` : `no ${said.toUpperCase()}`}: it has to be done by the program${FIXED[said] ? ', or the wire moved' : ''}`);
        if (uses[net]) one.use = uses[net];
        if (one.use in LINES && FIXED[one.use] !== p.name) throw new RangeError(`firmware: ${net} is on ${p.name}, and ${FIXED[one.use] ? `${one.use.toUpperCase()} is on ${FIXED[one.use]} alone` : `the ${chip.name} has no ${one.use.toUpperCase()}`}`);
        if (one.use === 'analog' && chip.adc[p.name] === undefined) { if (uses[net]) throw new RangeError(`firmware: ${net} is on ${p.name}, which has no converter: ${chip.measures} have one`); doubts.push(`${net} looks like a voltage to measure, and ${p.name} has no converter: move it to ${chip.measures}`); one.use = 'in'; }
        if (/^ADC/.test(p.name)) one.use = 'analog';
        if (one.use === 'pwm' && !chip.pwm[p.name]) throw new RangeError(`firmware: ${net} is on ${p.name}, which has no pulse width output; ${Object.keys(chip.pwm).join(', ')} have one`);
        if (['sda', 'scl'].includes(one.use) && !pulled(net)) doubts.push(`${net} has no resistor to the supply: the bus needs 4k7 on each of its lines`);
        delete one.rank;
        while (seen.has(one.name)) one.name += '_2';
        seen.add(one.name); pins.push(one);
    }
    const of = (use) => pins.find((p) => p.use === use) || null, two = (a, b, needs) => { const x = of(a), y = of(b); return needs ? (x && y ? { [a]: x, [b]: y } : null) : x || y ? { [a]: x, [b]: y } : null; };
    pins.sort((a, b) => (a.pin < b.pin ? -1 : 1));
    // SPI is for the chips on it; lines that go to a plug alone are for the programmer.
    const sck = of('sck'), mosi = of('mosi'), miso = of('miso'), spi = FIXED.tx && sck && (mosi || miso) && [sck, mosi, miso].some((p) => p && p.chip) ? { sck, mosi, miso } : null, select = pins.find((p) => p.pin === 'PB2');
    if (spi && select && ['in', 'button'].includes(select.use)) doubts.push(`${select.net} is an input on PB2, and while it is low SPI is no master: move it to another pin`);
    return { part, chip, hertz: hertz || clock.hertz, crystal: clock.crystal, pins, bus: two('sda', 'scl', true), serial: two('tx', 'rx', false), spi, vcc, doubts, describe: () => describe({ part, hertz: hertz || clock.hertz, crystal: clock.crystal, pins, doubts }) };
}

function describe({ part, hertz, crystal, pins, doubts }) {
    return [`${part.ref}, an ${part.def.name} at ${show(hertz, 'Hz')} ${crystal ? `by ${crystal}` : 'from inside'}`, ...pins.map((p) => `${p.pin}  ${p.net}: ${p.use === 'free' ? 'free' : p.use}; ${p.says}`), ...doubts.map((s) => `- ${s}`)].join('\n');
}
