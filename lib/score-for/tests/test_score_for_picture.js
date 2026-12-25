// Cues for pictures: the bars meet the cuts, themes come back, speech has room. No sound is made.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { occurrences } from '/lib/compose/index.js';
import { addMedia, addTrack, append, newFilm, place } from '/lib/film/index.js';
import { brief, judge, layCue, performed, pictureFrom, pictureOf, report, scoreFor, solve, told, whenIs } from '../index.js';
import { leanCue } from '../examples/lean.js';
import { lockCue } from '../examples/lock.js';

const S = bro.score;
/** What has to hold of any cue. */
function sound(cue) {
    eq(cue.score.check(), [], 'every bar is full');
    eq(cue.score.checkRange().filter((f) => f.severity === 'error').map((f) => f.text), [], 'every note is on its instrument');
    const cuts = cue.meets.filter((m) => m.what === 'scene' || m.what === 'end');
    for (const m of cuts) { check(m.met && m.on === 'bar', `'${m.name}' at ${m.at.toFixed(2)} s: ${m.off} ms off, on the ${m.on}`); }
    // As lib/perform plays it, too.
    const p = performed(cue), frame = 1 / cue.picture.fps;
    for (const s of cue.scenes) near(p.timeAt(s.bars[0].start), s.from, frame, `${s.name}, performed`);
}

await test('a page of words', () => {
    const b = brief('title: A: B\nmood: calm, dark\n# nothing\ntheme sea: C5:4 D5 E5:2\nscene The Sea: subject sea; energy 0.4; slows\nhit "wait: now": it stops\nhit The Sea+2.5: a wave');
    eq([b.title, b.mood, b.themes.sea], ['A: B', ['calm', 'dark'], 'C5:4 D5 E5:2']);
    eq(b.scenes['the sea'], { subject: 'sea', energy: 0.4, slows: true });
    eq(b.hits, [{ when: '"wait: now"', text: 'it stops' }, { when: 'The Sea+2.5', text: 'a wave' }]);
    throws(() => brief('scene A: loud'), /energy/);
    throws(() => brief('colour: red'), /colour/);
});

await test('a film as a picture', () => {
    let film = newFilm({ fps: 30 }), pictures, voice, words, id;
    [film, pictures] = addTrack(film, 'picture', { name: 'Shots' });
    [film, voice] = addTrack(film, 'sound', { name: 'Narrator' });
    [film, words] = addTrack(film, 'captions', { name: 'Captions' });
    [film] = append(film, pictures, ...[['One', 120], ['Two', 30], ['Three', 30], ['Four', 30], ['Five', 150], ['Six', 20]].map(([name, len]) => ({ kind: 'colour', colour: '#000', name, len })));
    [film, id] = addMedia(film, { kind: 'sound', path: 'a.wav', duration: 2 });
    [film] = place(film, voice, { media: id, len: 60 }, { at: 30 });
    [film] = place(film, words, { text: 'Stop here now', len: 60 }, { at: 30 });
    const p = pictureOf(film);
    eq(p.scenes.map((s) => [s.name, s.at, s.to, s.inside.map((x) => x.name)]), [['One', 0, 4, []], ['Two', 4, 7, ['Three', 'Four']], ['Five', 7, 380 / 30, ['Six']]]);
    eq(p.speech, [{ from: 1, to: 3 }]);
    check(whenIs('"here now"', p) > 1 && whenIs('"here now"', p) < 3);
    near(whenIs('Four+0.5', p), 6.5, 1e-9);
    throws(() => whenIs('Nowhere', p), /Nowhere/);
    // And a cue on a track of its own.
    const [laid, track] = layCue(film, { kind: 'sound', path: 'm.wav', duration: 13 }, { voices: 'Narrator' }), t = laid.tracks.find((x) => x.id === track);
    eq([t.clips[0].at, t.clips[0].len, t.duck.under], [0, 380, [voice]]);
});

await test('bars for awkward lengths', () => {
    let seed = 7;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    for (let k = 0; k < 12; k++) {
        const scenes = [];
        let at = 0;
        for (let i = 0; i < 6; i++) { const to = at + 3 + random() * 11, hits = random() < 0.6 ? [{ at: at + (to - at) * (0.3 + random() * 0.4), weight: 1 }] : []; scenes.push({ from: at, to, tempo: 70 + 10 * (k % 5), hits, held: i === 3, slows: i === 5 }); at = to; }
        const fit = solve(scenes);
        scenes.forEach((s, i) => { const first = fit.bars.find((b) => b.scene === i); near(fit.clock.at(first.start), s.from, 0.012, `scene ${i} of ${k}`); });
        near(fit.clock.seconds, at, 0.012);
        for (const t of fit.tempos) check(t.beat > scenes[0].tempo / 1.4 && t.beat < scenes[0].tempo * 1.4, `${t.beat} a minute, for ${scenes[0].tempo}`);
        for (const m of fit.met) if (!m.missed) near(fit.clock.at(m.q), m.hit.at, 0.02, 'a hit on its beat');
        check(fit.met.filter((m) => m.missed).length <= 1, 'hits are met');
        near(fit.clock.where(fit.clock.at(9.5)), 9.5, 1e-3, 'and back');
    }
});

await test('the tempo that is there is found', () => {
    // Bars of 4/4 at 90: nothing need be bent.
    const fit = solve([0, 2, 5, 7].map((b, i, all) => ({ from: b * 8 / 3, to: (all[i + 1] || 10) * 8 / 3, tempo: 88, hits: [] })), { metres: ['3/4', '4/4'] });
    eq(fit.metre, '4/4');
    eq(fit.bars.length, 10);
    eq(fit.tempos.map((t) => t.beat), [90, 90, 90, 90]);
    eq(fit.ends, ['', '', '', '']);
});

await test('held and slowing', () => {
    const cue = scoreFor({ seconds: 25, scenes: [{ name: 'A', at: 0 }, { name: 'B', at: 11.7 }] }, 'mood: calm\ninstruments: Violin, Viola, Cello\nscene A: held\nscene B: slows\nseed: 4');
    sound(cue);
    if (cue.scenes[0].end === 'hold') check([...cue.score.events()].some((x) => x.event.fermata && x.bar === cue.scenes[1].first - 2), 'a fermata in the last bar of A');
    check(cue.scenes[0].end === 'hold' || cue.scenes[1].end === 'rit', `one of them at least: ${cue.fit.ends}`);
});

await test('themes come back with their subjects', () => {
    const cue = scoreFor({ seconds: 64, scenes: ['A', 'B', 'C', 'D'].map((name, i) => ({ name, at: i * 16 })) }, 'mood: hopeful\ninstruments: Flute, Oboe, Harp, Violin, Viola, Cello\nscene A: subject sun\nscene B: subject moon\nscene C: subject sun\nscene D: subject moon\nseed: 2');
    sound(cue);
    eq(Object.keys(cue.themes), ['sun', 'moon']);
    eq(cue.scenes.map((s) => s.visit), [0, 0, 1, 1]);
    check(cue.scenes[0].singer !== cue.scenes[2].singer, 'by another player');
    for (const s of cue.scenes) {
        const { line } = cue.themes[s.subject], head = line.cut(0, S.fraction(line.notes[3].at.n, line.notes[3].at.d)), part = cue.score.parts.findIndex((p) => p.name === s.singer);
        const found = occurrences(cue.score, head, { loose: 2 }).filter((x) => x.part === part && x.bar >= s.first - 1 && x.bar < s.first - 1 + s.bars.length);
        check(found.length > 0, `the theme of ${s.subject} in ${s.name}`);
    }
    throws(() => scoreFor({ seconds: 9, scenes: [] }, 'scene Z: energy 1'), /'z'/);
});

await test('room for a voice', () => {
    const words = 'mood: bright\ninstruments: Flute, Harp, Violin, Viola, Cello, Drums\nscene A: energy 0.7\nscene B: energy 0.7\nscene C: energy 0.7\nseed: 6', scenes = [{ name: 'A', at: 0 }, { name: 'B', at: 12 }, { name: 'C', at: 24 }];
    const cue = scoreFor(pictureFrom({ seconds: 36, scenes, speech: [{ from: 12.2, to: 23.8 }] }), words), played = performed(cue), rate = (a, b, part) => played.notes.filter((n) => n.time >= a && n.time < b && (part === undefined || cue.score.parts[n.part].name === part)).length / (b - a), loud = (a, b) => { const l = played.notes.filter((n) => n.time >= a && n.time < b); return l.reduce((x, n) => x + n.velocity, 0) / l.length; };
    sound(cue);
    check(rate(13, 23) < rate(1, 11) * 0.6, `${rate(1, 11).toFixed(1)} notes a second, ${rate(13, 23).toFixed(1)} under the voice`);
    eq(rate(13, 23, 'Drums'), 0, 'no drums there');
    check(rate(1, 11, 'Drums') > 0, 'and some where nobody speaks');
    check(loud(13, 23) < loud(1, 11) - 8, 'softer');
    check(rate(13, 23, cue.scenes[1].singer) > 0, 'but the tune is there');
});

await test('The lean', () => {
    const cue = leanCue();
    console.log(told(cue));
    sound(cue);
    eq(cue.fit.metre, '4/4');
    eq(cue.scenes.map((s) => s.name), ['Two days', 'Title', 'Globe', 'Round the sun', 'Chart', 'June', 'A year']);
    check(cue.meets.filter((m) => m.what === 'cut').every((m) => m.met && m.on !== 'half'), 'the four short shots on beats');
    check(cue.meets.find((m) => m.name === 'it leans').met, 'it leans on a beat');
    const found = judge(cue.score, { cue });
    console.log(report(found));
    eq(found.filter((f) => ['cut-missed', 'does-not-add-up', 'empty'].includes(f.rule)), []);
    check(found.every((f) => Number.isInteger(f.bar) && f.why && f.text));
});

await test('How a lock keeps out', () => {
    const cue = lockCue();
    console.log(told(cue));
    sound(cue);
    eq(cue.scenes.length, 8);
    check(cue.meets.filter((m) => m.what === 'hit' && m.met).length >= 3, 'the hits');
    check(cue.scenes.every((s) => s.bars.some((b) => b.spoken > 0.3)), 'it is spoken over');
    eq(cue.scenes.filter((s) => s.subject === 'wrong').map((s) => s.name), ['Another key']);
    const found = judge(cue.score, { cue });
    console.log(report(found));
    eq(found.filter((f) => ['cut-missed', 'busy-under-voice'].includes(f.rule)).map((f) => f.text), []);
});

done('lib/score-for picture');
