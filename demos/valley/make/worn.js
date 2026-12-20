// worn.js — the skins an animal of make/beast.js can wear in place of the body
// made for it: those of creatureworks' lib/skins.js, too large for git, which are on
// this machine once they have been fetched (hides.js). Each is bones and a mesh
// on them, made once, so it is worn only by a beast of the shape it was made
// in, of any size and any tint. All else about the beast (where one sits on it,
// how large it is, what it carries) is as for the body it stands in for.
import { frameOf, skinned } from "/lib/nature/beast.js";
import { HIND, HORSE, STAG } from "/app/make/kinds.js";

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** What a red deer's skin is told of besides its size: the hind's and the stag's are made on the same bones. */
const DEER = {
    levels: [[1, 4, 1], [0.35, 10, 1], [0.1, 28, 0.6], [0.025, Infinity, 0.3]],
    hangs: { pelvis: -1, loin: 'pelvis', chest: 'loin', neck0: 'chest', neck1: 'neck0', neck2: 'neck1', head: 'neck2', 'ear+': 'head', 'ear-': 'head', tail: 'pelvis' },
    bones: {
        pelvis: [0, 1, -0.425], loin: [0, 1, -0.083], chest: [0, 0.95, 0.28], neck0: [0, 1, 0.41], neck1: [0, 1.1461, 0.5376], neck2: [0, 1.2793, 0.6304], head: [0, 1.4017, 0.7064],
        'ear+': [0.042, 1.4517, 0.6914], 'ear-': [-0.042, 1.4517, 0.6914], tail: [0, 1.05, -0.65],
    },
    hind: [[0.1, 0.93, -0.47], [0.125, 0.69, -0.353], [0.105, 0.465, -0.605], [0.105, 0.1, -0.5645], [0.105, 0.012, -0.524]],
    fore: [[0.1, 0.9, 0.34], [0.112, 0.665, 0.265], [0.1, 0.385, 0.315], [0.1, 0.1, 0.3], [0.1, 0.012, 0.345]],
    tail: { tip: [0, 0.9, -0.69] },
};
/** How a deer holds its neck, and goes (lib/nature/deer.js's); `reach`, how far its neck stretches as it runs. */
const deerly = (reach) => ({ neck: { up: [0, 0, 0, 0], down: [1.75, 0.15, 0.05, -1.15], drop: [-0.09, 0.04] }, stride: 1, run: { back: 8, pump: 0.3, reach } });

/** A stag's antlers as flesh on the bone of his head: each side a beam swept back, out and up, its tines before it and a crown; `some` of their fineness. */
function antlers() {
    // (Told as if the beam left his head at [0.03, 0, 0], then set on it.)
    const LINES = [
        [0.023, 0.014, [0.03, 0, 0], [0.075, 0.08, -0.09], [0.22, 0.2, -0.28], [0.34, 0.33, -0.4], [0.36, 0.45, -0.41]],
        [0.015, 0.004, [0.04, 0.02, -0.01], [0.085, 0.05, 0.12], [0.13, 0.17, 0.2]], [0.014, 0.004, [0.1, 0.09, -0.1], [0.15, 0.13, 0.02], [0.21, 0.23, 0.09]], [0.014, 0.004, [0.27, 0.23, -0.32], [0.33, 0.3, -0.2], [0.4, 0.4, -0.12]],
        [0.012, 0.004, [0.355, 0.43, -0.41], [0.3, 0.51, -0.4], [0.24, 0.6, -0.4]], [0.012, 0.004, [0.36, 0.43, -0.41], [0.41, 0.51, -0.39], [0.46, 0.61, -0.42]], [0.012, 0.004, [0.36, 0.43, -0.41], [0.37, 0.5, -0.3], [0.36, 0.57, -0.25]],
    ];
    const ON = [0, 1.455, 0.738], parts = [];
    for (const side of [-1, 1]) for (const [ra, rb, ...line] of LINES) for (let i = 1; i < line.length; i++) {
        const n = line.length - 1, at = ([x, y, z]) => [side * x, ON[1] + y, ON[2] + z], r = (k) => ra + (rb - ra) * k / n;
        parts.push({ bone: 'head', a: at(line[i - 1]), b: at(line[i]), ra: r(i - 1), rb: r(i) });
    }
    return parts;
}
/** Their colour: dark where they leave his head, pale toward their ends, grooved all along. */
const hornAt = ([x, y, z]) => {
    const t = smooth(0.12, 0.62, Math.hypot(x, y - 1.455, z - 0.738)), groove = 0.85 + 0.15 * Math.sin(260 * x + 190 * z);
    return [0.06 + 0.3 * t, 0.038 + 0.23 * t, 0.02 + 0.14 * t].map((v) => v * groove).concat(0);
};

/**
 * By name: `file`, whose skin (creatureworks' lib/skins.js); `like`, the proportions
 * it was made in (kit.beast's); `high`, m its back is at the withers; `levels`,
 * [share of its triangles, out to how far it is drawn (m, for one 1 m high),
 * share of its locks]; `locks`, the long hair it has that its file has not,
 * where crest(z) is how high its skin's middle is there; `flesh`, what else it
 * has that its file has not (antlers), { parts, cell, melt, coat } as
 * lib/nature/beast.js's skinned() has them; `hair`, the coat's;
 * and what frameOf is told besides its bones.
 */
export const WORN = {
    horse: {
        file: 'horse_mid', like: HORSE, high: 1.6,
        levels: [[1, 4, 1], [0.35, 10, 1], [0.1, 28, 0.4], [0.025, Infinity, 0.15]],
        // (Its mane falls to its left from the crest of its neck, its tail's hair hangs from its dock to its hocks: as lib/nature/horse.js's.)
        locks: ({ locks, crest, of, some }) => {
            const BLACK = [0.011, 0.009, 0.008], z = (t) => 0.46 + 0.66 * t, ring = (q) => 2 * Math.PI * q, wide = 1 / Math.sqrt(some);
            locks({
                count: Math.round(260 * some), half: 0.014 * wide, droop: 0.4, seed: 3, color: () => BLACK,
                root: (t) => [0, crest(z(t)) + 0.022, z(t) - 0.02],
                way: (t, r) => [0.75 + 0.15 * r, -0.55 - 0.2 * r, -0.25],
                long: (t, r) => (0.15 + 0.12 * r) * (0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, 0.15 + t))),
                bone: (t) => of[z(t) < 0.63 ? 'neck0' : z(t) < 0.81 ? 'neck1' : z(t) < 0.99 ? 'neck2' : 'head'],
            });
            locks({
                count: Math.round(170 * some), half: 0.02 * wide, seed: 5, color: () => BLACK,
                root: (t, q) => [0.035 * Math.cos(ring(q)), 1.36 - 0.2 * t, -0.83 - 0.05 * t + 0.03 * Math.sin(ring(q))],
                across: (t, q) => [-Math.sin(ring(q)), 0, Math.cos(ring(q))],
                way: (t, r, q) => [0.1 * Math.cos(ring(q)), -1, -0.1 + 0.07 * Math.sin(ring(q))],
                long: (t, r) => 0.62 + 0.26 * r - 0.15 * t,
                bone: (t, [, y]) => of[y > 1.3 ? 'tail1' : y > 1.21 ? 'tail2' : 'tail3'],
            });
        },
        hair: { length: 0.009, shells: 12, density: 1300, maxDist: 9 },
        hangs: { pelvis: -1, loin: 'pelvis', chest: 'loin', neck0: 'chest', neck1: 'neck0', neck2: 'neck1', head: 'neck2', tail: 'pelvis', tail1: 'tail', tail2: 'tail1', tail3: 'tail2', 'ear+': 'head', 'ear-': 'head', jaw: 'head' },
        bones: {
            pelvis: [0, 1.409, -0.4], loin: [0, 1.388, -0.181], chest: [0, 1.362, 0.155], neck0: [0, 1.375, 0.537], neck1: [0, 1.6, 0.728], neck2: [0, 1.796, 0.888], head: [0, 1.94, 1.053],
            tail: [0, 1.409, -0.722], tail1: [0, 1.373, -0.8], tail2: [0, 1.295, -0.849], tail3: [0, 1.213, -0.869], 'ear+': [0.054, 2.007, 1.12], 'ear-': [-0.054, 2.007, 1.12], jaw: [0, 1.852, 1.13],
        },
        hind: [[0.139, 1.28, -0.526], [0.201, 0.986, -0.464], [0.147, 0.599, -0.774], [0.15, 0.191, -0.779], [0.15, 0.014, -0.68]],
        fore: [[0.155, 1.135, 0.71], [0.165, 1.001, 0.485], [0.137, 0.524, 0.531], [0.139, 0.206, 0.526], [0.139, 0.014, 0.62]],
        more: {
            neck: { up: [0, 0, 0, 0], down: [1.36, 0.25, 0.1, -0.95], drop: [-0.2, 0.1] }, stride: 1.35, swish: [-0.08, 0.4, 0],
            run: { back: 6, tail: [0.35, 0.05, 0], gyration: 0.7, reach: 1.8, nose: 0.45, pump: 0.3 },
        },
        tail: { tip: [0, 1.13, -0.89], stiffness: 60, damping: 6 },
    },
    hind: { ...DEER, file: 'hind', like: HIND, high: 1.12, hair: { length: 0.015, shells: 12, density: 900, maxDist: 9 }, more: deerly(2.2) },
    stag: {
        ...DEER, file: 'stag', like: STAG, high: 1.12, hair: { length: 0.05, shells: 16, density: 700, maxDist: 10 }, more: deerly(1),
        bones: { ...DEER.bones, jaw: [0, 1.3067, 0.7464] }, hangs: { ...DEER.hangs, jaw: 'head' },
        flesh: { parts: antlers(), cell: 0.0075, melt: 0.006, coat: hornAt },
    },
};

const SHAPE = ['long', 'leg', 'stout', 'neck', 'head', 'ears', 'tail', 'feet'], PLAIN = ['wings', 'horns', 'trunk', 'tusks', 'mane', 'spots', 'bands', 'scaled', 'spines'], LENGTHS = ['long', 'thick'];
const same = (a, b) => Math.abs(a - b) < 0.02 * Math.max(Math.abs(a), Math.abs(b), 0.05);
/** Whether `v` is `like` at `k` times the size. */
function alike(v, like, k, key) {
    if (typeof like === 'number') return typeof v === 'number' && same(v, LENGTHS.includes(key) ? k * like : like);
    if (like && typeof like === 'object') return !!v && typeof v === 'object' && [...new Set([...Object.keys(v), ...Object.keys(like)])].every((i) => alike(v[i], like[i], k, i));
    return v === like;
}

/**
 * How `b` (wantBeast's) can wear the skin made for `like` (wantBeast's, of
 * WORN's): 'own', 'dyed' where its coat is of another tint, or null where it
 * is of another shape, or has what the skin has not.
 */
export function wears(b, like) {
    const k = b.high / like.high;
    if (b.eyes || PLAIN.some((p) => (b[p] || like[p]) && !alike(b[p], like[p], k, p))) return null;
    if (!SHAPE.every((s) => alike(b[s], like[s], k, s)) || !alike(b.colors, like.colors, 1)) return null;
    return alike(b.tint, like.tint, 1) ? 'own' : 'dyed';
}

/** The skin `b` (wantBeast's) wears, { name, coat: 'own' or 'dyed', ...WORN's }, or null for the body made for it. */
export const wornBy = (b) => (b?.skin ? { name: b.skin.name, coat: b.skin.coat, ...WORN[b.skin.name] } : null);

/** The frame of `it` (wornBy's) as `b` wears it, as lib/nature/beast.js has one. */
export function wornFrame(it, b) {
    const k = b.high / it.high, by = (v) => v.map((x) => k * x), names = Object.keys(it.bones);
    return frameOf({
        ...it.more, stride: k * it.more.stride, neck: { ...it.more.neck, drop: by(it.more.neck.drop) },
        spine: names.map((n) => [n, by(it.bones[n]), it.hangs[n] === -1 ? -1 : names.indexOf(it.hangs[n])]),
        hind: it.hind.map(by), fore: it.fore.map(by), tail: { ...it.tail, tip: by(it.tail.tip) },
    });
}

const light = (r, g, b) => 0.3 * r + 0.6 * g + 0.1 * b;

/** Its colours with its coat `tint` in place of its own: what is black on it (its mane, its tail, its points) stays so. */
function dyed(colors, eye, tint) {
    const n = eye.length;
    let sum = 0, of = 0;
    for (let i = 0; i < n; i++) { const l = light(colors[4 * i], colors[4 * i + 1], colors[4 * i + 2]); if (!eye[i] && l > 0.03) { sum += l; of++; } }
    const mean = sum / Math.max(1, of);
    for (let i = 0; i < n; i++) {
        if (eye[i]) continue;
        const l = light(colors[4 * i], colors[4 * i + 1], colors[4 * i + 2]), t = smooth(0.012, 0.03, l), shade = Math.min(1.5, l / mean);
        for (let c = 0; c < 3; c++) colors[4 * i + c] += (Math.min(1, tint[c] * shade) - colors[4 * i + c]) * t;
    }
}

/** Where it is on the eye it belongs to, forward and up from its middle, -1 to 1: an eye's uv (beast.js's ball). */
function eyed(place, eye, uvs, colors) {
    for (const side of [-1, 1]) {
        const lo = [1e9, 1e9], hi = [-1e9, -1e9], mine = [];
        for (let i = 0; i < eye.length; i++) {
            if (!eye[i] || Math.sign(place[4 * i]) !== side) continue;
            mine.push(i);
            for (const [c, v] of [[0, place[4 * i + 2]], [1, place[4 * i + 1]]]) { lo[c] = Math.min(lo[c], v); hi[c] = Math.max(hi[c], v); }
        }
        for (const i of mine) {
            for (const [c, v] of [[0, place[4 * i + 2]], [1, place[4 * i + 1]]]) uvs[2 * i + c] = 2 * (v - lo[c]) / Math.max(1e-6, hi[c] - lo[c]) - 1;
            colors[4 * i + 3] = -1;
        }
    }
}

/**
 * The long hair of `it`, `some` (0 to 1) of it, in the skin's own metres: as
 * lib/nature/beast.js's skinned() makes it, which wants flesh to put it on (a
 * pea of it, inside its chest, is left out again).
 */
function hairOf(it, crest, some) {
    const frame = wornFrame(it, { high: it.high }), chest = frame.at[frame.of.chest];
    if (it.flesh) {
        // (Coarser, the farther off it is seen from.)
        const { mesh, skin } = skinned(frame, it.flesh.parts.map((p) => ({ ...p, bone: frame.of[p.bone] })), { cell: it.flesh.cell / Math.sqrt(some), melt: it.flesh.melt, coat: it.flesh.coat });
        return { P: mesh.positions, N: mesh.normals, C: mesh.colors, U: mesh.uvs, W: skin.boneWeights, B: skin.boneIndices, I: mesh.indices };
    }
    if (!it.locks) return { P: [], N: [], C: [], U: [], W: [], B: [], I: [] };
    const { mesh, skin } = skinned(frame, [{ bone: 'chest', a: chest, b: chest, ra: 0.03, rb: 0.03 }], { cell: 0.02, melt: 0.01, coat: () => [0, 0, 0, 0], more: ({ locks }) => it.locks({ locks, crest, of: frame.of, some }) });
    const { positions: P, normals: N, colors: C, uvs: U, indices: I } = mesh, W = skin.boneWeights, B = skin.boneIndices;
    // (Its flesh comes first, and is of no colour.)
    let from = 0;
    while (from < P.length / 3 && C[4 * from + 3] === 0) from++;
    return { P: P.slice(3 * from), N: N.slice(3 * from), C: C.slice(4 * from), U: U.slice(2 * from), W: W.slice(4 * from), B: B.slice(4 * from), I: I.filter((i) => i >= from).map((i) => i - from) };
}

const joined = (a, b, As = Float32Array) => { const all = new As(a.length + b.length); all.set(a); all.set(b, a.length); return all; };

/**
 * The body of `b` in the skin `it` (wornBy's), whose `lists` are unpackSkin's:
 * { hair, lods: [{ maxDist, boneCount, mesh, skin }] }, as builder.js has one made.
 */
export function wornBody(it, b, { about, lists }) {
    const k = b.high / it.high, n = lists.eye.length, frame = wornFrame(it, b), AT = frame.at;
    // (The file's bones may be in another order than the frame's.)
    const order = about.bones.map(([name]) => frame.of[name]);
    if (order.includes(undefined)) throw new Error(`the skin ${it.file} has a bone ${about.bones[order.indexOf(undefined)][0]} that is not known here`);
    const positions = new Float32Array(3 * n), normals = new Float32Array(3 * n), uvs = Float32Array.from(lists.uvs), colors = Float32Array.from(lists.colors);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { positions[3 * i + c] = k * lists.place[4 * i + c]; normals[3 * i + c] = lists.faces[4 * i + c]; }
    if (it.coat === 'dyed') dyed(colors, lists.eye, b.tint);
    eyed(lists.place, lists.eye, uvs, colors);
    const inverse = new Float32Array(16 * AT.length);
    for (const [i, at] of AT.entries()) { for (const d of [0, 5, 10, 15]) inverse[16 * i + d] = 1; for (const j of [0, 1, 2]) inverse[16 * i + 12 + j] = -at[j]; }
    const whole = new Mesh({ positions, normals, colors, uvs, indices: lists.triangles });
    // (A simpler mesh keeps some of its corners where they were, so each is found again, with its weights, by its place.)
    const cell = (P, i) => `${P[3 * i]},${P[3 * i + 1]},${P[3 * i + 2]}`, found = new Map();
    for (let i = 0; i < n; i++) found.set(cell(positions, i), i);
    // (The top of it along its middle, by the cm.)
    const tops = new Map(), cm = (z) => Math.round(100 * z);
    for (let i = 0; i < n; i++) if (Math.abs(lists.place[4 * i]) < 0.02) { const at = cm(lists.place[4 * i + 2]); tops.set(at, Math.max(tops.get(at) ?? 0, lists.place[4 * i + 1])); }
    const crest = (z) => Math.max(...[-1, 0, 1].map((d) => tops.get(cm(z) + d) ?? 0));
    const lods = it.levels.map(([share, far, some]) => {
        const m = share < 1 ? whole.clone().simplifyWithAttributes(share, 0.05, 0.2, 0.3) : whole, P = share < 1 ? m.positions : positions, count = P.length / 3;
        const boneWeights = new Float32Array(4 * count), boneIndices = new Uint32Array(4 * count);
        for (let i = 0; i < count; i++) {
            const from = share < 1 ? found.get(cell(P, i)) : i;
            for (let c = 0; c < 4; c++) { boneWeights[4 * i + c] = lists.weight[4 * from + c]; boneIndices[4 * i + c] = order[lists.bone[4 * from + c]]; }
        }
        const own = hairOf(it, crest, some);
        return {
            maxDist: far * Math.max(0.5, Math.min(2.5, b.high)), boneCount: AT.length,
            mesh: { positions: joined(P, own.P.map((v) => k * v)), normals: joined(m.normals, own.N), colors: joined(m.colors, own.C), uvs: joined(m.uvs, own.U), indices: joined(m.indices, own.I.map((i) => i + count), Uint32Array) },
            skin: { boneWeights: joined(boneWeights, own.W), boneIndices: joined(boneIndices, own.B, Uint32Array), inverseBindMatrices: Float32Array.from(inverse) },
        };
    });
    return { hair: { ...it.hair, length: k * it.hair.length }, lods };
}
