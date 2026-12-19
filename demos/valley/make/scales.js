// scales.js — what a scaled beast (beast.js, `scaled`) has that a furred one
// has not: a dragon's, a lizard's or a crocodile's. Jaws that stand open with
// teeth in them, ridges over its eyes, a row of spines from its head to its
// tail's end, and its scales in its colours.
const mix = (a, b, t) => a + (b - a) * t;
const over = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** What a scaled beast is, as far as `o` does not say: its proportions from its height. */
export function likeScaled(o) {
    const H = o.high ?? 1, winged = !!o.wings;
    return {
        ...o, hair: 0, ears: { long: 0, ...o.ears },
        neck: { long: Math.min(3, (winged ? 0.85 : 0.3) * H), up: winged ? 0.55 : 0.12, ...o.neck },
        head: { long: Math.min(2, 0.5 * H), muzzle: 0.6, wide: 1.15, ...o.head },
        tail: { long: Math.min(8, 1.9 * H), thick: Math.min(1, 0.17 * H), up: -0.15, ...o.tail },
        ...(o.horns === undefined && winged ? { horns: { long: 0.34 * H, thick: 0.045 * H, out: 0.25, back: 0.9 } } : {}),
    };
}

/** How deep its upper jaw is below the line of its face, t of the way along it. */
const upper = (t, deep, muzzle) => deep * (t < 0.52 ? mix(0.92, mix(0.72, 0.6, muzzle), (t - 0.28) / 0.24) : t < 0.8 ? mix(mix(0.72, 0.6, muzzle), mix(0.56, 0.44, muzzle), (t - 0.52) / 0.28) : mix(mix(0.56, 0.44, muzzle), mix(0.44, 0.32, muzzle), (t - 0.8) / 0.18));
/** Where the top of its lower jaw is, t of the way along: hung open. */
const lower = (t, deep) => deep * mix(0.7, 0.98, Math.max(0, (t - 0.15) / 0.75));

/** Its jaw, its brows and its nostrils, added to `body` (fleshOf). `m` is what beast.js measures of it. */
export function jawsOf({ add, both }, { at, deep, wide, HL }) {
    add('head', at(0.0, 0.84 * deep), at(0.5, lower(0.5, deep) + 0.12 * deep), 0.2 * deep, 0.12 * deep, { flat: 0.78 * wide / (0.2 * deep), melt: 0.05 * deep });
    add('head', at(0.5, lower(0.5, deep) + 0.12 * deep), at(0.92, lower(0.92, deep) + 0.06 * deep), 0.12 * deep, 0.065 * deep, { flat: 0.42 * wide / (0.1 * deep), melt: 0.03 * deep });
    both((s, p) => {
        add('head', p(at(-0.02, -0.04 * deep, 0.66 * wide)), p(at(0.4, 0.0, 0.6 * wide)), 0.1 * deep, 0.055 * deep, { melt: 0.05 * deep });
        add('head', p(at(0.9, 0.0, 0.2 * wide)), p(at(0.97, 0.03 * deep, 0.2 * wide)), 0.075 * deep, 0.06 * deep, { melt: 0.04 * deep });
        add('head', p(at(0.02, 0.62 * deep, 0.8 * wide)), p(at(-0.2 - 0.05 * HL, 0.45 * deep, 1.15 * wide)), 0.12 * deep, 0.02 * deep, { melt: 0.05 * deep });
    });
}

/** Its teeth and its spines: `tools` is skinned()'s (lib/nature/beast.js), `size` how long the spines are beside the usual. */
export function spinesOf({ vertex, sheet }, b, { at, along, deep, wide, muzzle, H, D, L, up, HL }, frame, size) {
    const of = frame.of, A = frame.at, bone = [0.62, 0.54, 0.4], spine = b.colors.horns ?? over(b.colors.back ?? b.tint, [0.02, 0.016, 0.014], 0.55);
    /** A cone from `foot` to `tip`, `far` to its sides along `way` and `thin` across it. */
    const cone = (foot, tip, way, far, thin, color, on) => {
        const d = unit(tip.map((v, i) => v - foot[i])), w = way.reduce((s, v, i) => s + v * d[i], 0), e1 = unit(way.map((v, i) => v - w * d[i])), e2 = cross(e1, d);
        sheet([0, 0.5, 1].map((t) => Array.from({ length: 9 }, (_, i) => {
            const a = i / 8 * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), k = Math.max(0.02, t);
            return vertex(tip.map((v, j) => mix(v, foot[j], t) + k * (far * c * e1[j] + thin * s * e2[j])), unit(d.map((v, j) => 0.25 * v + c / far * thin * e1[j] + s * e2[j])), over(color, [0.8, 0.74, 0.62], 0.25 * (1 - t)), 0, on);
        })), false);
    };
    const face = unit(at(1, 0).map((v, i) => v - at(0, 0)[i])), down = unit(at(0, 1).map((v, i) => v - at(0, 0)[i])), broad = (t) => wide * (t < 0.52 ? 0.6 : t < 0.8 ? mix(0.56, 0.42, (t - 0.52) / 0.28) : mix(0.42, 0.26, (t - 0.8) / 0.18));
    for (const s of [-1, 1]) for (let k = 0; k < 9; k++) {
        const t = 0.36 + 0.072 * k, long = deep * (k === 7 || k === 2 ? 0.24 : 0.13 + 0.04 * ((k * 7) % 3));
        const tooth = (from, way, n) => cone(from, from.map((v, i) => v + way * n * down[i]), face, 0.045 * deep, 0.035 * deep, bone, of.head);
        tooth(at(t, 0.93 * upper(t, deep, muzzle), s * 0.82 * broad(t)), 1, long);
        if (k < 8) tooth(at(t + 0.035, lower(t, deep) + 0.05 * deep, s * 0.66 * broad(t)), -1, 0.75 * long);
    }
    if (size <= 0) return;
    const usual = 0.12 * H * size, row = [], back = 0.42 * deep;
    // Up its neck, along its back and down its tail, each leaning the way it goes back.
    for (let t = 0.96; t > 0.02; t -= Math.max(0.07, 0.1 * H / Math.max(0.2, along(1)[1] - along(0)[1] + along(1)[2] - along(0)[2]))) {
        const p = along(t), r = mix(Math.max(0.34 * D, back), back, Math.min(1, t * 1.4)) * 0.93;
        row.push([[0, p[1] + r * Math.cos(up), p[2] - r * Math.sin(up)], [0, Math.cos(up), -Math.sin(up)], [0, -Math.sin(up), -Math.cos(up)], 0.6 + 0.4 * (1 - t), t > 0.7 ? 'neck2' : t > 0.36 ? 'neck1' : 'neck0']);
    }
    for (let z = 0.38 * L; z > -0.5 * L; z -= 0.12 * H) row.push([[0, H - (z < -0.4 * L || z > 0.36 * L ? 0.09 : 0.04) * D, z], [0, 1, 0], [0, 0, -1], 1.1, z < -0.18 * L ? 'pelvis' : z < 0.08 * L ? 'loin' : 'chest']);
    const names = ['tail', 'tail1', 'tail2'], pts = [...names.map((n) => A[of[n]]), frame.tail.tip], thick = Math.min(b.tail?.thick ?? 0.1 * H, 0.3 * D), all = pts.slice(1).reduce((s, p, i) => s + Math.hypot(...p.map((v, k) => v - pts[i][k])), 0);
    for (let d = 0.05 * H; d < 0.94 * all; d += 0.11 * H) {
        const t = d / all * 3, k = Math.min(2, Math.floor(t)), p = pts[k].map((v, i) => mix(v, pts[k + 1][i], t - k)), way = unit(pts[k + 1].map((v, i) => v - pts[k][i])), n = [0, -way[2], way[1]], r = thick * mix([1, 0.8, 0.6][k], [0.8, 0.6, 0.3][k], t - k) * 0.9;
        row.push([p.map((v, i) => v + r * n[i]), n, way, 1 - 0.65 * d / all, names[k]]);
    }
    for (const [p, n, way, s, on] of row) { const l = usual * s; cone(p.map((v, i) => v - 0.12 * l * n[i]), p.map((v, i) => v + l * (0.95 * n[i] + 0.55 * way[i])), way, 0.42 * l, 0.1 * l, spine, of[on]); }
    // The blade at its tail's end.
    const tip = frame.tail.tip, way = unit(tip.map((v, i) => v - pts[2][i])), l = 0.22 * H * Math.max(0.6, size);
    for (const s of [-1, 1]) cone(tip.map((v, i) => v - 0.3 * l * way[i]), tip.map((v, i) => v + 0.5 * l * way[i] + (i === 0 ? s * 0.55 * l : 0)), way, 0.4 * l, 0.07 * l, spine, of.tail2);
    cone(tip.map((v, i) => v - 0.2 * l * way[i]), tip.map((v, i) => v + 1.5 * l * way[i]), [1, 0, 0], 0.3 * l, 0.06 * l, spine, of.tail2);
}

/** Its colour `c` at [x, y, z] with its scales in it: `t`, `s` where that is on its face (along, and down in its depths) and `headed` how much it is one. */
export function scaled(c, [x, y, z], { D, wide }, t, s, headed) {
    // (Inside its mouth it is red.)
    if (headed > 0.5 && t > 0.3 && Math.abs(x) < 0.9 * wide && s > 0.5 && s < 0.9) return over(c, [0.16, 0.02, 0.02], 0.8 * Math.min(1, (t - 0.3) / 0.12));
    const g = 0.14 * D * (1 - 0.5 * headed), u = (z + 0.9 * y) / g, v = (z - 0.9 * y + 0.3 * Math.abs(x)) / g, edge = Math.min(Math.abs(Math.sin(Math.PI * u)), Math.abs(Math.sin(Math.PI * v)));
    return c.map((k) => k * mix(0.5, 1.14, Math.min(1, edge / 0.45)));
}
