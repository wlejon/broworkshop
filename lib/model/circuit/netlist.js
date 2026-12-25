// lib/model/circuit/netlist.js — reads a SPICE netlist into a Circuit.
//
// Cards: R C L K V I E G F H S D Q M T X, .model (d npn pnp nmos pmos sw opamp),
// .subckt/.ends with params, .param, {expressions}, .op .dc .ac .tran .noise
// .ic .temp .options .end. An X of "opamp" is the amplifier of devices.js
// (nodes in+ in- out). Names are read in small letters. The first line is a
// title unless it reads as a card. What is passed over is said in the notes.

import { ModelError, fail } from "../errors.js";
import { evaluate, parse } from "../expr.js";

const SUFFIX = { t: 1e12, g: 1e9, meg: 1e6, k: 1e3, mil: 25.4e-6, m: 1e-3, u: 1e-6, '\u00b5': 1e-6, '\u03bc': 1e-6, n: 1e-9, p: 1e-12, f: 1e-15 };
const NUMBER = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-z\u00b5\u03bc]*)$/;

/** 4.7k, 10u, 1meg, 100nF, 2.2e-6 as numbers; NaN for what is none. */
export function value(s) {
    const m = NUMBER.exec(String(s).trim().toLowerCase());
    if (!m) return NaN;
    const w = m[2], k = w.startsWith('meg') ? 'meg' : w.startsWith('mil') ? 'mil' : w[0];
    return Number(m[1]) * (SUFFIX[k] || 1);
}

const inExpr = (s) => s.replace(/(^|[^\w.])((?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(meg|mil|[tgkmunpf])[a-z]*/g, (_, a, n, u) => `${a}(${n}*${SUFFIX[u]})`);

/** A card as words: brackets and commas only part them, { } and ' ' hold an expression together, a = b is one word. */
function words(line) {
    const out = [];
    let at = 0, now = '';
    const flush = () => { if (now) out.push(now); now = ''; };
    while (at < line.length) {
        const c = line[at];
        if (c === '{' || c === "'") { const end = line.indexOf(c === '{' ? '}' : "'", at + 1); if (end < 0) { if (c === '{') fail('parse', 'the { is never closed'); now += c; at++; continue; } now += `{${line.slice(at + 1, end)}}`; at = end + 1; continue; }
        if (/[\s(),]/.test(c)) flush(); else now += c;
        at++;
    }
    flush();
    for (let i = 0; i < out.length; i++) {
        if (out[i] === '=' && i && i + 1 < out.length) { out.splice(i - 1, 3, `${out[i - 1]}=${out[i + 1]}`); i--; } else if (out[i].endsWith('=') && i + 1 < out.length) out.splice(i, 2, out[i] + out[i + 1]); else if (out[i][0] === '=' && i) { out.splice(i - 1, 2, out[i - 1] + out[i]); i--; }
    }
    return out;
}
/** Splits off the name=value words. */
function options(w) { const plain = [], named = {}; for (const s of w) { const k = s[0] === '{' ? -1 : s.indexOf('='); if (k > 0) named[s.slice(0, k)] = s.slice(k + 1); else plain.push(s); } return { plain, named }; }

const TYPES = { d: 'D', npn: 'Q', pnp: 'Q', nmos: 'M', pmos: 'M', sw: 'S', opamp: 'A' };
const ALIAS = { cj0: 'cjo', vt0: 'vto', vtho: 'vto', va: 'vaf', vb: 'var', ik: 'ikf', pc: 'vjc', pe: 'vje', mc: 'mjc', me: 'mje' };
const WAVES = ['pulse', 'sin', 'exp', 'pwl'];

export function read(source, circuit, modelParams) {
    const cards = [], notes = circuit.notes;
    source.split(/\r?\n/).forEach((raw, i) => {
        let line = raw.replace(/;.*$/, '').replace(/\s\$\s.*$/, '').trim().toLowerCase();
        if (!line || line[0] === '*') return;
        if (line[0] === '+') { if (!cards.length) fail('parse', `line ${i + 1}: a + with nothing before it`, { line: i + 1 }); cards[cards.length - 1].text += ' ' + line.slice(1); } else cards.push({ text: line, line: i + 1, raw: raw.trim() });
    });
    const inside = (card, f) => { try { return f(); } catch (e) { if (e instanceof ModelError && !e.detail.line) { e.message = `line ${card.line}, "${card.raw}": ${e.message}`; e.detail.line = card.line; } throw e; } };

    // --- the cards sorted: definitions first, then what is built ---
    const top = { models: new Map(), subs: new Map(), params: [], body: [], pins: [], defaults: {}, up: null };
    let here = top;
    for (const card of cards) {
        if (card.text === '.end') break;
        inside(card, () => {
            const w = card.words = words(card.text), k = w[0];
            if (k === '.subckt') {
                const { plain, named } = options(w.slice(1).filter((s) => s !== 'params:'));
                if (plain.length < 2) fail('parse', '.subckt wants a name and its nodes');
                const sub = { name: plain[0], pins: plain.slice(1), defaults: named, models: new Map(), subs: new Map(), params: [], body: [], up: here };
                here.subs.set(sub.name, sub); here = sub;
            } else if (k === '.ends') { if (!here.up) fail('parse', '.ends without a .subckt'); here = here.up; } else if (k === '.model') {
                const { plain, named } = options(w.slice(1));
                here.models.set(plain[0], { type: plain[1], named, card });
            } else if (k === '.param' || k === '.params') here.params.push({ named: options(w.slice(1)).named, card }); else here.body.push(card);
        });
    }
    if (here !== top) fail('parse', `the .subckt ${here.name} has no .ends`);

    // --- values ---
    const get = (s, scope) => {
        if (s === undefined) fail('parse', 'a value is missing');
        const plain = value(s);
        if (!Number.isNaN(plain)) return plain;
        const e = s[0] === '{' ? s.slice(1, -1) : /^[a-z_]\w*$/.test(s) && scope.params.has(s) ? s : fail('parse', `"${s}" is no value`);
        return evaluate(parse(inExpr(e)), (n) => (scope.params.has(n.n) ? scope.params.get(n.n) : n.n === 'pi' ? Math.PI : fail('parse', `there is no param "${n.n}"`)));
    };
    const settle = (def, scope) => {
        // In whatever order they are written.
        let left = def.params.flatMap(({ named, card }) => Object.entries(named).map(([k, v]) => ({ k, v, card })));
        while (left.length) { const more = []; let error = null; for (const p of left) try { scope.params.set(p.k, inside(p.card, () => get(p.v, scope))); } catch (e) { error = error || e; more.push(p); } if (more.length === left.length) throw error; left = more; }
    };
    const look = (def, what, name) => { for (let d = def; d; d = d.up) if (d[what].has(name)) return d[what].get(name); return null; };
    const model = (def, name, kind, scope) => {
        const m = look(def, 'models', name);
        if (!m) fail('parse', `there is no .model ${name}`);
        if (TYPES[m.type] !== kind) fail('parse', `the .model ${name} is a ${m.type}, which is not for this device`);
        const out = kind === 'Q' || kind === 'M' ? { type: m.type } : {}, known = modelParams(kind);
        inside(m.card, () => { for (const [k0, v] of Object.entries(m.named)) { const k = ALIAS[k0] || k0; if (known.includes(k)) out[k] = get(v, scope); else if (!(k === 'level' && value(v) === 1)) { const n = `.model ${name}: ${k0} is not used`; if (!notes.includes(n)) notes.push(n); } } });
        return out;
    };

    // --- the devices ---
    const build = (def, card, scope) => {
        const w = card.words, name = scope.pre + w[0], kind = w[0][0], { plain, named } = options(w.slice(1)), num = (s) => get(s, scope);
        const node = (s) => { if (s === undefined) fail('parse', `${name} has too few nodes`, { component: name }); return s === '0' || s === 'gnd' ? '0' : scope.nodes.has(s) ? scope.nodes.get(s) : scope.pre + s; };
        const want = (n, what) => { if (plain.length < n) fail('parse', `${name} wants ${what}`, { component: name }); if (plain.length > n) fail('parse', `${name}: "${plain[n]}" is one word too many; it wants ${what}`, { component: name }); };
        const some = (keys) => { const o = {}; for (const [k, v] of Object.entries(named)) if (keys.includes(k)) o[k] = num(v); else notes.push(`${name}: ${k} is not used`); return o; };
        const N = plain.slice(0, 2);
        switch (kind) {
            case 'r': case 'c': case 'l': {
                if (named[kind] !== undefined) { plain.splice(2, 0, named[kind]); delete named[kind]; }
                want(3, 'two nodes and a value');
                return circuit[kind.toUpperCase()](name, node(N[0]), node(N[1]), num(plain[2]), some(kind === 'r' ? ['tc1', 'tc2'] : ['ic']));
            }
            case 'k': want(3, 'two inductors and a coupling'); return circuit.K(name, scope.pre + plain[0], scope.pre + plain[1], num(plain[2]));
            case 'v': case 'i': {
                const v = {};
                for (let i = 2; i < plain.length;) {
                    const s = plain[i], numbers = () => { const out = []; while (++i < plain.length && plain[i] !== 'ac' && plain[i] !== 'dc' && !WAVES.includes(plain[i])) out.push(num(plain[i])); return out; };
                    if (s === 'dc') v.dc = numbers()[0]; else if (s === 'ac') { const a = numbers(); v.ac = [a[0] ?? 1, a[1] || 0]; } else if (WAVES.includes(s)) { const a = numbers(); v[s] = s === 'pwl' ? Array.from({ length: a.length >> 1 }, (_, k) => [a[2 * k], a[2 * k + 1]]) : a; } else { v.dc = num(s); i++; }
                }
                if (v.sin && v.sin.length < 3) fail('parse', `${name}: sin wants an offset, an amplitude and a frequency`, { component: name });
                if (v.pulse && v.pulse.length < 2) fail('parse', `${name}: pulse wants two values and their times`, { component: name });
                for (const k in named) notes.push(`${name}: ${k} is not used`);
                return circuit[kind.toUpperCase()](name, node(N[0]), node(N[1]), v);
            }
            case 'e': case 'g': want(5, 'four nodes and a gain'); return circuit[kind.toUpperCase()](name, ...plain.slice(0, 4).map(node), num(plain[4]));
            case 'f': case 'h': want(4, 'two nodes, a voltage source and a gain'); return circuit[kind.toUpperCase()](name, node(N[0]), node(N[1]), scope.pre + plain[2], num(plain[3]));
            case 's': want(5, 'four nodes and a model'); return circuit.S(name, ...plain.slice(0, 4).map(node), model(def, plain[4], 'S', scope));
            case 'd': if (plain.length === 4) named.area = plain.pop(); want(3, 'two nodes and a model'); return circuit.D(name, node(N[0]), node(N[1]), model(def, plain[2], 'D', scope), some(['area']).area ?? 1);
            case 'q': {
                if (plain.length > 4 && !look(def, 'models', plain[3])) { notes.push(`${name}: its substrate ${plain[3]} is left off`); plain.splice(3, 1); }
                if (plain.length === 5) named.area = plain.pop();
                want(4, 'a collector, a base, an emitter and a model');
                return circuit.Q(name, ...plain.slice(0, 3).map(node), model(def, plain[3], 'Q', scope), some(['area']).area ?? 1);
            }
            case 'm': want(5, 'a drain, a gate, a source, a bulk and a model'); return circuit.M(name, ...plain.slice(0, 4).map(node), model(def, plain[4], 'M', scope), some(['w', 'l', 'm']));
            case 't': {
                want(4, 'four nodes, z0= and td=');
                const o = some(['z0', 'td', 'f', 'nl']);
                return circuit.T(name, ...plain.map(node), { z0: o.z0 ?? 50, td: o.td ?? (o.f ? (o.nl ?? 0.25) / o.f : fail('parse', `${name} wants td=, or f= and nl=`, { component: name })) });
            }
            case 'x': {
                const list = plain.filter((s) => s !== 'params:'), called = list.pop(), sub = look(def, 'subs', called);
                if (!sub) {
                    const m = look(def, 'models', called);
                    if (called !== 'opamp' && !(m && m.type === 'opamp')) fail('parse', `there is no .subckt ${called}`, { component: name });
                    if (list.length !== 3) fail('parse', `${name}: an opamp has the nodes in+ in- out, not ${list.length}`, { component: name });
                    return circuit.opamp(name, ...list.map(node), { ...(m ? model(def, called, 'A', scope) : {}), ...some(modelParams('A')) });
                }
                if (list.length !== sub.pins.length) fail('parse', `${name} gives ${list.length} nodes; ${called} has ${sub.pins.length} (${sub.pins.join(', ')})`, { component: name });
                if (scope.depth > 40) fail('parse', `${called} is made of itself`, { component: name });
                const inner = { pre: name + '.', depth: scope.depth + 1, nodes: new Map(sub.pins.map((p, i) => [p, node(list[i])])), params: new Map(globals.params) };
                for (const [k, v] of Object.entries(sub.defaults)) inner.params.set(k, get(v, inner));
                for (const [k, v] of Object.entries(named)) { if (!(k in sub.defaults)) fail('parse', `${called} has no param ${k}`, { component: name }); inner.params.set(k, num(v)); }
                settle(sub, inner);
                for (const c of sub.body) inside(c, () => (c.words[0][0] === '.' ? command(c, inner) : build(sub, c, inner)));
                return null;
            }
            default: return fail('parse', `there is no device "${kind}"`, { component: name });
        }
    };

    // --- the dot cards ---
    const command = (card, scope) => {
        const [k, ...w] = card.words, { plain, named } = options(w), num = (s) => get(s, scope), asks = (kind, o) => circuit.analyses.push({ kind, options: o });
        const span = (list) => { const scale = list.shift(); if (!['dec', 'oct', 'lin'].includes(scale)) fail('parse', `${k} wants dec, oct or lin, then points and two frequencies`); return { scale, points: num(list[0]), from: num(list[1]), to: num(list[2]) }; };
        switch (k) {
            case '.op': asks('op', undefined); break;
            case '.dc': { const one = (l) => ({ source: l[0], from: num(l[1]), to: num(l[2]), step: num(l[3]) }); asks('dc', { ...one(plain), ...(plain.length > 4 ? { second: one(plain.slice(4)) } : {}) }); break; }
            case '.ac': asks('ac', span(plain)); break;
            case '.tran': {
                const uic = plain.includes('uic'), t = plain.filter((s) => s !== 'uic').map(num);
                if (t.length < 2) fail('parse', '.tran wants a step and an end');
                if (t[2]) notes.push('.tran: its start of printing is not used; the run is kept from 0');
                asks('tran', { end: t[1], ...(t[3] ? { maxStep: t[3] } : {}), ...(uic ? { uic } : {}) });
                break;
            }
            case '.noise': {
                const at = plain.findIndex((s) => ['dec', 'oct', 'lin'].includes(s)), head = plain.slice(0, at);
                if (at < 2 || head[0] !== 'v') fail('parse', '.noise wants v(node), a source, dec, points and two frequencies');
                asks('noise', { output: head.length > 3 ? head.slice(1, 3) : head[1], input: head[head.length - 1], ...span(plain.slice(at)) });
                break;
            }
            case '.ic': { const re = /v\(\s*([^)\s]+)\s*\)\s*=\s*(\{[^}]*\}|\S+)/g; let m, any = false; while ((m = re.exec(card.text))) { circuit.ic[scope.nodes.get(m[1]) || scope.pre + m[1]] = num(m[2]); any = true; } if (!any) fail('parse', '.ic wants v(node)=value'); break; }
            case '.temp': circuit.temp = num(plain[0]); break;
            case '.options': case '.option': for (const [n, v] of Object.entries(named)) if (['temp', 'tnom', 'gmin'].includes(n)) circuit[n] = num(v); else notes.push(`.options ${n} is not used`); break;
            case '.include': case '.inc': case '.lib': fail('parse', 'no other file is read: put its text into the netlist'); break;
            default: notes.push(`line ${card.line}: ${k} is passed over`);
        }
    };

    const globals = { pre: '', depth: 0, nodes: new Map(), params: new Map() };
    settle(top, globals);
    top.body.forEach((card, i) => {
        if (i === 0 && card === cards[0] && card.text[0] !== '.') {
            const before = notes.length;
            try { build(top, card, globals); } catch (e) { if (!(e instanceof ModelError)) throw e; circuit.title = card.raw; notes.length = before; notes.push(`the first line is taken as the title: "${card.raw}"`); }
            return;
        }
        inside(card, () => (card.text[0] === '.' ? command(card, globals) : build(top, card, globals)));
    });
    return circuit;
}
