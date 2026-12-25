// state.js — what is on the board, and what a command makes of it.
//
//   { nodes: [{ key, id, label, detail, tone, shape, host, at }],     host: the key of the cell it is in
//     edges: [{ key, from, to, line, label }],                        from, to: keys of nodes or cells
//     rows:  [{ key, id, numbered, cells: [{ key, label }] }],
//     draws: [{ key, name, values }], figures: [{ key, name }],
//     blocks: ['flow', keys of rows, draws and figures],              in the order they came
//     way }
//
// A key stays with a thing for as long as it is there, whatever it is called, whatever it says and wherever it goes:
// it is how what is moved is told from what is new.

const FRESH = { nodes: [], edges: [], rows: [], draws: [], figures: [], blocks: [], way: 'right', count: 0 };
export const empty = () => structuredClone(FRESH);

const all = (s) => [...s.nodes.map((n) => n.id), ...s.rows.map((r) => `${r.id}.0 to ${r.id}.${r.cells.length - 1}`), ...s.draws.map((d) => d.name), ...s.figures.map((f) => f.name)].join(', ') || 'nothing';
const lost = (s, id) => { throw new Error(`there is no "${id}" on the board; there is ${all(s)}`); };

function cellOf(s, ref) {
    const m = /^(.+)\.(\d+)$/.exec(ref), r = m && s.rows.find((x) => x.id === m[1]);
    return (r && r.cells[Number(m[2])]) || null;
}
/** The key of a thing or a cell by its name. */
export function keyOf(s, ref) {
    const n = s.nodes.find((x) => x.id === ref) || cellOf(s, ref);
    return n ? n.key : lost(s, ref);
}
/** All keys that a name stands for: a row's cells, what is in a cell, a drawing. */
export function keysOf(s, ref) {
    const row = s.rows.find((r) => r.id === ref), other = s.draws.find((d) => d.name === ref) || s.figures.find((f) => f.name === ref);
    if (other) return [other.key, ...s.nodes.filter((n) => n.at && !n.host && n.at.split('.')[0] === ref).map((n) => n.key)];
    const own = row ? row.cells.map((c) => c.key) : [keyOf(s, ref)];
    return own.concat(s.nodes.filter((n) => own.includes(n.host)).map((n) => n.key));
}

function dropKeys(s, keys) {
    const gone = new Set(keys);
    // What is in a row or on a drawing goes with it.
    for (const r of s.rows) if (gone.has(r.key)) for (const c of r.cells) gone.add(c.key);
    const names = s.draws.filter((d) => gone.has(d.key)).map((d) => d.name);
    for (const n of s.nodes) if (gone.has(n.host) || (n.at && names.includes(n.at.split('.')[0]))) gone.add(n.key);
    for (const k of ['nodes', 'rows', 'draws', 'figures']) s[k] = s[k].filter((x) => !gone.has(x.key));
    s.edges = s.edges.filter((e) => !gone.has(e.key) && !gone.has(e.from) && !gone.has(e.to));
    s.blocks = s.blocks.filter((b) => !gone.has(b));
}
const wholeOf = (s, ref) => { const x = s.rows.find((r) => r.id === ref) || s.draws.find((d) => d.name === ref) || s.figures.find((f) => f.name === ref) || s.nodes.find((n) => n.id === ref); return x ? x.key : lost(s, ref); };

/** The board after a command (read.js); the one before is left as it is. `mark` and `send` change nothing here. */
export function apply(before, c) {
    const s = structuredClone(before), key = (kind) => `${kind}${s.count++}`, block = (k) => { if (!s.blocks.includes(k)) s.blocks.push(k); };
    if (c.do === 'put') {
        let n = s.nodes.find((x) => x.id === c.id);
        if (!n) {
            if (s.rows.some((r) => r.id === c.id)) throw new Error(`"${c.id}" is a row already`);
            s.nodes.push(n = { key: key('n'), id: c.id, label: c.id, detail: '', tone: 'plain', shape: 'box', host: null, at: null });
            if (!c.at) block('flow');
        }
        for (const k of ['label', 'detail', 'tone', 'shape', 'at']) if (c[k] !== undefined) n[k] = c[k];
    } else if (c.do === 'join') {
        const from = keyOf(s, c.from), to = keyOf(s, c.to), had = s.edges.find((e) => e.from === from && e.to === to);
        if (from === to) throw new Error(`"${c.from}" cannot be joined to itself`);
        if (had) Object.assign(had, { line: c.line, label: c.label || had.label }); else s.edges.push({ key: key('e'), from, to, line: c.line, label: c.label });
    } else if (c.do === 'row') {
        const count = c.labels ? c.labels.length : c.count;
        if (count < 1 || count > 24) throw new Error(`a row has 1 to 24 cells, not ${count}`);
        let r = s.rows.find((x) => x.id === c.id);
        if (!r) { if (s.nodes.some((n) => n.id === c.id)) throw new Error(`"${c.id}" is a thing already`); s.rows.push(r = { key: key('r'), id: c.id, numbered: !c.labels, cells: [] }); block(r.key); }
        while (r.cells.length < count) r.cells.push({ key: key('c'), label: '' });
        const cut = r.cells.splice(count).map((x) => x.key);
        if (cut.length) dropKeys(s, cut);
        if (c.labels) c.labels.forEach((label, i) => { r.cells[i].label = label; });
    } else if (c.do === 'to') {
        const n = s.nodes.find((x) => x.id === c.id) || lost(s, c.id), cell = cellOf(s, c.cell) || lost(s, c.cell);
        n.host = cell.key; n.at = null;
        s.edges = s.edges.filter((e) => e.from !== n.key && e.to !== n.key);
        // The last to come lies lowest.
        s.nodes = s.nodes.filter((x) => x !== n).concat(n);
    } else if (c.do === 'swap') {
        const [a, b] = c.cells.map((ref) => cellOf(s, ref) || lost(s, ref)), place = (x) => { const r = s.rows.find((q) => q.cells.includes(x)); return [r, r.cells.indexOf(x)]; }, [ra, i] = place(a), [rb, j] = place(b);
        ra.cells[i] = b; rb.cells[j] = a;
    } else if (c.do === 'becomes') {
        const n = s.nodes.find((x) => x.id === c.id) || lost(s, c.id);
        if (s.nodes.some((x) => x.id === c.next)) throw new Error(`there is a "${c.next}" already`);
        n.id = c.next;
    } else if (c.do === 'drop') dropKeys(s, c.ids.map((ref) => wholeOf(s, ref)));
    else if (c.do === 'clear') {
        const keep = new Set(c.but.map((ref) => wholeOf(s, ref)));
        dropKeys(s, [...s.nodes, ...s.rows, ...s.draws, ...s.figures].filter((x) => !keep.has(x.key) && !keep.has((s.rows.find((r) => r.cells.some((q) => q.key === x.host)) || {}).key)).map((x) => x.key));
        // (Over a row that stays, things will come where they were.)
        if (!s.rows.length && !s.nodes.some((n) => !n.host && !n.at)) s.blocks = s.blocks.filter((b) => b !== 'flow');
    } else if (c.do === 'draw') {
        let d = s.draws.find((x) => x.name === c.name);
        if (!d) { s.draws.push(d = { key: key('d'), name: c.name, values: {} }); block(d.key); }
        Object.assign(d.values, c.values);
    } else if (c.do === 'figure') {
        const f = s.figures.find((x) => x.name === c.name);
        if (c.next) { if (!f) lost(s, c.name); f.name = c.next; } else if (!f) { const k = key('f'); s.figures.push({ key: k, name: c.name }); block(k); }
    } else if (c.do === 'flow') s.way = c.way;
    else if (c.do === 'mark') c.ids.forEach((ref) => keysOf(s, ref));
    else if (c.do === 'send') edgeOf(s, c);
    return s;
}

/** The arrow a `send` runs along, and whether against it. */
export function edgeOf(s, { from, to }) {
    const a = keyOf(s, from), b = keyOf(s, to), e = s.edges.find((x) => x.from === a && x.to === b), back = !e && s.edges.find((x) => x.from === b && x.to === a);
    if (!e && !back) throw new Error(`nothing joins "${from}" to "${to}"`);
    return { key: (e || back).key, back: !e };
}
