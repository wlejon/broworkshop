// plan.js — from commands at their times to what each thing on the board does and when.
//
//   const plan = planOf({ title, acts: [{ t, line, commands }], words: [{ t, text, line }] }, places);
//   plan.items;     // Map of key -> { kind, enter, leave, moves, says, values, ... }
//   plan.marks; plan.sends;
//   plan.late;      // [{ at, by, what }]: what could not begin as it was said, for something was still moving
//   plan.sounds;    // [{ at, kind: 'draw' | 'write' | 'move' | 'send' | 'mark', long }]
//   plan.ends;      // when all is still
//
// One thing moves at a time: what leaves, then what makes room, then what comes, each thing after the one before; and
// a command begins only when the last one is done. What is written on a thing waits for its word, when that is said.

import { edgeOf, empty, apply, keysOf } from './state.js';
import { place } from './place.js';

export const TIME = { leave: 0.22, move: 0.6, box: 0.38, edge: 0.45, cell: 0.05, letter: 0.032, look: 0.3, value: 0.9, morph: 1, send: 0.8, mark: 0.3 };
const plain = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const apart = (a, b) => (a.pts ? Math.max(Math.hypot(a.pts[0][0] - b.pts[0][0], a.pts[0][1] - b.pts[0][1]), Math.hypot(a.pts[39][0] - b.pts[39][0], a.pts[39][1] - b.pts[39][1]), Math.hypot(a.pts[20][0] - b.pts[20][0], a.pts[20][1] - b.pts[20][1])) : Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.w - b.w) || 0, Math.abs(a.h - b.h) || 0));

// A thing goes with the arrows that are given to it at once: it comes to where they will have it.
function steps(commands) {
    const out = [];
    for (const c of commands) {
        const last = out[out.length - 1];
        if (c.do === 'join' && last && last[0].do === 'put' && (c.from === last[0].id || c.to === last[0].id)) last.push(c); else out.push([c]);
    }
    return out;
}

export function planOf({ title = '', acts, words = [], begins = 0 }, places = {}) {
    const items = new Map(), marks = [], sends = [], late = [], sounds = [];
    let s = empty(), now = new Map(), busy = 0;
    const wordAt = (label, act) => {
        // The first word of it that is worth waiting for, soon after its cue.
        const want = new Set(String(label).split(/\s+/).map(plain).filter((w) => w.length > 1 || /\d/.test(w))), w = words.find((q) => q.line === act.line && q.t > act.t - 0.05 && q.t < act.t + 2.5 && want.has(plain(q.text)));
        return w ? w.t - 0.08 : 0;
    };
    const lookOf = (n) => ({ label: n.label || '', detail: n.detail || '', tone: n.tone, shape: n.shape });
    const known = (st) => new Map([...st.nodes.map((n) => [n.key, n]), ...st.rows.flatMap((r) => r.cells.map((c) => [c.key, c])), ...st.edges.map((e) => [e.key, e]), ...st.draws.map((d) => [d.key, d]), ...st.figures.map((f) => [f.key, f])]);
    const write = (item, at, look) => { const long = (look.label.length + look.detail.length) * TIME.letter; item.says.push({ at, long, ...look }); if (long) sounds.push({ at, kind: 'write', long }); };

    for (const act of [...acts].sort((a, b) => a.t - b.t)) for (const [i, [c, ...joins]] of steps(act.commands).entries()) {
        let t = Math.max(act.t, busy);
        // Those after the first of a cue come after it in any case.
        if (!i && t - act.t > 0.5) late.push({ at: act.t, by: t - act.t, what: c, source: act.source });
        const fail = (e) => {
            // In the order of their times, which is not the text's when a cue is said before the one written over it.
            const done = [...acts].sort((a, b) => a.t - b.t), before = done.slice(Math.max(0, done.indexOf(act) - 4), done.indexOf(act)).map((a) => `${a.source} at ${a.t} s`), there = [...s.nodes.map((n) => n.id), ...s.rows.map((r) => r.id), ...s.draws.map((d) => d.name), ...s.figures.map((f) => f.name)];
            throw new Error(`explain: line ${act.source === undefined ? '?' : act.source}: ${e.message} (at ${act.t} s, "${c.do}"; before it came line ${before.join(', ') || 'none'}; on the board: ${there.join(', ') || 'nothing'})`);
        };
        let next, to;
        try { next = joins.reduce(apply, apply(s, c)); to = place(next, places); } catch (e) { fail(e); }
        if (c.do === 'mark') {
            const keys = c.ids.length ? [...new Set(c.ids.flatMap((ref) => keysOf(s, ref)))] : null;
            // An arrow between two that are lit is lit, and so is a lit cell's number.
            marks.push({ at: t, keys: keys && keys.concat(s.edges.filter((e) => keys.includes(e.from) && keys.includes(e.to)).map((e) => e.key), s.rows.flatMap((r) => r.cells.flatMap((x, j) => (keys.includes(x.key) ? [`${r.key}:${j}`] : [])))) });
            if (keys) sounds.push({ at: t, kind: 'mark', long: TIME.mark });
            busy = t + TIME.mark * 0.5;
            continue;
        }
        if (c.do === 'send') { sends.push({ at: t, long: TIME.send, ...edgeOf(s, c), text: c.text }); sounds.push({ at: t, kind: 'send', long: TIME.send }); busy = t + TIME.send; continue; }
        const was = known(s), is = known(next);
        const gone = [...now.keys()].filter((k) => !to.has(k)), stayed = [...to.keys()].filter((k) => now.has(k)), fresh = [...to.keys()].filter((k) => !now.has(k));
        if (gone.length) { for (const k of gone) items.get(k).leave = t; t += TIME.leave; }
        // What is pinned to a drawing is carried by it, and has only its size to change.
        const held = (k) => { const a = now.get(k), b = to.get(k); return a.pin && b.pin && a.pin.key === b.pin.key && a.pin.point === b.pin.point && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5; };
        const moved = stayed.filter((k) => !held(k) && apart(now.get(k), to.get(k)) > 0.5);
        if (moved.length) {
            for (const k of moved) items.get(k).moves.push({ at: t, long: TIME.move, from: now.get(k), to: to.get(k), arc: c.do === 'to' && (is.get(k) || {}).id === c.id ? 60 : c.do === 'swap' && to.get(k).kind === 'cell' ? 90 * Math.sign(to.get(k).x - now.get(k).x) : 0 });
            sounds.push({ at: t, kind: 'move', long: TIME.move });
            t += TIME.move;
        }
        // Changes to what is there: its words and look, a drawing's numbers, one figure into another.
        for (const k of stayed) {
            const a = was.get(k), b = is.get(k), item = items.get(k);
            if (!a) continue;
            if (item.kind === 'draw') {
                const long = c.over || TIME.value, changed = Object.keys(b.values).filter((v) => a.values[v] !== b.values[v]);
                for (const v of changed) (item.values[v] ||= [{ at: -1, long: 0, from: 0, to: 0 }]).push({ at: t, long, from: a.values[v] || 0, to: b.values[v] });
                if (changed.length) { sounds.push({ at: t, kind: 'draw', long }); t += long; }
            } else if (item.kind === 'figure') {
                if (a.name !== b.name) { item.morphs.push({ at: t, long: TIME.morph, from: a.name, to: b.name }); sounds.push({ at: t, kind: 'draw', long: TIME.morph }); t += TIME.morph; }
            } else if (JSON.stringify(lookOf(a)) !== JSON.stringify(lookOf(b))) { write(item, Math.max(t, a.label === b.label ? 0 : wordAt(b.label, act)), lookOf(b)); t += TIME.look; }
        }
        // What is new, things before the arrows between them.
        const order = { draw: 0, figure: 0, cell: 1, number: 1, node: 2, edge: 3 };
        for (const k of fresh.sort((a, b) => order[to.get(a).kind] - order[to.get(b).kind])) {
            const g = to.get(k), item = { key: k, kind: g.kind, enter: t, leave: Infinity, at: g, moves: [], says: [], line: null }, x = is.get(k);
            // (The numbers of a row that grew again are not those that left.)
            if (items.has(k)) items.set(`${k}~${items.size}`, items.get(k));
            items.set(k, item);
            if (g.kind === 'draw') { item.name = x.name; item.values = Object.fromEntries(Object.entries(x.values).map(([v, to2]) => [v, [{ at: t, long: c.over || TIME.value, from: 0, to: to2 }]])); sounds.push({ at: t, kind: 'draw', long: TIME.value }); t += c.over || TIME.value; }
            else if (g.kind === 'figure') { item.name = x.name; item.morphs = []; sounds.push({ at: t, kind: 'draw', long: TIME.morph }); t += TIME.morph; }
            else if (g.kind === 'number') item.says.push({ at: t, long: 0.1, label: g.text, detail: '' });
            else if (g.kind === 'cell') { if (x.label) write(item, t + 0.15, lookOf(x)); else item.says.push({ at: t, long: 0, label: '', detail: '' }); sounds.push({ at: t, kind: 'draw', long: 0.1 }); t += TIME.cell; }
            else if (g.kind === 'edge') { item.line = x.line; sounds.push({ at: t, kind: 'draw', long: TIME.edge }); t += TIME.edge; if (x.label) write(item, Math.max(t - 0.1, wordAt(x.label, act)), { label: x.label, detail: '' }); }
            else { if (x.shape !== 'text') { sounds.push({ at: t, kind: 'draw', long: TIME.box }); t += TIME.box; } write(item, Math.max(t - 0.12, wordAt(x.label, act)), lookOf(x)); }
        }
        s = next; now = to; busy = t;
    }
    const ends = Math.max(busy, ...[...items.values()].flatMap((i) => i.says.map((q) => q.at + q.long)), 0);
    return { title, begins, items, marks, sends, late, sounds: sounds.sort((a, b) => a.at - b.at), ends, state: s };
}
