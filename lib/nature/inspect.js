// inspect.js — what is wrong with a beast's flesh, found rather than looked
// for: holes through it (its genus, and the bones they go between), pieces of
// it apart from the rest, edges that are not a closed skin, and its girth
// along each bone, for an agent to read or draw.

/** The name of each bone of `frame` (beast.js frameOf), by index. */
const namesOf = (frame) => { const n = []; for (const [name, i] of Object.entries(frame.of)) n[i] = name; return n; };

/** A union-find over n things. */
function sets(n) {
    const up = Int32Array.from({ length: n }, (_, i) => i);
    const find = (a) => { while (up[a] !== a) { up[a] = up[up[a]]; a = up[a]; } return a; };
    return { find, join: (a, b) => { a = find(a); b = find(b); if (a !== b) up[a] = b; } };
}

/** Its vertices welded where they lie together (within 1e-5 m): each vertex's welded index, and how many. */
function weld(positions) {
    const at = new Map(), id = new Int32Array(positions.length / 3);
    for (let i = 0; i < id.length; i++) {
        const k = `${Math.round(positions[3 * i] * 1e5)},${Math.round(positions[3 * i + 1] * 1e5)},${Math.round(positions[3 * i + 2] * 1e5)}`;
        if (!at.has(k)) at.set(k, at.size);
        id[i] = at.get(k);
    }
    return { id, count: at.size };
}

/**
 * Of the triangles `tris` (each [a, b, c], welded), in pieces as they join:
 * each piece's vertices, edges, faces, boundary loops, edges shared by more
 * than two faces, Euler characteristic and genus ((2 - χ - loops) / 2: a
 * closed skin with no hole 0, a ring 1), and where its middle is.
 */
function pieces(tris, positions, welded) {
    const n = welded.count, s = sets(n);
    for (const [a, b, c] of tris) { s.join(a, b); s.join(b, c); }
    const by = new Map();
    for (const t of tris) { const k = s.find(t[0]); if (!by.has(k)) by.set(k, []); by.get(k).push(t); }
    const out = [];
    for (const group of by.values()) {
        const edges = new Map(), verts = new Set(), mid = [0, 0, 0];
        for (const t of group) for (let j = 0; j < 3; j++) {
            const a = t[j], b = t[(j + 1) % 3], k = a < b ? `${a},${b}` : `${b},${a}`;
            edges.set(k, (edges.get(k) ?? 0) + 1);
            verts.add(a);
        }
        // (Where it is: the mean of the vertices that were first welded to each.)
        for (const v of verts) for (let k = 0; k < 3; k++) mid[k] += positions[3 * welded.first[v] + k] / verts.size;
        let open = 0, over = 0;
        const loops = sets(n), rim = new Set(), pinched = [];
        for (const [k, c] of edges) {
            if (c === 1) { open++; const [a, b] = k.split(',').map(Number); loops.join(a, b); rim.add(a); rim.add(b); }
            else if (c > 2) { over++; const [a] = k.split(',').map(Number), f = welded.first[a]; pinched.push([0, 1, 2].map((j) => +positions[3 * f + j].toFixed(3))); }
        }
        const roots = new Set([...rim].map((v) => loops.find(v)));
        const chi = verts.size - edges.size + group.length, genus = (2 - chi - roots.size) / 2;
        // (`pinched`: where an edge is shared by more than two faces, two parts
        // touching within a cell of each other.)
        out.push({ vertices: verts.size, edges: edges.size, faces: group.length, loops: roots.size, open, over, pinched, chi, genus, at: mid });
    }
    return out.sort((a, b) => b.faces - a.faces);
}

/**
 * How far `at` is outside its skin (m; less than 0 within it), of the flesh
 * bro.creature.flesh made (`made`: its positions and normals): an eye set too
 * deep, or standing clear of the face (measure it against the flesh made
 * without its sockets carved). null when no skin is within `near`.
 */
export function depth(made, at, near = 0.06) {
    // (By its skin's vertices within `near` of it, each across its normal from it.)
    const p = made.positions, n = made.normals;
    let best = Infinity, sign = 1;
    for (let i = 0; i < p.length / 3; i++) {
        const d = [at[0] - p[3 * i], at[1] - p[3 * i + 1], at[2] - p[3 * i + 2]], l = Math.hypot(...d);
        if (l < best && l < near) { best = l; sign = Math.sign(d[0] * n[3 * i] + d[1] * n[3 * i + 1] + d[2] * n[3 * i + 2]) || 1; }
    }
    return best === Infinity ? null : sign * best;
}

/**
 * Its flesh's shape as a skin: `made` is what bro.creature.flesh gave
 * ({ positions, indices, bones, weights }), `frame` its beast.js frame.
 * Gives { pieces (the whole, piece by piece), holes: [{ bones, genus, at }] }:
 * each hole found within the flesh about one bone, or about a bone and the
 * one it hangs from (where a hole between two parts lies across a joint).
 */
export function topology(made, frame) {
    const positions = made.positions, welded = weld(positions);
    welded.first = new Int32Array(welded.count).fill(-1);
    for (let i = 0; i < welded.id.length; i++) if (welded.first[welded.id[i]] < 0) welded.first[welded.id[i]] = i;
    const ix = made.indices, tris = [];
    for (let i = 0; i < ix.length; i += 3) tris.push([welded.id[ix[i]], welded.id[ix[i + 1]], welded.id[ix[i + 2]]]);
    const whole = pieces(tris, positions, welded);
    // Each vertex's bone, the one weighing on it most.
    const main = new Int32Array(welded.count).fill(-1), most = new Float32Array(welded.count);
    for (let i = 0; i < welded.id.length; i++) for (let k = 0; k < 4; k++) {
        const w = made.weights[4 * i + k], v = welded.id[i];
        if (w > most[v]) { most[v] = w; main[v] = made.bones[4 * i + k]; }
    }
    const names = namesOf(frame), parent = frame.bones.map((b) => (typeof b[2] === 'number' ? b[2] : frame.of[b[2]] ?? -1));
    const holes = [], seen = new Set();
    const look = (group) => {
        const key = [...group].sort().join('+');
        if (seen.has(key)) return;
        seen.add(key);
        const mine = tris.filter((t) => t.every((v) => group.has(main[v])));
        for (const p of pieces(mine, positions, welded)) if (p.genus >= 1) holes.push({ bones: [...group].map((b) => names[b] ?? b), genus: p.genus, at: p.at.map((v) => +v.toFixed(3)) });
    };
    for (let b = 0; b < names.length; b++) {
        look(new Set([b]));
        if (parent[b] >= 0) look(new Set([b, parent[b]]));
    }
    // (A hole about one bone shows again about it and its parent: keep the narrower.)
    const narrow = holes.filter((h) => !holes.some((o) => o !== h && o.bones.length < h.bones.length && o.bones.every((b) => h.bones.includes(b)) && Math.hypot(...o.at.map((v, k) => v - h.at[k])) < 0.15));
    return { pieces: whole, holes: narrow };
}
