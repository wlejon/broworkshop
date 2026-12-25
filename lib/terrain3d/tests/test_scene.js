// The land as a scene: tiles, trees, houses, names, the hour and the season, a picture in a
// file. The shots are to be looked at.
import { check, done, eq, near, shot, test, waitFor } from '/lib/kit/test.js';
import { along, filmOf, Landscape, lineOf, localTime, roadRules } from '/lib/terrain3d/index.js';
import { by, hills, houses, lake, MIDDLE, road, wood } from './hills.js';

const fs = require('fs'), path = require('path');
const root = path.join(require('os').tmpdir(), 'bro-terrain3d-test-' + Date.now());
fs.mkdirSync(root, { recursive: true });

const out = document.getElementById('out');
if (out) out.hidden = true;
const canvas = document.createElement('canvas');
canvas.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%';
document.body.append(canvas);
const scene = canvas.getContext('scene');
const options = (sea) => ({
    heights: hills({ sea }), cover: { wood: [{ layer: wood() }], water: [{ layer: lake() }] }, over: [{ layer: road(), rules: roadRules(MIDDLE[1], [{ metres: 7.5, least: 0.5, stroke: '#8a8780', edge: [1.3, '#b8b1a0'] }]) }], buildings: houses(),
    labels: [{ at: by(0, 200), text: 'Middleham', kind: 'town', rank: 2 }, { at: by(-900, 900), text: 'Oak Hill\n612 m', kind: 'peak', rank: 1 }], center: MIDDLE, when: localTime('2026-06-21', 9.5, MIDDLE[0]),
});
const land = new Landscape(scene, options(false));
const view = land.pose(by(100, -700), 260, -8, -14);

const spread = ({ data }) => {
    let sum = 0, squares = 0, n = 0;
    for (let i = 0; i < data.length; i += 4 * 97) {
        const v = 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2];
        sum += v;
        squares += v * v;
        n++;
    }
    return { mean: sum / n, apart: Math.sqrt(squares / n - (sum / n) ** 2) };
};

try {
    test('all of a view at once', () => {
        land.fill(view, 900);
        eq(land.pending, 0);
        check(land.land.shown.size > 6, `${land.land.shown.size} tiles`);
        check(land.trees.count > 500, `${land.trees.count} trees`);
        check([...land.buildings.plots].length >= 1 && [...land.buildings.far].length >= 1, 'houses, near and far');
        // Hedges, gardens and copses: trees outside of the forests, none in a house.
        const within = (x, z, e, n, w, h) => Math.abs(x - e) < w + 30 && Math.abs(-z - n) < h + 30;
        let alone = 0;
        for (const ring of land.trees.rings.slice(0, 3)) {
            for (const plot of ring.plots) {
                for (const rows of plot) {
                    for (let i = 0; i < rows.length; i += 16) {
                        const x = rows[i + 3], z = rows[i + 11];
                        if (within(x, z, -900, 900, 700, 600) || within(x, z, 900, 1500, 500, 900)) continue;
                        alone++;
                        check(!land.buildings.stands(x, z, 1), `a tree in a house at ${x}, ${z}`);
                    }
                }
            }
        }
        check(alone > 100, `${alone} trees outside of forests`);
        check(land.labels.shown.includes('Middleham'), land.labels.shown.join());
        const p = spread(land.picture(view, { width: 960, height: 540 }));
        check(p.mean > 40 && p.mean < 215 && p.apart > 15, JSON.stringify(p));
        shot('terrain3d-day');
    });

    test('tiles meet, and are as high as the heights', () => {
        const { land: ground, frame, heights } = land;
        for (const t of ground.shown) {
            if (!t.heights) continue;
            for (const [i, j] of [[0, 0], [32, 32], [64, 64], [17, 50]]) {
                const x = t.x0 + i / 64 * t.size, z = t.z0 + j / 64 * t.size, h = heights.at(frame.place(x, z));
                if (h !== null) near(t.heights[j * 65 + i], frame.y(h, x, z), Math.max(3, t.size * 0.03), `${i}, ${j} of a tile ${Math.round(t.size)} m wide`);
            }
        }
        // No place is shown twice, and none is left out.
        const area = [...ground.shown].reduce((a, t) => a + t.size ** 2, 0);
        near(area / ground.root.size ** 2, 1, 1e-6);
    });

    test('it comes a little at a time, too', () => {
        const other = { ...land.pose(by(-2500, 1800), 300, 120, -12), aspect: 16 / 9 }, { land: ground } = land;
        // So small a land is all there after the first view.
        land.renew();
        // With no time to spend a frame does one step of the work, however quick the machine.
        const first = ground.steps;
        for (let frame = 1; frame <= 20; frame++) {
            land.update(other, 0.016, 900, 0);
            eq(ground.steps - first, frame, 'steps');
            check(ground.pending > 0, `more is to be done after ${frame} steps`);
        }
        waitFor(() => { land.update(other, 0.016, 900); return !land.pending; }, 'the view', 120000);
        // And in the end it is all of it.
        const sides = () => [...ground.shown].map((t) => `${t.x0} ${t.z0} ${t.size}`).sort(), bit_by_bit = sides();
        land.fill(other, 900);
        eq(bit_by_bit, sides());
    });

    test('the place under a point', () => {
        const found = land.pick({ ...view, aspect: 16 / 9 }, 0, -0.3);
        check(found, 'ground');
        check(bro.geo.distance(found, by(100, -700)) > 100, 'ahead');
        eq(land.pick(land.pose(MIDDLE, 3000, 0, 30), 0, 0), null, 'the sky');
    });

    test('what is seen is marked', () => {
        const seen = land.showSeen(by(0, 0), { eye: 20, reach: 4000 });
        check(seen.share > 0 && seen.share < 1, `${seen.share}`);
        land.fill(view, 900);
        shot('terrain3d-seen');
        land.hideSeen();
    });

    test('evening, night, autumn and winter', () => {
        const light = {};
        for (const [name, day, hour] of [['noon', '2026-06-21', 12], ['evening', '2026-06-21', 19.3], ['night', '2026-10-20', 23], ['autumn', '2026-10-18', 11], ['winter', '2026-01-20', 11]]) {
            land.setWhen(localTime(day, hour, MIDDLE[0]));
            light[name] = spread(land.picture(view, { width: 960, height: 540 })).mean;
            shot(`terrain3d-${name}`);
        }
        check(light.night < light.noon * 0.6 && light.night > 12 && light.noon > 75, JSON.stringify(light));
        land.setWhen(localTime('2026-06-21', 9.5, MIDDLE[0]));
    });

    test('heights stretched', () => {
        const flat = land.at(MIDDLE)[1];
        land.setSteep(3);
        near(land.at(MIDDLE)[1] / flat, 3, 1e-6);
        land.fill(land.pose(by(100, -700), 500, -8, -16), 900);
        shot('terrain3d-steep');
        land.setSteep(1);
    });

    test('pictures in files', () => {
        const at = (name) => path.join(root, name);
        eq(land.save(at('a.png'), view, { width: 640, height: 360 }).width, 640);
        const png = bro.image.decodeOriented(at('a.png'));
        eq([png.width, png.height], [640, 360]);
        const sheet = land.save(at('a.pdf'), view, { paper: 'A5', dpi: 150, title: 'Middleham', words: 'from the south' });
        near(sheet.width, 190 / 25.4 * 150, 2);
        eq(fs.readFileSync(at('a.pdf')).subarray(0, 5).toString(), '%PDF-');
    });
} finally {
    land.close();
}

let film = null;
await test('a flight as a scene of a film', async () => {
    const source = await filmOf({ keys: road(), make: (s) => new Landscape(s, options(true)) }).create(scene, { width: 640, height: 360 });
    film = source.land;
    near(source.seconds, along(lineOf(road())).at(-1).t, 1e-9);
    const frame = (t) => { source.seek(t); return scene.captureFrame(640, 360).data.slice(); };
    const a = frame(2), b = frame(6), again = frame(2);
    let apart = 0, off = 0;
    for (let i = 0; i < a.length; i++) {
        apart += Math.abs(a[i] - b[i]);
        off += Math.abs(a[i] - again[i]);
    }
    check(apart / a.length > 3, 'it moves');
    check(off / a.length < 2, `the same moment is the same picture: ${off / a.length}`);
    shot('terrain3d-film');
});
if (film) film.close();
fs.rmSync(root, { recursive: true, force: true });
done('lib/terrain3d, the scene');
