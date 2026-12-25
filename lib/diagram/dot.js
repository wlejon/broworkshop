// lib/diagram/dot.js — Graphviz DOT text as a spec: graphs and digraphs, chains,
// subgraphs, clusters, attributes and their defaults, ports, records and plain
// HTML labels, `rank=same`.

const TOKEN = /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:[^"\\]|\\[\s\S])*"|->|--|[{}[\];,:=+]|-?(?:\.\d+|\d+(?:\.\d*)?)|[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*/y;

export const isDot = (text) => /^\s*(?:(?:\/\/|#)[^\n]*\s+|\/\*[\s\S]*?\*\/\s*)*(?:strict\s+)?(?:di)?graph\b\s*(?:"(?:[^"\\]|\\.)*"|[\w.\u0080-\uffff]+)?\s*\{/i.test(text);

/** Tokens `{ t, kind: 'id' | 'text' | 'html' | 'sign', at }`. */
function tokens(src) {
    const out = [], lineAt = (i) => src.slice(0, i).split('\n').length;
    let i = 0;
    while (i < src.length) {
        const ch = src[i];
        // Lines of the C preprocessor.
        if (ch === '#' && (!i || src[i - 1] === '\n')) { const e = src.indexOf('\n', i); i = e < 0 ? src.length : e; continue; }
        if (ch === '<') {
            let deep = 0, j = i;
            do { if (src[j] === '<') deep++; else if (src[j] === '>') deep--; j++; } while (deep && j < src.length);
            if (deep) throw new Error(`diagram: DOT line ${lineAt(i)}: "<" is not closed`);
            out.push({ t: src.slice(i + 1, j - 1), kind: 'html', i }); i = j; continue;
        }
        TOKEN.lastIndex = i;
        const m = TOKEN.exec(src);
        if (!m) throw new Error(`diagram: DOT line ${lineAt(i)}: "${src.slice(i, i + 12).split('\n')[0]}" is not understood`);
        const t = m[0];
        i += t.length;
        if (/^\s|^\/[/*]/.test(t)) continue;
        if (t[0] === '"') {
            const v = t.slice(1, -1).replace(/\\\r?\n/g, '').replace(/\\"/g, '"'), last = out[out.length - 1], before = out[out.length - 2];
            // "a" + "b" is one text.
            if (last && last.t === '+' && last.kind === 'sign' && before && before.kind === 'text') { out.pop(); before.t += v; } else out.push({ t: v, kind: 'text', i: m.index });
        } else out.push({ t, kind: /^(?:->|--|[{}[\];,:=+])$/.test(t) ? 'sign' : 'id', i: m.index });
    }
    return { list: out, lineAt };
}

const SHAPES = {
    box: 'rect', rect: 'rect', rectangle: 'rect', square: 'rect', ellipse: 'ellipse', oval: 'ellipse', circle: 'circle', doublecircle: 'circle', point: 'start', diamond: 'diamond', Mdiamond: 'diamond', hexagon: 'hexagon', octagon: 'hexagon', doubleoctagon: 'hexagon', cylinder: 'cylinder',
    parallelogram: 'slant', trapezium: 'trapezoid', invtrapezium: 'funnel', plaintext: 'text', plain: 'text', none: 'text', underline: 'text', note: 'note', tab: 'document', folder: 'document', component: 'subroutine', cds: 'flag', Msquare: 'rect', Mcircle: 'circle', box3d: 'rect', egg: 'ellipse', record: 'table', Mrecord: 'table', larrow: 'flag', rarrow: 'flag',
};
const HEADS = { normal: 'arrow', vee: 'open', open: 'open', none: 'none', dot: 'circle', odot: 'circle', box: 'circle', obox: 'circle', diamond: 'diamond', odiamond: 'hollow-diamond', ediamond: 'hollow-diamond', empty: 'triangle', onormal: 'triangle', inv: 'arrow', tee: 'one', crow: 'crow', crowtee: 'many', crowodot: 'any', teetee: 'one', teeodot: 'maybe', halfopen: 'open', lnormal: 'arrow', rnormal: 'arrow' };
const COMPASS = { n: 'top', s: 'bottom', e: 'right', w: 'left', ne: 'right', se: 'right', nw: 'left', sw: 'left' };

/** A label's own marks: \n \l \r end a line, \N \G \E name the node, graph and edge. */
const lines = (s, name = '', graph = '') => s.replace(/\\N/g, () => name).replace(/\\G/g, () => graph).replace(/\\[nlr]/g, '\n').replace(/\\(.)/g, '$1').replace(/\n+$/, '');
const NAMED = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ' };
const plain = (s) => s.replace(/<br\b[^>]*>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&(?:#(\d+)|(\w+));/g, (all, n, w) => (n ? String.fromCodePoint(+n) : NAMED[w] ?? all)).trim();

/** Colours as CSS has them: "red;0.5:blue" gives its first, "0.6 0.3 1.0" is hue, saturation and value. */
function color(c) {
    if (!c) return undefined;
    c = String(c).split(/[:;]/)[0].trim().replace(/^\/\w*\//, '');
    const h = /^([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)$/.exec(c);
    if (h) { const [H, S, V] = h.slice(1).map(Number), l = V * (1 - S / 2), s = l > 0 && l < 1 ? (V - l) / Math.min(l, 1 - l) : 0; return `hsl(${Math.round(H * 360)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`; }
    // X11 numbers its shades; the page has only the names.
    return /^[a-z]+[1-4]$/i.test(c) ? c.replace(/\d$/, '') : /^gr[ae]y\d+$/i.test(c) ? (() => { const v = Math.round(+c.slice(4) * 2.55); return `rgb(${v}, ${v}, ${v})`; })() : c;
}

/** A record's label: `{a|<port> b}` as rows; fields side by side in a row become its cells. */
function record(label, name) {
    let i = 0;
    const read = () => {
        const out = [];
        let text = '', port = null, kids = null;
        const push = () => { out.push(kids ? { kids } : { text: lines(text.trim(), name), port }); text = ''; port = null; kids = null; };
        for (; i < label.length; i++) {
            const ch = label[i];
            if (ch === '\\') { text += ch + (label[++i] ?? ''); continue; }
            if (ch === '{') { i++; kids = read(); continue; }
            if (ch === '}') break;
            if (ch === '|') { push(); continue; }
            if (ch === '<') { const e = label.indexOf('>', i); if (e > 0) { port = label.slice(i + 1, e).trim(); i = e; continue; } }
            text += ch;
        }
        push();
        return out;
    };
    const top = read(), rows = [], flat = (f) => (f.kids ? f.kids.flatMap(flat) : [f]);
    // Braces turn the way fields run: one pair round all of them puts them under one another.
    const fields = top.length === 1 && top[0].kids ? top[0].kids : top;
    for (const f of fields) { const cells = flat(f), port = cells.find((c) => c.port); rows.push({ id: port ? port.port : cells[0].text, cells: cells.map((c) => c.text.replace(/\n/g, ' ')), rule: true, ports: cells.map((c) => c.port).filter(Boolean) }); }
    return rows;
}

/** The rows of a <table> in an HTML label. */
const table = (html) => [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) => [...r[1].matchAll(/<td\b([^>]*)>([\s\S]*?)<\/td>/gi)].map((d) => ({ text: plain(d[2]).replace(/\s*\n\s*/g, ' '), port: (/\bport\s*=\s*["']?([\w-]+)/i.exec(d[1]) || [])[1] })))
    .filter((r) => r.length).map((r) => { const ports = r.map((c) => c.port).filter(Boolean); return { id: ports[0] || r[0].text, cells: r.map((c) => c.text), ports, rule: true }; });

/** Reads DOT text to a spec for diagram(). */
export function dot(text) {
    const { list, lineAt } = tokens(String(text)), problems = [], nodes = new Map(), edges = [], groups = new Map(), same = [], seen = new Set();
    let k = 0, anonymous = 0;
    const peek = () => (list[k] || { t: '', kind: 'end', i: text.length }), is = (t) => list[k] && list[k].kind === 'sign' && list[k].t === t, take = (t) => is(t) && !!++k;
    const fail = (why) => { const p = peek(); throw new Error(`diagram: DOT line ${lineAt(p.i)}: ${why}${p.t ? ` at "${p.t.slice(0, 20)}"` : ' at the end'}`); }, need = (t) => { if (!take(t)) fail(`"${t}" was expected`); };
    const word = (w) => list[k] && list[k].kind === 'id' && list[k].t.toLowerCase() === w && !!++k, name = () => { const p = peek(); if (p.kind === 'sign' || p.kind === 'end') fail('a name was expected'); k++; return p; };

    const strict = word('strict'), directed = word('digraph');
    if (!directed && !word('graph')) fail('"graph" or "digraph" was expected');
    const title = is('{') ? '' : name().t, root = { node: {}, edge: {}, graph: {}, group: null, all: [] };
    need('{'); body(root); need('}');
    if (list[k]) problems.push({ what: 'Only the first graph of the DOT text is drawn.', remedy: '' });

    function attrs(into = {}) {
        while (take('[')) {
            while (!is(']')) {
                const key = name().t.toLowerCase();
                if (take('=')) { const v = name(); into[key] = v.kind === 'html' ? { html: v.t } : v.t; } else into[key] = 'true';
                if (!take(',')) take(';');
            }
            k++;
        }
        return into;
    }
    function node(id, at, own) {
        let n = nodes.get(id);
        if (!n) nodes.set(id, (n = { id, attrs: { ...at.node }, group: at.group }));
        else if (n.group === null) n.group = at.group;
        if (own) Object.assign(n.attrs, own);
        for (let s = at; s; s = s.up) if (!s.all.includes(id)) s.all.push(id);
        return id;
    }
    /** What an edge can end at: a node with its port, or all of a subgraph. */
    function end(at) {
        if (is('{') || (peek().kind === 'id' && peek().t.toLowerCase() === 'subgraph')) return subgraph(at).map((id) => ({ id }));
        const id = name().t, out = { id };
        if (take(':')) { out.port = name().t; if (take(':')) out.side = name().t; }
        return [out];
    }
    function subgraph(at) {
        let id = null;
        if (word('subgraph') && !is('{')) id = name().t;
        const cluster = id !== null && /^cluster/.test(id), key = id ?? `subgraph ${++anonymous}`;
        const s = { node: { ...at.node }, edge: { ...at.edge }, graph: { ...at.graph }, own: {}, group: cluster ? key : at.group, all: [], up: at };
        if (cluster && !groups.has(key)) groups.set(key, { id: key, parent: at.group, own: s.own });
        // `edge -> subgraph name` names one that was described before.
        if (take('{')) { body(s); need('}'); }
        if (/^(?:same|min|max|source|sink)$/.test(s.own.rank || '')) { if (s.own.rank === 'same') { if (s.all.length > 1) same.push(s.all.slice()); } else problems.push({ what: `rank=${s.own.rank} is not followed.`, remedy: 'Edges decide which layer a node is on; `rank=same` is followed.' }); }
        return s.all;
    }
    function body(at) {
        const own = at.own || at.graph;
        while (!is('}')) {
            if (k >= list.length) fail('"}" was expected');
            if (take(';') || take(',')) continue;
            const p = peek(), w = p.kind === 'id' ? p.t.toLowerCase() : '', next = list[k + 1];
            if (['node', 'edge', 'graph'].includes(w) && next && next.t === '[') { k++; attrs(w === 'graph' ? own : at[w]); continue; }
            if (p.kind !== 'sign' && next && next.kind === 'sign' && next.t === '=') { k += 2; const v = name(); own[p.t.toLowerCase()] = v.kind === 'html' ? { html: v.t } : v.t; continue; }
            const ends = [end(at)], whole = !is('->') && !is('--');
            while (is('->') || is('--')) { if (is('->') !== directed) problems.push({ what: `"${peek().t}" in a ${directed ? 'digraph' : 'graph'} is read as "${directed ? '->' : '--'}".`, remedy: '' }); k++; ends.push(end(at)); }
            const had = attrs();
            if (whole) { if (p.kind !== 'sign' && w !== 'subgraph') node(ends[0][0].id, at, had); continue; }
            for (const e of ends.flat()) node(e.id, at);
            for (let i = 1; i < ends.length; i++) for (const a of ends[i - 1]) for (const b of ends[i]) {
                const pair = directed || a.id < b.id ? `${a.id}\n${b.id}` : `${b.id}\n${a.id}`;
                if (strict && seen.has(pair)) continue;
                seen.add(pair);
                edges.push({ a, b, attrs: { ...at.edge, ...had } });
            }
        }
    }

    // --- as a spec ---
    const label = (v, id) => (v === undefined ? id : typeof v === 'object' ? plain(v.html) : lines(v, id, title));
    const outNodes = [...nodes.values()].map(({ id, attrs: a, group }) => {
        const style = String(a.style || ''), shape = a.shape || 'ellipse', n = { id, group, label: label(a.label, id), shape: SHAPES[shape] };
        if (!n.shape) { problems.push({ what: `DOT's shape "${shape}" is drawn as a box.`, remedy: '' }); n.shape = 'rect'; }
        if (n.shape === 'rect' && /rounded/.test(style)) n.shape = 'box';
        if (n.shape === 'table') { n.rows = record(typeof a.label === 'object' ? plain(a.label.html) : a.label ?? id, id); n.label = ''; }
        if (typeof a.label === 'object' && /<table/i.test(a.label.html)) { const rows = table(a.label.html); if (rows.length) { n.shape = 'table'; n.label = ''; n.rows = rows; } }
        // A first row that stands alone is the table's name.
        if (n.rows && n.rows.length > 1 && n.rows[0].cells.length === 1 && !n.rows[0].ports.length) n.label = n.rows.shift().cells[0];
        if (/filled/.test(style) || a.fillcolor) n.fill = color(a.fillcolor) || color(a.color) || 'lightgrey';
        if (a.color) n.stroke = color(a.color);
        if (a.fontcolor) n.ink = color(a.fontcolor);
        if (/dashed|dotted/.test(style)) n.dashed = true;
        if (/bold/.test(style) || +a.penwidth >= 2) n.bold = true;
        if (/invis/.test(style)) problems.push({ what: `Node "${id}" is invisible in DOT; it is drawn.`, remedy: 'Leave it out.' });
        // Inches, of which 72 make a point's width of paper; type here is a little smaller.
        if (a.width && n.shape !== 'table') n.width = +a.width * 66; if (a.height && n.shape !== 'table') n.height = +a.height * 56;
        if (a.xlabel) n.detail = label(a.xlabel, id);
        if (a.tooltip) n.tooltip = String(a.tooltip);
        return n;
    });
    const ported = (e, a, node_) => {
        if (a.port === undefined) return undefined;
        const n = outNodes.find((q) => q.id === node_), side = COMPASS[a.port] && a.side === undefined ? COMPASS[a.port] : null, row = n.rows && n.rows.find((r) => r.id === a.port || r.ports.includes(a.port));
        return row ? row.id : side || COMPASS[a.side];
    };
    const outEdges = edges.map(({ a, b, attrs: s }) => {
        const dir = s.dir || (directed ? 'forward' : 'none'), style = String(s.style || ''), kind = (v) => HEADS[v === undefined ? 'normal' : v] || 'arrow', back = dir === 'back' || dir === 'both';
        const e = { from: a.id, to: b.id, fromPort: ported(s, a, a.id), toPort: ported(s, b, b.id), label: label(s.label ?? s.xlabel, ''), head: dir === 'forward' || dir === 'both' ? kind(s.arrowhead) : 'none', tail: back ? kind(s.arrowtail) : 'none', line: /dashed/.test(style) ? 'dashed' : /dotted/.test(style) ? 'dotted' : /bold/.test(style) || +s.penwidth >= 2 ? 'thick' : 'solid' };
        if (s.taillabel) e.fromLabel = label(s.taillabel, ''); if (s.headlabel) e.toLabel = label(s.headlabel, '');
        if (s.color) e.stroke = color(s.color); if (s.fontcolor) e.ink = color(s.fontcolor);
        if (s.weight) e.weight = Math.max(1, +s.weight || 1); if (s.minlen) e.length = Math.max(1, Math.round(+s.minlen) || 1);
        if (/invis/.test(style)) e.hidden = true;
        for (const key of ['fromPort', 'toPort']) if (e[key] === undefined) delete e[key];
        return e;
    });
    const spec = { type: 'flow', direction: String(root.graph.rankdir || 'TB').toUpperCase(), title: root.graph.label ? label(root.graph.label, '') : '', nodes: outNodes, edges: outEdges, problems };
    spec.groups = [...groups.values()].map(({ id, parent, own: o }) => ({ id, parent, label: o.label ? label(o.label, '') : '', ...(o.bgcolor || o.fillcolor || /filled/.test(o.style || '') ? { fill: color(o.bgcolor || o.fillcolor || o.color) || 'lightgrey' } : {}), ...(o.color ? { stroke: color(o.color) } : {}), ...(/dashed|dotted/.test(o.style || '') ? { dashed: true } : {}) }));
    if (same.length) spec.same = same;
    if (root.graph.splines === 'ortho') spec.routing = 'ortho'; else if (['line', 'false'].includes(root.graph.splines)) spec.routing = 'straight'; else spec.routing = 'spline';
    const engine = { neato: 'stress', fdp: 'force', sfdp: 'force', circo: 'circle', twopi: 'radial' }[root.graph.layout];
    if (engine) { spec.layout = engine; spec.routing = 'straight'; }
    return spec;
}
