/**
 * Paper, cut: a sheet drawn with a canvas's own tools, where what is filled is paper and what is not is a hole.
 *
 *   const moon = cut({ box: [-4, -4, 4, 4], draw(g) { g.fillStyle = '#e8dcc0'; g.disc(0, 0, 3.5); g.out(() => g.disc(1, 1, 0.6)); } });
 *
 * Centimetres, y up, 0, 0 wherever the piece is to be held or turned. Colours are the papers': a second one filled over the first is
 * paper glued on. `tissue` draws thin paper glued on behind, seen in the holes and lit through.
 */
const css = (v, a = 1) => `rgba(${v.map((x) => Math.round(x * 255)).join(',')},${a})`;

/** How far every cell is from the nearest that is `on` (Felzenszwalb and Huttenlocher), and which that is. */
function nearest(on, W, H) {
    const big = 1e12, f = new Float64Array(W * H), who = new Int32Array(W * H); for (let i = 0; i < f.length; i++) { f[i] = on(i) ? 0 : big; who[i] = i; }
    const m = Math.max(W, H), v = new Int32Array(m), z = new Float64Array(m + 1), row = new Float64Array(m), own = new Int32Array(m);
    const pass = (n, at) => {
        for (let q = 0; q < n; q++) { row[q] = f[at(q)]; own[q] = who[at(q)]; } let k = 0; v[0] = 0; z[0] = -big; z[1] = big;
        for (let q = 1; q < n; q++) { let s; do { const p = v[k]; s = (row[q] + q * q - row[p] - p * p) / (2 * q - 2 * p); } while (s <= z[k] && --k >= 0); k++; v[k] = q; z[k] = s; z[k + 1] = big; }
        for (let q = 0, j = 0; q < n; q++) { while (z[j + 1] < q) j++; const p = v[j]; f[at(q)] = (q - p) ** 2 + row[p]; who[at(q)] = own[p]; }
    };
    for (let x = 0; x < W; x++) pass(H, (q) => q * W + x); for (let y = 0; y < H; y++) pass(W, (q) => y * W + q);
    return { far: f, who };
}

/** What is added to a canvas's context for cutting. */
function tools(g) {
    return Object.assign(g, {
        disc(x, y, r) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); },
        /** A shape through points, a third number is a corner: smooth between them. */
        shape(points, { closed = true, fill = true } = {}) {
            const n = points.length, at = (i) => points[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))], tan = (i) => { const p = at(i); if (p[2] || !closed && (i === 0 || i === n - 1)) return [0, 0]; const a = at(i - 1), b = at(i + 1); return [(b[0] - a[0]) / 6, (b[1] - a[1]) / 6]; };
            g.beginPath(); g.moveTo(at(0)[0], at(0)[1]); for (let i = 0; i < (closed ? n : n - 1); i++) { const a = at(i), b = at(i + 1), s = tan(i), e = tan(i + 1); g.bezierCurveTo(a[0] + s[0], a[1] + s[1], b[0] - e[0], b[1] - e[1], b[0], b[1]); } if (fill) g.fill(); else g.stroke();
        },
        /** Cut out what `draw` fills. */
        out(draw) { g.save(); g.globalCompositeOperation = 'destination-out'; draw(g); g.restore(); },
        /** Letters, `size` high, their middle at x, on the line y. */
        letters(text, x, y, size, font = 'Georgia', { align = 'center', weight = 'bold', gap = 0 } = {}) { g.save(); g.translate(x, y); g.scale(size / 100, -size / 100); g.font = `${weight} 100px ${font}`; g.textAlign = align; g.letterSpacing = `${gap * 100}px`; g.fillText(text, 0, 0); g.restore(); },
    });
}

/**
 * `box` [left, foot, right, top] is the sheet it is cut from; `per` cells to a cm; `thick` (cm; card is 0.05); `through` how much light comes
 * through, 0 card, 0.12 writing paper, 0.5 tissue; `curl` how far it is from flat (cm); `core` the colour inside, seen at the cut.
 */
export function cut({ box, per = 24, thick = 0.05, through = 0.08, curl = 0.05, core = [0.86, 0.83, 0.76], draw, tissue = null }) {
    const [x0, y0, x1, y1] = box; if (!(x1 > x0 && y1 > y0)) throw new Error(`cut: a box goes from its lower left to its upper right corner, not ${box.join(', ')}`);
    const W = Math.ceil((x1 - x0) * per) + 2, H = Math.ceil((y1 - y0) * per) + 2, sheet = (f) => { const cv = new OffscreenCanvas(W, H), g = cv.getContext('2d', { willReadFrequently: true }); g.translate(1, H - 1); g.scale(per, -per); g.translate(-x0, -y0); g.lineCap = g.lineJoin = 'round'; f(tools(g)); return g.getImageData(0, 0, W, H).data; };
    const a = sheet(draw), t = tissue && sheet(tissue), edge = new Float32Array(W * H), face = new Uint32Array(W * H), back = new Uint32Array(W * H), is = (i) => a[i * 4 + 3] > 127;
    // Signed, in cm: over 0 on paper. At the edge itself what the canvas covered of the cell says where it runs.
    const { far: off, who } = nearest(is, W, H), { far: into } = nearest((i) => !is(i), W, H); let paper = 0;
    for (let i = 0; i < edge.length; i++) {
        const cover = a[i * 4 + 3] / 255, d = is(i) ? Math.sqrt(into[i]) - 0.5 : 0.5 - Math.sqrt(off[i]); edge[i] = Math.max(-1e3, Math.min(1e3, Math.abs(d) < 1.01 && cover > 0.004 && cover < 0.996 ? cover - 0.5 : d)) / per; if (is(i)) paper++;
        const c = (is(i) ? i : who[i]) * 4; face[i] = a[c] | a[c + 1] << 8 | a[c + 2] << 16; if (t) back[i] = (t[i * 4] | t[i * 4 + 1] << 8 | t[i * 4 + 2] << 16 | t[i * 4 + 3] << 24) >>> 0;
    }
    if (!paper && !t) throw new Error('cut: nothing is left of this sheet: what is filled inside the box is paper');
    return { box, per, W, H, x0: x0 - 1 / per, y1: y0 + (H - 1) / per, thick, through, curl, core, edge, face, back, tissue: !!t, area: paper / per / per };
}

/** A plain strip, for sticks and strings. */
export const strip = (wide, long, colour = [0.05, 0.045, 0.04], more = {}) => cut({ box: [-wide / 2, -long, wide / 2, 0], per: 12, through: 0, curl: 0, draw(g) { g.fillStyle = css(colour); g.fillRect(-wide / 2, -long, wide, long); }, ...more });
