// keep.js — what took long to make comes with the app, in made/, so that nobody waits for it the first time. Where the code has
// changed since, it is made again and kept in the app's cache. Numbers by the million stay as they are: a list of typed arrays
// goes in one file after a line that says what they are, and lines [[x, y], ...] go to a millimetre.
//
// After changing one of SOURCES (test_merrowan.js says so):  bro-headless --grant files,declared demos/merrowan demos/merrowan/tests/remake.js
const fs = require('fs'), zlib = require('zlib'), SOURCES = ['/app/country.js', '/app/make.js', '/lib/atlas/land.js', '/lib/atlas/lines.js', '/lib/atlas/routes.js', '/lib/atlas/names.js'], ours = () => `${bro.app.dir}/made`, dir = () => `${bro.app.cacheDir}/made`;
const tags = { Float32Array, Int32Array, Uint8Array };

export function pack(value) {
    const parts = []; let at = 0;
    const text = JSON.stringify(value, (k, v) => { if (ArrayBuffer.isView(v)) { const b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength); parts.push([at, b]); const r = { $: v.constructor.name, at, n: v.length }; at += (b.length + 7) & ~7; return r; } return typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e6) / 1e6 : v; });
    const head = new TextEncoder().encode(text), from = (8 + head.length + 7) & ~7, out = new Uint8Array(from + at);
    new DataView(out.buffer).setUint32(0, head.length, true); out.set(head, 8); for (const [a, b] of parts) out.set(b, from + a); return out;
}
export function unpack(file) {
    const all = new Uint8Array(file), n = new DataView(all.buffer).getUint32(0, true), from = (8 + n + 7) & ~7;
    return JSON.parse(new TextDecoder().decode(all.subarray(8, 8 + n)), (k, v) => v && v.$ ? new tags[v.$](all.buffer, from + v.at, v.n) : v);
}

/** What the sources are now, in a word; the same whichever way a checkout ends its lines. */
export async function version() { const text = (await Promise.all(SOURCES.map(async u => (await fetch(u)).text()))).join('').replaceAll('\r\n', '\n'); let h = 0; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return (h >>> 0).toString(16); }
/** Whether made/ holds `name` as the sources of today make it. */
export const shipped = (name, of) => fetch(`/app/made/${name}-${of}.gz`).then(r => (r.ok ? r.arrayBuffer() : null), () => null);

/** A keep(name, make) for make.js. */
export async function keeper() {
    const of = await version();
    return async (name, make) => {
        const own = await shipped(name, of); if (own) { const b = zlib.gunzipSync(new Uint8Array(own)), whole = new Uint8Array(b.length); whole.set(b); return unpack(whole); }
        const path = `${dir()}/${name}-${of}`; if (fs.existsSync(path)) return unpack(fs.readFileSync(path));
        const made = make(); fs.mkdirSync(dir(), { recursive: true }); for (const f of fs.readdirSync(dir())) if (f.startsWith(name + '-')) fs.unlinkSync(`${dir()}/${f}`); const file = pack(made); fs.writeFileSync(path, file); return unpack(file);   // (as the next run will read it)
    };
}
