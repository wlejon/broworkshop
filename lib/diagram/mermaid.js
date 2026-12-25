// lib/diagram/mermaid.js — Mermaid text as a spec: flowcharts, sequences, states,
// entity relations, classes, mind maps, timelines and Gantt charts.
//
// What a line says that is not drawn here is left out and told in the spec's
// `problems`; a line that cannot be read throws with its number.

const KINDS = [
    [/^(?:flowchart(?:-elk)?|graph)\b/i, flow], [/^sequenceDiagram\b/i, sequence], [/^stateDiagram(?:-v2)?\b/i, state], [/^erDiagram\b/i, entity],
    [/^classDiagram(?:-v2)?\b/i, classes], [/^mindmap\b/i, mindmap], [/^timeline\b/i, timeline], [/^gantt\b/i, gantt],
];
const OTHERS = /^(?:pie|journey|gitGraph|quadrantChart|requirementDiagram|C4\w+|sankey(?:-beta)?|xychart(?:-beta)?|block(?:-beta)?|packet(?:-beta)?|kanban|architecture(?:-beta)?|radar(?:-beta)?|treemap(?:-beta)?|zenuml)\b/;

/** The lines that say something, each `{ text, at }` with its number, comments and front matter apart. */
function linesOf(source) {
    let text = String(source).replace(/\r\n?/g, '\n'), title = '';
    const out = [], front = /^\s*---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(text), blank = (s) => s.replace(/[^\n]/g, '');
    if (front) { const t = /^\s*title:\s*(.+)$/m.exec(front[1]); if (t) title = t[1].trim().replace(/^(["'])(.*)\1$/, '$2'); text = blank(front[0]) + text.slice(front[0].length); }
    text = text.replace(/%%\{[\s\S]*?\}%%/g, blank);
    text.split('\n').forEach((l, i) => { if (/^\s*%%/.test(l)) return; if (l.trim()) out.push({ text: l.replace(/\s+$/, ''), at: i + 1 }); });
    return { lines: out, title };
}

/** Whether a text begins as Mermaid does. */
export function isMermaid(text) {
    const { lines } = linesOf(text), first = lines.length ? lines[0].text.trim() : '';
    // A DOT file begins with `graph` too, and has a brace.
    return KINDS.some(([re]) => re.test(first)) ? !/^graph\b[^[]*\{/i.test(first) : OTHERS.test(first);
}

/** Reads Mermaid text to a spec for diagram(). */
export function mermaid(text) {
    const { lines, title } = linesOf(text);
    if (!lines.length) throw new Error('diagram: the Mermaid text is empty');
    const head = lines[0].text.trim(), kind = KINDS.find(([re]) => re.test(head));
    if (!kind) throw new Error(OTHERS.test(head) ? `diagram: Mermaid's "${head.split(/\s/)[0]}" is not read; flowchart, sequenceDiagram, stateDiagram, erDiagram, classDiagram, mindmap, timeline and gantt are` : `diagram: line ${lines[0].at}: "${head}" begins no Mermaid diagram`);
    const problems = [], c = { problems, odd: (what, remedy = '') => problems.push({ what, remedy }), fail: (l, why) => { throw new Error(`diagram: Mermaid line ${l.at}: ${why}: "${l.text.trim()}"`); } };
    // `graph LR; a --> b` goes on in its first line.
    const same = head.indexOf(';');
    if (same >= 0 && head.slice(same + 1).trim()) lines.splice(1, 0, { text: head.slice(same + 1), at: lines[0].at });
    // Accessible names are said over the diagram, not in it.
    const rest = lines.slice(1).filter((l) => !/^\s*acc(?:Title|Descr)\s*:/.test(l.text)), spec = kind[1](rest, head, c);
    return { ...spec, title: spec.title || title, problems };
}

// --- words --------------------------------------------------------------------------------------------

const NAMED = { quot: '"', amp: '&', lt: '<', gt: '>', apos: "'", nbsp: ' ', semi: ';', colon: ':', hash: '#', num: '#', lbrace: '{', rbrace: '}' };
/** A label as it is read: without quotes, marks of style and codes. */
export function words(s) {
    let t = String(s ?? '').trim();
    if (/^".*"$/s.test(t)) t = t.slice(1, -1);
    const styled = /^`[\s\S]*`$/.test(t);
    if (styled) t = t.slice(1, -1).replace(/(\*\*|__)(.+?)\1/g, '$2').replace(/([*_])(.+?)\1/g, '$2');
    return t.replace(/<br\s*\/?>/gi, '\n').replace(/\\n/g, '\n').replace(/<\/?(?:b|i|u|em|strong|small|sub|sup|span|div|p|code|font)(?:\s[^>]*)?>/gi, '').replace(/\bfa[bsrl]?:fa-[\w-]+\s*/g, '')
        .replace(/[#&](?:x([0-9a-f]+)|#?(\d+)|([a-z]+));/gi, (all, hex, dec, name) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(+dec) : NAMED[name.toLowerCase()] ?? all)).trim();
}

/** `fill:#f9f,stroke:#333` as what a node here has. */
function look(css) {
    const out = {};
    // Commas part the declarations, and the numbers inside rgb( ).
    for (const d of css.split(/[,;](?![^(]*\))/)) {
        const [, k, v] = /^\s*([\w-]+)\s*:\s*(.+?)\s*$/.exec(d) || [];
        if (k === 'fill' || k === 'background') out.fill = v; else if (k === 'stroke') out.stroke = v; else if (k === 'color') out.ink = v;
        else if (k === 'stroke-dasharray' && v !== '0' && v !== 'none') out.dashed = true; else if (k === 'stroke-width' && parseFloat(v) >= 3) out.bold = true; else if (k === 'font-weight' && (v === 'bold' || +v >= 600)) out.weight = 600;
    }
    return out;
}

/** Classes and styles, which many kinds share: `line(text)` takes a line of them, `apply` gives them out. */
function styles() {
    const defs = new Map(), given = [], own = [];
    return {
        give: (id, name) => given.push([id, name]),
        line(t) {
            let m;
            if ((m = /^classDef\s+([\w,\s-]+?)\s+([\w-]+\s*:.*)$/.exec(t))) { for (const n of m[1].split(',')) defs.set(n.trim(), look(m[2])); return true; }
            if ((m = /^(?:class|cssClass)\s+("?)([^"{}]+?)\1\s+([\w-]+)\s*;?$/.exec(t))) { for (const id of m[2].split(',')) given.push([id.trim(), m[3]]); return true; }
            if ((m = /^style\s+(\S+(?:\s*,\s*\S+)*?)\s+([\w-]+\s*:.*)$/.exec(t))) { for (const id of m[1].split(',')) own.push([id.trim(), look(m[2])]); return true; }
            return false;
        },
        apply(find) {
            const every = defs.get('default');
            for (const n of every ? find(null) : []) Object.assign(n, { ...every, ...n });
            for (const [id, name] of given) { const n = find(id); if (n && defs.has(name)) Object.assign(n, defs.get(name)); }
            for (const [id, v] of own) { const n = find(id); if (n) Object.assign(n, v); }
        },
    };
}

/** Splits a line at semicolons that stand in no quotes and no brackets. */
function statements(l) {
    const out = [];
    let from = 0, quote = false, deep = 0;
    const t = l.text;
    for (let i = 0; i <= t.length; i++) {
        const ch = t[i];
        if (ch === '"') quote = !quote;
        else if (!quote && '[({'.includes(ch || ' ')) deep++;
        else if (!quote && '])}'.includes(ch || ' ')) deep = Math.max(0, deep - 1);
        // A code such as #35; ends in one as well.
        if (i === t.length || (ch === ';' && !quote && !deep && !/[#&]\w+$/.test(t.slice(from, i)))) { const s = t.slice(from, i).trim(); if (s) out.push({ text: s, at: l.at }); from = i + 1; }
    }
    return out;
}

// --- flowcharts ---------------------------------------------------------------------------------------

const BRACKETS = [
    ['(((', ')))', 'circle'], ['((', '))', 'circle'], ['([', '])', 'pill'], ['(', ')', 'box'], ['[[', ']]', 'subroutine'], ['[(', ')]', 'cylinder'],
    ['[/', '/]', 'slant'], ['[/', '\\]', 'trapezoid'], ['[\\', '\\]', 'slant'], ['[\\', '/]', 'funnel'], ['[', ']', 'rect'], ['{{', '}}', 'hexagon'], ['{', '}', 'diamond'], ['>', ']', 'flag'],
];
// The names of `A@{ shape: ... }` that are not names here.
const LONG = {
    rect: 'rect', proc: 'rect', process: 'rect', rounded: 'box', event: 'box', stadium: 'pill', pill: 'pill', terminal: 'pill', cyl: 'cylinder', cylinder: 'cylinder', database: 'cylinder', db: 'cylinder', 'h-cyl': 'cylinder', 'lin-cyl': 'cylinder', das: 'cylinder', disk: 'cylinder',
    diam: 'diamond', diamond: 'diamond', decision: 'diamond', question: 'diamond', hex: 'hexagon', hexagon: 'hexagon', prepare: 'hexagon', 'lean-r': 'slant', 'lean-l': 'slant', 'in-out': 'slant', 'out-in': 'slant', 'trap-b': 'trapezoid', 'trap-t': 'funnel', priority: 'trapezoid', manual: 'funnel',
    circle: 'circle', circ: 'circle', 'dbl-circ': 'circle', 'sm-circ': 'start', start: 'start', 'fr-circ': 'end', stop: 'end', 'framed-circle': 'end', fork: 'bar', join: 'bar', 'fr-rect': 'subroutine', subproc: 'subroutine', subprocess: 'subroutine', subroutine: 'subroutine', doc: 'document', document: 'document', docs: 'document', documents: 'document', 'notch-rect': 'note', card: 'note', brace: 'note', comment: 'note', text: 'text', odd: 'flag',
};

/** What stands in brackets at `i`: `{ shape, label, end }`, or null. */
function bracket(t, i) {
    for (const [open, close, shape] of BRACKETS) {
        if (!t.startsWith(open, i)) continue;
        let j = i + open.length;
        while (t[j] === ' ') j++;
        const past = t[j] === '"' ? t.indexOf('"', j + 1) + 1 : j;
        if (t[j] === '"' && !past) continue;
        const end = t.indexOf(close, past);
        // `[/ ... /]` and `[/ ... \]` begin alike: the one that closes first is meant.
        if (end < 0 || (open[1] === '/' || open[1] === '\\' ? /[/\\]\]/.exec(t.slice(past)).index + past !== end : false)) continue;
        return { shape, label: words(t.slice(i + open.length, end)), end: end + close.length };
    }
    return null;
}

const ID = /[^\s[\](){}<>&;|"'`@:,=\-.~%]+(?:[-.](?![-.>])[^\s[\](){}<>&;|"'`@:,=\-.~%]+)*/y;
const LINK = /\s*(?:[\w-]+@(?=[-=<~]))?([<xo])?(?:(--+)([->xo])|(==+)([=>xo])|(-\.+-)([>xo])?|(~~~+))/y;
const OPEN = /\s*(?:[\w-]+@(?=[-=<~]))?([<xo])?(--|==|-\.)\s*/y;
const CLOSE = { '--': /(--+)([->xo])/g, '==': /(==+)([=>xo])/g, '-.': /(\.+-)([>xo])?/g };
const END = { '>': 'arrow', '<': 'arrow', x: 'cross', o: 'circle', '-': 'none', '=': 'none' };
const at = (re, t, i) => { re.lastIndex = i; return re.exec(t); };

function link(t, i) {
    let m = at(LINK, t, i), e;
    if (m) {
        const stem = m[2] || m[4] || m[6] || m[8], head = m[3] || m[5] || m[7] || '-', dots = m[6] ? stem.length - 2 : 0;
        e = { head: END[head], tail: m[1] ? END[m[1]] : 'none', line: m[4] ? 'thick' : m[6] ? 'dotted' : 'solid', length: dots || Math.max(1, stem.length - 1), label: '', end: m.index + m[0].length };
        if (m[8]) { e.hidden = true; e.length = 1; e.head = 'none'; }
        const said = at(/\s*\|\s*("[^"]*"|[^|]*?)\s*\|/y, t, e.end);
        if (said) { e.label = words(said[1]); e.end += said[0].length; }
        return e;
    }
    m = at(OPEN, t, i);
    if (!m) return null;
    const from = i + m[0].length, past = t[from] === '"' ? t.indexOf('"', from + 1) + 1 || from : from, c = at(CLOSE[m[2]], t, past);
    if (!c) return null;
    return { head: END[c[2] || '-'], tail: m[1] ? END[m[1]] : 'none', line: m[2] === '==' ? 'thick' : m[2] === '-.' ? 'dotted' : 'solid', length: Math.max(1, c[1].length - 1), label: words(t.slice(from, c.index)), end: c.index + c[0].length };
}

function flow(lines, head, c) {
    const spec = { type: 'flow', direction: (/\b(TB|TD|BT|LR|RL)\b/i.exec(head) || [, 'TB'])[1].toUpperCase(), nodes: [], edges: [], groups: [] };
    const nodes = new Map(), groups = new Map(), inside = [], style = styles(), strokes = [];
    const see = (id) => { let n = nodes.get(id); if (!n) nodes.set(id, (n = { id, label: id, shape: null, group: null })); if (n.group === null && inside.length && !groups.has(id)) n.group = inside[inside.length - 1].id; return n; };
    for (const l of lines.flatMap(statements)) {
        const t = l.text;
        let m;
        if ((m = /^subgraph\b\s*(.*)$/.exec(t))) {
            const s = m[1].trim(), b = /^([^\s["(]+)\s*(?=[[(])/.exec(s), box = b && bracket(s, b[0].length), id = box ? b[1] : words(s) || `group ${groups.size + 1}`;
            const g = { id, label: box ? box.label : words(s), parent: inside.length ? inside[inside.length - 1].id : null };
            groups.set(id, g); inside.push(g);
        } else if (/^end$/.test(t)) { if (!inside.pop()) c.fail(l, 'an "end" with no subgraph open'); }
        else if ((m = /^direction\s+(TB|TD|BT|LR|RL)$/i.exec(t))) { if (inside.length) inside[inside.length - 1].direction = m[1].toUpperCase(); else spec.direction = m[1].toUpperCase(); }
        else if (/^(?:click|href|callback)\s/.test(t)) c.odd('Mermaid `click` lines are not followed.', 'Listen to the diagram\'s click event.');
        else if ((m = /^linkStyle\s+([\d,\s]+|default)\s+(?:interpolate\s+\w+\s*)?(.*)$/.exec(t))) strokes.push([m[1], look(m[2])]);
        else if (style.line(t)) { /* taken */ }
        else chain(t, l);
    }
    if (inside.length) c.odd(`Subgraph "${inside[inside.length - 1].id}" has no "end".`, 'Close it.');

    function chain(t, l) {
        let i = 0, from = null, by = null;
        for (;;) {
            // One or more nodes joined by &.
            const some = [];
            for (;;) {
                while (t[i] === ' ' || t[i] === '\t') i++;
                const id = at(ID, t, i);
                if (!id) c.fail(l, `a node was expected at "${t.slice(i, i + 12)}"`);
                i += id[0].length;
                const n = see(id[0]), b = bracket(t, i);
                if (b) { n.label = b.label; n.shape = b.shape; i = b.end; }
                const more = at(/@\{([^}]*)\}/y, t, i);
                if (more) {
                    i += more[0].length;
                    const shape = /\bshape\s*:\s*"?([\w-]+)/.exec(more[1]), label = /\blabel\s*:\s*("[^"]*"|[^,]+)/.exec(more[1]);
                    if (label) n.label = words(label[1]);
                    if (shape) { if (LONG[shape[1]]) n.shape = LONG[shape[1]]; else c.odd(`Mermaid's shape "${shape[1]}" is drawn as a box.`); }
                }
                const cls = at(/:::([\w-]+)/y, t, i);
                if (cls) { style.give(n.id, cls[1]); i += cls[0].length; }
                some.push(n.id);
                const and = at(/\s*&/y, t, i);
                if (!and) break;
                i += and[0].length;
            }
            if (from) for (const a of from) for (const b of some) spec.edges.push({ ...by, from: a, to: b });
            if (!t.slice(i).trim()) return;
            by = link(t, i);
            if (!by) c.fail(l, `an arrow was expected at "${t.slice(i, i + 12).trim()}"`);
            i = by.end; from = some;
            delete by.end;
        }
    }
    // A subgraph's name at an edge's end is the subgraph.
    for (const g of groups.keys()) { const n = nodes.get(g); if (n && !n.shape) { nodes.delete(g); if (groups.get(g).parent === null && n.group !== null && n.group !== g) groups.get(g).parent = n.group; } }
    style.apply((id) => (id === null ? [...nodes.values()] : nodes.get(id) || groups.get(id)));
    for (const [which, v] of strokes) spec.edges.forEach((e, k) => { if (which === 'default' || which.split(',').some((q) => +q === k)) { if (v.stroke) e.stroke = v.stroke; if (v.ink) e.ink = v.ink; if (v.bold) e.width = 3; } });
    spec.nodes = [...nodes.values()].map((n) => ({ ...n, shape: n.shape || 'rect' }));
    spec.groups = [...groups.values()];
    return spec;
}

// --- sequences ----------------------------------------------------------------------------------------

const SAID = /^(.+?)\s*(<<-->>|<<->>|-->>|->>|--x|-x|--\)|-\)|-->|->)\s*([+-]?)\s*([^:]+?)\s*(?::\s*(.*))?$/;

function sequence(lines, head, c) {
    const spec = { type: 'sequence', participants: [], steps: [], title: '' }, known = new Map(), open = [];
    let into = spec.steps, boxed = false;
    const who = (id) => { id = id.trim(); if (!known.has(id)) { const p = { id, label: id }; known.set(id, p); spec.participants.push(p); } return id; };
    for (const l of lines.flatMap((q) => [{ text: q.text.trim().replace(/;$/, ''), at: q.at }])) {
        const t = l.text;
        let m;
        if ((m = /^(?:create\s+)?(participant|actor)\s+(.+?)(?:\s+as\s+(.+))?$/i.exec(t))) { const p = known.get(who(m[2].replace(/@\{.*\}\s*$/, ''))); if (m[3]) p.label = words(m[3]); if (/actor/i.test(m[1])) p.shape = 'person'; }
        else if (/^destroy\s/i.test(t)) c.odd('Mermaid `destroy` is not drawn: every lifeline runs to the end.');
        else if ((m = /^title\s*:?\s*(.+)$/i.exec(t))) spec.title = words(m[1]);
        else if (/^autonumber\b/i.test(t)) spec.numbers = !/off/i.test(t);
        else if ((m = /^activate\s+(.+)$/i.exec(t))) into.push({ activate: who(m[1]) });
        else if ((m = /^deactivate\s+(.+)$/i.exec(t))) into.push({ deactivate: who(m[1]) });
        else if ((m = /^note\s+(left of|right of|over)\s+([^:]+?)\s*:\s*(.*)$/i.exec(t))) { const ids = m[2].split(',').map(who), side = m[1].toLowerCase(); into.push({ note: words(m[3]), ...(side === 'over' ? { over: ids } : { [side.split(' ')[0]]: ids[0] }) }); }
        else if (/^box\b/i.test(t)) { boxed = true; open.push(null); c.odd('Mermaid boxes round participants are not drawn.'); }
        else if ((m = /^rect\b/i.exec(t))) open.push({ into });
        else if ((m = /^(loop|alt|opt|par|critical|break)\b\s*(.*)$/i.exec(t))) { const part = { label: words(m[2]), steps: [] }, f = { [m[1].toLowerCase()]: [part] }; into.push(f); open.push({ into, parts: f[m[1].toLowerCase()] }); into = part.steps; }
        else if ((m = /^(else|and|option)\b\s*(.*)$/i.exec(t))) { const f = open.slice().reverse().find((q) => q && q.parts); if (!f) c.fail(l, `"${m[1]}" with nothing open`); const part = { label: words(m[2]), steps: [] }; f.parts.push(part); into = part.steps; }
        else if (/^end$/i.test(t)) { if (!open.length) c.fail(l, 'an "end" with nothing open'); const f = open.pop(); if (f && f.parts) into = f.into; else if (!f) boxed = false; }
        else if (/^(?:links?|properties|details)\s/i.test(t)) { /* menus of a page */ }
        else if ((m = SAID.exec(t))) {
            const from = who(m[1]), to = who(m[4]), op = m[2], s = { from, to, label: words(m[5]), line: op.includes('--') ? 'dashed' : 'solid', head: op.endsWith('x') ? 'cross' : op.endsWith(')') ? 'open' : op.endsWith('>>') ? 'arrow' : 'none' };
            if (op[0] === '<') s.tail = 'arrow';
            if (m[3] === '+') s.activate = true; else if (m[3] === '-') s.deactivate = true;
            into.push(s);
        } else c.fail(l, boxed ? 'only participants stand in a box' : 'not understood');
    }
    if (open.length) c.odd('A block in the sequence has no "end".', 'Close it.');
    return spec;
}

// --- states --------------------------------------------------------------------------------------------

function state(lines, head, c) {
    const spec = { type: 'state', direction: 'TB', edges: [] }, nodes = new Map(), groups = new Map(), inside = [], style = styles();
    let note = null, notes = 0;
    const here = () => (inside.length ? inside[inside.length - 1].id : null);
    const see = (id) => { const k = /^(.*?):::([\w-]+)$/.exec(id); if (k) { id = k[1]; style.give(id, k[2]); } if (id !== '[*]' && !nodes.has(id) && !groups.has(id)) nodes.set(id, { id, label: id, group: here() }); return id; };
    const remark = (of, side, text) => { const id = `note ${++notes}`; see(of); const g = nodes.get(of) || groups.get(of); nodes.set(id, { id, label: words(text), shape: 'note', tone: 'note', group: g.group ?? g.parent ?? null }); spec.edges.push(side === 'left' ? { from: id, to: of, line: 'dotted', head: 'none' } : { from: of, to: id, line: 'dotted', head: 'none' }); };
    for (const q of lines) {
        const l = { text: q.text.trim().replace(/;$/, ''), at: q.at }, t = l.text;
        let m;
        if (note) { if (/^end note$/i.test(t)) { remark(note.of, note.side, note.text.join('\n')); note = null; } else note.text.push(t); continue; }
        if ((m = /^note\s+(left|right)\s+of\s+(\S+?)\s*(?::\s*(.*))?$/i.exec(t))) { if (m[3] !== undefined) remark(m[2], m[1].toLowerCase(), m[3]); else note = { side: m[1].toLowerCase(), of: m[2], text: [] }; }
        else if ((m = /^direction\s+(TB|TD|BT|LR|RL)$/i.exec(t))) { if (inside.length) inside[inside.length - 1].direction = m[1].toUpperCase(); else spec.direction = m[1].toUpperCase(); }
        else if ((m = /^state\s+(?:"([^"]*)"\s+as\s+)?([^\s{"]+)\s*(?:<<(\w+)>>|\[\[(\w+)\]\])?\s*(\{)?\s*(\})?$/.exec(t))) {
            const [, label, id, a, b, brace] = m, kind = a || b;
            if (brace) {
                const was = nodes.get(id);
                nodes.delete(id);
                const g = { id, label: words(label ?? (was ? was.label : id)), parent: was ? was.group : here() };
                groups.set(id, g);
                if (!m[6]) inside.push(g);
            } else { see(id); const n = nodes.get(id) || groups.get(id); if (label !== undefined) n.label = words(label); if (kind) { n.shape = { fork: 'bar', join: 'bar', choice: 'diamond', start: 'start', end: 'end' }[kind] || 'box'; n.label = ''; } }
        } else if (t === '}') { if (!inside.pop()) c.fail(l, 'a "}" with no state open'); }
        else if (/^--+$/.test(t)) c.odd('Mermaid\'s lines between concurrent regions are not drawn.');
        else if (style.line(t) || /^(?:hide empty description|scale\s.*)$/.test(t)) { /* taken */ }
        else if ((m = /^(\S+)\s*-->\s*(\S+?)\s*(?::\s*(.*))?$/.exec(t))) { const from = see(m[1]), to = see(m[2]); spec.edges.push({ from, to, label: words(m[3]), ...(here() !== null ? { group: here() } : {}) }); }
        else if ((m = /^([^\s:]+)\s*:\s*(.+)$/.exec(t))) { const id = see(m[1]), n = nodes.get(id) || groups.get(id), text = words(m[2]); n.label = n.told ? `${n.label}\n${text}` : text; n.told = true; }
        else if (/^[^\s:]+(?:::[\w-]+)?$/.test(t)) see(t);
        else c.fail(l, 'not understood');
    }
    if (inside.length) c.odd(`State "${inside[inside.length - 1].id}" has no "}".`, 'Close it.');
    style.apply((id) => (id === null ? [...nodes.values()] : nodes.get(id) || groups.get(id)));
    return { ...spec, nodes: [...nodes.values()], groups: [...groups.values()] };
}

// --- entities and classes ----------------------------------------------------------------------------------

const CARD = { '|o': 'maybe', 'o|': 'maybe', '||': 'one', '}o': 'any', 'o{': 'any', '}|': 'many', '|{': 'many' };
const NAME = '("[^"]+"|[^\\s"{}:\\[\\]]+)';

function entity(lines, head, c) {
    const spec = { type: 'entity', edges: [] }, nodes = new Map(), style = styles();
    let into = null;
    const see = (raw) => { const [id, cls] = words(raw).split(':::'); if (!nodes.has(id)) nodes.set(id, { id, label: id, shape: 'table', rows: [] }); if (cls) style.give(id, cls); return nodes.get(id); };
    const relation = new RegExp(`^${NAME}\\s+(\\|o|\\|\\||\\}o|\\}\\|)(--|\\.\\.|\\.-|-\\.)(o\\||\\|\\||o\\{|\\|\\{)\\s+${NAME}\\s*(?::\\s*(.*))?$`), opens = new RegExp(`^${NAME}\\s*(?:\\[\\s*(.+?)\\s*\\])?\\s*(\\{)?\\s*(\\})?$`);
    for (const q of lines) {
        const l = { text: q.text.trim(), at: q.at }, t = l.text;
        let m;
        if (into) {
            if (t === '}') { into = null; continue; }
            m = /^(\S+)\s+(\S+)\s*((?:PK|FK|UK)(?:\s*,\s*(?:PK|FK|UK))*)?\s*("[^"]*")?$/.exec(t);
            if (!m) c.fail(l, 'an attribute is a type and a name');
            into.rows.push({ name: m[2].replace(/^\*/, ''), type: m[1], key: m[3] || (m[2][0] === '*' ? 'PK' : undefined) });
        } else if ((m = /^direction\s+(TB|TD|BT|LR|RL)$/i.exec(t))) spec.direction = m[1].toUpperCase();
        else if ((m = /^title\s+(.+)$/.exec(t))) spec.title = words(m[1]);
        else if (style.line(t)) { /* taken */ }
        else if ((m = relation.exec(t))) spec.edges.push({ from: see(m[1]).id, to: see(m[5]).id, tail: CARD[m[2]], head: CARD[m[4]], line: m[3] === '--' ? 'solid' : 'dashed', label: words(m[6]) });
        else if ((m = opens.exec(t))) { const n = see(m[1]); if (m[2]) n.label = words(m[2]); if (m[3] && !m[4]) into = n; }
        else c.fail(l, 'not understood');
    }
    style.apply((id) => (id === null ? [...nodes.values()] : nodes.get(id)));
    return { ...spec, nodes: [...nodes.values()] };
}

const TIP = { '<|': 'triangle', '|>': 'triangle', '*': 'diamond', o: 'hollow-diamond', '<': 'open', '>': 'open', '()': 'circle' };

function classes(lines, head, c) {
    const spec = { type: 'entity', direction: 'TB', edges: [] }, nodes = new Map(), groups = new Map(), style = styles(), plain = (s) => s.replace(/`/g, '').replace(/~([^~]+)~/g, '<$1>');
    let into = null, space = null, notes = 0;
    const see = (raw) => { const [name, cls] = raw.split(':::'), id = name.replace(/`/g, '').replace(/~.*~$/, ''); if (!nodes.has(id)) nodes.set(id, { id, label: plain(name), shape: 'table', fields: [], methods: [], group: space }); else if (name.includes('~')) nodes.get(id).label = plain(name); if (cls) style.give(id, cls); return nodes.get(id); };
    const member = (n, text) => {
        const kind = /^<<(.+)>>$/.exec(text.trim());
        if (kind) { n.detail = `\u00ab${kind[1]}\u00bb`; return; }
        // `$` and `*` at the end say static and abstract.
        const s = plain(text.trim()).replace(/[$*]$/, '');
        (s.includes('(') ? n.methods : n.fields).push(s);
    };
    const relation = /^([^\s<|*"]+)\s*(?:"([^"]*)"\s*)?(<\||\*|o|<|\(\))?(--|\.\.)(\|>|\*|o|>|\(\))?\s*(?:"([^"]*)"\s*)?([^\s:]+)\s*(?::\s*(.*))?$/;
    for (const q of lines) {
        const l = { text: q.text.trim().replace(/;$/, ''), at: q.at }, t = l.text;
        let m;
        if (into) { if (t === '}') into = null; else member(into, t); continue; }
        if ((m = /^class\s+(`[^`]+`(?:~.+~)?|[^\s{["]+)\s*(?:\["([^"]*)"\])?\s*(:::[\w-]+)?\s*(?:<<(.+?)>>)?\s*(?:\{(.*?)(\})?)?$/.exec(t)) && !/^class\s+[\w,]+\s+\w+$/.test(t)) {
            const n = see(m[1] + (m[3] || ''));
            if (space !== null) n.group = space;
            if (m[2]) n.label = words(m[2]);
            if (m[4]) n.detail = `\u00ab${m[4]}\u00bb`;
            if (m[5] !== undefined) { for (const s of m[5].split(';')) if (s.trim()) member(n, s); if (!m[6]) into = n; }
        } else if ((m = /^namespace\s+(\S+)\s*\{$/.exec(t))) { space = m[1]; groups.set(space, { id: space, label: space }); }
        else if (t === '}') { if (space === null) c.fail(l, 'a "}" with nothing open'); space = null; }
        else if ((m = /^direction\s+(TB|TD|BT|LR|RL)$/i.exec(t))) spec.direction = m[1].toUpperCase();
        else if ((m = /^note\s+(?:for\s+(\S+)\s+)?"([^"]*)"$/.exec(t))) { const id = `note ${++notes}`; nodes.set(id, { id, label: words(m[2]), shape: 'note', tone: 'note', group: m[1] ? see(m[1]).group : null }); if (m[1]) spec.edges.push({ from: see(m[1]).id, to: id, line: 'dotted', head: 'none' }); }
        else if ((m = /^<<(.+?)>>\s*(\S+)$/.exec(t))) see(m[2]).detail = `\u00ab${m[1]}\u00bb`;
        else if (/^(?:click|link|callback)\s/.test(t)) c.odd('Mermaid `click` lines are not followed.', 'Listen to the diagram\'s click event.');
        else if (style.line(t)) { /* taken */ }
        else if ((m = relation.exec(t))) spec.edges.push({ from: see(m[1]).id, to: see(m[7]).id, fromLabel: words(m[2]), toLabel: words(m[6]), tail: m[3] ? TIP[m[3]] : 'none', head: m[5] ? TIP[m[5]] : 'none', line: m[4] === '..' ? 'dashed' : 'solid', label: words(m[8]) });
        else if (/^[^\s:]+:::[\w-]+$/.test(t)) see(t);
        else if ((m = /^([^\s:]+)\s*:\s*(.+)$/.exec(t))) member(see(m[1]), m[2]);
        else c.fail(l, 'not understood');
    }
    style.apply((id) => (id === null ? [...nodes.values()] : nodes.get(id)));
    const whole = (s, k, first) => ({ id: s.replace(/^[+\-#~]/, '').replace(/\(.*$/, '').trim().split(/\s+/).pop() || s, cells: [s], ...(first && !k ? { rule: true } : {}) });
    return { ...spec, groups: [...groups.values()], nodes: [...nodes.values()].map(({ fields, methods, ...n }) => (fields ? { ...n, rows: [...fields.map((s) => whole(s)), ...methods.map((s, k) => whole(s, k, true))] } : n)) };
}

// --- mind maps, timelines, tasks --------------------------------------------------------------------------------

function mindmap(lines, head, c) {
    const top = [], stack = [];
    for (const l of lines) {
        const t = l.text.trim();
        if (/^::icon\(/.test(t) || /^:::/.test(t)) continue;
        const deep = l.text.replace(/\t/g, '    ').search(/\S/), own = /^[^[({)"]*(?=[[({)])/.exec(t), s = own && t.replace(/:::[\w-]+$/, ''), open = own ? own[0].length : 0;
        // `)text(` and `))text((` are clouds and bangs, which are ellipses here.
        const cloud = own && /^\)+(.*?)\(+$/.exec(s.slice(open)), b = cloud ? { shape: 'ellipse', label: words(cloud[1]) } : own ? bracket(s, open) : null, it = b ? { label: b.label, shape: b.shape, children: [] } : { label: words(t), children: [] };
        while (stack.length && stack[stack.length - 1].deep >= deep) stack.pop();
        if (!stack.length && top.length) c.fail(l, 'a mind map has one root');
        (stack.length ? stack[stack.length - 1].it.children : top).push(it);
        stack.push({ deep, it });
    }
    if (!top.length) throw new Error('diagram: the Mermaid mindmap has no root');
    return { type: 'mindmap', root: top[0] };
}

function timeline(lines) {
    const spec = { type: 'timeline', title: '', periods: [] };
    let section;
    for (const l of lines) {
        const t = l.text.trim();
        let m;
        if ((m = /^title\s+(.+)$/.exec(t))) { spec.title = words(m[1]); continue; }
        if ((m = /^section\s+(.+)$/.exec(t))) { section = words(m[1]); continue; }
        const [first, ...more] = t.split(/\s*:\s+|\s+:\s*/), last = spec.periods[spec.periods.length - 1], events = more.map(words).filter(Boolean);
        if (!first && last) last.events.push(...events);
        else if (/^:/.test(t) && last) last.events.push(words(t.slice(1)));
        else spec.periods.push({ label: words(first), section, events });
    }
    return spec;
}

/** A date in Mermaid's `dateFormat` as 2024-03-05T10:00. */
function dated(text, format) {
    if (/^x$/i.test(format)) return new Date(+text * (format === 'X' ? 1000 : 1));
    const keys = [], re = format.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/YYYY|YY|MMM|MM|M|DD|D|HH|H|mm|m|ss|s/g, (k) => { keys.push(k); return k === 'YYYY' ? '(\\d{4})' : k === 'MMM' ? '([A-Za-z]{3})' : '(\\d{1,2})'; }), m = new RegExp(`^${re}$`).exec(text);
    if (!m) return text;
    const v = { Y: 1970, M: 1, D: 1, H: 0, m: 0, s: 0 };
    keys.forEach((k, i) => { v[k[0]] = k === 'MMM' ? 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(m[i + 1].toLowerCase()) / 3 + 1 : k === 'YY' ? 2000 + +m[i + 1] : +m[i + 1]; });
    return new Date(Date.UTC(v.Y, v.M - 1, v.D, v.H, v.m, v.s));
}

function gantt(lines, head, c) {
    const spec = { type: 'gantt', title: '', tasks: [] };
    let format = 'YYYY-MM-DD', section;
    for (const l of lines) {
        const t = l.text.trim();
        let m;
        if ((m = /^title\s+(.+)$/.exec(t))) spec.title = words(m[1]);
        else if ((m = /^dateFormat\s+(.+)$/.exec(t))) format = m[1].trim();
        else if ((m = /^section\s+(.+)$/.exec(t))) section = words(m[1]);
        else if (/^(?:excludes|includes)\s/.test(t)) c.odd('Mermaid\'s excluded days are not left out: durations count every day.', 'Give an end date instead of a duration.');
        else if (/^(?:axisFormat|tickInterval|todayMarker|weekday|weekend|inclusiveEndDates|topAxis|displayMode|click)\b/.test(t)) { /* how the axis is written */ }
        else if ((m = /^(.+?)\s*:\s*(.*)$/.exec(t))) {
            const task = { label: words(m[1]), section }, parts = m[2].split(',').map((s) => s.trim());
            while (parts.length && /^(?:done|active|crit|milestone|vert)$/.test(parts[0])) { const k = parts.shift(); if (k === 'crit') task.critical = true; else if (k === 'done') task.done = true; else if (k === 'milestone' || k === 'vert') task.milestone = true; }
            if (parts.length > 2) task.id = parts.shift();
            // Two are a beginning and an end, but for `id, 3d` where the first is no time.
            const time = (s) => /^after\s/.test(s) || dated(s, format) !== s;
            if (parts.length === 2 && !time(parts[0])) task.id = parts.shift();
            const end = parts.pop(), start = parts.pop();
            if (start) { if (/^after\s/.test(start)) task.after = start.slice(6).trim().split(/\s+/); else task.start = dated(start, format); }
            if (end) { if (/^[\d.]+\s*(?:ms|s|m|h|d|w|M|y)$/.test(end)) task.duration = end; else if (/^after\s/.test(end)) task.after = end.slice(6).trim().split(/\s+/); else if (/^until\s/.test(end)) c.odd('Mermaid\'s `until` is not read; the task is a day long.', 'Give an end date.'); else task.end = dated(end, format); }
            if (task.milestone && task.duration) delete task.duration;
            spec.tasks.push(task);
        } else c.fail(l, 'not understood');
    }
    return spec;
}
