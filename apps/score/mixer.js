// mixer.js — the piece mixed: the parts in a hall, balanced, at the loudness asked for,
// with what was done to each; heard, and written as a WAV.

import { audioContext, saveWav } from '/lib/kit/audio.js';
import { clear, h } from '/lib/kit/dom.js';
import { HALLS, MANNERS, kindOf, mix, stemsOf } from '/lib/mixdown/index.js';
import { focusKept } from './tools.js';

const path = require('path');
const title = (n) => n[0].toUpperCase() + n.slice(1), signed = (v) => `${v > 0 ? '+' : v < 0 ? '\u2212' : ''}${Math.abs(Math.round(v * 10) / 10)}`;

/** A mix being played, with what the page and the transport ask of a playback. */
export class Recording {
    constructor(result, performance, from) {
        Object.assign(this, { result, performance, stopped: false, duration: result.duration });
        this.ended = new Promise((resolve) => { this.finish = resolve; });
        const { samples, sampleRate } = result, n = samples.length >> 1, audio = audioContext(), left = new Float32Array(n), right = new Float32Array(n);
        for (let i = 0; i < n; i++) { left[i] = samples[2 * i]; right[i] = samples[2 * i + 1]; }
        this.buffer = audio.createBuffer(2, n, sampleRate);
        this.buffer.copyToChannel(left, 0);
        this.buffer.copyToChannel(right, 1);
        this.start(from || 0);
    }
    start(from) {
        const audio = audioContext(), source = audio.createBufferSource();
        if (audio.state === 'suspended') audio.resume();
        this.when = audio.currentTime + 0.03;
        this.from = Math.max(0, Math.min(this.duration - 0.01, from));
        source.buffer = this.buffer;
        source.connect(audio.destination);
        source.onended = () => { if (this.source === source) this.stop(); };
        this.source = source;
        source.start(this.when, this.from);
    }
    hush() { const s = this.source; this.source = null; if (s) { try { s.stop(); } catch (_) { /* it has ended */ } s.disconnect(); } }
    get position() { return Math.max(0, Math.min(this.duration, this.from + Math.max(0, audioContext().currentTime - this.when))); }
    seek(to) { if (!this.stopped) { this.hush(); this.start(to); } }
    /** What is mixed already has no sliders. */
    mix() {}
    stop() { if (this.stopped) return; this.stopped = true; this.hush(); this.finish(this); }
}

export class Mixer {
    constructor(host, app) {
        this.host = host;
        this.app = app;
        this.result = null;
        this.busy = null;
    }
    get open() { return !this.host.hidden; }
    toggle(on) { this.host.hidden = on === undefined ? this.open : !on; if (this.open) this.draw(); }
    /** Another score, or another way to play it: the mix is of the old one. */
    changed() { this.busy = null; this.result = null; if (this.open) this.draw(); }

    /** Mixes the parts that are heard. Gives the result, or null when it was given up. */
    async run() {
        const { app } = this, { score } = app.edit, { performance } = app.how, { hall, target } = app.prefs.data, mine = this.busy = { share: 0, what: '' };
        const parts = score.parts.map((_, i) => i).filter((i) => app.player.heard(score.parts[i]) && score.parts[i].volume > 0), stems = stemsOf(score, { performance, soundfont: app.player.soundfont || undefined, parts });
        this.result = null;
        app.player.stop();
        this.draw();
        const over = {}, pause = () => new Promise((resolve, reject) => { setTimeout(() => (this.busy === mine ? resolve() : reject(over)), 0); });
        try {
            if (!stems.length) throw new Error('There is nothing to be heard');
            const result = await mix(stems, { hall: HALLS[hall] ? hall : undefined, target: target || undefined, pause, onProgress: (share, what) => { mine.share = share; mine.what = what; this.progress(); } });
            if (this.busy !== mine) return null;
            this.result = result;
            this.performance = performance;
        } catch (e) { if (e === over) return null; this.busy = null; this.draw(); throw e; }
        this.busy = null;
        this.draw();
        return this.result;
    }
    progress() { const bar = this.host.querySelector('.progress i'), what = this.host.querySelector('.doing'); if (bar && this.busy) { bar.style.width = `${Math.round(this.busy.share * 100)}%`; what.textContent = this.busy.what; } }

    draw() { const refocus = focusKept(this.host); this.fill(); refocus(); }
    fill() {
        const { host, app, result, busy } = this, { data } = app.prefs, heard = app.edit.score.parts.filter((p) => app.player.heard(p)), manner = MANNERS[heard.length ? kindOf(heard) : 'solo'];
        clear(host);
        const hall = h('select', { 'aria-label': 'Hall' }, h('option', { value: '' }, `${title(manner.hall)} (suggested)`), ...Object.keys(HALLS).map((k) => h('option', { value: k }, title(k))));
        hall.value = HALLS[data.hall] ? data.hall : '';
        hall.addEventListener('change', () => { app.prefs.set({ hall: hall.value }); app.player.stop(); this.changed(); });
        const target = h('select', { 'aria-label': 'Loudness' }, h('option', { value: '0' }, `${manner.target} LUFS (suggested)`), ...[[-14, 'streaming'], [-16, 'podcast'], [-18, ''], [-23, 'broadcast']].map(([v, name]) => h('option', { value: String(v) }, `${v} LUFS${name ? `, ${name}` : ''}`)));
        target.value = String(data.target || 0);
        target.addEventListener('change', () => { app.prefs.set({ target: Number(target.value) }); app.player.stop(); this.changed(); });
        host.append(h('div.line.named', null, h('span', null, 'Hall'), hall), h('div.line.named', null, h('span', null, 'Loudness'), target));
        if (busy) { host.append(h('div.progress', null, h('i')), h('div.line', null, h('span.doing'), h('button.small-text', { onclick: () => this.changed() }, 'Stop'))); this.progress(); return; }
        if (!result) { host.append(h('div.line', null, h('button.go', { onclick: () => app.run('mixNow') }, 'Make the recording'))); return; }
        host.append(h('div.line', null, h('button.go', { onclick: () => app.attempt(() => app.player.playMix(result, this.performance, null)) }, 'Play it'), h('button', { onclick: () => app.attempt(() => this.saveDialog()) }, 'Save as WAV…')));
        host.append(h('div.why', null, `${result.loudness.integrated.toFixed(1)} LUFS, peak ${signed(result.loudness.peak)} dB${result.stems.length > 1 ? `, masking ${Math.round(result.masking.before * 100)}% to ${Math.round(result.masking.after * 100)}%` : ''}`));
        result.stems.forEach((s) => host.append(this.stem(s, result)));
        for (const r of result.report.filter((x) => !x.stem && x.step !== 'masking')) host.append(h('div.why', { title: r.why }, `${title(r.step)}: ${r.what}`));
    }
    /** One part: where it stands from left to right, how much was given or taken, and the rest under it. */
    stem(s, result) {
        const why = result.report.filter((r) => r.stem === s.name && r.step === 'eq');
        return h('div.stem', { title: result.report.filter((r) => r.stem === s.name).map((r) => `${title(r.step)}: ${r.what}; ${r.why}`).join('\n') },
            h('div.line', null, h('span.what', null, s.name), h('span.number', null, `${signed(s.gain)} dB`)), h('div.place', null, h('i', { style: { left: `${Math.round(50 + s.pan * 48)}%` } })), ...why.map((r) => h('div.why', null, r.what)));
    }
    save(file) { const { samples, sampleRate } = this.result, to = saveWav(samples, sampleRate, { path: file, channels: 2 }); if (!to) throw new Error(`${path.basename(file)} could not be written`); this.app.say(`Wrote ${path.basename(to)}`); return to; }
    async saveDialog() {
        const name = (this.app.edit.score.title || 'Untitled').replace(/[\\/:*?"<>|]/g, ' ').trim(), file = await showSaveFileDialogAsync('WAV audio|wav', `${name}.wav`);
        if (file && this.result) this.save(file);
    }
}
