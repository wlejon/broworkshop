// late.js — makes "Late": three quarters of a minute without a word, in ink and one colour, of a woman and a shadow that is not quite
// up to its work. The play and its look are in late/scene.js, the sound in late/music.js.
//
//   ../bro/build/Release/bro-headless.exe --grant declared,files apps/film apps/film/examples/late.js [-- --sheet] [--mp4] [--scale 0.5]
//
// What comes out, and what the words after -- do, is said in making.js. There is no voice in it.

import { addMedia, addTrack, filmLength, montage, newFilm, place, probeMedia, setLeave } from '/lib/film/index.js';
import { BLACK, PAPER, play as playOf } from './late/scene.js';
import { music } from './late/music.js';
import { kept, make } from './making.js';

const FPS = 30;

async function build(_takes, out) {
    const play = playOf(), { cues } = play, total = Math.round(play.end * FPS), seconds = total / FPS;
    let film = newFilm({ title: 'Late', width: 1920, height: 1080, fps: FPS, background: PAPER, loudness: { target: -16, peak: -1 } }), scene, song, pictures, titles, sounds, ids;
    [film, scene] = addMedia(film, { kind: 'canvas', path: '/app/examples/late/scene.js', title: 'Wall', width: 1920, height: 1080 });
    [film, pictures] = addTrack(film, 'picture', { name: 'Pictures' });
    [film, titles] = addTrack(film, 'picture', { name: 'Title' });
    [film, sounds] = addTrack(film, 'sound', { name: 'Music' });

    const shots = [
        { name: 'She stops, it does not', at: 0, eye: [-60, -300, 1.22], to: [60, -300, 1.28] },
        { name: 'The cat', at: cues.cat, eye: [700, -405, 3.5] },
        { name: 'She looks round', at: cues.seen, eye: [-70, -385, 3.3] },
        { name: 'A test', at: cues.test, eye: [0, -330, 1.55] },
        { name: 'Behind her back', at: cues.dance - 0.35, eye: [130, -340, 1.75] },
        // Over her shoulder, at the wall.
        { name: 'Caught', at: cues.caught + 0.1, eye: [20, -350, 1.75], near: 1.95, stand: [-290, 390] },
        { name: 'A jump each', at: cues.up, eye: [0, -290, 1.6] },
        { name: 'They laugh', at: cues.glee, eye: [0, -410, 2.5] },
        { name: 'Together', at: cues.both, eye: [0, -330, 1.3], to: [0, -330, 1.4] },
        { name: 'And gone', at: cues.gone, eye: [190, -300, 1.22] },
        { name: 'A bow', at: cues.alone, eye: [330, -330, 1.35], to: [390, -320, 1.29] },
        { name: 'The other shadow', at: cues.last, eye: [1060, -270, 1.8] },
    ].map((s) => ({ ...s, frame: Math.max(0, Math.round(s.at * FPS)) }));
    [film, ids] = montage(film, pictures, shots.map((s, i) => {
        const len = (shots[i + 1] ? shots[i + 1].frame : total) - s.frame, [x, y, zoom] = s.eye;
        return { media: scene, name: s.name, params: { start: s.frame / FPS, ...(s.near ? { near: s.near, stand: s.stand } : {}), eye: { keys: [{ t: 0, v: s.eye, e: 'inOut' }, { t: len, v: s.to || [x, y, zoom * 1.03] }] } } };
    }), [...shots.map((s) => s.frame), total]);
    film = setLeave(film, ids[ids.length - 1], { kind: 'dissolve', len: 20 });
    [film] = place(film, titles, { kind: 'text', text: 'Late', len: 80, x: 0.06, y: -0.27, style: { size: 0.2, weight: 800, colour: BLACK }, animate: { in: { kind: 'rise', by: 'letter', time: 0.4, stagger: 0.14, ease: 'outCubic' }, out: { kind: 'fade', by: 'line', time: 0.25 } } }, { at: 12 });

    const brief = (list) => list.map(({ to, hard }) => ({ to, hard })), { ada, shade } = play.players;
    const file = await kept(out, 'music', music, { seconds, both: cues.both, alone: [[cues.dance, cues.caught], [cues.alone, seconds]], hers: brief(ada.steps), steps: brief(shade.steps) }, ['late', 'lean']);
    [film, song] = addMedia(film, { ...probeMedia(file), title: 'Two who play' });
    [film] = place(film, sounds, { media: song, len: total, fadeOut: 20 }, { at: 0 });
    if (filmLength(film) !== total) throw new Error(`the film is ${filmLength(film)} frames and the play ${total}`);
    return { ...film, markers: shots.map((s) => ({ at: s.frame, name: s.name })) };
}

make('late', { lines: [], voices: {}, build });
