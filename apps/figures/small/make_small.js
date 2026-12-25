// The small pictures the examples are chosen from, drawn again: bro-headless --grant files apps/figures apps/figures/small/make_small.js
import { EXAMPLES } from '/app/examples.js';

const WIDE = 440;
for (const { id, code } of EXAMPLES) {
    const fig = globalThis.__figures.run(code), from = fig.canvas(2), k = Math.min(WIDE / from.width, 300 / from.height), to = new OffscreenCanvas(Math.round(from.width * k), Math.round(from.height * k)), c = to.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.drawImage(from, 0, 0, to.width, to.height);
    const px = c.getImageData(0, 0, to.width, to.height).data;
    bro.image.encodePngFile(`apps/figures/small/${id}.png`, new Uint8Array(px.buffer), to.width, to.height, 4);
}
