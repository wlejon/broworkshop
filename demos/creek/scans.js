// scans.js — photoscanned matter (CC0, ambientCG): its colour and height in
// one RGBA map, its normal and roughness in another, and its height read
// on the CPU, for displacing geometry.

const MATS = '/../../../bro-data/materials';
const BARK = '/../../assets/plants/bark';

/** The scans the creek is made of: where each is, and how wide it is (m). */
export const SCANS = {
    gravel: { dir: MATS, id: 'Gravel022', size: 1.0 },
    forest: { dir: MATS, id: 'Ground037', size: 1.8 },
    rock: { dir: MATS, id: 'Rock030', size: 1.0 },
    bark: { dir: BARK, id: 'Bark006', size: 1.07 },
};

function decode(sc, map) {
    const path = `${bro.appDir}${sc.dir}/${sc.id}/${sc.id}_1K-PNG_${map}.png`;
    const img = bro.image.decodeU16(path);
    if (!img) throw new Error(`creek: cannot read ${path}`);
    return img;
}

export function loadScan(name) {
    const sc = SCANS[name];
    const col = decode(sc, 'Color'), dis = decode(sc, 'Displacement');
    const nor = decode(sc, 'NormalGL'), rou = decode(sc, 'Roughness');
    const n = col.width, nn = n * n;
    const matter = new Uint8Array(nn * 4), relief = new Uint8Array(nn * 4), h = new Float32Array(nn);
    for (let i = 0; i < nn; i++) {
        const c = i * col.channels, b = i * nor.channels, d = dis.pixels[i * dis.channels];
        matter[4 * i] = col.pixels[c] >> 8;
        matter[4 * i + 1] = col.pixels[c + 1] >> 8;
        matter[4 * i + 2] = col.pixels[c + 2] >> 8;
        matter[4 * i + 3] = d >> 8;
        relief[4 * i] = nor.pixels[b] >> 8;
        relief[4 * i + 1] = nor.pixels[b + 1] >> 8;
        relief[4 * i + 2] = rou.pixels[i * rou.channels] >> 8;
        relief[4 * i + 3] = 255;
        h[i] = d / 65535 - 0.5;
    }
    const wrap = (k) => ((k % n) + n) % n;
    return {
        size: sc.size,
        matter: { width: n, height: n, channels: 4, data: matter, mipmap: true, repeat: true },
        relief: { width: n, height: n, channels: 4, data: relief, mipmap: true, repeat: true },
        /** The scan's height, -0.5..0.5, at (u, v) in widths of it. */
        at(u, v) {
            const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
            const i0 = wrap(i), i1 = wrap(i + 1), j0 = wrap(j) * n, j1 = wrap(j + 1) * n;
            return (h[j0 + i0] * (1 - fx) + h[j0 + i1] * fx) * (1 - fy) + (h[j1 + i0] * (1 - fx) + h[j1 + i1] * fx) * fy;
        },
    };
}
