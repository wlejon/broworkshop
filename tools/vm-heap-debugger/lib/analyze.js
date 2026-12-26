// analyze.js — a .heapsnapshot (V8's format, which bro's DevTools server,
// Chrome and Node write) as flat arrays: the graph, what goes with each object
// when it goes, the nearest way to it, and what kind of thing it is. No page
// here: worker.js runs it, heap.js asks it questions.

const NONE = 0xffffffff;
// What an engine keeps an object's own things in: counted as part of the object.
const STORAGE = new Set(['storage', 'elements', 'properties', 'table', 'backing_store']);
const TEXT = new Set(['string', 'concatenated string', 'sliced string']);
const ENGINE = new Set(['hidden', 'code', 'object shape', 'synthetic']);

/** What a person would call an object of this type and name, and the kind it is counted with. */
export function kindOf(type, name) {
    if (TEXT.has(type)) return 'Text';
    if (type === 'closure') return `${name.replace(/^(closure|fn) /, '').replace(/^<(closure|fn)>$/, '') || '(unnamed)'}()`;
    const bare = name.replace(/ ?\[[\d.]+B?\]$/, '');
    if (type === 'hidden' && /^ClosureEnv/.test(name)) return '(variables of a function)';
    if (ENGINE.has(type)) return `(engine) ${bare}`;
    if (/^(ArrayBuf|ExtBuf|system \/ JSArrayBufferData)$/.test(bare)) return 'ArrayBuffer';
    if (/^\(object elements\)$|^(Num)?Elements$/.test(bare)) return '(engine) elements';
    const keys = /^([^{]*)\{(.*)\}$/.exec(bare);
    if (!keys) return bare || '(unnamed)';
    return keys[1] === 'Obj' || keys[1] === 'Object' || !keys[1] ? `{${keys[2].replace(/,(?! )/g, ', ')}}` : keys[1];
}

/** Every index of `list` grouped by `of(i)`, as { first, items }: those of g are items[first[g]] … items[first[g + 1] - 1]. */
function grouped(count, groups, of) {
    const first = new Uint32Array(groups + 1), items = new Uint32Array(count);
    for (let i = 0; i < count; i++) { const g = of(i); if (g !== NONE) first[g + 1]++; }
    for (let g = 0; g < groups; g++) first[g + 1] += first[g];
    const next = first.slice(0, groups);
    for (let i = 0; i < count; i++) { const g = of(i); if (g !== NONE) items[next[g]++] = i; }
    return { first, items };
}

/** Each node's immediate dominator, and all that can be reached in postorder (Cooper, Harvey and Kennedy). */
function dominators(n, first, to, from, into) {
    const order = [], number = new Uint32Array(n).fill(NONE), next = first.slice(0, n), seen = new Uint8Array(n), stack = [0];
    seen[0] = 1;
    while (stack.length) {
        const at = stack[stack.length - 1];
        if (next[at] === first[at + 1]) { number[at] = order.length; order.push(at); stack.pop(); continue; }
        const t = to[next[at]++];
        if (!seen[t]) { seen[t] = 1; stack.push(t); }
    }
    const idom = new Uint32Array(n).fill(NONE);
    idom[0] = 0;
    for (let changed = true; changed;) {
        changed = false;
        for (let i = order.length - 2; i >= 0; i--) {
            const at = order[i];
            let best = NONE;
            for (let e = into.first[at]; e < into.first[at + 1]; e++) {
                let p = from[into.items[e]];
                if (idom[p] === NONE) continue;
                if (best === NONE) { best = p; continue; }
                while (p !== best) {
                    while (number[p] < number[best]) p = idom[p];
                    while (number[best] < number[p]) best = idom[best];
                }
            }
            if (best !== idom[at]) { idom[at] = best; changed = true; }
        }
    }
    return { idom, order };
}

export function analyze(text) {
    const s = JSON.parse(text), meta = s.snapshot && s.snapshot.meta;
    if (!meta || !Array.isArray(s.nodes)) throw new Error('It is not a heap snapshot');
    const { node_fields: nf, edge_fields: ef } = meta, F = nf.length, G = ef.length;
    const [oType, oName, oId, oSize, oEdges] = ['type', 'name', 'id', 'self_size', 'edge_count'].map((f) => nf.indexOf(f));
    const [eType, eName, eTo] = ['type', 'name_or_index', 'to_node'].map((f) => ef.indexOf(f));
    const nodeTypes = meta.node_types[0], edgeTypes = meta.edge_types[0], { strings } = s;
    const weak = edgeTypes.indexOf('weak'), inner = edgeTypes.indexOf('internal'), n = s.nodes.length / F;

    // The graph, weak references left out: they keep nothing.
    const type = new Uint8Array(n), name = new Uint32Array(n), id = new Float64Array(n), size = new Float64Array(n);
    let count = 0;
    for (let i = 0, e = 0; i < n; i++) for (const end = e + s.nodes[i * F + oEdges]; e < end; e++) if (s.edges[e * G + eType] !== weak) count++;
    const first = new Uint32Array(n + 1), to = new Uint32Array(count), from = new Uint32Array(count), viaType = new Uint8Array(count), via = new Uint32Array(count);
    for (let i = 0, e = 0, k = 0; i < n; i++) {
        const at = i * F;
        type[i] = s.nodes[at + oType]; name[i] = s.nodes[at + oName]; id[i] = s.nodes[at + oId]; size[i] = s.nodes[at + oSize];
        for (const end = e + s.nodes[at + oEdges]; e < end; e++) {
            const t = s.edges[e * G + eType], dst = s.edges[e * G + eTo] / F;
            if (t === weak) continue;
            from[k] = i; to[k] = dst; viaType[k] = t; via[k] = s.edges[e * G + eName]; k++;
        }
        first[i + 1] = k;
    }

    // Storage belongs to the one object that has it.
    const holder = new Uint32Array(n).fill(NONE), shared = new Uint8Array(n), store = strings.map((x) => STORAGE.has(x));
    for (let e = 0; e < count; e++) {
        if (viaType[e] !== inner || !store[via[e]]) continue;
        const t = to[e];
        if (holder[t] === NONE) holder[t] = from[e]; else if (holder[t] !== from[e]) shared[t] = 1;
    }
    const owner = new Uint32Array(n);
    for (let i = 0; i < n; i++) { let at = i, steps = 0; while (holder[at] !== NONE && !shared[at] && steps++ < 8) at = holder[at]; owner[i] = at; }

    const into = grouped(count, n, (e) => to[e]);
    const { idom, order } = dominators(n, first, to, from, into);
    const holds = new Float64Array(n);
    for (const at of order) { holds[at] += size[at]; if (at) holds[idom[at]] += holds[at]; }
    // The tree without the storage in it.
    const above = new Uint32Array(n).fill(NONE);
    for (const at of order) if (at && owner[at] === at) above[at] = owner[idom[at]];

    // The nearest way to each. From bro's roots in turn: an app's own globals before what the engine or the stack also holds.
    const parent = new Uint32Array(n).fill(NONE), parentEdge = new Uint32Array(n).fill(NONE), seen = new Uint8Array(n);
    const queue = [], ofBro = first[1] === 1 && strings[name[to[0]]] === 'GC Root', begin = ofBro ? to[0] : 0;
    const reach = (at) => { for (let e = first[at]; e < first[at + 1]; e++) { const t = to[e]; if (!seen[t]) { seen[t] = 1; parent[t] = at; parentEdge[t] = e; queue.push(t); } } };
    seen[0] = seen[begin] = 1;
    reach(begin);
    if (ofBro) { const roots = queue.splice(0); for (const r of roots) { let i = queue.length; reach(r); for (; i < queue.length; i++) reach(queue[i]); } } else for (let i = 0; i < queue.length; i++) reach(queue[i]);

    // Kinds: how many, how big with their storage, and what would go with all of them.
    const kinds = [], places = new Map(), kind = new Uint32Array(n).fill(NONE), nameKind = new Map();
    const roots = new Uint8Array(n);
    roots[0] = roots[begin] = 1;
    if (ofBro) for (let e = first[begin]; e < first[begin + 1]; e++) roots[to[e]] = 1;
    for (const at of order) {
        if (owner[at] !== at || roots[at]) continue;
        const key = name[at] * 32 + type[at];
        let k = nameKind.get(key);
        if (k === undefined) {
            const called = kindOf(nodeTypes[type[at]], strings[name[at]]);
            if (!places.has(called)) { places.set(called, kinds.length); kinds.push({ name: called, count: 0, size: 0, holds: 0 }); }
            nameKind.set(key, k = places.get(called));
        }
        kind[at] = k;
        kinds[k].count++;
    }
    let total = 0;
    for (const at of order) { total += size[at]; const k = kind[owner[at]]; if (k !== NONE) kinds[k].size += size[at]; }
    const under = grouped(n, n, (i) => (i && idom[i] !== NONE ? idom[i] : NONE)), open = new Uint32Array(kinds.length), walk = [0], step = under.first.slice(0, n);
    const enter = (at) => { const k = kind[at]; if (k !== NONE && open[k]++ === 0) kinds[k].holds += holds[at]; };
    enter(0);
    while (walk.length) {
        const at = walk[walk.length - 1];
        if (step[at] < under.first[at + 1]) { const t = under.items[step[at]++]; enter(t); walk.push(t); } else { if (kind[at] !== NONE) open[kind[at]]--; walk.pop(); }
    }
    return { count: order.length, total, nodeTypes, edgeTypes, strings, kinds, type, name, id, size, first, to, viaType, via, owner, holds, above, parent, parentEdge, kind, roots };
}
