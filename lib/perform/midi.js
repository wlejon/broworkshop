// midi.js — a performance for other programs: a MIDI file whose bars stay where the bar
// lines are, the rubato being its tempo track, and the curves on their own.

const S = bro.score;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Quarters for seconds, along a tempo of one step for each quarter. */
function gridOf(p) {
    const times = [];
    for (let q = 0; q <= Math.ceil(p.quarters); q++) times.push(q && p.timeAt(q) <= times[q - 1] ? times[q - 1] + 1e-3 : p.timeAt(q));
    if (times.length < 2) times.push(times[0] + 0.5);
    const last = times.length - 1;
    return { times, at: (t) => { if (t <= times[0]) return 0; let lo = 0, hi = last - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (times[m] <= t) lo = m; else hi = m - 1; } return lo + (t - times[lo]) / (times[lo + 1] - times[lo]); } };
}

/** The curves of a performance: {tempo: [{time, quarter, bpm}], parts: [{name, expression, pedal}]}, the last two [{time, value}]. */
export function automation(score, performance) {
    const of = (part, number) => performance.controls.filter((c) => c.part === part && c.number === number).map((c) => ({ time: c.time, value: c.value }));
    return { tempo: performance.tempos.map((t) => Object.assign({}, t)), parts: score.parts.map((p, i) => ({ name: p.name, expression: of(i, 11), pedal: of(i, 64) })) };
}

/** A Standard MIDI file as bytes: notes, pedal, expression, volume, place, lyrics, tempo, times and keys. */
export function toMidi(score, performance, options) {
    const { ppq = 960 } = options || {}, grid = gridOf(performance), tick = (t) => Math.max(0, Math.round(grid.at(t) * ppq)), tracks = [], encoder = new TextEncoder();
    const vlq = (v) => { const a = [v & 127]; while ((v = Math.floor(v / 128)) > 0) a.unshift((v & 127) | 128); return a; }, text = (type, s) => { const b = [...encoder.encode(s)]; return [0xff, type, ...vlq(b.length), ...b]; };
    const finish = (events) => {
        events.sort((a, b) => a.tick - b.tick || a.order - b.order);
        const out = [];
        let at = 0;
        for (const e of events) { for (const x of vlq(Math.max(0, e.tick - at))) out.push(x); for (const x of e.data) out.push(x); at = Math.max(at, e.tick); }
        out.push(0, 0xff, 0x2f, 0);
        return out;
    };
    const first = score.title ? [{ tick: 0, order: 0, data: text(3, score.title) }] : [];
    for (let q = 0; q + 1 < grid.times.length; q++) { const u = clamp(Math.round((grid.times[q + 1] - grid.times[q]) * 1e6), 1, 0xffffff); first.push({ tick: q * ppq, order: 2, data: [0xff, 0x51, 3, u >> 16, (u >> 8) & 255, u & 255] }); }
    let time = '', key = '';
    for (const b of performance.bars) {
        const bar = score.bars[b.bar], beats = bar.time.beats.reduce((x, y) => x + y, 0), at = Math.round(b.quarter * ppq), t = `${beats}/${bar.time.unit}`, k = `${bar.key.fifths}${bar.key.mode}`;
        if (t !== time) first.push({ tick: at, order: 1, data: [0xff, 0x58, 4, beats, Math.log2(bar.time.unit), 24, 8] });
        if (k !== key) first.push({ tick: at, order: 1, data: [0xff, 0x59, 2, bar.key.fifths & 255, bar.key.mode === 'minor' ? 1 : 0] });
        time = t;
        key = k;
    }
    tracks.push(finish(first));
    let free = 0;
    score.parts.forEach((part, i) => {
        const channel = part.percussion ? 9 : (free % 16 === 9 && free++, free++ % 16), events = [{ tick: 0, order: 0, data: text(3, part.name) }];
        if (!part.percussion) events.push({ tick: 0, order: 1, data: [0xc0 | channel, part.program & 127] });
        events.push({ tick: 0, order: 1, data: [0xb0 | channel, 7, clamp(Math.round(100 * Math.sqrt(part.volume)), 0, 127)] });
        if (part.pan !== null && part.pan !== undefined) events.push({ tick: 0, order: 1, data: [0xb0 | channel, 10, clamp(Math.round(64 + 63 * part.pan), 0, 127)] });
        for (const n of performance.notes) if (n.part === i) { const on = tick(n.time); events.push({ tick: on, order: 4, data: [0x90 | channel, n.midi, clamp(Math.round(n.velocity), 1, 127)] }, { tick: Math.max(on + 1, tick(n.time + n.duration)), order: 3, data: [0x80 | channel, n.midi, 64] }); }
        for (const c of performance.controls) if (c.part === i) events.push({ tick: tick(c.time), order: 2, data: [0xb0 | channel, c.number, clamp(Math.round(c.value), 0, 127)] });
        for (const l of performance.lyrics) if (l.part === i) events.push({ tick: tick(l.time), order: 2, data: text(5, l.text) });
        tracks.push(finish(events));
    });
    const out = new Uint8Array(tracks.reduce((s, t) => s + 8 + t.length, 14));
    let at = 0;
    const put = (...v) => { for (const x of v) out[at++] = x; }, chunk = (name, n) => { for (const c of name) put(c.charCodeAt(0)); put((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255); };
    chunk('MThd', 6);
    put(0, 1, tracks.length >> 8, tracks.length & 255, ppq >> 8, ppq & 255);
    for (const t of tracks) { chunk('MTrk', t.length); out.set(t, at); at += t.length; }
    return out;
}

/** The same, written to a file. */
export function writeMidi(score, performance, path, options) { require('fs').writeFileSync(path, toMidi(score, performance, options)); return path; }

/** How a performance lies against the written time, measured: for tests, and to compare two of them. Lateness in milliseconds, tempo in beats a minute. */
export function measured(score, performance) {
    const stats = (l) => { const mean = l.reduce((a, b) => a + b, 0) / (l.length || 1); return { count: l.length, mean, sd: Math.sqrt(l.reduce((a, b) => a + (b - mean) ** 2, 0) / (l.length || 1)) }; }, plain = performance.notes.filter((n) => !n.grace && !(n.event.ornaments || []).length && !n.event.arpeggio && !n.event.tremolo && !n.event.notes.some((x) => S.midiOf(x) !== n.midi && n.event.notes.length === 1));
    const late = (n) => (n.time - performance.timeAt(n.written)) * 1000, inner = performance.tempos.slice(0, -1).map((t) => t.bpm);
    return { late: stats(plain.map(late)), parts: score.parts.map((_, i) => stats(plain.filter((n) => n.part === i).map(late))), melody: stats(plain.filter((n) => n.leads).map(late)), rest: stats(plain.filter((n) => !n.leads).map(late)), tempo: Object.assign(stats(inner), { low: Math.min(...inner), high: Math.max(...inner) }), loud: { melody: stats(plain.filter((n) => n.leads).map((n) => n.velocity)), rest: stats(plain.filter((n) => !n.leads).map((n) => n.velocity)) } };
}
