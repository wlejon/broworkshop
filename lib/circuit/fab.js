// lib/circuit/fab.js — the files a board is made from: Gerber X2 for each layer, Excellon for the drills, the
// places of the parts for the machine that puts them on, and the list of parts to buy. And back again: the
// copper of a Gerber file read as pieces, so that what is sent can be proved and not only what was meant.
//
//   files(board, 'lamp');               // { 'lamp-F_Cu.gbr': text, ... }
//   proveFiles(board, files);           // as Board.proof(), from the texts alone

import { padPiece, prove } from './copper.js';
import { mark } from './units.js';

const at = (v) => String(Math.round(v * 1e6)), size = (v) => v.toFixed(6).replace(/0+$/, '').replace(/\.$/, '.0');
const safe = (s) => String(s).replace(/[%*,\\]/g, '_');

/** One Gerber file, written as it is drawn. */
class Gerber {
    constructor(what, { positive = true } = {}) {
        this.tools = new Map(); this.body = []; this.now = ''; this.about = '';
        this.head = ['%TF.GenerationSoftware,bro,circuit,1.0*%', '%TF.SameCoordinates,Original*%', `%TF.FileFunction,${what}*%`, ...(what.startsWith('Profile') ? [] : [`%TF.FilePolarity,${positive ? 'Positive' : 'Negative'}*%`]), '%FSLAX46Y46*%', '%MOMM*%', '%LPD*%', 'G01*'];
    }
    /** Takes an aperture: its form with its sizes, and what it is for. */
    tool(form, use = '') {
        const key = `${form} ${use}`;
        if (!this.tools.has(key)) this.tools.set(key, { code: 10 + this.tools.size, form, use });
        const { code } = this.tools.get(key);
        if (this.now !== code) { this.body.push(`D${code}*`); this.now = code; }
    }
    /** Says what the next things are: a net, and for a pad its part and pin. */
    of(net, ref, pin) {
        const lines = [...(ref ? [`%TO.P,${safe(ref)},${safe(pin)}*%`] : []), ...(net ? [`%TO.N,${safe(net)}*%`] : [])], key = lines.join('');
        if (key === this.about) return;
        if (this.about) this.body.push('%TD*%');
        this.body.push(...lines); this.about = key;
    }
    flash(x, y) { this.body.push(`X${at(x)}Y${at(y)}D03*`); }
    line(points) { points.forEach(([x, y], i) => this.body.push(`X${at(x)}Y${at(y)}D0${i ? 1 : 2}*`)); }
    pad(p, use, grow = 0) { const w = size(p.w + 2 * grow), h = size(p.h + 2 * grow); this.tool(p.shape === 'round' ? `C,${w}` : `${p.shape === 'oval' ? 'O' : 'R'},${w}X${h}`, use); this.flash(p.x, p.y); }
    text() { this.of(null); const tools = [...this.tools.values()].flatMap(({ code, form, use }) => (use ? [`%TA.AperFunction,${use}*%`, `%ADD${code}${form}*%`, '%TD*%'] : [`%ADD${code}${form}*%`])); return [...this.head, ...tools, ...this.body, 'M02*', ''].join('\n'); }
}

function copperFile(b, layer) {
    const g = new Gerber(`Copper,L${layer + 1},${layer ? 'Bot' : 'Top'}`), { rules } = b;
    for (const t of b.pours[layer]?.strokes || []) { g.of(t.net); g.tool(`C,${size(t.width)}`, 'Conductor'); if (t.a[0] === t.b[0] && t.a[1] === t.b[1]) g.flash(...t.a); else g.line([t.a, t.b]); }
    for (const t of b.tracks) if (t.layer === layer) { g.of(t.net); g.tool(`C,${size(t.width)}`, 'Conductor'); g.line([t.a, t.b]); }
    for (const v of b.vias) { g.of(v.net); g.tool(`C,${size(rules.via)}`, 'ViaPad'); g.flash(v.x, v.y); }
    for (const p of b.pads) if (p.layers.includes(layer)) { g.of(p.net, p.ref, p.n); g.pad(p, p.drill ? 'ComponentPad' : 'SMDPad,CuDef'); }
    return g.text();
}
function padFile(b, layer, what, { grow = 0, smd = false, positive = true } = {}) { const g = new Gerber(what, { positive }); for (const p of b.pads) if (p.layers.includes(layer) && !(smd && p.drill)) g.pad(p, '', grow); if (!smd) for (const o of b.holes) { g.tool(`C,${size(o.d + 2 * grow)}`); g.flash(o.x, o.y); } return g.text(); }
function printFile(b, layer) { const g = new Gerber(`Legend,${layer ? 'Bot' : 'Top'}`); for (const l of b.legend(layer)) { g.tool(`C,${size(l.width)}`); g.line(l.d); } return g.text(); }
function edgeFile(b) { const g = new Gerber('Profile,NP'), [w, h] = b.size; g.tool('C,0.1', 'Profile'); g.line([[0, 0], [w, 0], [w, h], [0, h], [0, 0]]); return g.text(); }

/** The drills in Excellon, millimetres with a point; those with copper in them and those without are two files. */
function drillFile(b, plated) {
    const by = new Map(), n = (v) => v.toFixed(3);
    for (const o of b.drills) if (o.plated === plated) { const k = n(o.d); if (!by.has(k)) by.set(k, []); by.get(k).push(o); }
    const tools = [...by].sort((p, q) => p[0] - q[0]);
    return ['M48', `; #@! TF.FileFunction,${plated ? 'Plated,1,2,PTH' : 'NonPlated,1,2,NPTH'}`, 'FMAT,2', 'METRIC,TZ', ...tools.map(([d], i) => `T${i + 1}C${d}`), '%', 'G90', 'G05', ...tools.flatMap(([, list], i) => [`T${i + 1}`, ...list.map((o) => `X${n(o.x)}Y${n(o.y)}`)]), 'T0', 'M30', ''].join('\n');
}

const cell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v)), csv = (rows) => `${rows.map((r) => r.map(cell).join(',')).join('\n')}\n`;
const order = (a, b) => { const [p, q] = [a, b].map((r) => /^(.*?)(\d*)$/.exec(r)); return p[1] < q[1] ? -1 : p[1] > q[1] ? 1 : Number(p[2]) - Number(q[2]); };

/** The list of parts to buy: [{ refs, count, value, what, fp, maker, note }], the same parts in one line. */
export function partsList(d) {
    const by = new Map();
    for (const p of d.parts.values()) {
        if (p.virtual || p.kind === 'TP') continue;
        const extra = ['V', 'W', 'tol'].filter((k) => p.options[k] !== undefined).map((k) => (k === 'tol' ? p.options[k] : `${p.options[k]} ${k}`)).join(', '), key = [p.def.name, p.value, p.fp, extra, p.options.maker, p.options.note].join('|');
        if (!by.has(key)) by.set(key, { refs: [], count: 0, value: p.def.unit && p.value !== null ? mark(p.value, p.def.unit) : p.def.name, what: extra ? `${p.def.say}, ${extra}` : p.def.say, fp: p.fp, maker: p.options.maker || '', note: p.options.note || '' });
        const row = by.get(key);
        row.refs.push(p.ref); row.count++;
    }
    for (const r of by.values()) r.refs.sort(order);
    return [...by.values()].sort((a, b) => order(a.refs[0], b.refs[0]));
}
export const partsFile = (d) => csv([['References', 'Count', 'Value', 'Description', 'Footprint', 'Maker', 'Note'], ...partsList(d).map((r) => [r.refs.join(' '), r.count, r.value, r.what, r.fp, r.maker, r.note])]);

function placesFile(b) {
    const label = (p) => p.label || p.def.name, n = (v) => v.toFixed(3);
    return csv([['Designator', 'Val', 'Package', 'Mid X', 'Mid Y', 'Rotation', 'Layer'], ...b.items.filter((i) => i.part.kind !== 'TP').sort((p, q) => order(p.ref, q.ref)).map((i) => [i.ref, label(i.part), i.fp.name, n(i.x), n(i.y), i.turn, i.side])]);
}

/** Every file of a board by its name. */
export function files(b, name = 'board') {
    const m = b.rules.mask;
    return {
        [`${name}-F_Cu.gbr`]: copperFile(b, 0), [`${name}-B_Cu.gbr`]: copperFile(b, 1),
        [`${name}-F_Mask.gbr`]: padFile(b, 0, 'Soldermask,Top', { grow: m, positive: false }), [`${name}-B_Mask.gbr`]: padFile(b, 1, 'Soldermask,Bot', { grow: m, positive: false }),
        [`${name}-F_Paste.gbr`]: padFile(b, 0, 'Paste,Top', { smd: true }), [`${name}-B_Paste.gbr`]: padFile(b, 1, 'Paste,Bot', { smd: true }),
        [`${name}-F_Silkscreen.gbr`]: printFile(b, 0), [`${name}-B_Silkscreen.gbr`]: printFile(b, 1),
        [`${name}-Edge_Cuts.gbr`]: edgeFile(b), [`${name}-PTH.drl`]: drillFile(b, true), [`${name}-NPTH.drl`]: drillFile(b, false),
        [`${name}-places.csv`]: placesFile(b), [`${name}-parts.csv`]: partsFile(b.design),
    };
}

// ---- Read back ----

/** The copper of a Gerber file as pieces for copper.js: circles, rectangles, ovals, and lines of a round brush. What else is in it throws. */
export function readGerber(text, layer) {
    const tools = new Map(), out = [], scale = 1e-6;
    let tool = null, x = 0, y = 0;
    for (const raw of text.split('\n')) {
        const line = raw.trim();
        let m;
        if (!line || /^%(T[FAOD]|FSLAX46Y46|MOMM|LPD)/.test(line) || line === 'G01*' || line === 'M02*') continue;
        if ((m = /^%ADD(\d+)([CRO]),([\d.]+)(?:X([\d.]+))?\*%$/.exec(line))) { tools.set(m[1], { form: m[2], w: Number(m[3]), h: Number(m[4] || m[3]) }); continue; }
        if ((m = /^D(\d+)\*$/.exec(line))) { tool = tools.get(m[1]); continue; }
        m = /^X(-?\d+)Y(-?\d+)D0([123])\*$/.exec(line);
        if (!m || !tool) throw new Error(`circuit: this Gerber file has '${line}', which is not read`);
        const u = Number(m[1]) * scale, v = Number(m[2]) * scale;
        if (m[3] === '3') out.push(padPiece({ x: u, y: v, w: tool.w, h: tool.h, shape: { C: 'round', R: 'rect', O: 'oval' }[tool.form], layers: [layer], net: null }));
        if (m[3] === '1') { if (tool.form !== 'C') throw new Error('circuit: a line that is not of a round brush is not read'); out.push({ layers: [layer], net: null, a: [x, y], b: [u, v], r: tool.w / 2 }); }
        x = u; y = v;
    }
    return out;
}

/** Holes of an Excellon file: [{ x, y, d }]. */
export function readDrill(text) {
    const tools = new Map(), out = [];
    let d = 0, m;
    for (const line of text.split('\n')) if ((m = /^T(\d+)C([\d.]+)/.exec(line))) tools.set(m[1], Number(m[2])); else if ((m = /^T(\d+)$/.exec(line.trim()))) d = tools.get(m[1]) || 0; else if ((m = /^X(-?[\d.]+)Y(-?[\d.]+)/.exec(line))) out.push({ x: Number(m[1]), y: Number(m[2]), d });
    return out;
}

/** Whether the files, read back, join the pads as the design does. */
export function proveFiles(b, all) {
    const get = (end) => { const k = Object.keys(all).find((n) => n.endsWith(end)); if (!k) throw new RangeError(`circuit: there is no file that ends in ${end}`); return all[k]; };
    // A plated hole joins both layers, and nothing in the files names a net.
    const copper = [...readGerber(get('F_Cu.gbr'), 0), ...readGerber(get('B_Cu.gbr'), 1), ...readDrill(get('-PTH.drl')).map((o) => ({ layers: [0, 1], net: null, a: [o.x, o.y], b: [o.x, o.y], r: o.d / 2 }))];
    // Each pad of the design is a point that asks what copper it stands on.
    const probes = b.pads.map((p) => ({ layers: [p.layers[0]], net: p.net, name: p.name, a: [p.x, p.y], b: [p.x, p.y], r: 1e-3 }));
    return prove(probes, [...probes, ...copper]);
}
