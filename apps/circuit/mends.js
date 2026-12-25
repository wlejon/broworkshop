// apps/circuit/mends.js: what can be done about a fault that lib/circuit found: { says, do(design) }, or null where
// somebody has to decide.

import { examine, isGround, mark, nearest, show } from '/lib/circuit/index.js';

const K = '\u03a9';

/** The next free name with these letters: R4 after R1 to R3. */
export function free(d, letters) { let n = 1; while (d.parts.has(`${letters}${n}`)) n++; return `${letters}${n}`; }
/** A net that has no name yet. */
export function freshNet(d) { const nets = d.nets(); let n = 1; while (nets.has(`n${n}`)) n++; return `n${n}`; }
export const groundOf = (d) => [...d.nets().keys()].find(isGround) || 'GND';
/** The supply a part is fed by, else the highest there is: a net, or null. */
export function supplyOf(d, part = null) {
    const volts = d.volts(), own = part && part.pins.filter((p) => p.role === 'supply').map((p) => part.nets.get(p.n)).find((n) => volts.get(n) > 0);
    return own || [...volts].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
}
/** The value for a resistor that lets `amps` through an LED. */
export const seriesFor = (volts, drop, amps = 0.005) => nearest(Math.max(47, (volts - drop) / amps), 'E12', 'up');

/** What examine() of lib/circuit finds, and the supplies that no plug brings: it runs here without one, but no board would. */
export function look(d) {
    const found = examine(d), nets = d.nets(), bare = [...d.supplies.keys()].filter((n) => !isGround(n) && nets.has(n) && !nets.get(n).some(({ part, pin }) => part.def.connector || part.kind === 'V' || pin.role === 'source'));
    return { ...found, faults: [...found.faults, ...bare.map((n) => ({ kind: 'plug', level: 'doubt', says: `Nothing brings ${n} to the board: it is taken to come from outside`, remedy: 'Put a plug or a screw terminal there', refs: [], nets: [n] }))] };
}

export function mendOf(d, fault) {
    const { kind, says, remedy, refs, nets } = fault, part = d.parts.get(refs[0]) || null, open = part ? part.pins.filter((p) => !part.nets.has(p.n) && !part.open.has(p.n)) : [], volts = d.volts();
    const resistor = (value, a, b, to) => { const ref = free(d, 'R'); return { says: `Put ${ref}, ${mark(value, K)}, ${to}`, do: (e) => e.add(ref, value, [a, b]) }; };
    const without = { says: `Take ${refs[0]} out`, do: (e) => { e.parts.delete(refs[0]); } }, name = (l) => l.map((p) => p.name).join(', ');
    if (kind === 'plug') { const u = volts.get(nets[0]), usb = u >= 4.5 && u <= 5.5, ref = free(d, 'J'); return { says: `Put ${ref}, a ${usb ? 'USB plug' : 'screw terminal'}, on ${nets[0]}`, do: (e) => e.add(ref, usb ? 'USB-5V' : 'screw-2', [nets[0], groundOf(e)]) }; }
    if ((kind === 'led' || kind === 'short') && part && part.def.led && !/too little/.test(says)) {
        const [a] = part.pins, net = part.nets.get(a.n), u = volts.get(net) ?? volts.get(supplyOf(d)) ?? 5, value = seriesFor(u, part.def.drop), ref = free(d, 'R'), own = freshNet(d);
        return { says: `Put ${ref}, ${mark(value, K)}, in series with ${part.ref}`, do: (e) => { e.join(part.ref, { [a.n]: own }); e.add(ref, value, [net, own]); } };
    }
    if (kind === 'decoupling' && nets[0]) {
        const large = part?.def.caps, ref = free(d, 'C'), u = Math.abs(volts.get(nets[0]) ?? 0), V = [16, 25, 35, 50].find((v) => v >= 1.5 * u) || 100;
        return { says: `Put ${ref}, ${large ? '10u' : '100n'}, from ${nets[0]} to the ground`, do: (e) => e.add(ref, large ? '10u' : '100n', [nets[0], groundOf(e)], large ? { fp: '1206', V } : u > 16 ? { V } : {}) };
    }
    if (kind === 'pull') { const up = supplyOf(d, part); return up ? resistor(1e4, up, nets[0], `from ${nets[0]} to ${up}`) : null; }
    if (kind === 'crystal') { const ref = free(d, 'C'); return { says: `Put ${ref}, 22p, from ${nets[0]} to the ground`, do: (e) => e.add(ref, '22p', [nets[0], groundOf(e)]) }; }
    if (kind === 'value') { const value = nearest(part.value, part.kind === 'C' ? 'E6' : 'E24'); return { says: `Make ${part.ref} ${mark(value, part.def.unit)}`, do: (e) => { e.part(part.ref).value = value; } }; }
    if (kind === 'polarity') { const [a, b] = part.pins, [m, n] = [part.nets.get(a.n), part.nets.get(b.n)]; return { says: `Turn ${part.ref} round`, do: (e) => e.join(part.ref, { [a.n]: n, [b.n]: m }) }; }
    if (kind === 'open') return { says: `Leave ${open.length > 6 ? `${open.length} pins of ${part.ref}` : `${name(open)} of ${part.ref}`} open on purpose`, do: (e) => e.join(part.ref, { nc: open.map((p) => p.n) }) };
    if (kind === 'bypassed') return without;
    if (kind === 'rating' && part) {
        const V = /^Take one for (\d+(?:\.\d+)?) V/.exec(remedy), fp = /^Take a case of (\S+?),/.exec(remedy);
        if (part.kind === 'C' && V) return { says: `Take ${part.ref} for ${V[1]} V`, do: (e) => { e.part(part.ref).options.V = Number(V[1]); } };
        if (part.kind === 'R' && fp) return { says: `Take ${part.ref} in a case of ${fp[1]}`, do: (e) => { e.part(part.ref).options.fp = fp[1]; } };
        return null;
    }
    if (kind === 'names') return { says: `Make them one net, ${nets[0]}`, do: (e) => rename(e, nets[1], nets[0]) };
    if (kind === 'driven' && /also said to be a supply/.test(says)) return { says: `Take the supply ${nets[0]} from outside away`, do: (e) => { e.supplies.delete(nets[0]); } };
    if (kind === 'unfed' && part) {
        if (nets.length) { const [least, most] = part.def.range || [4.5, 5.5], u = [5, 3.3, 9, 12].find((v) => v >= least && v <= most) ?? least; return { says: `Feed ${nets[0]} from outside with ${show(u, 'V')}`, do: (e) => e.supply(nets[0], u) }; }
        const up = supplyOf(d, part), list = open.filter((p) => ['supply', 'ground'].includes(p.role));
        if (!up && list.some((p) => p.role === 'supply')) return null;
        return { says: `Join ${name(list)} of ${part.ref} to ${[...new Set(list.map((p) => (p.role === 'supply' ? up : groundOf(d))))].join(' and ')}`, do: (e) => e.join(part.ref, Object.fromEntries(list.map((p) => [p.n, p.role === 'supply' ? up : groundOf(e)]))) };
    }
    if (kind === 'floating') {
        if (!part) return nets[0] && d.supplies.has(nets[0]) ? { says: `Take the supply ${nets[0]} away`, do: (e) => { e.supplies.delete(nets[0]); } } : null;
        const inputs = open.filter((p) => p.role === 'in');
        if (nets.length) {
            // A net with one end: at a pin of a chip it is left open, and what has only two ends does nothing there.
            const pin = part.pins.find((p) => part.nets.get(p.n) === nets[0]);
            return part.kind === 'U' && ['io', 'out', 'oc'].includes(pin?.role) ? { says: `Leave ${pin.name} of ${part.ref} open on purpose`, do: (e) => e.join(part.ref, { [pin.n]: 'nc' }) } : null;
        }
        if (!inputs.length) return part.pins.length === open.length ? without : null;
        if (part.def.model?.amp) {
            const units = part.def.units.filter((u) => inputs.some((p) => p.n === u.pins.plus || p.n === u.pins.minus)), rests = units.every((u) => !part.nets.has(u.pins.plus) && !part.nets.has(u.pins.minus) && !part.nets.has(u.pins.out));
            return rests ? { says: `Let ${units.map((u) => `${part.ref}${u.name}`).join(' and ')} rest: its plus input on the ground, its output on its minus input`, do: (e) => { for (const u of units) { const net = freshNet(e); e.join(part.ref, { [u.pins.plus]: groundOf(e), [u.pins.minus]: net, [u.pins.out]: net }); } } } : null;
        }
        const reset = inputs.find((p) => p.name === part.def.reset), up = supplyOf(d, part);
        if (reset && up) { const ref = free(d, 'R'), net = d.nets().has('reset') ? freshNet(d) : 'reset'; return { says: `Hold ${reset.name} of ${part.ref} up by ${ref}, 10k`, do: (e) => { e.join(part.ref, { [reset.n]: net }); e.add(ref, 1e4, [up, net]); } }; }
        return { says: `Join ${name(inputs)} of ${part.ref} to the ground`, do: (e) => e.join(part.ref, Object.fromEntries(inputs.map((p) => [p.n, groundOf(e)]))) };
    }
    return null;
}

/** All pins of a net to another one. */
export function rename(d, from, to) {
    for (const p of d.parts.values()) for (const [n, net] of p.nets) if (net === from) p.nets.set(n, to);
    if (d.supplies.has(from)) { if (!d.supplies.has(to)) d.supplies.set(to, d.supplies.get(from)); d.supplies.delete(from); }
    return d;
}

/** Mends one after another as long as there is something that can be: what was done, in sentences. The design is changed. */
export function mendAll(d) {
    const done = [];
    for (let k = 0; k < 60; k++) {
        const m = look(d).faults.map((f) => mendOf(d, f)).find((o) => o && !done.includes(o.says));
        if (!m) break;
        m.do(d); done.push(m.says);
    }
    return done;
}
