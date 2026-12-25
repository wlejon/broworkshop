// A photo beside the page, to paint from: a click on it puts its colour on the brush, and it is
// seen as the page is, in values, squinted or mirrored.
import { h, clear } from '/lib/kit/dom.js';
import { baseName } from '/lib/kit/ml.js';

export const PICTURES = 'jpg;jpeg;png;webp;avif;heic;heif;gif;bmp;tif;tiff';
export const isPicture = (path) => new RegExp(`\\.(${PICTURES.replace(/;/g, '|')})$`, 'i').test(path);

/** The mean colour about a place of an ImageData, as '#rrggbb', or null outside it. */
export function colourAt(im, x, y) {
    const sum = [0, 0, 0];
    let n = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
        const u = Math.round(x) + i, v = Math.round(y) + j;
        if (u < 0 || v < 0 || u >= im.width || v >= im.height) continue;
        for (let c = 0; c < 3; c++) sum[c] += im.data[(v * im.width + u) * 4 + c];
        n++;
    }
    return n ? '#' + sum.map((s) => Math.round(s / n).toString(16).padStart(2, '0')).join('') : null;
}

/** `take(color)` is told what was clicked, `changed()` that it came or went, `seen(im)` gives the picture as it is to be seen. */
export function photoStand(box, { take, changed, seen }) {
    const canvas = h('canvas', { title: 'Click a colour to put it on the brush' }), name = h('span');
    let im = null;
    const me = {
        path: null,
        get image() { return im; },
        open(path) {
            const d = bro.image.decodeScaled(path, { width: 1600, height: 1600 });
            if (!d.width) throw new Error(`${baseName(path)} cannot be shown: ${d.error || 'it is no picture'}`);
            const px = new Uint8ClampedArray(d.width * d.height * 4), k = d.channels;
            for (let i = 0, p = 0, q = 0; i < d.width * d.height; i++, p += 4, q += k) {
                px[p] = d.pixels[q]; px[p + 1] = d.pixels[k > 2 ? q + 1 : q]; px[p + 2] = d.pixels[k > 2 ? q + 2 : q]; px[p + 3] = 255;
            }
            im = new ImageData(px, d.width, d.height);
            me.path = path;
            name.textContent = baseName(path);
            canvas.width = im.width; canvas.height = im.height;
            box.hidden = false;
            me.draw();
            changed();
        },
        close() { if (!im) return; im = me.path = null; box.hidden = true; changed(); },
        draw() { if (im) canvas.getContext('2d').putImageData(seen(im), 0, 0); },
        /** As large as the room for it. */
        place() {
            if (!im) return;
            const w = box.clientWidth - 24, t = box.clientHeight - 60, k = Math.min(w / im.width, t / im.height);
            canvas.style.width = `${im.width * k}px`; canvas.style.height = `${im.height * k}px`;
        },
    };
    canvas.addEventListener('click', (e) => {
        const r = canvas.getBoundingClientRect(), color = colourAt(seen(im, true), (e.clientX - r.left) / r.width * im.width, (e.clientY - r.top) / r.height * im.height);
        if (color) take(color);
    });
    clear(box).append(h('header', null, name, h('button', { 'aria-label': 'Put the photo away', title: 'Put the photo away', onclick: () => me.close() }, '✕')), h('div.stand', null, canvas));
    return me;
}
