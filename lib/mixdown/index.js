// lib/mixdown — stems to a mix, by the rules an engineer goes by, and a report of what
// was done and what it did, measured.
//
//   import { mixScore, told } from '/lib/mixdown/index.js';
//   const m = await mixScore(score, { performance });
//   console.log(told(m));                       // step by step, before and after
//   m.samples, m.sampleRate                     // pairs, for saveWav or an AudioBuffer
//
// Or with stems of one's own: mix([{ name, instrument, channels: [Float32Array], sampleRate }]).

import { dbOf, gainOf, limit, measureLoudness } from '/lib/film/loudness.js';
import { biquad, compress, filter, levels, truePeak } from './dsp.js';
import { Reverb, hallNamed, reflect, wetAt } from './hall.js';
import { bandLevels, carve, maskingOf, windowsOf } from './masking.js';
import { MANNERS, kindOf, lowestOf, roleOf, seats } from './stage.js';
import { stemsOf } from './stems.js';

export { HALLS, Reverb, criticalDistance, hallNamed, reverberationTime, wetAt } from './hall.js';
export { MANNERS, kindOf, roleOf, seats } from './stage.js';
export { bandLevels, carve, maskingOf, windowsOf } from './masking.js';
export { stemsOf } from './stems.js';

const r1 = (v) => Math.round(v * 10) / 10, signed = (v) => `${v > 0 ? '+' : v < 0 ? '\u2212' : ''}${Math.abs(r1(v))}`;
/** Loudness each role is brought to, before the whole is set; and how much it matters that it is heard. */
const LEVEL = { lead: -20, bass: -23, drums: -23, harmony: -25 }, WORTH = { lead: 2, bass: 1.2, drums: 1, harmony: 1 };
const ENSEMBLE = { orchestra: 'an orchestra', choir: 'a choir', quartet: 'a quartet', band: 'a band', solo: 'one player', group: 'a small group' };
const side = (pan) => (Math.abs(pan) < 0.03 ? 'in the middle' : `${Math.round(Math.abs(pan) * 100)}% ${pan < 0 ? 'left' : 'right'}`);
const hz = (f) => (f >= 1000 ? `${r1(f / 1000)} kHz` : `${Math.round(f)} Hz`);

/**
 * Stems as a mix: {samples (pairs), sampleRate, channels: 2, duration, loudness, stems, masking, report}.
 * A stem is {name, instrument, channels, sampleRate} or has `load()` for the last two; `melody`, `volume`,
 * `pan` and `lowest` (a MIDI number) are heeded when they are there. Options: `kind` (seats, hall and
 * loudness go by it), `hall` a name of HALLS or numbers, `target` LUFS, `ceiling` dB, `glue: false`
 * for no compressor, `parts` {name: {gain, pan, distance, eq: [{type, freq, gain, q}], reverb}} which
 * has the last word; `onProgress(share, what)`, and `pause`, awaited between steps so that a page can go on.
 */
export async function mix(stems, options) {
    const o = options || {}, list = stems.slice(), report = [], step = async (share, what) => { if (o.onProgress) o.onProgress(share, what); if (o.pause) await o.pause(); };
    if (!list.length) throw new RangeError('lib/mixdown: there are no stems');
    const kind = o.kind || kindOf(list), manner = MANNERS[kind];
    if (!manner) throw new RangeError(`lib/mixdown: '${kind}' is no kind: ${Object.keys(MANNERS).join(', ')}`);
    const hall = hallNamed(o.hall || manner.hall), target = o.target === undefined ? manner.target : o.target, ceiling = o.ceiling === undefined ? -1 : o.ceiling;
    const say = (s, stem, what, why, before, after) => report.push({ step: s, stem: stem === null ? null : list[stem].name, what, why, before: before === undefined ? null : r1(before), after: after === undefined ? null : r1(after) });
    const loadOf = (s) => { const x = s.load ? s.load() : s; return { channels: x.channels, sampleRate: x.sampleRate }; };

    // ---- each alone
    let rate = 0, frames = 0, windows = null;
    const longest = Math.max(...list.map((s) => s.duration || (s.channels ? s.channels[0].length / s.sampleRate : 0))), about = [];
    for (let i = 0; i < list.length; i++) {
        await step(0.4 * i / list.length, list[i].name);
        const { channels, sampleRate } = loadOf(list[i]);
        if (rate && sampleRate !== rate) throw new RangeError(`lib/mixdown: ${list[i].name} is at ${sampleRate} Hz, the others at ${rate}`);
        rate = sampleRate;
        frames = Math.max(frames, channels[0].length);
        windows = windows || windowsOf(longest || channels[0].length / rate);
        const loud = measureLoudness(channels, rate);
        about.push({ loud: loud.integrated, bands: bandLevels(channels, rate, windows), role: roleOf(list[i], kind), wide: channels.length > 1 });
    }

    // ---- gain staging
    const parts = list.map((s) => (o.parts && o.parts[s.name]) || {}), heard = about.filter((a) => isFinite(a.loud)), mean = heard.reduce((a, x) => a + x.loud, 0) / (heard.length || 1);
    // A solo leads, whatever it is.
    if (!about.some((a) => a.role === 'lead') && kind === 'solo') about[0].role = 'lead';
    about.forEach((a, i) => {
        const played = isFinite(a.loud) ? a.loud - mean : 0, volume = list[i].volume === undefined || list[i].volume === null ? 0 : Math.max(-60, dbOf(list[i].volume)), want = LEVEL[a.role] + Math.max(-6, Math.min(6, played * 0.5)) + volume + (parts[i].gain || 0);
        a.gain = isFinite(a.loud) ? want - a.loud : 0;
        a.bands = a.bands.map((w) => w.map((v) => (v > -100 ? v + a.gain : v)));
        say('gain', i, `${signed(a.gain)} dB`, `${{ lead: 'it has the melody', bass: 'it carries the bass', drums: 'it keeps the time', harmony: 'it accompanies' }[a.role]}${Math.abs(played) > 1 ? `; half of the ${Math.abs(r1(played))} dB it is played ${played > 0 ? 'louder' : 'softer'} than the others is kept` : ''}${volume < -0.5 ? `; its slider asks for ${signed(volume)} dB` : ''}${parts[i].gain ? `; ${signed(parts[i].gain)} dB as asked` : ''}`, a.loud, isFinite(a.loud) ? want : undefined);
    });

    // ---- places
    seats(list, kind).forEach((seat, i) => {
        const a = about[i], given = parts[i].pan !== undefined ? parts[i].pan : list[i].pan;
        Object.assign(a, seat);
        if (given !== undefined && given !== null) { a.pan = Math.max(-1, Math.min(1, given)); a.why = 'as it is set'; a.place = [Math.sin(a.pan * Math.PI / 4) * a.distance, Math.cos(a.pan * Math.PI / 4) * a.distance]; }
        if (parts[i].distance) { const k = parts[i].distance / a.distance; a.distance = parts[i].distance; a.place = a.place.map((v) => v * k); }
        say('place', i, `${side(a.pan)}, ${r1(a.distance)} m away`, a.why);
    });

    // ---- filters
    const weights = about.map((a) => WORTH[a.role]), before = maskingOf(about.map((a) => a.bands), weights);
    about.forEach((a, i) => {
        const low = lowestOf(list[i]);
        a.eq = [];
        if (low > 60) { const freq = Math.round(Math.min(low * 0.7, 250)); a.eq.push({ type: 'highpass', freq }); say('eq', i, `nothing under ${hz(freq)}`, `its lowest note is at ${hz(low)}: what lies under is noise, and room for the bass`); }
    });
    await step(0.42, 'who covers whom');
    const fixed = parts.map((p, i) => (p.eq ? i : -1)).filter((i) => i >= 0);
    if (list.length > 1) for (const c of carve(about.map((a) => a.bands), weights, rate, { skip: fixed })) { about[c.stem].eq.push({ type: c.type, freq: c.freq, gain: c.gain, q: c.q }); say('eq', c.stem, `${signed(c.gain)} dB at ${hz(c.freq)}`, `it covers ${list[c.for].name} there, and has little of its own to lose`); }
    parts.forEach((p, i) => { if (p.eq) { about[i].eq = p.eq.slice(); say('eq', i, p.eq.map((e) => `${e.gain ? `${signed(e.gain)} dB` : e.type} at ${hz(e.freq)}`).join(', ') || 'none', 'as asked'); } });

    // ---- together
    const tail = Math.round(hall.time * 1.1 * rate), n = frames + tail, bus = [new Float32Array(n), new Float32Array(n)], send = [new Float32Array(frames), new Float32Array(frames)], after = [];
    for (let i = 0; i < list.length; i++) {
        await step(0.45 + 0.35 * i / list.length, list[i].name);
        const a = about[i], x = loadOf(list[i]).channels.map((c) => c.slice()), gain = gainOf(a.gain);
        for (const c of x) { for (const e of a.eq) filter(c, biquad(e.type, e.freq, rate, e.gain, e.q)); for (let k = 0; k < c.length; k++) c[k] *= gain; }
        after.push(bandLevels(x, rate, windows));
        // Air takes the treble from what is far away.
        const air = -Math.min(5, Math.max(0, a.distance - 3) * 0.3);
        if (air < -0.3) for (const c of x) filter(c, biquad('highshelf', 7000, rate, air));
        const wet = parts[i].reverb === undefined ? wetAt(hall, a.distance) : parts[i].reverb, w = gainOf(wet), angle = (a.pan + 1) * Math.PI / 4, l = Math.cos(angle), r = Math.sin(angle), len = x[0].length;
        a.wet = wet;
        let mono = x[0];
        if (x.length > 1) {
            // What a sound has of its own width stays, the less the farther off it is.
            mono = new Float32Array(len);
            const own = 0.5 * Math.min(1, 3 / Math.max(1, a.distance));
            for (let k = 0; k < len; k++) { mono[k] = (x[0][k] + x[1][k]) * 0.5 * Math.SQRT2; const s = (x[0][k] - x[1][k]) * own * Math.SQRT1_2 * 2; bus[0][k] += s * 0.5; bus[1][k] -= s * 0.5; }
        }
        for (let k = 0; k < len; k++) { const v = mono[k]; bus[0][k] += v * l; bus[1][k] += v * r; send[0][k] += v * l * w; send[1][k] += v * r * w; }
        reflect(mono, bus, rate, hall, a.place, 0.5);
        say('reverb', i, `${signed(wet)} dB of the ${hall.name || 'hall'}`, parts[i].reverb === undefined ? `${r1(a.distance)} m away${air < -0.3 ? `, for which ${signed(air)} dB is taken from the treble too` : ''}` : 'as asked');
    }
    const masked = maskingOf(after, weights);
    if (list.length > 1) say('masking', null, 'the share of the stems that is lost under the others, in percent', 'measured by bro.ear before the filters and after them', before.whole * 100, masked.whole * 100);

    await step(0.82, 'the hall');
    const room = new Reverb(hall, rate).run(send, n);
    for (let c = 0; c < 2; c++) for (let k = 0; k < n; k++) bus[c][k] += room[c][k];
    say('hall', null, `${hall.name || 'a hall'}, ${hall.time} s`, o.hall ? 'as asked' : `it suits ${ENSEMBLE[kind]}`);

    // ---- the whole
    await step(0.9, 'the whole');
    if (o.glue !== false) {
        const level = Array.from(levels(bus, rate)).filter((v) => v > -70).sort((a, b) => a - b), top = level[Math.floor(level.length * 0.95)];
        if (top !== undefined) {
            const did = compress(bus, rate, { threshold: top - manner.over, ratio: manner.ratio, knee: 6, attack: 0.03, release: 0.3 });
            say('bus', null, `${manner.ratio} to 1 over ${r1(top - manner.over)} dB: ${r1(did.mean)} dB down where it works, ${r1(did.most)} at most`, 'a slow hand on the whole, so that the loud places hold together');
        }
    }
    const loudness = finish(bus, rate, target, ceiling, say);
    fade(bus, rate);
    const samples = new Float32Array(n * 2);
    for (let k = 0; k < n; k++) { samples[2 * k] = bus[0][k]; samples[2 * k + 1] = bus[1][k]; }
    await step(1, 'done');
    return {
        samples, sampleRate: rate, channels: 2, duration: n / rate, kind, hall: hall.name || 'its own', target, loudness, masking: { before: before.whole, after: masked.whole, each: list.map((s, i) => ({ name: s.name, before: before.each[i], after: masked.each[i] })) },
        stems: about.map((a, i) => ({ name: list[i].name, role: a.role, gain: a.gain, pan: a.pan, distance: a.distance, reverb: a.wet, eq: a.eq })), report,
    };
}

/** Loudness to the target, under the ceiling: with a limiter for the last 3 dB, and no further. */
function finish(bus, rate, target, ceiling, say) {
    const first = measureLoudness(bus, rate);
    if (!isFinite(first.integrated)) return { integrated: -Infinity, range: 0, peak: -Infinity };
    // A sample's peak is not the wave's: some room is left for that.
    const top = gainOf(ceiling - 0.4), most = dbOf(top / first.peak) + 3, want = target - first.integrated, gain = Math.min(want, most), scale = (g) => { for (const x of bus) for (let k = 0; k < x.length; k++) x[k] *= g; };
    scale(gainOf(gain));
    let held = limit(bus, rate, top);
    if (held > 0 && gain === want) {
        // The limiter took a little of the loudness.
        const less = target - measureLoudness(bus, rate).integrated;
        if (less > 0.1) { scale(gainOf(Math.min(less, 1))); held = Math.max(held, limit(bus, rate, top)); }
    }
    const between = truePeak(bus);
    if (between > gainOf(ceiling)) scale(gainOf(ceiling) / between);
    const last = measureLoudness(bus, rate), peak = Math.min(ceiling, dbOf(between));
    say('loudness', null, `to ${r1(last.integrated)} LUFS, its peak at ${r1(peak)} dB${held > 0.05 ? `, held down there by ${r1(held)} dB at most` : ''}`, last.integrated < target - 0.5 ? `${target} was the target; more would have flattened its peaks` : `${target} is the target`, first.integrated, last.integrated);
    return { integrated: last.integrated, range: last.range, peak, limited: held };
}
function fade([l, r], rate) { const n = Math.min(l.length, Math.round(rate * 0.15)); for (let i = 0; i < n; i++) { const g = i / n; l[l.length - 1 - i] *= g; r[r.length - 1 - i] *= g; } }

/** A score as a mix: the options of `stemsOf` and of `mix`. */
export const mixScore = async (score, options) => mix(stemsOf(score, options), Object.assign({}, options, { parts: options && options.mix }));

/** A mix's report as lines to read. */
export const told = (m) => [`For ${ENSEMBLE[m.kind]}, in ${m.hall === 'its own' ? 'a hall of its own' : `the ${m.hall}`}.`, ...m.report.map((x) => `${x.step}${x.stem ? `, ${x.stem}` : ''}: ${x.what}${x.before !== null && x.after !== null ? ` (${x.before} to ${x.after})` : ''}; ${x.why}.`)].join('\n');
