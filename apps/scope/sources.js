// apps/scope/sources.js — recordings: sound files, tables of measurements, the
// microphone, and examples made up here. Each is samples at an even rate,
// with what they came from kept beside them.

import { decodeAudioFile } from '/lib/kit/audio.js';
import { frame } from '/lib/frame/table.js';
import { loadTable } from '/lib/frame/io.js';
import { Random } from '/lib/frame/random.js';
import { evenly, readSamples, resampleTo } from '/lib/signal/index.js';
import { vibration } from '/lib/signal/examples/bearing.js';
import { runup } from '/lib/signal/examples/runup.js';
import { parseWav } from './wav.js';

export const SOUNDS = 'wav;flac;mp3;ogg;opus', TABLES = 'csv;tsv;txt;json;jsonl;parquet;arrow';
const baseName = (p) => p.split(/[\\/]/).pop();

/**
 * Samples `x` at `rate`: shown, filtered and heard. `raw` { t, x } is what was read, faults and all, for study; `sound` says it is one.
 * What was recorded along with it is in `table`, or in `tracks` ({ name: samples }) at the same rate.
 */
export class Recording {
    constructor({ name, x, rate, unit = '', sound = false, table = null, tracks = null, column = null, raw = null, gaps = 0 }) {
        Object.assign(this, { name, x, rate, unit, sound, table, tracks, column, raw, gaps });
        this.seconds = x.length / rate;
    }
    /** The columns of numbers there are, but the times; or the tracks. */
    get columns() { if (this.tracks) return Object.keys(this.tracks); if (!this.table) return []; const time = timeOf(this.table); return this.table.schema.filter((c) => ['f64', 'f32', 'i32'].includes(c.type) && c.name !== time).map((c) => c.name); }
    pick(column) { return this.tracks ? new Recording({ ...this, x: this.other(column), column }) : ofTable(this.table, this.name, column); }
    /** Another column at the same times as x: a plant's input, a second microphone, a pickup. */
    other(column) {
        if (!this.columns.includes(column)) throw new Error(`there is no column "${column}"${this.columns.length ? `; there are ${this.columns.join(', ')}` : ' beside the signal'}`);
        return this.tracks ? this.tracks[column] : ofTable(this.table, this.name, column).x;
    }
    /** With a second recording beside it, begun at the same time and brought to its rate. */
    beside(two) {
        const own = this.column || this.name, name = two.name === own ? `${two.name}, the second` : two.name, y = Math.abs(two.rate / this.rate - 1) < 1e-9 ? two.x : resampleTo(two.x, two.rate, this.rate).x, n = Math.min(this.x.length, y.length);
        return new Recording({ name: this.name, x: this.x.subarray(0, n), rate: this.rate, unit: this.unit, sound: this.sound && two.sound, tracks: { [own]: this.x.subarray(0, n), [name]: y.subarray(0, n) }, column: own });
    }
    /** What lies from `a` to `b` seconds, as study takes it. */
    part(a, b) {
        if (!this.raw || !this.raw.t) return { x: this.x.subarray(Math.max(0, Math.floor(a * this.rate)), Math.min(this.x.length, Math.ceil(b * this.rate))), rate: this.rate };
        const t = [], x = [];
        for (let i = 0; i < this.raw.t.length; i++) if (!(this.raw.t[i] < a || this.raw.t[i] > b)) { t.push(this.raw.t[i]); x.push(this.raw.x[i]); }
        return { t, x };
    }
}

const timeOf = (table) => { const c = table.schema.find((q) => q.type === 'date') || table.schema.find((q) => ['f64', 'f32', 'i32'].includes(q.type) && /^(t|time|seconds?|timestamp)\b/i.test(q.name)); return c && c.name; };

/** One column of a table; its times begin at 0. Without times samples are a second apart. */
export function ofTable(table, name, column) {
    const r = readSamples(table, { value: column });
    let first = 0;
    if (r.t) { first = r.t.find(Number.isFinite) ?? 0; r.t = r.t.map((v) => v - first); }
    const e = evenly(r.t || Float64Array.from(r.x, (_, i) => i), r.x);
    return new Recording({ name, x: e.x, rate: e.rate, table, column: r.name, raw: { t: r.t, x: r.x }, gaps: e.gaps.length });
}

/** A file of either kind, by its ending. */
export async function openFile(path) {
    const name = baseName(path);
    if (new RegExp(`\\.(${SOUNDS.replace(/;/g, '|')})$`, 'i').test(path)) {
        const file = /\.wav$/i.test(path) ? require('fs').readFileSync(path) : null, wav = file && parseWav(new Uint8Array(file.buffer || file, file.byteOffset || 0, file.byteLength ?? file.length));
        if (wav) {
            const { channels, rate } = wav, names = channels.length === 2 ? ['left', 'right'] : channels.map((_, i) => `channel ${i + 1}`);
            return new Recording({ name, x: channels[0], rate, sound: true, ...(channels.length > 1 ? { tracks: Object.fromEntries(channels.map((x, i) => [names[i], x])), column: names[0] } : {}) });
        }
        // What is packed comes as one channel at the rate the engine plays at.
        const d = decodeAudioFile(path);
        if (!d) throw new Error(`${name} cannot be read as sound`);
        return new Recording({ name, x: d.pcm, rate: d.rate, sound: true });
    }
    return ofTable(await loadTable(path), name);
}

/** A string plucked over and over, with 50 Hz hum and hiss: something to filter by ear. */
function hummed() {
    const rate = 44100, n = rate * 6, x = new Float32Array(n), r = new Random(3), notes = [196, 246.94, 293.66, 392, 329.63, 293.66, 246.94, 220];
    for (let k = 0; k < 12; k++) {
        const f = notes[k % notes.length], from = Math.floor(k * 0.5 * rate);
        for (let i = from; i < Math.min(n, from + 2 * rate); i++) { const s = (i - from) / rate; let v = 0; for (let h = 1; h <= 8; h++) v += (Math.sin(2 * Math.PI * f * h * s) * Math.exp(-s * (1.5 + h))) / h; x[i] += 0.16 * v * Math.min(1, s * 400); }
    }
    for (let i = 0; i < n; i++) { const s = i / rate; x[i] += 0.05 * Math.sin(2 * Math.PI * 50 * s) + 0.025 * Math.sin(2 * Math.PI * 150 * s + 1) + 0.012 * r.normal(); }
    return new Recording({ name: 'plucked string, with hum', x, rate, sound: true });
}
function heated() {
    const r = new Random(5), n = 900, dt = 2, t = new Float64Array(n), heat = new Float64Array(n), temperature = new Float64Array(n);
    let a = 20, on = 0;
    for (let i = 0; i < n; i++) {
        if (i % 25 === 0) on = r.uniform() < 0.5 ? 0 : 60;
        t[i] = i * dt; heat[i] = on;
        temperature[i] = a + 0.05 * r.normal();
        // First order with 90 s and half a degree to the watt; the heater's own answer comes 10 s late.
        const u = i >= 5 ? heat[i - 5] : 0;
        a += (1 - Math.exp(-dt / 90)) * (20 + 0.5 * u - a);
    }
    return ofTable(frame({ time: t, temperature, heat }), 'heater and temperature', 'temperature');
}
/** Claps heard by two microphones 0.2 m apart, from 30 degrees to the left: 14 samples later at the right. */
function clapped() {
    const rate = 48000, n = 4 * rate, late = 14, r = new Random(9), clap = new Float64Array(n), left = new Float32Array(n), right = new Float32Array(n);
    for (let from = 6000; from < n; from += 11000 + Math.floor(9000 * r.uniform())) for (let i = from; i < Math.min(n, from + 6000); i++) clap[i] += 0.3 * r.normal() * Math.exp(-(i - from) / 700);
    for (let i = 0; i < n; i++) { left[i] = clap[i] + 0.004 * r.normal() + 0.02 * Math.sin((2 * Math.PI * 50 * i) / rate); right[i] = (i >= late ? 0.8 * clap[i - late] : 0) + 0.004 * r.normal(); }
    return new Recording({ name: 'claps, two microphones', x: left, rate, sound: true, tracks: { left, right }, column: 'left' });
}
function spedUp() { const m = runup(); return new Recording({ name: 'machine speeding up', x: m.x, rate: m.rate, unit: 'g', tracks: { vibration: m.x, pickup: m.tacho }, column: 'vibration' }); }
export const SAMPLES = [
    { id: 'claps', title: 'Claps, two microphones 0.2 m apart', make: clapped },
    { id: 'runup', title: 'Machine speeding up, with a pickup', make: spedUp },
    { id: 'string', title: 'Plucked string, with hum', make: hummed },
    { id: 'bearing', title: 'Vibration of a bearing', make: () => { const v = vibration(); return new Recording({ name: 'vibration of a bearing', x: v.x, rate: v.rate, unit: 'g' }); } },
    { id: 'heater', title: 'Heater and temperature', make: heated },
];
