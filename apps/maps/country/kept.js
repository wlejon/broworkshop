// country/kept.js: Hallemark made in a Worker, which keeps it in the app's cache for the next time.
// The key is of the code that makes it, so a change there makes it anew.
//
//     for await (const part of country()) ...      // { id, name, as, layer or raster }, the lowest first

/** A part as plain arrays, for a message or a file. */
export function packed({ layer, raster, ...part }) {
    if (raster) return { ...part, raster: { width: raster.width, height: raster.height, bounds: Array.from(raster.bounds), crs: raster.crs, name: raster.name, values: raster.band(0) } };
    const { xy, parts, kinds, features } = layer.arrays();
    return { ...part, layer: { xy, parts, kinds, features, crs: layer.crs, name: layer.name, columns: layer.columns.map(({ name }) => ({ name, values: layer.column(name) })) } };
}
function unpacked({ layer: l, raster: r, ...part }) {
    if (r) {
        const { name, ...of } = r, raster = bro.geo.raster(of);
        raster.name = name;
        return { ...part, raster };
    }
    const layer = bro.geo.fromArrays({ xy: l.xy, parts: l.parts, kinds: l.kinds, features: l.features, crs: l.crs });
    for (const { name, values } of l.columns) layer.setColumn(name, values);
    layer.name = l.name;
    return { ...part, layer };
}

// ---- as a file: the length of a JSON text, the text, and the arrays it tells of, each at a multiple of 8 ----

const KINDS = { Float32Array, Float64Array, Uint8Array, Uint32Array };
const even = (n) => Math.ceil(n / 8) * 8;

export function toBytes(parts) {
    const arrays = [];
    let size = 0;
    const text = new TextEncoder().encode(JSON.stringify(parts, (_, v) => {
        if (!ArrayBuffer.isView(v)) return v;
        const at = size;
        arrays.push([at, v]);
        size = even(size + v.byteLength);
        return { $: v.constructor.name, at, n: v.length };
    }));
    const start = even(8 + text.length), out = new Uint8Array(start + size);
    new DataView(out.buffer).setUint32(0, text.length, true);
    out.set(text, 8);
    for (const [at, v] of arrays) out.set(new Uint8Array(v.buffer, v.byteOffset, v.byteLength), start + at);
    return out;
}
export function fromBytes(bytes) {
    const { buffer } = bytes.byteOffset % 8 ? bytes.slice() : bytes, from = bytes.byteOffset % 8 ? 0 : bytes.byteOffset;
    const long = new DataView(buffer, from).getUint32(0, true), start = from + even(8 + long);
    return JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, from + 8, long)), (_, v) => (v && v.$ ? new KINDS[v.$](buffer, start + v.at, v.n) : v));
}

// ---- for the page ----

/** The country's parts as they are made, or at once where they were kept. Ending the loop early ends the work. */
export async function* country() {
    const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), come = [];
    let wake = () => {};
    const tell = (m) => { come.push(m); wake(); };
    worker.onmessage = ({ data }) => tell(data);
    worker.onerror = (e) => tell({ error: e.message || 'the Worker failed' });
    worker.postMessage({ dir: bro.app.cacheDir, code: bro.resolvePath('/app/country') });
    try {
        for (;;) {
            while (!come.length) await new Promise((r) => { wake = r; });
            const { part, error, done } = come.shift();
            if (error) throw new Error(error);
            if (part) yield unpacked(part);
            if (done) return;
        }
    } finally { worker.terminate(); }
}
