// A sheet of eight whole figures, each from a few words and what they wear, in gouache on toned board. It is where to
// look at what lib/paint makes of posture and clothes, by itself.
import { box, camera, createPlan } from '/lib/paint/plan.js';
import { underpaint } from '/lib/paint/passage.js';
import { gather, paintGroup } from '/lib/paint/group.js';
import { chair, counter } from '/lib/paint/furniture.js';

export const title = 'Eight people standing and sitting';
export const sheet = { width: 1500, height: 1040, surface: 'board', palette: ['ochre', 'vermilion', 'crimson', 'burntSienna', 'umber', 'ultramarine', 'viridian', 'white'] };

const LIGHT = [-0.6, -0.55, 0.58], GROUND = '#b8ac95', AWAY = 6, METRE = 246;
const SHOE = '#33282a', WHO = [
    { say: 'standing, hands on hips, proud', face: 0.35, age: 34, wear: ['shirt', 'trousers'], head: { hair: 'curls', beard: 0.3, jaw: 1.06 }, look: { skin: '#7d5038', hair: '#2b1e1a', shirt: '#c9b27a', trousers: '#47566b', shoe: SHOE } },
    { say: 'leaning on the counter, tired', face: 1.3, age: 58, wear: ['shirt', 'trousers', 'apron'], head: { hair: 'short' }, by: 'counter', look: { skin: '#c48e6c', hair: '#87807a', shirt: '#8fa3ab', trousers: '#4a433c', apron: '#8d3c40', shoe: SHOE } },
    { say: 'walking, cold', face: -0.75, age: 27, wear: ['coat', 'trousers', 'scarf', 'woolly hat'], feet: 'boot', head: { hair: 'bob' }, look: { skin: '#d3a384', hair: '#5a3524', coat: '#54655a', trousers: '#3b3a44', scarf: '#c0803a', hat: '#a8503c', shoe: '#4a3428' } },
    { say: 'waving, happy', face: 0.1, age: 9, wear: ['dress'], head: { hair: 'braid' }, look: { skin: '#cf9670', hair: '#8a5530', dress: '#4d7a86', shoe: SHOE } },
    { say: 'sitting, reading', face: -0.6, age: 45, wear: ['jumper', 'skirt'], head: { hair: 'low bun' }, by: 'chair', look: { skin: '#b57c58', hair: '#3a2620', jumper: '#a9553c', skirt: '#4a4a58', book: '#3f6660', shoe: SHOE } },
    { say: 'crouching, looking down', face: 0.8, age: 12, wear: ['t-shirt', 'shorts'], feet: 'bare', head: { hair: 'short' }, look: { skin: '#c98f68', hair: '#2f2320', 't-shirt': '#d6cba8', shorts: '#5a6c8a' } },
    { say: 'sweeping', face: -0.3, age: 50, stout: 1.12, wear: ['shirt', { kind: 'skirt', long: 0.7 }, 'apron'], head: { hair: 'bun', full: 0.4 }, look: { skin: '#c99676', hair: '#6d5a4c', shirt: '#b9a7b0', skirt: '#55505e', apron: '#e2d9c4', broom: '#a0763f', shoe: SHOE } },
    { say: 'old, listening, holding a stick', face: 0.55, age: 81, wear: ['jacket', 'trousers', 'cap'], head: { hair: 'receding' }, look: { skin: '#cc9c80', hair: '#c9c4ba', jacket: '#75684c', trousers: '#5d5a56', cap: '#4f5648', stick: '#6b4a30', shoe: SHOE } },
];
let made = null;
const all = () => (made ??= WHO.map(({ look, by, ...w }, i) => {
    // (Each by an eye of their own, so that nobody at the side of the sheet is seen from the side.)
    const x = 188 + (i % 4) * 375, foot = i < 4 ? 474 : 992, cam = camera({ horizon: foot - 1.2 * METRE, center: x, height: 1.2, focal: METRE * AWAY }), dir = [Math.sin(w.face), -Math.cos(w.face)];
    const thing = by === 'chair' ? { called: 'thing', thing: chair(), at: [0, AWAY], face: w.face, set: 'one' } : by === 'counter' ? { called: 'thing', thing: counter({ wide: 0.9, deep: 0.4 }), at: [dir[0] * 0.52, AWAY + dir[1] * 0.52], face: w.face, set: 'one' } : null;
    const g = gather(cam, [{ ...w, called: 'who', at: [0, AWAY], set: 'one' }, ...(thing ? [thing] : [])], { light: LIGHT, page: [1500, 1040], cells: 230 });
    return { g, x, foot, looks: { who: look, thing: { chair: '#8a6240', counter: '#8c6a48', top: '#b58c5e' } } };
}));

export function plan() {
    const at = createPlan(sheet);
    at.shape('paper', box(0, 0, 1500, 1040), { color: GROUND });
    all().forEach(({ g }, i) => { for (const w of WHO[i].wear) { const n = (w.kind ?? w).split(' ').pop(); at.shape(`${n} ${i + 1}`, g.outline('who', n), { color: WHO[i].look[n], edges: ['scarf', 'hat', 'cap'].includes(n) ? 'soft' : 'hard' }); } });
    return at;
}

export function paint(p) {
    const at = plan();
    underpaint(p, GROUND, { how: 'flat', medium: 'gouache' });
    p.use({ medium: 'gouache', brush: 'filbert', layer: 'ground under them' });
    for (const [i, { x, foot }] of all().entries()) p.brush([[x - 70, foot + 6], [x + 40, foot + 9], [x + 140, foot + 4]], '#a3967e', { size: 26, manner: 'press and lift', seed: i + 1 });
    at.sketch(p, { only: at.shapes.map((s) => s.name).filter((n) => n !== 'paper'), paint: { umber: 0.8 }, press: 0.5, twice: false });
    for (const [i, { g, looks }] of all().entries()) { p.use({ medium: 'gouache', brush: 'filbert', layer: `figure ${i + 1}` }); paintGroup(p, g, { looks, seed: i + 1 }); }
}
