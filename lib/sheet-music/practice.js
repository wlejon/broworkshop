// practice.js — a piece to play along with: one's own part in front, slower, counted in.
//
//   const t = practiceTrack(piece, 'Viola', { tempo: [0.6, 0.8, 1], from: 9, to: 16 });
//   writeSound('viola.wav', t);        // of /lib/film/sound.js; nothing is played here

import { perform, styleFor } from '/lib/perform/index.js';
import { beatsOf, partNumber } from './strokes.js';

const ROOM = 2 ** 26 - 2, OWN = ['loud', 'only', 'none'], HANDS = ['right', 'left'];

/**
 * A track as samples: {samples (left and right in turn), sampleRate, channels, duration, passes:
 * [{tempo, at, music, bars: [{number, at}]}]}, all places in seconds. `tempo` is times the
 * written one, or a list of them, played one after another. `from` and `to` are bars as printed;
 * with either, repeats are not played. `own` is 'loud', 'only' or 'none', for playing it oneself;
 * `others` how loud the rest is beside it. `hand` ('left', 'right') takes one staff of a keyboard
 * part for one's own. `countIn` is in bars, `clicks` goes on clicking. `steady` (true) keeps the
 * tempo even. `sampleRate`, `soundfont` and `instruments` are as for `Score.render`.
 */
export function practiceTrack(score, part, options) {
    const o = Object.assign({ tempo: 0.75, own: 'loud', others: 0.3, countIn: 1, clicks: false, steady: true, repeats: true, sampleRate: 48000 }, options), pi = partNumber(score, part), tempos = [].concat(o.tempo), rate = o.sampleRate;
    if (!OWN.includes(o.own)) throw new RangeError(`lib/sheet-music: one's own part is ${OWN.join(', ')}, not '${o.own}'`);
    if (o.hand && (!HANDS.includes(o.hand) || score.parts[pi].staves < 2)) throw new RangeError(`lib/sheet-music: a hand is left or right, of a part on two staves; ${score.parts[pi].name} has ${score.parts[pi].staves}`);
    if (!tempos.length || tempos.some((t) => !(t > 0.1 && t <= 3))) throw new RangeError('lib/sheet-music: a tempo is times the written one, from 0.1 to 3');
    const barAt = (number, otherwise) => { if (number === undefined) return otherwise; const i = score.bars.findIndex((b) => b.number === number); if (i < 0) throw new RangeError(`lib/sheet-music: there is no bar ${number}`); return i; };
    const some = o.from !== undefined || o.to !== undefined, a = barAt(o.from, 0), z = barAt(o.to, score.bars.length - 1);
    if (z < a) throw new RangeError(`lib/sheet-music: bar ${o.to} is before bar ${o.from}`);

    const s = score.clone();
    s.parts.forEach((p, i) => { p.volume = o.hand ? (i === pi ? 1 : p.volume * o.others) : i === pi ? (o.own === 'none' ? 0 : 1) : o.own === 'only' ? 0 : p.volume * o.others; });
    const name = o.style || styleFor(score).name, style = o.steady ? { from: name, rubato: 0, pause: 0, linger: 0, final: 0 } : name;
    const passes = [], pieces = [];
    let at = 0;
    for (const tempo of tempos) {
        const p = perform(s, { style, tempo, repeats: o.repeats && !some });
        if (o.hand) {
            const mine = HANDS.indexOf(o.hand), own = (n) => n.part === pi && n.voice >> 2 === mine;
            p.notes = p.notes.filter((n) => (own(n) ? o.own !== 'none' : o.own !== 'only'));
            for (const n of p.notes) if (n.part === pi && !own(n)) n.velocity = Math.max(12, n.velocity * 0.6);
        }
        const bars = p.bars.filter((b) => b.bar >= a && b.bar <= z), first = bars[0], last = bars[bars.length - 1], after = p.bars[last.order + 1];
        const start = first.time, end = after ? after.time : p.duration, second = p.timeAt(first.quarter + 1) - p.timeAt(first.quarter), early = start > 0 ? 0.03 : 0;
        // An upbeat is counted into: the clicks go on to where it comes in.
        const { unit, beats } = score.bars[a].time, whole = beats.reduce((x, y) => x + y, 0) * 4 / unit, short = Math.max(0, whole - score.bars[a].length.valueOf() * 4), quarters = o.countIn > 0 ? o.countIn * whole + short : 0, lead = quarters * second;
        const clicks = [], step = unit >= 8 && beats.reduce((x, y) => x + y, 0) % 3 === 0 ? 12 / unit : 4 / unit;
        for (let q = 0; q < quarters - 1e-6; q += step) clicks.push({ at: q * second, strong: Math.abs(q / whole - Math.round(q / whole)) < 1e-6 });
        if (o.clicks) for (const b of bars) for (const t of beatsOf(score.bars[b.bar])) clicks.push({ at: lead + p.timeAt(b.quarter + t.valueOf() * 4) - start, strong: !t.n });
        const sound = s.render(Object.assign({ performance: p, sampleRate: rate, from: Math.max(0, start - early), to: end, tail: after ? 0.8 : 2.2, gain: 0.7 }, o.soundfont ? { soundfont: o.soundfont } : null, o.instruments ? { instruments: o.instruments } : null)).samples;
        const offset = Math.max(0, Math.round((lead - early) * rate)), frames = offset + sound.length / 2, out = new Float32Array(frames * 2);
        out.set(sound, offset * 2);
        for (const c of clicks) click(out, Math.round(c.at * rate), rate, c.strong);
        passes.push({ tempo, at, music: at + lead, bars: bars.map((b) => ({ number: score.bars[b.bar].number, at: at + lead + b.time - start })) });
        pieces.push(out);
        at += frames / rate;
    }
    const total = pieces.reduce((n, x) => n + x.length, 0);
    if (total > ROOM) throw new RangeError(`lib/sheet-music: ${Math.round(at)} s is more than one track holds: fewer tempos, or a section with \`from\` and \`to\``);
    const samples = new Float32Array(total);
    let to = 0, peak = 0;
    for (const x of pieces) { samples.set(x, to); to += x.length; }
    for (let i = 0; i < total; i++) peak = Math.max(peak, Math.abs(samples[i]));
    if (peak > 0.98) for (let i = 0; i < total; i++) samples[i] *= 0.98 / peak;
    return { name: score.parts[pi].name, samples, sampleRate: rate, channels: 2, duration: total / 2 / rate, passes };
}

/** A stick on wood: two dying sines, higher on the first beat. */
function click(out, from, rate, strong) {
    const hz = strong ? 1760 : 1175, level = strong ? 0.32 : 0.22;
    for (let i = 0, n = Math.round(rate * 0.06); i < n && (from + i) * 2 + 1 < out.length; i++) {
        const t = i / rate, v = level * Math.min(1, t / 0.0008) * Math.exp(-t * 95) * (Math.sin(2 * Math.PI * hz * t) + 0.4 * Math.sin(2 * Math.PI * hz * 2.71 * t));
        out[(from + i) * 2] += v;
        out[(from + i) * 2 + 1] += v;
    }
}
