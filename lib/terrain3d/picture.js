// picture.js: a view of the land for print, and a flight over it for a film.

import { along } from './flight.js';
import { lineOf } from './ways.js';

/** Papers upright, in millimetres. */
export const PAPERS = { A5: [148, 210], A4: [210, 297], A3: [297, 420], A2: [420, 594], Letter: [215.9, 279.4], Tabloid: [279.4, 431.8] };
const MARGIN = 10, FOOT = 13;      // millimetres of white around it, and more under it for the words
const MOST = 8192;                 // pixels along a side

/** Millimetres of the picture itself on a paper: { paper, width, height }. */
export function sheetOf({ paper = 'A4', upright = false, title = '', margin = MARGIN } = {}) {
    if (!PAPERS[paper]) throw new Error(`${paper} is not a paper known here`);
    const [a, b] = PAPERS[paper], [w, h] = upright ? [a, b] : [b, a];
    return { paper: [w, h], margin, width: w - margin * 2, height: h - margin * 2 - (title ? FOOT : 0) };
}

const escaped = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * Writes what a camera sees. A .png or .jpg is `width` by `height` pixels, or as `paper`
 * and `dpi` have it; a .pdf is a sheet of `paper` with the picture at `dpi` (300) and
 * `title` and `words` under it. Gives { path, width, height, dpi }.
 */
export function savePicture(land, path, camera, { width, height, paper = 'A4', upright = false, dpi = 300, title = '', words = '', quality = 94 } = {}) {
    const pdf = /\.pdf$/i.test(path), jpeg = /\.jpe?g$/i.test(path);
    if (!pdf && !jpeg && !/\.png$/i.test(path)) throw new Error('a picture is saved as .png, .jpg or .pdf');
    const sheet = sheetOf({ paper, upright, title: pdf ? title || words : '', margin: pdf ? MARGIN : 0 });
    if (pdf || !width || !height) {
        dpi = Math.min(dpi, MOST / (Math.max(sheet.width, sheet.height) / 25.4));
        width = Math.round(sheet.width / 25.4 * dpi);
        height = Math.round(sheet.height / 25.4 * dpi);
    }
    const { data } = land.picture(camera, { width, height });
    if (!pdf) {
        const rgb = new Uint8Array(width * height * 3);
        for (let i = 0, o = 0; o < rgb.length; i += 4) {
            rgb[o++] = data[i];
            rgb[o++] = data[i + 1];
            rgb[o++] = data[i + 2];
        }
        if (jpeg) bro.image.encodeJpegFile(path, rgb, width, height, 3, quality);
        else bro.image.encodePngFile(path, rgb, width, height, 3);
        return { path, width, height, dpi: Math.round(dpi) };
    }
    // On a page of its own, whose picture goes into the PDF pixel for pixel.
    const frame = document.createElement('div'), [w, h] = sheet.paper;
    frame.style.cssText = `position:fixed;left:-20000px;top:0;width:${sheet.width}mm;background:#fff;color:#222;font:9pt system-ui,"Segoe UI",sans-serif;`;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.setAttribute('aria-label', title || 'The land in 3D');
    canvas.style.cssText = `display:block;width:${sheet.width}mm;height:${sheet.height}mm;`;
    canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), width, height), 0, 0);
    frame.append(canvas);
    if (title || words) {
        const foot = document.createElement('div');
        foot.style.cssText = `display:flex;justify-content:space-between;align-items:baseline;height:${FOOT}mm;padding-top:3.5mm;box-sizing:border-box;`;
        foot.innerHTML = `<b style="font-size:14pt">${escaped(title)}</b><span style="color:#666">${escaped(words)}</span>`;
        frame.append(foot);
    }
    document.body.append(frame);
    try {
        bro.pdf.print(frame, { path, size: { width: `${w}mm`, height: `${h}mm` }, margins: `${sheet.margin}mm`, dpi: Math.round(dpi), title: title || 'Map' });
    } finally {
        frame.remove();
    }
    return { path, width, height, dpi: Math.round(dpi) };
}

/**
 * A flight as a scene for lib/film: `register('fly', filmOf({ make, keys }))`, and a clip
 * of media { kind: 'scene', name: 'fly', width, height }. `make(scene)` gives the
 * landscape, `keys` are a flight's or a layer whose lines it follows; `when(seconds)` may
 * give the Date of a moment, for a day that goes by.
 */
export function filmOf({ make, keys, when = null, options = {} }) {
    return {
        async create(scene, { width, height }) {
            const land = await make(scene), aspect = width / height, flight = land.flight(typeof keys === 'function' || Array.isArray(keys) ? keys : along(lineOf(keys)), options);
            // Tiles that have to be fetched are fetched before the first frame.
            if (land.paint.fetched) for (let t = 0; t <= flight.seconds; t += 1) await land.prepare({ ...flight.pose(flight.start + t), aspect }, height);
            return {
                land, flight, seconds: flight.seconds,
                seek(t) {
                    const at = flight.start + Math.max(0, Math.min(flight.seconds, t));
                    if (when) land.setWhen(when(at - flight.start));
                    land.fill({ ...flight.pose(at), aspect }, height);
                },
            };
        },
    };
}
