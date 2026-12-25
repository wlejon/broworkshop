// A snowy lane, in watercolour: the paper is the snow. Light things are kept with masking fluid, the sky is
// run in wet, and everything dark goes on after, from far to near.
import { createPlan, box } from '/lib/paint/plan.js';
import { dabs, spatter } from '/lib/paint/passage.js';
import { branches, broken, fringe } from '/lib/paint/form.js';
import { chance, waver } from '/lib/draw/line.js';

export const title = 'Snowy lane';
export const sheet = { width: 1200, height: 860, surface: 'paper', tooth: 1.1, palette: ['ochre', 'burntSienna', 'vermilion', 'ultramarine', 'cobalt', 'indigo', 'sepia', 'rose'] };

const EYE = 400, FAR = [640, EYE];
const LANE = [[610, 432], [676, 432], [742, 520], [860, 660], [1040, 860], [240, 860], [452, 660], [566, 520]];
const COTTAGE = { wall: [[770, 296], [962, 286], [962, 432], [770, 420]], roof: [[748, 304], [806, 208], [936, 200], [990, 292]], gable: [[962, 286], [1052, 302], [1052, 436], [962, 432]] };
const FENCE = Array.from({ length: 9 }, (_, i) => { const t = 1 - 1 / (1 + i * 0.36); return [60 + (590 - 60) * t, 760 + (446 - 760) * t, 1 - t]; });
// The big tree at the left, near to us.
const OAK = branches([188, 640], { tall: 600, thick: 20, lean: 0.07, deep: 6, spread: 1.05, rise: 0.22, fine: 0.7, seed: 7 });
/** Where a wheel has gone, from far to near: [x, y, half width]. */
const track = (a, b, w) => Array.from({ length: 12 }, (_, i) => { const t = (i / 11) ** 1.6; return [a[0] + (b[0] - a[0]) * t + 12 * waver(i / 2.4, w + a[0]) * t, a[1] + (b[1] - a[1]) * t, 1.2 + w * t]; });

export function plan() {
    const p = createPlan(sheet), v = p.vanishing(FAR);
    p.horizon(EYE); p.guide(v.to([240, 860])); p.guide(v.to([1040, 860])); p.guide(v.to([60, 640]));
    p.shape('sky', box(0, 0, 1200, 420), { color: '#c3c6d2' });
    p.shape('snow', [[0, 430], [600, 424], [1200, 440], [1200, 860], [0, 860]], { color: '#e6e5e6', edges: 'soft' });
    p.shape('far trees', [[0, 380], [160, 350], [330, 372], [520, 390], [640, 410], [740, 392], [740, 432], [0, 440]], { color: '#9da2b6', edges: 'soft' });
    p.shape('lane', LANE, { color: '#c4c5d0', edges: 'soft' });
    p.shape('cottage', COTTAGE.wall, { color: '#c39a80' });
    p.shape('gable', COTTAGE.gable, { color: '#8f7278' });
    p.shape('roof', COTTAGE.roof, { color: '#eeeeef' });
    return p;
}

export function paint(p) {
    const wash = { ragged: 1.2 };
    plan().sketch(p, { only: ['lane', 'cottage', 'gable', 'roof'], paint: { sepia: 0.5 }, press: 0.55, twice: false });

    // Kept white: the roof, the snow on the fence, the lamp of the window.
    p.passage('masking', () => {
        p.mask([...COTTAGE.roof.slice(0, 3), [990, 292], [960, 288], [770, 298]], { layer: 'masks' });
        for (const [x, y, s] of FENCE) p.mask([[x - 8 * s, y - 118 * s, 5 * s + 1], [x + 8 * s, y - 120 * s, 5 * s + 1]], { area: false, layer: 'masks' });
        for (const h of [92, 50]) p.mask(FENCE.map(([x, y, s]) => [x, y - h * s - 6 * s, 3.4 * s + 0.6]), { area: false, layer: 'masks' });
    });

    // The sky wet in wet: warm low down, grey blue over it, heavier to the left.
    p.passage('sky', () => {
        const over = [[-20, -20], [1220, -20], [1220, 425], [700, 418], [400, 426], [-20, 434]], o = { ...wash, layer: 'sky', ragged: 3, soft: 8 };
        p.area(over, {}, { ...o, water: 0.75 });
        p.area(over, { ochre: 0.09, rose: 0.05 }, { ...o, water: 0.2, tone: (x, y) => Math.max(0, Math.min(1, (y - 120) / 260)) });
        p.area(over, { cobalt: 0.2, burntSienna: 0.07 }, { ...o, water: 0.25, to: { cobalt: 0.05, rose: 0.03 }, from: [300, 0], till: [560, 400] });
        p.flow(40);
        for (const [x, y, r] of [[120, 90, 74], [260, 130, 60], [420, 70, 66], [60, 210, 58], [640, 110, 46], [900, 60, 60], [1080, 120, 50]]) p.stroke([[x - 90, y + 10, r * 0.5], [x, y, r], [x + 120, y - 6, r * 0.45]], { indigo: 0.09, burntSienna: 0.075 }, { layer: 'sky', water: 0.35, soft: 26, wetOnly: true });
        p.flow(130);
        // The far trees touched in while it is damp, so that they have no edge above.
        for (let i = 0; i < 26; i++) { const x = i * 29 + chance(i, 1) * 22, t = 40 + 26 * waver(i / 3, 5) + chance(i, 2) * 26; if (x < 742) p.stroke([[x, 434, 15], [x + 4, 434 - t * 0.5, 13], [x + 2, 434 - t, 7]], { indigo: 0.13, burntSienna: 0.08 }, { layer: 'sky', water: 0.22, soft: 13 }); }
        p.dry();
    });

    // Shadow over the snow: blue, and kept light. It is this that makes the paper white.
    p.passage('snow', () => {
        const o = { layer: 'snow', soft: 5, ragged: 3 };
        p.area([[0, 500], [250, 470], [560, 440], [596, 452], [470, 610], [260, 700], [0, 742]], { cobalt: 0.12, rose: 0.02 }, { ...o, water: 0.6, tone: (x, y) => 0.35 + 0.65 * Math.max(0, waver(x / 210 + y / 60, 3)) });
        // (The snow by the lane is damp first, so that it has no edge there.)
        p.area([[600, 428], [690, 428], [770, 520], [900, 660], [1100, 870], [180, 870], [410, 660], [540, 520]], {}, { ...o, water: 0.45, soft: 16, ragged: 6 });
        p.area(LANE, { indigo: 0.045, burntSienna: 0.03 }, { ...o, water: 0.5, soft: 16, ragged: 7, to: { indigo: 0.11, burntSienna: 0.085, sepia: 0.02 }, from: [640, 440], till: [600, 860] });
        p.flow(70);
        // Wheels have gone here, more than once and not lately: damp hollows that come and go, with snow drifted between.
        const wheels = [track([628, 440], [402, 880], 24), track([656, 440], [838, 880], 24)];
        wheels.forEach((w, i) => broken(w, { long: 6, gap: 3.4, wander: 0.5, seed: 3 + i }).forEach((s) => p.stroke(s, { indigo: 0.11, burntSienna: 0.085, sepia: 0.03 }, { layer: 'snow', water: 0.35, soft: 13, ragged: 6 })));
        p.dry();
        // A dry brush at the near edge of a few of them, that catches on the paper: where the snow has frozen and broken.
        wheels.forEach((w, i) => broken(w.map(([x, y, r]) => [x + r * 0.5, y + r * 0.2, r * 0.36]), { long: 7, gap: 13, wander: 1.1, uneven: 0.7, seed: 11 + i }).forEach((s) => p.stroke(s.map((q) => [...q, 0.7]), { indigo: 0.17, sepia: 0.12 }, { layer: 'snow', water: 0.12, dry: 0.55 })));
        p.dry();
        p.area([[1200, 480], [980, 470], [800, 466], [760, 480], [900, 640], [1080, 830], [1200, 860]], { cobalt: 0.13, rose: 0.025 }, { ...o, water: 0.6, tone: (x, y) => 0.25 + 0.75 * Math.max(0, waver(x / 170 - y / 70, 8)) });
        p.dry();
    });

    p.passage('cottage', () => {
        const o = { layer: 'cottage', ragged: 0.8, soft: 1.5 };
        p.area(COTTAGE.wall, { ochre: 0.26, burntSienna: 0.16 }, { ...o, water: 0.6, to: { rose: 0.12, burntSienna: 0.2 }, from: [770, 300], till: [962, 430] });
        p.flow(30);
        p.stroke([[780, 418, 9], [860, 424, 11], [952, 428, 9]], { cobalt: 0.2 }, { ...o, water: 0.3, soft: 10 });
        p.dry();
        p.area(COTTAGE.gable, { ultramarine: 0.24, burntSienna: 0.26 }, { ...o, water: 0.6 });
        p.dry();
        // Under the eaves, and the openings.
        p.area([[770, 298], [962, 287], [962, 302], [770, 313]], { ultramarine: 0.3, burntSienna: 0.2 }, { ...o, water: 0.4, soft: 4 });
        for (const x of [800, 906]) p.area(box(x, 330, 30, 38), x === 906 ? { ochre: 0.5, vermilion: 0.12 } : { indigo: 0.8, sepia: 0.3 }, { ...o, water: 0.45 });
        p.area([[848, 340], [880, 339], [880, 426], [848, 424]], { burntSienna: 0.7, sepia: 0.4 }, { ...o, water: 0.5 });
        p.area(box(996, 340, 24, 34), { indigo: 0.9 }, { ...o, water: 0.4 });
        p.area([[838, 206], [838, 164], [868, 162], [868, 204]], { burntSienna: 0.45, ultramarine: 0.2 }, { ...o, water: 0.45 });
        p.dry();
        for (const x of [815, 921]) for (const l of [[[x, 330], [x, 368]], [[x - 15, 349], [x + 15, 349]]]) p.stroke(l.map(([u, v]) => [u, v, 1.1]), { sepia: 0.9 }, { ...o, water: 0.2 });
        // Smoke lifted out of the sky while it is damp again.
        p.stroke([[854, 158, 7], [866, 128, 12], [850, 92, 17], [880, 54, 24]], {}, { layer: 'cottage', water: 0.45, soft: 9 });
        p.lift([[854, 158, 6], [866, 128, 11], [850, 92, 15], [880, 54, 20]], 0.7, { area: false, soft: 10, layer: 'cottage' });
        p.dry();
    });
    p.unmask(undefined, { layer: 'masks' });
    p.passage('roof', () => {
        p.area([[748, 304], [778, 254], [860, 262], [990, 290], [962, 296], [770, 306]], { cobalt: 0.16, rose: 0.03 }, { layer: 'cottage', water: 0.5, soft: 14, ragged: 4 });
        p.stroke([[748, 305, 1.6], [860, 299, 2], [990, 293, 1.6]], { ultramarine: 0.5, burntSienna: 0.4 }, { layer: 'cottage', water: 0.25 });
        p.dry();
    });

    // Trees: strong and dark on the left and near, thinner behind the cottage.
    p.passage('trees', () => {
        for (const [x, y, tall, r, s, lean, paint] of [[1100, 440, 300, 7, 4, 0.05, { indigo: 0.35, burntSienna: 0.3 }], [708, 430, 170, 4, 9, -0.06, { indigo: 0.3, burntSienna: 0.25 }], [560, 436, 150, 3.4, 12, 0.08, { indigo: 0.28, burntSienna: 0.22 }], [188, 640, 560, 20, 7, 0.07, { sepia: 1.1, ultramarine: 0.7 }]]) {
            for (const limb of r > 10 ? OAK : branches([x, y], { tall: tall * 1.05, thick: r, lean, deep: 5, fine: 0.55, seed: s })) p.stroke(limb.map(([u, v, w]) => [u, v, Math.max(0.55, w)]), paint, { layer: 'trees', water: 0.32, ragged: 0.6, soft: 1.2 });
            p.flow(20);
            // Colour let into the trunk while it is wet.
            if (r > 10) { p.stroke([[x - 9, y - 20, 6], [x - 5, y - 130, 5]], { burntSienna: 0.7 }, { layer: 'trees', water: 0.3, wetOnly: true, soft: 5 }); p.flow(50); }
            p.dry();
        }
    });
    p.passage('fence', () => {
        const wood = { sepia: 0.75, ultramarine: 0.3 }, o = { layer: 'fence', water: 0.3, ragged: 0.7, soft: 1.2 };
        for (const h of [92, 50]) p.stroke(FENCE.map(([x, y, s]) => [x, y - h * s, 5 * s + 0.6]), wood, o);
        for (const [x, y, s] of FENCE) { p.stroke([[x, y, 8 * s + 0.8], [x + 1, y - 112 * s, 7.5 * s + 0.8]], wood, o); }
        p.dry();
        // Each post's shadow lies on the snow, away from the light.
        for (const [x, y, s] of FENCE) p.stroke([[x, y, 7 * s + 0.8], [x + 70 * s, y + 16 * s, 6 * s + 0.6], [x + 150 * s, y + 26 * s, 3 * s + 0.4]], { cobalt: 0.3, rose: 0.04 }, { ...o, soft: 3 });
        p.dry();
    });
    // Grass through the snow, and the shadow of the big tree over all.
    p.passage('grasses', () => {
        for (const [x, y, n] of [[40, 792, 12], [300, 716, 8], [980, 700, 12], [1130, 800, 14], [470, 590, 6]]) for (const h of fringe([[x - n * 4, y], [x + n * 4, y], [x + n * 4, y + 6], [x - n * 4, y + 6]], { length: 30, every: 9, thick: 1.3, lean: [0.25, -0.5], seed: x, where: (u, v) => (v < y + 3 ? 1 : 0) })) p.stroke(h, { ochre: 0.6, sepia: 0.55 }, { layer: 'grasses', water: 0.2, ragged: 0.3 });
        for (const w of [[[206, 648], [420, 704], [700, 742], [1000, 742]], [[330, 690], [520, 760], [760, 826]]]) p.stroke(w.map(([u, v], i) => [u, v, 13 - i * 2.6]), { cobalt: 0.22, rose: 0.04 }, { layer: 'grasses', water: 0.4, soft: 5, ragged: 3 });
        p.dry();
    });
    // Snow in the crooks of the tree, and a little still falling: the only white paint.
    p.use({ medium: 'gouache', layer: 'snowfall', brush: 'round' });
    p.passage('snow on the boughs', () => {
        // On the upper side of those limbs that lie level enough to hold any, and not all along.
        OAK.forEach((limb, i) => { const s = limb.slice(1, 4), [a, b] = [s[0], s[2]]; if (a[2] > 1.6 && Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) * 0.9 && chance(i, 6) > 0.3) p.brush(s.map(([x, y, r]) => [x, y - r * 0.8]), { white: 1.2 }, { size: Math.max(2.4, a[2] * 0.9), manner: 'press and lift' }); });
    });
    dabs(p, box(0, 0, 1200, 860), [{ white: 1.1 }, { white: 0.8, cobalt: 0.03 }], { size: 4.6, every: 54, long: 0, gather: 0.6, vary: 1, name: 'snow falling' });
    spatter(p, [980, 640], { white: 1.1 }, { spread: 240, drops: 26, size: 5, seed: 6 });
}
