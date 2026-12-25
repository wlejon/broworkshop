// lock.js — makes "How a lock keeps out": a minute on a pin tumbler lock, cut open on warm paper.
// The lock is solids of bro.cad (lock/lock.js) after numbers that keep out what they should
// (lock/plan.js); the music's tune is the key (lock/music.js).
//
//   ../bro/build/Release/bro-headless.exe --grant declared,files apps/film apps/film/examples/lock.js [-- --silent] [--sheet] [--mp4] [--scale 0.5]
//
// What comes out, and what the words after -- do, is said in making.js.

import { addMedia, addTrack, captionNarration, duckUnder, findClip, layNarration, layToCues, newFilm, place, probeMedia, setEnter, setLeave } from '/lib/film/index.js';
import { writeWav } from './lean/music.js';
import { music, workings } from './lock/music.js';
import { CODES, OUT, PINS, PLUG, POINT, crossing, heightOf } from './lock/plan.js';
import { keysFrom, make } from './making.js';

const path = require('path'), HERE = '/app/examples/lock', FPS = 30, INK = '#2f231d', RED = '#b93322', GREEN = '#1f7455';

const SCRIPT = `
    (1.9) A key is a row of [heights]heights, cut into metal.

    [open]Here is its lock, cut in half.

    The round part is the [plug]plug. It has to turn. Five stacks of [pins]pins will not let it.

    [stack]Each stack is in two pieces: a [red]red pin below, a [green]green one above, and a [spring]spring that pushes both down.

    [cross]With no key, the green pins reach into the plug. It [blocked]cannot turn.

    (0.5) [enter]The right key lifts each stack by its own height.

    Now every cut lies on one [edge]line: the edge of the plug.

    [free]Nothing crosses it, and the plug [turn]turns.

    (0.9) [wrong]Now change one cut, by [little]less than a millimetre.

    [again]One pin crosses the line. [held]One is enough.

    (0.4) [count]Five pins, with ten heights for each: a [hundred]hundred thousand keys.

    The lock turns for [one]one.
`;

async function build(takes, out) {
    let film = newFilm({ title: 'How a lock keeps out', width: 1920, height: 1080, fps: FPS, background: '#f4e8d0', loudness: { target: -16, peak: -1 } });
    const media = (m) => { let id; [film, id] = addMedia(film, { width: 1920, height: 1080, ...m }); return id; };
    const lock = media({ kind: 'scene', path: `${HERE}/lock.js`, title: 'Lock', alpha: true }), paper = media({ kind: 'canvas', path: `${HERE}/paper.js`, title: 'Paper' }), labels = media({ kind: 'canvas', path: `${HERE}/labels.js`, title: 'Labels', alpha: true });
    let papers, locks, words, titles, voices, sounds, songs, said, ids;
    [film, papers] = addTrack(film, 'picture', { name: 'Paper' });
    [film, locks] = addTrack(film, 'picture', { name: 'Lock' });
    [film, words] = addTrack(film, 'picture', { name: 'Labels' });
    [film, titles] = addTrack(film, 'picture', { name: 'Title' });
    [film, voices] = addTrack(film, 'sound', { name: 'Narrator' });
    [film, sounds] = addTrack(film, 'sound', { name: 'Workings', gain: -8 });
    [film, songs] = addTrack(film, 'sound', { name: 'Music', gain: -5 });
    [film, said] = layNarration(film, voices, takes, { gap: 0.45 });
    const { cues } = said, total = said.end + 66;

    // The lock as the film has it is one that works: the words are true of its numbers.
    if (crossing('right', 1).length || crossing('right', 0).length !== 5 || crossing('wrong', 1).map(([i]) => i).join() !== '1') throw new Error('the lock does not do as it is said to');

    const enter = [cues.enter + 6, cues.enter + 62], leave = [cues.wrong + 2, cues.wrong + 30], again = [cues.little + 26, Math.max(cues.little + 62, cues.again - 2)], turned = [cues.turn - 4, cues.turn + 26];
    // A plug that is held gives a little to each side, and stops.
    const rattle = (from) => [[from, 0, 'out'], [from + 3, 1.6, 'inOut'], [from + 9, -1.4, 'inOut'], [from + 14, 1.6, 'inOut'], [from + 20, 0]];
    // Each shot: from when, how the eye goes, and what the lock does. Times are the film's.
    const FRONT = [16, 8, 72, 16, 2, 0], SHOTS = [
        { name: 'Key', cue: 0, view: [[0, [-20, 12, 58, 0, -3, 0]], [cues.open, [16, 9, 66, 5, -3, 0]]], lock: { alone: true }, under: [-22, 30] },
        { name: 'Cut open', cue: 'open', view: [[cues.open, [-26, 25, 72, 14, 3, 0], 'inOut'], [cues.plug + 10, FRONT], [cues.stack, [16, 7, 66, 16, 2, 0]]], lock: { body: [[cues.open + 6, 1, 'inCubic'], [cues.open + 26, 0]], plug: [[cues.open + 12, 1, 'inCubic'], [cues.open + 32, 0]] } },
        // To one stack, and there it stays while it is spoken of.
        { name: 'One stack', cue: 'stack', view: [[cues.stack, [16, 7, 66, 16, 2, 0], 'inOut'], [cues.stack + 26, [6.5, 7.5, 44, 4.5, 4, 0]]], lock: {} },
        { name: 'Held', cue: 'cross', view: [[cues.cross, [18, 9, 62, 15, 2.4, 0]], [cues.enter, [14, 7, 58, 15, 2.6, 0]]], lock: { turn: rattle(cues.blocked) } },
        { name: 'The key', cue: 'enter', view: [[cues.enter, [4, 10, 84, 6, 1, 0], 'inOut'], [enter[1] + 14, [15, 8, 64, 15, 2.2, 0]], [cues.free, [17, 7.5, 60, 15.5, 2.4, 0]]], lock: { push: [[enter[0], 0, 'inOut'], [enter[1], 1]] } },
        { name: 'It turns', cue: 'free', view: [[cues.free, [17, 7.5, 60, 15.5, 2.4, 0], 'inOut'], [cues.turn + 8, [-30, 17, 66, 11, 1, 0]], [cues.wrong, [-36, 15, 64, 11, 1, 0]]], lock: { push: 1, plug: [[cues.free, 0, 'inOut'], [cues.turn - 8, 1]], turn: [[turned[0], 0, 'inOutBack'], [turned[1], 90]] } },
        { name: 'Another key', cue: 'wrong', view: [[cues.wrong, [2, 9, 92, 3, 0, 0], 'inOut'], [again[0], [0, 9, 88, 2, 0, 0], 'inOut'], [again[1] + 14, [12, 8, 50, 13, 3.2, 0]], [cues.count, [11, 7.5, 44, 12.5, 3.8, 0]]], lock: { key: [[0, 'right', 'hold'], [cues.little, 'wrong']], push: [[leave[0], 1, 'inOut'], [leave[1], 0], [again[0], 0, 'inOut'], [again[1], 1]], turn: rattle(cues.held) } },
        { name: 'How many', cue: 'count' },
    ];
    const at = (s) => (s.cue ? cues[s.cue] : 0), keyed = (from, v) => (Array.isArray(v) ? keysFrom(from, ...v) : v);
    [film, ids] = layToCues(film, papers, SHOTS.map((s) => ({
        media: paper, name: s.name, cue: s.cue, ...(s.view
            ? { params: { show: 'paper', view: keysFrom(at(s), ...s.view), ...(s.under ? { under: s.under } : {}) } }
            : { params: { show: 'count', value: keysFrom(at(s), [cues.count + 8, 0, [0.6, 0, 0.4, 1]], [cues.hundred + 26, 100000]), settle: keysFrom(at(s), [cues.one - 8, 0, 'inOutCubic'], [cues.one + 14, 1]) }, scale: keysFrom(at(s), [cues.count, 1], [total, 1.05]) }),
    })), said, { until: total });

    const [x, y] = [PINS[0], PLUG], note = (from, until, text, place3, by, more = {}) => ({ text, at: place3, by, from, until, ...more });
    const NOTES = {
        Key: () => CODES.right.map((d, i) => note(cues.heights + i * 5, undefined, String(d), [PINS[i], heightOf(d), 0.7], [0, -0.13], { colour: RED })),
        'Cut open': () => [note(cues.plug, cues.pins, 'plug', [29, -4.2, 0], [0.16, 0.1]), note(cues.pins, undefined, 'pins', [PINS[4], 5, 1.4], [0.34, -0.12])],
        'One stack': () => [
            note(cues.red, undefined, 'red pin', [x - 0.9, 0.8, 1], [-0.26, 0.1], { colour: RED }), note(cues.green, undefined, 'green pin', [x - 0.9, y, 1], [-0.26, 0], { colour: GREEN }), note(cues.spring, undefined, 'spring', [x - 0.8, 12.4, 1], [-0.26, 0]),
        ],
        Held: () => [note(cues.blocked - 14, undefined, 'edge', [-3, PLUG, 1.6], [-0.05, -0.08])],
        'Another key': () => [note(cues.little, again[0] + 6, `${CODES.wrong[1]} for ${CODES.right[1]}`, [PINS[1] - OUT, heightOf(CODES.wrong[1]), 0.7], [0, -0.17], { colour: RED })],
    };
    for (const [i, s] of SHOTS.entries()) {
        const { clip } = findClip(film, ids[i]);
        if (!s.view) continue;
        const own = Object.fromEntries(Object.entries(s.lock).map(([k, v]) => [k, keyed(clip.at, v)])), view = clip.params.view;
        [film] = place(film, locks, { media: lock, name: s.name, len: clip.len, params: { ...own, view } }, { at: clip.at });
        const seconds = (f) => (f === undefined ? undefined : (f - clip.at) / FPS), told = (n) => ({ ...n, from: seconds(n.from), ...(n.until === undefined ? { until: undefined } : { until: seconds(n.until) }) });
        const more = {
            'One stack': { only: { x: PINS[0], half: 2.1, dim: keysFrom(clip.at, [cues.stack + 14, 0, 'inOut'], [cues.stack + 34, 0.74]) } },
            Held: { edge: keysFrom(clip.at, [cues.blocked - 24, 0, 'inOut'], [cues.blocked - 4, 1]) },
            'The key': { edge: keysFrom(clip.at, [cues.edge - 6, 0, 'inOut'], [cues.edge + 14, 1]) },
            'Another key': { edge: keysFrom(clip.at, [again[1], 0, 'inOut'], [again[1] + 14, 1]), ring: told({ at: [PINS[1], PLUG + 0.4, 1.4], from: again[1] + 10, until: undefined }) },
        }[s.name] || {};
        const notes = NOTES[s.name] ? NOTES[s.name]().map(told) : [];
        if (notes.length || Object.keys(more).length) [film] = place(film, words, { media: labels, name: s.name, len: clip.len, params: JSON.parse(JSON.stringify({ view, notes, ...more })) }, { at: clip.at });
    }
    // It has gone before the numbers of the key come.
    [film] = place(film, titles, { kind: 'text', text: 'How a lock keeps out', len: Math.min(64, cues.heights - 4), y: -0.34, style: { size: 0.105, weight: 700, colour: INK }, animate: { in: { kind: 'rise', by: 'word', time: 0.4, stagger: 0.07, ease: 'outCubic' }, out: { kind: 'fade', by: 'line', time: 0.25 } } }, { at: 4 });
    // Between shots of the same lock a cut is enough; the paper changes with a dissolve.
    film = setEnter(film, ids[7], { kind: 'dissolve', len: 12, align: 'start' });
    film = setLeave(film, ids[7], { kind: 'dissolve', len: 30 });

    // When the point of a key passes each pin, by the way it goes in.
    const passes = ([from, to]) => PINS.map((p) => { const u = 1 - (POINT - p - 2) / OUT, s = 0.5 - Math.sin(Math.asin(1 - 2 * u) / 3); return (from + (to - from) * s) / FPS; });
    const s = (f) => f / FPS, seconds = total / FPS;
    const tune = writeWav(path.join(out, 'music.wav'), await music({ seconds, wrong: [s(again[0]), s(cues.count)], turns: s(cues.turn) }));
    const works = writeWav(path.join(out, 'workings.wav'), await workings({
        seconds, clicks: [...passes(enter), ...passes(again), s(cues.one + 12)], stops: [cues.blocked + 3, cues.blocked + 9, cues.blocked + 14, cues.held + 3, cues.held + 9, cues.held + 14].map(s),
        opens: [s(turned[0] + 6)], slides: [enter, leave, again].map((r) => r.map(s)),
    }));
    // (media() changes the film, so before place() is given it.)
    const song = media({ ...probeMedia(tune), title: 'Music' }), worked = media({ ...probeMedia(works), title: 'Workings' });
    [film] = place(film, songs, { media: song, len: total, fadeOut: 20 }, { at: 0 });
    [film] = place(film, sounds, { media: worked, len: total }, { at: 0 });
    film = duckUnder(film, songs, voices, { by: 8 });
    [film] = captionNarration(film, said, { style: { colour: INK, weight: 600, box: { colour: 'rgba(251,244,228,0.9)', pad: 0.3, radius: 0.2 } } });
    return { ...film, markers: SHOTS.map((shot) => ({ at: at(shot), name: shot.name })) };
}

make('lock', { script: SCRIPT, voice: { instruct: 'A curious, friendly craftsman explaining his work at the bench, warm and clear, unhurried.', seed: 11 }, build });
