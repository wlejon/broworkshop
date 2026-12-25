// late.js — makes "Late": forty seconds without a word, in ink and one colour, of a woman and a shadow that is not quite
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
        { name: 'She comes', at: 0, eye: [-60, -300, 1.22], to: [0, -300, 1.28] },
        { name: 'It goes on', at: cues.on - 0.3, eye: [90, -290, 1.4] },
        { name: 'She turns', at: cues.seen - 0.1, eye: [-60, -400, 2.15] },
        { name: 'Behind her back', at: cues.dance - 0.5, eye: [-50, -330, 1.32] },
        { name: 'Caught', at: cues.caught - 0.05, eye: [-60, -400, 2.05], to: [-60, -330, 1.4] },
        { name: 'Together', at: cues.both, eye: [-60, -330, 1.32], to: [-60, -330, 1.4] },
        { name: 'And gone', at: cues.gone, eye: [130, -300, 1.22] },
        { name: 'A bow', at: cues.alone, eye: [-10, -360, 1.55], to: [40, -310, 1.24] },
    ].map((s) => ({ ...s, frame: Math.max(0, Math.round(s.at * FPS)) }));
    [film, ids] = montage(film, pictures, shots.map((s, i) => {
        const len = (shots[i + 1] ? shots[i + 1].frame : total) - s.frame, [x, y, zoom] = s.eye;
        return { media: scene, name: s.name, params: { start: s.frame / FPS, eye: { keys: [{ t: 0, v: s.eye, e: 'inOut' }, { t: len, v: s.to || [x, y, zoom * 1.03] }] } } };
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
