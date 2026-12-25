// The page as a person uses it: looked through, asked, filtered by dragging,
// a loop's poles dragged; and as an agent does, through `scope`. Nothing is played.
//
// Run: bash scripts/validate.sh apps/scope
import { check, clickOn, done, eq, frames, near, q, setValue, shot, test, text, throws, typeInto, waitFor } from '/lib/kit/test.js';
import { parseWav } from '/app/wav.js';

const app = globalThis.__scope, page = globalThis.scope, { desk, view, wanted, loop, curve, plane } = app;
const tab = (name) => { clickOn(`#tabs [data-tab="${name}"]`); frames(3); };
const drag = (el, from, to) => { const r = q(el).getBoundingClientRect(); mouseMove(r.left + from.x, r.top + from.y); mouseDown(r.left + from.x, r.top + from.y); for (let k = 1; k <= 5; k++) { mouseMove(r.left + from.x + ((to.x - from.x) * k) / 5, r.top + from.y + ((to.y - from.y) * k) / 5); frames(1); } mouseUp(r.left + to.x, r.top + to.y); frames(3); };
const size = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

frames(5);
const recent = app.recent.prefs.snapshot(), button = (words, inside) => [...document.querySelectorAll(`${inside} button, ${inside} .row`)].find((b) => b.textContent.trim().startsWith(words));
test('it starts with what one can begin, and a controller needs no recording', () => {
    check(!desk.rec && q('.stage').getBoundingClientRect().width === 0, 'nothing is open'); shot('start');
    clickOn(button('Tune a controller', '#start')); frames(3); clickOn('#tune'); frames(3); check(loop.stable, loop.text); check(q('#tabs [data-tab="ask"]').getBoundingClientRect().width === 0, 'only that'); shot('tuning');
    clickOn(button('Plucked string', '#start')); frames(5); tab('ask');
});
test('the example is seen in three plots', () => { check(desk.rec && desk.rec.sound, 'opened'); check(desk.spectrum.p.length > 1000, 'a spectrum'); near(view.to, 6, 1e-3); shot('first'); });
test('dragging selects, and the spectrum is of that', () => {
    const w = q('#trace').getBoundingClientRect().width, a = 52 + (w - 52) / 4, b = 52 + (w - 52) / 2;
    drag('#trace', { x: a, y: 30 }, { x: b, y: 40 }); near(view.select[0], 1.5, 0.02); near(view.select[1], 3, 0.02); check(/Selected: 1\.5/.test(text('#part')), text('#part'));
    clickOn('#zoom'); frames(2); near(view.from, 1.5, 0.02); eq(view.select, null);
    const r = q('#map').getBoundingClientRect(); wheel(r.left + r.width / 2, r.top + 20, -1); frames(2); check(view.to - view.from < 1.4, 'the wheel goes nearer'); clickOn('#all'); frames(2); near(view.to - view.from, 6, 1e-3);
});
test('a question is answered, and what was found is marked', () => {
    typeInto('#words', 'is there mains hum?'); keyDown('Enter'); keyUp('Enter'); waitFor(() => desk.study && !desk.busy, 'the answer', 60000); frames(3);
    check(/^Mains hum.*50 Hz/.test(text('#findings .found')), text('#findings .found')); check(desk.tones.some((f) => Math.abs(f - 50) < 1), `marked: ${desk.tones}`);
    clickOn('#findings .found button'); frames(4); check(q('#findings .found canvas'), 'its figure'); shot('asked');
    clickOn('#findings .found button'); frames(2); check(q('#findings .drawn').hidden, 'and away again');
    desk.study = null; clickOn('#ask'); waitFor(() => desk.study && !desk.busy, 'the findings', 60000); eq(q('#findings').querySelectorAll('.found').length, desk.study.findings.length);
});
test('a hum that was found is taken out, and the notes stay', () => {
    clickOn(button('Take it out', '#findings')); frames(3); eq(q('#type .active').dataset.type, 'hum'); eq(text('#filter-says'), 'Takes out 50, 150 Hz.'); shot('hum');
    const g = (f) => 2 * wanted.filter.gain(f); check(g(50) < -60 && g(150) < -60 && g(196) > -0.1 && g(247) > -0.1, `${[50, 150, 196, 247].map(g)}`);
    check(/notch\(f/.test(text('#filter-code')) && !page.describe().includes('undefined'), page.describe()); page.filter(null);
});
test('a filter is drawn by hand, and does what its curve says', () => {
    tab('filter'); clickOn('#type [data-type="highpass"]'); frames(2); check(wanted.filter, wanted.wrong);
    const at = (name) => curve.handles.find((h) => h.name === name), go = (name, f, db) => { const h = at(name); drag('#curve', { x: h.x, y: h.y }, { x: curve.X(f), y: curve.Y(db) }); };
    go('s0', 155, -50); go('p0', 185, 0); near(wanted.edges.s0, 155, 3); near(wanted.edges.p0, 185, 3); near(wanted.attenuation, 50, 2); check(wanted.check().ok, wanted.check().text); check(/Delay\s*none/.test(text('#filter-facts')), text('#filter-facts')); shot('filter');
    const before = { ...wanted.edges }, f = Math.sqrt(before.s0 * before.p0), y = curve.Y(wanted.filter.gain(f)), x = curve.X(f); drag('#curve', { x, y }, { x: x + 40, y }); check(wanted.edges.p0 > 1.05 * before.p0 && Math.abs(wanted.edges.p0 / wanted.edges.s0 - before.p0 / before.s0) < 0.01, 'the curve moves both');
    page.filter({ pass: 185, stop: 155, attenuation: 50 }); const h = app.heard(true), plain = app.heard(false); eq(h.rate, 44100); eq(h.pcm.length, plain.pcm.length); check(size(h.pcm) < size(plain.pcm), 'less is left');
    check(/design\(\{ rate: 44100, pass: 185, stop: 155/.test(text('#filter-code')), text('#filter-code')); throws(() => page.filter({ pass: 30000, stop: 40000 }), /rise/); page.filter(null);
});
test('a loop\'s pair is dragged, and the gains put it there', () => {
    tab('loop'); page.plant([2], [5, 6, 1], 0.3); frames(3); check(loop.stable, loop.text); page.poles(-0.8, 0.8); frames(2);
    const from = plane.spot, frame = plane.frame, to = { x: frame.ox - 0.6 * frame.k, y: frame.oy - 0.9 * frame.k }; drag('#plane', from, to); near(loop.pair[0], -0.6, 0.03); near(loop.pair[1], 0.9, 0.03);
    check(loop.poles.some((p) => Math.hypot(p[0] - loop.pair[0], p[1] - loop.pair[1]) < 0.02), `the closed loop has it: ${JSON.stringify(loop.poles)}`); check(/kp: /.test(text('#loop-code')), text('#loop-code')); check(/Overshoot/.test(text('#loop-facts')), text('#loop-facts')); shot('loop');
    page.poles(0.1, 0.9); check(!loop.stable && /Not stable/.test(text('#loop-says')), text('#loop-says')); clickOn('#tune'); frames(3); check(loop.stable, loop.text);
});
test('tables: a column is chosen, and a plant found from another', () => {
    const fs = require('fs'), dir = fs.mkdtempSync(require('path').join(require('os').tmpdir(), 'bro-scope-'));
    app.sample('heater'); frames(2); eq([...q('#column').options].map((o) => o.value), ['temperature', 'heat']); near(desk.rec.rate, 0.5, 1e-9);
    const said = page.find('heat'); near(loop.num[0], 0.5, 0.05, said); near(loop.den[0], 90, 12, said); near(loop.delay, 10, 4, said);
    page.filter({ pass: 0.02, stop: 0.04 }); const path = page.save(`${dir}/smooth.csv`); let rec = null; app.open(path).then((r) => { rec = r; }); waitFor(() => rec, 'the file', 20000); eq(rec.x.length, 900); near(rec.rate, 0.5, 1e-9); page.filter(null); shot('table');
    fs.rmSync(dir, { recursive: true, force: true });
});
test('sound goes out to a file and comes in again', () => {
    const fs = require('fs'), dir = fs.mkdtempSync(require('path').join(require('os').tmpdir(), 'bro-scope-'));
    app.sample('string'); page.filter({ pass: 4000, stop: 6000 }); const path = page.save(`${dir}/clean.wav`); page.filter(null); let rec = null; app.open(path).then((r) => { rec = r; }); waitFor(() => rec, 'the file', 20000); check(rec.sound && Math.abs(rec.seconds - 6) < 0.01, `${rec.seconds} s`); eq(rec.rate, 44100);
    fs.rmSync(dir, { recursive: true, force: true });
});
test('a .wav file has its own rate and its channels, whatever its numbers are', () => {
    const file = (bits, kind, count, rate, put) => { const wide = bits / 8, n = 50, d = new DataView(new ArrayBuffer(44 + n * count * wide)), word = (at, s) => { for (let i = 0; i < 4; i++) d.setUint8(at + i, s.charCodeAt(i)); }; word(0, 'RIFF'); d.setUint32(4, 36 + n * count * wide, true); word(8, 'WAVE'); word(12, 'fmt '); d.setUint32(16, 16, true); d.setUint16(20, kind, true); d.setUint16(22, count, true); d.setUint32(24, rate, true); d.setUint32(28, rate * count * wide, true); d.setUint16(32, count * wide, true); d.setUint16(34, bits, true); word(36, 'data'); d.setUint32(40, n * count * wide, true); for (let i = 0; i < n; i++) for (let c = 0; c < count; c++) put(d, 44 + (i * count + c) * wide, c ? -0.25 : 0.5); return new Uint8Array(d.buffer); };
    const puts = { 8: (d, p, v) => d.setUint8(p, 128 + v * 128), 16: (d, p, v) => d.setInt16(p, v * 32768, true), 24: (d, p, v) => { const q = v * 8388608; d.setUint8(p, q & 255); d.setInt16(p + 1, q >> 8, true); }, 32: (d, p, v) => d.setInt32(p, v * 2147483648, true) };
    for (const bits of [8, 16, 24, 32]) { const w = parseWav(file(bits, 1, 2, 11025, puts[bits])); eq([w.rate, w.bits, w.channels.length, w.channels[0].length, w.channels[0][7], w.channels[1][49]], [11025, bits, 2, 50, 0.5, -0.25], `${bits} bits`); }
    eq(parseWav(file(32, 3, 1, 96000, (d, p, v) => d.setFloat32(p, v, true))).channels[0][3], 0.5); eq(parseWav(new Uint8Array(100)), null);
});
test('two microphones: how much later, and from where', () => {
    app.sample('claps'); frames(2); tab('pair'); eq(q('#second').value, 'right'); setValue('#travels', '343'); setValue('#spacing', '0.2'); clickOn('#compare'); waitFor(() => desk.pair && !desk.busy, 'the comparison', 60000); frames(3);
    near(desk.pair.delay * 48000, 14, 0.05, text('#pair-says')); near(desk.pair.angle, 30, 0.5); check(q('#pair-figure canvas'), 'its figure'); shot('pair');
    throws(() => page.compare('up'), /no column "up"/);
});
test('a machine that speeds up, by its pickup and by its own line', () => {
    app.sample('runup'); frames(2); tab('orders'); eq(q('#turned-by').value, 'pulses:pickup'); clickOn('#by-orders'); waitFor(() => desk.orders && !desk.busy, 'the orders', 60000); frames(3);
    const has = (k) => desk.orders.lines.some((l) => Math.abs(l.order - k) < 0.05); check(has(1) && has(2) && has(5.4), text('#orders-says')); near(desk.orders.rings, 130, 8, text('#orders-says')); check(q('#orders-map canvas'), 'its map'); shot('orders');
    page.orders({ from: 5, to: 60 }); check(has(2) && has(5.4), text('#orders-says'));
});
test('the report has what was found, as a page, a file and a PDF', () => {
    const fs = require('fs'), dir = fs.mkdtempSync(require('path').join(require('os').tmpdir(), 'bro-scope-'));
    page.filter({ pass: 200, stop: 300 }); page.compare('pickup'); clickOn('#report'); waitFor(() => !q('#paper').hidden && !desk.busy, 'the report', 120000); frames(4); shot('report');
    const said = desk.report.text; for (const re of [/The recording/, /What is in it/, /compared/, /By orders/, /turns a minute/, /The filter/, /design\(\{/]) check(re.test(said), `${re} in: ${said}`);
    eq(q('#sheet').querySelectorAll('figure').length, desk.report.figures.length); check(desk.report.figures.length >= 7, 'figures');
    page.report(`${dir}/found.pdf`, { title: 'The run-up' }); eq(String.fromCharCode(...fs.readFileSync(`${dir}/found.pdf`).subarray(0, 5)), '%PDF-');
    page.report(`${dir}/found.html`, { title: 'The run-up' }); const html = String(fs.readFileSync(`${dir}/found.html`, 'utf8')); check(/The run-up/.test(html) && /data:image\/png/.test(html), 'a page with its pictures');
    clickOn('#report-close'); frames(2); check(q('#paper').hidden, 'closed'); page.filter(null); fs.rmSync(dir, { recursive: true, force: true });
});
test('what the microphone hears is shown while it is recorded', () => {
    app.record({ live: false }); const rate = bro.mic.engineRate(), n = Math.floor(rate / 10);
    for (let k = 0; k < 10; k++) { bro.mic.feed(Float32Array.from({ length: n }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 1000 * (i + k * n)) / rate)), rate); frames(8); }
    check(desk.rec.name === 'microphone' && /recording/.test(text('#shape')), text('#shape')); app.stopRecording(); frames(2); near(desk.rec.seconds, 1, 0.1); near(desk.spectrum.peaks({ count: 1 })[0].f, 1000, 5); shot('microphone');
});
test('a recording is kept, all of it or a part, and not lost by the way', () => {
    const fs = require('fs'), dir = fs.mkdtempSync(require('path').join(require('os').tmpdir(), 'bro-scope-')), ask = globalThis.confirm, save = (entry, name) => { setPickedFiles(`${dir}/${name}`); clickOn('#save'); frames(2); clickOn(button(entry, '#menu')); waitFor(() => fs.existsSync(`${dir}/${name}`), name); frames(2); return parseWav(new Uint8Array(fs.readFileSync(`${dir}/${name}`))); };
    let asked = 0; globalThis.confirm = () => { asked++; return false; };
    check(/•/.test(text('#name')), text('#name')); const was = desk.rec; clickOn('#open'); frames(2); clickOn(button('Examples', '#menu')); frames(2); clickOn(button('Heater', '#menu')); frames(3); eq([asked, desk.rec === was], [1, true], 'it asks first');
    app.select(0.2, 0.5); near(save('The selection', 'part.wav').channels[0].length, 0.3 * 48000, 2); check(/•/.test(text('#name')), 'a part is not all');
    page.filter({ pass: 200, stop: 400 }); const cut = save('The selection, 300 ms, filtered', 'cut.wav').channels[0]; near(cut.length, 0.3 * 48000, 2); check(size(cut) < 0.05, `1000 Hz is gone: ${size(cut)}`); page.filter(null);
    eq(save('All of it', 'all.wav').channels[0].length, desk.rec.x.length); eq(text('#name'), 'all.wav'); eq(app.recent.files.slice(0, 3).map((f) => f.split(/[\\/]/).pop()), ['all.wav', 'cut.wav', 'part.wav']);
    clickOn('#open'); frames(2); shot('open'); clickOn(button('part.wav', '#menu')); waitFor(() => desk.rec.name === 'part.wav', 'one of the last'); eq(asked, 1, 'it is saved: no question');
    globalThis.confirm = ask; app.recent.prefs.restore(recent); fs.rmSync(dir, { recursive: true, force: true });
});
/** Says a sentence in the box; gives the reply, after a ! where it was refused. */
const tell = (s) => { q('#reply').textContent = ''; typeInto('#words', s); keyDown('Enter'); keyUp('Enter'); waitFor(() => text('#reply') && !desk.busy, `a reply to "${s}"`, 60000); frames(2); return (q('#reply').classList.contains('bad') ? '!' : '') + text('#reply'); };
const gain = (f) => 2 * wanted.filter.gain(f);
test('filters in plain words', () => {
    app.sample('string'); frames(2); tell('can you remove the hum please?'); eq(q('#type .active').dataset.type, 'hum'); check(gain(50) < -60 && gain(196) > -0.1, 'the hum');
    tell('cut everything above 5 kHz'); check(gain(4900) > -1 && gain(7600) < -40, 'the top'); tell('only between 300 and 3000 hz'); check(gain(150) < -40 && gain(1000) > -1 && gain(6000) < -40, 'a band');
    tell('remove 440 Hz'); check(gain(440) < -60 && gain(500) > -0.1, 'one tone'); check(/250/.test(tell('less bass')), text('#reply')); check(gain(150) < -40 && gain(400) > -1, 'the bass'); tell('no filter'); eq(wanted.filter, null);
    for (const s of ['make it louder', 'play it slower', 'remove the clicks', 'remove the noise', 'cut above 30 kHz', 'delete the first second', 'make it nicer']) { check(tell(s)[0] === '!', `${s}: ${text('#reply')}`); eq(wanted.filter, null, s); near(desk.rec.seconds, 6, 1e-6); }
});
test('a stretch in plain words, and what is asked of it', () => {
    tell('select the first second'); near(view.select[0], 0, 1e-9); near(view.select[1], 1, 1e-6); check(/246\.6 Hz.*B3/.test(tell('what note is it?')), text('#reply'));
    tell('zoom to 2 to 3 seconds'); near(view.from, 2, 1e-6); near(view.to, 3, 1e-6); tell('zoom out'); near(view.to - view.from, 2, 1e-6); tell('show everything'); near(view.to - view.from, 6, 1e-6); check(tell('select from 8 to 9 s')[0] === '!', 'it is not that long');
    check(/6 s/.test(tell('how long is it?')), text('#reply')); check(/50 Hz/.test(tell('is there humm?')), text('#reply'));
    app.sample('claps'); frames(2); check(/^12 claps/.test(tell('how many claps are there?')), text('#reply')); app.select(1, 2); tell('go to the last clap'); check(view.select === null && view.from > 2 && view.to - view.from < 1, `${view.from} to ${view.to}`);
    check(/292/.test(tell('compare left and right')) && desk.pair, text('#reply'));
});
test('a table in plain words', () => {
    app.sample('heater'); frames(2); const x = [...desk.rec.x], top = Math.max(...x); check(tell('how hot did it get?').includes(String(+top.toFixed(1))), text('#reply')); near(view.marks[0], x.indexOf(top) * 2, 1e-6);
    tell('show me the heat'); eq(desk.rec.column, 'heat'); tell('show temperature'); eq(desk.rec.column, 'temperature'); tell('smooth it'); check(wanted.filter, 'a filter'); tell('no filter'); check(tell('hello there')[0] === '!', 'nothing is made of that');
});
test('an agent is told what there is', () => { page.sample('bearing'); const s = page.describe(); check(/12000 a second/.test(s) && /No filter/.test(s) && /Loop: new Pid/.test(s), s); check(/107|struck|swells/.test(page.ask('is something knocking?')), text('#answer')); });

done('scope');
