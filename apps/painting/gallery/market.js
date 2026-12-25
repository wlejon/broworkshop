// A market street in rain, in watercolour: far things pale and run together, near ones dark and sharp, and the
// street a mirror. Awnings are kept with masking fluid; the lamps under them are the only body colour but the rain.
import { box, camera, createPlan, ellipse } from '/lib/paint/plan.js';
import { dabs } from '/lib/paint/passage.js';
import { form } from '/lib/paint/form.js';
import { chance, waver } from '/lib/draw/line.js';

export const title = 'Market street in rain';
export const sheet = { width: 1200, height: 900, surface: 'paper', tooth: 0.9, palette: ['ochre', 'burntSienna', 'vermilion', 'rose', 'ultramarine', 'indigo', 'viridian', 'white'] };

// Metres: across, up and away from an eye 1.6 m over the middle of the street.
const EYE = 430, cam = camera({ horizon: EYE, center: 560, height: 1.6, focal: 900 }), at = (x, y, z) => cam.at([x, y, z]);
const front = (x, z0, z1, foot, top) => [at(x, top, z0), at(x, top, z1), at(x, foot, z1), at(x, foot, z0)];
// House fronts, far to near: [side, from, to, high, wash].
const HOUSES = [
    [-3.9, 15, 30, 9, { ultramarine: 0.09, rose: 0.06, ochre: 0.04 }], [4.3, 16, 30, 8.4, { ultramarine: 0.1, burntSienna: 0.07 }],
    [-3.9, 9, 15, 9.6, { ochre: 0.16, burntSienna: 0.13, ultramarine: 0.05 }], [4.3, 9.6, 16, 10.4, { rose: 0.09, burntSienna: 0.15, ultramarine: 0.1 }],
    [-3.9, 5, 9, 12, { burntSienna: 0.24, ultramarine: 0.16 }], [4.3, 5, 9.6, 12, { ochre: 0.17, ultramarine: 0.2, burntSienna: 0.12 }],
];
// Stalls: [wall, front, from, to, stripe].
const STALLS = [
    [-3.9, -2.35, 5.2, 8, { vermilion: 0.75, burntSienna: 0.1 }], [4.3, 2.6, 5.8, 9, { ultramarine: 0.6, viridian: 0.2 }],
    [-3.9, -2.3, 9, 12, { viridian: 0.5, ochre: 0.3 }], [4.3, 2.7, 10.5, 14.4, { vermilion: 0.5, ochre: 0.35 }], [-3.9, -2.4, 13.6, 17.4, { ultramarine: 0.35 }],
];
const awning = ([wall, x, z0, z1]) => [at(wall, 2.95, z0), at(wall, 2.95, z1), at(x, 2.3, z1), at(x, 2.3, z0)];
const valance = ([, x, z0, z1]) => [at(x, 2.32, z0), at(x, 2.32, z1), at(x, 2.06, z1), at(x, 2.06, z0)];
// People: [across, away, high, umbrella, coat], the nearest last.
const PEOPLE = [
    [-0.5, 19, 1.7, { indigo: 0.3 }, { indigo: 0.28, burntSienna: 0.12 }], [1.3, 16, 1.75, { rose: 0.3, ultramarine: 0.1 }, { indigo: 0.3 }], [-1.5, 12.5, 1.65, { ochre: 0.5, burntSienna: 0.15 }, { indigo: 0.45, burntSienna: 0.3 }],
    [1.55, 9.4, 1.72, { indigo: 0.6, burntSienna: 0.3 }, { burntSienna: 0.55, ultramarine: 0.25 }], [-0.95, 8.4, 1.6, { viridian: 0.5, indigo: 0.3 }, { ultramarine: 0.5, burntSienna: 0.35 }], [0.62, 5.9, 1.74, { vermilion: 0.95, rose: 0.25 }, { indigo: 0.85, burntSienna: 0.5 }],
];
/** An umbrella: a dome, and five scallops along its foot from right to left. */
function cover([x, z, h]) {
    const [u, v] = at(x + 0.05, h + 0.12, z), s = cam.size(z), r = 0.62 * s;
    const foot = Array.from({ length: 24 }, (_, i) => [u + r * (1 - i / 12), v + 0.02 * s - 0.06 * s * Math.abs(Math.sin(i / 12 * Math.PI * 2.5))]);
    return [...ellipse(u, v, r, 0.36 * s, { from: Math.PI, to: Math.PI * 2, points: 22 }), ...foot];
}
/** A coat seen from behind, one arm down and the other up to the umbrella. */
const coat = ([x, z, h]) => { const s = cam.size(z), g = (a, y, r) => { const [u, v] = at(x + a, y, z); return [u, v, r * s]; }; return form([[g(0, h - 0.36, 0.13), g(-0.01, h - 0.62, 0.2), g(0.01, 0.62, 0.25)], [g(-0.19, h - 0.42, 0.075), g(-0.26, h - 0.85, 0.07)], [g(0.19, h - 0.42, 0.075), g(0.17, h - 0.62, 0.07)]], { round: 0.1 * s, step: Math.max(2, s * 0.035) }); };
const STREET = [[-20, 900], at(-3.9, 0, 6.05), at(-3.9, 0, 30), at(4.3, 0, 30), at(4.3, 0, 5.9), [1220, 900]];

export function plan() {
    const p = createPlan(sheet);
    p.horizon(EYE); p.guide(p.vanishing([560, EYE]).fan(12, 0, Math.PI * 2));
    p.shape('sky', box(0, 0, 1200, EYE + 30), { color: '#dcdde0' });
    HOUSES.forEach(([x, z0, z1, h], i) => p.shape(`house ${i + 1}`, front(x, z0, z1, 0, h), { color: ['#b9b9c2', '#b6b3b9', '#a89a8d', '#a08e92', '#80716f', '#7c7c80'][i], edges: i < 2 ? 'lost' : 'soft' }));
    p.shape('street', STREET, { color: '#a5a6ae', edges: 'soft' });
    STALLS.slice(0, 4).forEach((s, i) => { p.shape(`under awning ${i + 1}`, front((s[0] + s[1]) / 2, s[2], s[3], 0, 2.3), { color: '#4b4246', edges: 'soft' }); p.shape(`awning ${i + 1}`, awning(s), { color: ['#d19a90', '#a0a9bc', '#a6b4a4', '#d3ab98'][i] }); });
    PEOPLE.slice(3).forEach((q, i) => { p.shape(`coat ${i + 1}`, coat(q), { color: '#3a3c46' }); p.shape(`umbrella ${i + 1}`, cover(q), { color: ['#41434d', '#48665f', '#c4473a'][i] }); });
    return p;
}

export function paint(p) {
    const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    plan().sketch(p, { only: ['awning 1', 'awning 2', 'coat 3', 'umbrella 3'], paint: { indigo: 0.5 }, press: 0.4, twice: false });
    p.passage('kept white', () => { for (const s of STALLS) { p.mask(awning(s), { layer: 'masks', ragged: 1 }); p.mask(valance(s), { layer: 'masks', ragged: 1 }); } p.mask(cover(PEOPLE[5]), { layer: 'masks' }); });

    // Rain light: one wash over all the page, warm low down. Then the end of the street into the damp.
    p.passage('air', () => {
        const all = [[-20, -20], [1220, -20], [1220, 920], [-20, 920]], o = { layer: 'air', ragged: 2, soft: 6 };
        p.area(all, { indigo: 0.045, burntSienna: 0.02 }, { ...o, water: 0.8, to: { ochre: 0.05, rose: 0.02 }, from: [0, 0], till: [0, 460] });
        p.flow(40);
        for (const [x, y, r] of [[470, 60, 40], [600, 120, 46], [700, 40, 44]]) p.stroke([[x - 60, y, r * 0.5], [x, y, r], [x + 70, y + 8, r * 0.5]], { indigo: 0.06, burntSienna: 0.03 }, { ...o, water: 0.3, soft: 24, wetOnly: true });
        p.flow(90); p.dry();
        // A tower and roofs at the far end, with no edge below.
        const far = { ultramarine: 0.13, rose: 0.05, burntSienna: 0.03 };
        p.area([[440, 446], [440, 318], [474, 296], [508, 318], [508, 292], [540, 292], [540, 214], [556, 156], [572, 214], [572, 300], [612, 300], [636, 276], [690, 312], [690, 446]], far, { ...o, water: 0.6, soft: 3, to: { ochre: 0.05, ultramarine: 0.03 }, from: [0, 180], till: [0, 440] });
        p.flow(50); p.dry();
    });

    // House fronts from the far end forward, each stronger than the last, and paler toward the street where the rain stands.
    HOUSES.forEach(([x, z0, z1, h, paint], i) => p.passage(`house ${i + 1}`, () => {
        const o = { layer: 'houses', ragged: i < 2 ? 3 : 1.4, soft: i < 2 ? 4 : 1.6 }, wall = front(x, z0, z1, 0.02, h), s = Math.min(1, 5 / z0) + 0.35;
        const pale = Object.fromEntries(Object.entries(paint).map(([n, v]) => [n, v * 0.62]));
        p.area(wall, paint, { ...o, water: 0.7, to: pale, from: [0, 120], till: [0, 470], uneven: 0.7 });
        p.flow(20);
        // Damp in the stone, down from the ledges.
        for (let k = 0; k < 7; k++) { const z = z0 + (z1 - z0) * chance(i, k, 1), top = at(x, h * (0.45 + 0.5 * chance(i, k, 2)), z), foot = at(x, h * 0.3 * chance(i, k, 3), z); p.stroke([[...top, 9 * s], [...foot, 15 * s]], k % 2 ? { indigo: 0.1, burntSienna: 0.05 } : { burntSienna: 0.12, ochre: 0.06 }, { ...o, water: 0.25, soft: 12, wetOnly: true }); }
        p.flow(50); p.dry();
        // Windows in rows, some hardly there, and a ledge under each row.
        const step = i < 2 ? 2.7 : 1.75, glass = { indigo: 0.2 + 0.42 * s, burntSienna: 0.12 + 0.2 * s };
        for (const up of [3.6, 6.4]) {
            if (up + 1.6 > h) continue;
            for (let z = z0 + 0.6, k = 0; z + 0.85 < z1; z += step, k++) {
                const pane = front(x, z, z + 0.85, up, up + 1.6);
                p.area(pane, chance(i, k, up) > 0.75 ? { ochre: 0.4, vermilion: 0.08 } : glass, { ...o, water: 0.45, ragged: 0.9, uneven: 0.8 });
                if (i > 3) { p.stroke([[...at(x, up + 0.8, z), 1.5], [...at(x, up + 0.8, z + 0.85), 1.3]], { white: 0.9 }, { ...o, water: 0.2 }); p.stroke([[...at(x, up - 0.08, z - 0.12), 3], [...at(x, up - 0.08, z + 0.97), 2.4]], glass, { ...o, water: 0.25 }); }
            }
            p.dry();
        }
        p.stroke([[...at(x, 3.05, z0), 3 * s], [...at(x, 3.05, z1), 2 * s]], glass, { ...o, water: 0.25, soft: 2 });
        // The edge it has against the next, a drainpipe's worth of dark.
        p.stroke([[...at(x, h, z1), 1.4 * s], [...at(x, 0, z1), 1.8 * s]], glass, { ...o, water: 0.25, soft: 2 });
        p.dry();
    }));

    // Wet ground: the sky's light in it, and under everything the colour of that thing run downward.
    p.passage('street', () => {
        const o = { layer: 'street', ragged: 2, soft: 3 };
        p.area(STREET, { indigo: 0.05, ochre: 0.04 }, { ...o, water: 0.85, to: { indigo: 0.17, burntSienna: 0.12 }, from: [0, 470], till: [0, 900], uneven: 0.6 });
        p.flow(20);
        for (const [i, s] of STALLS.entries()) for (let k = 0; k < 6; k++) {
            const [, x, z0, z1, paint] = s, z = z0 + (z1 - z0) * (k + chance(i, k)) / 6, [u, v] = at(x, 0, z), r = cam.size(z) * 0.1, l = cam.size(z) * (0.7 + 0.8 * chance(i, k, 2)), dark = k % 2;
            p.stroke([[u, v + 4, r * 0.8], [u + 3, v + l * 0.5, r], [u - 2, v + l, r * 0.5]], dark ? { indigo: 0.3, burntSienna: 0.24 } : Object.fromEntries(Object.entries(paint).map(([n, w]) => [n, w * 0.45])), { ...o, water: 0.3, soft: r * 0.7, wetOnly: true });
        }
        p.flow(45);
        // Light lifted out of it, level, where water stands.
        for (let i = 0; i < 15; i++) { const t = chance(i, 11) ** 1.4, y = 500 + t * 370, x = 560 + (chance(i, 12) - 0.5) * (260 + 900 * t), l = 30 + 150 * t; p.lift([[x - l / 2, y, 1.5], [x, y - 1, 2 + 6 * t], [x + l / 2, y + 1, 1.5]], 0.6, { area: false, soft: 4, layer: 'street' }); }
        p.flow(30); p.dry();
        // Setts, only near to and only some: rows level, and the joints to the one point.
        for (let i = 0; i < 120; i++) { const z = 3.1 + 5.5 * chance(i, 13) ** 1.5, x = -3.4 + 7.2 * chance(i, 14), row = Math.round(z * 5) / 5, [u, v] = at(x, 0, row), w = cam.size(row) * 0.11; if (v > 890 || waver(x * 1.3 + row, 5) < -0.1) continue; p.stroke([[u - w, v, 1], [u, v + 1.5, 1.7], [u + w, v, 0.8]], { indigo: 0.22, burntSienna: 0.18 }, { ...o, water: 0.22, soft: 1.5, ragged: 0.8 }); }
        p.dry();
    });

    // Stalls, far to near: the dark under the awning, the counter, then the masks off and the stripes.
    p.passage('under the awnings', () => {
        for (const [wall, x, z0, z1] of [...STALLS].sort((a, b) => b[2] - a[2])) {
            const o = { layer: 'stalls', ragged: 1.4, soft: 2 }, s = Math.min(1, 5.5 / z0), dark = { indigo: 0.25 + 0.5 * s, burntSienna: 0.25 + 0.5 * s }, back = wall * 0.94;
            p.area([at(back, 2.9, z0), at(x, 2.3, z0), at(x, 2.3, z1), at(x, 0.86, z1), at(x, 0.86, z0), at(back, 0.86, z0)], dark, { ...o, water: 0.5, uneven: 0.7 });
            p.flow(16);
            p.stroke([at(x, 1.95, z0 + 0.4), at(x, 1.95, z1 - 0.4)].map((q) => [...q, 16 * s]), { ochre: 0.6, vermilion: 0.1 }, { ...o, water: 0.35, soft: 12, wetOnly: true });
            p.flow(30); p.dry();
            const cloth = { burntSienna: 0.3 * s + 0.12, ultramarine: 0.16 * s + 0.06 };
            p.area(front(x, z0, z1, 0.05, 0.9), cloth, { ...o, water: 0.55, uneven: 0.7 });
            p.area([at(back, 0.9, z0), at(x, 0.9, z0), at(x, 0.05, z0), at(back, 0.05, z0)], { burntSienna: 0.35 * s + 0.15, indigo: 0.35 * s + 0.12 }, { ...o, water: 0.5 });
            p.flow(14); p.dry();
            for (let k = 1; k < 5; k++) { const z = z0 + (z1 - z0) * k / 5; p.stroke([[...at(x, 0.84, z), 1.4 * s], [...at(x, 0.1, z + 0.05), 3 * s]], dark, { ...o, water: 0.2, soft: 2 }); }
            p.stroke([[...at(x, 0.03, z0), 5 * s], [...at(x, 0.03, z1), 3 * s]], dark, { ...o, water: 0.3, soft: 4 });
            p.dry();
        }
    });
    p.unmask(undefined, { layer: 'masks' });
    p.passage('awnings', () => {
        for (const s of [...STALLS].sort((a, b) => b[2] - a[2])) {
            const [a, b, c, d] = awning(s), [e, f, g, h] = valance(s), n = 11, o = { layer: 'awnings', ragged: 0.9, soft: 1.2 };
            p.area([a, b, c, d], { indigo: 0.05, ochre: 0.04 }, { ...o, water: 0.5 }); p.dry();
            for (let k = 0; k < n; k += 2) {
                p.area([lerp(a, b, k / n), lerp(a, b, (k + 1) / n), lerp(d, c, (k + 1) / n), lerp(d, c, k / n)], s[4], { ...o, water: 0.5, uneven: 0.7 });
                const [l, r, u, v] = [lerp(e, f, k / n), lerp(e, f, (k + 1) / n), lerp(h, g, (k + 1) / n), lerp(h, g, k / n)];
                p.area([l, r, u, [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2 + (v[1] - l[1]) * 0.3], v], s[4], { ...o, water: 0.45 });
            }
            p.dry();
            // One clear shade over the valance, stripes and all, and the drip along its foot.
            p.area([e, f, g, h], { indigo: 0.17, burntSienna: 0.08 }, { ...o, water: 0.4 });
            p.dry();
        }
    });

    // People, all backs and umbrellas; and each let down into the street, soft, in one stroke or two.
    p.passage('people', () => PEOPLE.forEach((q, i) => {
        const [x, z, , brolly, cloth] = q, s = cam.size(z), [fx, fy] = at(x, 0, z), o = { layer: 'people', ragged: 0.8, soft: 1.4 };
        p.stroke([[fx, fy + 3, 0.16 * s], [fx + 0.03 * s, fy + 0.5 * s, 0.19 * s], [fx - 0.02 * s, fy + 0.95 * s, 0.09 * s]], Object.fromEntries(Object.entries(cloth).map(([n, v]) => [n, v * 0.6])), { ...o, water: 0.4, soft: 0.07 * s, ragged: 4 });
        if (i > 2) p.stroke([[fx - 0.3 * s, fy + 1.2 * s, 0.05 * s], [fx + 0.05 * s, fy + 1.22 * s, 0.12 * s], [fx + 0.36 * s, fy + 1.2 * s, 0.05 * s]], Object.fromEntries(Object.entries(brolly).map(([n, v]) => [n, v * 0.45])), { ...o, water: 0.4, soft: 0.06 * s, ragged: 4 });
        p.dry();
        for (const [e, step] of [[-0.09, 0.06], [0.1, -0.05]]) p.stroke([[...at(x + e, 0.7, z), 0.075 * s], [...at(x + e * 1.1, 0.3, z), 0.055 * s], [fx + e * 1.1 * s, fy + step * s, 0.05 * s], [fx + (e * 1.1 + 0.03) * s, fy + (step + 0.015) * s, 0.045 * s]], { indigo: cloth.indigo ?? 0.4, burntSienna: 0.3 }, { ...o, water: 0.3 });
        p.dry();
        p.area(coat(q), cloth, { ...o, water: 0.55, uneven: 0.7 });
        p.flow(20);
        if (i > 2) p.stroke([[...at(x + 0.12, 1.15, z), 0.08 * s], [...at(x + 0.16, 0.6, z), 0.1 * s]], { indigo: 0.6, burntSienna: 0.3 }, { ...o, water: 0.25, soft: 0.05 * s, wetOnly: true });
        p.dry();
        p.stroke([[...at(x, q[2] - 0.17, z), 0.095 * s], [...at(x, q[2] - 0.1, z), 0.09 * s]], { burntSienna: 0.6, indigo: 0.4 }, { ...o, water: 0.35 });
        p.dry();
        p.area(cover(q), brolly, { ...o, water: 0.6, uneven: 0.6 });
        p.flow(15); p.dry();
        const [u, v] = at(x + 0.05, q[2] + 0.12, z), top = [u, v - 0.36 * s];
        if (i > 2) {
            p.stroke([[u + 0.6 * s, v - 0.02 * s, 0.03 * s], [u + 0.42 * s, v - 0.2 * s, 0.09 * s], [u + 0.1 * s, v - 0.32 * s, 0.03 * s]], Object.fromEntries(Object.entries(brolly).map(([n, w]) => [n, w * 0.6]).concat([['indigo', 0.3]])), { ...o, water: 0.35, soft: 0.05 * s });
            for (const e of [-0.37, -0.12, 0.12, 0.37]) p.stroke([[...top, 0.8], [u + e * 0.75 * s, v - 0.22 * s, 1], [u + e * s, v - 0.01 * s, 1]], { indigo: 0.5, burntSienna: 0.2 }, { ...o, water: 0.2, ragged: 0.4 });
        }
        p.stroke([[...top, 1.4], [top[0], top[1] - 0.07 * s, 0.9]], { indigo: 0.8 }, { ...o, water: 0.2, ragged: 0.3 });
        p.dry();
    }));

    // Body colour: what is for sale, the lamps, and the rain.
    p.use({ medium: 'gouache', brush: 'round', layer: 'goods' });
    const heaps = [['#c8452c', '#e0a83a', '#6f8f4a', '#d97a2e'], ['#e3b13f', '#7d9a52', '#c23f34', '#e9d9b4'], ['#d98a35', '#87a05a', '#b8402f'], ['#7f9a55', '#dba83c'], ['#c96a3a', '#8b9a5e']];
    STALLS.forEach(([, x, z0, z1], i) => p.passage('goods', () => {
        const n = heaps[i].length;
        for (let h = 0; h < n; h++) for (let k = 0; k < 15; k++) {
            const row = Math.floor(k / 6), z = z0 + (z1 - z0) * (h + 0.14 + 0.72 * ((k % 6) + row * 0.5 + 0.3 * chance(i, h, k)) / 6) / n, [u, v] = at(x + Math.sign(x) * (0.1 + 0.1 * row), 0.95 + row * 0.085, z), s = cam.size(z) * 0.1;
            p.brush([[u, v], [u + 0.6, v - 0.6]], heaps[i][h], { size: Math.max(2.6, s), manner: 'dab' });
            if (s > 8 && k % 2) p.brush([[u - s * 0.15, v - s * 0.2]], '#f3dcae', { size: s * 0.28, manner: 'dab' });
        }
    }));
    p.passage('lamps', () => STALLS.forEach(([, x, z0, z1], i) => { for (const t of i < 2 ? [0.26, 0.74] : [0.5]) {
        const z = z0 + (z1 - z0) * t, [u, v] = at(x + Math.sign(x) * 0.2, 1.93, z), s = cam.size(z), [, g] = at(x, 0, z);
        p.brush([[u, v]], '#f3bd62', { size: 0.17 * s, manner: 'dab', load: 0.5 }); p.brush([[u, v]], '#fff0c2', { size: 0.09 * s, manner: 'dab' });
        for (let k = 0; k < 7; k++) { const y = g + (0.35 + k * 0.17) * s, w = (0.05 + 0.05 * chance(i, k, 3)) * s; if (y < 890) p.brush([[u - Math.sign(x) * 0.3 * s - w, y], [u - Math.sign(x) * 0.3 * s + w, y + 1]], k < 3 ? '#efc684' : '#cfae86', { size: Math.max(2, 0.032 * s), manner: 'press and lift' }); }
    } }));
    p.passage('rain', () => {
        for (let i = 0; i < 130; i++) { const x = 1240 * chance(i, 21) - 10, y = 860 * chance(i, 22), l = 24 + 46 * chance(i, 23); p.brush([[x, y], [x - l * 0.16, y + l]], '#e6eaee', { brush: 'rigger', size: 1.5 + 1.1 * chance(i, 24), manner: 'drag lightly', press: 1.3 }); }
        // Where it strikes the ground: a small ring, seen low.
        for (let i = 0; i < 34; i++) { const z = 3.3 + 7 * chance(i, 25), [x, y] = at(-2 + 4.2 * chance(i, 26), 0, z), r = cam.size(z) * 0.045; if (y < 890) p.brush(ellipse(x, y, r, r * 0.28, { from: 0.4, to: 5.6, points: 10 }), '#eef0f2', { brush: 'rigger', size: 1.8, manner: 'draw evenly' }); }
    });
    dabs(p, STREET, ['#e9ebee', '#dfe3e8'], { brush: 'round', size: 3.4, every: 46, long: 6, lie: 0, stray: 0.03, gather: 0.9, vary: 0.7, where: (x, y) => (y - 470) / 500, manner: 'press and lift', name: 'shine' });
}
