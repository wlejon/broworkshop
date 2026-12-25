// keep.js — what took long to make, kept in the app's cache for the next time. Numbers by the million stay as they are:
// a list of typed arrays goes in one file after a line that says what they are, and lines [[x, y], ...] go to a millimetre.
const fs = require('fs'), dir = () => `${bro.app.cacheDir}/made`;
const tags = { Float32Array, Int32Array, Uint8Array };

function pack(value) {
    const parts = []; let at = 0;
    const text = JSON.stringify(value, (k, v) => { if (ArrayBuffer.isView(v)) { const b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength); parts.push([at, b]); const r = { $: v.constructor.name, at, n: v.length }; at += (b.length + 7) & ~7; return r; } return typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e6) / 1e6 : v; });
    const head = new TextEncoder().encode(text), from = (8 + head.length + 7) & ~7, out = new Uint8Array(from + at);
    new DataView(out.buffer).setUint32(0, head.length, true); out.set(head, 8); for (const [a, b] of parts) out.set(b, from + a); return out;
}
function unpack(file) {
    const all = new Uint8Array(file), n = new DataView(all.buffer).getUint32(0, true), from = (8 + n + 7) & ~7;
    return JSON.parse(new TextDecoder().decode(all.subarray(8, 8 + n)), (k, v) => v && v.$ ? new tags[v.$](all.buffer, from + v.at, v.n) : v);
}

/** A keep(name, make) for make.js, good as long as none of the files `from` changes. */
export async function keeper(from) {
    const text = (await Promise.all(from.map(async u => (await fetch(u)).text()))).join(''); let h = 0; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); const of = (h >>> 0).toString(16);
    return (name, make) => {
        const path = `${dir()}/${name}-${of}`; if (fs.existsSync(path)) return unpack(fs.readFileSync(path));
        const made = make(); fs.mkdirSync(dir(), { recursive: true }); for (const f of fs.readdirSync(dir())) if (f.startsWith(name + '-')) fs.unlinkSync(`${dir()}/${f}`); const file = pack(made); fs.writeFileSync(path, file); return unpack(file);   // (as the next run will read it)
    };
}
