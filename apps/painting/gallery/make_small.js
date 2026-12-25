// The small pictures the gallery is chosen from, painted again: bro-headless --grant files apps/painting apps/painting/gallery/make_small.js
import { GALLERY } from '/app/gallery/index.js';
import { createPainting } from '/lib/paint/painting.js';

const WIDE = 360;
for (const [name, { sheet, paint }] of Object.entries(GALLERY)) {
    const p = await createPainting({ width: 1200, height: 900, ...sheet, scale: 0.5, keeps: 0 });
    paint(p);
    const im = p.image(), k = WIDE / Math.max(im.width, im.height), w = Math.round(im.width * k), t = Math.round(im.height * k);
    const from = new OffscreenCanvas(im.width, im.height), to = new OffscreenCanvas(w, t), c = to.getContext('2d');
    from.getContext('2d').putImageData(im, 0, 0);
    c.imageSmoothingQuality = 'high';
    c.drawImage(from, 0, 0, w, t);
    const small = c.getImageData(0, 0, w, t);
    bro.image.encodeJpegFile(`apps/painting/gallery/small/${name}.jpg`, new Uint8Array(small.data.buffer), w, t, 4, 86);
    p.destroy();
}
