// Tours: the text, the hand, the view, and a small page that is played, recorded and made a film of: a click lands where the pointer
// is drawn, a wait leaves the app's time out, and the same text gives the same film again.
import { check, done, eq, near, test, throws, waitFor } from '/lib/kit/test.js';
import { Pool, Stage, evaluate, filmLength, parseScript, silentVoice, takeOf, validate } from '/lib/film/index.js';
import { checkTour, clipOf, landing, moveTo, parseCondition, parseStep, parseTarget, pointerAt, readTour, recordTour, rhythm, seeded, stageOf, toPicture, tourFilm, viewAt, viewOn, whole, withIn } from '/lib/film/tour/index.js';

const fs = require('fs'), path = require('path'), dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'bro-tour-')).replace(/\\/g, '/');

test('what is done is read', () => {
    eq(parseTarget('"Do it"'), { words: 'Do it' });
    eq(parseTarget('#log > div:first-child'), { css: '#log > div:first-child' });
    eq(parseTarget('the kitchen wall'), { name: 'the kitchen wall' });
    eq(parseStep('click #modes [data-mode=walk]'), { do: 'click', target: { css: '#modes [data-mode=walk]' } });
    eq(parseStep('type "80 m2; garden" in #words'), { do: 'type', text: '80 m2; garden', target: { css: '#words' } });
    eq(parseStep('drag the wall to where it goes'), { do: 'drag', target: { name: 'the wall' }, to: { name: 'where it goes' } });
    eq([parseStep('zoom out'), parseStep('zoom #plan by 1.8').by], [{ do: 'zoom', target: null }, 1.8]);
    eq(parseStep('highlight #total as "after every change" for 3'), { do: 'highlight', target: { css: '#total' }, note: 'after every change', seconds: 3 });
    eq(parseStep('press Ctrl+Z'), { do: 'press', key: 'z', held: { ctrlKey: true }, shown: 'Ctrl+Z' });
    eq(parseStep('scroll #log up 4').lines, -4);
    eq([parseCondition('#log shows "done"'), parseCondition('.bad is gone'), parseCondition('the plans are there'), parseCondition('settled')], [{ target: { css: '#log' }, shows: 'done' }, { target: { css: '.bad' }, gone: true }, { name: 'the plans are there' }, { settled: true }]);
    throws(() => parseStep('jump about'), /nothing I can do/);
    throws(() => parseStep('press Hyper+Z'), /not held down/);
});

test('mistakes are told with their lines, before anything is played', () => {
    throws(() => readTour('# A\n\nOne [a]two.\n> b: rest 1\n> a: dance'), /line 4: .*\n?.*line 5/s);
    const text = readTour('One [a]two.\n> a: click the door; wait until it opens; still x; still x');
    throws(() => checkTour(text), /line 2: no place is called "the door"/);
    throws(() => checkTour(text, { names: { 'the door': '#d' } }), /not said what "it opens" means/);
    throws(() => checkTour(text, { names: { 'the door': '#d' }, when: { 'it opens': () => true } }), /still x already/);
});

test('a hand goes gently from one place to the other', () => {
    const start = [100, 600], to = [900, 80], m = moveTo(start, to, { at: 10, size: 30 }, seeded('a')), of = (f) => pointerAt([m], f, start);
    eq([of(0), of(10), of(10 + m.len), of(999)], [start, start, to, to]);
    check(m.len >= 15 && m.len <= 45, `${m.len} frames`);
    let last = start, most = 0, off = 0;
    for (let f = 10; f <= 10 + m.len; f++) {
        const p = of(f);
        most = Math.max(most, Math.hypot(p[0] - last[0], p[1] - last[1]));
        off = Math.max(off, Math.abs((p[0] - 100) * 520 + (p[1] - 600) * 800) / Math.hypot(520, 800));
        last = p;
    }
    check(most < 954 * 1.875 / (m.len * 0.74) * 1.3, `it leaps ${most} px in a frame`);
    const first = of(11), end = of(9 + m.len);
    check(Math.hypot(first[0] - 100, first[1] - 600) < 12 && Math.hypot(end[0] - 900, end[1] - 80) < 12, 'it sets off and comes to rest slowly');
    check(off > 1 && off < 80, `an arc of ${off} px`);
    eq(moveTo(start, to, { at: 10, size: 30 }, seeded('a')), m, 'the same again');
    check(moveTo(start, [120, 600], { at: 0, size: 30 }, seeded('a')).len < m.len, 'near is quicker');
    for (let i = 0; i < 200; i++) { const [x, y] = landing({ x: 50, y: 20, width: 24, height: 12 }, seeded(`l${i}`)); check(x > 54 && x < 70 && y > 22 && y < 30, `${x}, ${y}`); }
});

test('fingers type unevenly, and in time', () => {
    const at = rhythm('what does it cost, all in all?', seeded('t'), { rate: 14, fps: 30 }), gaps = at.slice(1).map((t, i) => t - at[i]);
    eq(at[0], 0);
    check(gaps.every((g) => g >= 0 && g < 12) && new Set(gaps).size > 2, gaps.join());
    near(at[at.length - 1] / 30, 30 / 14, 0.9);
});

test('the window fills its stage from every view, and its clip and what is drawn over it agree', () => {
    const st = stageOf([1360, 768], [1920, 1080]), far = whole(st), box = { x: 1200, y: 20, width: 120, height: 30 }, near_ = viewOn(st, box);
    near(st.w / st.h, 1360 / 768, 1e-9);
    check(st.y + st.h < 1080 - 110, 'room for captions');
    check(near_.s > far.s * 1.5, 'nearer');
    const inner = withIn(st, near_, { x: 10, y: 700, width: 60, height: 40 }), turns = [{ at: 30, len: 27, from: far, to: near_ }, { at: 57, len: 21, from: near_, to: inner }];
    eq(withIn(st, inner, { x: 10, y: 700, width: 60, height: 40 }) === inner, true, 'what is seen moves nothing');
    const text = readTour('Nothing.'), log = { fps: 30, size: [1360, 768], film: [1920, 1080], width: 2040, height: 1152, frames: 120, picture: 'x.webm', start: [0, 0], moves: [], shapes: [], presses: [], turns, marks: [], keyed: [], waits: [], lines: [0], late: [] };
    const { film } = tourFilm(text, takesOf(text), log);
    eq(validate(film), []);
    for (const f of [0, 30, 38, 50, 57, 60, 70, 110]) {
        const v = viewAt(st, turns, f), l = evaluate(film, f).layers[0], k = Math.min(1920 / 1360, 1080 / 768) * l.scale;
        check(v.x <= st.x + 1e-6 && v.x + v.s * 1360 >= st.x + st.w - 1e-6 && v.y <= st.y + 1e-6 && v.y + v.s * 768 >= st.y + st.h - 1e-6, `frame ${f} shows what is beside the window`);
        for (const p of [[0, 0], [1360, 768], [300, 500]]) toPicture(v, p).forEach((q, i) => near([1920 * (0.5 + l.x) + k * (p[0] - 680), 1080 * (0.5 + l.y) + k * (p[1] - 384)][i], q, 1e-3, `frame ${f}`));
    }
    eq(clipOf(st, turns).scale.keys.map((q) => q.t), [30, 57, 78]);
});

function takesOf(text) {
    const voice = silentVoice();
    fs.mkdirSync(`${dir}/voice`, { recursive: true });
    return parseScript(text.script).map((l, i) => { const { samples, sampleRate, words } = voice.speak(l.text); return takeOf(l, { path: `${dir}/voice/${i}.wav`, duration: samples.length / sampleRate, words: words.map((w) => ({ from: w.start, to: w.end, text: w.text })) }); });
}

// A page over whatever app this runs in: a button that beeps, a field, and an answer that takes three seconds of the page's clock.
const heard = [];
let ctx = null;
function pageAnew() {
    const old = document.querySelector('#tourpage');
    if (old) old.remove();
    const page = document.createElement('div');
    page.id = 'tourpage';
    page.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;z-index:2147483000;background:#ffffff;font:16px sans-serif;';
    page.innerHTML = `
        <button id="go" style="position:absolute;left:520px;top:40px;width:64px;height:40px;border:0;border-radius:0;padding:0;background:#ff0000;color:#ff0000;">Go now</button>
        <input id="field" style="position:absolute;left:40px;top:250px;width:260px;height:30px;" value="old">
        <p id="answer" style="position:absolute;left:40px;top:120px;margin:0;"></p>`;
    document.body.append(page);
    heard.length = 0;
    for (const type of ['mousedown', 'mouseup']) page.addEventListener(type, (e) => heard.push([type, e.clientX, e.clientY, e.target.id]));
    page.querySelector('#go').addEventListener('click', () => {
        ctx ||= new AudioContext();
        const o = ctx.createOscillator(), g = ctx.createGain();
        g.gain.value = 0.2;
        o.connect(g);
        g.connect(ctx.destination);
        o.start();
        o.stop(ctx.currentTime + 0.3);
        page.querySelector('#answer').textContent = '';
        setTimeout(() => { page.querySelector('#answer').textContent = 'it is done'; }, 3000);
    });
    flush();
}

const SOURCE = `
# Small

Press the [press]button here.
    > press: zoom #go by 1.6; click "Go now"; wait until #answer shows "done"; highlight #answer as "there" for 1; still answer of #answer

Then [say]say something.
    > say: zoom out; type "new words" in #field; press End
`;
const text = readTour(SOURCE), takes = takesOf(text), OPTIONS = { size: [640, 360], density: 1, film: [960, 540] };
let log = null, film = null;

test('a page is worked as a person works it', () => {
    pageAnew();
    log = recordTour(text, takes, { out: `${dir}/one`, ...OPTIONS });
    eq(document.querySelector('#field').value, 'new words', 'in place of what stood there');
    eq(heard.map((h) => h[3]), ['go', 'go', 'field', 'field']);
    // The page took three seconds, and the film a moment.
    eq(log.waits.length, 1);
    const [w] = log.waits, [go, field] = log.presses;
    check(w.at >= go.at && w.at + w.len < field.at, 'it waits between them');
    check(log.marks[0].at - go.at < 1.2 * 30, `the answer is lit ${log.marks[0].at - go.at} frames after the press`);
    check(fs.statSync(`${dir}/one/stills/answer.png`).size > 100, 'a still');
    check(fs.statSync(`${dir}/one/window.webm`).size > 1000, 'the recording');
    check(log.sound && fs.existsSync(log.sound), 'the beep is kept');
    eq(log.keyed.map((k) => k.text), ['End']);
});

test('a click lands where the pointer is', () => {
    const downs = heard.filter((h) => h[0] === 'mousedown'), ups = heard.filter((h) => h[0] === 'mouseup');
    log.presses.forEach((p, i) => {
        for (const [f, h] of [[p.at, downs[i]], [p.at + p.len, ups[i]]]) pointerAt(log.moves, f, log.start).forEach((v, k) => near(h[k + 1], v, 1, `press ${i}`));
    });
});

test('and in the picture its tip is on the button', () => {
    ({ film } = tourFilm(text, takes, log));
    eq(validate(film), []);
    eq(filmLength(film), log.frames);
    const pool = new Pool(), stage = new Stage(pool, { width: 960, height: 540 });
    let ready = false, wrong = null;
    pool.ready(film).then((w) => { ready = true; wrong = w; });
    waitFor(() => ready, 'the media', 60000);
    // (The lines have no files here: only the sound of them is missing.)
    eq(wrong.filter((w) => film.media[w.media].kind !== 'sound'), []);
    const [p] = log.presses, st = stageOf(OPTIONS.size, OPTIONS.film), [x, y] = toPicture(viewAt(st, log.turns, p.at), [p.x, p.y]);
    stage.show(film, p.at);
    const pixels = stage.pixels(), at = (px, py) => { const i = 4 * (Math.round(py) * 960 + Math.round(px)); return [pixels[i], pixels[i + 1], pixels[i + 2]]; };
    // Beside the tip is the red button, and a little into the arrow its black.
    const beside = at(x - 9, y - 6), inside = at(x + 5, y + 13);
    check(beside[0] > 170 && beside[1] < 90 && beside[2] < 90, `beside the tip is ${beside}`);
    check(inside.every((v) => v < 90), `in the pointer is ${inside}`);
    pool.dispose();
});

test('the same text makes the same film', () => {
    pageAnew();
    const again = recordTour(text, takes, { out: `${dir}/two`, ...OPTIONS }), plain = (l) => JSON.stringify({ ...l, sound: !!l.sound, picture: '', stills: l.stills.length });
    eq(plain(again), plain(log));
});

test('what cannot be done stops it, with its line', () => {
    pageAnew();
    const t = readTour('One [a]two.\n> a: click "Nowhere"');
    throws(() => recordTour(t, takesOf(t), { out: `${dir}/three`, ...OPTIONS }), /line 2, click: "Nowhere" is not to be seen/);
    document.querySelector('#tourpage').remove();
});

fs.rmSync(dir, { recursive: true, force: true });
done('film tour');
