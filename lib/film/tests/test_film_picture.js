// What is painted: layers, transitions, grading, titles, pages; the check and the sheet.
import { check, done, eq, near, test, throws, waitFor } from '/lib/kit/test.js';
import {
    GpuGrader, Pool, Stage, addCaptions, addMedia, addTrack, bake, brightness, checkFilm, contactSheet, cropClip, curve, filmLength, findClip, gradePixels, grader, histogram, isNeutral, newFilm, parseCube, place,
    register, setClip, setEnter, setLeave, findCuts, transitionsOf,
} from '/lib/film/index.js';

function finish(promise, what) {
    let out = null, wrong = null;
    promise.then((v) => { out = { v }; }, (e) => { wrong = e; });
    waitFor(() => out || wrong, what, 60000);
    if (wrong) throw wrong;
    return out.v;
}

// Its red is the time, in hundredths of a second.
register('clock', { draw(ctx, { t, width, height }) { ctx.fillStyle = `rgb(${Math.min(255, Math.round(t * 100))},0,0)`; ctx.fillRect(0, 0, width, height); } });
register('dark', { draw(ctx, { width, height }) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, width, height); } });

const pool = new Pool(), stage = new Stage(pool, { width: 160, height: 90 });
const colour = (c, len, more = {}) => ({ kind: 'colour', colour: c, len, ...more });
function pixel(film, frame, x = 80, y = 45) {
    stage.show(film, frame);
    const p = stage.pixels(), i = (y * 160 + x) * 4;
    return [p[i], p[i + 1], p[i + 2]];
}
const like = (a, b, by, what) => a.forEach((v, i) => near(v, b[i], by, `${what || 'colour'} [${a}] and [${b}]`));

/** Red for 20 frames, then green for 20, on one track. */
function two() {
    let film = newFilm({ fps: 25, width: 640, height: 360 }), t, a, b;
    [film, t] = addTrack(film, 'picture');
    [film, a] = place(film, t, colour('#ff0000', 20));
    [film, b] = place(film, t, colour('#00ff00', 20));
    return { film, t, a, b };
}

test('clips, one after another and one over another', () => {
    let { film } = two(), t2, c;
    eq([pixel(film, 19), pixel(film, 20)], [[255, 0, 0], [0, 255, 0]]);
    [film, t2] = addTrack(film, 'picture');
    [film, c] = place(film, t2, colour('#0000ff', 40, { width: 0.5, height: 0.5, x: 0.25, y: 0.25 }), { at: 0 });
    eq([pixel(film, 0, 30, 20), pixel(film, 0, 120, 70)], [[255, 0, 0], [0, 0, 255]]);
    like(pixel(setClip(film, c, { opacity: 0.5 }), 0, 120, 70), [128, 0, 128], 2);
    eq(pixel(setClip(film, c, { blend: 'add' }), 0, 120, 70), [255, 0, 255]);
    eq(pixel(setClip(film, c, { x: { keys: [{ t: 0, v: 0.25 }, { t: 20, v: -0.25 }] }, y: -0.25 }), 20, 30, 20), [0, 0, 255], 'keys move it');
});

test('transitions: what is seen half way', () => {
    const { film, b } = two(), with_ = (enter) => setEnter(film, b, { len: 9, ...enter });
    const f = with_({ kind: 'dissolve' }), [t] = transitionsOf(f.tracks[0]), mid = t.from + 4;
    like(pixel(f, mid), [128, 128, 0], 3, 'dissolve');
    eq(pixel(f, t.from - 1), [255, 0, 0]);
    eq(pixel(f, t.to), [0, 255, 0]);
    check(brightness((stage.show(with_({ kind: 'dip' }), mid), stage.pixels())).max < 5, 'a dip is black in the middle');
    for (const kind of ['wipe', 'push', 'slide']) {
        const g = with_({ kind }), l = pixel(g, mid, 20), r = pixel(g, mid, 140);
        check(l[0] + l[1] === 255 && r[0] + r[1] === 255 && l[0] !== r[0], `${kind}: one colour on each side, ${l} and ${r}`);
    }
    eq([pixel(with_({ kind: 'iris' }), mid, 80), pixel(with_({ kind: 'iris' }), mid, 2, 2)], [[0, 255, 0], [255, 0, 0]]);
    like(pixel(setLeave(film, b, { len: 9 }), 35), [0, 128, 0], 3, 'going to nothing');
});

test('time in a drawing: from, speed, and the same again', () => {
    let film = newFilm({ fps: 25, width: 160, height: 90 }), m, t, c;
    [film, m] = addMedia(film, { kind: 'canvas', name: 'clock', width: 160, height: 90 });
    [film, t] = addTrack(film, 'picture');
    [film, c] = place(film, t, { media: m, from: 0.5, speed: 2, len: 20 });
    eq(finish(pool.ready(film), 'the drawing'), []);
    eq(pixel(film, 0), [50, 0, 0]);
    eq(pixel(film, 10), [130, 0, 0]);
    eq(pixel(film, 0), [50, 0, 0]);
    check(c, 'placed');
});

test('what cannot be shown says so', () => {
    let film = newFilm({ fps: 25 }), m, t;
    [film, m] = addMedia(film, { kind: 'canvas', name: 'no such drawing' });
    [film, t] = addTrack(film, 'picture');
    [film] = place(film, t, { media: m, len: 10 });
    eq(finish(pool.ready(film), 'opening').map((w) => w.media), [m]);
    stage.show(film, 0);
    eq(stage.missing, [m]);
    check(finish(checkFilm(film, pool), 'the check').findings.some((f) => f.kind === 'missing' && f.severity === 'error'), 'the check says it too');
});

test('curves and grades', () => {
    const c = curve([[0, 0], [0.3, 0.2], [0.6, 0.9], [1, 1]]);
    let last = -1;
    for (let x = 0; x <= 1.0001; x += 0.01) { check(c(x) >= last - 1e-9 && c(x) <= 1 + 1e-9, `never back, at ${x}`); last = c(x); }
    check(isNeutral({ exposure: 0, contrast: 1, curves: { all: [[0, 0], [1, 1]] } }), 'nothing asked, nothing done');
    const same = grader({})([0.2, 0.5, 0.9]);
    [0.2, 0.5, 0.9].forEach((v, i) => near(same[i], v, 1e-9));
    const warm = grader({ temperature: 40 })([0.5, 0.5, 0.5]);
    check(warm[0] > warm[1] && warm[1] > warm[2], `warm is red over blue: ${warm}`);
    const grey = grader({ saturation: 0 })([1, 0, 0]);
    near(grey[0], 0.2126, 1e-6);
    near(grey[2], 0.2126, 1e-6);
});

test('brightness and its histogram, of known pixels', () => {
    const data = new Uint8ClampedArray(4000);
    for (let i = 0; i < data.length; i += 4) { data.fill(i < 2000 ? 0 : 200, i, i + 3); data[i + 3] = 255; }
    for (const step of [1, 2, 4]) {
        const { r, y } = histogram(data, step);
        eq([r[0], r[200]], [500 / step, 500 / step], `red, every ${step}`);
        eq([y[0], y[200]], [500 / step, 500 / step], `brightness, every ${step}`);
        eq([brightness(data, step).mean, brightness(data, step).min, brightness(data, step).max], [100, 0, 200]);
    }
});

test('a crop leaves the rest where it was', () => {
    // Four quarters of different colours, so that where the middle of the picture lies is seen.
    register('quarters', { draw(ctx, { width: w, height: h }) { ['#ff0000', '#00ff00', '#0000ff', '#ffffff'].forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect((i % 2) * w / 2, (i >> 1) * h / 2, w / 2, h / 2); }); } });
    let film = newFilm({ fps: 25, width: 640, height: 360 }), m, t, c;
    [film, m] = addMedia(film, { kind: 'canvas', name: 'quarters', width: 320, height: 180 });
    [film, t] = addTrack(film, 'picture');
    [film, c] = place(film, t, { media: m, len: 10 });
    finish(pool.ready(film), 'the drawing');
    const all = [[70, 35], [90, 35], [70, 55], [90, 55]], seen = (f) => all.map(([x, y]) => pixel(f, 0, x, y)), before = seen(film), cut = cropClip(film, c, 0, [0.25, 0, 0, 0.3]);
    eq(before, [[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 255]]);
    eq(seen(cut), before);
    eq([pixel(cut, 0, 35, 45), pixel(cut, 0, 90, 70)], [[0, 0, 0], [0, 0, 0]], 'and what is cut is gone');
    eq(pixel(cut, 0, 45, 35), [255, 0, 0], 'to where the edge now is');
    const back = findClip(cropClip(cut, c, 0, [0, 0, 0, 0]), c).clip;
    near(back.x, 0, 1e-4);
    near(back.y, 0, 1e-4);
    near(back.scale, 1, 1e-4);
});

test('a .cube table', () => {
    const rows = [];
    for (let b = 0; b < 2; b++) for (let g = 0; g < 2; g++) for (let r = 0; r < 2; r++) rows.push(`${b} ${g} ${r}`);
    const lut = parseCube(`TITLE "swap"\nLUT_3D_SIZE 2\n${rows.join('\n')}\n`), f = grader({ lut: { path: 'x', amount: 1 } }, () => lut);
    f([0.1, 0.5, 0.8]).forEach((v, i) => near(v, [0.8, 0.5, 0.1][i], 1e-6));
    throws(() => parseCube('LUT_3D_SIZE 2\n0 0 0'), /cube/);
});

test('the GPU grades as the arithmetic here does', () => {
    const table = bake({ exposure: 0.4, contrast: 1.2, saturation: 1.3, lift: [0.02, 0, 0.05] }), data = new Uint8ClampedArray(64 * 48 * 4);
    for (let i = 0; i < data.length; i += 4) { data[i] = i % 251; data[i + 1] = (i * 7) % 253; data[i + 2] = (i * 3) % 256; data[i + 3] = 255; }
    const here = gradePixels(data.slice(), table), gpu = GpuGrader.make();
    if (!gpu) { console.log('  (no GPU here)'); return; }
    const there = gpu.apply(data.slice(), 64, 48, table);
    let worst = 0;
    for (let i = 0; i < here.length; i++) worst = Math.max(worst, Math.abs(here[i] - there[i]));
    check(worst <= 1, `they are ${worst} apart`);
});

test('a grade on a clip and on the film', () => {
    let film = newFilm({ fps: 25, width: 160, height: 90 }), m, t, c;
    [film, m] = addMedia(film, { kind: 'canvas', name: 'clock', width: 160, height: 90 });
    [film, t] = addTrack(film, 'picture');
    [film, c] = place(film, t, { media: m, from: 1, len: 20 });
    finish(pool.ready(film), 'the drawing');
    like(pixel(setClip(film, c, { grade: { gain: [2, 1, 1] } }), 0), [200, 0, 0], 2);
    like(pixel({ ...film, grade: { gain: [2, 1, 1] } }, 0), [200, 0, 0], 2);
});

test('a title is there, comes in, and is the same size at any size', () => {
    let film = newFilm({ fps: 25, width: 1280, height: 720 }), t, c;
    [film, t] = addTrack(film, 'picture');
    [film, c] = place(film, t, { kind: 'text', text: 'Hello film', len: 50, style: { size: 0.2 } });
    const wide = (w) => {
        const s = new Stage(pool, { width: w });
        s.show(film, 25);
        const p = s.pixels();
        let lo = w, hi = 0;
        for (let i = 0; i < p.length; i += 4) if (p[i] > 128) { const x = (i / 4) % w; lo = Math.min(lo, x); hi = Math.max(hi, x); }
        return (hi - lo) / w;
    };
    check(wide(320) > 0.3, `it is seen: ${wide(320)}`);
    near(wide(320), wide(960), 0.02);
    film = setClip(film, c, { animate: { in: { kind: 'rise', by: 'word', time: 0.4 } } });
    const light = (f) => { stage.show(film, f); return brightness(stage.pixels(), 1).mean; };
    const [none, some, all] = [light(0), light(5), light(40)];
    check(none < 1 && some > none && all > some, `word after word: ${none}, ${some}, ${all}`);
});

test('a page is held at its time', () => {
    let film = newFilm({ fps: 25, width: 320, height: 180 }), m, t;
    [film, m] = addMedia(film, { kind: 'html', width: 320, height: 180, html: '<style>@keyframes go { from { left: 0 } to { left: 200px } } #b { position: absolute; left: 0; top: 40px; width: 100px; height: 100px; background: #00f; animation: go 2s linear forwards; }</style><div id="b"></div>' });
    [film, t] = addTrack(film, 'picture');
    [film] = place(film, t, { media: m, len: 75 });
    eq(finish(pool.ready(film), 'the page'), []);
    const s = new Stage(pool, { width: 320, height: 180 });
    const left = (f) => { s.show(film, f); const p = s.pixels(); for (let x = 0; x < 320; x++) if (p[(90 * 320 + x) * 4 + 2] > 128) return x; return -1; };
    near(left(25), 100, 1, 'at one second');
    near(left(0), 0, 1, 'back to the start');
    near(left(60), 200, 1, 'after its end');
    near(left(12), 48, 1, 'and back again');
    // Over what is below it: the page has no ground of its own.
    let under;
    [film, under] = addTrack(film, 'picture', {}, 0);
    [film] = place(film, under, colour('#ff0000', 75), { at: 0 });
    s.show(film, 0);
    const p = s.pixels(), at = (20 * 320 + 310) * 4;
    eq([p[at], p[at + 1], p[at + 2]], [255, 0, 0], 'seen through');
});

test('a film that begins in black, and a table that is not there', () => {
    let film = newFilm({ fps: 25, width: 640, height: 360 }), t, m, c;
    [film, t] = addTrack(film, 'picture');
    [film, m] = addMedia(film, { kind: 'canvas', name: 'dark', width: 64, height: 36 });
    [film] = place(film, t, { media: m, len: 10 }, { at: 0 });
    [film, c] = place(film, t, colour('#808080', 20), { at: 10 });
    film = setClip(film, c, { grade: { lut: { path: 'no such file.cube' } } });
    const { findings } = finish(checkFilm(film, pool), 'the check'), of = (kind) => findings.filter((f) => f.kind === kind).map((f) => [f.at, f.len, f.severity]);
    eq(of('black'), [[0, 10, 'note']]);
    eq(of('missing'), [[10, 20, 'error']]);
});

test('text too small to read, in titles and in drawings', () => {
    register('labels', { draw(ctx, { t, width, height }) {
        ctx.fillStyle = '#404040';
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = '#ffffff';
        ctx.scale(2, 2);
        for (const [size, text, y] of [[4, `tiny ${Math.round(t * 25)}`, 40], [30, 'large', 120]]) { ctx.font = `600 ${size}px sans-serif`; ctx.fillText(text, 10, y); }
    } });
    let film = newFilm({ fps: 25, width: 1280, height: 720 }), t, over, m, a, b;
    [film, t] = addTrack(film, 'picture');
    [film, over] = addTrack(film, 'picture');
    [film, m] = addMedia(film, { kind: 'canvas', name: 'labels', width: 640, height: 360 });
    [film, a] = place(film, t, { media: m, len: 50 }, { at: 0 });
    [film, b] = place(film, over, { kind: 'text', text: 'small print', len: 40, style: { size: 0.02 } }, { at: 0 });
    [film] = place(film, over, { kind: 'text', text: 'as it should be', len: 40 }, { at: 40 });
    const small = (f) => finish(checkFilm(f, pool), 'the check').findings.filter((x) => x.kind === 'text-small');
    const found = small(film);
    eq(found.map((x) => x.clip).sort(), [a, b].sort());
    const drawn = found.find((x) => x.clip === a);
    check(/"tiny 0"/.test(drawn.message) && !/large|tiny 1/.test(drawn.message), drawn.message);
    // Eight pixels of 360, of which a capital is some seven tenths; at twice the size it is over the limit.
    near(drawn.value, 0.7 * 8 / 360, 0.003);
    eq(small(setClip(film, a, { scale: 2 })).map((x) => x.clip), [b], 'large enough when the drawing is');
});

test('the check finds what is wrong', () => {
    let film = newFilm({ fps: 25, width: 640, height: 360 }), t, m, caps;
    [film, t] = addTrack(film, 'picture');
    [film, m] = addMedia(film, { kind: 'canvas', name: 'dark', width: 64, height: 36 });
    [film] = place(film, t, colour('#808080', 50), { at: 0 });
    [film] = place(film, t, colour('#c0c0c0', 1), { at: 50 });
    [film] = place(film, t, colour('#808080', 49), { at: 51 });
    [film] = place(film, t, { media: m, len: 10 }, { at: 100 });
    [film] = place(film, t, colour('#808080', 50), { at: 130 });
    [film, caps] = addCaptions(film, [{ from: 0, to: 1, text: 'Far too many words to be read in a second' }, { from: 2, to: 4, text: 'Quite all right' }]);
    [film] = place(film, t, { kind: 'text', text: 'One two three four five six seven eight', len: 25 }, { at: 200 });
    const { findings, ok } = finish(checkFilm(film, pool), 'the check'), of = (kind) => findings.filter((f) => f.kind === kind).map((f) => [f.at, f.len]);
    check(!ok, 'not in order');
    eq(of('flash'), [[50, 1]]);
    eq(of('gap'), [[110, 20], [180, 20]]);
    eq(of('black'), [[100, 30]], 'the dark drawing and the gap after it');
    eq(of('caption-fast'), [[0, 25]]);
    eq(of('title-fast'), [[200, 25]]);
    check(caps, 'captions');
});

test('cuts in moving pictures', () => {
    const at = [1.2, 2.4], c = new OffscreenCanvas(160, 90), ctx = c.getContext('2d', { willReadFrequently: true });
    const video = {
        width: 160, height: 90, duration: 3.6, frameRate: 25,
        frameAt(t, { width, height, into }) {
            const n = at.filter((x) => t >= x).length;
            ctx.fillStyle = ['#204060', '#a08040', '#103010'][n];
            ctx.fillRect(0, 0, 160, 90);
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(t * 30, 20 + n * 10, 30, 30);
            // One white frame, which is no cut.
            if (Math.floor(t * 25) === 45) ctx.fillRect(0, 0, 160, 90);
            into.set(ctx.getImageData(0, 0, width, height).data);
            return { time: t, width, height, data: into };
        },
    };
    const cuts = finish(findCuts(video), 'the cuts').map((x) => x.time);
    eq(cuts.length, 2, `cuts at ${cuts}`);
    cuts.forEach((x, i) => near(x, at[i], 0.021));
});

test('a contact sheet', () => {
    const { film } = two(), s = finish(contactSheet(film, pool, { count: 12, width: 1008 }), 'the sheet');
    check(Math.ceil(s.width / 28) * Math.ceil(s.height / 28) <= 4784, `${s.width} × ${s.height} can be seen whole`);
    eq(s.frames.length, 12);
    const p = s.canvas.getContext('2d').getImageData(0, 0, s.width, s.height).data, first = (40 * s.width + 40) * 4;
    eq([p[first], p[first + 1]], [255, 0]);
    eq(filmLength(film), 40);
});

pool.dispose();
done('lib/film picture');
