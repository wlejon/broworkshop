// films/evening.js: forty seconds over Hallemark on an evening in June, as a scene of
// lib/film: past a mountain, low over the fields, and over the town at dusk, towards the sea.
//
//   ../bro/build/Release/bro-headless.exe --grant files apps/maps apps/maps/films/evening.js [-- --sheet] [--scale=0.5]
//
// Into tests/out/film-evening: sheet.png, twenty of its frames, and evening.webm unless `--sheet` is given.

import { waitFor } from '/lib/kit/test.js';
import { addMedia, addTrack, append, contactSheet, newFilm, Pool, register, renderFilm, savePicture, setEnter, setLeave } from '/lib/film/index.js';
import { farmed } from '/lib/terrain3d/fields.js';
import { Landscape, localTime } from '/lib/terrain3d/index.js';
import { landOf } from '/app/ground.js';
import { app, started } from '/app/main.js';

const fs = require('fs'), path = require('path');
const FPS = 30, SIZE = { width: 1920, height: 1080 }, DAY = '2026-06-21', NAME = 'hallemark-evening';
// Each with its seconds, and the hours by the sun at its first and last frame.
const SHOTS = [{ name: 'The mountain', seconds: 12, hours: [18.6, 18.9] }, { name: 'The fields', seconds: 13, hours: [19.1, 19.35] }, { name: 'The town', seconds: 15, hours: [19.75, 20.6] }];

const layer = (key) => app.items.find((i) => i.key === key).layer;
const from = (p, bearing, metres) => bro.geo.destination(p, bearing, metres);
const far = (key, p) => { const [found] = bro.geo.nearest(layer(key), p); return found ? found.distance : 1e6; };

// Low land about 8 km from the town, tilled, with a river and the rim of a forest near by.
function country(land, town) {
    let best = null;
    for (let turn = 0; turn < 48; turn++) {
        for (const away of [5000, 6500, 8000, 10000, 12000]) {
            const p = from(town, turn * 7.5, away), around = [0, 90, 180, 270].map((b) => land.heights.ground(from(p, b, 900))), up = land.heights.ground(p), rough = Math.max(...around, up) - Math.min(...around, up);
            if (up < 8 || up > 400 || Math.min(...around) < 4) continue;
            const score = 2 * farmed(...land.frame.xz(p)) - Math.min(2, far('rivers', p) / 1200) - Math.min(2, Math.abs(far('forest', p) - 500) / 1000) - rough / 60;
            if (!best || score > best.score) best = { p, score };
        }
    }
    return best ? best.p : from(town, 45, 6000);
}

function flights(land, town) {
    const peaks = layer('peaks'), tops = Array.from({ length: peaks.length }, (_, i) => peaks.labelPoint(i)).sort((a, b) => bro.geo.distance(town, a) - bro.geo.distance(town, b)), peak = tops[0] || from(town, 45, 20000);
    const field = country(land, town), [shore] = bro.geo.nearest(layer('coast'), town), sea = shore ? bro.geo.bearing(town, shore.point) : 240, [, , end] = SHOTS;
    return [
        // With the sun, in the north-west by then, before it and to the side.
        [{ t: 0, at: from(peak, 128, 6200), over: 700, look: [...peak, 0] }, { t: 6, at: from(peak, 150, 3700), over: 620, look: [...from(peak, 300, 900), 0] }, { t: 12, at: from(peak, 196, 2300), over: 520, look: [...from(peak, 318, 5200), 0] }],
        [{ t: 0, at: from(field, 125, 1500), over: 210, look: [...from(field, 125, 100), 0] }, { t: 7, at: from(field, 125, 350), over: 105, look: [...from(field, 305, 1100), 0] }, { t: 13, at: from(field, 305, 900), over: 230, look: [...from(field, 298, 3600), 0] }],
        [{ t: 0, at: from(town, sea + 180, 3600), over: 560, look: [...town, 0] }, { t: 8, at: from(town, sea + 168, 1050), over: 250, look: [...from(town, sea, 500), 0] }, { t: end.seconds, at: from(town, sea + 20, 450), over: 330, look: [...from(town, sea, 4600), 0] }],
    ].map((keys, i) => land.flight(keys, { fov: [46, 50, 46][i], clear: 40 }));
}

register(NAME, {
    async create(scene, { width, height }) {
        const item = app.fly.heights, towns = layer('places'), first = towns.indices({ rank: 1 })[0], town = towns.labelPoint(first);
        const land = new Landscape(scene, landOf(app, item, { center: town, ground: 'painted', steep: 1, when: localTime(DAY, SHOTS[0].hours[0], town[0]) }));
        land.labels.on = false;
        const ways = flights(land, town);
        return {
            seek(t, { params }) {
                const { seconds, hours: [a, b] } = SHOTS[params.shot], at = Math.max(0, Math.min(seconds, t));
                land.setWhen(localTime(DAY, a + (b - a) * at / seconds, town[0]));
                land.fill({ ...ways[params.shot].pose(at), aspect: width / height }, height);
            },
        };
    },
});

function build() {
    let film = newFilm({ title: 'Hallemark, an evening in June', ...SIZE, fps: FPS }), media, track, ids;
    [film, media] = addMedia(film, { kind: 'scene', name: NAME, ...SIZE });
    [film, track] = addTrack(film, 'picture');
    [film, ids] = append(film, track, ...SHOTS.map(({ name, seconds }, shot) => ({ media, name, len: seconds * FPS, params: { shot } })));
    film = setEnter(film, ids[0], { kind: 'dissolve', len: 20 });
    return setLeave(film, ids[ids.length - 1], { kind: 'dissolve', len: 40 });
}

async function run() {
    await started;
    const args = bro.app.argv || [], given = args.find((a) => a.startsWith('--scale=')), out = path.resolve(String(bro.appDir), '../../tests/out/film-evening');
    fs.mkdirSync(out, { recursive: true });
    const film = build(), pool = new Pool(), wrong = await pool.ready(film);
    if (wrong.length) throw new Error(wrong.map((w) => w.message).join('; '));
    console.log(savePicture((await contactSheet(film, pool, { count: 20 })).canvas, path.join(out, 'sheet.png')));
    if (!args.includes('--sheet')) {
        let said = -1;
        const r = await renderFilm(film, path.join(out, 'evening.webm'), { pool, sound: false, quality: 'best', scale: given ? Number(given.slice(8)) : 1, onProgress: (u) => { if (Math.floor(u * 10) > said) console.log(`${(said = Math.floor(u * 10)) * 10} %`); } });
        console.log(`${r.path}: ${r.frames} frames of ${r.width} x ${r.height}`);
    }
    pool.dispose();
}

// Pumped here: a script's own await is given half a minute, and a film takes longer.
let over = false, wrong = null;
run().then(() => { over = true; }, (e) => { wrong = e; });
waitFor(() => over || wrong, 'the film', 3600000);
if (wrong) throw wrong;
