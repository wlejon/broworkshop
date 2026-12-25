// birthday.js — makes "The birthday problem": a minute on why 23 people are enough, bright and flat.
// Its numbers are worked out by birthday/chances.js, its pictures are birthday/drawings.js and the moving
// type, counters and equations of lib/film/motion.
//
//   ../bro/build/Release/bro-headless.exe --grant declared,files apps/film apps/film/examples/birthday.js [-- --silent] [--sheet] [--mp4] [--scale 0.5]
//
// What comes out, and what the words after -- do, is said in making.js.

import { addMedia, addMotion, addTrack, captionNarration, duckUnder, findClip, layNarration, layToCues, newFilm, place, probeMedia, setEnter, setLeave } from '/lib/film/index.js';
import { writeWav } from './lean/music.js';
import { nobody, pairsOf, somebody } from './birthday/chances.js';
import { COLOURS as C } from './birthday/drawings.js';
import { music, sounds } from './birthday/music.js';
import { keysFrom, make } from './making.js';

const path = require('path'), FPS = 30, pc = (p) => `${Math.floor(p * 100)}%`;

const SCRIPT = `
    (0.6) Twenty-three [people]people are in a room.

    What are the chances that two of them [share]share a birthday?

    [year]Twenty-three days out of a whole year. It [looks]looks like one in sixteen. It is [better]better than one in two.

    (0.4) [pairs]Do not count people. [link]Count pairs.

    The [mate]second can match [one]one. The [next]third can match [two]two. By the last there are [many]two hundred and fifty-three.

    [miss]Now ask the opposite: that nobody matches.

    The second person has [second]three hundred and sixty-four free days, the third has [third]one less, and [soon]so on, all multiplied.

    At twenty-three, that is [half]less than a half. So a match is [more]more.

    [chart]Here is every size of room. [mark]Half, at twenty-three. [fifty]At fifty, ninety-seven per cent.

    [class]Take ten classes of thirty children. In about [seven]seven of them, two share a birthday.
`;

async function build(takes, out) {
    let film = newFilm({ title: 'The birthday problem', width: 1920, height: 1080, fps: FPS, background: C.sun, loudness: { target: -15, peak: -1 } });
    const media = (m) => { let id; [film, id] = addMedia(film, { width: 1920, height: 1080, ...m }); return id; }, motion = (kind) => { let id; [film, id] = addMotion(film, kind); return id; };
    const drawings = media({ kind: 'canvas', path: '/app/examples/birthday/drawings.js', title: 'Drawings' }), type = motion('type'), equation = motion('equation');
    let pictures, words, voices, effects, songs, said, ids;
    [film, pictures] = addTrack(film, 'picture', { name: 'Pictures' });
    [film, words] = addTrack(film, 'picture', { name: 'Words' });
    [film, voices] = addTrack(film, 'sound', { name: 'Narrator' });
    [film, effects] = addTrack(film, 'sound', { name: 'Sounds', gain: -9 });
    [film, songs] = addTrack(film, 'sound', { name: 'Music', gain: -6 });
    [film, said] = layNarration(film, voices, takes, { gap: 0.4 });
    const { cues } = said, total = said.end + 60;

    // What is said is what comes out.
    if (pairsOf(23) !== 253 || Math.round(365 / 23) !== 16 || !(nobody(23) < 0.5 && nobody(22) > 0.5) || Math.floor(somebody(50) * 100) !== 97 || Math.round(somebody(30) * 10) !== 7) throw new Error('the numbers are not as they are said');

    // How many have joined, as the words go: two at `one`, three at `two`, and then all of them.
    const joined = [[cues.mate - 14, 0], [cues.mate - 4, 1], [cues.one - 6, 1, 'inOut'], [cues.one + 12, 2], [cues.two - 6, 2, 'inOut'], [cues.two + 12, 3, [0.5, 0, 0.6, 1]], [cues.many + 24, 23]];
    // And who has a day of their own: the first as it is asked, two and three as they are said, and so on.
    const taken = [[cues.miss + 14, 0, 'inOut'], [cues.miss + 36, 1], [cues.second - 8, 1, 'inOut'], [cues.second + 14, 2], [cues.third - 8, 2, 'inOut'], [cues.third + 14, 3], [Math.max(cues.soon, cues.third + 15), 3], [cues.half - 4, 23]];
    const SHOTS = [
        { name: 'People', cue: 0, params: (s) => ({ show: 'people', come: s(8), every: 0.05, meet: s(cues.share) }) },
        { name: 'A year', cue: 'year', params: (s) => ({ show: 'year', mark: s(cues.year + 12), every: 0.05, match: s(cues.looks - 6) }) },
        { name: 'One in sixteen', cue: 'looks', params: () => ({ show: 'none', ground: C.coral }) },
        { name: 'Pairs', cue: 'pairs', params: (s, at) => ({ show: 'pairs', joined: keysFrom(at, ...joined), all: s(cues.link - 8), some: [s(cues.link), s(cues.mate - 14)], spoken: [{ i: 1, from: s(cues.mate), until: s(cues.next - 6) }, { i: 2, from: s(cues.next), until: s(cues.two + 24) }] }) },
        { name: 'Nobody', cue: 'miss', params: (_s, at) => ({ show: 'nobody', ground: C.sun, joined: keysFrom(at, ...taken), rest: keysFrom(at, [cues.more - 10, 0, 'inOut'], [cues.more + 12, 1]) }) },
        { name: 'Every room', cue: 'chart', params: (s, at) => ({ show: 'chart', upto: keysFrom(at, [cues.chart + 8, 1], [cues.mark, 23], [cues.mark + 14, 23, 'inOut'], [cues.fifty + 8, 50], [cues.class - 4, 78]), notes: [{ n: 23, text: pc(somebody(23)), from: s(cues.mark), side: 'left' }, { n: 50, text: pc(somebody(50)), from: s(cues.fifty + 8) }] }) },
        { name: 'Ten classes', cue: 'class', params: (s) => ({ show: 'classes', from: s(cues.class + 3), lit: s(cues.seven) }) },
    ];
    const start = (s) => (s.cue ? cues[s.cue] : 0);
    [film, ids] = layToCues(film, pictures, SHOTS.map((s) => ({ media: drawings, name: s.name, cue: s.cue, params: s.params((f) => (f - start(s)) / FPS, start(s)) })), said, { until: total });
    const at = ids.map((id) => findClip(film, id).clip);
    // Colours go over colours, each from another side.
    for (const [i, enter] of [[1, { kind: 'push', angle: 90, len: 12 }], [2, { kind: 'iris', len: 12 }], [3, { kind: 'push', angle: 0, len: 12 }], [4, { kind: 'wipe', len: 12 }], [5, { kind: 'push', angle: 90, len: 12 }], [6, { kind: 'iris', len: 14 }]]) film = setEnter(film, ids[i], { align: 'start', ...enter });
    film = setLeave(film, ids[6], { kind: 'dissolve', len: 24 });

    const put = (from, to, clip) => { [film] = place(film, words, { ...clip, len: Math.round(to - from) }, { at: Math.round(from) }); }, title = { weight: 800, colour: C.ink };
    put(5, cues.share - 8, { kind: 'text', text: 'The birthday problem', y: -0.36, style: { ...title, size: 0.12 }, animate: { in: { kind: 'rise', by: 'word', time: 0.35, stagger: 0.07, ease: 'outBack' }, out: { kind: 'fade', by: 'line', time: 0.2 } } });
    const from2 = at[2].at + 6, poster = (text, on, colours, leave) => ({ words: text.map((w, i) => ({ text: w, at: 0.05 + i * on, ...(colours[i] ? { colour: colours[i] } : {}) })), move: 'grow', ease: 'outBack', time: 0.3, colour: C.white, weight: 850, box: [0.12, 0.08, 0.76, 0.68], ...(leave ? { leave } : {}) });
    put(from2, cues.better, { media: type, name: 'It looks like', scale: keysFrom(from2, [from2, 1], [cues.better, 1.05]), params: { ...poster(['1', 'in', '16'], 0.16, { 2: C.sun }), lines: 1 } });
    put(cues.better, cues.pairs, { media: type, name: 'It is', scale: keysFrom(cues.better, [cues.better, 1], [cues.pairs, 1.07]), params: { ...poster(['more', 'than', '1', 'in', '2'], 0.1, { 2: C.sun, 3: C.sun, 4: C.sun }), lines: 2 } });

    // The product, each step where it is said, and what is left of it.
    const from4 = at[4].at + 8, when = (f) => (f - from4) / FPS, p = nobody(23), left = '\\text{nobody matches} = ';
    const steps = [
        { tex: `${left}\\text{?}`, at: 0 },
        { tex: `${left}\\frac{364}{365}`, at: when(cues.second) },
        { tex: `${left}\\frac{364}{365} \\cdot \\frac{363}{365}`, at: when(cues.third) },
        { tex: `${left}\\frac{364}{365} \\cdot \\frac{363}{365} \\cdots \\frac{343}{365}`, at: when(cues.soon) },
        { tex: `${left}${p.toFixed(3)}`, at: when(cues.half - 4) },
        { tex: `\\text{a match} = 1 - ${p.toFixed(3)}`, at: when(cues.more - 14) },
        { tex: `\\text{a match} = ${(1 - p).toFixed(3)}`, at: when(cues.more + 12) },
    ];
    put(from4, cues.chart, { media: equation, name: 'Nobody', scale: keysFrom(from4, [from4, 0.97], [cues.chart, 1.03]), params: { steps, time: 0.55, size: 0.13, align: 'left', colour: C.ink, fresh: C.red, weight: 600, box: [0.075, 0.05, 0.85, 0.24] } });

    const s = (f) => f / FPS, seconds = total / FPS;
    const tune = writeWav(path.join(out, 'music.wav'), await music({ seconds, quiet: [s(cues.miss), s(cues.half)], full: s(cues.chart) }));
    const pops = [];
    for (let i = 0; i < 23; i++) pops.push([s(8) + i * 0.05, i / 23], [s(cues.year + 12) + i * 0.05, (i * 7 % 23) / 23]);
    [cues.one, cues.two, cues.second, cues.third, cues.soon, cues.half, cues.mark, cues.fifty + 8].forEach((f, i) => pops.push([s(f), 0.3 + 0.08 * i]));
    // One for each who takes a day.
    for (let i = 3; i < 23; i++) pops.push([s(taken[6][0] + (cues.half - 4 - taken[6][0]) * (i - 2) / 20), 0.75 - i / 40]);
    for (let i = 0; i < 7; i++) pops.push([s(cues.seven) + i * 0.13, 0.3 + i * 0.1]);
    const heard = writeWav(path.join(out, 'sounds.wav'), await sounds({ seconds, pops, bells: [s(cues.share + 4), s(cues.better + 14), s(cues.many + 24), s(cues.more + 14)] }));
    // (media() changes the film, so before place() is given it.)
    const song = media({ ...probeMedia(tune), title: 'Music' }), popped = media({ ...probeMedia(heard), title: 'Sounds' });
    [film] = place(film, songs, { media: song, len: total, fadeOut: 12 }, { at: 0 });
    [film] = place(film, effects, { media: popped, len: total }, { at: 0 });
    film = duckUnder(film, songs, voices, { by: 9 });
    [film] = captionNarration(film, said, { style: { colour: C.white, weight: 650, box: { colour: C.ink, pad: 0.3, radius: 0 } } });
    return { ...film, markers: SHOTS.map((shot) => ({ at: start(shot), name: shot.name })) };
}

make('birthday', { script: SCRIPT, voice: { instruct: 'A bright, playful presenter with a light, quick and clear voice, smiling.', seed: 5 }, build });
