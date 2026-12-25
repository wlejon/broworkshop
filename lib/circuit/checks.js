// lib/circuit/checks.js — what is wrong with a circuit before anything is made, each fault a sentence
// with what to do about it.
//
//   check(d);                     // { ok, faults: [{ kind, level, says, remedy, refs, nets }], problems: [sentences] }
//   check(d, { bench: b });       // with what the calculation at rest finds: power, currents, voltages over their ratings
//
// `level` is 'wrong' for what does not work or breaks, and 'doubt' for what is usually a mistake.

import { isGround } from './design.js';
import { WATTS } from './parts.js';
import { isSold, mark, nearest, show } from './units.js';

const list = (names, most = 8) => { const a = [...new Set(names)], s = a.slice(0, most); return a.length > most ? `${s.join(', ')} and ${a.length - most} more` : s.length > 1 ? `${s.slice(0, -1).join(', ')} and ${s[s.length - 1]}` : s[0] || ''; };
const at = ({ part, pin }) => (pin.name === pin.n ? `${part.ref} pin ${pin.n}` : `${part.ref} ${pin.name}`);
const V = (x) => show(x, 'V');

/** Faults that are seen from what is joined to what. */
export function check(d, { bench = null, op = null } = {}) {
    const faults = [], nets = d.nets(), volts = d.volts(), parts = [...d.parts.values()];
    const say = (kind, level, says, remedy, refs = [], on = []) => faults.push({ kind, level, says, remedy, refs, nets: on });
    const supplyPins = (role) => parts.flatMap((part) => part.pins.filter((p) => p.role === role).map((pin) => ({ part, pin, net: part.nets.get(pin.n) })));

    // ---- Nothing, and nothing joined ----
    if (!parts.length) { say('empty', 'wrong', 'There is nothing in the circuit', 'Add parts to it'); return result(faults); }
    if (![...nets.keys()].some(isGround)) say('ground', 'wrong', 'The circuit has no ground', "Call the net that all voltages are measured from 'GND'");
    for (const part of parts) {
        const open = part.pins.filter((p) => !part.nets.has(p.n) && !part.open.has(p.n) && p.role !== 'nc');
        const of = (...roles) => open.filter((p) => roles.includes(p.role)), names = (l) => list(l.map((p) => (p.name === p.n ? `pin ${p.n}` : p.name)));
        const inputs = of('in'), feeds = of('supply', 'ground'), others = of('passive', 'io', 'out', 'oc', 'source');
        if (inputs.length) say('floating', 'wrong', `${names(inputs)} of ${part.ref} ${inputs.length > 1 ? 'are inputs' : 'is an input'} joined to nothing, and will follow any noise`, part.def.model?.amp ? 'Join the plus input of an amplifier that is not used to a voltage within its range, and its minus input to its output' : 'Tie it to the ground or the supply, directly or by 10k; if it may be left open, say nc', [part.ref]);
        if (feeds.length) say('unfed', 'wrong', `${names(feeds)} of ${part.ref} ${feeds.length > 1 ? 'are' : 'is'} joined to nothing: it has no supply`, 'Join every supply and ground pin, also where several have one name', [part.ref]);
        if (others.length && part.pins.length <= 3) say('floating', 'wrong', `${part.ref} (${part.label || part.def.name}) has ${names(others)} joined to nothing`, 'Join it, or take the part out', [part.ref]);
        else if (others.length) say('open', 'doubt', `${names(others)} of ${part.ref} ${others.length > 1 ? 'are' : 'is'} joined to nothing`, "Join what is needed and say of the rest that it is open on purpose: 'nc=*'", [part.ref]);
    }
    for (const [n, on] of nets) {
        // A supply from outside, and the ground it goes back to, have their other end there.
        if (d.supplies.has(n) || (isGround(n) && d.supplies.size)) continue;
        if (on.length === 1 && on[0].part.kind !== 'TP') say('floating', 'wrong', `The net ${n} is only at ${at(on[0])}: it goes nowhere`, 'Join something to it; often its name is written in two ways', [on[0].part.ref], [n]);
    }
    for (const n of d.supplies.keys()) if (!nets.has(n)) say('floating', 'doubt', `The supply ${n} is used by nothing`, 'Take it out, or look for its name written in another way', [], [n]);
    // Names that differ in the size of their letters alone.
    const seen = new Map();
    for (const n of nets.keys()) { const k = n.toLowerCase(); if (seen.has(k)) say('names', 'doubt', `The nets ${seen.get(k)} and ${n} differ in the size of their letters alone, and are not joined`, 'Write them in one way if they are one net', [], [seen.get(k), n]); seen.set(k, n); }

    // ---- Supplies ----
    for (const part of parts) {
        const at2 = part.pins.length === 2 ? part.pins.map((p) => part.nets.get(p.n)) : null;
        if (at2 && at2[0] !== undefined && at2[0] === at2[1]) say('bypassed', 'doubt', `Both ends of ${part.ref} are on ${at2[0]}: it does nothing`, 'Join one of them elsewhere, or take it out', [part.ref], [at2[0]]);
        // Next to no resistance between two supplies.
        if (!at2 || !at2[0] || !at2[1] || at2[0] === at2[1] || !volts.has(at2[0]) || !volts.has(at2[1])) continue;
        const u = volts.get(at2[0]) - volts.get(at2[1]), ohms = part.kind === 'R' ? part.value : part.kind === 'L' || part.kind === 'FB' || part.kind === 'F' ? 0 : null;
        if (u && ohms !== null && ohms < 0.5) say('short', 'wrong', `${part.ref} joins ${at2[0]} to ${at2[1]} with next to no resistance: that shorts ${V(Math.abs(u))}`, 'Put the load between them, or join it elsewhere', [part.ref], at2);
        if (part.kind === 'D' && u > 0 && !part.def.zener) say('short', 'wrong', `${part.ref} conducts straight from ${at2[0]} (${V(volts.get(at2[0]))}) to ${at2[1]} (${V(volts.get(at2[1]))})`, part.def.led ? `Put a resistor of ${mark(nearest(Math.max(1, (u - part.def.drop) / 0.005), 'E12', 'up'), '\u03a9')} in series` : 'Turn it round, or put what it feeds in series', [part.ref], at2);
    }
    for (const { part, pin, net } of supplyPins('supply')) {
        if (!net) continue;
        if (isGround(net)) { say('short', 'wrong', `The supply pin ${pin.name} of ${part.ref} is on the ground`, 'Join it to its supply', [part.ref], [net]); continue; }
        if (!volts.has(net) && !fed(net, nets, volts)) say('unfed', 'wrong', `${part.ref} is fed by ${net}, which nothing gives a voltage`, `Say what it is: 'supply ${net} 5V', or join it to a regulator's output`, [part.ref], [net]);
        const v = volts.get(net), low = part.pins.find((p) => p.role === 'ground'), under = low && volts.get(part.nets.get(low.n)), u = v - (under ?? 0);
        if (v === undefined || !part.def.range) continue;
        const [least, most] = part.def.range;
        if (u > most) say('rating', 'wrong', `${part.ref} (${part.def.name}) gets ${V(u)} and works with ${V(most)} at most`, 'Take a part that stands it, or a lower supply', [part.ref], [net]);
        else if (u < least) say('rating', 'wrong', `${part.ref} (${part.def.name}) gets ${V(u)} and needs ${V(Number(least.toPrecision(3)))}`, part.def.gives ? 'Take a regulator with a lower drop, or a higher supply' : 'Take a part for lower voltages, or a higher supply', [part.ref], [net]);
    }
    for (const { part, pin, net } of supplyPins('ground')) if (net && volts.get(net) > 0) say('short', 'wrong', `The ground pin ${pin.name} of ${part.ref} is on ${net} (${V(volts.get(net))})`, 'Join it to the ground', [part.ref], [net]);

    // ---- Outputs against each other ----
    for (const [n, on] of nets) {
        const strong = on.filter((o) => o.pin.role === 'out'), gives = on.filter((o) => o.pin.role === 'source');
        if (new Set(strong.map(at)).size > 1) say('driven', 'wrong', `${list(strong.map(at))} are outputs joined on ${n}: where they differ they drive against each other`, 'Give each its own net and join them by a gate, by diodes, or by resistors', strong.map((o) => o.part.ref), [n]);
        if (gives.length > 1) say('driven', 'wrong', `${list(gives.map(at))} both feed ${n}`, 'Feed it from one of them, or by a diode from each', gives.map((o) => o.part.ref), [n]);
        if (gives.length && d.supplies.has(n)) say('driven', 'doubt', `${n} is fed by ${at(gives[0])} and also said to be a supply from outside`, `Take out 'supply ${n}', if it is the regulator's output`, [gives[0].part.ref], [n]);
        if (strong.length && volts.has(n)) say('short', 'wrong', `The output ${at(strong[0])} is on ${n}, which is held at ${V(volts.get(n))}`, 'Give the output a net of its own', [strong[0].part.ref], [n]);
        const pull = on.filter((o) => o.pin.role === 'oc');
        if (pull.length && !volts.has(n) && !on.some((o) => o.part.kind === 'R' || o.part.kind === 'D' || o.part.kind === 'L' || o.pin.role === 'io')) say('pull', 'doubt', `${at(pull[0])} only pulls down, and nothing pulls ${n} up`, 'Put 10k from it to the supply', [pull[0].part.ref], [n]);
    }

    // ---- What belongs to a chip ----
    const between = (a, b, kind) => parts.filter((p) => p.kind === kind && p.pins.length === 2 && ((p.nets.get('1') === a && p.nets.get('2') === b) || (p.nets.get('1') === b && p.nets.get('2') === a)));
    const need = new Map();
    for (const part of parts) {
        if (part.kind !== 'U') continue;
        const grounds = [...new Set(part.pins.filter((p) => p.role === 'ground').map((p) => part.nets.get(p.n)).filter(Boolean))], ground = [...nets.keys()].find(isGround), feeds = [...new Set(part.pins.filter((p) => ['supply', 'source'].includes(p.role)).map((p) => part.nets.get(p.n)).filter(Boolean))];
        for (const net of [...feeds, ...grounds.filter((g) => !isGround(g))]) {
            const near = [...new Set([...grounds, ground])].filter(Boolean).flatMap((g) => between(net, g, 'C')), size = part.def.caps ? 9e-7 : 1e-8, own = near.filter((c) => c.value >= size);
            if (!own.length) say('decoupling', 'wrong', `${part.ref} (${part.def.name}) has no capacitor of ${mark(size > 1e-7 ? 1e-6 : 1e-7, 'F')} or more from ${net} to the ground`, part.def.caps ? 'Put 1u to 22u of ceramic there, close to the regulator; without it the regulator may oscillate' : 'Put 100n there, as close to its supply pin as can be', [part.ref], [net]);
            else if (!part.def.caps) { if (!need.has(net)) need.set(net, { chips: [], caps: new Set() }); const k = need.get(net); k.chips.push(part.ref); own.forEach((c) => k.caps.add(c.ref)); }
        }
        if (part.def.reset) { const net = part.net(part.def.reset); if (net && !(nets.get(net) || []).some((o) => o.part.kind === 'R') && !volts.has(net)) say('pull', 'doubt', `${part.def.reset} of ${part.ref} has no resistor to its supply`, 'Put 10k there: the one inside is weak', [part.ref], [net]); }
        if (part.def.crystal) for (const [n, on] of nets) if (on.some((o) => o.part.def.name === 'crystal') && on.some((o) => o.part === part) && !between(n, ground, 'C').length) say('crystal', 'wrong', `The crystal's net ${n} has no capacitor to the ground`, 'Put 18p to 22p there, or what the crystal asks for', [part.ref], [n]);
    }
    for (const [net, k] of need) if (k.caps.size < k.chips.length) say('decoupling', 'doubt', `${list(k.chips)} share ${k.caps.size} capacitor${k.caps.size > 1 ? 's' : ''} on ${net}`, 'Give each chip its own 100n', k.chips, [net]);

    // ---- LEDs ----
    for (const part of parts) if (part.def.led) {
        const ends = part.pins.map((p) => part.nets.get(p.n)).filter(Boolean);
        if (ends.length === 2 && !ends.some((n) => limits(n, part, nets, volts))) say('led', 'wrong', `${part.ref} has nothing that limits its current`, `Put a resistor in series: at 5 V and 5 mA it is ${mark(nearest((5 - part.def.drop) / 0.005, 'E12', 'up'), '\u03a9')}`, [part.ref], ends);
    }

    // ---- Ratings, as far as the supplies tell; and values that are sold ----
    for (const part of parts) {
        const ends = part.pins.map((p) => volts.get(part.nets.get(p.n))), known = part.pins.length === 2 && ends.every((v) => v !== undefined), u = known ? ends[0] - ends[1] : 0;
        if (part.kind === 'C' && known) {
            const most = part.options.V ?? part.def.max.volts ?? 25;
            if (Math.abs(u) > most) say('rating', 'wrong', `${part.ref} stands ${V(most)}${part.options.V === undefined ? ' unless V= says more' : ''} and has ${V(Math.abs(u))} across it`, `Take one for ${V([6.3, 10, 16, 25, 35, 50, 63, 100, 250, 400].find((s) => s >= 1.5 * Math.abs(u)) || 630)}`, [part.ref]);
            else if (Math.abs(u) > 0.8 * most) say('rating', 'doubt', `${part.ref} is for ${V(most)} and has ${V(Math.abs(u))} across it: that is close, and a ceramic one loses much of its capacitance there`, 'Take one for half as much again', [part.ref]);
        }
        if (part.def.polar && known && u < 0) say('polarity', 'wrong', `${part.ref} is the wrong way round: its plus is ${V(-u)} below its minus`, 'Turn it: its first pin is plus', [part.ref]);
        if (part.kind === 'R' && known && part.value > 0) heat(part, u * u / part.value, say);
        if (part.kind === 'R' && part.value && !isSold(part.value, 'E24') && !isSold(part.value, 'E96')) say('value', 'doubt', `${part.ref} is ${mark(part.value, '\u03a9')}, which is not sold`, `Take ${mark(nearest(part.value, 'E24'), '\u03a9')}`, [part.ref]);
        if (part.kind === 'C' && part.value && !isSold(part.value, 'E12')) say('value', 'doubt', `${part.ref} is ${mark(part.value, 'F')}, which is hard to buy`, `Take ${mark(nearest(part.value, 'E6'), 'F')}`, [part.ref]);
    }
    if (bench || op) loads(d, op || bench.op(), say, volts);
    return result(faults);
}

function result(faults) {
    // One sentence for one fault; what is wrong first.
    const seen = new Set(), all = faults.filter((f) => { const k = f.says; if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => (a.level === b.level ? 0 : a.level === 'wrong' ? -1 : 1));
    return { ok: !all.some((f) => f.level === 'wrong'), faults: all, problems: all.map((f) => `${f.says}. ${f.remedy}.`) };
}

/** Whether a voltage comes to a net through a diode, a fuse, a coil, a small resistor, a transistor or a plug. */
function fed(net, nets, volts, been = new Set()) {
    if (volts.has(net)) return !isGround(net);
    if (been.has(net)) return false;
    been.add(net);
    return (nets.get(net) || []).some(({ part, pin }) => part.def.connector || pin.role === 'out' || ((['D', 'F', 'L', 'FB', 'M', 'Q', 'SW'].includes(part.kind) || (part.kind === 'R' && part.value <= 100)) && part.pins.some((p) => p !== pin && part.nets.has(p.n) && fed(part.nets.get(p.n), nets, volts, been))));
}

/** Whether a resistor or a transistor stands between an LED and what feeds it, on this side of it. */
function limits(net, from, nets, volts, been = new Set()) {
    if (volts.has(net) || been.has(net)) return false;
    been.add(net);
    return (nets.get(net) || []).some(({ part, pin }) => {
        if (part === from) return false;
        if (part.kind === 'R') return part.value >= 10;
        if (part.kind === 'I') return true;
        // On through what only passes the current: another LED, a button, a transistor as a switch.
        const through = part.kind === 'D' || part.kind === 'SW' || part.kind === 'F' ? part.pins : part.kind === 'M' || part.kind === 'Q' ? part.pins.filter((p) => p.role !== 'in') : [];
        return through.includes(pin) && through.some((p) => p !== pin && part.nets.has(p.n) && limits(part.nets.get(p.n), part, nets, volts, been));
    });
}

function heat(part, watts, say) {
    const most = part.options.W ?? WATTS[part.fp] ?? 0.125;
    if (watts <= most * 0.7) return;
    const next = Object.entries(WATTS).filter(([k]) => /^\d/.test(k) && !part.def.light).find(([, w]) => w * 0.7 >= watts), over = watts > most;
    say('rating', over ? 'wrong' : 'doubt', `${part.ref} (${mark(part.value, '\u03a9')}) turns ${show(watts, 'W')} to heat and stands ${show(most, 'W')}`, next ? `Take a case of ${next[0]}, or a larger resistance` : 'Take a power resistor, several of them, or a larger resistance', [part.ref]);
}

/** What the calculation at rest finds over its rating. */
function loads(d, op, say, volts) {
    const over = (part, what, is, most, unit, remedy) => { if (most !== undefined && Math.abs(is) > most * 1.0001) say('rating', 'wrong', `${part.ref} (${part.label || part.def.name}) has ${show(Math.abs(is), unit)} ${what} and stands ${show(most, unit)}`, remedy, [part.ref]); };
    for (const part of d.parts.values()) {
        const p = op.part(part.ref), { max } = part.def;
        if (!p) continue;
        const known = part.pins.length === 2 && part.pins.every((q) => volts.has(part.nets.get(q.n)));
        if (part.kind === 'R') { if (!known) heat(part, p.watts, say); continue; }
        if (part.kind === 'C') { if (!known) over(part, 'across it', p.volts, part.options.V ?? max.volts ?? 25, 'V', 'Take one for a higher voltage'); if (part.def.polar && !known && p.volts < -0.3) say('polarity', 'wrong', `${part.ref} has its plus ${V(-p.volts)} below its minus`, 'Turn it round', [part.ref]); continue; }
        if (part.def.led) { over(part, 'through it', p.amps, max.amps, 'A', 'Take a larger resistor in series'); if (p.amps > 1e-6 && p.amps < 2e-4) say('led', 'doubt', `${part.ref} has ${show(p.amps, 'A')} through it, too little to be seen by day`, 'Take a smaller resistor in series', [part.ref]); continue; }
        if (part.kind === 'D') { over(part, 'through it', p.amps, max.amps, 'A', 'Take a larger diode'); if (!part.def.zener && p.volts < 0) over(part, 'against it', p.volts, max.volts, 'V', 'Take a diode for a higher voltage'); }
        if (part.kind === 'Q' || part.kind === 'M') { over(part, 'through it', p.amps, max.amps, 'A', 'Take a larger transistor, or less current'); over(part, part.kind === 'Q' ? 'from collector to emitter' : 'from drain to source', p.volts, max.volts, 'V', 'Take a transistor for a higher voltage'); if (p.gate !== undefined) over(part, 'from gate to source', p.gate, max.gate, 'V', 'Hold the gate with a divider or a Zener diode'); }
        if (part.def.gives) { over(part, 'to give', p.amps, max.amps, 'A', 'Take a larger regulator, or less load'); if (p.short) say('rating', 'wrong', `${part.ref} gives ${V(p.gives)} where it should give ${V(part.def.gives)}`, 'Its input is too low or its load too much', [part.ref]); }
        if (max.watts !== undefined) over(part, 'to turn to heat', p.watts, max.watts, 'W', part.def.gives ? 'Feed it with less voltage, cool it by copper, or take a switching regulator' : 'Take a larger case, or less current');
    }
}
