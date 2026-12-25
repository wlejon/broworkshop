// bench.js — makes "Gerald": a minute at a bus stop with two who talk about a tree. It is played after a script in
// words (bench/scene.js) by drawn characters of lib/film/animate, in water colour (bench/set.js), with a waltz and the
// sound of the place (bench/music.js).
//
//   ../bro/build/Release/bro-headless.exe --grant declared,files apps/film apps/film/examples/bench.js [-- --silent | --made] [--sheet] [--mp4] [--scale 0.5]
//
// What comes out, and what the words after -- do, is said in making.js.

import { addMedia, addTrack, captionNarration, duckUnder, filmLength, montage, newFilm, place, probeMedia, setEnter, setLeave } from '/lib/film/index.js';
import { frameOn } from '/lib/film/animate/index.js';
import { music, place as sounds } from './bench/music.js';
import { LINES, playOf } from './bench/scene.js';
import { kept, make } from './making.js';

const FPS = 30;
const VOICES = {
    mia: { instruct: 'A young woman, quick and friendly, dry humour, close and natural, as in a film.', seed: 21, made: { pitch: 225, size: 1, pace: 1.02 } },
    tom: { instruct: 'An old man with a warm, soft, low voice, in no hurry, gently amused, as in a film.', seed: 8, made: { pitch: 118, size: 0.84, pace: 0.88, range: 4 } },
};

async function build(takes, out) {
    const heard = takes.map(({ words, duration }) => ({ words, duration })), play = playOf(heard), L = play.lines, { cues } = play, end = play.end, total = Math.round(end * FPS);
    let film = newFilm({ title: 'Gerald', width: 1920, height: 1080, fps: FPS, background: '#2f3f4c', loudness: { target: -16, peak: -1 }, grade: { contrast: 1.03, saturation: 1.04 } });
    const media = (m) => { let id; [film, id] = addMedia(film, m); return id; };
    const scene = media({ kind: 'canvas', path: '/app/examples/bench/scene.js', title: 'Bus stop', width: 1920, height: 1080 });
    let pictures, titles, voices, effects, songs, ids;
    [film, pictures] = addTrack(film, 'picture', { name: 'Pictures' });
    [film, titles] = addTrack(film, 'picture', { name: 'Title' });
    [film, voices] = addTrack(film, 'sound', { name: 'Voices' });
    [film, effects] = addTrack(film, 'sound', { name: 'Place', gain: -8 });
    [film, songs] = addTrack(film, 'sound', { name: 'Music', gain: -7 });

    // Each shot: from when, whom it frames as they are a little later, and how near it goes while it lasts.
    const both = ['mia', 'tom'], on = (names, size, t) => { const f = frameOn(play, t, names, size); return [f.x, f.y, f.zoom]; }, right = ([x, y, zoom], by) => [x + by, y, zoom], WIDE = [20, -300, 1];
    const shots = [
        { name: 'The stop', at: 0, eye: [-60, -330, 0.94], to: [10, -300, 1.06] },
        { name: 'Is it taken?', at: L[0].at - 0.7, eye: on(both, 'full', L[0].at) },
        { name: 'Yes', at: L[1].at - 0.35, eye: on(['tom'], 'medium', L[1].at) },
        { name: 'Gerald', at: L[1].to + 0.15, eye: on(both, 'full', L[2].at) },
        { name: 'A tree', at: L[2].at - 0.8, eye: on(['mia'], 'medium', L[2].at) },
        { name: 'A lemon tree', at: L[3].at - 0.2, eye: right(on(['tom'], 'full', L[3].at), 100) },
        { name: 'Does he talk?', at: L[4].at - 0.4, eye: on(['mia'], 'medium', L[4].at) },
        { name: 'When it rains', at: L[4].to + 0.2, eye: on(['tom'], 'medium', L[5].at) },
        { name: 'It rains', at: cues.rain - 0.2, eye: WIDE, to: [10, -290, 1.12] },
        { name: 'Thank you', at: L[6].at - 1.2, eye: on(both, 'full', L[6].at) },
        // He comes out from behind the leaves in it.
        { name: 'Sit', at: L[7].at - 1.5, eye: on(both, 'medium', L[7].at) },
        { name: 'She sits', at: L[7].to + 0.2, eye: on(both, 'full', L[7].to + 0.2), to: on(both, 'full', cues.bus) },
        { name: 'The bus', at: cues.bus, eye: WIDE, to: [0, -300, 0.97] },
        { name: 'What does he say?', at: L[8].at - 0.9, eye: on(both, 'medium', L[8].at) },
        { name: 'Your bus', at: L[9].at - 1.5, eye: on(both, 'close', L[9].at) },
        { name: 'Oh', at: L[9].to + 0.15, eye: on(both, 'medium', L[9].to + 1) },
        { name: 'Three of them', at: end - 3.4, eye: on(both, 'full', end - 3), to: [40, -330, 0.92] },
    ];
    // None so short that it is only a flash: the one before stays instead.
    const cut = shots.map((s) => ({ ...s, frame: Math.max(0, Math.round(s.at * FPS)) })).filter((s, i, all) => !i || (all[i + 1] ? all[i + 1].frame : total) - s.frame >= 22);
    [film, ids] = montage(film, pictures, cut.map((s, i) => {
        const len = (cut[i + 1] ? cut[i + 1].frame : total) - s.frame, [x, y, zoom] = s.eye;
        return { media: scene, name: s.name, params: { takes: heard, start: s.frame / FPS, eye: { keys: [{ t: 0, v: s.eye, e: 'inOut' }, { t: len, v: s.to || [x, y, zoom * 1.035] }] } } };
    }), [...cut.map((s) => s.frame), total]);
    film = setEnter(film, ids[0], { kind: 'dissolve', len: 16 });
    film = setLeave(film, ids[ids.length - 1], { kind: 'dissolve', len: 36 });
    [film] = place(film, titles, { kind: 'text', text: 'Gerald', len: 62, x: 0.08, y: -0.33, style: { size: 0.17, weight: 700, colour: '#fff6e2' }, animate: { in: { kind: 'focus', by: 'letter', time: 0.5, stagger: 0.05, ease: 'outCubic' }, out: { kind: 'fade', by: 'line', time: 0.35 } } }, { at: 8 });

    const said = { words: [] };
    L.forEach((line, i) => {
        const m = media({ kind: 'sound', path: takes[i].path, duration: takes[i].duration, title: `${line.who}: ${line.text}` });
        // Each from their own side.
        [film] = place(film, voices, { media: m, pan: line.who === 'mia' ? -0.12 : 0.12 }, { at: Math.round(line.at * FPS) });
        for (const w of line.words) said.words.push({ from: line.at + w.from, to: line.at + w.to, text: w.text, line: i });
    });
    const seconds = total / FPS, laughs = Object.entries(play.acts).flatMap(([who, acts]) => acts.filter((a) => a.do === 'laugh').map((a) => ({ at: a.at + 0.05, voice: VOICES[who].made })));
    const tune = await kept(out, 'music', music, { seconds, waits: [cues.rain, L[6].at] });
    const heardThere = await kept(out, 'place', sounds, { seconds, steps: play.players.mia.steps, rain: cues.rain, opens: play.moves.umbrella.filter((m) => m.open === 1).map((m) => m.at), bus: cues.bus + 0.5, laughs });
    const song = media({ ...probeMedia(tune), title: 'Waltz' }), there = media({ ...probeMedia(heardThere), title: 'The place' });
    [film] = place(film, songs, { media: song, len: total, fadeOut: 40 }, { at: 0 });
    [film] = place(film, effects, { media: there, len: total, fadeOut: 40 }, { at: 0 });
    film = duckUnder(film, songs, voices, { by: 8 });
    [film] = captionNarration(film, said, { style: { colour: '#fff6e2', weight: 600, box: { colour: 'rgba(38,30,38,0.72)', pad: 0.3, radius: 0.25 } } });
    if (filmLength(film) !== total) throw new Error(`the film is ${filmLength(film)} frames and the play ${total}`);
    return { ...film, markers: cut.map((s) => ({ at: s.frame, name: s.name })) };
}

make('bench', { lines: LINES, voices: VOICES, build });
