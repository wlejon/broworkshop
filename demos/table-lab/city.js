// city.js — the city, built once into bro.table tables.
//
//   nodes     intersections: id, x, y, district
//   edges     directed road segments, sorted by src so an edge's id is its
//             CSR slot: id, src, dst, len, lanes, limit (m/s), cap (vehicles),
//             cls, district, bridge, closed, plus the live load / ratio the
//             simulation writes back
//   vehicles  65,536 rows (16 chunks of bro.table.CHUNK_ROWS): id, kind, edge,
//             t (0..1 along the edge), x, y, speed, tx, ty (current trip's
//             destination), trips, delay (seconds spent crawling)
//
// The street grid is jittered, a river splits it north from south, and only
// eight bridges (the north-south arterials) cross. Each vehicle drives toward a destination in one of six
// districts and picks a new one on arrival, so about half of all trips must
// cross the river: the bridges are where the city jams.
//
// The network is cleaned with the table's own graph: connectedComponents()
// over the edge table, keeping the largest component, so every vehicle can
// reach every destination.

export const W = 4490, H = 2830;              // metres
const GX = 64, GY = 40, SP = 70, M0 = 40;
export const N_VEHICLES = 65536;

export const DISTRICTS = [
    { name: 'Old Town',  x: 0.24, y: 0.28, pull: 1.3 },
    { name: 'Uptown',    x: 0.55, y: 0.17, pull: 1.0 },
    { name: 'Tech Park', x: 0.84, y: 0.30, pull: 1.2 },
    { name: 'Harbor',    x: 0.14, y: 0.80, pull: 0.9 },
    { name: 'Riverside', x: 0.50, y: 0.70, pull: 1.1 },
    { name: 'Market',    x: 0.82, y: 0.80, pull: 1.0 },
];
for (const d of DISTRICTS) { d.x *= W; d.y *= H; }

export const KINDS = [
    { name: 'car',   share: 0.70, factor: 1.00, color: '#5fd3ff' },
    { name: 'taxi',  share: 0.12, factor: 1.06, color: '#ffd84d' },
    { name: 'bus',   share: 0.08, factor: 0.72, color: '#7dff9a' },
    { name: 'truck', share: 0.10, factor: 0.82, color: '#ff9f5a' },
];

const BRIDGE_COLS = [4, 12, 20, 28, 36, 44, 52, 60];     // the north-south arterials
const STREET_LIMIT = 11.1, ARTERIAL_LIMIT = 16.7;     // 40 / 60 km/h

/** The river's centreline at x (also evaluated per pixel by the map kernel). */
export function riverY(x) {
    return H * 0.52 + 230 * Math.sin(x / 700) + 80 * Math.sin(x / 230 + 1);
}

function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function nearestDistrict(x, y) {
    let best = 0, bd = Infinity;
    DISTRICTS.forEach((d, i) => {
        const dd = ((x - d.x) ** 2 + (y - d.y) ** 2) / (d.pull * d.pull);
        if (dd < bd) { bd = dd; best = i; }
    });
    return best;
}

/** Build the city's tables. Deterministic for a seed. */
export function buildCity(seed = 7) {
    const q = bro.table;
    const rand = rng(seed);

    // ── intersections and undirected links on a jittered grid ────────────
    const gx = [], gy = [];
    for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
        gx.push(M0 + i * SP + (rand() - 0.5) * 12);
        gy.push(M0 + j * SP + (rand() - 0.5) * 12);
    }
    const gid = (i, j) => j * GX + i;
    const north = (k) => gy[k] < riverY(gx[k]);
    const links = [];        // [a, b, arterial, bridge]
    for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
        const a = gid(i, j);
        if (i + 1 < GX) {
            const b = gid(i + 1, j), art = j % 8 === 4;
            if (north(a) === north(b) && (art || rand() > 0.1)) links.push([a, b, art, false]);
        }
        if (j + 1 < GY) {
            const b = gid(i, j + 1), art = i % 8 === 4;
            const crosses = north(a) !== north(b);
            if (crosses && BRIDGE_COLS.indexOf(i) < 0) continue;
            if (crosses || art || rand() > 0.1) links.push([a, b, art, crosses]);
        }
    }

    // ── keep the largest connected component (the table's own graph) ─────
    const und = q.create({ src: 'i32', dst: 'i32' });
    und.insertMany({ src: Int32Array.from(links, (l) => l[0]), dst: Int32Array.from(links, (l) => l[1]) });
    const cc = q.createGraph(und, { srcCol: 'src', dstCol: 'dst', directed: false })
        .connectedComponents({ weak: true }).query()
        .orderBy('component_size', 'desc').toArray();
    const keepComp = cc[0].component_id;
    const keep = new Set(cc.filter((r) => r.component_id === keepComp).map((r) => r.node_id));

    // Renumber the kept intersections densely.
    const remap = new Int32Array(GX * GY).fill(-1);
    const nodeX = [], nodeY = [], nodeD = [];
    for (let k = 0; k < GX * GY; k++) {
        if (!keep.has(k)) continue;
        remap[k] = nodeX.length;
        nodeX.push(gx[k]); nodeY.push(gy[k]); nodeD.push(nearestDistrict(gx[k], gy[k]));
    }
    const nNodes = nodeX.length;

    // ── directed edges, grouped by src: an edge's id is its CSR slot ───────
    const out = Array.from({ length: nNodes }, () => []);
    for (const [a0, b0, art, bridge] of links) {
        const a = remap[a0], b = remap[b0];
        if (a < 0 || b < 0) continue;
        out[a].push([b, art, bridge]);
        out[b].push([a, art, bridge]);
    }
    const rowStart = new Int32Array(nNodes + 1);
    const E = out.reduce((s, l) => s + l.length, 0);
    const e = {
        id: new Int32Array(E), src: new Int32Array(E), dst: new Int32Array(E),
        len: new Float32Array(E), lanes: new Int32Array(E), limit: new Float32Array(E), cap: new Float32Array(E),
        bridge: new Uint8Array(E), cls: [], district: [],
    };
    let k = 0;
    for (let a = 0; a < nNodes; a++) {
        rowStart[a] = k;
        for (const [b, art, bridge] of out[a]) {
            const len = Math.hypot(nodeX[b] - nodeX[a], nodeY[b] - nodeY[a]);
            const lanes = art ? 2 : 1;
            e.id[k] = k; e.src[k] = a; e.dst[k] = b; e.len[k] = len; e.lanes[k] = lanes;
            e.limit[k] = art ? ARTERIAL_LIMIT : STREET_LIMIT;
            e.cap[k] = Math.max(2, len * lanes / 4);            // free-flowing below one vehicle per 4 m of lane
            e.bridge[k] = bridge ? 1 : 0;
            e.cls.push(bridge ? 'bridge' : art ? 'arterial' : 'street');
            e.district.push(DISTRICTS[nodeD[a]].name);
            k++;
        }
    }
    rowStart[nNodes] = E;

    const nodes = q.create({ id: 'i32', x: 'f32', y: 'f32', district: 'dict' });
    for (let n = 0; n < nNodes; n++) nodes.insert({ id: n, x: nodeX[n], y: nodeY[n], district: DISTRICTS[nodeD[n]].name });

    const edges = q.create({
        id: 'i32', src: 'i32', dst: 'i32', len: 'f32', lanes: 'i32', limit: 'f32', cap: 'f32',
        cls: 'dict', district: 'dict', bridge: 'bool', closed: 'bool', load: 'i32', ratio: 'f32',
        cost: 'f32', mx: 'f32', my: 'f32',
    });
    edges.insertMany({
        id: e.id, src: e.src, dst: e.dst, len: e.len, lanes: e.lanes, limit: e.limit, cap: e.cap,
        bridge: e.bridge, closed: new Uint8Array(E), load: new Int32Array(E), ratio: new Float32Array(E),
        cost: Float32Array.from(e.len, (l, i) => l / e.limit[i]),
        mx: Float32Array.from(e.src, (a, i) => (nodeX[a] + nodeX[e.dst[i]]) / 2),
        my: Float32Array.from(e.src, (a, i) => (nodeY[a] + nodeY[e.dst[i]]) / 2),
        cls: e.cls, district: e.district,
    });
    edges.createIndex('id');
    edges.createSpatialIndex('mid', ['mx', 'my'], 64);
    nodes.createSpatialIndex('pos', ['x', 'y'], 64);

    // ── vehicles ───────────────────────────────────────────────────────────
    const N = N_VEHICLES;
    const v = {
        id: new Int32Array(N), edge: new Int32Array(N), t: new Float32Array(N),
        x: new Float32Array(N), y: new Float32Array(N), speed: new Float32Array(N),
        tx: new Float32Array(N), ty: new Float32Array(N), trips: new Int32Array(N), delay: new Float32Array(N),
    };
    const kindIdx = new Int32Array(N);
    const cum = []; KINDS.reduce((s, kd) => (cum.push(s + kd.share), s + kd.share), 0);
    const totalLen = e.len.reduce((s, l) => s + l, 0);
    const cumLen = new Float32Array(E); let acc = 0;
    for (let i = 0; i < E; i++) { acc += e.len[i]; cumLen[i] = acc; }
    for (let i = 0; i < N; i++) {
        const r = rand();
        kindIdx[i] = cum.findIndex((c) => r < c);
        if (kindIdx[i] < 0) kindIdx[i] = 0;
        // an edge, by length, and a point along it
        const target = rand() * totalLen;
        let lo = 0, hi = E - 1;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (cumLen[mid] < target) lo = mid + 1; else hi = mid; }
        const ed = lo, t = rand();
        v.id[i] = i; v.edge[i] = ed; v.t[i] = t;
        v.x[i] = nodeX[e.src[ed]] + (nodeX[e.dst[ed]] - nodeX[e.src[ed]]) * t;
        v.y[i] = nodeY[e.src[ed]] + (nodeY[e.dst[ed]] - nodeY[e.src[ed]]) * t;
        v.speed[i] = 0;
        const d = DISTRICTS[Math.floor(rand() * DISTRICTS.length)];
        v.tx[i] = d.x + (rand() - 0.5) * 700; v.ty[i] = d.y + (rand() - 0.5) * 500;
    }
    const vehicles = q.create({
        id: 'i32', kind: 'dict', edge: 'i32', t: 'f32', x: 'f32', y: 'f32', speed: 'f32',
        tx: 'f32', ty: 'f32', trips: 'i32', delay: 'f32',
    });
    vehicles.insertMany(Object.assign(v, { kind: Array.from(kindIdx, (ki) => KINDS[ki].name) }));
    vehicles.createIndex('id');
    vehicles.createRangeIndex('delay');
    vehicles.createSpatialIndex('pos', ['x', 'y'], 64);

    return {
        nodes, edges, vehicles,
        gpu: { nodeX: Float32Array.from(nodeX), nodeY: Float32Array.from(nodeY), rowStart, kindIdx, ...e, E, nNodes },
    };
}
