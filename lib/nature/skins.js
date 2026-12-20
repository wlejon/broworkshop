// skins.js — the creatures' skins: each a body's mesh with what carries it on
// its bones (weights, flesh, coat colours), too large for git. Each is a
// folder `creatures/<name>-<edition>` that bro.models installs from the
// wlejon/bro-assets dataset into the per-user models directory, where every
// app finds it. Nothing is fetched unasked: see missingSkins and fetchSkins.
//
// A folder holds skin.json (what the skin is, and how its numbers are kept)
// and skin.bin.gz (the numbers). A number is kept in 8 or 16 bits between the
// least and the most of its column, as its difference from the one before,
// low bytes apart from high. Who is next to whom is not kept: it is had again
// from the triangles, exactly.
// Main realm only, as bro.models is; packSkin and unpackSkin run anywhere.

/**
 * Every skin there is, and its edition. An installed folder is never looked
 * for again, so a skin made anew takes the next number.
 */
export const SKINS = {
    bloom: 2, breaker: 2, coil: 2, croon: 1, dragon: 2, drifter: 2, elephant: 2, fawn: 1, giant: 2, glider: 2,
    hind: 2, horse: 2, horse_mid: 2, horse_far: 2, hunter: 2, lume: 2, mouse: 2, pendle: 1, reef: 2, scold: 2,
    shag: 2, shear: 1, shoal: 1, sprite: 2, stag: 2, stilt: 1, stiltling: 1, tor: 1, twain: 2, warden: 1,
};

/** The folder of skin `name`, below a models directory. */
export function skinFolder(name) {
    if (!Object.hasOwn(SKINS, name)) throw new Error(`there is no skin "${name}" (there are: ${Object.keys(SKINS).join(', ')})`);
    return `creatures/${name}-${SKINS[name]}`;
}

/** Skins named but not on this machine. */
export class MissingSkins extends Error {
    constructor(names) {
        super(`the skins ${names.join(', ')} are not on this machine (bro.models.dirs: ${bro.models.dirs.join(', ')})`);
        this.name = 'MissingSkins';
        this.names = names;
    }
}

/** Of `names`, those not installed. */
export const missingSkins = (names) => names.filter((name) => !bro.models.find(skinFolder(name)));

/**
 * Install `names`, one after another; onProgress gets { skins, of, name, done,
 * total } (the skin under way, its bytes). Rejects as bro.models.fetch does
 * (code 'network', 'permission', ...: the app needs `net`).
 */
export async function fetchSkins(names, { onProgress, signal } = {}) {
    const ids = missingSkins(names);
    for (let i = 0; i < ids.length; i++) {
        await bro.models.fetch(skinFolder(ids[i]), {
            signal,
            onProgress: ({ done, total }) => onProgress?.({ skins: i, of: ids.length, name: ids[i], done, total }),
        });
    }
}

/**
 * Skin `name`, ready to be used: { about (its bones, chains, coat, ...),
 * lists (its typed arrays by name: place, faces, weight, ...) }. Throws
 * MissingSkins if it is not installed.
 */
export async function loadSkin(name) {
    const dir = bro.models.find(skinFolder(name));
    if (!dir) throw new MissingSkins([name]);
    return readSkin(dir.replace(/\\/g, '/'));
}

/** The skin in the folder `dir`, wherever that is. */
export async function readSkin(dir) {
    const fs = require('fs');
    return unpackSkin(JSON.parse(fs.readFileSync(`${dir}/skin.json`, 'utf8')), fs.readFileSync(`${dir}/skin.bin.gz`));
}

// How each list of 4 (uvs: 2) numbers to a vertex is kept: how many of them
// are used, in how many bytes each, and whether as its root (dark colours
// want the finer steps). Weights need the 16 bits: an error in one is
// multiplied by how far the vertex is from the bone. So do colours, whose
// fourth is how long the hair is: in 8 a long coat's tips fall elsewhere.
const KEPT = {
    place: [4, 4, 2], faces: [4, 3, 2], weight: [4, 4, 2], along: [4, 4, 2], form: [4, 4, 2],
    low: [4, 4, 2], high: [4, 4, 2], share: [4, 4, 1], colors: [4, 4, 2, true], uvs: [2, 2, 2],
};

/** Puts `q`'s whole numbers (below 256 ** bytes) into `out` from `at`, as steps, in planes of bytes; returns where it ended. */
function putPlanes(q, bytes, out, at) {
    const n = q.length, all = 256 ** bytes, half = all / 2;
    for (let i = 0, was = 0; i < n; i++) {
        let d = q[i] - was;
        was = q[i];
        if (d >= half) d -= all; else if (d < -half) d += all;
        let z = d >= 0 ? 2 * d : -2 * d - 1;
        for (let b = 0; b < bytes; b++) { out[at + b * n + i] = z & 255; z >>>= 8; }
    }
    return at + bytes * n;
}

// What is read goes a stretch at a time, each a call: a function is made fast
// between one call of it and the next, never in the middle of one, and the
// first skin an app reads would otherwise go slowly all the way through.
const STRETCH = 3072;
const inStretches = (n, work) => { for (let i = 0; i < n; i += STRETCH) work(i, Math.min(n, i + STRETCH)); };

/** The inverse: `n` whole numbers out of `from`, at `at`, into `q`. */
function takePlanes(from, at, n, bytes, q) {
    const mask = bytes === 1 ? 0xff : bytes === 2 ? 0xffff : 0xffffff;
    let was = 0;
    inStretches(n, (i, to) => { was = takeSteps(from, at, n, bytes, q, mask, was, i, to); });
    return at + bytes * n;
}

function takeSteps(from, at, n, bytes, q, mask, was, i, to) {
    const b1 = at + n, b2 = at + 2 * n;
    for (; i < to; i++) {
        let z = from[at + i];
        if (bytes > 1) z |= from[b1 + i] << 8;
        if (bytes > 2) z |= from[b2 + i] << 16;
        was = (was + ((z >>> 1) ^ -(z & 1))) & mask;
        q[i] = was;
    }
    return was;
}

/** One column of a list, out of its whole numbers. */
function spread(q, out, wide, c, lo, span, top, root, i, to) {
    for (; i < to; i++) {
        const v = lo + span * (q[i] / top);
        out[wide * i + c] = root ? v * v : v;
    }
}

/** One column of whole numbers, as they are. */
function copy(q, out, wide, c, i, to) { for (; i < to; i++) out[wide * i + c] = q[i]; }

/** A triangle's second or third corner, out of how far it is from its first. */
function corner(q, T, c, i, to) { for (; i < to; i++) T[3 * i + c] = T[3 * i] + q[i] - (1 << 23); }

function counted(triangles, start, i, to) { for (; i < to; i++) start[triangles[i] + 1]++; }
function summed(start, i, to) { for (; i < to; i++) start[i + 1] += start[i]; }
function paired(triangles, next, pairs, i, to) {
    for (; i < to; i++) {
        const a = triangles[3 * i], b = triangles[3 * i + 1], c = triangles[3 * i + 2];
        let e = 2 * next[a]++; pairs[e] = b; pairs[e + 1] = c;
        e = 2 * next[b]++; pairs[e] = c; pairs[e + 1] = a;
        e = 2 * next[c]++; pairs[e] = a; pairs[e + 1] = b;
    }
}

/** For each vertex, the other two corners of each triangle it is in: { start, pairs }. */
function neighbours(triangles, n) {
    const start = new Uint32Array(n + 1), pairs = new Uint32Array(2 * triangles.length);
    inStretches(triangles.length, (i, to) => counted(triangles, start, i, to));
    inStretches(n, (i, to) => summed(start, i, to));
    const next = new Uint32Array(start);
    inStretches(triangles.length / 3, (i, to) => paired(triangles, next, pairs, i, to));
    return { start, pairs };
}

async function through(stream, bytes) {
    const writer = stream.writable.getWriter(), reader = stream.readable.getReader(), parts = [];
    const written = writer.write(bytes).then(() => writer.close());
    written.catch(() => {});   // (the reader tells of it too)
    let size = 0;
    for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        parts.push(value);
        size += value.length;
    }
    await written;
    const all = new Uint8Array(size);
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    return all;
}

/** { json (skin.json's object), gz (skin.bin.gz's bytes) } of a skin as loadSkin gives it. */
export async function packSkin(about, lists) {
    const n = about.count, T = lists.triangles, corners = T.length / 3, columns = {};
    const near = neighbours(T, n);
    for (const k of ['start', 'pairs']) {
        if (near[k].length !== lists[k].length || near[k].some((v, i) => v !== lists[k][i])) throw new Error(`its ${k} are not those of its triangles`);
    }
    if (n >= 1 << 23) throw new Error('too many vertices to keep');
    let size = 5 * n + 9 * corners;
    for (const [, used, bytes] of Object.values(KEPT)) size += used * bytes * n;
    const out = new Uint8Array(size), q = new Uint32Array(n);
    let at = 0;
    for (const [k, [wide, used, bytes, root]] of Object.entries(KEPT)) {
        const A = lists[k], top = 256 ** bytes - 1;
        if (A.length !== wide * n) throw new Error(`${k} has ${A.length} numbers, not ${wide} to a vertex`);
        columns[k] = [];
        for (let c = 0; c < used; c++) {
            let lo = Infinity, hi = -Infinity;
            const as = root ? (v) => Math.sqrt(Math.max(0, v)) : (v) => v;
            for (let i = 0; i < n; i++) { const v = as(A[wide * i + c]); if (!Number.isFinite(v)) throw new Error(`${k} is not a number at ${i}`); if (v < lo) lo = v; if (v > hi) hi = v; }
            const span = hi - lo;
            for (let i = 0; i < n; i++) q[i] = span ? Math.round((as(A[wide * i + c]) - lo) / span * top) : 0;
            at = putPlanes(q, bytes, out, at);
            columns[k].push([lo, span]);
        }
    }
    for (let c = 0; c < 4; c++) { for (let i = 0; i < n; i++) { q[i] = lists.bone[4 * i + c]; if (q[i] > 255) throw new Error('more than 256 bones'); } at = putPlanes(q, 1, out, at); }
    for (let i = 0; i < n; i++) q[i] = lists.eye[i];
    at = putPlanes(q, 1, out, at);
    const p = new Uint32Array(corners);
    for (let c = 0; c < 3; c++) {
        for (let t = 0; t < corners; t++) p[t] = c ? T[3 * t + c] - T[3 * t] + (1 << 23) : T[3 * t];
        at = putPlanes(p, 3, out, at);
    }
    if (at !== size) throw new Error(`${at} bytes written of ${size}`);
    const { lists: _, ...rest } = about;
    return { json: { format: 1, ...rest, corners, columns }, gz: await through(new CompressionStream('gzip'), out) };
}

/** { about, lists } out of what packSkin made. */
export async function unpackSkin(json, gz) {
    const { format, corners, columns, ...about } = json, n = about.count;
    if (format !== 1) throw new Error(`a skin kept in a way this does not know (${format})`);
    const from = await through(new DecompressionStream('gzip'), gz), q = new Uint32Array(Math.max(n, corners)), lists = {};
    let at = 0;
    for (const [k, [wide, used, bytes, root]] of Object.entries(KEPT)) {
        const A = lists[k] = new Float32Array(wide * n);
        for (let c = 0; c < used; c++) {
            at = takePlanes(from, at, n, bytes, q);
            const [lo, span] = columns[k][c], top = 256 ** bytes - 1;
            inStretches(n, (i, to) => spread(q, A, wide, c, lo, span, top, !!root, i, to));
        }
    }
    const bone = lists.bone = new Uint32Array(4 * n), eye = lists.eye = new Uint32Array(n), T = lists.triangles = new Uint32Array(3 * corners);
    for (let c = 0; c < 4; c++) { at = takePlanes(from, at, n, 1, q); inStretches(n, (i, to) => copy(q, bone, 4, c, i, to)); }
    at = takePlanes(from, at, n, 1, q);
    inStretches(n, (i, to) => copy(q, eye, 1, 0, i, to));
    for (let c = 0; c < 3; c++) {
        at = takePlanes(from, at, corners, 3, q);
        inStretches(corners, (i, to) => (c ? corner(q, T, c, i, to) : copy(q, T, 3, 0, i, to)));
    }
    if (at !== from.length) throw new Error(`${from.length} bytes, where ${at} were looked for`);
    Object.assign(lists, neighbours(T, n));
    return { about, lists };
}
