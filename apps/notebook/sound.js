// sound.js: a sound made by a cell. It is only ever heard when its button is pressed.

import { clipPlayer } from '/lib/kit/audio.js';

const LONGEST = 600;   // seconds

/** Samples of one channel, or two interleaved; never louder than full scale. */
export class Sound {
    constructor(samples, rate, channels = 1) {
        this.rate = rate; this.channels = channels;
        let top = 0;
        for (const v of samples) { if (!Number.isFinite(v)) throw new TypeError('a sound has a sample that is no number'); if (v > top) top = v; else if (-v > top) top = -v; }
        this.peak = top;
        this.samples = top > 1 ? samples.map((v) => v / top) : samples;
    }
    get seconds() { return this.samples.length / this.channels / this.rate; }

    /** The lowest and highest sample in each of n parts. */
    outline(n) {
        const { samples: s } = this, out = new Float32Array(2 * n);
        for (let i = 0; i < n; i++) {
            const from = Math.floor((i * s.length) / n), to = Math.max(from + 1, Math.floor(((i + 1) * s.length) / n));
            let lo = Infinity, hi = -Infinity;
            for (let k = from; k < to && k < s.length; k++) { if (s[k] < lo) lo = s[k]; if (s[k] > hi) hi = s[k]; }
            out[2 * i] = lo === Infinity ? 0 : lo; out[2 * i + 1] = hi === -Infinity ? 0 : hi;
        }
        return out;
    }

    /** A 16-bit WAV file. */
    wav() {
        const { samples: s, rate, channels } = this, out = new Uint8Array(44 + 2 * s.length), v = new DataView(out.buffer), word = (at, w) => { for (let i = 0; i < 4; i++) out[at + i] = w.charCodeAt(i); };
        word(0, 'RIFF'); v.setUint32(4, 36 + 2 * s.length, true); word(8, 'WAVE'); word(12, 'fmt ');
        v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, channels, true); v.setUint32(24, rate, true);
        v.setUint32(28, rate * channels * 2, true); v.setUint16(32, channels * 2, true); v.setUint16(34, 16, true);
        word(36, 'data'); v.setUint32(40, 2 * s.length, true);
        for (let i = 0; i < s.length; i++) v.setInt16(44 + 2 * i, Math.round(s[i] * 32767), true);
        return out;
    }
}

/**
 * `sound((t) => Math.sin(2 * Math.PI * 440 * t), { seconds: 2 })`: a function of time in seconds that
 * gives a sample, or [left, right]; or samples there already. `fade`: seconds in which it comes and goes.
 */
export function sound(source, { seconds = 1, rate = 44100, fade = 0.005 } = {}) {
    if (!(rate >= 3000 && rate <= 192000)) throw new RangeError(`a rate of ${rate} samples a second is out of range`);
    if (typeof source !== 'function') {
        if (!source || !(source.length > 0)) throw new TypeError('sound(f, { seconds }) takes a function of time, or samples');
        return new Sound(Float32Array.from(source), rate);
    }
    if (!(seconds > 0 && seconds <= LONGEST)) throw new RangeError(`a sound lasts from 0 to ${LONGEST} seconds`);
    const n = Math.max(1, Math.round(seconds * rate)), two = Array.isArray(source(0)), c = two ? 2 : 1, out = new Float32Array(n * c), soft = Math.min(n / 2, fade * rate);
    for (let i = 0; i < n; i++) {
        const v = source(i / rate), g = soft > 0 ? Math.min(1, i / soft, (n - 1 - i) / soft) : 1;
        if (two) { out[2 * i] = v[0] * g; out[2 * i + 1] = v[1] * g; } else out[i] = v * g;
    }
    return new Sound(out, rate, c);
}

export function base64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 24576) s += btoa(String.fromCharCode(...bytes.subarray(i, i + 24576)));
    return s;
}

let player = null, playing = null;
/** Silence. */
export function stopSound() { if (playing) playing.stop(); }

/** A button and the shape of the sound, which is also where to click for a place in it. */
export function soundElement(snd, width = 420) {
    const el = document.createElement('div'), button = document.createElement('button'), wave = document.createElement('canvas'), length = document.createElement('span');
    el.className = 'sound'; button.className = 'play'; length.className = 'dim';
    button.type = 'button';
    length.textContent = `${Number(snd.seconds.toPrecision(3))} s${snd.peak > 1 ? ', made quieter to fit' : ''}`;
    drawWave(wave, snd, width, 0);
    el.append(button, wave, length);
    let from = 0, began = 0;
    const face = (on) => { button.textContent = on ? '\u25a0' : '\u25b6'; button.title = on ? 'Stop' : 'Play'; button.setAttribute('aria-label', button.title); };
    face(false);
    const self = {
        play(at = 0) {
            stopSound();
            player ||= clipPlayer();
            from = Math.floor(at * snd.rate) * snd.channels;
            player.play(snd.samples.subarray(from), snd.rate, { channels: snd.channels });
            began = performance.now() - at * 1000; playing = self;
            face(true);
            requestAnimationFrame(tick);
        },
        stop() { if (playing !== self) return; playing = null; player.stop(); face(false); drawWave(wave, snd, width, 0); },
    };
    const tick = () => {
        if (playing !== self) return;
        const t = (performance.now() - began) / 1000;
        if (t >= snd.seconds || !el.isConnected) { self.stop(); return; }
        drawWave(wave, snd, width, t / snd.seconds);
        requestAnimationFrame(tick);
    };
    button.onclick = () => (playing === self ? self.stop() : self.play());
    wave.onclick = (e) => self.play((e.offsetX / width) * snd.seconds);
    el.stopSound = self.stop;
    return el;
}

/** The outline of a sound on a canvas, the part up to `heard` (0 to 1) darker. */
export function drawWave(canvas, snd, width = 420, heard = 0, scale = globalThis.devicePixelRatio || 1) {
    const height = 44, g = canvas.getContext('2d'), line = canvas.outline || (canvas.outline = snd.outline(width));
    canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
    canvas.style.width = `${width}px`; canvas.style.height = `${height}px`;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    for (let i = 0; i < width; i++) {
        g.fillStyle = i < heard * width ? '#0a66c2' : '#9db7d3';
        const top = (1 - line[2 * i + 1]) * height / 2, low = (1 - line[2 * i]) * height / 2;
        g.fillRect(i, top, 1, Math.max(1, low - top));
    }
    return canvas;
}
