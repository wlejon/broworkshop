// A small cafe in the afternoon, in gouache: two friends at a round table, someone bringing a cup, an old man reading
// where the sun comes in, and a few steps up to a back room. One eye sees it all (space.js), and one light falls on it.
import { box, camera, createPlan } from '/lib/paint/plan.js';
import { blockIn, dabs, glaze, grade, underpaint } from '/lib/paint/passage.js';
import { between } from '/lib/paint/palette.js';
import { clipped, paintOpening, paintStairs, room, stairs } from '/lib/paint/space.js';
import { bench, chair, counter, cupAndSaucer, jug, plate, shelves, table } from '/lib/paint/furniture.js';
import { gather, paintGroup } from '/lib/paint/group.js';
import { chance } from '/lib/draw/line.js';

export const title = 'A cafe in the afternoon';
export const sheet = { width: 1300, height: 950, surface: 'board', palette: ['ochre', 'vermilion', 'crimson', 'burntSienna', 'ultramarine', 'viridian', 'umber', 'white'] };

const PAGE = [1300, 950], LIGHT = [-0.62, -0.55, 0.22], CAM = camera({ horizon: 390, center: 640, height: 1.45, focal: 960 });
const HALL = room(CAM, { left: -2.5, right: 2.6, back: 6.2, high: 2.8, page: PAGE }), LEFT = HALL.wall('left'), BACK = HALL.wall('back');
const WINDOW = LEFT.opening(4.25, 0.9, 1.35, 1.45, { panes: [2, 3] }), FALLS = clipped(WINDOW.sun(LIGHT) ?? [], HALL.outlines.floor), SUN = FALLS.length > 2 ? FALLS : null, DOOR = BACK.opening(1.42, 1.02, 0.92, 1.62, { panes: [1, 1], deep: 0.12 }), PICTURE = BACK.rect(-1.95, 1.6, 0.8, 0.6);
const STAIRS = stairs(CAM, { at: [1.88, 4.6], wide: 1, steps: 6, rise: 0.17, go: 0.265, page: PAGE });
let made = null;
const group = () => (made ??= gather(CAM, [
    { called: 'ana', age: 31, at: [-1.12, 3.35], face: 0.95, say: 'sitting, happy', looks: 'ben', set: 'table', wear: ['jumper', 'skirt'], head: { hair: 'bun', nose: 1.04 } },
    { called: 'chair1', thing: chair(), at: [-1.12, 3.35], face: 0.95, set: 'table' },
    { called: 'table', thing: table({ round: true, wide: 0.78 }), at: [-0.45, 3.1], set: 'table' },
    { called: 'ben', age: 38, at: [0.2, 3.5], face: -0.85, say: 'sitting, listening, holding a cup', looks: 'ana', set: 'table', wear: ['shirt', 'trousers'], head: { hair: 'curls', beard: 0.4 } },
    { called: 'chair2', thing: chair(), at: [0.2, 3.5], face: -0.85, set: 'table' },
    { called: 'cleo', age: 24, at: [0.98, 4.5], face: -0.5, say: 'walking, holding a cup', looks: 'ana', wear: ['shirt', 'skirt', 'apron'], head: { hair: 'bob' } },
    { called: 'dan', age: 77, at: [-1.3, 5.45], face: 0.45, say: 'sitting, reading', set: 'bench', wear: ['jacket', 'trousers'], head: { hair: 'receding' } },
    { called: 'seat', thing: bench({ wide: 1.5 }), at: [-1.3, 5.45], face: 0.45, set: 'bench' },
    // On the table, and behind it where the coffee is made.
    { called: 'cup1', thing: cupAndSaucer(), at: [-0.62, 3.06], up: 0.755, set: 'table' }, { called: 'cup2', thing: cupAndSaucer(), at: [-0.26, 3.18], up: 0.755, set: 'table' }, { called: 'plate', thing: plate(), at: [-0.43, 2.94], up: 0.755, set: 'table' },
    { called: 'bar', thing: counter({ wide: 1.5, deep: 0.5 }), at: [0.32, 5.65], set: 'bar' }, { called: 'shelves', thing: shelves({ wide: 1.5, seed: 4 }), at: [0.32, 6.08], set: 'bar' }, { called: 'jug', thing: jug(), at: [-0.2, 5.6], up: 1.02, set: 'bar' },
], { light: LIGHT, page: PAGE, cells: 340 }));
const CHINA = { cup: '#f0e8d8', saucer: '#e4dac6', coffee: '#4a3024' }, LOOKS = {
    ana: { skin: '#cf9c7e', hair: '#5b3322', jumper: '#a8443a', skirt: '#4b4a5c', shoe: '#33282a' }, ben: { skin: '#80533b', hair: '#2b1e1a', shirt: '#55809a', trousers: '#5a4c3c', cup: '#ece4d2', shoe: '#33282a' },
    cleo: { skin: '#d3a384', hair: '#8f5c30', shirt: '#e0d8c4', skirt: '#3c4148', apron: '#5f7a5c', cup: '#ece4d2', shoe: '#2a2426' }, dan: { skin: '#cc9c80', hair: '#c9c4ba', jacket: '#6d6a50', trousers: '#54504c', book: '#7a3530', shoe: '#33282a' },
    chair1: { chair: '#74492c' }, chair2: { chair: '#74492c' }, table: { table: '#b98a5a' }, seat: { bench: '#5e4330' },
    cup1: CHINA, cup2: CHINA, plate: { plate: '#ece4d2', bread: '#c98f4a' }, jug: { jug: '#e8dfca' }, bar: { counter: '#6d4a36', top: '#b58c5e' }, shelves: { shelf: '#6b4a34', bottle: '#4f6b58', jar: '#c08a4a', tin: '#a4483c' },
};

export function plan() {
    const at = createPlan(sheet), g = group(), o = HALL.outlines;
    at.horizon(390); at.guide(at.vanishing([640, 390]).fan(8));
    at.shape('back wall', o.back, { color: '#a89a78' });
    at.shape('ceiling', o.ceiling, { color: '#8f866f' }); at.shape('left wall', o.left, { color: '#7d7a64' }); at.shape('right wall', o.right, { color: '#c0ab80' });
    at.shape('floor', o.floor, { color: '#8a6244' });
    if (SUN) at.shape('sun on the floor', SUN, { color: '#e0b071', edges: 'soft' });
    at.shape('window', WINDOW.outline, { color: '#e8ecdc' }); at.shape('back room', DOOR.outline, { color: '#dca860' });
    at.shape('counter', g.outline('bar', 'counter'), { color: '#6d4a36' });
    at.shape('bench', g.outline('seat'), { color: '#5e4330' }); at.shape('old man', g.outline('dan', 'jacket'), { color: '#6d6a50' });
    at.shape('apron', g.outline('cleo', 'apron'), { color: '#5f7a5c' });
    at.shape('table', g.outline('table'), { color: '#b98a5a' }); at.shape('blue shirt', g.outline('ben', 'shirt'), { color: '#55809a' }); at.shape('red jumper', g.outline('ana', 'jumper'), { color: '#a8443a' });
    return at;
}

export function paint(p) {
    const at = plan(), o = HALL.outlines;
    underpaint(p, '#9c8460', { how: 'flat', medium: 'gouache' });
    at.sketch(p, { only: ['back wall', 'window', 'back room', 'table', 'red jumper', 'blue shirt', 'apron', 'old man'], paint: { burntSienna: 0.7, ultramarine: 0.3 }, press: 0.6, twice: false });

    // The room: the wall with the window in it is dark, for the light comes past it; the one across from it has the most.
    p.use({ medium: 'gouache', brush: 'flat', layer: 'room' });
    const far = (x, y) => Math.hypot((x - 640) / 640, (y - 390) / 560);
    grade(p, o.ceiling, (x, y) => between(['#a2977c', '#857d68'], far(x, y)), { size: 40, angle: 0.02, name: 'ceiling' });
    grade(p, o.back, (x) => between(['#968a6c', '#ab9c78', '#b9a67e'], (x - 250) / 800), { size: 32, angle: 1.3, long: 3, stray: 0.25, name: 'back wall' });
    grade(p, o.left, (x) => between(['#69685a', '#86826a'], x / 260), { size: 32, angle: 1.5, long: 4, name: 'left wall' });
    grade(p, o.right, (x, y) => between(['#b09c74', '#c9b388', '#b8a078'], (y - 60) / 700 + (x - 1040) / 900), { size: 38, angle: 1.4, long: 3, stray: 0.2, name: 'right wall' });
    grade(p, o.floor, (x, y) => between(['#9c7250', '#8a6144', '#6f4c38'], (y - 610) / 380), { size: 28, angle: 0.01, long: 5, name: 'floor' });
    p.passage('boards', () => { HALL.boards({ wide: 0.24 }).forEach((l, i) => { if (chance(i, 3) > 0.25) p.brush(l, '#5c3f30', { brush: 'round', size: 2 + 1.5 * chance(i, 1), manner: 'press and lift', reach: 9000 }); }); });
    p.passage('where the walls meet', () => { for (const l of [LEFT.line([6.2, 0], [6.2, 2.8]), BACK.line([2.6, 0], [2.6, 2.8]), BACK.line([-2.5, 2.8], [2.6, 2.8])]) p.brush(l, '#6c6552', { brush: 'round', size: 4, manner: 'draw evenly' }); for (const l of [BACK.line([-2.5, 0.06], [1.38, 0.06]), LEFT.line([3.4, 0.06], [6.2, 0.06])]) p.brush(l, '#5a4a3a', { size: 14, manner: 'draw evenly' }); });

    // What the light comes through, and where it lands; the room at the head of the steps has a lamp of its own.
    p.use({ medium: 'gouache', brush: 'flat', layer: 'light' });
    if (SUN) blockIn(p, SUN, ['#e6b877', '#dcab6a', '#eec488'], { size: 16, angle: 0.02, name: 'sun on the floor' });
    paintOpening(p, WINDOW, { glass: (x, y) => between(['#f3f3e4', '#e3ead8', '#b9c8a4'], (y - 300) / 220), light: '#f4e4bc', dark: '#8d866e', frame: '#8f876e', size: 13, bar: 6 });
    paintOpening(p, DOOR, { glass: (x, y) => between(['#f2cf8a', '#e0ab62', '#b87f48'], (y - 250) / 260), light: '#c9a066', dark: '#7a6248', size: 18 });
    blockIn(p, PICTURE, ['#5e7f86', '#6d8c8c', '#4f6d74'], { size: 13, angle: 0.1, name: 'a picture' }); p.brush([...PICTURE, PICTURE[0]], '#4a382a', { size: 7, manner: 'draw evenly', corners: true });
    paintStairs(p, STAIRS);

    // Everyone, the farthest first.
    p.use({ medium: 'gouache', brush: 'filbert', layer: 'people' });
    paintGroup(p, group(), { looks: LOOKS, seed: 3, much: 0.28 });

    // Dust in the light, and the near corner of the floor let go dark.
    p.use({ medium: 'gouache', brush: 'round', layer: 'air' });
    dabs(p, [WINDOW.outline[0], WINDOW.outline[1], ...(SUN ? [SUN[1], SUN[0]] : [[500, 600], [300, 600]])], ['#f0dcae', '#dcc592'], { size: 3, every: 46, long: 0, gather: 1, vary: 0.8, clear: (x, y) => group().solids.every((q) => q.s.on(x, y) === null), name: 'dust' });
    glaze(p, box(760, 760, 620, 260), { ultramarine: 1, burntSienna: 0.9 }, { much: 0.16, soft: 90, layer: 'air' });
}
