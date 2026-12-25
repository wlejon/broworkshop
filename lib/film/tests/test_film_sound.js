// A film's sound: mixing, crossfades, ducking, loudness, beats. Nothing is played.
import { check, done, eq, near, test, waitFor } from '/lib/kit/test.js';
import { RATE, addMedia, addTrack, dbOf, duckUnder, duckingOf, findBeats, findOnsets, limit, measureLoudness, mixFilm, newFilm, place, prepareTake, retime, sampleAt, setClip, setEnter, setTrack, split } from '/lib/film/index.js';

/** A stand-in for Pool that has sounds made here. */
const pool = { sounds: {}, sound(m) { return this.sounds[m.path] || null; } };
function sound(path, seconds, fn, sampleRate = RATE, channels = 1) {
    const n = Math.round(seconds * sampleRate), samples = new Float32Array(n * channels);
    for (let i = 0; i < n; i++) for (let c = 0; c < channels; c++) samples[i * channels + c] = fn(i / sampleRate, c);
    pool.sounds[path] = { sampleRate, channels, duration: seconds, samples };
    return { kind: 'sound', path, duration: seconds };
}
const tone = (hz, a = 0.25) => (t) => a * Math.sin(2 * Math.PI * hz * t);
const rms = (x, from = 0, to = x.length) => { let s = 0; for (let i = from; i < to; i++) s += x[i] * x[i]; return Math.sqrt(s / (to - from)); };
const at = (s) => Math.round(s * RATE);

function finish(promise) {
    let out = null, wrong = null;
    promise.then((v) => { out = { v }; }, (e) => { wrong = e; });
    waitFor(() => out || wrong, 'the mix', 60000);
    if (wrong) throw wrong;
    return out.v;
}
const RAW = { master: false };

/** A film of 25 a second with one sound clip on one track: [film, clip, track]. */
function one(media, clip = {}) {
    let film = newFilm({ fps: 25 }), m, t, c;
    [film, m] = addMedia(film, media);
    [film, t] = addTrack(film, 'sound');
    [film, c] = place(film, t, { media: m, ...clip });
    return [film, c, t, m];
}

test('a sound at its own speed is the same samples', () => {
    const [film] = one(sound('a', 2, tone(440)), { from: 0.5, len: 25 }), mix = finish(mixFilm(film, pool, RAW)), src = pool.sounds.a.samples;
    eq(mix.length, RATE);
    let worst = 0;
    for (let i = 200; i < RATE - 200; i++) worst = Math.max(worst, Math.abs(mix.channels[0][i] - src[i + RATE / 2]));
    near(worst, 0, 1e-6);
    check(Math.abs(mix.channels[0][0]) < 0.02, 'a cut into the middle of a sound does not click');
});

test('a cut in a clip is not heard', () => {
    let [film] = one(sound('b', 4, tone(330)), { len: 80 });
    const whole = finish(mixFilm(film, pool, RAW)), cut = finish(mixFilm(split(split(film, 31), 57), pool, RAW));
    let worst = 0;
    for (let i = 0; i < whole.length; i++) worst = Math.max(worst, Math.abs(whole.channels[0][i] - cut.channels[0][i]));
    near(worst, 0, 1e-5);
});

test('other rates and speeds keep the pitch they should', () => {
    const cross = (x, from, to) => { let n = 0; for (let i = from + 1; i < to; i++) if (x[i - 1] < 0 && x[i] >= 0) n++; return n; };
    const [film, id] = one(sound('c', 4, tone(500), 44100), {});
    near(cross(finish(mixFilm(film, pool, RAW)).channels[0], at(1), at(2)), 500, 1);
    near(cross(finish(mixFilm(retime(film, id, 2), pool, RAW)).channels[0], at(0.5), at(1.5)), 1000, 1);
    near(cross(finish(mixFilm(retime(film, id, -1), pool, RAW)).channels[0], at(1), at(2)), 500, 1);
    // Twice as fast, 15 kHz would come back as 18: it has to be gone.
    const [high, h] = one(sound('d', 2, tone(15000)), {});
    check(rms(finish(mixFilm(retime(high, h, 2), pool, RAW)).channels[0], at(0.2), at(0.8)) < 0.005, 'nothing folds back');
    near(sampleAt(new Float32Array([0, 1, 2, 3]), 1, 0, 2, 1), 2, 1e-9);
});

test('a crossfade of two unlike sounds stays as loud', () => {
    let [film, a, t, m] = one(sound('e', 6, (() => { let s = 1; return () => { s = (s * 16807) % 2147483647; return 0.4 * (s / 1073741823.5 - 1); }; })()), { from: 0, len: 50 }), b;
    [film, b] = place(film, t, { media: m, from: 3, len: 50 }, { at: 50 });
    film = setEnter(film, b, { len: 25 });
    const x = finish(mixFilm(film, pool, RAW)).channels[0], full = rms(x, at(0.5), at(1.5));
    for (let s = 1.55; s < 2.45; s += 0.1) near(dbOf(rms(x, at(s), at(s + 0.1)) / full), 0, 0.7, `at ${s.toFixed(2)} s`);
});

test('pan, gain and fades', () => {
    let [film, c] = one(sound('f', 4, () => 0.5), { len: 100, gain: -6, fadeIn: 25, fadeOut: 25 });
    film = setClip(film, c, { pan: 1 });
    const { channels: [l, r] } = finish(mixFilm(film, pool, RAW));
    near(rms(l), 0, 1e-6);
    near(r[at(2)], 0.5 * 10 ** (-6 / 20), 1e-4);
    near(r[at(0.5)] / r[at(2)], Math.SQRT1_2, 0.01);
    check(Math.abs(r[at(3.999)]) < 0.002, 'faded out');
});

test('loudness: a tone of 997 Hz at -23 dBFS on both sides is -23 LUFS', () => {
    const n = RATE * 5, x = new Float32Array(n), a = 10 ** (-23 / 20);
    for (let i = 0; i < n; i++) x[i] = a * Math.sin(2 * Math.PI * 997 * i / RATE);
    near(measureLoudness([x, x], RATE).integrated, -23, 0.1);
    // Silence is not counted.
    const y = new Float32Array(n * 2);
    y.set(x);
    near(measureLoudness([y, y], RATE).integrated, -23, 0.2);
    eq(measureLoudness([new Float32Array(RATE), new Float32Array(RATE)], RATE).integrated, -Infinity);
});

test('the film comes to its target, under its peak', () => {
    const [film] = one(sound('g', 8, tone(997, 0.02)), {});
    for (const target of [-23, -14]) near(finish(mixFilm({ ...film, loudness: { target, peak: -1 } }, pool)).measured.integrated, target, 0.1);
    const [loud] = one(sound('h', 8, (t) => (t % 1 < 0.02 ? 0.9 : 0.02) * Math.sin(2 * Math.PI * 300 * t)), {});
    const mix = finish(mixFilm({ ...loud, loudness: { target: -14, peak: -3 } }, pool));
    check(mix.measured.peak <= 10 ** (-3 / 20) + 1e-6, `peak ${mix.measured.peak}`);
    check(mix.turnedDown > 1 && mix.over.length > 3, 'and says what it had to take off');
});

test('the limiter never lets one over', () => {
    let s = 3;
    const x = new Float32Array(RATE);
    for (let i = 0; i < x.length; i++) { s = (s * 16807) % 2147483647; x[i] = (s / 1073741823.5 - 1) * (i % 9000 < 40 ? 4 : 0.4); }
    const quiet = x.slice(5000, 6000);
    limit([x], RATE, 0.5);
    check(x.every((v) => Math.abs(v) <= 0.5), 'all under');
    check(rms(x, 5000, 6000) > rms(quiet) * 0.5, 'and what was quiet still there');
});

test('music gives way to a voice, in time', () => {
    let [film, , voice] = one(sound('voice', 2, tone(200, 0.3)), {}), m, music;
    film = { ...film, tracks: film.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => ({ ...c, at: 100 })) })) };
    [film, m] = addMedia(film, sound('music', 10, tone(3000, 0.1)));
    [film, music] = addTrack(film, 'sound');
    [film] = place(film, music, { media: m });
    film = setTrack(film, music, { duck: { under: [voice], by: 12, attack: 0.2, release: 0.5 } });
    const only = setTrack(film, voice, { gain: -200 });
    const x = finish(mixFilm(film, pool, RAW)).channels[0];
    // The voice taken off again leaves the music.
    const v = pool.sounds.voice.samples, rest = x.slice(at(4.5), at(5.5)).map((y, i) => y - v[at(0.5) + i]);
    near(dbOf(rest.reduce((a, b) => Math.max(a, Math.abs(b)), 0) / 0.1), -12, 0.2, 'down under it');
    near(dbOf(rms(x, at(2), at(3)) * Math.SQRT2 / 0.1), 0, 0.1, 'up before it');
    near(dbOf(rms(x, at(8), at(9)) * Math.SQRT2 / 0.1), 0, 0.1, 'and after');
    near(dbOf(rms(finish(mixFilm(only, pool, RAW)).channels[0], at(4.5), at(5.5)) * Math.SQRT2 / 0.1), 0, 0.1, 'a silent voice moves nothing');
});

test('a line is made ready: quiet cut off, brought to a loudness, its words along with it', () => {
    const said = new Float32Array(RATE * 3);
    for (let i = RATE; i < RATE * 2; i++) said[i] = 0.02 * Math.sin(i * 0.05);
    const take = prepareTake('Hello there.', { samples: said, sampleRate: RATE, words: [{ text: 'Hello', start: 1, end: 1.4 }, { text: 'there.', start: 1.5, end: 2 }] });
    near(take.duration, 1.18, 0.03);
    near(take.words[0].from, 0.04, 0.011);
    near(take.words[1].to, 1.04, 0.011);
    near(measureLoudness([take.samples, take.samples], RATE).integrated, -20, 0.5);
    check(take.samples[0] === 0 || Math.abs(take.samples[0]) < 0.01, 'it begins without a click');
});

test('music stays down in the pauses between lines', () => {
    const voice = new Float32Array(RATE * 4), loud = (s) => (s > 1 && s < 1.5) || (s > 2.2 && s < 2.7);
    for (let i = 0; i < voice.length; i++) if (loud(i / RATE)) voice[i] = 0.2;
    const [film, , t] = one(sound('j', 1, tone(440)), {}), g = duckingOf([voice, voice], voice.length, duckUnder(film, t, 'x').tracks[0].duck);
    near(g[185], -11, 0.01, 'between the two');
    near(g[60], 0, 0.01, 'before them');
    near(g[100], -11, 0.01, 'down by the first word');
});

test('muted and solo tracks', () => {
    const [film, , t] = one(sound('i', 1, tone(440)), {});
    near(rms(finish(mixFilm(setTrack(film, t, { muted: true }), pool, RAW)).channels[0]), 0, 1e-9);
    const [two, other] = addTrack(film, 'sound', { solo: true });
    check(other && rms(finish(mixFilm(two, pool, RAW)).channels[0]) === 0, 'only the solo one is heard');
});

test('a recording that was too loud is known by its flat tops', () => {
    const [film, , , m] = one(sound('hot', 2, (t) => Math.max(-1, Math.min(1, 3 * Math.sin(2 * Math.PI * 10 * t)))), {}), [well, , , n] = one(sound('well', 2, tone(10, 0.9)), {});
    near(finish(mixFilm(film, pool, RAW)).flat[m], 40, 1);
    eq(finish(mixFilm(well, pool, RAW)).flat[n], 0);
});

test('a mix that is given up stops in the midst of a clip', () => {
    const [film] = one(sound('long', 60, tone(440)), {}), signal = { aborted: false, reason: new Error('enough') };
    let wrong = null, whole = false;
    mixFilm(film, pool, { signal }).then(() => { whole = true; }, (e) => { wrong = e; });
    signal.aborted = true;
    waitFor(() => wrong || whole, 'the end', 60000);
    eq(wrong && wrong.message, 'enough');
});

test('beats of a drum at 100 a minute', () => {
    let s = 5;
    const noise = () => { s = (s * 16807) % 2147483647; return s / 1073741823.5 - 1; };
    const drum = sound('drum', 16, (t) => { const u = (t - 0.3) % 0.6; return t < 0.3 ? 0 : Math.exp(-u * 30) * (0.5 * noise() + 0.4 * Math.sin(2 * Math.PI * 90 * u)); });
    const { tempo, beats } = findBeats(pool.sounds[drum.path]);
    near(tempo, 100, 1);
    check(beats.length >= 23, `${beats.length} beats`);
    const off = beats.slice(1, -1).map((b) => Math.abs(((b - 0.3 + 0.3) % 0.6) - 0.3));
    check(Math.max(...off) < 0.03, `within 30 ms: ${Math.max(...off)}`);
    near(findOnsets(pool.sounds[drum.path]).length, 27, 1);
    eq(findBeats({ sampleRate: RATE, channels: 1, samples: new Float32Array(RATE * 5) }).beats, []);
});

done('lib/film sound');
