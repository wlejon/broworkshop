// lib/model/acausal/component.js — components whose behaviour is equations, not
// assignments, joined at ports: what is across a port (a voltage, a
// temperature) is equal at a joint, and what goes through it (a current, heat
// flow) sums to zero. Here they are described and spread out into one list of
// variables and equations; alias.js and reduce.js put those in order.
//
//   const Resistor = component('Resistor', {
//       ports: { p: 'electrical', n: 'electrical' }, params: { R: 1000 }, vars: { v: 0, i: 0 },
//       equations: ['v = p.v - n.v', 'i = p.i', 'p.i + n.i = 0', 'v = R*i'], loss: 'v*i',
//   });
//   const Rig = component('Rig', { parts: { r: Resistor({ R: 50 }), ... }, connect: [['r.p', 'battery.p'], ...] });

import { each, evaluate, expandDer, map, num, parse, parseEquation, simplify, substitute, text, variable } from "../expr.js";
import { fail, only } from "../errors.js";

/** What each kind of port has across it and through it. Through is into the component. */
export const DOMAINS = {
    electrical: { across: ['v'], through: ['i'] },
    translational: { across: ['s'], through: ['f'] },
    rotational: { across: ['phi'], through: ['tau'] },
    thermal: { across: ['T'], through: ['Q'] },
    hydraulic: { across: ['p'], through: ['q'] },
    // One number, called by the port's own name; an output and the inputs it feeds are equal.
    signal: { across: [''], through: [] },
};

const SPEC = ['ports', 'params', 'vars', 'discrete', 'equations', 'when', 'parts', 'connect', 'energy', 'loss', 'supply', 'doc'];

/**
 * A kind of component. Called with values for its params (numbers, or text in
 * the parent's params) and starts for its vars, it gives one to use as a part.
 *   ports     name: domain
 *   params    name: value, or text in the other params
 *   vars      name: start, or { start, fixed, unit }
 *   discrete  name: value; like a param, but `when` may set it
 *   equations text, in the names above, its parts' (part.name) and `time`
 *   when      [{ if: 'x < 0', set: { v: '-e*v' }, stop, name }], done as the condition comes true
 *   parts, connect   other components, and lists of ports joined together
 *   energy, loss, supply   text: what it stores, turns to waste, and brings in from outside, for the energy balance
 */
export function component(type, spec) {
    only(`component ${type}`, spec, SPEC);
    const make = (args = {}) => ({ type, spec, args });
    make.type = type; make.spec = spec;
    return make;
}

/** One instance and all its parts as flat lists. */
export function flatten(root) {
    if (typeof root === 'function') root = root();
    if (!root || !root.spec) fail('input', 'a model is made of a component: compile(Rig()) with Rig from component()');
    const vars = new Map(), params = new Map(), ports = new Map(), raw = [], whens = [], joins = [], books = { energy: [], loss: [], supply: [] };

    const walk = (inst, path, above) => {
        const { type, spec, args } = inst, pre = path ? path + '.' : '', who = path ? `${path} (${type})` : type, owned = [];
        for (const [name, domain] of Object.entries(spec.ports || {})) {
            const d = DOMAINS[domain];
            if (!d) fail('input', `${who}: port ${name} is of no domain "${domain}"; there are ${Object.keys(DOMAINS).join(', ')}`, { component: who });
            ports.set(pre + name, { domain, owner: who, composite: !!spec.parts });
            for (const v of [...d.across, ...d.through]) { const n = v ? `${name}.${v}` : name; owned.push(n); vars.set(pre + n, { name: pre + n, start: 0, fixed: false, given: false, who }); }
        }
        for (const [name, v] of Object.entries(spec.vars || {})) { owned.push(name); vars.set(pre + name, { name: pre + name, start: 0, fixed: false, given: false, who, ...(typeof v === 'object' ? { ...v, given: v.start !== undefined } : { start: v, given: v !== 0 }) }); }
        for (const [name, v] of Object.entries({ ...spec.params, ...spec.discrete })) params.set(pre + name, { name: pre + name, expr: parse(v), scope: pre, who, discrete: !!(spec.discrete && name in spec.discrete) });
        for (const [name, v] of Object.entries(args)) {
            const full = pre + name, p = params.get(full);
            if (p && !owned.includes(name)) { if (v === undefined || (typeof v === 'number' && !Number.isFinite(v))) fail('input', `${who}: ${name} is ${v}`, { component: who }); p.expr = parse(v); p.scope = above; } else if (owned.includes(name)) Object.assign(vars.get(full), typeof v === 'object' ? { ...v, given: true } : { start: v, given: true, fixed: true });
            else fail('input', `${who} has nothing called "${name}"; it takes ${[...Object.keys(spec.params || {}), ...Object.keys(spec.discrete || {}), ...owned].join(', ')}`, { component: who });
        }
        for (const s of spec.equations || []) raw.push({ ...parseEquation(s), pre, who });
        (spec.when || []).forEach((w, i) => { only(`${who}: when`, w, ['if', 'set', 'stop', 'name']); whens.push({ ...w, pre, who, name: pre + (w.name || (spec.when.length > 1 ? `when ${i + 1}` : 'when')) }); });
        for (const b in books) if (spec[b]) books[b].push({ expr: parse(spec[b]), pre, who, text: spec[b] });
        for (const [name, part] of Object.entries(spec.parts || {})) {
            if (!part || !part.spec) fail('input', `${who}: part ${name} is not a component (it is made by calling one: ${name}: Resistor({ ... }))`, { component: who });
            if (!/^[A-Za-z_]\w*$/.test(name)) fail('input', `${who}: "${name}" cannot name a part`, { component: who });
            walk(part, pre + name, pre);
        }
        for (const list of spec.connect || []) joins.push({ list, pre, who, spec });
    };
    walk(root, '', '');

    // --- the joints ---
    const parent = new Map(), find = (a) => { while (parent.get(a) !== a) a = parent.get(a); return a; }, node = (full, side) => { const k = `${full}|${side}`; if (!parent.has(k)) parent.set(k, k); return k; };
    for (const [full] of ports) node(full, 'i');
    for (const { list, pre, who } of joins) {
        const ends = list.map((name) => {
            const p = ports.get(pre + name);
            if (!p) fail('input', `${who}: connect names "${name}", which is no port; there are ${[...ports.keys()].filter((k) => k.startsWith(pre) && k.slice(pre.length).split('.').length <= 2).map((k) => k.slice(pre.length)).join(', ')}`, { component: who });
            return { ...p, name, k: node(pre + name, name.includes('.') ? 'i' : 'o') };
        });
        for (const e of ends) if (e.domain !== ends[0].domain) fail('input', `${who}: ${ends[0].name} is ${ends[0].domain} and ${e.name} is ${e.domain}: they cannot be joined`, { component: who });
        for (const e of ends.slice(1)) parent.set(find(e.k), find(ends[0].k));
    }
    for (const [full, p] of ports) if (p.composite && !parent.has(`${full}|o`) && !raw.some((e) => full.startsWith(e.pre) && e.text.includes(full.slice(e.pre.length)))) node(full, 'o');
    const sets = new Map();
    for (const k of parent.keys()) { const r = find(k); if (!sets.has(r)) sets.set(r, []); sets.get(r).push(k); }
    const eqs = [];
    for (const members of sets.values()) {
        const [first, ...rest] = members.map((k) => { const [full, side] = k.split('|'); return { full, side }; }), d = DOMAINS[ports.get(first.full).domain], v = (p, s) => variable(s ? `${p.full}.${s}` : p.full);
        const at = `the joint of ${members.map((k) => k.split('|')[0]).join(', ')}`;
        for (const s of d.across) for (const p of rest) if (p.full !== first.full) eqs.push({ a: v(first, s), b: v(p, s), who: at });
        for (const s of d.through) {
            const terms = [first, ...rest].map((p) => (p.side === 'i' ? v(p, s) : { k: 'neg', a: v(p, s) }));
            eqs.push({ a: terms.reduce((a, b) => (b.k === 'neg' ? { k: '-', a, b: b.a } : { k: '+', a, b })), b: num(0), who: at });
        }
    }
    for (const e of eqs) e.text = `${text(e.a)} = ${text(e.b)}`;

    // --- names made whole ---
    const isFixed = (n) => params.has(n.n) || n.n[0] === '$';
    const whole = (e, pre, who, src) => substitute(e, (n) => {
        if (n.n === 'time') return n;
        const full = pre + n.n;
        if (vars.has(full) || params.has(full)) return variable(full, n.d);
        return fail('input', `${who}: "${src}" names ${n.n}, which is not among its variables, params or parts`, { component: who, equation: src });
    });
    for (const e of raw) eqs.push({ a: expandDer(whole(e.a, e.pre, e.who, e.text), isFixed), b: expandDer(whole(e.b, e.pre, e.who, e.text), isFixed), text: e.text, who: e.who });
    for (const p of params.values()) p.expr = whole(p.expr, p.scope, p.who, text(p.expr));
    for (const b in books) books[b] = books[b].map((x) => ({ ...x, expr: expandDer(whole(x.expr, x.pre, x.who, x.text), isFixed) }));

    // --- relations become switches: held through a step, turned at the time they change ---
    const modes = [], seen = new Map();
    const switches = (e) => {
        const s = map(e, switches);
        if (!['<', '>', '<=', '>='].includes(s.k)) return s;
        let moves = false;
        each(s, (n) => { if (n.k === 'var' && !(params.has(n.n) && !params.get(n.n).discrete)) moves = true; });
        if (!moves) return s;
        const t = text(s);
        if (!seen.has(t)) { seen.set(t, modes.length); modes.push({ gap: simplify({ k: '-', a: s.a, b: s.b }), less: s.k[0] === '<', text: t }); }
        return variable(`$m${seen.get(t)}`);
    };
    for (const e of eqs) { e.a = switches(e.a); e.b = switches(e.b); }
    for (const w of whens) {
        w.test = switches(whole(parse(w.if), w.pre, w.who, w.if));
        w.set = Object.entries(w.set || {}).map(([n, v]) => {
            const full = w.pre + n;
            if (params.has(full) ? !params.get(full).discrete : !vars.has(full)) fail('input', `${w.who}: when sets ${n}, which is neither a variable nor discrete`, { component: w.who });
            return { name: full, expr: whole(parse(v), w.pre, w.who, String(v)) };
        });
    }
    return { vars, params, eqs, whens, modes, books, isFixed };
}

/** The params' values, each from its text and those before it. */
export function settle(params) {
    const done = new Map(), busy = new Set();
    const value = (name) => {
        if (done.has(name)) return done.get(name);
        const p = params.get(name);
        if (busy.has(name)) fail('input', `${p.who}: the param ${name} depends on itself`, { component: p.who });
        busy.add(name);
        const v = evaluate(p.expr, (n) => { if (!params.has(n.n)) fail('input', `${p.who}: the param ${name} depends on ${n.n}, which is not a param`, { component: p.who }); return value(n.n); });
        if (!Number.isFinite(v)) fail('input', `${p.who}: ${name} is ${v}`, { component: p.who });
        busy.delete(name); done.set(name, v);
        return v;
    };
    for (const n of params.keys()) value(n);
    return done;
}
