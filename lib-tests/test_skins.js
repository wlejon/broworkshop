// lib/nature/skins.js: a skin packed and unpacked is the one it was, and a
// skin not on the machine is told of. With the skin's name as an argument,
// that one is fetched and read besides (needs the network and `--grant net`).
import { SKINS, MissingSkins, fetchSkins, loadSkin, missingSkins, packSkin, skinFolder, unpackSkin } from '../lib/nature/skins.js';

// A bent sheet of 60 x 50, every list filled with something that varies.
const W = 60, H = 50, n = W * H, quad = [];
for (let y = 0; y + 1 < H; y++) for (let x = 0; x + 1 < W; x++) { const i = y * W + x; quad.push(i, i + 1, i + W, i + 1, i + W + 1, i + W); }
const triangles = Uint32Array.from(quad), four = (f) => Float32Array.from({ length: 4 * n }, (_, k) => f(k >> 2, k & 3));
const near = Array.from({ length: n }, () => []);
for (let t = 0; t < quad.length; t += 3) for (let c = 0; c < 3; c++) near[quad[t + c]].push(quad[t + (c + 1) % 3], quad[t + (c + 2) % 3]);
const start = new Uint32Array(n + 1);
near.forEach((p, i) => { start[i + 1] = start[i] + p.length / 2; });
const lists = {
    place: four((i, c) => [i % W / 30, Math.sin(i / 400), Math.floor(i / W) / 30, i % 7 ? 1 : 0][c]),
    faces: four((i, c) => (c < 3 ? Math.sin(i + c) : 0)), weight: four((i, c) => (c ? 0.1 : 0.7)), bone: Uint32Array.from({ length: 4 * n }, (_, k) => k % 37),
    along: four((i, c) => 9 * c * Math.cos(i / 90)), form: four(() => 0), low: four((i, c) => -Math.sin(i * c)), high: four((i, c) => Math.cos(i * c)), share: four((i, c) => (c === i % 4 ? 1 : 0)),
    start, pairs: Uint32Array.from(near.flat()), colors: four((i, c) => (i * (c + 1)) % 200 / 400), uvs: Float32Array.from({ length: 2 * n }, (_, k) => k / n), triangles, eye: Uint32Array.from({ length: n }, (_, i) => (i > n - 20 ? 1 : 0)),
};
const about = { count: n, bones: [['pelvis', [0, 1, 0]]], hair: null, lists: {} };

const { json, gz } = await packSkin(about, lists), back = await unpackSkin(JSON.parse(JSON.stringify(json)), gz);
assert(JSON.stringify(back.about) === JSON.stringify({ count: n, bones: about.bones, hair: null }), 'what is told of it comes back');
for (const [k, A] of Object.entries(lists)) {
    const B = back.lists[k];
    let most = 0;
    assert(B && B.length === A.length && B.constructor === A.constructor, `${k} comes back as long and of its kind`);
    for (let i = 0; i < A.length; i++) most = Math.max(most, Math.abs(A[i] - B[i]));
    assert(A instanceof Uint32Array ? most === 0 : most < (k === 'share' ? 0.003 : 5e-4), `${k} comes back (off by ${most})`);
}
assert(lists.place.every((v, i) => i % 4 !== 3 || v === back.lists.place[i]), 'what is 0 or 1 is so exactly');

let told = null;
try { await packSkin(about, { ...lists, pairs: Uint32Array.from(lists.pairs).reverse() }); } catch (e) { told = e; }
assert(/not those of its triangles/.test(told?.message), 'neighbours that are not its triangles\' are not thrown away');
told = null;
try { skinFolder('nobody'); } catch (e) { told = e; }
assert(/no skin "nobody"/.test(told?.message), 'a name there is no skin of is refused');
assert(Object.values(SKINS).every((v) => Number.isInteger(v) && v > 0), 'each has an edition');

const [name] = bro.app.argv;
if (name) {
    const had = !missingSkins([name]).length;
    if (!had) {
        told = null;
        try { await loadSkin(name); } catch (e) { told = e; }
        assert(told instanceof MissingSkins && told.names[0] === name, 'one not installed is told of');
    }
    let last = null;
    const t0 = Date.now();
    await fetchSkins([name], { onProgress: (p) => { last = p; } });
    const t1 = Date.now(), { about: is, lists: has } = await loadSkin(name);
    assert(had || last?.done === last?.total, 'the fetch is told of to its end');
    assert(has.place.length === 4 * is.count && is.bones.length > 5, 'it is a skin');
    console.log(`${name}: ${had ? 'installed already' : `fetched in ${t1 - t0} ms`}, read in ${Date.now() - t1} ms, ${is.count} vertices`);
}
console.log('skins: ok');
