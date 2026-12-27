// quay.js — capitals for signs, heavy along and thin down: they are still read when water, heat or a bad glass pulls them up and down.
//
//   import { build } from '/lib/type/quay.js';
//   import { createLettering } from '/lib/type/lettering.js';
//   const signs = createLettering(build(), { space: 260 });
//   signs.set('HARBOUR HOTEL', { size: 90 });
//
// What shakes a letter up and down blurs its level strokes and leaves its uprights. So here the level strokes, feet and heads have the weight (`slab`)
// and the uprights little (`stem`). A to Z, 0 to 9, & - . , ' and a middle dot; capitals are 700 high in 1000. `bulbs()` gives places for lamps along a letter.
import { bounds, createPen } from './pen.js';

const H = 700;

/** `slab` how thick what goes along is, `stem` what goes up, `wide` how broad the letters are. */
export function build({ slab = 158, stem = 74, wide = 1 } = {}) {
    const pen = createPen({ thick: stem, thin: slab, tilt: 0, soft: 9 }), S = slab, T = stem, h = S / 2, glyphs = [];
    // A letter is drawn when it is first asked for: a sign has a dozen of them.
    const put = (char, width, draw, room = 30) => {
        let made = null; const make = () => { if (made) return made; const W = width * wide, { contours } = pen.glyph((g) => draw(tools(g), W, g)), b = bounds({ contours }); return made = { advance: b[2] - b[0] + room * 2, contours: contours.map((c) => c.map(([x, y]) => [x - b[0] + room, y])) }; };
        glyphs.push({ name: `q${char.codePointAt(0)}`, codes: [char.codePointAt(0)], get drawn() { return !!made; }, get advance() { return make().advance; }, get contours() { return make().contours; } });
    };
    const tools = (g) => ({
        up: (x, y0 = 0, y1 = H) => g.stem(x - T / 2, y0, y1), foot: (x, l = 92, r = l) => g.bar(x - l, x + r, h), head: (x, l = 92, r = l) => g.bar(x - l, x + r, H - h), along: (a, b, y, w = S) => g.bar(a, b, y, w),
        lean: (x0, y0, x1, y1, w = T) => g.slant(x0, y0, x1, y1, w), bow: (places, more) => g.stroke(places, more),
    });
    const mid = 368, arch = (x0, x1, y0, y1, foot = x0, thin = 1) => [[x0, y1 - h, 'r'], [(x0 + x1) / 2, y1 - h, 'r'], [x1 - T / 2, (y0 + y1) / 2, 'd'], [(x0 + x1) / 2, y0 + h, 'l', thin], [foot, y0 + h, 'l', thin]];
    put('A', 560, (q, W) => { q.lean(92, h, W / 2, H - 20); q.lean(W - 92, h, W / 2, H - 20); q.foot(92); q.foot(W - 92); q.along(W / 2 - 120, W / 2 + 90, H - h); q.along(150, W - 150, 262, 70); });
    put('B', 500, (q, W) => { q.up(100); q.bow([[20, H - h, 'r'], [W / 2 - 20, H - h, 'r'], [W - 30 - T / 2, (H - h + mid) / 2, 'd'], [W / 2 - 20, mid, 'l', 0.62], [70, mid, 'l', 0.62]]); q.bow([[70, mid, 'r', 0.62], [W / 2, mid, 'r', 0.62], [W - T / 2, (mid + h) / 2, 'd'], [W / 2, h, 'l'], [20, h, 'l']]); }, 28);
    put('C', 500, (q, W) => { q.bow([[W - 20, H - 170, 100], [W / 2 + 10, H - h, 'l'], [T / 2, H / 2, 'd'], [W / 2 + 10, h, 'r'], [W - 14, 200, 80]]); q.up(W - 37, H - 262, H - 70); });
    put('D', 540, (q, W) => { q.up(100); q.bow(arch(16, W, 0, H)); });
    put('E', 470, (q, W) => { q.up(100); q.along(10, W - 24, H - h); q.along(10, W, h); q.along(100, W - 110, mid, 88); q.up(W - 60, H - 230, H - h); q.up(W - 37, h, 240); });
    put('F', 450, (q, W) => { q.up(100); q.along(10, W, H - h); q.foot(100, 90, 120); q.along(100, W - 90, mid - 10, 88); q.up(W - 37, H - 235, H - h); });
    put('G', 540, (q, W) => { q.bow([[W - 50, H - 180, 100], [W / 2 - 8, H - h, 'l'], [T / 2, H / 2, 'd'], [W / 2 - 8, h, 'r'], [W - 82, 210, 'u'], [W - 82, 300, 'u']]); q.along(W - 220, W, 300, 100); q.up(W - 72, H - 262, H - 70); });
    put('H', 570, (q, W) => { q.up(100); q.up(W - 100); q.foot(100); q.head(100); q.foot(W - 100); q.head(W - 100); q.along(100, W - 100, H / 2, 84); });
    put('I', 250, (q, W) => { q.up(W / 2); q.foot(W / 2, W / 2); q.head(W / 2, W / 2); });
    put('J', 420, (q, W) => { q.head(W - 120, 130, 110); q.bow([[W - 120, H - h, 'd'], [W - 120, 240, 'd'], [W / 2 - 30, h, 'l'], [T / 2, 215, 100]]); q.along(0, 110, 225, 80); });
    put('K', 570, (q, W) => { q.up(100); q.foot(100); q.head(100); q.lean(130, 262, W - 120, H - h); q.lean(W - 100, h, W / 2 - 34, 420); q.foot(W - 90); q.head(W - 112, 88, 82); });
    put('L', 450, (q, W) => { q.up(110); q.head(110, 100, 100); q.along(10, W, h); q.up(W - 37, h, 262); });
    put('M', 700, (q, W) => { q.up(100); q.up(W - 100); q.foot(100); q.foot(W - 100); q.along(8, 178, H - h); q.along(W - 178, W - 8, H - h); q.lean(150, H - h, W / 2, 90); q.lean(W - 150, H - h, W / 2, 90); });
    put('N', 600, (q, W) => { q.up(100); q.up(W - 100); q.foot(100); q.head(W - 100); q.along(8, 178, H - h); q.lean(140, H - h, W - 100, 10); });
    put('O', 560, (q, W, g) => g.ring(0, 0, W, H));
    put('P', 490, (q, W) => { q.up(100); q.bow(arch(16, W, 236, H, 100, 0.8)); q.foot(100, 90, 120); });
    put('Q', 560, (q, W, g) => { g.ring(0, 0, W, H); q.lean(W - 60, -120, W / 2 + 40, 190); q.along(W - 150, W + 30, -96, 90); });
    put('R', 560, (q, W) => { q.up(100); q.bow(arch(16, W - 60, 262, H, 100, 0.72)); q.foot(100); q.lean(W - 96, h, W / 2 - 10, 370); q.foot(W - 78, 84, 78); });
    put('S', 480, (q, W) => { q.bow([[W - 50, H - 185, 100], [W / 2, H - h, 'l'], [T / 2 + 8, H - 205, 'd'], [W / 2, mid - 10, -18], [W - T / 2, 200, 'd'], [W / 2, h, 'l'], [46, 185, 100]]); q.up(W - 48, H - 258, H - 75); q.up(40, 75, 258); });
    put('T', 540, (q, W) => { q.up(W / 2); q.along(0, W, H - h); q.foot(W / 2, 120); q.up(37, H - 250, H - h); q.up(W - 37, H - 250, H - h); });
    put('U', 570, (q, W) => { q.head(96); q.head(W - 96); q.bow([[96, H - h, 'd'], [96, 280, 'd'], [W / 2, h, 'r'], [W - 96, 280, 'u'], [W - 96, H - h, 'u']]); });
    put('V', 560, (q, W) => { q.head(92); q.head(W - 92); q.lean(W / 2, 20, 92, H - h); q.lean(W / 2, 20, W - 92, H - h); q.along(W / 2 - 80, W / 2 + 80, 60, 120); });
    put('W', 780, (q, W) => { q.head(92); q.head(W - 92); q.lean(W * 0.3, 20, 92, H - h); q.lean(W * 0.3, 20, W / 2, H - 60); q.lean(W * 0.7, 20, W / 2, H - 60); q.lean(W * 0.7, 20, W - 92, H - h); q.along(W * 0.3 - 72, W * 0.3 + 72, 60, 120); q.along(W * 0.7 - 72, W * 0.7 + 72, 60, 120); q.along(W / 2 - 84, W / 2 + 84, H - h); });
    put('X', 560, (q, W) => { q.lean(96, h, W - 96, H - h); q.lean(W - 96, h, 96, H - h); q.foot(92, 90); q.foot(W - 92, 90); q.head(96, 84); q.head(W - 96, 84); });
    put('Y', 550, (q, W) => { q.up(W / 2, 0, 330); q.foot(W / 2, 120); q.lean(W / 2, 290, 96, H - h); q.lean(W / 2, 290, W - 96, H - h); q.head(92); q.head(W - 92); });
    put('Z', 480, (q, W) => { q.along(6, W - 6, H - h); q.along(0, W, h); q.lean(80, h, W - 80, H - h, T * 1.1); q.up(43, H - 240, H - h); q.up(W - 37, h, 250); });
    put('0', 480, (q, W, g) => g.ring(0, 0, W, H)); put('1', 300, (q, W) => { q.up(W / 2 + 10); q.foot(W / 2 + 10, 130); q.along(20, W / 2 + 40, H - h); });
    put('2', 470, (q, W) => { q.bow([[40, H - 190, 80], [W / 2, H - h, 'r'], [W - T / 2 - 6, H - 215, 'd'], [60, 110, 225]]); q.along(0, W, h); q.along(8, 112, H - 212, 70); q.up(W - 37, h, 230); });
    put('3', 470, (q, W) => { q.bow([[40, H - 185, 80], [W / 2, H - h, 'r'], [W - 50, H - 200, 'd'], [W / 2 - 20, mid, 'l']]); q.bow([[W / 2 - 60, mid, 'r'], [W - T / 2, 210, 'd'], [W / 2, h, 'l'], [36, 190, 100]]); q.along(8, 112, H - 212, 70); q.along(0, 110, 212, 70); });
    put('4', 520, (q, W) => { q.up(W - 160); q.foot(W - 160, 120); q.lean(60, 250, W - 160, H - 10); q.along(0, W, 250, 120); });
    put('5', 470, (q, W) => { q.along(60, W - 30, H - h); q.up(97, 380, H - h); q.bow([[70, 360, 30], [W / 2, 470 - h * 0.6, 'r'], [W - T / 2, 235, 'd'], [W / 2, h, 'l'], [36, 190, 100]]); q.along(0, 110, 212, 70); });
    put('6', 490, (q, W, g) => { g.ring(0, 0, W, 440); q.bow([[W - 60, H - 170, 110], [W / 2 + 20, H - h, 'l'], [T / 2, 300, 'd'], [T / 2 + 4, 200, 'd']]); }); put('7', 460, (q, W) => { q.along(0, W, H - h); q.lean(150, 0, W - 50, H - h); q.up(37, H - 240, H - h); q.foot(150, 110); });
    put('8', 490, (q, W, g) => { g.ring(0, 0, W, 430); g.ring(26, 430 - S, W - 26, H); }); put('9', 490, (q, W, g) => { g.ring(0, H - 440, W, H); q.bow([[60, 170, -70], [W / 2 - 20, h, 'r'], [W - T / 2, 400, 'u'], [W - T / 2 - 4, 500, 'u']]); });
    put('&', 600, (q, W) => { q.bow([[W - 60, 330, 'd'], [W / 2 - 40, h, 'l'], [T / 2, 215, 'u'], [W / 2 - 20, 420, 40], [W / 2 + 60, H - 190, 'u'], [W / 2 - 60, H - 70, 'l'], [120, H - 200, 'd'], [W - 90, 60, -50]], { width: T * 1.2 }); q.foot(W - 60, 100, 60); q.along(W - 150, W + 20, 340, 100); q.along(W / 2 - 130, W / 2 + 10, H - 60, 118); });
    put('-', 240, (q, W) => q.along(0, W, 330, 120)); put('.', 130, (q, W) => q.along(0, W, 65, 130)); put('·', 130, (q, W) => q.along(0, W, 350, 130)); put(',', 130, (q, W) => { q.along(0, W, 65, 130); q.lean(20, -110, 90, 60, 60); }); put("'", 120, (q, W) => { q.along(0, W, H - 60, 120); q.lean(20, H - 230, 80, H - 60, 56); }, 24);
    // Open sides that would leave a hole.
    const id = (c) => `q${c.codePointAt(0)}`, close = [['AV', 92], ['VA', 92], ['AT', 80], ['TA', 80], ['AY', 80], ['YA', 80], ['LT', 96], ['LY', 84], ['LV', 80], ['PA', 72], ['FA', 72], ['AW', 70], ['WA', 70], ['TO', 26], ['OT', 26], ['OA', 22], ['AO', 22], ['RY', 18], ['RV', 18], ['RT', 14], ['YO', 40], ['VO', 34], ['OV', 34], ['LO', 24], ["L'", 90], ['P.', 90], ['T.', 90], ['Y.', 90], ['V.', 80]];
    return { glyphs, pairs: close.map(([[a, b], by]) => ({ left: id(a), right: id(b), by: -by })) };
}

/** Places for lamps on a letter, about `apart` from each other, [[x, y], ...]: in rows, and in each row shared out over every stroke it meets, so that a thin upright has one line of them down its middle. `contours` as set() gives them. */
export function bulbs(contours, apart) {
    const ys = contours.flat().map((p) => p[1]), y0 = Math.min(...ys), y1 = Math.max(...ys), rows = Math.max(1, Math.round((y1 - y0) / apart)), out = [];
    for (let j = 0; j < rows; j++) {
        const y = y0 + (j + 0.5) * (y1 - y0) / rows, meets = [];
        for (const c of contours) for (let i = 0; i < c.length; i++) { const [ax, ay] = c[i], [bx, by] = c[(i + 1) % c.length]; if ((ay > y) !== (by > y)) meets.push([ax + (y - ay) / (by - ay) * (bx - ax), by > ay ? 1 : -1]); }
        meets.sort((a, b) => a[0] - b[0]); let w = 0, from = 0;
        for (const [x, way] of meets) { if (w === 0) from = x; w += way; if (w === 0 && x - from > apart * 0.3) { const n = Math.max(1, Math.round((x - from) / apart)); for (let i = 0; i < n; i++) out.push([from + (x - from) * (i + 0.5) / n, y]); } }
    }
    return out;
}
