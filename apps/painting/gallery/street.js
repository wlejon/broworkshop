// A street in late sun, in oil: a mother and a child come toward us hand in hand, someone leans at a wall, others go
// about farther on. The fronts on the left have the sun; those on the right are in their own shade, and throw it on the road.
import { box, camera, createPlan } from '/lib/paint/plan.js';
import { blockIn, glaze, grade, underpaint } from '/lib/paint/passage.js';
import { between } from '/lib/paint/palette.js';
import { ground, slab, wall } from '/lib/paint/space.js';
import { cobbles, heap, houseFront, housesOn, paintClouds } from '/lib/paint/places.js';
import { gather, paintGroup } from '/lib/paint/group.js';

export const title = 'A street in late sun';
export const sheet = { width: 1200, height: 960, surface: 'canvas', palette: ['ochre', 'vermilion', 'crimson', 'burntSienna', 'ultramarine', 'viridian', 'umber', 'white'] };

const PAGE = [1200, 960], LIGHT = [0.62, -0.52, 0.36], CAM = camera({ horizon: 420, center: 560, height: 1.6, focal: 900 });
const LEFT = wall(CAM, { side: 'left', at: -3.4, page: PAGE }), RIGHT = wall(CAM, { side: 'right', at: 3.8, page: PAGE }), END = wall(CAM, { side: 'back', at: 34, page: PAGE });
// Houses: [from, to] along the street, how high, their colour. No two of a width or a height.
const SUNNY = [[3, 8.4, 8.2, '#e0b878'], [8.4, 12.6, 6.9, '#d99a70'], [12.6, 19, 9.1, '#e6d0a0'], [19, 25, 7.4, '#cf9f7c'], [25, 34, 8.4, '#dcc098']];
const SHADY = [[2.6, 7.2, 7.6, '#6d6a78'], [7.2, 13.4, 9, '#7c6e6c'], [13.4, 18, 7, '#686f7c'], [18, 27, 8.6, '#7d7674'], [27, 34, 7.2, '#747784']];
const FAR = [[-9, 5, 8, '#c4a88c'], [-4, 5.5, 9.6, '#b79a88'], [1.5, 7.5, 7.4, '#a99a98']];
const ROAD = ground(CAM, [[-2.1, 1], [-2.1, 34], [2.4, 34], [2.4, 1]], PAGE), FLAT = ground(CAM, [[-3.4, 1], [-3.4, 34], [3.8, 34], [3.8, 1]], PAGE), SHADE = ground(CAM, [[0.9, 1], [0.7, 34], [3.8, 34], [3.8, 1]], PAGE);
let made = null;
const group = () => (made ??= gather(CAM, [
    { called: 'mother', age: 33, at: [-0.62, 4.2], face: 0.12, say: 'walking, happy', looks: 'child', wear: ['dress'], head: { hair: 'bun' }, hold: { right: 'basket' }, pose: { right: 'side' } },
    { called: 'child', age: 6, at: [0.02, 4.1], face: -0.1, say: 'walking, happy', looks: 'mother', wear: ['t-shirt', 'shorts'], head: { hair: 'short' } },
    { called: 'idler', age: 47, at: [-2.75, 6.3], face: 1.0, say: 'leaning against the wall, arms crossed', looks: 'mother', wear: ['shirt', 'trousers', 'cap'], head: { hair: 'short' } },
    { called: 'elder', age: 79, at: [1.5, 7.2], face: -0.35, say: 'old, walking, holding a stick', wear: ['jacket', 'trousers', 'hat'], head: { hair: 'receding' }, pose: { stride: 0.7 } },
    { called: 'goer', age: 30, at: [0.75, 11], face: 2.9, say: 'walking, holding a bag', wear: ['coat', 'trousers'], head: { hair: 'bob' } },
    { called: 'one', age: 40, at: [-1.6, 15], face: 0.6, say: 'standing, at ease', looks: 'two', wear: ['jacket', 'trousers'] },
    { called: 'two', age: 36, at: [-1.0, 15.4], face: -0.6, say: 'standing, listening', looks: 'one', wear: ['dress'], head: { hair: 'bob' } },
], { light: LIGHT, page: PAGE, hands: [['mother', 'left', 'child', 'right']], cells: 260 }));
const SHOE = '#33282a', LOOKS = {
    mother: { skin: '#cf9c7e', hair: '#5b3322', dress: '#3f6f8a', basket: '#a9793f', shoe: SHOE }, child: { skin: '#d3a07e', hair: '#8f5c30', 't-shirt': '#c2503c', shorts: '#4b5870', shoe: SHOE },
    idler: { skin: '#a8714e', hair: '#3a2a24', shirt: '#ece2c8', trousers: '#5a5348', cap: '#4f5648', shoe: SHOE }, elder: { skin: '#b98c78', hair: '#b9b4ae', jacket: '#4c4a56', trousers: '#5b5658', hat: '#3c3a44', stick: '#4a3428', shoe: SHOE },
    goer: { skin: '#a98068', hair: '#4a332a', coat: '#7a4248', trousers: '#3e3c48', bag: '#6b4a30', shoe: SHOE }, one: { skin: '#b98562', hair: '#4a332a', jacket: '#5d6a55', trousers: '#50493e', shoe: SHOE }, two: { skin: '#c99676', hair: '#6a4530', dress: '#b06a48', shoe: SHOE },
};

export function plan() {
    const at = createPlan(sheet), g = group();
    at.horizon(420); at.guide(at.vanishing([560, 420]).fan(8));
    at.shape('sky', box(0, 0, 1200, 430), { color: '#b9cdd2' });
    housesOn(END, FAR.map(([x, w, h, c]) => [x, x + w, h, c])).forEach((h) => at.shape(`far house ${h.i + 1}`, h.outline, { color: h.color, edges: 'soft' }));
    housesOn(LEFT, SUNNY).forEach((h) => at.shape(`sunny house ${h.i + 1}`, h.outline, { color: h.color }));
    housesOn(RIGHT, SHADY).forEach((h) => at.shape(`shady house ${h.i + 1}`, h.outline, { color: h.color }));
    at.shape('ground', FLAT, { color: '#c4a880' }); at.shape('shade on the road', SHADE, { color: '#74686a', edges: 'soft' });
    at.shape('idler', g.outline('idler', 'shirt'), { color: '#ece2c8' }); at.shape('elder', g.outline('elder', 'jacket'), { color: '#4c4a56' });
    at.shape('mother', g.outline('mother', 'dress'), { color: '#3f6f8a' }); at.shape('child', g.outline('child', 't-shirt'), { color: '#c2503c' });
    return at;
}

export function paint(p) {
    const at = plan(), g = group();
    underpaint(p, '#a88a6a', { how: 'flat', medium: 'gouache' });
    at.sketch(p, { only: ['sunny house 1', 'sunny house 2', 'shady house 1', 'shady house 2', 'mother', 'child', 'elder'], paint: { burntSienna: 0.7, ultramarine: 0.3 }, press: 0.6, twice: false });

    p.use({ medium: 'oil', brush: 'flat', layer: 'sky', thick: 0.4, gloss: 0.35 });
    grade(p, box(-30, -30, 1260, 470), (x, y) => between(['#92b2c4', '#b6ccd0', '#ecdcb8'], (y + 30) / 430), { size: 52, angle: 0.08, long: 3.5, stray: 0.2, edge: false, name: 'sky' });
    p.use({ medium: 'oil', brush: 'filbert', layer: 'sky', thick: 0.7, gloss: 0.4 });
    paintClouds(p, [{ name: 'the near cloud', at: heap(560, 170, 330, 120, 8), size: 17 }, { name: 'the low cloud', at: heap(640, 252, 220, 56, 12), size: 11 }], { light: LIGHT });

    // From the end of the street to us, so that each house comes before the one beyond it.
    p.use({ medium: 'oil', brush: 'flat', layer: 'houses', thick: 0.6, gloss: 0.35 });
    housesOn(END, FAR.map(([x, w, h, c]) => [x, x + w, h, c])).forEach((h) => {
        blockIn(p, h.outline, [h.color, between([h.color, '#cfd6d2'], 0.25)], { size: 12, angle: 1.5, name: 'a far house' });
        for (const q of END.windows({ from: h.a + 0.5, to: h.b - 0.5, floors: 2, first: 1.7, high: 3, size: [1.1, 1.6] })) slab(p, q.outline, between([h.color, '#4a5060'], 0.45));
        p.brush(END.line([h.a, h.h], [h.b, h.h]), '#94604a', { size: 10, manner: 'draw evenly' });
    });
    grade(p, FLAT, (x, y) => between(['#d2b68c', '#c8a87c', '#b08f6a'], (y - 460) / 500), { size: 26, angle: 0.02, long: 5, name: 'ground' });
    blockIn(p, ROAD, ['#b89a78', '#bda07c', '#ad9070'], { size: 30, angle: 0.01, name: 'road' });
    for (const [w, list, sun] of [[LEFT, SUNNY, true], [RIGHT, SHADY, false]]) for (const h of housesOn(w, list).reverse()) houseFront(p, CAM, w, h, { sun, seed: h.i + (sun ? 1 : 11), shop: h.i === 1, lit: sun ? 0.1 : 0.3 });
    p.passage('kerbs', () => { for (const [x, c] of [[-2.1, '#e4cba0'], [2.4, '#7f7678']]) p.brush([CAM.at([x, 0, 30]), CAM.at([x, 0, 8]), CAM.at([x, 0, 2.4])].map((q, i) => [...q, [0.35, 0.7, 1.2][i]]), c, { brush: 'round', size: 8, manner: 'draw evenly', reach: 9000 }); });
    cobbles(p, CAM, { from: -2.05, to: 2.35, paints: ['#a0825f', '#c9ae88', '#94785a', '#ac8f6c'], seed: 4 });
    glaze(p, SHADE, { ultramarine: 1, crimson: 0.25, burntSienna: 0.5 }, { much: 0.42, soft: 12 });

    // The people, one light on all of them, each with a shadow to the left.
    p.use({ medium: 'oil', brush: 'filbert', layer: 'people', thick: 0.9, gloss: 0.4 });
    paintGroup(p, g, { looks: LOOKS, seed: 5, much: 0.34 });
}
