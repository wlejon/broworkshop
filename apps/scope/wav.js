// apps/scope/wav.js — a .wav file as it was recorded: its own rate, each channel
// by itself. (The engine's decoder brings all sound to the rate it plays at.)

const word = (d, at) => String.fromCharCode(d.getUint8(at), d.getUint8(at + 1), d.getUint8(at + 2), d.getUint8(at + 3));

/** { rate, bits, channels: [Float32Array, ...] } from the bytes of a RIFF file of whole numbers (8 to 32 bits) or floats; null for one of another kind. */
export function parseWav(bytes) {
    const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), n = d.byteLength;
    if (n < 12 || word(d, 0) !== 'RIFF' || word(d, 8) !== 'WAVE') return null;
    let form = null;
    for (let at = 12; at + 8 <= n;) {
        const id = word(d, at), size = d.getUint32(at + 4, true), body = at + 8;
        if (id === 'fmt ') {
            const kind = d.getUint16(body, true);
            // The extensible form has the real kind at the head of its long name.
            form = { kind: kind === 0xfffe && size >= 40 ? d.getUint16(body + 24, true) : kind, count: d.getUint16(body + 2, true), rate: d.getUint32(body + 4, true), step: d.getUint16(body + 12, true), bits: d.getUint16(body + 14, true) };
        } else if (id === 'data') {
            if (!form || !form.count || !form.step) return null;
            const { kind, count, rate, step, bits } = form, wide = step / count, read = kind === 3 ? { 4: (p) => d.getFloat32(p, true), 8: (p) => d.getFloat64(p, true) }[wide] : kind === 1 ? { 1: (p) => (d.getUint8(p) - 128) / 128, 2: (p) => d.getInt16(p, true) / 32768, 3: (p) => (d.getUint8(p) + 256 * d.getInt16(p + 1, true)) / 8388608, 4: (p) => d.getInt32(p, true) / 2147483648 }[wide] : null;
            if (!read) return null;
            // A recorder that was cut short leaves a size of nothing or more than there is.
            const frames = Math.floor((size === 0 || body + size > n ? n - body : size) / step), channels = Array.from({ length: count }, () => new Float32Array(frames));
            channels.forEach((x, c) => { for (let i = 0, p = body + c * wide; i < frames; i++, p += step) x[i] = read(p); });
            return { rate, bits, channels };
        }
        at = body + size + (size & 1);
    }
    return null;
}
