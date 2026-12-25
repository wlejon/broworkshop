/**
 * The last step of a picture whose light was gathered on the GPU: what is bright glows, then exposure, a shoulder, sRGB.
 *
 *   const dark = darkroom();
 *   const film = dark.film(1280, 720);                       // a buffer of vec4<f32>, a dot each: write light into it
 *   const pixels = dark.print({ open: 1.5, glow: 0.1 });     // RGBA
 */
let kernels = null;
const load = () => kernels ??= bro.kernel.compile(require('fs').readFileSync(new URL('./darkroom.bk', import.meta.url).pathname, 'utf8'), { file: 'darkroom/darkroom.bk' });

export function darkroom() {
    let sizes = '', film = [], out = null;
    return {
        /** The film for a picture of this size; the same one as long as the size is. */
        film(width, height) {
            if (sizes !== `${width},${height}`) { this.destroy(); sizes = `${width},${height}`; for (let x = width, y = height; film.length < 8 && Math.min(x, y) > 4; x = x + 1 >> 1, y = y + 1 >> 1) film.push({ x, y, b: bro.kernel.createBuffer(x * y * 16) }); out = bro.kernel.createBuffer(width * height * 4); }
            return film[0].b;
        },
        /** `open` the exposure, `glow` how much of what is bright spreads, `corner` how much darker the corners are, `turn` which picture of a run it is (the grain's). */
        print({ open = 1, glow = 0.1, corner = 0.5, turn = 0, into = null } = {}) {
            if (!film.length) throw new Error('darkroom: no film yet: film(width, height) comes first'); const m = load(), { x: width, y: height } = film[0];
            for (let i = 1; i < film.length; i++) m.kernel('k_down').dispatch([film[i].x, film[i].y], film[i].b, film[i - 1].b, film[i - 1].x, film[i - 1].y, film[i].x, i === 1 ? 1 : 0);
            for (let i = film.length - 1; i > 0; i--) m.kernel('k_up').dispatch([film[i - 1].x, film[i - 1].y], film[i - 1].b, film[i].b, film[i - 1].x, film[i].x, film[i].y, i === 1 ? glow : 0.62);
            m.kernel('k_print').dispatch([width, height], out, film[0].b, width, height, open, corner, turn);
            const pixels = into ?? new Uint8Array(width * height * 4); out.read(pixels); return pixels;
        },
        destroy() { film.forEach((f) => f.b.destroy()); out?.destroy(); film = []; out = null; sizes = ''; },
    };
}
