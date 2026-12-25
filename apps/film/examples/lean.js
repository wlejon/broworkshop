// lean.js — makes "The lean": forty seconds on why a day in June is longer than one in
// December. All of it is worked out here: the pictures (lean/drawings.js), the Earth and the
// town (lean/globe.js, lean/town.js), and the sound (lean/music.js), which nothing plays.
//
//   ../bro/build/Release/bro-headless.exe --grant declared,files apps/film apps/film/examples/lean.js [-- --sheet] [--mp4] [--scale 0.5]
//
// Into tests/out/film-lean: the film, sheet.png to see it as one picture, findings.txt with what
// checkFilm says of it, and lean.film, which the editor opens. --sheet makes no video.

import { waitFor } from '/lib/kit/test.js';
import {
    Pool, addMedia, addTrack, append, checkFilm, contactSheet, endOf, findClip, findingsText, layoutText, mapPaths, mustHold, newFilm, place, probeMedia,
    renderFilm, savePicture, setEnter, setLeave, toText,
} from '/lib/film/index.js';
import { movements, music, writeWav } from './lean/music.js';
import { DECEMBER, JUNE } from './lean/sun.js';

const fs = require('fs'), path = require('path'), argv = bro.app.argv, HERE = '/app/examples/lean', OUT = path.resolve(String(bro.appDir), '../../tests/out/film-lean');
fs.mkdirSync(OUT, { recursive: true });

// Thirty frames a second at 90 beats a minute: a beat is 20 frames, a bar 80.
const FPS = 30, W = 1920, H = 1080, BAR = 80;

function build(tune, moves) {
    let film = newFilm({ title: 'The lean', width: W, height: H, fps: FPS, background: '#070b16', loudness: { target: -14, peak: -1 }, grade: { contrast: 1.04, saturation: 1.06 } });
    const media = (m) => { let id; [film, id] = addMedia(film, m); return id; };
    const drawings = media({ kind: 'canvas', path: `${HERE}/drawings.js`, title: 'Drawings', width: W, height: H });
    const clock = media({ kind: 'canvas', path: `${HERE}/clock.js`, title: 'Clock', width: W, height: H, alpha: true });
    const globe = media({ kind: 'scene', path: `${HERE}/globe.js`, title: 'Globe', width: W, height: H });
    const town = media({ kind: 'scene', path: `${HERE}/town.js`, title: 'Town', width: W, height: H });

    let pictures, clocks, titles, songs, sounds, ids;
    [film, pictures] = addTrack(film, 'picture', { name: 'Pictures' });
    [film, clocks] = addTrack(film, 'picture', { name: 'Clock' });
    [film, titles] = addTrack(film, 'picture', { name: 'Words' });
    [film, sounds] = addTrack(film, 'sound', { name: 'Movements', gain: -9 });
    [film, songs] = addTrack(film, 'sound', { name: 'Music', duck: { under: [sounds], by: 3, attack: 0.2, release: 0.5, threshold: -32 } });

    // `nearer`: the eye goes slowly on, so that nothing stands still once it is drawn.
    const drawing = (show, bars, name, nearer = 1) => ({ media: drawings, len: bars * BAR, name, params: { show }, ...(nearer > 1 && { scale: { keys: [{ t: 0, v: 1 }, { t: bars * BAR, v: nearer }] } }) });
    // The hours when shadows are long: five to eleven, and then one to seven, June and December by
    // turns. The eye stands away from where the sun comes up or goes down, so that its light comes across.
    const day = (which, from, round) => ({
        media: town, len: BAR / 2, name: which === JUNE ? 'June' : 'December', params: { day: which, hour: { keys: [{ t: 0, v: from }, { t: 39, v: from + 6 }] }, round: { keys: [{ t: 0, v: round }, { t: 39, v: round * 0.88 }] } },
        grade: which === JUNE ? { contrast: 1.1, saturation: 1.12 } : { contrast: 1.12, temperature: -8, saturation: 0.98 },
    });
    [film, ids] = append(film, pictures,
        drawing('twoDays', 2, 'Two days'),
        drawing('title', 1, 'Title'),
        {
            media: globe, len: 3 * BAR, name: 'Globe',
            params: {
                lean: { keys: [{ t: 100, v: 0, e: 'outBack' }, { t: 126, v: 1 }] },
                season: { keys: [{ t: 150, v: 0, e: 'inOutCubic' }, { t: 236, v: 0.5 }] },
                near: { keys: [{ t: 0, v: 9.4, e: 'inOut' }, { t: 240, v: 8.4 }] },
            },
        },
        drawing('orbit', 2, 'Round the sun'),
        drawing('chart', 3, 'Chart', 1.04),
        day(JUNE, 5, -0.5), day(DECEMBER, 5, -0.5), day(JUNE, 13, 0.5), day(DECEMBER, 13, 0.5),
        drawing('year', 2, 'A year', 1.05));
    const [, title, earth, orbit, chart, june, , , , year] = ids, at = (id) => findClip(film, id).clip.at;
    // Each comes after its cut, on the beat, into what the picture before has more of.
    const enter = (id, kind, len, more = {}) => { film = setEnter(film, id, { kind, len, align: 'start', ...more }); };
    enter(title, 'dissolve', 10);
    enter(earth, 'iris', 22, { y: 0.4, soft: 0.1 });
    enter(orbit, 'dissolve', 18);
    enter(chart, 'push', 20, { angle: 90 });
    enter(june, 'wipe', 14, { soft: 0.12 });
    enter(year, 'dissolve', 20);
    film = setLeave(film, year, { kind: 'dissolve', len: 34 });

    for (const id of ids.slice(5, 9)) {
        const c = findClip(film, id).clip;
        [film] = place(film, clocks, { media: clock, len: c.len, params: { show: 'clock', day: c.params.day, hour: c.params.hour } }, { at: c.at });
    }

    // Words. `left` is where their edge stands, as a part of the picture's width; without it they are in the middle.
    const say = (from, to, text, { left = null, y = 0, size = 0.058, width = 0.8, by = 'word', kind = 'rise' } = {}) => {
        const style = { size, width, weight: 600, colour: '#f3f1ea', lineHeight: 1.22, align: left === null ? 'center' : 'left' };
        const x = left === null ? 0 : left - 0.5 + layoutText(text, style, W, H).width / W / 2;
        [film] = place(film, titles, { kind: 'text', text, x, y, len: to - from, style, animate: { in: { kind, by, time: 0.4, stagger: 0.05, ease: 'outCubic' }, out: { kind: 'fade', by: 'line', time: 0.25 } } }, { at: from });
    };
    say(8, 152, 'One town, two days.', { y: -0.38 });
    say(at(title) + 12, at(title) + 80, 'The lean', { y: 0.3, size: 0.13, by: 'letter', kind: 'focus' });
    const e = at(earth), beside = { left: 0.07, width: 0.33 };
    say(e + 8, e + 98, 'If the Earth stood upright, every day would last twelve hours.', beside);
    say(e + 102, e + 150, 'But it leans.', beside);
    say(e + 154, e + 238, 'The long days go from north to south.', beside);
    say(at(orbit) + 16, at(orbit) + 156, 'It leans the same way all year.', { left: 0.07, y: -0.36, width: 0.27 });
    say(at(chart) + 160, at(chart) + 236, 'Further north, the year swings wider.', { y: 0.445, size: 0.05 });
    say(at(year) + 18, at(year) + 82, 'A year of days over one town.', { y: -0.36 });
    say(at(year) + 86, at(year) + 160, 'Today is one of them.', { y: -0.36 });

    const total = endOf(findClip(film, year).clip), song = media({ ...probeMedia(tune), title: 'Music' }), wind = media({ ...probeMedia(moves), title: 'Movements' });
    [film] = place(film, songs, { media: song, len: total, fadeOut: 40 }, { at: 0 });
    [film] = place(film, sounds, { media: wind, len: total, fadeOut: 20 }, { at: 0 });
    return mustHold({ ...film, markers: ids.map((id) => ({ at: at(id), name: findClip(film, id).clip.name })) });
}

async function make() {
    const seconds = (bars, frames = 0) => (bars * BAR + frames) / FPS;
    const tune = writeWav(path.join(OUT, 'music.wav'), await music());
    const moves = writeWav(path.join(OUT, 'movements.wav'), await movements({
        winds: [3, 6, 8, 11, 13].map((b) => seconds(b)),
        leans: [seconds(2, 20), seconds(3, 100)],
        // The evening of each day, the title, and the end.
        bells: [[seconds(0, 69), 74], [seconds(1, 67), 81], [seconds(2, 2), 86], [seconds(14, 6), 74], [seconds(14, 26), 81]],
    }));
    const film = build(tune, moves), pool = new Pool(), beside = (p) => (p.startsWith('/app/') ? p : path.basename(p));
    fs.writeFileSync(path.join(OUT, 'lean.film'), toText(mapPaths(film, beside)));
    const { findings, mix } = await checkFilm(film, pool);
    fs.writeFileSync(path.join(OUT, 'findings.txt'), findingsText(film, findings) + '\n');
    console.log(findings.length ? findingsText(film, findings) : 'the check finds nothing');
    console.log(`${mix.measured.integrated.toFixed(1)} LUFS, the limiter at most ${mix.turnedDown.toFixed(1)} dB`);
    savePicture((await contactSheet(film, pool, { count: 30, mix, findings })).canvas, path.join(OUT, 'sheet.png'));
    if (argv.includes('--sheet')) return;
    const scale = argv.includes('--scale') ? Number(argv[argv.indexOf('--scale') + 1]) : 1, began = Date.now();
    const r = await renderFilm(film, path.join(OUT, argv.includes('--mp4') ? 'lean.mp4' : 'lean.webm'), { pool, mix, scale, quality: 'best' });
    console.log(`${r.path}: ${r.frames} frames of ${r.width} x ${r.height} in ${((Date.now() - began) / 1000).toFixed(0)} s`);
    pool.dispose();
}

// Pumped here: a script's own await is given half a minute, and a film takes longer.
let over = false, wrong = null;
make().then(() => { over = true; }, (e) => { wrong = e; });
waitFor(() => over || wrong, 'the film', 3600000);
if (wrong) throw wrong;
