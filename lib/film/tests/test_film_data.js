// A film as data: time, easing, the edits and what they must keep, captions.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import {
    EASES, addCaptions, addMedia, addTrack, append, breakLines, captionNarration, captionsFromWords, closeGap, crop, cutOut, detachSound, duckUnder, duplicate, ease, endOf, evaluate, extract,
    filmLength, findClip, formatCaptions, fromText, guessWords, integral, key, layNarration, layToCues, lift, montage, move, newFilm, parseCaptions, parseScript, parseTimecode, place, resolve, retime, rippleTrim, roll,
    setAt, setClip, setEnter, setLeave, shots, silentVoice, slide, slip, snapCuts, soundOf, sourceTime, split, splitCut, takeOf, timecode, toText, transitionsOf, trim, validate, voiced, withKey,
} from '/lib/film/index.js';

const VIDEO = { kind: 'video', path: 'a.webm', duration: 10, width: 640, height: 360, fps: 25, sound: true };

/** Two picture tracks and one of sound, at 25 a second: a 0-50, b 50-100, c 120-170 of a ten second file, from its middle. */
function made() {
    let film = newFilm({ fps: 25, width: 640, height: 360 }), v, t1, t2, s1;
    [film, v] = addMedia(film, VIDEO);
    [film, t1] = addTrack(film, 'picture');
    [film, t2] = addTrack(film, 'picture');
    [film, s1] = addTrack(film, 'sound');
    const ids = {};
    for (const [name, at] of [['a', 0], ['b', 50], ['c', 120]]) [film, ids[name]] = place(film, t1, { media: v, from: 4, len: 50 }, { at });
    [film, ids.s] = place(film, s1, { media: v, from: 0, len: 170 }, { at: 0 });
    return { film, v, t1, t2, s1, ...ids };
}
const clip = (film, id) => findClip(film, id).clip;
const spans = (film, track) => film.tracks.find((t) => t.id === track).clips.map((c) => [c.at, endOf(c)]);
const whole = (film, what) => eq(validate(film).map((w) => w.message), [], what);

test('timecode there and back', () => {
    const film = { fps: 25 };
    eq(timecode(film, 25 * 62 + 3), '01:02:03');
    eq(parseTimecode(film, '01:02:03'), 25 * 62 + 3);
    eq(parseTimecode(film, '45'), 45);
    eq(parseTimecode(film, '2s'), 50);
    eq(parseTimecode(film, 'soon'), null);
});

test('eases begin at 0 and end at 1, and their areas are their sums', () => {
    for (const e of [...EASES, [0.2, 0.9, 0.3, 1.4]]) {
        near(ease(e, 0), 0, 1e-9, `${e} at 0`);
        near(ease(e, 1), 1, 1e-9, `${e} at 1`);
        const p = { keys: [{ t: 0, v: 0, e }, { t: 100, v: 1 }] };
        let sum = 0;
        for (let i = 0; i < 20000; i++) sum += ease(e, (i + 0.5) / 20000) / 200;
        near(integral(p, 0, 100), sum, 0.01, `area under ${e}`);
        near(integral(p, 0, 37) + integral(p, 37, 100), integral(p, 0, 100), 1e-9, `${e} in two parts`);
    }
});

test('keys: values between, before and after; colours; lists', () => {
    const p = { x: { keys: [{ t: 0, v: 0 }, { t: 10, v: 1, e: 'hold' }, { t: 20, v: 5 }] }, list: [{ keys: [{ t: 0, v: 2 }, { t: 10, v: 4 }] }, 7] };
    eq(resolve(p, 5), { x: 0.5, list: [3, 7] });
    eq(resolve(p, -5).x, 0);
    eq(resolve(p, 19).x, 1);
    eq(resolve(p, 99).x, 5);
    check(/^rgba\(18\d,18\d,18\d,1\)$/.test(resolve({ keys: [{ t: 0, v: '#000' }, { t: 2, v: '#fff' }] }, 1)), 'black to white goes through light');
    eq(withKey(3, 4, 5), { keys: [{ t: 4, v: 5 }] });
});

test('place: over what is there, and pushing it', () => {
    const { film, t1, v } = made();
    let [over] = place(film, t1, { media: v, from: 0, len: 20 }, { at: 40 });
    eq(spans(over, t1), [[0, 40], [40, 60], [60, 100], [120, 170]]);
    near(over.tracks[0].clips[2].from, 4 + 10 / 25, 1e-9, 'what is left of b begins further on');
    [over] = place(film, t1, { media: v, from: 0, len: 20 }, { at: 25, mode: 'insert' });
    eq(spans(over, t1), [[0, 25], [25, 45], [45, 70], [70, 120], [140, 190]]);
    whole(over);
    const [all, id] = place(film, t1, { media: v }, { at: 500 });
    eq(clip(all, id).len, 250, 'without a length it is all of its file');
    throws(() => place(film, t1, { media: 'nothing' }), /no media/);
});

test('split shows the same at every frame', () => {
    let { film, a, b } = made();
    film = setClip(film, a, { scale: { keys: [{ t: 0, v: 1, e: 'inOutCubic' }, { t: 40, v: 2 }] }, opacity: 0.5 });
    film = retime(film, a, { keys: [{ t: 0, v: 0.5, e: 'inOut' }, { t: 30, v: 2 }] }, { keep: 'length' });
    film = setEnter(film, b, { kind: 'wipe', len: 10 });
    const cut = split(film, 17);
    eq(cut.tracks[0].clips.length, film.tracks[0].clips.length + 1);
    const seen = (f, at) => evaluate(f, at).layers.flatMap((l) => (l.mix ? [l.u, l.a, l.b] : [l])).map((l) => (typeof l === 'object' ? [l.source, l.scale, l.opacity] : [l])).flat();
    for (let f = 0; f < 100; f++) {
        const x = seen(film, f), y = seen(cut, f);
        eq(x.length, y.length, `frame ${f}`);
        x.forEach((v, i) => near(v, y[i], 1e-6, `frame ${f}, value ${i}`));
    }
    whole(cut);
});

test('trim, ripple, roll, slip, slide', () => {
    const { film, t1, a, b, c } = made();
    eq(spans(trim(film, b, 'head', 10), t1), [[0, 50], [60, 100], [120, 170]]);
    eq(spans(trim(film, b, 'head', -10), t1), spans(film, t1), 'stopped by the clip before');
    eq(spans(trim(film, b, 'tail', 40), t1), [[0, 50], [50, 120], [120, 170]], 'and by the one after');
    eq(spans(rippleTrim(film, a, 'tail', -10), t1), [[0, 40], [40, 90], [110, 160]]);
    const head = rippleTrim(film, b, 'head', 10);
    eq(spans(head, t1), [[0, 50], [50, 90], [110, 160]]);
    near(clip(head, b).from, 4.4, 1e-9);
    const rolled = roll(film, b, 7);
    eq(spans(rolled, t1), [[0, 57], [57, 100], [120, 170]]);
    near(clip(rolled, b).from, 4 + 7 / 25, 1e-9);
    near(clip(slip(film, b, 25), b).from, 5, 1e-9);
    near(clip(slip(film, b, 1000), b).from, 8, 1e-9, 'no further than its file goes');
    near(clip(slip(film, b, -1000), b).from, 0, 1e-9);
    const slid = slide(film, b, 5);
    eq(spans(slid, t1), [[0, 55], [55, 105], [120, 170]]);
    near(clip(slid, b).from, 4, 1e-9, 'what it shows is the same');
    eq(spans(slide(film, b, 60), t1)[1], [70, 120], 'up to the next clip');
    eq(clip(rippleTrim(film, c, 'tail', 1000), c).len, 150, 'to the end of its file');
    for (const f of [head, rolled, slid]) whole(f);
});

test('lift, extract, gaps, cutting out, cropping', () => {
    const { film, t1, s1, a, b } = made();
    eq(spans(lift(film, b), t1), [[0, 50], [120, 170]]);
    eq(spans(extract(film, a), t1), [[0, 50], [70, 120]]);
    const both = extract(film, [a, film.tracks[2].clips[0].id], { all: true });
    eq(spans(both, t1), [[0, 50], [70, 120]], 'a sound taken out together with what is over it');
    whole(both);
    eq(spans(closeGap(film, t1, 110), t1), [[0, 50], [50, 100], [100, 150]]);
    const out = cutOut(film, 40, 60);
    eq(spans(out, t1), [[0, 40], [40, 80], [100, 150]]);
    eq(spans(out, s1), [[0, 40], [40, 150]]);
    const some = crop(film, 60, 130);
    eq(filmLength(some), 70);
    eq(spans(some, t1), [[0, 40], [60, 70]]);
    whole(out);
    whole(some);
});

test('move and duplicate', () => {
    const { film, t1, t2, a, b } = made();
    eq(spans(move(film, b, { by: 10 }), t1), [[0, 50], [60, 110], [120, 170]]);
    const up = move(film, b, { by: 0, tracks: 1 });
    eq([spans(up, t1), spans(up, t2)], [[[0, 50], [120, 170]], [[50, 100]]]);
    eq(spans(move(film, b, { tracks: 5 }), t2), [[50, 100]], 'as far as there are tracks for pictures');
    eq(spans(move(film, [a, b], { by: -30 }), t1), spans(film, t1), 'not before the start');
    const [twice, ids] = duplicate(film, [a, b], 200);
    eq(spans(twice, t1).slice(3), [[200, 250], [250, 300]]);
    eq(ids.length, 2);
    whole(twice);
});

test('speed: as long as the same part takes; backwards; along a curve', () => {
    const { film, t1, a } = made();
    const fast = retime(film, a, 2);
    eq(spans(fast, t1)[0], [0, 25]);
    eq(spans(fast, t1)[1][0], 25, 'and the rest follows');
    const back = retime(film, a, -1);
    near(sourceTime(back, clip(back, a), 0), 6, 1e-9);
    near(sourceTime(back, clip(back, a), 50), 4, 1e-9);
    const ramp = retime(film, a, { keys: [{ t: 0, v: 1, e: 'inOut' }, { t: 20, v: 0.25 }] }), c = clip(ramp, a);
    near(sourceTime(ramp, c, c.len), 6, 0.03, 'it ends at the same place');
    for (const f of [fast, back, ramp]) whole(f);
    eq(clip(retime(fast, a, 1), a).len, 50);
});

test('transitions fit what they join', () => {
    let { film, t1, a, b, c } = made();
    film = setEnter(film, b, { kind: 'dissolve', len: 20 });
    eq(transitionsOf(film.tracks[0]).map((t) => [t.from, t.to]), [[40, 60]]);
    const e = evaluate(film, 45).layers[0];
    eq([e.mix, e.a.clip, e.b.clip], ['dissolve', a, b]);
    near(e.u, 6 / 21, 1e-9);
    near(evaluate(film, 45).layers[0].b.source, 4 - 5 / 25 + 0.02, 1e-9, 'the one that comes shows what is before its start');
    const short = rippleTrim(film, b, 'tail', -47);
    check(clip(short, b).enter.len <= 6, 'a shorter clip has a shorter transition');
    whole(short);
    film = setLeave(film, c, { kind: 'dip', len: 500 });
    eq(clip(film, c).leave.len, 50);
});

test('keys set where they are, values where there are none', () => {
    let { film, a } = made();
    film = setAt(film, a, 'grade.exposure', 0.5);
    eq(clip(film, a).grade, { exposure: 0.5 });
    film = key(film, a, 'grade.exposure', 10);
    film = setAt(film, a, 'grade.exposure', 1, { local: 20 });
    eq(clip(film, a).grade.exposure.keys, [{ t: 10, v: 0.5 }, { t: 20, v: 1 }]);
    film = key(key(film, a, 'grade.exposure', 10, { value: null }), a, 'grade.exposure', 20, { value: null });
    eq(clip(film, a).grade.exposure, 1);
    throws(() => setClip(film, a, { at: 5 }), /setClip/);
});

test('an edit shares what it leaves alone, and the old film stays', () => {
    const { film, a } = made(), before = toText(film), next = trim(film, a, 'tail', -5);
    eq(toText(film), before);
    check(next.tracks[1] === film.tracks[1] && next.tracks[2] === film.tracks[2], 'the other tracks are the same objects');
    check(next.tracks[0].clips[1] === film.tracks[0].clips[1], 'so are the other clips');
    eq(fromText(before), film);
});

test('sound on its own track', () => {
    const { film, a } = made(), [next, id] = detachSound(film, a);
    eq([clip(next, id).at, clip(next, id).len, clip(next, id).from], [0, 50, 4]);
    eq(clip(next, a).gain, null);
    whole(next);
});

test('cuts on beats', () => {
    const { film, t1, v } = made();
    eq(spans(snapCuts(film, t1, [47, 90]), t1).slice(0, 2), [[0, 47], [47, 100]]);
    let [m, t] = addTrack(film, 'picture');
    [m] = montage(m, t, [{ media: v, from: 9.5 }, { media: v, from: 0 }], [0, 20, 45, 60]);
    eq(spans(m, t), [[0, 20], [20, 45], [45, 60]]);
    check(clip(m, m.tracks[3].clips[0].id).speed < 1, 'too short a file is slowed down');
    whole(m);
});

test('shots: a title over a picture does not cut it', () => {
    const { film, t2 } = made();
    const [next] = place(film, t2, { kind: 'text', text: 'Title', len: 20 }, { at: 10 });
    eq(shots(next).map((s) => [s.from, s.to, !!s.clip]), [[0, 50, true], [50, 100, true], [100, 120, false], [120, 170, true]]);
});

test('a thousand edits at random leave a film whole', () => {
    let seed = 7;
    const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648), int = (a, b) => a + Math.floor(random() * (b - a + 1)), one = (list) => list[int(0, list.length - 1)];
    let { film, v, t1, t2, s1 } = made();
    for (let i = 0; i < 1000; i++) {
        const clips = film.tracks.flatMap((t) => t.clips), id = clips.length ? one(clips).id : null, all = random() < 0.3;
        const edits = {
            place: () => place(film, one([t1, t2, s1]), { media: v, from: random() * 11, len: int(1, 90), speed: one([1, 1, 2, 0.5, 1.3]) }, { at: int(0, 400), mode: one(['insert', 'overwrite']), all })[0],
            split: () => split(film, int(0, 400)), trim: () => trim(film, id, one(['head', 'tail']), int(-60, 60)),
            ripple: () => rippleTrim(film, id, one(['head', 'tail']), int(-60, 60), { all }), roll: () => roll(film, id, int(-60, 60)),
            slip: () => slip(film, id, int(-90, 90)), slide: () => slide(film, id, int(-60, 60)),
            move: () => move(film, [id, one(clips).id].filter((x, k, l) => l.indexOf(x) === k), { by: int(-90, 90), tracks: int(-1, 1), mode: one(['insert', 'overwrite']) }),
            retime: () => retime(film, id, one([1, -1, 0.7, 3, { keys: [{ t: 0, v: 1, e: 'inOut' }, { t: 20, v: 2 }] }]), { all, keep: one(['source', 'length']) }),
            enter: () => setEnter(film, id, { len: int(1, 40), align: one(['center', 'start', 'end']) }), leave: () => setLeave(film, id, { len: int(1, 40) }),
            extract: () => extract(film, id, { all }), lift: () => lift(film, id), cutOut: () => cutOut(film, int(0, 200), int(200, 230)), gap: () => closeGap(film, one([t1, t2, s1]), int(0, 400), { all }),
        };
        const name = clips.length < 3 ? 'place' : one(Object.keys(edits)), before = toText(film);
        const next = edits[name](), wrong = validate(next);
        if (wrong.length) throw new Error(`edit ${i}, ${name}: ${wrong[0].clip} ${wrong[0].message}\nbefore: ${before}`);
        if (toText(film) !== before) throw new Error(`edit ${i}, ${name}, changed the film it was given`);
        film = next;
    }
});

test('captions: read, written, broken into lines, made of words', () => {
    const srt = '1\r\n00:00:01,000 --> 00:00:02,500\r\n<i>Hello</i>\r\nthere\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\nA & B\r\n';
    const list = parseCaptions(srt);
    eq(list, [{ from: 1, to: 2.5, text: 'Hello\nthere' }, { from: 3, to: 4, text: 'A & B' }]);
    const [film, id] = addCaptions(newFilm({ fps: 24 }), list);
    eq(parseCaptions(formatCaptions(film, id, 'srt')), list);
    eq(parseCaptions(formatCaptions(film, id, 'vtt')), list);
    whole(film);
    const lines = breakLines('the quick brown fox jumps over the lazy dog and runs away', 42).split('\n');
    eq(lines.length, 2);
    check(Math.abs(lines[0].length - lines[1].length) < 8, `about as long: ${lines}`);
    const said = 'One two three. Four five six seven'.split(' ').map((text, i) => ({ text, from: i * 0.3 + (i > 4 ? 2 : 0), to: i * 0.3 + 0.25 + (i > 4 ? 2 : 0) }));
    const caps = captionsFromWords(said);
    eq(caps.map((c) => c.text), ['One two three. Four five', 'six seven']);
    check(caps[0].to >= caps[0].from + 0.8, 'there long enough to read');
});

test('captions are parted at a clause, and never inside a number', () => {
    const timed = (text) => text.split(' ').map((w, i) => ({ text: w, from: i * 0.33, to: i * 0.33 + 0.28 }));
    const texts = [
        'Her name goes into a hash function, and out comes a number: two hundred and sixty-two.',
        'And the shorter the wave, the more it scatters: blue nearly six times as much as red.',
        'Relativity makes their clocks run fast by thirty-eight millionths of a second a day, and in a single day that would put you eleven kilometres away from where you are, which is no use to anybody who is lost.',
    ];
    for (const text of texts) {
        const caps = captionsFromWords(timed(text)), all = caps.map((c) => c.text);
        eq(all.join(' ').replace(/\n/g, ' '), text, 'nothing is lost');
        for (const c of all) {
            const lines = c.split('\n');
            check(lines.length <= 2 && lines.every((l) => l.length <= 42), `can be read: ${JSON.stringify(c)}`);
            check(c.length >= 18, `not a word or two alone: ${JSON.stringify(all)}`);
            for (const l of lines) check(!/\b(two|hundred|the|a|as|of)$/.test(l), `parted where it hurts: ${JSON.stringify(all)}`);
        }
    }
});

test('J and L cuts: the sound changes before the picture, or after', () => {
    const { film, t1, a, b } = made(), at = (f, id) => [soundOf(f, id).at, endOf(soundOf(f, id))];
    // Only the pictures' own sounds: the one laid under them is out of step with both.
    const [late, by] = splitCut(film, b, 12);
    eq(by, 12);
    eq([at(late, a), at(late, b)], [[0, 62], [62, 100]]);
    eq(spans(late, t1), spans(film, t1), 'the pictures are as they were');
    near(soundOf(late, b).from, 4 + 12 / 25, 1e-9, 'and in step');
    whole(late);
    const [early, back] = splitCut(late, b, -8);
    eq([back, at(early, a), at(early, b)], [-8, [0, 42], [42, 100]], 'from the picture\'s cut again, not from the last one');
    eq(early.tracks.length, late.tracks.length);
    whole(early);
    const [far, most] = splitCut(film, b, -500);
    eq(most, -49, 'a frame is left of what goes');
    whole(far);
    // With nothing to be heard of the first, the second one's sound comes before it all the same.
    const [alone, n] = splitCut(setClip(film, a, { gain: null }), b, -8);
    eq([n, at(alone, b)], [-8, [42, 100]]);
    throws(() => splitCut(film, a, 5), /joins|ends where/);
});

test('a script: lines, cues, pauses', () => {
    eq(parseScript('Every pin is [cut]cut\n in two.\n\n (0.8) A [key]key.[end]'), [{ text: 'Every pin is cut in two.', cues: { cut: 3 } }, { text: 'A key.', cues: { key: 1, end: 2 }, pause: 0.8 }]);
    eq(parseScript(['One.', { text: 'Two.', pause: 2 }]).map((l) => l.pause), [undefined, 2]);
    throws(() => parseScript('A [x]b.\n\nC [x]d.'), /twice/);
    throws(() => parseScript('A.\n\n[x]'), /no words/);
});

test('words timed by guessing: in order, over the speech and not its pauses', () => {
    const rate = 8000, sound = new Float32Array(rate * 3);
    for (let i = 0; i < sound.length; i++) { const t = i / rate; if ((t > 0.5 && t < 1.2) || (t > 2 && t < 2.7)) sound[i] = 0.3 * Math.sin(t * 2000); }
    const spans1 = voiced(sound, rate);
    eq(spans1.length, 2);
    near(spans1[0].from, 0.5, 0.011);
    near(spans1[1].to, 2.7, 0.011);
    const w = guessWords('Four five, four five.', { samples: sound, sampleRate: rate });
    eq(w.map((x) => x.text), ['Four', 'five,', 'four', 'five.']);
    near(w[0].start, 0.5, 0.02);
    near(w[1].end, 1.2, 0.02, 'the pause belongs to no word');
    near(w[2].start, 2, 0.02);
    for (let i = 1; i < 4; i++) check(w[i].start >= w[i - 1].end - 1e-9, `word ${i} after the one before`);
    const silent = silentVoice().speak('A pause, and then the rest.');
    check(silent.samples.length / silent.sampleRate > 1 && silent.samples.length / silent.sampleRate < 4, 'as long as saying it');
    check(silent.words[2].start - silent.words[1].end > silent.words[1].start - silent.words[0].end, 'longer at a comma');
});

test('a narration is laid: gaps, held cues, pictures and captions by its words', () => {
    // Six words of 0.4 s in each line, a tenth apart.
    const spoken = (line, i) => takeOf(line, { path: `line${i}.wav`, duration: 3, words: line.text.split(' ').map((text, k) => ({ text, from: k * 0.5, to: k * 0.5 + 0.4 })) });
    const takes = parseScript('One two [b]three four five six.\n\n(1) One two three [d]four five six.\n\nOne two [e]three four five six.').map(spoken);
    const { film, s1, t2, v } = made(), clear = lift(film, film.tracks[2].clips.map((c) => c.id));
    let [f, said] = layNarration(clear, s1, takes, { at: 10, gap: 0.4 });
    eq(spans(f, s1), [[10, 85], [110, 185], [195, 270]]);
    eq([said.cues, said.end, said.late], [{ b: 35, d: 148, e: 220 }, 270, []]);
    near(said.words[8].from, 110 / 25 + 1, 1e-9);
    [f, said] = layNarration(clear, s1, takes, { at: 10, holds: { d: 200, e: 210 } });
    eq([said.cues.d, said.cues.e > 210, said.late], [200, true, [{ cue: 'e', by: said.cues.e - 210 }]], 'one waits, the next cannot come sooner');
    let ids, track;
    [f, ids] = layToCues(f, t2, [{ media: v }, { media: v, cue: 'b', lead: 5 }, { kind: 'colour', colour: '#123', cue: 'd' }], said);
    eq(spans(f, t2), [[0, said.cues.b - 5], [said.cues.b - 5, 200], [200, said.end]]);
    eq(ids.length, 3);
    throws(() => layToCues(f, t2, [{ media: v, cue: 'z' }], said), /no cue z/);
    [f, track] = captionNarration(f, said, { name: 'English' });
    const caps = f.tracks.find((t) => t.id === track).clips;
    eq(caps.map((c) => c.text), Array(3).fill(0).map(() => 'One two three four five six.'));
    eq(caps[1].at, said.cues.d - 38, 'each from its first word');
    eq(duckUnder(f, s1, track).tracks.find((t) => t.id === s1).duck.under, [track]);
    whole(f);
});

test('appending', () => {
    const { film, v, t2 } = made(), [next, ids] = append(film, t2, { media: v, len: 10 }, { kind: 'colour', colour: '#123', len: 5 });
    eq(spans(next, t2), [[0, 10], [10, 15]]);
    eq(ids.length, 2);
});

done('lib/film data');
