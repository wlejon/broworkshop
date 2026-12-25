// The app on files made here: rendering and reading back to the frame, adding, cutting by
// keys and by mouse, properties, undo, saving. Nothing is played aloud.
import { check, done, eq, frames, near, press, setValue, shot, test, text, waitFor } from '/lib/kit/test.js';
import { Mixer, Pool, addMedia, addTrack, contactSheet, endOf, findClip, findCuts, mixFilm, newFilm, place, probeMedia, register, renderFilm, savePicture, split, validate } from '/lib/film/index.js';
import { app, started } from '/app/main.js';

const fs = require('fs'), path = require('path');
const root = path.join(require('os').tmpdir(), 'bro-film-test-' + Date.now()), CTRL = 0x40, SHIFT = 1;
fs.mkdirSync(root, { recursive: true });
const settle = (promise, what) => { let state = 0, error = null, value; promise.then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitFor(() => state, what, 120000); if (error) throw error; return value; };

/** 16-bit WAV of one channel, with a click each second over a quiet tone. */
function wav(file, seconds, rate = 48000) {
    const n = seconds * rate, b = new DataView(new ArrayBuffer(44 + n * 2)), word = (at, s) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
    word(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); word(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
    b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); word(36, 'data'); b.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, 32767 * ((i % rate) < 240 && i >= rate ? 0.8 * Math.sin(i * 0.4) : 0.02 * Math.sin(i * 0.05)), true);
    fs.writeFileSync(file, new Uint8Array(b.buffer));
    return file;
}

// The number of the frame as eight blocks, black or white; the ground changes at 1.2 s.
register('counter', {
    draw(ctx, { t, width, height }) {
        const n = Math.round(t * 25);
        ctx.fillStyle = t < 1.19 ? '#204060' : '#a08040';
        ctx.fillRect(0, 0, width, height);
        for (let i = 0; i < 8; i++) { ctx.fillStyle = (n >> i) & 1 ? '#fff' : '#000'; ctx.fillRect(i * width / 8, height * 7 / 8, width / 8, height / 8); }
    },
});
function numberIn({ data, width, height }) {
    let n = 0;
    for (let i = 0; i < 8; i++) if (data[(Math.floor(height * 0.94) * width + Math.floor((i + 0.5) * width / 8)) * 4] > 128) n |= 1 << i;
    return n;
}

const sound = wav(path.join(root, 'click.wav'), 3), video = path.join(root, 'counter.webm');

test('a render has every frame at its time, and the sound where it was', () => {
    let film = newFilm({ fps: 25, width: 320, height: 180, loudness: { target: null, peak: -1 } }), m, s, p, a;
    [film, m] = addMedia(film, { kind: 'canvas', name: 'counter', width: 320, height: 180 });
    [film, s] = addMedia(film, probeMedia(sound));
    [film, p] = addTrack(film, 'picture');
    [film, a] = addTrack(film, 'sound');
    [film] = place(film, p, { media: m, len: 75 });
    [film] = place(film, a, { media: s });
    const pool = new Pool(), r = settle(renderFilm(film, video, { pool, quality: 'realtime' }), 'the render');
    eq(r.frames, 75);
    check(!fs.existsSync(path.join(root, 'counter.part.webm')), 'nothing is left over');
    const v = bro.media.openVideo(video), seen = [];
    for (let i = 0; i < 75; i++) seen.push(numberIn(v.frameAt((i + 0.5) / 25)));
    eq(seen, Array.from({ length: 75 }, (_, i) => i), 'the frames');
    near(v.duration, 3, 0.05);
    const d = bro.media.decodeAudio(video), first = d.samples.findIndex((x) => Math.abs(x) > 0.3);
    near(first / d.channels / d.sampleRate, 1, 0.004, 'the first click');
    const cuts = settle(findCuts(v), 'the cuts');
    check(cuts.some((c) => Math.abs(c.time - 1.2) < 0.021), `a cut at 1.2 s: ${JSON.stringify(cuts)}`);
    pool.dispose();
});

test('a clip in a film shows the frames it says', () => {
    let film = newFilm({ fps: 25, width: 320, height: 180 }), m, t;
    [film, m] = addMedia(film, probeMedia(video));
    [film, t] = addTrack(film, 'picture');
    [film] = place(film, t, { media: m, from: 0.4, len: 20 });
    [film] = place(film, t, { media: m, from: 2, len: 20, speed: -1 });
    const pool = new Pool(), out = path.join(root, 'cut.webm');
    settle(renderFilm(film, out, { pool, quality: 'realtime' }), 'the render');
    const v = bro.media.openVideo(out), at = (i) => numberIn(v.frameAt((i + 0.5) / 25));
    eq([at(0), at(7), at(19)], [10, 17, 29]);
    near(at(20), 50, 1);
    near(at(39), 31, 1, 'backwards');
    pool.dispose();
});

test('a mix made by the worker is the same, and the last asked for wins', () => {
    let film = newFilm({ fps: 25 }), s, t;
    [film, s] = addMedia(film, probeMedia(sound));
    [film, t] = addTrack(film, 'sound');
    [film] = place(film, t, { media: s });
    const mixer = new Mixer(), first = mixer.mix(film), second = mixer.mix({ ...film, loudness: { target: -20, peak: -1 } }), here = settle(mixFilm({ ...film, loudness: { target: -20, peak: -1 } }, new Pool()), 'the mix here');
    eq(settle(first, 'the first'), null, 'given up');
    const there = settle(second, 'the second');
    check(!mixer.busy, 'and at rest');
    eq(there.length, here.length);
    check(here.channels.every((c, k) => c.every((v, i) => v === there.channels[k][i])), 'sample for sample');
    eq(there.measured, here.measured);
    const none = settle(mixer.mix({ ...film, media: { [s]: { kind: 'sound', path: path.join(root, 'none.wav'), duration: 3 } } }), 'one without its file');
    check(none.channels[0].every((x) => x === 0), 'silent');
    mixer.dispose();
});

const saved = app.prefs.snapshot(), recent = app.recent.prefs.snapshot(), clips = (kind) => app.film.tracks.filter((t) => t.kind === kind).flatMap((t) => t.clips);
const spot = (id, u = 0.5) => { const b = app.timeline.boxOf(id); return [b.left + b.width * u, b.top + b.height / 2]; };
function drag([x0, y0], [x1, y1]) {
    mouseMove(x0, y0);
    mouseDown(x0, y0);
    for (let i = 1; i <= 4; i++) { mouseMove(x0 + (x1 - x0) * i / 4, y0 + (y1 - y0) * i / 4); flush(); }
    mouseUp(x1, y1);
    frames(1);
}

settle(started, 'the start');
app.player.sound = false;
settle(app.newFilm(), 'a new film');

try {
    test('files are added, the first video saying what the film is like', () => {
        settle(app.add([video, sound]), 'the files');
        eq([app.film.width, app.film.height, app.film.fps], [320, 180, 25]);
        eq([clips('picture').length, clips('sound').length], [1, 1]);
        check(document.getElementById('welcome').hidden, 'the welcome is gone');
        waitFor(() => app.mix, 'the sound', 30000);
        waitFor(() => app.looks.get('strip|' + video) && app.looks.get('wave|' + sound), 'the thumbnails and the waveform', 30000);
        frames(3);
        shot('added');
    });

    test('keys: step, cut, delete, undo', () => {
        app.select([]);
        document.getElementById('timeline').focus();
        app.seek(20);
        press('ArrowRight');
        eq(app.player.frame, 21);
        eq(text('#tr-time'), '00:00:21');
        press('s');
        eq(clips('picture').map((c) => c.len), [21, clips('picture')[1].len]);
        const second = clips('picture')[1].id;
        app.select([second]);
        press('Delete');
        eq(clips('picture').length, 1);
        press('z', CTRL);
        press('z', CTRL);
        eq(clips('picture').length, 1, 'whole again');
        press('z', CTRL | SHIFT);
        eq(clips('picture').length, 2, 'and cut again');
    });

    test('the mouse: rolling a cut, moving, trimming', () => {
        const [a, b] = clips('picture').map((c) => c.id), zoom = app.timeline.zoom, was = findClip(app.film, b).clip.at;
        app.select([]);
        app.prefs.data.snap = false;
        const [, y] = spot(b), x = app.timeline.boxOf(b).left;
        drag([x, y], [x - 5 * zoom, y]);
        eq(findClip(app.film, b).clip.at, was - 5, 'the cut rolled');
        eq(endOf(findClip(app.film, a).clip), was - 5);
        const past = app.past.length, tail = app.timeline.boxOf(b), end = endOf(findClip(app.film, b).clip);
        drag([tail.left + tail.width - 3, y], [tail.left + tail.width - 3 - 10 * zoom, y]);
        eq(endOf(findClip(app.film, b).clip), end - 10, 'the end trimmed');
        eq(app.past.length, past + 1, 'a drag is one step');
        drag(spot(b), [spot(b)[0] + 30 * zoom, y]);
        eq(findClip(app.film, b).clip.at, was + 25, 'moved');
        eq(validate(app.film), []);
    });

    test('the picture is what the timeline says', () => {
        const id = clips('picture')[0].id;
        app.select([]);
        app.seek(12);
        const c = document.getElementById('picture');
        eq(numberIn(c.getContext('2d').getImageData(0, 0, c.width, c.height)), 12);
        app.select([id]);
        const s = app.viewer.subject(), at = document.getElementById('handles').getBoundingClientRect();
        drag([at.left + s.x, at.top + s.y], [at.left + s.x + app.viewer.at.w / 4, at.top + s.y]);
        near(findClip(app.film, id).clip.x, 0.25, 0.01, 'dragged across');
        press('z', CTRL);
        eq(findClip(app.film, id).clip.x, undefined);
    });

    test('properties beside the clip', () => {
        app.select([clips('picture')[0].id]);
        frames(1);
        const el = document.getElementById('inspector'), field = () => el.querySelector('input[aria-label="Opacity"]');
        check(!el.hidden && field(), 'they are there');
        const f = field();
        f.focus();
        f.value = '50';
        f.dispatchEvent(new Event('change', { bubbles: true }));
        eq(clips('picture')[0].opacity, 0.5);
        shot('properties');
        f.blur();
        app.undo();
    });

    test('cropping by hand, curves for each colour, a colour table', () => {
        const id = clips('picture')[0].id, was = app.past.length, clip = () => findClip(app.film, id).clip, el = document.getElementById('inspector');
        app.seek(12);
        app.select([id]);
        const s = app.viewer.subject(), at = document.getElementById('handles').getBoundingClientRect(), x = at.left + s.x - s.w / 2, y = at.top + s.y;
        drag([x, y], [x + s.w / 4, y]);
        near(clip().crop[0], 0.25, 0.01, 'the left edge');
        eq(clip().crop.slice(1), [0, 0, 0]);
        const after = app.viewer.subject();
        near(after.x + after.w / 2, s.x + s.w / 2, 1.5, 'the right edge stays');
        near(after.h, s.h, 1.5, 'and it is no larger');
        shot('crop');

        const tab = (name) => { [...el.querySelectorAll('nav button')].find((b) => b.textContent === name).click(); frames(1); };
        tab('Colour');
        el.querySelector('[aria-label="Curve: Red"]').click();
        frames(1);
        const pad = el.querySelector('canvas[aria-label="Curve"]');
        pad.scrollIntoView({ block: 'nearest' });
        flush();
        const p = pad.getBoundingClientRect();
        drag([p.left + p.width / 2, p.top + p.height / 2], [p.left + p.width / 2, p.top + p.height / 4]);
        eq(Object.keys(clip().grade.curves), ['r']);
        near(clip().grade.curves.r[1][1], 0.75, 0.02, 'red is raised');

        const cube = path.join(root, 'swap.cube'), rows = [];
        for (let b = 0; b < 2; b++) for (let g = 0; g < 2; g++) for (let r = 0; r < 2; r++) rows.push(`${b} ${g} ${r}`);
        fs.writeFileSync(cube, `LUT_3D_SIZE 2\n${rows.join('\n')}\n`);
        app.inspector.useTable(sound);
        eq(clip().grade.lut, undefined, 'a sound is no table');
        app.inspector.useTable(cube);
        eq(clip().grade.lut.path, cube);
        frames(1);
        const amount = el.querySelector('input[aria-label="Amount"]');
        amount.value = '50';
        amount.dispatchEvent(new Event('change', { bubbles: true }));
        eq(clip().grade.lut, { path: cube, amount: 0.5 });
        shot('colour');

        const file = path.join(root, 'graded.film'), before = app.film.tracks, old = app.file;
        app.file = file;
        settle(app.save(), 'saving');
        eq(JSON.parse(fs.readFileSync(file, 'utf8')).tracks.flatMap((t) => t.clips).find((c) => c.id === id).grade.lut.path, 'swap.cube', 'named from the film');
        eq(app.film.tracks, before, 'and here as it was');
        app.file = old;
        while (app.past.length > was) app.undo();
        eq([clip().crop, clip().grade], [undefined, undefined]);
    });

    test('a title, a transition, and the check', () => {
        app.select([]);
        app.seek(0);
        press('t');
        check(app.film.tracks.some((t) => t.clips.some((c) => c.kind === 'text')), 'a title');
        const title = () => app.film.tracks.flatMap((t) => t.clips).find((c) => c.kind === 'text'), shade = document.querySelector('select[aria-label="Shadow"]');
        check(title().style.shadow, 'it is read on a light picture'); eq(shade.value, 'soft'); setValue(shade, 'none'); check(!title().style.shadow, 'without its shadow'); app.undo();
        // Without it, which would stand over the gap that is to be found.
        app.undo();
        app.seek(8);
        press('s');
        press('d');
        check(clips('picture').some((c) => c.enter && c.enter.kind === 'dissolve'), 'a dissolve');
        settle(app.run('check'), 'the check');
        check(app.findings.some((x) => x.kind === 'gap'), 'the gap made by moving a clip is found');
        check(document.getElementById('findings'), 'and shown');
        frames(2);
        shot('check');
    });

    test('it plays, by the clock', () => {
        app.seek(0);
        press('Space');
        waitFor(() => app.player.frame > 5, 'some frames');
        check(!app.player.source, 'without the sound device');
        press('Space');
        const at = app.player.frame;
        frames(5);
        eq(app.player.frame, at, 'and stops');
    });

    test('saved with its files named from it, and opened again', () => {
        const file = path.join(root, 'mine.film'), before = app.film.tracks;
        app.file = file;
        check(settle(app.save(), 'saving'), 'saved');
        eq(Object.values(JSON.parse(fs.readFileSync(file, 'utf8')).media).map((m) => m.path).sort(), ['click.wav', 'counter.webm']);
        settle(app.newFilm(), 'a new one');
        settle(app.openFile(file), 'opening');
        eq(app.film.tracks, before);
        check(Object.values(app.film.media).every((m) => path.isAbsolute(m.path)), 'found from where the film is');
    });

    test('a file that is gone is said to be, and found again where it is now', () => {
        settle(app.newFilm(), 'a new film');
        const here = path.join(root, 'here.webm'), there = path.join(root, 'there.webm'), note = () => document.querySelector('#tr-note').textContent, button = document.querySelector('#tr-show');
        fs.copyFileSync(video, here);
        settle(app.add([here]), 'the video');
        fs.renameSync(here, there);
        app.pool.retry();
        app.take(app.film);
        waitFor(() => /here\.webm: the file is not there any more/.test(note()), 'it is told');
        eq([button.hidden, button.textContent], [false, 'Find it…']);
        fs.renameSync(there, here);
        window.dispatchEvent(new Event('focus'));
        waitFor(() => !note() && button.hidden, 'it is back by itself');
        eq(app.pool.lost(app.film), []);
        fs.renameSync(here, there);
        app.pool.retry();
        app.take(app.film);
        waitFor(() => !button.hidden, 'gone again');
        const ask = globalThis.showOpenFileDialogAsync;
        globalThis.showOpenFileDialogAsync = async () => [there];
        try { button.click(); waitFor(() => Object.values(app.film.media)[0].path === there, 'found'); } finally { globalThis.showOpenFileDialogAsync = ask; }
        waitFor(() => button.hidden, 'nothing is wrong');
        app.undo();
        app.undo();
    });

    test('a clip cut in two goes on with one reader', () => {
        settle(app.newFilm(), 'a new film');
        settle(app.add([video]), 'the video');
        app.seek(20);
        const opened = app.pool.readers.size;
        app.edit(split(app.film, 20));
        app.player.draw();
        eq(app.pool.readers.size, opened);
        app.undo();
        app.undo();
    });

    test('the size that was chosen first stays, and the films made last are listed', () => {
        settle(app.newFilm(), 'a new film');
        check([...document.querySelectorAll('#last button')].some((b) => /\.film$/.test(b.textContent)), 'the saved one');
        app.edit({ ...app.film, width: 1080, height: 1920 });
        settle(app.add([video]), 'the video');
        eq([app.film.width, app.film.height], [1080, 1920]);
        const gif = path.join(root, 'out.gif');
        settle(app.render(gif), 'the gif');
        const head = fs.readFileSync(gif);
        eq([head.readUInt16LE(6), head.readUInt16LE(8)], [270, 480], 'a gif is small');
        app.undo();
        app.undo();
        settle(app.openFile(app.recent.files[0]), 'the film');
    });

    test('rendered, and a contact sheet', () => {
        const out = path.join(root, 'out.webm');
        settle(app.render(out), 'the render');
        check(bro.media.openVideo(out).duration > 1, 'a file');
        const s = settle(contactSheet(app.film, app.pool, { count: 12, mix: settle(mixFilm(app.film, app.pool), 'the mix') }), 'the sheet'), file = savePicture(s.canvas, path.join(root, 'sheet.png'));
        eq(bro.image.decodeOriented(file).width, s.width);
    });
} finally {
    clearTimeout(app.keeping);
    app.prefs.restore(saved);
    app.recent.prefs.restore(recent);
    try { fs.rmSync(root, { recursive: true, force: true }); } catch (_) { /* a reader may still hold a file */ }
}

done('apps/film');
