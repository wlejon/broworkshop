// Strokes painted on a scrap of canvas, to show what a tool does before it is used: one for each
// tool's button, and one of the brush, size and colour in the hand.
import { createPainting } from '/lib/paint/painting.js';
import { MEDIA } from '/lib/paint/brush.js';

const ON_WHAT_IS_THERE = ['smudge', 'blend', 'eraser', 'scrape'];
const INK = { ultramarine: 0.55, burntSienna: 0.5 }, PATCHES = [{ vermilion: 0.6, white: 0.35 }, { ultramarine: 0.5, white: 0.5 }];
/** A line that swells and thins, as a hand tries a brush. */
const wave = (x, y, w, h) => Array.from({ length: 9 }, (_, i) => [x + w * i / 8, y + h * Math.sin(i / 8 * Math.PI * 2) * -0.5, 0.35 + 0.55 * Math.sin(i / 8 * Math.PI)]);

/** Paint already there, for a tool that only moves or takes it: two colours that meet. */
function patches(p, x, y, w, h) {
    PATCHES.forEach((paint, i) => p.brush([[x + w * (0.12 + i * 0.42), y], [x + w * (0.46 + i * 0.42), y]], paint, { medium: 'oil', brush: 'flat', size: h, manner: 'draw evenly', bow: 0 }));
}
/** What such a tool does to them: carried over where they meet, or a line taken out of both. */
function worked(p, x, y, w, h, how) {
    const lines = how.medium === 'smudge' || how.medium === 'blend' ? [-0.3, 0, 0.3].map((v, i) => [[x + w * (i % 2 ? 0.8 : 0.2), y + h * v], [x + w * (i % 2 ? 0.2 : 0.8), y + h * v]]) : [wave(x + w * 0.06, y, w * 0.88, h * 0.5)];
    for (const line of lines) p.brush(line, {}, how);
}
function cut(image, x, y, w, h, canvas) {
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d').putImageData(image, -x, -y);
}

/** Every tool's stroke, `[[medium, canvas]]`, in one painting cut up. */
export async function showTools(list, palette) {
    const W = 130, H = 52, p = await createPainting({ width: W * list.length, height: H, surface: 'paper', palette, keeps: 0 });
    list.forEach(([medium], i) => {
        const x = i * W, on = ON_WHAT_IS_THERE.includes(medium), size = Math.min(26, Math.max(4, MEDIA[medium].size));
        if (on) { patches(p, x, H / 2, W, 36); worked(p, x, H / 2, W, 36, { medium, size: 13 }); return; }
        p.brush(wave(x + 18, H / 2, W - 36, 20), INK, { medium, size });
        if (MEDIA[medium].wet) p.flow(30);
    });
    const image = p.image();
    list.forEach(([, canvas], i) => cut(image, i * W, 0, W, H, canvas));
    p.destroy();
}

/** The brush in the hand tried on `canvas`, again whenever `show` is told what it is now. */
export function trialOf(canvas, palette) {
    const W = 456, H = 112;
    let p = null, want = null, going = false, was = '';
    async function paint() {
        if (going) return;
        going = true;
        p ??= await createPainting({ width: W, height: H, surface: 'paper', palette, keeps: 0 });
        while (want) {
            const { medium, brush, size, load, paint: mix } = want, on = ON_WHAT_IS_THERE.includes(medium);
            want = null;
            p.undo(p.ops.length);
            // (The canvas is shown at half its px, and so is a page that fits an ordinary window, or nearly.)
            const how = { medium, brush, size: Math.min(100, size * 1.6), load };
            if (on) { patches(p, 0, H / 2, W, 86); worked(p, 0, H / 2, W, 86, how); } else p.brush(wave(50, H / 2, W - 100, Math.max(0, 60 - size * 0.4)), mix, how);
            if (MEDIA[medium].wet) p.flow(30);
            cut(p.image(), 0, 0, W, H, canvas);
            await new Promise((done) => requestAnimationFrame(done));
        }
        going = false;
    }
    return {
        show(how) {
            const now = JSON.stringify(how);
            if (now === was) return;
            was = now;
            want = how;
            paint();
        },
    };
}
