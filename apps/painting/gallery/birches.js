// Birches by a lake in autumn, in thick oil: a dark far shore first, gold over it, and the white trunks
// laid last with a loaded brush over all of that, then their double in the water.
import { box, createPlan } from '/lib/paint/plan.js';
import { blockIn, dabs, glaze, lose, underpaint } from '/lib/paint/passage.js';
import { form } from '/lib/paint/form.js';
import { chance, waver } from '/lib/draw/line.js';

export const title = 'Birches by the lake';
export const sheet = { width: 1240, height: 900, surface: 'canvas', palette: ['lemon', 'ochre', 'vermilion', 'burntSienna', 'ultramarine', 'viridian', 'crimson', 'white'] };

const SHORE = 470, BANK = [[0, 716], [190, 700], [420, 724], [640, 770], [830, 838], [960, 900], [0, 900]];
const FAR = [[-10, 330], [120, 296], [260, 318], [410, 276], [560, 306], [730, 268], [900, 300], [1060, 262], [1250, 296], [1250, SHORE], [-10, SHORE]];
// Each trunk: where it stands, how thick there, how far it leans by the top, and how high it goes.
const TREES = [{ x: 150, y: 742, r: 27, lean: 34, top: -30 }, { x: 306, y: 768, r: 33, lean: -26, top: -30 }, { x: 392, y: 738, r: 17, lean: 60, top: -30 }, { x: 596, y: 786, r: 22, lean: 38, top: -30 }, { x: 52, y: 726, r: 15, lean: -20, top: -30 }];
const trunk = ({ x, y, r, lean, top }, more = 0) => Array.from({ length: 9 }, (_, i) => { const t = i / 8; return [x + lean * t * t + 7 * waver(t * 3, x), y + (top - y) * t, (r + more) * (1 - 0.55 * t) * (i ? 1 : 1.1)]; });
/** Its outline, cut off level where it goes into the ground. */
const whole = (t) => form([trunk(t)], { round: 4, step: 7, less: [[[t.x - 90, t.y + 60, 60], [t.x + 90, t.y + 60, 60]]] });
const GOLD = ['#e3a522', '#f2c33a', '#d0851c', '#f8d968', '#bf6a1d'];

export function plan() {
    const p = createPlan(sheet);
    p.horizon(SHORE); p.guide(p.thirds());
    p.shape('sky', box(0, 0, 1240, SHORE), { color: '#c9d5d6' });
    p.shape('water', box(0, SHORE, 1240, 900 - SHORE), { color: '#6f8890' });
    p.shape('far shore', FAR, { color: '#4b5545', edges: 'soft' });
    p.shape('bank', BANK, { color: '#6b4d24', edges: 'soft' });
    TREES.forEach((t, i) => p.shape(`birch ${i + 1}`, whole(t), { color: '#d6d2c6' }));
    return p;
}

export function paint(p) {
    const at = plan();
    underpaint(p, '#8a5a34', { how: 'flat', medium: 'gouache' });
    at.sketch(p, { only: ['far shore', 'bank', ...TREES.map((_, i) => `birch ${i + 1}`)], paint: { ultramarine: 0.9, burntSienna: 0.7 }, twice: false });

    p.use({ medium: 'oil', brush: 'flat', layer: 'far', thick: 0.6 });
    blockIn(p, box(0, 0, 1240, 340), ['#c6d4d8', '#d3dcd9', '#b9cad2'], { size: 58, angle: 0.15, edge: false, bleed: 26, name: 'sky' });
    dabs(p, box(-20, -20, 1280, 330), ['#e6e5da', '#dbe1dc', '#aabfca'], { size: 44, every: 84, long: 2.4, lie: -0.2, gather: 0.8, name: 'broken light' });
    blockIn(p, FAR, ['#2f3f38', '#3a4a3d', '#29363a'], { size: 34, angle: 1.4, bleed: 6, edge: false, name: 'dark wood' });
    dabs(p, FAR, ['#a8772a', '#8a5f28', '#c08d34', '#6b6a3a', '#93482a'], { brush: 'filbert', size: 17, every: 23, long: 1.4, lie: 1.4, gather: 0.7, vary: 0.5, name: 'far gold' });
    p.passage('far trunks', () => { for (let i = 0; i < 38; i++) { const x = 1240 * chance(i, 3), h = 60 + 90 * chance(i, 4); p.brush([[x, SHORE - 6], [x + 5 * waver(i, 2), SHORE - 6 - h * 0.5], [x + 9 * waver(i, 5), SHORE - 6 - h]], i % 3 ? '#a9a997' : '#c9c6b6', { brush: 'round', size: 3.5 + 2 * chance(i, 6), manner: 'draw evenly' }); } });

    // The water has it all again, upside down, darker and drawn out, then broken by level strokes.
    p.use({ medium: 'oil', brush: 'flat', layer: 'water', thick: 0.6 });
    blockIn(p, box(0, SHORE, 1240, 190), ['#26343a', '#2e3c3c', '#364238'], { size: 40, angle: 1.55, edge: false, bleed: 4, seed: 3, name: 'the wood in the water' });
    blockIn(p, box(0, 640, 1240, 270), ['#8199a2', '#90a7ad', '#6f8893'], { size: 48, angle: 0.02, edge: false, bleed: 20, seed: 4, name: 'the sky in the water' });
    dabs(p, box(0, SHORE + 6, 1240, 230), ['#8a6428', '#6d5228', '#a57b30', '#4a4f36'], { size: 16, every: 27, long: 3.2, lie: 1.57, gather: 0.7, vary: 0.4, where: (x, y) => 1 - (y - SHORE) / 260, name: 'gold in it' });
    p.passage('ripples', () => { for (let i = 0; i < 210; i++) { const t = chance(i, 8) ** 0.7, y = SHORE + 10 + t * 400, x = 1300 * chance(i, 9) - 60, l = 40 + t * 190 * (0.5 + chance(i, 10)); p.brush([[x, y], [x + l * 0.5, y + 2 * waver(i, 4)], [x + l, y]], t < 0.42 ? ['#51656a', '#7f959b', '#33434a'][i % 3] : ['#aebfc2', '#5d7580', '#c9d3d0'][i % 3], { size: 4 + t * 11, manner: 'press and lift' }); } });
    // Where the wood meets the water: a dark foot to it, and light only here and there, no two pieces alike.
    p.passage('the waterline', () => {
        for (let x = -20, i = 0; x < 1240; i++) { const l = 50 + 130 * chance(i, 51); p.brush([[x, SHORE + 3 * waver(i, 5)], [x + l, SHORE + 3 * waver(i + 1, 5)]], ['#1f2a28', '#33352a', '#2a302f'][i % 3], { size: 9 + 6 * chance(i, 52), manner: 'press and lift' }); x += l * 0.7; }
        for (let i = 0; i < 9; i++) { const x = 1200 * chance(i, 53), l = 20 + 90 * chance(i, 54) ** 2; p.brush([[x, SHORE + 7 + 3 * waver(i, 8)], [x + l, SHORE + 8 + 3 * waver(i, 9)]], i % 2 ? '#8d9a92' : '#66776f', { brush: 'round', size: 3 + 3 * chance(i, 55), manner: 'press and lift' }); }
    });

    p.use({ medium: 'oil', brush: 'filbert', layer: 'bank', thick: 1 });
    blockIn(p, BANK, ['#3a2a18', '#4a3620', '#2e2a1e'], { size: 38, angle: 0.25, bleed: 5, name: 'bank' });
    dabs(p, BANK, ['#a8661f', '#cf8f2a', '#7d4a1f', '#e2b13f', '#8f3d20'], { size: 14, every: 17, long: 1.2, lie: 0.2, gather: 0.6, vary: 0.7, name: 'fallen leaves' });

    // Trunks: grey for the whole of each, light down its left side, then the bark's black marks across it.
    p.use({ medium: 'oil', brush: 'filbert', layer: 'birches', thick: 1 });
    [...TREES].sort((a, b) => a.y - b.y).forEach((t, k) => p.passage(`birch ${k + 1}`, () => {
        const line = trunk(t), along = (d) => line.map(([x, y, r]) => [x + r * d, y]);
        blockIn(p, whole(t), ['#8d8f92', '#9b9a96'], { size: t.r * 0.9, angle: 1.55, seed: k, name: 'its shadow side' });
        for (const [d, c, s] of [[0.42, '#6d6f78', 0.7], [-0.1, '#c9c7bd', 0.85], [-0.52, '#efece0', 0.8]]) for (let i = 0; i < 4; i++) p.brush(along(d).slice(i * 2, i * 2 + 3).map(([x, y]) => [x + 2 * (chance(k, i, d) - 0.5), y]), c, { size: t.r * s * (1.05 - i * 0.14), manner: 'draw evenly' });
        for (let i = 0; i < 26; i++) {
            const u = chance(k, i, 11), j = Math.min(7, Math.floor(u * 8)), f = u * 8 - j, [x, y, r] = line[j].map((v, e) => v + (line[j + 1][e] - v) * f), side = chance(k, i, 12) > 0.5 ? 1 : -1, l = r * (0.4 + 1.1 * chance(k, i, 13));
            p.brush([[x + side * r * 0.95, y], [x + side * (r * 0.95 - l * 0.5), y + 3], [x + side * (r * 0.95 - l), y + 1]], '#231f1e', { brush: 'round', size: 2.5 + r * 0.24 * chance(k, i, 14), manner: 'flick', press: 1.3 });
        }
        // Where a limb was: a dark brow and what hangs from it.
        for (let i = 0; i < 2; i++) { const [x, y, r] = line[2 + i * 2 + (k % 2)]; p.brush([[x - r * 0.6, y + r * 0.35], [x, y - r * 0.35], [x + r * 0.6, y + r * 0.35]], '#1d1a1a', { brush: 'round', size: r * 0.36, manner: 'press and lift' }); }
        // Rough and dark at the foot, and grass over it.
        const [fx, fy, fr] = line[0];
        for (let i = 0; i < 7; i++) p.brush([[fx + (i - 3) * fr * 0.33, fy + 8], [fx + (i - 3) * fr * 0.27, fy - 24 - 36 * chance(k, i, 15)]], i % 3 ? '#2d2723' : '#5b4b3e', { brush: 'round', size: fr * 0.3, manner: 'flick' });
        for (let i = 0; i < 16; i++) { const x = fx + (chance(k, i, 16) - 0.5) * fr * 4.4, b = 14 * waver(i, k); p.brush([[x, fy + 16], [x + b * 0.4, fy - 4], [x + b, fy - 18 - 20 * chance(k, i, 17)]], ['#7e6a2c', '#b8913a', '#4e4a22'][i % 3], { brush: 'rigger', size: 4, manner: 'flick' }); }
    }));
    p.passage('branches', () => { for (const t of TREES.slice(0, 4)) { const line = trunk(t); for (let i = 0; i < 6; i++) { const [x, y, r] = line[4 + (i % 4)], s = i % 2 ? 1 : -1, l = 90 + 100 * chance(t.x, i); p.brush([[x + s * r * 0.6, y], [x + s * l * 0.5, y - l * 0.34], [x + s * l, y - l * 0.2 + 30 * chance(t.x, i, 2)]], '#3a3230', { brush: 'rigger', size: 7, manner: 'flick', press: 1.2 }); } } });

    // Leaves, thick, over the trunks and the sky: dark gold behind, and lemon where the sun is in them.
    const crown = [[-20, -20], [900, -20], [840, 120], [720, 210], [560, 236], [430, 300], [250, 268], [90, 330], [-20, 300]], thin = (x, y) => 0.85 - y / 420 - Math.max(0, x - 600) / 700;
    p.use({ medium: 'impasto', brush: 'filbert', layer: 'leaves' });
    dabs(p, crown, [GOLD[4], GOLD[2], '#8a5a1e'], { size: 15, every: 21, long: 1.1, lie: 1.1, gather: 0.85, vary: 0.6, where: thin, name: 'leaves in shade' });
    dabs(p, crown, [GOLD[0], GOLD[1], GOLD[3]], { size: 12, every: 19, long: 1, lie: 0.7, gather: 0.95, vary: 0.7, where: thin, seed: 4, name: 'leaves in sun' });
    p.passage('leaves falling', () => { for (let i = 0; i < 26; i++) { const x = 700 * chance(i, 41) + 60, y = 300 + 360 * chance(i, 42); p.brush([[x, y], [x + 7, y + 5 * waver(i, 6)]], GOLD[i % 4], { size: 6 + 4 * chance(i, 43), manner: 'dab' }); } });
    dabs(p, [[640, 640], [1240, 560], [1240, 860], [980, 880], [840, 810]], [GOLD[0], GOLD[1], GOLD[4]], { size: 8, every: 40, long: 1.6, lie: 0, gather: 1, vary: 0.8, seed: 9, name: 'leaves on the water' });

    // One clear cool layer under the bank, going round the trunks; and the far shore let go into its double.
    p.use({ medium: 'oil', layer: 'finish' });
    lose(p, [[700, SHORE + 4], [860, SHORE + 5], [1010, SHORE + 3]], { much: 11 });
    glaze(p, [[-20, 790], [420, 800], [700, 850], [860, 920], [-20, 920]], { ultramarine: 1, burntSienna: 0.5 }, { much: 0.2, soft: 40, layer: 'finish', around: TREES.map(whole) });
}
