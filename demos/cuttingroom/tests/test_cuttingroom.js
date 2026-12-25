// Cutting Room: cutting, moving and trimming do what they say, on the data and under the pointer,
// a cut plays over without a gap, and what is written to a file is what was on the screen.
//
// Run: bro-headless --grant declared demos/cuttingroom demos/cuttingroom/tests/test_cuttingroom.js
import { check, eq, test, done } from '/lib/kit/test.js';
const E = await import('/app/edit.js'), { rows } = await import('/app/timeline.js'), { app, player, line, open, ready } = window.room;
const fs = require('fs'), $ = (s) => document.querySelector(s), tmp = require('path').join(require('os').tmpdir(), `cuttingroom-${process.pid}`); fs.mkdirSync(tmp, { recursive: true });
const kept = localStorage.getItem('film'); await ready;

// Footage of its own: four seconds whose grey says the time, and a tone.
const W = 320, H = 180, LONG = 120, grey = (f) => 40 + f;
{
  const enc = new VideoEncoder({ path: `${tmp}/grey.webm`, width: W, height: H, fps: 30, quality: 'good', bitrateKbps: 3000 }), px = new Uint8Array(W * H * 4).fill(255);
  for (let f = 0; f < LONG; f++) { for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = grey(f); enc.addFrameRGBA(px); } enc.finish();
  const n = 48000 * 4, d = Buffer.alloc(44 + n * 2); d.write('RIFF', 0); d.writeUInt32LE(36 + n * 2, 4); d.write('WAVEfmt ', 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(48000, 24); d.writeUInt32LE(96000, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write('data', 36); d.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) d.writeInt16LE(Math.round(Math.sin(i / 48000 * 2 * Math.PI * 440) * 12000), 44 + i * 2); fs.writeFileSync(`${tmp}/tone.wav`, d);
}
const clip = (id, media, start, from, len, more) => ({ id, media, start, in: from, len, ...(media === 'g' ? { box: [0, 0, 1, 1], look: [0.5, 0.5, 1] } : {}), ...more });
const film = () => ({ title: 'Test', fps: 30, width: W, height: H, media: [{ id: 'g', name: 'grey', kind: 'v', path: `${tmp}/grey.webm`, length: LONG }, { id: 't', name: 'tone', kind: 'a', path: `${tmp}/tone.wav`, length: 120 }],
  tracks: [{ id: 'v1', kind: 'v', name: 'One', hue: 200, clips: [clip('a', 'g', 0, 0, 40), clip('b', 'g', 40, 60, 40)] }, { id: 'v2', kind: 'v', name: 'Two', hue: 20, clips: [clip('c', 'g', 90, 10, 20)] }, { id: 'a1', kind: 'a', name: 'Tone', hue: 100, gain: 1, clips: [clip('s', 't', 0, 0, 110)] }] });
const said = (f, t = 0) => f.tracks[t].clips.map((c) => `${c.start}+${c.len}@${c.in}`).join(' ');
const load = () => { let over = false; open(film()).then(() => { over = true; }); assert(waitUntil(() => { runFrames(1, { stepMs: 16 }); return over && app.strips.has('g') && app.waves.has('t'); }, 20000), 'the test film opens'); line.fit(); runFrames(2, { stepMs: 16 }); };
const see = () => { const s = $('#screen'); return s.getContext('2d').getImageData(W / 2, H / 2, 1, 1).data[0]; }, near = (a, b, by = 6) => Math.abs(a - b) <= by;
const settle = () => { waitUntil(() => { runFrames(1, { stepMs: 16 }); return player.shown !== null; }, 5000); };

test('the edits', () => {
  const f = film();
  eq(said(E.split(f, 20)), '0+20@0 20+20@20 40+40@60', 'cut in two');
  eq(said(E.trim(f, 'a', 'end', 10)), '0+50@0 50+30@70', 'made longer over its neighbour');
  eq(said(E.trim(f, 'b', 'end', 99)), '0+40@0 40+60@60', 'no longer than its source');
  eq(said(E.trim(f, 'b', 'start', -200)), '0+80@20', 'nor before the film starts'); eq(said(E.trim(f, 'a', 'start', 99)), '39+1@39 40+40@60', 'a frame is left');
  eq(said(E.move(f, new Set(['b']), -100)), '0+40@60', 'moved to the start, over what was there');
  const down = E.move(f, new Set(['a']), 5, 1); eq(said(down), '40+40@60', 'to another track'); eq(said(down, 1), '5+40@0 90+20@10', 'as it was');
  eq(said(E.move(f, new Set(['c']), 0, 1), 1), '90+20@10', 'no picture on a track of sound');
  const shut = E.remove(f, new Set(['a']), true); eq(said(shut), '0+40@60', 'closed up'); eq(said(shut, 1), '50+20@10', 'on every track');
  eq(said(f), '0+40@0 40+40@60', 'and the film before is as it was');
  eq(E.snap(f, 43, 5), 40, 'holds to an end'); eq(E.snap(f, 60, 5), null, 'or to nothing'); eq(E.nextCut(f, 40, 1), 80, 'the next cut'); eq(E.nextCut(f, 40, -1), 0, 'the one before');
});

test('the pointer and the keys', () => {
  load(); const r = $('#line').getBoundingClientRect(), row = rows(app.film, line.h).find((o) => o.t.id === 'v1'), y = r.top + row.y + row.h / 2, x = (f) => r.left + line.x(f);
  const drag = (from, to, y2 = y) => { mouseMove(from, y); mouseDown(from, y); for (let i = 1; i <= 4; i++) { mouseMove(from + (to - from) * i / 4, y + (y2 - y) * i / 4); runFrames(1, { stepMs: 16 }); } mouseUp(to, y2); runFrames(2, { stepMs: 16 }); };
  drag(x(60), x(75)); eq(said(app.film), '0+40@0 55+40@60', 'dragged along'); check(app.picked.has('b'), 'and chosen');
  drag(x(75), x(61)); eq(said(app.film), '0+40@0 40+40@60', 'held to its neighbour, a frame off');
  drag(x(80) - 3, x(70) - 3); eq(said(app.film), '0+40@0 40+30@60', 'its end drawn in');
  for (const want of ['0+40@0 40+40@60', '0+40@0 55+40@60', '0+40@0 40+40@60']) { $('#undo').click(); eq(said(app.film), want, 'undone, one drag at a time'); }
  check($('#undo').disabled && !$('#redo').disabled, 'nothing more to undo'); $('#redo').click(); eq(said(app.film), '0+40@0 55+40@60', 'done again'); $('#undo').click();
  const up = rows(app.film, line.h).find((o) => o.t.id === 'v2'); drag(x(20), x(20), r.top + up.y + up.h / 2); eq(said(app.film, 1), '0+40@0 90+20@10', 'carried to the track above'); $('#undo').click();
  mouseMove(x(25), r.top + 8); mouseDown(x(25), r.top + 8); mouseUp(x(25), r.top + 8); app.pick([]); runFrames(2, { stepMs: 16 }); check(near(player.now(), 25, 1), 'the ruler sets the time'); $('#split').click(); check(/^0\+25@0 25\+15@25 /.test(said(app.film)), 'cut there: ' + said(app.film)); $('#undo').click();
});

test('what is shown', () => {
  load();
  for (const [f, want] of [[10, 10], [39, 39], [40, 60], [70, 90], [95, 15]]) { player.seek(f); settle(); check(near(see(), grey(want)), `frame ${f} shows ${want}: ${see()} for ${grey(want)}`); }
  player.seek(85); settle(); check(see() < 5, 'nothing there is black');
  player.seek(20); settle(); player.play(); let least = 999;
  for (let i = 0; i < 90; i++) { runFrames(1, { stepMs: 1000 / 60 }); const at = player.now(); if (at > 22 && at < 60) least = Math.min(least, see()); }
  check(least > 50, 'no black frame over the cut: ' + least); check(near(player.now(), 20 + 45, 4), 'goes with the clock: ' + player.now());
  const levels = player.levels(new Map()); eq([...levels.keys()].join(), 'a1', 'a level for each sound track there is, none for a film before'); check(levels.get('a1') >= 0.2, 'and the tone is heard'); player.pause();
});

await test('what is written', async () => {
  const { write } = await import('/app/export.js'), path = `${tmp}/out.webm`; check(await write(app.film, player.sounds, path), 'written');
  const v = bro.media.openVideo(path); check(near(v.duration, 110 / 30, 0.1), 'its length: ' + v.duration);
  for (const [f, want] of [[10, 10], [50, 70], [100, 20]]) { const d = v.frameAt((f + 0.5) / 30).data; check(near(d[(H / 2 * W + W / 2) * 4], grey(want), 8), `frame ${f} shows ${want}`); }
});
runFrames(40, { stepMs: 16 }); if (kept === null) localStorage.removeItem('film'); else localStorage.setItem('film', kept);
done();
