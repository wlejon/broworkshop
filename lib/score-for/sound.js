// sound.js — a layered piece as sound: every layer of every section rendered once, and what a
// Director says played by Web Audio, live or into a buffer.
//
//   const sounds = await prepare(piece);
//   const music = play(piece, sounds, { context });          // in a game
//   music.intensity = 0.6; music.go('view'); music.sting('found');
//   const buffer = await rendered(piece, sounds, [{ at: 0, intensity: 0.2 }, { at: 9, go: 'view' }], 40);

import { gainOf, measureLoudness } from '/lib/film/loudness.js';
import { Reverb, hallNamed, seats, stemsOf } from '/lib/mixdown/index.js';
import { perform } from '/lib/perform/index.js';
import { Director } from './game.js';

const S = bro.score, STEADY = { from: 'ensemble', rubato: 0, pause: 0, linger: 0, final: 0 };

/**
 * The sounds of a piece: {sampleRate, loops: Map('section/part' -> {channels}), stings:
 * Map('name/chord' -> {channels}), pans}. A layer is as loud in every section as it is
 * played there; `level` LUFS is where the loudest section of each lies, before its own
 * `gain`. `pause` is awaited between steps, for a page to go on; `onProgress(share, what)`.
 */
export async function prepare(piece, options) {
    const o = Object.assign({ sampleRate: 48000, level: -26, stingers: -23 }, options), rate = o.sampleRate, loops = new Map(), stings = new Map(), found = new Map(), count = piece.sections.length + piece.stingers.length;
    let done = 0;
    const step = async (what) => { if (o.onProgress) o.onProgress(done++ / count, what); if (o.pause) await o.pause(); };
    for (const s of piece.sections) {
        await step(s.name);
        const score = S.Score.fromJSON(s.score);
        for (const stem of stemsOf(score, { performance: perform(score, { style: STEADY, seed: o.seed || 1 }), sampleRate: rate, soundfont: o.soundfont })) {
            const { channels } = stem.load(), loud = measureLoudness(channels, rate).integrated;
            loops.set(`${s.name}/${stem.name}`, { channels, loud });
            if (!found.has(stem.name)) found.set(stem.name, { name: stem.name, instrument: stem.instrument, loud: -Infinity });
            const f = found.get(stem.name);
            f.loud = Math.max(f.loud, loud);
        }
    }
    const scaled = (channels, db) => { const g = gainOf(db); for (const c of channels) for (let i = 0; i < c.length; i++) c[i] *= g; return channels; };
    for (const [id, l] of loops) { const part = id.slice(id.indexOf('/') + 1), { loud } = found.get(part); if (isFinite(loud)) scaled(l.channels, o.level - loud + piece.layers.find((x) => x.part === part).gain); }
    for (const s of piece.stingers) {
        await step(s.name);
        for (const chord of Object.keys(s.each)) {
            const score = S.Score.fromJSON(s.each[chord].score), [stem] = stemsOf(score, { performance: perform(score, { style: STEADY, seed: 1 }), sampleRate: rate, soundfont: o.soundfont }), { channels } = stem.load(), loud = measureLoudness(channels, rate).integrated;
            stings.set(`${s.name}/${chord}`, { channels: scaled(channels, (isFinite(loud) ? o.stingers - loud : 0) + s.gain) });
        }
    }
    const list = [...found.values()], places = seats(list, 'group');
    return { sampleRate: rate, loops, stings, pans: new Map(list.map((f, i) => [f.name, places[i].pan])) };
}

/** Plays a Director's events on an AudioContext, `t0` being the piece's beginning on its clock. Into `output`. */
export class Stage {
    constructor(piece, sounds, context, options) {
        const o = Object.assign({ hall: 'chamber', wet: -13 }, options);
        Object.assign(this, { piece, sounds, context, layers: new Map(), playing: [], buffers: new Map(), output: context.createGain() });
        const hall = hallNamed(o.hall), tail = new Reverb(hall, context.sampleRate).run([Float32Array.of(1), Float32Array.of(0.6)], Math.round(context.sampleRate * hall.time)), ir = context.createBuffer(2, tail[0].length, context.sampleRate);
        tail.forEach((c, i) => ir.copyToChannel(c, i));
        this.send = context.createGain();
        this.send.gain.value = gainOf(o.wet);
        const room = context.createConvolver();
        room.normalize = false;
        room.buffer = ir;
        this.send.connect(room);
        room.connect(this.output);
        for (const l of piece.layers) {
            const gain = context.createGain(), pan = context.createStereoPanner();
            gain.gain.value = 0;
            pan.pan.value = sounds.pans.get(l.part) || 0;
            gain.connect(pan);
            pan.connect(this.output);
            pan.connect(this.send);
            this.layers.set(l.part, { gain, was: 0 });
        }
    }
    bufferOf(sound) {
        if (!this.buffers.has(sound)) {
            const b = this.context.createBuffer(sound.channels.length, sound.channels[0].length, this.sounds.sampleRate);
            sound.channels.forEach((c, i) => b.copyToChannel(c, i));
            this.buffers.set(sound, b);
        }
        return this.buffers.get(sound);
    }
    take(events, t0) {
        const { context } = this;
        for (const e of events) {
            const at = Math.max(t0 + e.time, context.currentTime);
            if (e.kind === 'layer') {
                const l = this.layers.get(e.part);
                l.gain.gain.setValueAtTime(l.was, at);
                if (e.over) l.gain.gain.linearRampToValueAtTime(e.gain, at + e.over); else l.gain.gain.setValueAtTime(e.gain, at);
                l.was = e.gain;
            } else if (e.kind === 'section') {
                // What was playing rings on for a moment and is gone.
                for (const p of this.playing) { p.fade.gain.setValueAtTime(1, at); p.fade.gain.linearRampToValueAtTime(0, at + 0.6); p.source.stop(at + 0.65); }
                this.playing = [];
                for (const [part, layer] of this.layers) {
                    const loop = this.sounds.loops.get(`${e.section}/${part}`);
                    if (!loop) continue;
                    const source = context.createBufferSource(), fade = context.createGain();
                    source.buffer = this.bufferOf(loop);
                    source.connect(fade);
                    fade.connect(layer.gain);
                    source.start(at);
                    this.playing.push({ source, fade });
                }
            } else {
                const sound = this.sounds.stings.get(`${e.name}/${e.chord}`), source = context.createBufferSource();
                source.buffer = this.bufferOf(sound);
                source.connect(this.output);
                source.connect(this.send);
                source.start(at);
            }
        }
    }
    stop(over) {
        const now = this.context.currentTime, g = this.output.gain;
        g.setValueAtTime(g.value, now);
        g.linearRampToValueAtTime(0, now + over);
        for (const p of this.playing) p.source.stop(now + over + 0.05);
        this.playing = [];
    }
}

/**
 * The music of a game, playing: set `intensity`, call `go(section)` and `sting(name)`,
 * `stop(seconds)` to fade it out. `context` is an AudioContext, `output` a node it goes to.
 * What is asked for is heard at the next bar or beat that is more than `ahead` seconds away.
 */
export function play(piece, sounds, options) {
    const o = Object.assign({ ahead: 0.25 }, options), { context } = o, director = new Director(piece, o), stage = new Stage(piece, sounds, context, o), t0 = context.currentTime + 0.1;
    stage.output.connect(o.output || context.destination);
    const pump = () => stage.take(director.until(context.currentTime - t0 + o.ahead), t0), timer = setInterval(pump, 60);
    pump();
    return {
        director, stage,
        get intensity() { return director.intensity; }, set intensity(v) { director.intensity = v; },
        get section() { return director.section.name; },
        go(name) { director.go(name); return this; }, sting(name) { director.sting(name); return this; },
        stop(over = 1.5) { clearInterval(timer); stage.stop(over); },
    };
}

/** What a game would hear: `story` [{at (seconds), intensity, go, sting}], as an AudioBuffer of so many seconds. Nothing is played. */
export async function rendered(piece, sounds, story, seconds, options) {
    const context = new OfflineAudioContext(2, Math.round(seconds * sounds.sampleRate), sounds.sampleRate), stage = new Stage(piece, sounds, context, options), director = new Director(piece, options);
    stage.output.connect(context.destination);
    stage.take(staged(director, story, seconds), 0);
    return context.startRendering();
}
/** The events of a story: each thing asked for when its time comes. */
export function staged(director, story, seconds) {
    const events = [], list = story.slice().sort((a, b) => a.at - b.at);
    for (const s of list) {
        // Up to just before it, so that what is asked at a beat is heard at that beat.
        if (s.at > 0) events.push(...director.until(Math.min(seconds, s.at) - 1e-6));
        if (s.intensity !== undefined) director.intensity = s.intensity;
        if (s.go) director.go(s.go);
        if (s.sting) director.sting(s.sting);
    }
    return events.concat(director.until(seconds - 1e-6));
}
