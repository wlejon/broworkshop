// figure.js — a figure that can be drawn from any side, and stays a drawing.
//
//   import { createFigure } from '/lib/draw/figure.js';
//   const girl = createFigure({
//       joints: { hips: { at: [0, -200, 0] }, head: { of: 'hips', at: [0, -180, 0] } },
//       parts: [
//           { name: 'coat', on: 'hips', layer: 0, fill: '#c33', rings: [[-150, 30], [0, 60], [60, 85]],
//             marks: [{ line: [[0, -140], [0, 60]] }, { dot: [8, -90, 9, 9], fill: '#fff' }] },
//           { name: 'arm', on: 'hips', layer: (z) => z > 0 ? 1 : -1, fill: '#c33',
//             limb: [[70, -130, 0, 22], [95, -30, 0, 16]], open: [[60, -130, 0, 30]] },
//       ],
//   });
//   girl.draw(ctx, { hips: { yaw: 0.6 }, head: { yaw: 1.1, pitch: 0.1 } }, { x: 800, y: 900, scale: 1.2, seed: drawing });
//   girl.shapes({ hips: { yaw: 0.6 } }, { x: 800, y: 900 });       // the same drawing as outlines, to paint (lib/paint/figure.js)
//
// Lengths are the figure's own, y down, z toward the viewer; angles are radians.
// A joint turns by yaw (to the viewer's right), then pitch (down), then roll.
//
// Three kinds of part. A sheet is worked out elsewhere each time, as a skirt is (cloth.js): the pose has its
// `sheets: { skirt: { outline: [[x, y, z], ...], marks: [{ line } or { edge, fill }] } }`, places in the figure's space. A turned one is rings about an upright axis,
// [y, half width, half depth, z of its middle], from top to bottom, with `bumps`
// raised on it ({ lon, y, out, wide, tall }: a nose is one, there in profile and gone
// from the front); `worn: true` is a hat's, open below and filled by a head: its near brim is its
// edge, so that a head thrown back does not look out through the far one. A limb is circles [x, y, z, r] run together, its points the
// joint's own; or handed over each time in the pose, as `limbs: { tail: [...] }`, in the
// figure's space.
//
// What is drawn on a turned part goes round with it. A mark's places are
// [lon, y]: lon in degrees round from the front, y as the rings'.
//   { edge: [[lon, y], ...], fill, line, rim }   an area: a face, a pocket. What has gone
//       round the side is cut off at the part's own outline; `rim`: that is drawn too
//   { belt: [top, bottom], fill }   an area all the way round, between two heights, or two functions of lon
//   { dot: [lon, y, half width, half height], fill, line }   an oval lying on it
//   { line: [[lon, y], ...], width, color, taper }           a line; it thins as it goes round
//       with `keep`, 0 to 1, it narrows to no less than that share of itself on its way round,
//       and then goes: the far eye at three quarters is an eye, not a slit
// Any of them may `cheat`, some degrees toward us at three quarters, as eyes are drawn.
// `marks` and `rings` may be functions of the pose: a face changes, a hem swings out.
//
// draw()'s `line` is the pen, 1 as it is: a close-up is drawn with a finer one for its size.
// `paint(color, [x, y], seed)` may give another fill style for a colour: a painted
// pattern that goes along with the part, whose middle is at x, y.
//
// `tone: { of: (fill, name) => color or null, by: [x, y], deep: 0.3 }` lays one flat shade on each part, on the side `by`
// points to (away from the light), over that share of its width; a part with `tone: false` has none.
//
// `layer` orders the parts, low behind; as a function it is given the part's z, so
// an arm passes behind the body, and how squarely its joint faces us (1, to -1 for its
// back); null, and the part is not drawn. A pose's `layers: { arm: 9 }` has the last word. `open` are circles [x, y, z, r] on the part's
// joint inside which its line is not drawn: where a sleeve runs into a shoulder. A pose's `opens: { arm: [[x, y, z, r]] }` are more
// of them, in the figure's space, for limbs that are handed over.
//
// A limb with `joined: 1.3` has no line round its first circle, out to that many times its size: a sleeve of one piece with a coat.
// A limb with `root: { layer: 3, to: 1 }` has its shoulder on that layer even when a pose lifts it higher: only from its circle
// `to` on is it in front, so a raised arm passes before a face and still comes out from under the scarf. Mark what is worn round
// the body `around: true`, and amiss.js says where this is wanting, and which half of a pair is hidden that should not be.
import { chance, even, fill, handLine, ink } from '/lib/draw/line.js';
import { form } from '/lib/paint/form.js';

const AROUND = 72, RAD = Math.PI / 180;

const turned = ({ yaw = 0, pitch = 0, roll = 0 } = {}) => {
    const [a, b, c, d, e, f] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)];
    return [a * e + b * -d * f, -a * f + b * -d * e, b * c,
            c * f, c * e, d,
            -b * e - a * d * f, b * f - a * d * e, a * c];
};
const times = (m, n) => Array.from({ length: 9 }, (_, i) => { const r = i - i % 3, c = i % 3; return m[r] * n[c] + m[r + 1] * n[c + 3] + m[r + 2] * n[c + 6]; });
const by = (m, [x, y, z]) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
const plus = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

const through = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

/** The band round a crowd of points. */
function hullOf(points) {
    const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (list) => { const h = []; for (const q of list) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (q[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (q[0] - h.at(-2)[0]) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
    return [...half(p), ...half(p.reverse())];
}

// A drawing asks for thousands of places on a part, so these are worked out into the same few numbers each time.
const RING = new Float64Array(3), XS = new Float64Array(AROUND), YS = new Float64Array(AROUND);
const SIN = Float64Array.from({ length: AROUND }, (_, i) => Math.sin(i * 360 / AROUND * RAD)), COS = Float64Array.from({ length: AROUND }, (_, i) => Math.cos(i * 360 / AROUND * RAD));

/** The rings' numbers at a height, run smoothly from one to the next, into RING: half width, half depth, z. */
function ringInto(rings, y) {
    const n = rings.length;
    let i = 0;
    while (i < n - 2 && y > rings[i + 1][0]) i++;
    const a = rings[i > 0 ? i - 1 : 0], b = rings[i], c = rings[i + 1], d = rings[i + 2 < n ? i + 2 : n - 1], t = Math.min(Math.max((y - b[0]) / (c[0] - b[0]), 0), 1);
    RING[0] = Math.max(through(a[1], b[1], c[1], d[1], t), 0);
    RING[1] = Math.max(through(a[2] ?? a[1], b[2] ?? b[1], c[2] ?? c[1], d[2] ?? d[1], t), 0);
    RING[2] = through(a[3] ?? 0, b[3] ?? 0, c[3] ?? 0, d[3] ?? 0, t);
}

/** How far the bumps of a part stand out at a place. */
function raised(bumps, lon, y) {
    let k = 0;
    if (bumps) for (let i = 0; i < bumps.length; i++) { const b = bumps[i], u = (((lon - b.lon + 540) % 360) - 180) / b.wide, v = (y - b.y) / b.tall; k += b.out * Math.exp(-(u * u + v * v)); }
    return k;
}

// A bump's share at each place round a ring.
const shares = new WeakMap();
function shareOf(bump) {
    let s = shares.get(bump);
    if (!s) shares.set(bump, s = Float64Array.from({ length: AROUND }, (_, i) => { const u = (((i * 360 / AROUND - bump.lon + 540) % 360) - 180) / bump.wide; return Math.exp(-u * u); }));
    return s;
}
const OUT = new Float64Array(AROUND);

/** The runs of an area's edge that are a line of its own, not (unless `all`) where it only meets the part's edge. */
export function edgeRuns(area, rim, all = false) {
    const keep = area.map((_, k) => !rim[k] || all), n = area.length, k0 = keep.findIndex((s, k) => !s && keep[(k + 1) % n]), runs = [[]];
    for (let j = 0; j < n; j++) { const k = (k0 + 1 + j) % n; if (keep[k]) runs[runs.length - 1].push(area[k]); else if (runs[runs.length - 1].length) runs.push([]); }
    return runs.filter((r) => r.length > 1);
}

/** An egg's rings: middle at `y`, half as wide, tall and deep as said; `full` below 1 narrows its foot. */
export function egg(y, wide, tall, deep = wide, { foot = 1, z = 0 } = {}) {
    return Array.from({ length: 13 }, (_, i) => {
        const a = i / 12 * Math.PI, h = -Math.cos(a), r = Math.sin(a) * (h > 0 ? 1 - (1 - foot) * h * h : 1);
        return [y + h * tall, wide * r, deep * r, z];
    });
}

/** Where the elbow or knee is of a limb from `a` to `b`, `long` in all, that bends the way of `toward`. */
export function bend(a, b, toward, long) {
    const d = Math.hypot(...a.map((v, e) => b[e] - v)), l = Math.hypot(...toward) || 1, out = Math.sqrt(Math.max(0, long * long - d * d)) / 2;
    return a.map((v, e) => (v + b[e]) / 2 + toward[e] / l * out);
}

export function createFigure({ joints, parts, ink: inkColor = '#2b2430', width = 4 }) {
    const names = Object.keys(joints);

    function stand(pose) {
        const at = {};
        const find = (n) => {
            if (at[n]) return at[n];
            const j = joints[n], p = pose[n] ?? {}, own = turned(p), move = plus(j.at, p.move ?? [0, 0, 0]);
            if (!j.of) return (at[n] = { turn: own, at: move });
            const up = find(j.of);
            return (at[n] = { turn: times(up.turn, own), at: plus(up.at, by(up.turn, move)) });
        };
        names.forEach(find);
        return at;
    }

    const place = (joint, p) => plus(joint.at, by(joint.turn, p));

    /** A point of a turned part's surface, in its joint's space. */
    function surface(part, lon, y) {
        ringInto(part.rings, y);
        const a = lon * RAD, k = raised(part.bumps, lon, y);
        return [(RING[0] + k) * Math.sin(a), y, RING[2] + (RING[1] + k) * Math.cos(a)];
    }

    /** The ring of a part at a height, on the page, into XS and YS. */
    function ringOnPage({ rings, bumps }, { turn: m, at }, v, x, y, scale, tilt) {
        ringInto(rings, v);
        const wide = RING[0], deep = RING[1], z = RING[2];
        OUT.fill(0);
        if (bumps) for (let b = 0; b < bumps.length; b++) {
            const h = (v - bumps[b].y) / bumps[b].tall, much = bumps[b].out * Math.exp(-h * h);
            if (Math.abs(much) < 1e-6) continue;
            const share = shareOf(bumps[b]);
            for (let i = 0; i < AROUND; i++) OUT[i] += much * share[i];
        }
        for (let i = 0; i < AROUND; i++) {
            const p = (wide + OUT[i]) * SIN[i], q = z + (deep + OUT[i]) * COS[i];
            XS[i] = x + (at[0] + m[0] * p + m[1] * v + m[2] * q) * scale;
            YS[i] = y + (at[1] + m[3] * p + m[4] * v + m[5] * q + (at[2] + m[6] * p + m[7] * v + m[8] * q) * tilt) * scale;
        }
    }

    /**
     * What is seen of the figure, as outlines on the page, the furthest back first: a list of
     *   { name, fill, part, outline, open, lie, marks, seed, middle, depth }
     * `open` are the circles [x, y, r] its line leaves out; `lie(x, y)` is the way down it there, as
     * hair lies. A mark is { mark, area, rim, seed }, `rim` saying of each point that it is only the
     * part's own edge, or { mark, runs, seed }, lines of [x, y, how squarely it is seen].
     */
    function shapes(pose, { x = 0, y = 0, scale = 1, tilt = 0.12, seed = 1, only = null } = {}) {
        const at = stand(pose), flat = ([a, b, c]) => [x + a * scale, y + (b + c * tilt) * scale];
        // How squarely a place looks at us, -1 to 1. Only by how far round it is: the underside
        // of a chin is not seen from behind because the head is thrown back.
        const face = (part, joint, lon, v) => {
            ringInto(part.rings, v);
            const a = lon * RAD, b = (lon + 2) * RAD, k = raised(part.bumps, lon, v), l = raised(part.bumps, lon + 2, v), m = joint.turn;
            // Square to the way the ring goes there, and level.
            const p = (RING[1] + k) * Math.cos(a) - (RING[1] + l) * Math.cos(b), q = (RING[0] + l) * Math.sin(b) - (RING[0] + k) * Math.sin(a);
            const nx = m[0] * p + m[2] * q, ny = m[3] * p + m[5] * q, nz = m[6] * p + m[8] * q;
            return (nz - ny * tilt) / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1) / Math.sqrt(1 + tilt * tilt);
        };
        /** The outline of a turned part: the furthest out each ring comes, and its two ends. */
        const outlineOf = (part, joint) => {
            const top = part.rings[0][0], end = part.rings[part.rings.length - 1][0], left = [], right = [], rows = 40;
            // What is flat, a brim or a plate, has no two sides to follow once it is tipped toward us: it is as far out as any of its rings.
            if (!part.bumps && end - top < 0.4 * Math.max(...part.rings.map((r) => r[1]))) {
                const m = joint.turn, tipped = m[4] >= 0 ? m[7] + m[4] * tilt : 0;
                // (A worn one that is tipped back shows only its near half: the far one is behind the head.)
                { const all = [], whole = !part.worn || tipped < -0.02; for (const r of part.rings) { ringOnPage(part, joint, r[0], x, y, scale, tilt); for (let i = 0; i < AROUND; i++) if (whole || m[6] * SIN[i] + m[8] * COS[i] > -0.02) all.push([XS[i], YS[i]]); } return even(hullOf(all), { step: 3 * Math.max(scale, 0.5), closed: true, smooth: 1 }); }
            }
            const a = flat(place(joint, [0, top, 0])), b = flat(place(joint, [0, end, 0])), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
            const down = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], across = [down[1], -down[0]];
            const cap = (v, way, near = false) => {   // the half of an end's ring that is the further out, or the nearer us
                ringOnPage(part, joint, v, x, y, scale, tilt);
                const r = Array.from(XS, (u, i) => [u, YS[i]]), c = r.reduce((s, p) => [s[0] + p[0] / AROUND, s[1] + p[1] / AROUND], [0, 0]), m = joint.turn;
                return r.filter((p, i) => (near ? RING[0] * SIN[i] * (m[6] - m[3] * tilt) + RING[1] * COS[i] * (m[8] - m[5] * tilt) : way * ((p[0] - c[0]) * down[0] + (p[1] - c[1]) * down[1])) > 0)
                    .sort((p, q) => way * ((q[0] - p[0]) * across[0] + (q[1] - p[1]) * across[1]));
            };
            for (let i = 0; i <= rows; i++) {
                // (Closer together toward the ends, where an egg turns in.)
                const v = top + (end - top) * (0.5 - 0.5 * Math.cos(i / rows * Math.PI));
                let lo = 0, hi = 0, ml = Infinity, mh = -Infinity;
                ringOnPage(part, joint, v, x, y, scale, tilt);
                for (let k = 0; k < AROUND; k++) { const d = XS[k] * across[0] + YS[k] * across[1]; if (d < ml) { ml = d; lo = k; } if (d > mh) { mh = d; hi = k; } }
                left.push([XS[lo], YS[lo]]); right.push([XS[hi], YS[hi]]);
            }
            return even([...right, ...cap(end, 1, part.worn), ...left.reverse(), ...cap(top, -1)], { step: 3 * Math.max(scale, 0.5), closed: true, smooth: 3 });
        };

        /** Where a ring of a part goes out of sight, from a place that has, the way `to` (a lon) lies. */
        const rimFrom = (part, joint, lon, v, to) => {
            // (No further than there: past a nose the ring is seen again, on the far side of the head.)
            const s = to < lon ? -1 : 1, most = Math.abs(to - lon) + 3;
            for (let d = 3; d <= most; d += 3) if (face(part, joint, lon + s * d, v) > 0) {
                let [near, far] = [lon + s * d, lon + s * (d - 3)];
                for (let k = 0; k < 5; k++) { const m = (near + far) / 2; if (face(part, joint, m, v) > 0) near = m; else far = m; }
                return near;
            }
            return lon;
        };

        const mark = (part, joint, m, i) => {
            const own = seed * 13 + i * 101, dense = [];
            // Drawn features are pulled a little toward us as they go round, so that the far
            // eye keeps its shape: `cheat` degrees at three quarters, none from the front or the side.
            const ahead = Math.atan2(joint.turn[2], joint.turn[8]), pull = m.cheat && Math.abs(ahead) < Math.PI / 2 ? -m.cheat * Math.sin(2 * ahead) : 0;
            const list = m.dot ? Array.from({ length: 28 }, (_, k) => {
                const a = k / 28 * 2 * Math.PI, [lon, v, w, h] = m.dot, r = (ringInto(part.rings, v), Math.max(4, Math.hypot(RING[0] * Math.cos(lon * RAD), RING[1] * Math.sin(lon * RAD)))), square = m.keep ? Math.cos((lon + pull) * RAD + ahead) : 1;
                const wider = m.keep && square > 0.12 ? Math.max(1, m.keep / square) : 1;
                return [lon + Math.sin(a) * w * wider / r / RAD, v - Math.cos(a) * h];
            }) : m.belt ? [0, 1].flatMap((end) => Array.from({ length: 25 }, (_, k) => { const lon = -ahead / RAD + (end ? 1 : -1) * (180 - k * 15), v = m.belt[end]; return [lon, typeof v === 'function' ? v(((lon + 540) % 360) - 180) : v]; })) : m.edge ?? m.line;
            const shut = !m.line || !!m.edge;
            for (let k = 0; k < list.length - (shut ? 0 : 1); k++) {
                const [a, b] = [list[k], list[(k + 1) % list.length]], n = m.dot ? 1 : Math.max(1, Math.ceil(Math.hypot((b[0] - a[0]) * 1.2, b[1] - a[1]) / 5));
                for (let j = 0; j < n; j++) dense.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]);
            }
            if (!shut) dense.push(list[list.length - 1]);
            if (pull) for (const p of dense) p[0] += pull;
            const seen = dense.map(([lon, v]) => face(part, joint, lon, v));
            if (!shut) {
                const runs = [[]];
                dense.forEach(([lon, v], k) => { if (seen[k] > 0.04) runs[runs.length - 1].push([...flat(place(joint, surface(part, lon, v))), seen[k]]); else if (runs[runs.length - 1].length) runs.push([]); });
                return { mark: m, runs: runs.filter((r) => r.length > 2), seed: own };
            }
            // An oval whose middle has gone round the side has gone: what shows of it is only a nose's far flank.
            if (m.dot && face(part, joint, m.dot[0] + pull, m.dot[1]) < 0.04) return null;
            const some = seen.some((f) => f > 0.02), of = dense.filter((_, k) => !some || seen[k] > 0.02);
            const mid = of.reduce((s, p) => [s[0] + p[0] / of.length, s[1] + p[1] / of.length], [0, 0]);
            if (!some && face(part, joint, ...mid) <= 0) return null;
            // What goes round the back, as hair does, and shows at both sides of a face, is two areas and not one across it.
            const faces = -ahead / RAD, round = (lon) => (((lon - faces) % 360) + 540) % 360 - 180;
            if (!m.dot && some && dense.some(([lon]) => Math.abs(round(lon)) > 150) && !dense.some(([lon], k) => seen[k] > 0.02 && Math.abs(round(lon)) < 40) && [-1, 1].every((s) => dense.some(([lon], k) => seen[k] > 0.02 && s * round(lon) > 0))) return [-1, 1].map((s) => {
                const hid = dense.map(([lon], k) => seen[k] <= 0.02 || s * round(lon) < 0);
                return { mark: m, area: dense.map(([lon, v], k) => flat(place(joint, surface(part, hid[k] ? rimFrom(part, joint, faces + s * (s * round(lon) > 0 ? s * round(lon) : 180), v, faces + s * 45) : lon, v)))), rim: hid, seed: own + s };
            });
            const rim = seen.map((f) => f <= 0.02);
            const pts = dense.map(([lon, v], k) => flat(place(joint, surface(part, rim[k] ? rimFrom(part, joint, lon, v, mid[0]) : lon, v))));
            // An oval going round the side is a sliver, and then nothing.
            if (m.dot && seen.filter((f) => f > 0).length < 9) return null;
            return { mark: m, area: pts, rim, seed: own };
        };

        const drawn = parts.map((made, index) => {
            const part = typeof made.rings === 'function' ? { ...made, rings: made.rings(pose) } : made;
            if (only && !only.includes(part.name)) return null;
            const joint = at[part.on], balls = part.limb || pose.limbs?.[part.name] ? (pose.limbs?.[part.name] ?? part.limb.map(([a, b, c, r]) => [...place(joint, [a, b, c]), r])) : null;
            const sheet = pose.sheets?.[part.name];
            if (!balls && !part.rings && !sheet) return null;
            const depth = sheet ? sheet.outline.reduce((s, q) => s + q[2] / sheet.outline.length, 0) : balls ? balls.reduce((s, b) => s + b[2] / balls.length, 0) : place(joint, [0, (part.rings[0][0] + part.rings[part.rings.length - 1][0]) / 2, part.z ?? 0])[2];
            return { part, joint, balls, sheet, depth, index, layer: pose.layers?.[part.name] !== undefined ? pose.layers[part.name] : typeof part.layer === 'function' ? part.layer(depth, joint.turn[8]) : part.layer === undefined ? 0 : part.layer };
        }).filter((d) => d && d.layer !== null).flatMap((d) => {
            // A limb in front whose root stays behind: the whole of it there, and from its elbow on once more in front, with no line across.
            const { layer, to = 1 } = d.part.root ?? {};
            if (!d.balls || layer === undefined || d.layer <= layer || d.balls.length - to < 2) return [d];
            return [{ ...d, layer }, { ...d, balls: d.balls.slice(to), far: d.balls[to] }];
        }).sort((a, b) => a.layer - b.layer || a.index - b.index);

        return drawn.map(({ part, joint, balls, sheet, index, depth, far }) => {
            const own = seed * 7 + index * 57 + Math.floor(chance(index) * 90);
            let outline = null, lie = null;
            if (sheet) return {
                name: part.name, fill: part.fill, part, depth, seed: own, open: [], lie: () => [0, 1], middle: flat(sheet.outline[0]), outline: even(sheet.outline.map(flat), { step: 3 * Math.max(scale, 0.5), closed: true, smooth: 3 }),
                marks: (sheet.marks ?? []).map((m, i) => { const seed = own * 13 + i * 101; if (m.line) return { mark: m, runs: [m.line.map((p) => [...flat(p), 1])], seed }; const area = even(m.edge.map(flat), { step: 3 * Math.max(scale, 0.5), closed: true, smooth: 1 }); return { mark: m, area, rim: area.map(() => false), seed }; }),
            };
            if (balls) {
                const flatBalls = balls.map((b) => [...flat(b), b[3] * scale]);
                outline = form([flatBalls, ...(part.more ?? []).map(([a, b, c, r]) => [...flat(place(joint, [a, b, c])), r * scale])], { round: (part.round ?? 8) * scale, step: 4 * Math.max(scale, 0.6) });
                lie = (u, v) => {   // along the limb, toward its end
                    const way = [0, 0];
                    for (let i = 0; i + 1 < flatBalls.length; i++) {
                        const [a, b] = [flatBalls[i], flatBalls[i + 1]], d = [b[0] - a[0], b[1] - a[1]], l2 = d[0] ** 2 + d[1] ** 2 || 1e-6;
                        const t = Math.min(1, Math.max(0, ((u - a[0]) * d[0] + (v - a[1]) * d[1]) / l2)), near = 1 / (25 + (u - a[0] - d[0] * t) ** 2 + (v - a[1] - d[1] * t) ** 2) ** 2;
                        way[0] += d[0] * near; way[1] += d[1] * near;
                    }
                    const l = Math.hypot(...way) || 1;
                    return [way[0] / l, way[1] / l];
                };
            } else {
                outline = outlineOf(part, joint);
                // Down it, and away from its middle line; toward us, nearly end on, out from the end.
                const [a, b] = [part.rings[0][0], part.rings[part.rings.length - 1][0]].map((v) => flat(place(joint, [0, v, 0]))), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
                let wide = 0;
                lie = (u, v) => { wide ||= Math.max(...outline.map(([p, q]) => Math.abs((p - a[0]) * d[1] - (q - a[1]) * d[0]))) || 1; const off = ((u - a[0]) * d[1] - (v - a[1]) * d[0]) / wide, w = [d[0] + d[1] * off * 0.8, d[1] - d[0] * off * 0.8], m = Math.hypot(...w) || 1; return [w[0] / m, w[1] / m]; };
            }
            return {
                name: part.name, fill: part.fill, part, outline, lie, depth, seed: own, middle: balls ? outline[0] : flat(joint.at), root: balls?.length && !far ? [...flat(balls[0]), balls[0][3] * scale] : null,
                open: [...(far ? [[...flat(far), far[3] * 1.12 * scale]] : []), ...(part.joined && balls && !far ? [[...flat(balls[0]), balls[0][3] * part.joined * scale]] : []), ...(part.open ?? []).map(([a, b, c, r]) => [...flat(place(joint, [a, b, c])), r * scale]), ...(pose.opens?.[part.name] ?? []).map((o) => [...flat(o), o[3] * scale])],
                marks: ((typeof part.marks === 'function' ? part.marks(pose) : part.marks) ?? []).flatMap((m, i) => mark(part, joint, m, index * 40 + i) ?? []),
            };
        });
    }

    /** Draws it in flat paint and a hand's line, and gives the parts' outlines by name. */
    function draw(ctx, pose, { wander = 1.1, heavy = 0.35, line = 1, paint = (color) => color, tone = null, ...where } = {}) {
        const outlines = {}, scale = where.scale ?? 1, pen = scale * line, how = { width: width * pen, wander: wander * pen, heavy, color: inkColor };
        for (const { name, part, outline, open, marks, seed, middle } of shapes(pose, where)) {
            outlines[name] = outline;
            if (part.fill) fill(ctx, outline, paint(part.fill, middle, seed), { seed, loose: 0.8 * scale });
            const shade = part.fill && part.tone !== false && outline.length > 2 ? tone?.of(part.fill, part.name) : null, wide = shade ? Math.min(...[0, 1].map((e) => Math.max(...outline.map((q) => q[e])) - Math.min(...outline.map((q) => q[e])))) : 0;
            const inShade = shade ? () => { const l = Math.hypot(...tone.by), deep = Math.min(tone.deep ?? 0.3, 0.5) * wide, [dx, dy] = tone.by.map((v) => v / l * deep); ctx.save(); ctx.beginPath(); outline.forEach(([u, v], i) => (i ? ctx.lineTo(u, v) : ctx.moveTo(u, v))); ctx.closePath(); ctx.clip(); ctx.beginPath(); const far = wide * 40; ctx.rect(outline[0][0] - far, outline[0][1] - far, 2 * far, 2 * far); outline.forEach(([u, v], i) => (i ? ctx.lineTo(u - dx, v - dy) : ctx.moveTo(u - dx, v - dy))); ctx.closePath(); ctx.fillStyle = shade; ctx.fill('evenodd'); ctx.restore(); } : null;
            inShade?.();
            if (part.edgeLine !== false) handLine(ctx, outline, { ...how, width: (part.width ?? width) * pen, closed: true, seed, show: open.length ? (u, v) => !open.some((o) => Math.hypot(u - o[0], v - o[1]) < o[2]) : null });
            for (const { mark: m, area, rim, runs, seed: own } of marks) {
                for (const run of runs ?? []) ink(ctx, run, { ...how, heavy: 0, width: (m.width ?? width * 0.7) * (m.color ? scale : pen), color: m.color ?? inkColor, taper: m.taper ?? 0.2, seed: own, wander: wander * pen * 0.6, press: (t) => 0.45 + 0.55 * Math.min(1, run[Math.round(t * (run.length - 1))][2] * 2.2) });
                if (!area) continue;
                if (m.fill) fill(ctx, area, paint(m.fill, middle, own), { seed: own, loose: 0.5 * scale });
                if (m.edgeLine ?? !!(m.edge ?? m.belt)) for (const line of edgeRuns(area, rim, m.rim)) handLine(ctx, line, { ...how, width: (m.width ?? width * 0.8) * pen, seed: own, closed: line.length === area.length });
            }
        }
        return outlines;
    }

    return {
        draw, shapes,
        /** A place on a joint, in the figure's own space, as the pose has it: to hang a tail from. */
        where: (pose, joint, p = [0, 0, 0]) => place(stand(pose)[joint], p),
    };
}
