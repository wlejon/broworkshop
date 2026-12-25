// images.js — a picture in the sizes that screens want: one source, several
// widths, and the <img> that lets the browser choose and keeps its place free.

import { attrs, h, tagsOf } from './html.js';

const WIDTHS = [400, 800, 1200, 1600, 2400];
const made = new Map();                  // a source's variants, so that building again takes no time

/** FNV-1a over the bytes: a short name for what is in a file. */
export function sum(data) {
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
    let a = 0x811c9dc5, b = 0x1b873593;
    for (let i = 0; i < bytes.length; i++) { a = Math.imul(a ^ bytes[i], 0x01000193); b = Math.imul(b ^ bytes[i], 0x85ebca6b) ^ (b >>> 13); }
    return ((a >>> 0).toString(36) + (b >>> 0).toString(36)).slice(0, 8);
}

const isSvg = (data) => /^\s*(?:<\?xml[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg\b/i.test(typeof data === 'string' ? data : new TextDecoder().decode(data.subarray(0, 512)));

/** The size an SVG says it has, by its attributes or its viewBox. */
function svgSize(text) {
    const a = tagsOf(text).find((t) => t.name === 'svg').attrs, box = String(a.viewbox || '').split(/[\s,]+/).map(Number), w = parseFloat(a.width), hi = parseFloat(a.height);
    if (/%$/.test(a.width || '') || !(w > 0 && hi > 0)) return box.length === 4 ? [box[2], box[3]] : null;
    return [w, hi];
}

/** Width and height of an image file's bytes, or null. */
export function sizeOf(data) {
    if (isSvg(data)) return svgSize(typeof data === 'string' ? data : new TextDecoder().decode(data));
    const p = bro.image.probeDimensions(data);
    if (!p) return null;
    return bro.image.readExifOrientation(data) >= 5 ? [p.height, p.width] : [p.width, p.height];
}

/** Whether any pixel lets something through. */
function clear(pixels) {
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] < 255) return true;
    return false;
}

function bytesOf(source, name) {
    if (typeof source === 'string' && !/^\s*</.test(source)) {
        try { return new Uint8Array(require('fs').readFileSync(source)); } catch (e) { throw new Error(`the picture ${name} cannot be read: ${e.message}`); }
    }
    return source;
}

/** AVIF files that were made elsewhere, as a list for one <source>. */
function ready(name, avif, folder) {
    return avif.map((a) => {
        const data = bytesOf(a, name), p = bro.image.probeDimensions(data);
        if (!p) throw new Error(`the picture ${name} has something under avif that is no picture`);
        return { path: `${folder}${name}-${p.width}.${sum(data).slice(0, 6)}.avif`, data, width: p.width };
    }).sort((a, b) => a.width - b.width);
}

/**
 * The files of a picture. `source` is a path, the bytes of an image file, SVG
 * text, pixels `{ width, height, pixels }` in RGBA, or `{ draw(g, w, h), width,
 * height }` for a canvas. Gives `{ width, height, files: [{ path, data, width }],
 * also: [{ type, files }] }`, the narrowest first; an SVG is one file. Nothing is
 * made wider than it was. `files` are JPEG, or WebP where something shows through;
 * `also` has the same as WebP, which is smaller, unless `webp` is false. bro.image
 * reads AVIF and does not write it: `avif: [path or bytes]` takes files that
 * another program made.
 */
export function variantsOf(name, source, { widths = WIDTHS, quality = 78, folder = '/images/', webp = true, avif = [] } = {}) {
    let data = bytesOf(source, name);
    if (typeof data === 'string' || (data instanceof Uint8Array && isSvg(data))) {
        const text = typeof data === 'string' ? data : new TextDecoder().decode(data), size = svgSize(text);
        if (!size) throw new Error(`the picture ${name} is an SVG without a size: give it a viewBox`);
        return { width: size[0], height: size[1], files: [{ path: `${folder}${name}.svg`, data: /xmlns=/.test(text) ? text : text.replace(/<svg\b/, '<svg xmlns="http://www.w3.org/2000/svg"'), width: size[0] }] };
    }
    if (typeof data.draw === 'function') {
        const c = document.createElement('canvas');
        c.width = data.width; c.height = data.height;
        const g = c.getContext('2d');
        data.draw(g, c.width, c.height);
        data = { width: c.width, height: c.height, pixels: g.getImageData(0, 0, c.width, c.height).data };
    }
    const key = `${sum(data.pixels || data)}|${widths}|${quality}|${folder}${name}|${webp}|${avif.map((a) => sum(bytesOf(a, name)))}`;
    if (made.has(key)) return made.get(key);
    const full = data.pixels ? data : bro.image.decodeOriented(data);
    if (full.error || !(full.width > 0)) throw new Error(`the picture ${name} cannot be read${full.error ? `: ${full.error}` : ''}`);
    const pixels = new Uint8Array(full.pixels.buffer, full.pixels.byteOffset, full.pixels.byteLength), alpha = clear(pixels), type = alpha ? 'webp' : 'jpeg';
    const sizes = [...new Set([...widths.filter((w) => w < full.width * 0.9), Math.min(full.width, widths.at(-1))])], tag = key.slice(0, 6);
    const lighter = [], files = sizes.map((w) => {
        const hi = Math.max(1, Math.round(full.height * w / full.width));
        let out = pixels;
        if (w !== full.width) {
            out = new Uint8Array(w * hi * 4);
            bro.image.resizeRgba8Alpha(out, pixels, { srcW: full.width, srcH: full.height, dstW: w, dstH: hi, filter: 'area' });
        }
        if (webp && !alpha) lighter.push({ path: `${folder}${name}-${w}.${tag}.webp`, data: bro.image.encodeSmall(out, w, hi, 4, 'webp', { quality }), width: w });
        return { path: `${folder}${name}-${w}.${tag}.${alpha ? 'webp' : 'jpg'}`, data: bro.image.encodeSmall(out, w, hi, 4, type, { quality }), width: w };
    });
    const also = [['image/avif', ready(name, avif, folder)], ['image/webp', lighter]].filter(([, f]) => f.length).map(([type_, f]) => ({ type: type_, files: f }));
    const result = { width: full.width, height: full.height, files, also };
    made.set(key, result);
    return result;
}

/**
 * The <img> of a picture's files. `sizes` says how wide it will stand; the first
 * picture of a page is `eager`, and the rest wait until they are near.
 */
export function imageTag(picture, { alt, title, sizes = '100vw', eager = false } = {}) {
    if (alt === undefined || alt === null) throw new Error(`the picture ${picture.name} has no alt: say what it shows, or give an empty one if it only decorates`);
    const { files, also = [] } = picture, src = files.find((f) => f.width >= 800) || files.at(-1), set = (list) => list.map((f) => `${f.path} ${f.width}w`).join(', ');
    const img = h`<img${attrs({
        src: src.path, srcset: files.length > 1 ? set(files) : null, sizes: files.length > 1 ? sizes : null,
        width: Math.round(picture.width), height: Math.round(picture.height), alt, title, loading: eager ? null : 'lazy', fetchpriority: eager ? 'high' : null, decoding: 'async',
    })}>`;
    // The browser takes the first kind that it knows.
    return also.length ? h`<picture>${also.map((a) => h`<source${attrs({ type: a.type, srcset: set(a.files), sizes })}>`)}${img}</picture>` : img;
}
