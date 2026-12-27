// The sound of a voice made ready to be played: the same loudness whoever
// speaks, never above a ceiling, and slower or faster at the same pitch.

const GOOD = 0.1;            // the loudness of speech we aim at (rms, about -20 dB)
const QUIET = 0.01;          // below this nobody is speaking
const MOST = 6;

/** Turns pieces of one message to the same loudness, by what was heard of it so far. */
export class Level {
    constructor() { this.energy = 0; this.n = 0; this.gain = 0; }

    /** @param {Float32Array} x @param {number} ceiling 0..1 @returns {Float32Array} */
    push(x, ceiling) {
        let peak = 0;
        for (let i = 0; i < x.length; i += 240) {
            const end = Math.min(i + 240, x.length);
            let e = 0;
            for (let j = i; j < end; j++) { e += x[j] * x[j]; peak = Math.max(peak, Math.abs(x[j])); }
            if (Math.sqrt(e / (end - i)) > QUIET) { this.energy += e; this.n += end - i; }
        }
        let to = this.n ? Math.min(MOST, GOOD / Math.sqrt(this.energy / this.n)) : this.gain || 1;
        if (peak * to > ceiling) to = ceiling / peak;
        const from = Math.min(this.gain || to, peak > 0 ? ceiling / peak : MOST), out = new Float32Array(x.length);
        for (let i = 0; i < x.length; i++) out[i] = x[i] * (from + (to - from) * Math.min(1, i / 1200));
        this.gain = to;
        return out;
    }
}

const FRAME = 720, HOP = 360, SEEK = 200;    // at 24 kHz: 30 ms, half of it, and 8 ms to look for a match

/** Speech at another speed and the same pitch (WSOLA), fed in pieces. */
export class Pace {
    constructor(speed) {
        this.speed = speed;
        this.have = new Float32Array(0);
        this.at = 0;                      // where in `have` the next frame is taken, before the search
        this.tail = null;                 // the fading half of the frame before
    }

    push(x, last = false) {
        if (this.speed === 1) return x;
        const all = new Float32Array(this.have.length + x.length + (last ? FRAME + SEEK : 0));
        all.set(this.have);
        all.set(x, this.have.length);
        const out = [];
        while (Math.round(this.at) + SEEK + FRAME <= all.length) {
            const about = Math.round(this.at);
            let best = about, most = -Infinity;
            if (this.tail) for (let s = Math.max(0, about - SEEK); s <= about + SEEK; s += 4) {
                let dot = 0, e = 1e-6;
                for (let i = 0; i < HOP; i += 3) { dot += this.tail[i] * all[s + i]; e += all[s + i] * all[s + i]; }
                if (dot / Math.sqrt(e) > most) { most = dot / Math.sqrt(e); best = s; }
            }
            const piece = new Float32Array(HOP);
            for (let i = 0; i < HOP; i++) { const w = i / HOP; piece[i] = this.tail ? this.tail[i] * (1 - w) + all[best + i] * w : all[best + i]; }
            out.push(piece);
            this.tail = all.slice(best + HOP, best + FRAME);
            this.at += HOP * this.speed;
        }
        const drop = Math.max(0, Math.min(all.length, Math.round(this.at) - SEEK));
        this.have = all.slice(drop);
        this.at -= drop;
        const joined = new Float32Array(out.length * HOP);
        out.forEach((p, i) => joined.set(p, i * HOP));
        return joined;
    }
}

/** A big soft button going down and, quieter, up again: what comes before a voice out of the quiet. */
export function boop(rate) {
    const out = new Float32Array(Math.round(rate * 0.42));
    const press = (at, level, pitch) => {
        let turn = 0, low = 0, noise = 1;
        for (let i = Math.round(at * rate), k = 0; i < out.length; i++, k++) {
            const t = k / rate, rise = Math.min(1, t / 0.006);
            turn += 2 * Math.PI * pitch * (1 + 0.55 * Math.exp(-t / 0.022)) / rate;
            noise = (noise * 16807) % 2147483647;
            low += 0.05 * (noise / 1073741823.5 - 1 - low);
            out[i] += level * rise * rise * (3 - 2 * rise) * (Math.sin(turn) * Math.exp(-t / 0.06) + 0.22 * Math.sin(2 * turn) * Math.exp(-t / 0.03) + 0.5 * low * Math.exp(-t / 0.012));
        }
    };
    press(0, 0.34, 92);
    press(0.13, 0.11, 124);
    for (let i = 0, n = Math.round(rate * 0.05); i < n; i++) out[out.length - 1 - i] *= i / n;
    return out;
}
