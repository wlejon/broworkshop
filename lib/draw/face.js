// face.js — a face near enough to read: a skin that muscles pull, on a head that turns.
//
//   import { createFace } from '/lib/draw/face.js';
//   const her = createFace({ age: 0.8, colors: { skin: '#f0c9ab' } });
//   her.draw(ctx, { smile: [0.9, 0.5], cheek: 0.7, look: [0.3, 0], yaw: 0.2 }, { x: 900, y: 560, scale: 1.6, seed: drawing });
//   her.place(pose, [x, y], how)                      // where on the page a place on her skin has got to
//
// A pose is how hard each muscle pulls, 0 to 1 (more is a caricature), one number or one for
// each side of the page, [left, right]: a face that means it is nearly even, one that does not is not.
//   innerUp  the brows' inner ends up: worry, grief, pity      outerUp  their outer ends: surprise
//   knit     brows down and together                           wide     the upper lids up
//   tight    the lids narrowed                                 cheek    cheeks up under the eyes: a smile that is meant
//   nose     the nose wrinkled, the upper lip up               smile    the lips' ends up and out
//   sad      the lips' ends down                               stretch  the lips' ends straight out
//   pucker   the lips' ends in                                 press    the lips thin, held shut
//   bite     the lower lip drawn in                            chin     the chin up, the lower lip with it
//   part     the lips apart                                    jaw      the jaw down
//   shut     the eyes shut, 1 quite
// And `look` [x, y] where the eyes go, -1 to 1, with `size` the pupils' (1 as usual) and `wet` 0 to 1
// tears in them; `yaw`, `pitch` and `roll` the head's (radians: to the right of the page, down, clockwise).
//
// Lengths are the face's own: the eyes at y 0, the chin near 205, the cheeks 140 out. What is drawn on
// the skin goes where the muscles take it, and the skin is a surface with a nose, sockets and cheeks:
// its outline and its shading are that surface's, so a smile rounds the cheek at the side of the head as well.
import { chance, even, fill, handLine, ink, waver } from './line.js';

/** Where each muscle is fixed in the skin of the right half, the way it pulls, and how far around it is felt. */
const PULLS = {
    innerUp: [[[26, -56], [1, -24], [30, 27]]],
    outerUp: [[[90, -56], [0, -22], [38, 27]]],
    knit: [[[32, -46], [-13, 17], [34, 24]], [[70, -46], [-4, 7], [30, 24]]],
    cheek: [[[78, 44], [0, -13], [46, 26]]],
    nose: [[[20, 62], [2, -8], [18, 24]], [[24, 108], [1, -9], [24, 16]]],
    smile: [[[46, 128], [23, -21], [30, 30]], [[86, 70], [7, -13], [38, 34]]],
    sad: [[[46, 128], [3, 15], [24, 26]]],
    stretch: [[[46, 128], [15, 2], [28, 26]]],
    pucker: [[[46, 128], [-19, 0], [30, 26]]],
    chin: [[[0, 172], [0, -11], [44, 24]]],
};
/** What stands out of the round of the head: [x, y, out, wide, tall], and the muscles that make more of it. */
const FORMS = [
    [0, 30, 20, 13, 34], [0, 68, 34, 17, 17], [0, 74, 10, 34, 13],
    [48, -34, 9, 40, 14], [52, 4, -15, 26, 17], [84, 52, 9, 30, 26, { cheek: 9, smile: 11 }],
    [0, 122, 13, 48, 24, { pucker: 9 }], [0, 178, 13, 32, 18, { chin: 4 }], [104, 128, -5, 26, 34],
];
/** Creases of the right half: which way they lie, what an age of 1 has at rest, and what draws them. */
const CREASES = [
    { line: [[8, -82], [40, -87], [78, -82], [98, -72]], age: 0.35, by: { innerUp: 0.7, outerUp: 0.6 } },
    { line: [[6, -101], [42, -106], [84, -98]], age: 0.35, by: { innerUp: 0.6, outerUp: 0.6 } },
    { line: [[10, -118], [40, -122], [70, -116]], age: 0.2, by: { innerUp: 0.4, outerUp: 0.5 } },
    { line: [[12, -66], [8, -52], [10, -38]], age: 0.16, by: { knit: 0.95 } },
    { line: [[10, -24], [16, -18], [18, -10]], age: 0.05, by: { nose: 0.9 } },
    { line: [[102, -8], [116, -16], [126, -20]], age: 0.3, by: { cheek: 0.8, smile: 0.1 } },
    { line: [[104, 2], [118, 2], [129, 0]], age: 0.36, by: { cheek: 0.9, smile: 0.1 } },
    { line: [[101, 11], [114, 17], [124, 21]], age: 0.24, by: { cheek: 0.8, smile: 0.1 } },
    { line: [[32, 24], [50, 33], [72, 32], [88, 23]], age: 0.42, by: { cheek: 0.5, tight: 0.4 } },
    { line: [[36, 34], [52, 43], [70, 43]], age: 0.18, by: {} },
    { line: [[27, 76], [42, 92], [54, 110], [59, 128]], age: 0.5, by: { smile: 0.75, nose: 0.6, cheek: 0.1 } },
    { line: [[53, 138], [57, 150], [54, 164]], age: 0.34, by: { sad: 0.7, smile: -0.2 } },
    { line: [[66, 112], [73, 126], [69, 142]], age: 0, by: { smile: 0.55, stretch: 0.4 } },
    { line: [[2, 153], [16, 155], [26, 161]], age: 0.22, by: { chin: 0.8, sad: 0.2 } },
];
const COLORS = { skin: '#f1c8aa', shade: '#b86f63', blush: '#e58c78', lips: '#c4736a', inside: '#6d2a30', teeth: '#fbf4e6', tongue: '#c9676b', white: '#fdf8ee', iris: '#6b8f8a', brow: '#8d8076', ink: '#4a2c2a' };
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
const bell = (u, v) => Math.exp(-0.5 * (u * u + v * v));

/** `age` 0 to 1 is how many creases she has at rest; `eye` half an eye's width; `width` the line's; `middle` where the head turns about. */
export function createFace({ age = 0.3, eye = 29, width = 3.4, half = 154, colors = {}, middle = [0, 150, -70], far = 1500, brow = 1 } = {}) {
    const C = { ...COLORS, ...colors };
    /** How hard a muscle pulls on a side, 0 the left of the page and 1 the right. */
    const pull = (pose, name, side) => { const v = pose[name] ?? 0; return Array.isArray(v) ? v[side] : v; };
    /** The same at an x of the skin: at the middle, half of each. */
    const at = (pose, name, x) => { const v = pose[name] ?? 0; return Array.isArray(v) ? mix(v[0], v[1], smooth(-16, 16, x)) : v; };
    const both = (pose, name) => (pull(pose, name, 0) + pull(pose, name, 1)) / 2;

    /** How far the skin at x, y is moved. */
    function moved(pose, x, y) {
        let dx = 0, dy = 0;
        for (const name in PULLS) {
            const v = pose[name];
            if (!v) continue;
            for (const s of [-1, 1]) {
                const a = pull(pose, name, s < 0 ? 0 : 1);
                if (a) for (const [[cx, cy], [px, py], [wx, wy]] of PULLS[name]) { const k = a * bell((x * s - cx) / wx, (y - cy) / wy) * (cx ? 1 : 0.5); dx += s * px * k; dy += py * k; }
            }
        }
        // The jaw takes all that is under the lips, and the cheeks some of the way.
        // (Third, the height without it: how near a place is goes by that, as the bone goes too.)
        const jaw = 44 * (pose.jaw ?? 0) * smooth(96, 158, y) * (1 - 0.45 * smooth(70, 130, Math.abs(x)));
        return [x + dx, y + dy + jaw, y + dy];
    }
    /** Half as wide as the head is at a height, and how deep. */
    const across = (y) => { const v = y < 30 ? (30 - y) / 262 : (y - 30) / 184; return half * (y < 30 ? Math.sqrt(Math.max(0, 1 - v ** 2.3)) : (1 - 0.3 * v ** 2.2) * Math.sqrt(Math.max(0, 1 - v ** 3.2))); };
    /** The surface: how near the viewer the skin is at a place, by the muscles as they are. */
    function near(pose, x, y) {
        const w = across(y) || 1e-3, u = Math.min(1, Math.abs(x) / w);
        let z = 128 * Math.sqrt(Math.max(0, 1 - Math.abs((y - 10) / 224) ** 2.6)) * Math.sqrt(Math.max(0, 1 - u ** 2.5));
        const flat = 1 - u ** 6;
        for (const [fx, fy, out, wide, tall, more] of FORMS) {
            for (const s of fx ? [-1, 1] : [0]) {
                let k = out;
                if (more) for (const name in more) k += more[name] * (s ? pull(pose, name, s < 0 ? 0 : 1) : both(pose, name));
                z += k * flat * bell((x - s * fx) / wide, (y - fy) / tall);
            }
        }
        return z;
    }
    /** Turned with the head and seen from the front: [x, y, how near]. */
    function turner(pose, { x = 0, y = 0, scale = 1 } = {}) {
        const [sy, cy] = [Math.sin(pose.yaw ?? 0), Math.cos(pose.yaw ?? 0)], [sp, cp] = [Math.sin(pose.pitch ?? 0), Math.cos(pose.pitch ?? 0)], [sr, cr] = [Math.sin(pose.roll ?? 0), Math.cos(pose.roll ?? 0)];
        return (px, py, pz) => {
            let u = px - middle[0], v = py - middle[1], w = pz - middle[2];
            [u, w] = [u * cy + w * sy, w * cy - u * sy];
            [v, w] = [v * cp + w * sp, w * cp - v * sp];
            [u, v] = [u * cr - v * sr, v * cr + u * sr];
            const k = scale * far / (far - w);
            return [x + (u + middle[0]) * k, y + (v + middle[1]) * k, w];
        };
    }
    /** A place on the skin at rest, given as the muscles and the head have it on the page. */
    function skin(pose, how) {
        const turn = turner(pose, how);
        return (x, y, out = 0) => { const [u, v, rest] = moved(pose, x, y); return turn(u, v, near(pose, u, rest) + out); };
    }

    // The surface as a net, for its outline and its shading.
    const NX = 56, NY = 72;
    function net(pose, how) {
        const turn = turner(pose, how), points = [];
        for (let j = 0; j <= NY; j++) {
            const y0 = -9 + 222.6 * Math.sin((j / NY - 0.5) * Math.PI), w = across(y0);
            for (let i = 0; i <= NX; i++) {
                const a = (i / NX * 2 - 1) * Math.PI / 2, [x, y, rest] = moved(pose, w * Math.sin(a), y0);
                points.push(turn(x, y, near(pose, x, rest)));
            }
        }
        return points;
    }
    /** The farthest the net reaches each way from the middle of the face. */
    function outline(points, [cx, cy]) {
        const N = 150, r = new Float32Array(N);
        for (const [x, y] of points) { const a = Math.atan2(y - cy, x - cx) / (2 * Math.PI) * N + N, d = Math.hypot(x - cx, y - cy), i = Math.floor(a), f = a - i; for (const k of f < 0.5 ? [i - 1, i] : [i, i + 1]) r[k % N] = Math.max(r[k % N], d); }
        let q = Array.from(r);
        for (let k = 0; k < 3; k++) q = q.map((v, i) => (q[(i + N - 1) % N] + 2 * v + q[(i + 1) % N]) / 4);
        return q.map((d, i) => { const a = (i + 0.5) / N * 2 * Math.PI; return [cx + d * Math.cos(a), cy + d * Math.sin(a)]; });
    }

    // Shading: how far each small square of the net faces away from the light, laid on as one wash.
    const small = document.createElement('canvas');
    function shading(ctx, points, box, { light = [-0.62, -0.5, 0.6], shade = 0.5 }) {
        const w = small.width = 180, h = small.height = Math.max(8, Math.round(180 * (box[3] - box[1]) / (box[2] - box[0]))), g = small.getContext('2d');
        const im = g.createImageData(w, h), deep = new Float32Array(w * h).fill(-1e9), dark = new Float32Array(w * h), l = Math.hypot(...light), k = (w - 1) / (box[2] - box[0]);
        const color = [1, 3, 5].map((i) => parseInt(C.shade.slice(i, i + 2), 16)), row = NX + 1;
        for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
            const a = points[j * row + i], b = points[j * row + i + 1], c = points[(j + 1) * row + i], d = points[(j + 1) * row + i + 1];
            const e = [d[0] - a[0], d[1] - a[1], (d[2] - a[2]) * how1], f = [b[0] - c[0], b[1] - c[1], (b[2] - c[2]) * how1];
            const n = [f[1] * e[2] - f[2] * e[1], f[2] * e[0] - f[0] * e[2], f[0] * e[1] - f[1] * e[0]], m = Math.hypot(...n) || 1, back = n[2] < 0;
            // (What faces away is dark, and lies under all that does not.)
            const lit = (n[0] * light[0] + n[1] * light[1] + n[2] * light[2]) / (m * l), v = back ? 1 : 1 - smooth(-0.05, 0.62, lit);
            const near = (a[2] + d[2]) / 2 - (back ? 1e4 : 0), xs = [a, b, c, d].map((p) => (p[0] - box[0]) * k), ys = [a, b, c, d].map((p) => (p[1] - box[1]) * k);
            for (let y = Math.max(0, Math.floor(Math.min(...ys)) - 1); y <= Math.min(h - 1, Math.ceil(Math.max(...ys)) + 1); y++) for (let x = Math.max(0, Math.floor(Math.min(...xs)) - 1); x <= Math.min(w - 1, Math.ceil(Math.max(...xs)) + 1); x++) if (near > deep[y * w + x]) { deep[y * w + x] = near; dark[y * w + x] = v; }
        }
        // Run together, as a wash does.
        let q = dark;
        for (const [dx, dy] of [[1, 0], [0, 1], [2, 0], [0, 2], [1, 0], [0, 1]]) { const p = q; q = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) q[y * w + x] = (p[y * w + Math.max(0, x - dx) - (dy && y >= dy ? dy * w : 0)] + 2 * p[y * w + x] + p[y * w + Math.min(w - 1, x + dx) + (dy && y + dy < h ? dy * w : 0)]) / 4; }
        for (let i = 0; i < w * h; i++) { im.data[i * 4] = color[0]; im.data[i * 4 + 1] = color[1]; im.data[i * 4 + 2] = color[2]; im.data[i * 4 + 3] = 255 * shade * (0.35 * smooth(0.05, 0.6, q[i]) + 0.65 * smooth(0.5, 0.72, q[i])); }
        g.putImageData(im, 0, 0);
        ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.imageSmoothingEnabled = true; ctx.drawImage(small, box[0], box[1], w / k, h / k); ctx.restore();
    }
    let how1 = 1;   // the page's px to a length of the face, for the way the net's squares face

    /** The lids of a side, on the skin at rest: the upper and the lower edge, and the crease over them; inner end first. */
    function lids(pose, side, seed = 0) {
        const s = side ? 1 : -1, p = (n) => pull(pose, n, side), look = pose.look ?? [0, 0];
        const lean = clamp(look[0] * s, -1, 1) * 5, down = clamp(look[1], -1, 1);
        const open = clamp((1 + 0.42 * p('wide') - 0.2 * p('tight') - 0.1 * age + (down < 0 ? -0.16 : -0.4) * down) * (1 - clamp(p('shut'))), 0, 1.5);
        const low = 9 - 5 * p('cheek') - 4 * p('tight') + 2.5 * Math.max(0, down) - 1 * p('smile'), high = mix(-low * 0.72, 17, open), cx = 62;
        const arc = (h, sag, from, to, shift) => Array.from({ length: 15 }, (_, i) => { const t = i / 14, u = (t - 0.5 - shift / (2 * eye)) * 2; return [s * mix(cx - eye, cx + eye, t), mix(from, to, t) - h * Math.max(0, 1 - Math.abs(u) ** 2.3) + sag]; });
        // The upper lid hangs at its outer end with age, and the inner end goes up with grief.
        const inner = 4 - 3 * p('innerUp'), outer = 0 + 3 * age + 2 * p('sad') - 1 * p('smile');
        const upper = arc(high, 0, inner, outer, lean - 3 * p('innerUp')), lower = arc(-low, 0, inner, outer, -lean * 0.5 + 3);
        const fold = arc(high + mix(9, 5, clamp(open)) + 2 * (1 - open) - 2 * p('knit'), 0, inner - 3, outer - 1 + 5 * age, 1);
        return { upper, lower, fold, open, s, cx };
    }

    /** Draws the face. `light` is the way to it [x, y, z], `shade` how deep what is turned from it; `color(c)` what a colour is laid with (a wash). */
    function draw(ctx, pose, { x = 0, y = 0, scale = 1, seed = 1, light, shade = 0.5, color = (c) => c, behind = null, before = null } = {}) {
        const how = { x, y, scale }, on = skin(pose, how), turn = turner(pose, how), points = net(pose, how), W = width * scale, S = scale;
        how1 = scale;
        const lay = (list) => list.map(([u, v, out]) => on(u, v, out)), line = (list, o = {}) => ink(ctx, lay(list), { width: W, color: C.ink, seed, wander: 0.5 * S, ...o });
        const center = on(0, 50), rim = outline(points, center);
        const box = rim.reduce((b, [u, v]) => [Math.min(b[0], u), Math.min(b[1], v), Math.max(b[2], u), Math.max(b[3], v)], [1e9, 1e9, -1e9, -1e9]);
        const shape = (list) => { ctx.beginPath(); list.forEach(([u, v], i) => (i ? ctx.lineTo(u, v) : ctx.moveTo(u, v))); ctx.closePath(); };
        const soft = (u, v, r, c, a, flat = 1) => { const [px, py] = on(u, v), g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * S); g.addColorStop(0, c); g.addColorStop(0.45, c + '99'); g.addColorStop(1, c + '00'); ctx.save(); ctx.globalAlpha = a; ctx.translate(px, py); ctx.scale(1, flat); ctx.fillStyle = g; ctx.fillRect(-r * S, -r * S, 2 * r * S, 2 * r * S); ctx.restore(); };
        behind?.({ on, turn, rim });
        // Skin, colour in it, and shading.
        fill(ctx, rim, color(C.skin), { seed, loose: 0.6 * S });
        ctx.save(); shape(rim); ctx.clip();
        ctx.globalCompositeOperation = 'multiply';
        for (const s of [-1, 1]) { const k = pull(pose, 'smile', s < 0 ? 0 : 1) + pull(pose, 'cheek', s < 0 ? 0 : 1); soft(s * 80, 62, 50, C.blush, 0.34 + 0.14 * clamp(k) + 0.3 * (pose.flush ?? 0), 0.8); soft(s * 60, 24, 34, C.shade, 0.1 + 0.16 * age, 0.5); }
        soft(0, 70, 26, C.blush, 0.4 + 0.35 * (pose.flush ?? 0) + 0.3 * (pose.wet ?? 0));
        ctx.globalCompositeOperation = 'source-over';
        shading(ctx, points, box, { light, shade });
        ctx.restore();

        const seedOf = (k) => seed * 13 + k;
        for (const side of [0, 1]) eyes(side);
        nose(); mouth(); creases(); brows();
        handLine(ctx, rim, { closed: true, width: W * 1.25, color: C.ink, seed, heavy: 0.3, wander: 0.6 * S, show: (u, v) => v > on(0, -40)[1] || !behind });
        before?.({ on, turn, rim });
        return { rim, on, turn };

        function eyes(side) {
            const { upper, lower, fold, open, s, cx } = lids(pose, side), up = lay(upper), lo = lay(lower), shut = open < 0.12, look = pose.look ?? [0, 0];
            const hole = [...up, ...lo.slice().reverse()];
            if (!shut) {
                ctx.save(); shape(hole); ctx.clip();
                ctx.fillStyle = C.white; ctx.fillRect(box[0], box[1], box[2] - box[0], box[3] - box[1]);
                // The ball turns in its socket: the iris is an oval on it, less wide the more it looks aside.
                const [ox, oy] = moved(pose, s * cx, 0), dx = ox - s * cx, a = look[0] * 0.62 + s * 0.02, b = look[1] * 0.46, R = 29, r = 14.5;
                const ring = (q, n = 26) => Array.from({ length: n }, (_, i) => { const t = i / n * 2 * Math.PI, u = q * Math.cos(t), v = q * Math.sin(t), w = Math.sqrt(R * R - q * q); return turn(s * cx + dx * 0.3 + u * Math.cos(a) + w * Math.sin(a), 1 + v * Math.cos(b) + w * Math.sin(b), 88 - R + w * Math.cos(a) * Math.cos(b)); });
                const iris = ring(r); fill(ctx, iris, C.iris, { seed: seedOf(side), loose: 0.3 * S });
                const mid = turn(s * cx + dx * 0.3 + R * Math.sin(a), 1 + R * Math.sin(b), 88);
                ctx.save(); shape(iris); ctx.clip(); const g = ctx.createRadialGradient(mid[0], mid[1] + 5 * S, 2 * S, mid[0], mid[1], r * S); g.addColorStop(0, '#ffffff66'); g.addColorStop(0.6, '#ffffff10'); g.addColorStop(1, '#1a101099'); ctx.fillStyle = g; ctx.fillRect(mid[0] - 40 * S, mid[1] - 40 * S, 80 * S, 80 * S);
                // (Spokes, few and uneven.)
                ctx.strokeStyle = '#2a1a1c44'; ctx.lineWidth = 0.9 * S; for (let i = 0; i < 16; i++) { const t = i / 16 * 6.283 + chance(i, side) * 0.3, q = r * (0.62 + 0.3 * chance(i, 4)); ctx.beginPath(); ctx.moveTo(mid[0] + 6 * S * Math.cos(t), mid[1] + 6 * S * Math.sin(t)); ctx.lineTo(mid[0] + q * S * Math.cos(t), mid[1] + q * S * Math.sin(t)); ctx.stroke(); }
                ctx.restore();
                handLine(ctx, iris, { closed: true, width: W * 0.7, color: C.ink, seed: seedOf(side + 2), wander: 0.2 });
                fill(ctx, ring(6.6 * (pose.size ?? 1)), '#1d1216', { seed: 1, loose: 0 });
                // The shadow of the lid on the ball, and the light in it.
                ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.5; ctx.fillStyle = '#a48a8e'; shape([...up, ...up.slice().reverse().map(([u, v]) => [u, v + 7.5 * S])]); ctx.fill(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
                // (All of it smaller in a narrow eye, or it would hide the pupil.)
                const small = clamp((lo[7][1] - up[7][1]) / S / 34, 0.35, 1), k = S * small, l = light ?? [-0.62, -0.5, 0.6], hx = mid[0] + l[0] * 9 * S, hy = Math.max(mid[1] + l[1] * 9 * S, up[7][1] + 5 * k); ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(hx, hy, 3.9 * k, 4.6 * k, 0.3, 0, 7); ctx.fill();
                ctx.globalAlpha = 0.55 * small; ctx.beginPath(); ctx.ellipse(mid[0] - l[0] * 8 * S, mid[1] - l[1] * 10 * S, 2 * k, 2 * k, 0, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
                const wet = pose.wet ?? 0;
                if (wet > 0.02) { const pool = lo.map(([u, v], i) => [u, v - (1 + 2.6 * wet) * k * Math.sin(Math.PI * i / 14) ** 0.7]); ctx.globalAlpha = 0.7 * clamp(wet * 2); ctx.fillStyle = '#f4fbff'; shape([...pool, ...lo.slice().reverse()]); ctx.fill(); ctx.beginPath(); ctx.arc(mid[0] + 8 * S, lo[7][1] - (3.4 + 2.4 * wet) * k, (1 + 0.9 * wet) * k, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
                ctx.restore();
            }
            ink(ctx, lo, { width: W * (shut ? 0.5 : 0.62), color: C.ink, seed: seedOf(4 + side), taper: [0.5, 0.15], wander: 0.2 * S });
            ink(ctx, up, { width: W * 1.75, color: C.ink, seed: seedOf(6 + side), taper: [0.4, 0.12], wander: 0.2 * S });
            // Lashes at the outer end, lying with the lid.
            for (let i = 0; i < 4; i++) { const k = 14 - i * 1.6, a = up[Math.floor(k)], dir = side ? 1 : -1, droop = mix(5, -4, clamp(open)); ink(ctx, [a, [a[0] + dir * (5 - i * 0.6) * S, a[1] + (droop * 0.5 + 0.5) * S], [a[0] + dir * (9 - i * 1.5) * S, a[1] + (droop - 1) * S]], { width: W * 0.6, color: C.ink, seed: 1, taper: [0, 0.8], wander: 0 }); }
            ctx.globalAlpha = 0.75; ink(ctx, lay(fold), { width: W * 0.62, color: C.ink, seed: seedOf(8 + side), taper: 0.35, wander: 0.4 * S }); ctx.globalAlpha = 1;
        }

        function nose() {
            const yaw = pose.yaw ?? 0, n = both(pose, 'nose'), far = yaw >= 0 ? 1 : -1;
            // The bridge shows on the side turned away, more the more it is; then the tip and its wings.
            const seen = smooth(0.05, 0.5, Math.abs(yaw));
            if (seen > 0.05) line([[far * 11, -16], [far * 9, 8], [far * 11, 34], [far * 17, 54]], { width: W * (0.35 + 0.65 * seen), taper: [0.7, 0.3] });
            for (const s of [-1, 1]) {
                line([[s * 21, 56], [s * 28, 64], [s * 28, 76], [s * 20, 81]], { width: W * 0.85, seed: seedOf(20 + s), taper: [0.6, 0.35] });
                fill(ctx, lay([[s * 7, 83], [s * 12, 79 - n], [s * 19, 80], [s * 16, 84], [s * 10, 85.5]]), C.ink, { seed: 1, loose: 0 });
            }
            line([[-9, 84], [0, 90], [9, 84]], { width: W * 0.8, seed: seedOf(23), taper: 0.4 });
            ctx.save(); ctx.globalAlpha = 0.6; const [hx, hy] = on(light && light[0] > 0 ? 5 : -5, 62); ctx.fillStyle = '#fff8ee'; ctx.beginPath(); ctx.ellipse(hx, hy, 4.4 * S, 6 * S, 0.3, 0, 7); ctx.fill(); ctx.restore();
        }

        function mouth() {
            const jaw = pose.jaw ?? 0, press = pose.press ?? 0, bite = pose.bite ?? 0, chin = both(pose, 'chin'), pucker = both(pose, 'pucker'), nose = both(pose, 'nose');
            const part = Math.max((pose.part ?? 0) * 7, 0) * (1 - press), N = 21, us = Array.from({ length: N }, (_, i) => i / (N - 1) * 2 - 1);
            const thin = (1 - 0.7 * press) * mix(1, 0.72, age), w = 46;
            // Along the lips: where they meet, and the outer edge of each; the lower lip goes with the jaw.
            const bow = (u) => 2.6 * (Math.exp(-((u / 0.2) ** 2)) - 0.7 * Math.exp(-(((Math.abs(u) - 0.34) / 0.2) ** 2))), full = (u) => Math.max(0, 1 - Math.abs(u) ** 2.2);
            const smile = [pull(pose, 'smile', 0), pull(pose, 'smile', 1)], teethUp = (u) => 3 * mix(smile[0], smile[1], (u + 1) / 2) * full(u) * clamp(part / 5 + jaw * 2);
            const meet = (u) => 128 + bow(u) - 4 * chin * full(u);
            const top = us.map((u) => [w * u, meet(u) - part * 0.35 * full(u) - teethUp(u)]);
            const lower = us.map((u) => { const [bx, by] = [w * u, meet(u) + (part * 0.65 + 2.5 * bite) * full(u) ** 0.8]; return [bx, by, jaw * 34 * full(u) ** 0.75]; });
            // (`moved` takes the skin under the lips down with the jaw, but the lips part along one line: the lower one is taken down here.)
            const put = ([u, v, d = 0], flat = false) => { const [mu, mv] = moved({ ...pose, jaw: 0 }, u, v), low = mv + d; return turn(mu, low, near(pose, mu, Math.min(low, 150)) + (flat ? -8 : 2 + 5 * pucker)); };
            const T = top.map((q) => put(q)), L = lower.map((q) => put(q));
            const above = us.map((u, i) => put([w * u, top[i][1] - (8.5 + 3 * pucker - 2 * nose) * thin * full(u) ** 0.8 - 1.2 * bow(u) * 0.6]));
            const below = us.map((u, i) => put([w * u, lower[i][1] + (11.5 + 4 * pucker) * thin * (1 - 0.8 * bite) * full(u) ** 0.8, lower[i][2]]));
            const gap = Math.max(...us.map((_, i) => Math.hypot(L[i][0] - T[i][0], L[i][1] - T[i][1]))) / S;
            ctx.save(); ctx.globalAlpha = 0.85;
            fill(ctx, [...above, ...T.slice().reverse()], color(C.lips), { seed, loose: 0.3 * S }); fill(ctx, [...L, ...below.slice().reverse()], color(C.lips), { seed: seed + 1, loose: 0.3 * S });
            ctx.restore();
            ctx.save(); ctx.globalAlpha = 0.35 * (1 - press); const m = below[10], q = L[10]; ctx.fillStyle = '#fff2ea'; ctx.beginPath(); ctx.ellipse(mix(q[0], m[0], 0.45) - 5 * S, mix(q[1], m[1], 0.45), 9 * S, 2.1 * S, pose.roll ?? 0, 0, 7); ctx.fill(); ctx.restore();
            if (gap > 1.6) {
                const inside = [...T, ...L.slice().reverse()];
                ctx.save(); shape(inside); ctx.clip(); ctx.fillStyle = C.inside; ctx.fillRect(box[0], box[1], box[2] - box[0], box[3] - box[1] + 60 * S);
                const row = us.map((u) => put([w * 0.82 * u, 128 + mix(2.5, 9, clamp((smile[0] + smile[1]) / 2 + nose)) * (1 - 0.35 * u * u) - teethUp(u)], true)), over = us.map((u) => put([w * 0.82 * u, 112], true));
                ctx.fillStyle = C.teeth; shape([...over, ...row.slice().reverse()]); ctx.fill();
                ctx.globalAlpha = 0.3; for (const u of [-0.52, -0.26, 0, 0.26, 0.52]) { const a = put([w * u, 118], true), b = put([w * u, 136 - teethUp(u)], true); ink(ctx, [a, b], { width: 1.1 * S, color: C.ink, seed: 2, wander: 0 }); } ctx.globalAlpha = 1;
                if (jaw > 0.2) { const t = put([0, 146, jaw * 26], true); ctx.fillStyle = C.tongue; ctx.beginPath(); ctx.ellipse(t[0], t[1] + 4 * S, 24 * S, 11 * S, pose.roll ?? 0, 0, 7); ctx.fill(); }
                ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.4; ctx.fillStyle = '#7a4a4a'; shape([...T, ...T.slice().reverse().map(([u, v]) => [u, v + 5 * S])]); ctx.fill();
                ctx.restore();
                ink(ctx, L, { width: W * 0.8, color: C.ink, seed: seedOf(31), taper: 0.3, wander: 0.3 * S });
            }
            ink(ctx, T, { width: W * (1.1 + 0.3 * press), color: C.ink, seed: seedOf(30), taper: 0.16, wander: 0.4 * S });
            ctx.globalAlpha = 0.55; ink(ctx, below.slice(5, 16), { width: W * 0.7, color: C.ink, seed: seedOf(33), taper: 0.5, wander: 0.4 * S }); ctx.globalAlpha = 1;
            // The ends of the lips, tucked in.
            for (const [e, s] of [[0, -1], [N - 1, 1]]) { const p = T[e], k = pull(pose, 'smile', s < 0 ? 0 : 1) - pull(pose, 'sad', s < 0 ? 0 : 1), hard = clamp(0.35 + 0.6 * Math.abs(k) + 0.4 * press); ink(ctx, [[p[0] - s * 1 * S, p[1] - 4 * S * hard], [p[0] + s * 3 * S, p[1] - k * 2 * S], [p[0] + s * 1 * S, p[1] + 5 * S * hard]], { width: W * 0.8 * hard, color: C.ink, seed: 1, taper: 0.4, wander: 0 }); }
        }

        function creases() {
            for (const [i, c] of CREASES.entries()) for (const side of [0, 1]) {
                let k = age * c.age; for (const n in c.by) k += c.by[n] * pull(pose, n, side);
                k = clamp(k); if (k < 0.07) continue;
                const s = side ? 1 : -1, list = even(c.line, { step: 5, smooth: 2 }).map(([u, v]) => on(s * u, v));
                // Only as much of it as is on this side of the head.
                ctx.globalAlpha = 0.35 + 0.6 * k; ink(ctx, list, { width: W * (0.35 + 0.75 * k), color: C.ink, seed: seedOf(40 + i * 2 + side), taper: 0.45, wander: 0.9 * S }); ctx.globalAlpha = 1;
            }
        }

        function brows() {
            for (const side of [0, 1]) {
                const s = side ? 1 : -1, spine = even([[24, -41], [44, -50], [70, -53], [88, -48], [102, -38]], { step: 4, smooth: 3 }), n = spine.length;
                const mid = spine.map(([u, v]) => on(s * u, v)), thick = (t) => 6.2 * brow * Math.sin(Math.PI * Math.min(1, 0.22 + 0.8 * t)) ** 0.8 * S;
                fill(ctx, [...mid.map(([u, v], i) => [u, v - thick(i / (n - 1))]), ...mid.map(([u, v], i) => [u, v + thick(i / (n - 1)) * 0.8]).reverse()], C.brow, { seed: seedOf(60 + side), loose: 0.8 * S });
                // Hairs, up at the inner end and lying over along the rest.
                for (let i = 0; i < 26; i++) { const t = i / 26, a = mid[Math.floor(t * (n - 1))], b = mid[Math.min(n - 1, Math.floor(t * (n - 1)) + 2)], j = (chance(i, side, 7) - 0.4) * 9 * S * brow, lift = mix(9, 1, t ** 0.6) * S * brow; ink(ctx, [[a[0], a[1] + j * 0.6 + 2 * S], [b[0], b[1] + j * 0.6 - lift]], { width: W * 0.5, color: i % 3 ? C.brow : C.ink, seed: i, taper: [0.1, 0.8], wander: 0 }); }
            }
        }
    }
    return { draw, place: (pose, [u, v], how) => skin(pose, how)(u, v).slice(0, 2), turner, moved: (pose, u, v) => moved(pose, u, v), lids: (pose, side) => lids(pose, side), colors: C };
}

/**
 * Thoughts, one after another, each coming to the face as it does: the eyes first, then the lids and
 * brows, then the mouth, and last the head. mind(t) is a pose for createFace.
 *
 *   const mind = createMind([
 *       { at: 0, feel: { smile: 0.2 }, look: [0, 0] },
 *       { at: 3.2, feel: { innerUp: 0.8, wide: 0.6 }, look: [0.6, 0], head: { yaw: 0.2 }, quick: 0.2, blink: true },
 *   ]);
 *
 * `nod` and `shake` are how many times the head goes so, less each time; `far` how far (radians).
 * `quick` is the seconds a muscle takes; `late` how far apart the parts of a face follow (0 all at once:
 * a start); `blink` shuts the eyes as the look goes; `keep` holds what the last thought had for the
 * parts named ('mouth', 'brows', 'lids'): a smile that stays on after the eyes have left it.
 */
export function createMind(thoughts, { seed = 1, blinks = [], breath = 0.012 } = {}) {
    const PART = { innerUp: 'brows', outerUp: 'brows', knit: 'brows', wide: 'lids', tight: 'lids', shut: 'lids', size: 'lids', wet: 'lids', cheek: 'cheeks' }, LATE = { eyes: 0, lids: 0.05, brows: 0.14, cheeks: 0.3, mouth: 0.26, head: 0.2 };
    const names = [...new Set(thoughts.flatMap((q) => Object.keys(q.feel ?? {})))], two = (v) => (Array.isArray(v) ? v : [v ?? 0, v ?? 0]);
    let had = {};
    const list = thoughts.map((q) => { const feel = {}; for (const n of names) feel[n] = two(q.keep?.includes(PART[n] ?? 'mouth') ? had[n] : q.feel?.[n] ?? (n === 'size' ? 1 : 0)); had = feel; return { quick: 0.32, late: 1, look: [0, 0], ...q, head: { yaw: 0, pitch: 0, roll: 0, ...q.head }, feel }; });
    /** Come to with a little too much, and settled from it. */
    const come = (v) => { v = clamp(v); return 1 - (1 - v) ** 3 + 0.1 * Math.sin(Math.PI * v) * v; };
    const value = (t, part, get, slow = 1) => { let v = get(list[0]); for (const q of list.slice(1)) { const from = q.at + LATE[part] * q.late; if (t <= from) break; const k = come((t - from) / (q.quick * slow)), to = get(q); v = v.map((a, i) => a + (to[i] - a) * k); } return v; };
    const shuts = [...blinks, ...list.filter((q) => q.blink).map((q) => q.at)];
    return (t) => {
        const pose = {};
        for (const n of names) { const v = value(t, PART[n] ?? 'mouth', (q) => q.feel[n], PART[n] ? 1 : 1.35); pose[n] = ['jaw', 'part', 'press', 'bite', 'wet', 'size', 'flush'].includes(n) ? v[0] : v; }
        // The eyes jump, and never quite rest.
        const small = [0.035 * waver(Math.floor(t * 1.7 + chance(Math.floor(t), seed)), seed), 0.03 * waver(Math.floor(t * 1.3) + 40, seed)];
        pose.look = value(t, 'eyes', (q) => q.look, 0.4).map((v, i) => v + small[i]);
        const [yaw, pitch, roll] = value(t, 'head', (q) => [q.head.yaw, q.head.pitch, q.head.roll], 2.2);
        pose.yaw = yaw + 0.012 * waver(t * 0.5, seed); pose.pitch = pitch + breath * Math.sin(t * 1.7) + 0.008 * waver(t * 0.7, seed + 3); pose.roll = roll + 0.01 * waver(t * 0.4, seed + 6);
        for (const q of list) {
            const times = q.nod ?? q.shake ?? 0, d = t - q.at - LATE.head, every = q.every ?? 0.46;
            if (d > 0 && d < times * every) pose[q.nod ? 'pitch' : 'yaw'] += (q.far ?? 0.07) * Math.sin(2 * Math.PI * d / every) * (1 - d / (times * every)) ** 0.6;
        }
        const shut = Math.max(0, ...shuts.map((b) => { const d = t - b; return d < -0.04 || d > 0.3 ? 0 : d < 0.05 ? (d + 0.04) / 0.09 : d < 0.12 ? 1 : 1 - (d - 0.12) / 0.18; }));
        pose.shut = two(pose.shut).map((v) => Math.max(v, shut));
        return pose;
    };
}
