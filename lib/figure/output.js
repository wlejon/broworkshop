// lib/figure/output.js — a drawn figure as a canvas, PNG, SVG or PDF.

import { paint, toSVG } from "./list.js";

/** Painted on a canvas of its own, `scale` pixels to a CSS px. */
export function toCanvas(out, scale, background, detail = scale) {
    const c = document.createElement('canvas'), w = Math.round(out.width * scale), h = Math.round(out.height * scale);
    if (w > 16384 || h > 16384) throw new Error(`figure: ${w} by ${h} pixels is more than a picture can have; ask for a lower dpi`);
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.setTransform(w / out.width, 0, 0, h / out.height, 0, 0);
    if (background) { g.fillStyle = background; g.fillRect(0, 0, out.width, out.height); }
    // `detail` is what pictures in the figure are made at, when it is not the canvas's own scale.
    paint(g, out.items, detail);
    return c;
}

/** PNG bytes at `dpi`, 96 being one pixel to a CSS px; the file says its dpi, so it prints at its size. */
export function toPNG(out, { dpi = 192, background, text } = {}) {
    const c = toCanvas(out, dpi / 96, background), px = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    return withDpi(bro.image.encodePng(px.data, c.width, c.height, 4, text ? { text } : undefined), dpi);
}

let table = null;
function crc(bytes) {
    if (!table) table = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
    let c = 0xffffffff;
    for (const b of bytes) c = table[(c ^ b) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}

/** A PNG with a pHYs chunk, after its header, that says its dpi. */
export function withDpi(png, dpi) {
    const src = new Uint8Array(png.buffer || png, png.byteOffset || 0, png.byteLength), at = 33, chunk = new Uint8Array(21), v = new DataView(chunk.buffer), per = Math.round(dpi / 0.0254);
    v.setUint32(0, 9); chunk.set([0x70, 0x48, 0x59, 0x73], 4); v.setUint32(8, per); v.setUint32(12, per); chunk[16] = 1; v.setUint32(17, crc(chunk.subarray(4, 17)));
    const out = new Uint8Array(src.length + 21);
    out.set(src.subarray(0, at)); out.set(chunk, at); out.set(src.subarray(at), at + 21);
    return out;
}

/** PDF bytes, one page of the figure's size; its lines and text stay vectors. */
export function toPDF(out, { title, background, path, dpi = 300 } = {}) {
    const c = toCanvas(out, 1, background, dpi / 96);
    c.style.cssText = `display:block;position:absolute;left:0;top:0;width:${out.width}px;height:${out.height}px;`;
    document.body.append(c);
    try { return bro.pdf.print(c, { size: { width: out.width, height: out.height }, margins: 0, dpi, title: title || 'Figure', ...(path ? { path } : {}) }); } finally { c.remove(); }
}

export { toSVG };
