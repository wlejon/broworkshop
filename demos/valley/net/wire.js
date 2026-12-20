// wire.js — what goes between the server that has the world (server/main.js)
// and the pages that show it (far.js): JSON, one { kind: what } to a message,
// and pictures, which are a line of JSON and then their bytes.

/** Where the server listens when nothing else is said. */
export const PORT = 8790;

/** Which valley a page is made for: another number when an older page would show this one wrongly. */
export const VERSION = 2;

/** The meadow's grass, 0 to 1, as text: a byte for each cell. */
export function packGrass(grass) {
    let s = '';
    for (let i = 0; i < grass.length; i++) s += String.fromCharCode(Math.round(255 * Math.min(1, Math.max(0, grass[i]))));
    return btoa(s);
}
export function unpackGrass(text) {
    const s = atob(text), grass = new Float32Array(s.length);
    for (let i = 0; i < s.length; i++) grass[i] = s.charCodeAt(i) / 255;
    return grass;
}

/** The rate speech is sent at, and sound, floats, as the two bytes a sample it goes in; and back. */
export const SPEECH = 16000;
export const packSound = (pcm) => new Uint8Array(Int16Array.from(pcm, (v) => Math.round(32767 * Math.max(-1, Math.min(1, v)))).buffer);
export const unpackSound = (bytes) => Float32Array.from(new Int16Array(bytes.slice().buffer), (v) => v / 32767);

/** `head` and the byte arrays `parts` as one message, and back. */
export function packBytes(head, parts) {
    const line = new TextEncoder().encode(JSON.stringify({ ...head, sizes: parts.map((p) => p.byteLength) })), all = new Uint8Array(4 + line.length + parts.reduce((n, p) => n + p.byteLength, 0));
    new DataView(all.buffer).setUint32(0, line.length, true);
    all.set(line, 4);
    let at = 4 + line.length;
    for (const p of parts) { all.set(new Uint8Array(p.buffer, p.byteOffset, p.byteLength), at); at += p.byteLength; }
    return all;
}
export function unpackBytes(buffer) {
    const all = new Uint8Array(buffer), n = new DataView(all.buffer, all.byteOffset).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(all.subarray(4, 4 + n))), parts = [];
    let at = 4 + n;
    for (const size of head.sizes) { parts.push(all.slice(at, at + size)); at += size; }
    return { head, parts };
}
