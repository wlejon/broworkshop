/**
 * A blackboard: what chalk leaves on it, and what is left when that is rubbed out.
 *
 *   const b = board({ wide: 1600, high: 900, per: 2.4 }), c = chalk({ seed: 3 });       // mm, cells to a mm
 *   b.lay(his.draw([...]), c);                                  // a way from hand.js; { from, to } as time goes, { hop: 13 } a dotted line
 *   c.snap();                                                   // broken: the new edge is thin and sharp, and wears wide again
 *   b.wipe(his.draw([...]), { pad: [46, 26], leaves: 0.2 });    // the side of the fist, over it once
 *   b.see({ at: [800, 450], wide: 1700, shadows: reaching(x, y) }, { width: 1920, height: 1080 });   // RGBA
 *
 * Slate is rough. Chalk leaves itself on what stands out, and in the pits only when it is pressed; its own face is rough too, which draws
 * streaks along the line. Rubbing takes the heights at once and the pits hardly, drags what it took along, and lays some of it down again:
 * that is the grey, and the ghost. Nothing is ever quite gone, and all that comes later is drawn on top of it.
 */
const dice = (s) => { s = (s * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, T = 1024, FACE = 64, LONG = 512;

/** Noise in a square of `n` that joins at its edges, each place an even share of 0 to 1; `soft` cells wide. */
function rough(n, soft, seed) {
    const rnd = dice(seed), a = Float32Array.from({ length: n * n }, () => rnd()), b = new Float32Array(n * n), m = n - 1, h = Math.ceil(soft * 2), w = Array.from({ length: 2 * h + 1 }, (_, i) => Math.exp(-0.5 * ((i - h) / soft) ** 2));
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0; for (let k = -h; k <= h; k++) s += a[y * n + (x + k & m)] * w[k + h]; b[y * n + x] = s; }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0; for (let k = -h; k <= h; k++) s += b[(y + k & m) * n + x] * w[k + h]; a[y * n + x] = s; }
    const order = Uint32Array.from(a.keys()).sort((p, q) => a[p] - a[q]); order.forEach((c, i) => { b[c] = i / order.length; }); return b;
}

export const COLOURS = { white: [0.88, 0.87, 0.83], yellow: [0.93, 0.72, 0.2] };

/** A stick of chalk. It wears where it touches: the line gets wider until the hand turns the stick, every `turn` mm or so. `lean` is how it is held (degrees), so that a line down that way is thinner than one across it. */
export function chalk({ colour = 'white', edge = 3.6, worn = 7.2, turn = 900, lean = 45, soft = 1, seed = 1 } = {}) {
    if (!COLOURS[colour]) throw new Error(`no chalk is '${colour}': ${Object.keys(COLOURS).join(', ')}`);
    const rnd = dice(seed * 17 + 5), face = rough(FACE * 8, 1.6, seed + 40), c = { colour, soft, lean: lean * Math.PI / 180, gone: 0, since: 0, edge, wide: edge, next: turn * (0.7 + 0.6 * rnd()), face };
    c.wear = (mm, press) => { c.gone += mm; c.since += mm * (0.4 + press); c.wide = c.edge + (worn - c.edge) * (1 - Math.exp(-c.since / (turn * 0.4))); };
    c.lift = () => { if (c.since > c.next) { c.since = 0; c.edge = edge * (0.8 + 0.5 * rnd()); c.wide = c.edge; c.next = turn * (0.7 + 0.6 * rnd()); } };
    c.snap = () => { c.since = 0; c.edge = edge * 0.55; c.wide = c.edge; };
    return c;
}

export function board({ wide = 1600, high = 900, per = 2.4, seed = 1 } = {}) {
    const W = Math.round(wide * per), H = Math.round(high * per), n = W * H, white = new Float32Array(n), yellow = new Float32Array(n), was = new Float32Array(n), last = new Float32Array(n).fill(-1e4), grain = rough(T, 0.42 * per, seed + 3), slow = rough(256, 9, seed + 9), rnd = dice(seed * 7 + 2);
    const at = (x, y) => grain[(y & T - 1) * T + (x & T - 1)];
    /** What the way `w` leaves between two of its seconds. `clock` is the board's time at its second 0; `hop` mm: the chalk is pushed and hops, a dot each. Gives nothing: look with see(). */
    function lay(w, stick, { from = 0, to = w.seconds, clock = 0, hop = 0 } = {}) {
        const a = Math.max(1, Math.ceil(from / w.step)), b = Math.min(w.x.length - 1, Math.ceil(to / w.step) - 1), into = stick.colour === 'white' ? white : yellow, other = into === white ? yellow : white;
        for (let i = a; i <= b; i++) {
            const p = Math.min(w.press[i], w.press[i - 1]); if (!p) { if (w.press[i - 1]) stick.lift(); continue; }
            const X0 = w.x[i - 1], Y0 = w.y[i - 1], dX = w.x[i] - X0, dY = w.y[i] - Y0, went = Math.hypot(dX, dY), now = Math.fround(clock + i * w.step), parts = hop ? Math.max(1, Math.ceil(went / 1.2)) : 1;
            for (let q = 0; q < parts; q++) {
                const s0 = stick.gone; let push = p; stick.wear(went / parts, p);
                // Pushed, it catches, bends the fingers, and jumps: hard where it lands, then gone.
                if (hop) { const u = (s0 / hop) % 1; if (u > 0.46) continue; push = Math.min(1, p * (1.35 - 0.9 * u)); }
                stroke(X0 + dX * q / parts, Y0 + dY * q / parts, X0 + dX * (q + 1) / parts, Y0 + dY * (q + 1) / parts, push, went / w.step, s0, now, stick, into, other);
            }
            if (rnd() < went * p * 0.10) fall(w.x[i], w.y[i], into, 1 + Math.floor(rnd() * 3));
        }
    }
    function stroke(x0, y0, x1, y1, p, fast, gone, now, stick, into, other) {
        const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), turn = l > 1e-4 ? Math.atan2(dy, dx) - stick.lean : Math.PI / 2, r = stick.wide / 2 * Math.hypot(1.2 * Math.sin(turn), 0.72 * Math.cos(turn)) * (0.75 + 0.35 * p), ux = l > 1e-4 ? dx / l : 1, uy = l > 1e-4 ? dy / l : 0;
        // The harder, the deeper; the faster, the more it flies over.
        const deep = clamp((0.34 + 0.62 * p) * (1 - 0.3 * clamp(fast / 1800)) * stick.soft, 0, 1.08), R = r * per, ax = x0 * per, ay = y0 * per, L = l * per, gx = Math.floor(gone / 1.1), face = stick.face, S = FACE * 8;
        const X0 = Math.max(0, Math.floor(Math.min(ax, x1 * per) - R - 1)), X1 = Math.min(W - 1, Math.ceil(Math.max(ax, x1 * per) + R + 1)), Y0 = Math.max(0, Math.floor(Math.min(ay, y1 * per) - R - 1)), Y1 = Math.min(H - 1, Math.ceil(Math.max(ay, y1 * per) + R + 1));
        for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
            const px = x - ax, py = y - ay, along = px * ux + py * uy, u = along < 0 ? 0 : along > L ? L : along, across = py * ux - px * uy, d = Math.hypot(px - u * ux, py - u * uy); if (d > R + 0.7) continue;
            const c = y * W + x, v = across / R, streak = face[(((v + 1) * 30 | 0) + 64 & S - 1) * S + ((gx + along / per / 1.1) / 9 & S - 1)], edge = 1 - 0.55 * Math.max(0, v * v) ** 1.5, reach = deep * edge * (0.62 + 0.62 * streak), g = grain[(y & T - 1) * T + (x & T - 1)];
            // On a height, all of it; deeper in, less; in the pits a little powder.
            const t = Math.max(Math.min(0.97, (g - 1 + reach) * 3.2), 0.16 * p * edge) * Math.min(1, R + 0.7 - d);
            if (now - last[c] > 0.18 || now < last[c]) was[c] = into[c]; last[c] = now;
            const full = was[c] + (1 - was[c]) * t; if (full > into[c]) { into[c] = full; other[c] = Math.min(other[c], 1 - full * 0.85); }
        }
    }
    /** Dust that comes loose falls, and some of it catches on the way. */
    function fall(x, y, into, many, much = 1) { for (let k = 0; k < many; k++) { const X = Math.round((x + (rnd() + rnd() - 1) * 5) * per), Y = Math.round((y - 90 * Math.log(1 - 0.98 * rnd())) * per); if (X < 1 || X >= W - 1 || Y < 0 || Y >= H - 1) continue; const c = Y * W + X, v = (0.12 + 0.3 * rnd() ** 2) * much; into[c] = Math.min(1, into[c] + v); if (rnd() < 0.5) into[c + W] = Math.min(1, into[c + W] + v * 0.6); } }

    /** Rubbed over along the way `w` by a pad `pad` mm long and broad to each side of its middle, `turn` degrees: the side of a fist [46, 26], a thumb [11, 13], a felt [75, 28]. Of what was there one going-over leaves `leaves`, more if it hardly presses. */
    function wipe(w, { from = 0, to = w.seconds, clock = 0, pad = [46, 26], turn = 0, leaves = 0.2, drags = 0.4 } = {}) {
        const a = Math.max(1, Math.ceil(from / w.step)), b = Math.min(w.x.length - 1, Math.ceil(to / w.step) - 1), A = pad[0] * per, B = pad[1] * per, big = Math.ceil(Math.max(A, B)), lanes = big * 2 + 3, load = w.load ??= [new Float32Array(lanes), new Float32Array(lanes)], cs = Math.cos(turn * Math.PI / 180), sn = Math.sin(turn * Math.PI / 180), skin = Float32Array.from({ length: lanes }, (_, i) => dice(i + 77)()), lets = 1 / (90 * 2 * Math.max(A, B) * 0.8);
        let X = null, Y = 0;
        for (let i = a; i <= b; i++) {
            const p = w.press[i]; if (!p) { X = null; continue; } if (X === null) { X = w.x[i - 1]; Y = w.y[i - 1]; } const far = Math.hypot(w.x[i] - X, w.y[i] - Y); if (far < 1.6) continue;
            for (let n = Math.ceil(far / 3.5); n > 0; n--) rubs(i, p, (w.x[i] - X) / n, (w.y[i] - Y) / n); // (A quick hand goes a long way in a moment, and rubs all of it.)
        }
        function rubs(i, p, dx, dy) {
            const l = Math.hypot(dx, dy); X += dx; Y += dy; const ux = dx / l, uy = dy / l, mx = X * per, my = Y * per, now = Math.fround(clock + i * w.step), x0 = Math.max(0, Math.floor(mx - big)), x1 = Math.min(W - 1, Math.ceil(mx + big)), y0 = Math.max(0, Math.floor(my - big)), y1 = Math.min(H - 1, Math.ceil(my + big)), rub = l * (0.35 + 0.9 * p) / Math.min(pad[0], pad[1]);
            for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
                const px = x - mx, py = y - my, e = Math.hypot((px * cs + py * sn) / A, (py * cs - px * sn) / B); if (e >= 1) continue;
                const c = y * W + x, g = grain[(y & T - 1) * T + (x & T - 1)], lane = Math.round(py * ux - px * uy) + big + 1, firm = Math.min(1, (1 - e) * 3) * (0.55 + 0.9 * skin[lane]), k = 1 - Math.exp(-rub * firm * (0.25 + 5 * g)); if (now - last[c] > 0.12 || now < last[c]) was[c] = white[c] + yellow[c]; last[c] = now;
                const rest = was[c] * leaves * (1.5 - g), all = white[c] + yellow[c]; for (let q = 0; q < 2; q++) { const D = q ? yellow : white, L = load[q]; if (all > rest) { const off = D[c] * (1 - rest / all) * k; D[c] -= off; L[lane] += off * drags; } const on = L[lane] * l * firm * (0.4 + 1.2 * g) * lets; if (on > 1e-6 && e > 0.2) { D[c] = Math.min(1, D[c] + on); L[lane] -= on; } } // (All of it is gone from the hand some 10 cm on.)
            }
            if (rnd() < l * 0.05) fall(X + (rnd() - 0.5) * pad[0], Y + pad[1], white, 1, 0.5);
        }
    }

    /**
     * The board as an eye sees it: `at` its middle (mm) and `wide` how much of it. `lamp` where the light is strongest, `fades` how far it reaches (mm), `open` 0 to 1 of it on.
     * `shadows` from reaching() or rubbing(): what is held before the board. Beyond its edges is its frame and a ledge.
     */
    function see({ at: [cx, cy] = [wide / 2, high / 2], wide: view = wide, lamp = [wide * 0.3, high * 0.12], fades = 1250, open = 1, shadows = null, slate = [0.021, 0.027, 0.025] } = {}, { width = 1920, height = 1080, into = new Uint8ClampedArray(width * height * 4) } = {}) {
        const mm = view / width, X0 = cx - view / 2, Y0 = cy - height * mm / 2, taps = Math.max(1, Math.round(mm * per)), q = 8, sw = Math.ceil(width / q) + 2, sh = Math.ceil(height / q) + 2, dim = new Float32Array(sw * sh).fill(1);
        if (shadows) for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) dim[j * sw + i] = 1 - 0.68 * shadows(X0 + i * q * mm, Y0 + j * q * mm);
        const [wr, wg, wb] = COLOURS.white, [yr, yg, yb] = COLOURS.yellow, curve = (v) => { v *= 1.25; v = v * (2.51 * v + 0.03) / (v * (2.43 * v + 0.59) + 0.14); return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055); }, table = Uint8Array.from({ length: 4096 }, (_, i) => Math.round(curve(i / 4095 * 1.6))), tone = (v) => table[Math.min(4095, v / 1.6 * 4095 | 0)];
        for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
            const x = X0 + (i + 0.5) * mm, y = Y0 + (j + 0.5) * mm, o = (j * width + i) * 4, fi = i / q, fj = j / q, ii = fi | 0, jj = fj | 0, u = fi - ii, v = fj - jj, m = jj * sw + ii, sun = ((dim[m] * (1 - u) + dim[m + 1] * u) * (1 - v) + (dim[m + sw] * (1 - u) + dim[m + sw + 1] * u) * v), far = ((x - lamp[0]) ** 2 + (y - lamp[1]) ** 2) / (fades * fades), lit = open * (sun * 1.02 / (1 + 1.5 * far) + 0.05); let r, g, b;
            if (x >= 0 && y >= 0 && x < wide && y < high) {
                let w = 0, k = 0, gr = 0, n = 0; if (taps > 1) { const bx = Math.floor((x - mm / 2) * per + 0.5), by = Math.floor((y - mm / 2) * per + 0.5); for (let ty = 0; ty < taps; ty++) for (let tx = 0; tx < taps; tx++) { const a = clamp(bx + tx, 0, W - 1), c = clamp(by + ty, 0, H - 1), e = c * W + a; w += white[e]; k += yellow[e]; gr += at(a, c); n++; } w /= n; k /= n; gr /= n; }
                else { const a = clamp(x * per - 0.5, 0, W - 1.001), c = clamp(y * per - 0.5, 0, H - 1.001), ax = a | 0, cy2 = c | 0, fu = a - ax, fv = c - cy2, e = cy2 * W + ax, f = (D) => (D[e] * (1 - fu) + D[e + 1] * fu) * (1 - fv) + (D[e + W] * (1 - fu) + D[e + W + 1] * fu) * fv; w = f(white); k = f(yellow); gr = (at(ax, cy2) * (1 - fu) + at(ax + 1, cy2) * fu) * (1 - fv) + (at(ax, cy2 + 1) * (1 - fu) + at(ax + 1, cy2 + 1) * fu) * fv; }
                const all = Math.min(1, w + k), s = (1 - all) * (0.7 + 0.35 * gr + 0.5 * slow[(y / 7 & 255) * 256 + (x / 7 & 255)]), edge = Math.min(1, 0.35 + Math.min(x, y, wide - x, high - y) / 14), t = lit * edge, d = all / (w + k || 1);
                r = (slate[0] * s + (wr * w + yr * k) * d) * t; g = (slate[1] * s + (wg * w + yg * k) * d) * t; b = (slate[2] * s + (wb * w + yb * k) * d) * t;
            } else { // The frame: oak, dark with hands; under the board a ledge, white with dust.
                const down = y >= high, dep = down ? y - high : Math.max(-x, x - wide, -y), flat = down || y < 0, sx = flat ? x : y, sy = flat ? y : x, fib = grain[((sy * 1.7 | 0) & T - 1) * T + ((sx * 0.03 | 0) & T - 1)] * 0.6 + grain[((sy * 0.6 + 4 * slow[((sx / 60 | 0) & 255)] | 0) & T - 1) * T + ((sx * 0.011 | 0) & T - 1)] * 0.4, ledge = down && dep < 34, wall = dep > 74;
                const k = wall ? 0.05 : (0.075 + 0.1 * fib) * (dep < 3 ? 0.35 : dep > 70 ? 0.5 : 1) * (ledge ? 1.5 : 1), dust = ledge && dep > 3 ? 0.14 * slow[((dep / 5 | 0) & 255) * 256 + ((x / 11 | 0) & 255)] ** 2 : 0; r = (k * (wall ? 0.9 : 1.35) + dust) * lit; g = (k * (wall ? 0.95 : 0.8) + dust) * lit; b = (k * (wall ? 0.85 : 0.42) + dust) * lit;
            }
            into[o] = tone(r); into[o + 1] = tone(g); into[o + 2] = tone(b * 0.96); into[o + 3] = 255;
        }
        return into;
    }
    return { wide, high, per, W, H, white, yellow, lay, wipe, fall: (x, y, many, much) => fall(x, y, white, many, much), see };
}

/** A shadow of things before the board: each [x0, y0, r0, h0, x1, y1, r1, h1], a limb from one round end to the other, `h` mm off it. The light comes from above and the left; the further off, the softer. */
export function shadow(limbs, { slant = [0.34, 0.27], away = [0, 0, 0] } = {}) {
    const L = limbs.map(([ax, ay, ar, ah, bx, by, br, bh]) => { const f = (x, y, r, h) => { h += away[2]; return [x + away[0] + h * slant[0], y + away[1] + h * slant[1], r, 1.2 + h * 0.09]; }; return [...f(ax, ay, ar, ah), ...f(bx, by, br, bh)]; }), box = L.reduce((b, [ax, ay, ar, as, bx, by, br, bs]) => { const m = Math.max(ar, br) + Math.max(as, bs); return [Math.min(b[0], ax - m, bx - m), Math.min(b[1], ay - m, by - m), Math.max(b[2], ax + m, bx + m), Math.max(b[3], ay + m, by + m)]; }, [1e9, 1e9, -1e9, -1e9]);
    return (x, y) => { if (x < box[0] || y < box[1] || x > box[2] || y > box[3]) return 0; let clear = 1; for (const [ax, ay, ar, as, bx, by, br, bs] of L) { const dx = bx - ax, dy = by - ay, u = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)), d = Math.hypot(x - ax - u * dx, y - ay - u * dy), s = as + (bs - as) * u, t = clamp((ar + (br - ar) * u + s - d) / (2 * s)); clear = Math.min(clear, 1 - t * t * (3 - 2 * t)); } return 1 - clear; };
}
const arm = (x, y, h, k) => [[x, y, 27, h, x + 60 * k, y + 70 * k, 27, h + 10], [x + 60 * k, y + 70 * k, 30, h + 10, x + 330 * k, y + 400 * k, 52, h + 110], [x + 330 * k, y + 400 * k, 60, h + 110, x + 420 * k, y + 900 * k, 90, h + 190]];
/** The shadow of a right hand that holds chalk to the board at (x, y), or `off` mm from it; `long` the stick. */
export const reaching = (x, y, { off = 0, long = 55 } = {}) => { const k = long / 55; return shadow([[0, 0, 4.5, 2, 36 * k, 30 * k, 5, 46 * k], [14, 6, 8, 26, 50, 4, 9.5, 52], [50, 4, 10, 52, 92, 34, 12, 58], [18, 27, 9, 22, 56, 54, 11, 46], [56, 54, 11, 46, 92, 72, 14, 50], [40, 30, 9, 40, 90, 48, 12, 56], [62, 52, 10, 32, 100, 66, 14, 44], [92, 46, 26, 52, 118, 80, 31, 52], ...arm(118, 82, 54, 1)], { away: [x, y, off] }); };
/** The shadow of a fist laid on its side to rub at (x, y), or `off` mm from it. */
export const rubbing = (x, y, { off = 0 } = {}) => shadow([[-37, 14, 11, 12, 22, 12, 18, 20], [-43, -8, 11.5, 26, 16, -4, 16, 30], [-40, -30, 11, 42, 14, -22, 15, 44], [-28, -49, 9.5, 56, 22, -34, 13, 54], [-14, -58, 8, 66, 34, -30, 14, 58], [20, -8, 27, 34, 58, 36, 27, 40], ...arm(58, 38, 40, 1)], { away: [x, y, off] });
/** The shadow of a hand of which one finger lies on the board at (x, y): it points, taps, or rubs a small thing out. */
export const pointing = (x, y, { off = 0 } = {}) => shadow([[0, 0, 7, 5, 34, 14, 9, 30], [34, 14, 9, 30, 78, 40, 12, 52], [52, 46, 11, 44, 92, 62, 15, 52], [56, 62, 10, 36, 96, 76, 15, 48], [84, 48, 26, 52, 118, 82, 31, 54], ...arm(118, 82, 54, 1)], { away: [x, y, off] });
