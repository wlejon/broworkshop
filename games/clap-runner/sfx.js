// sfx.js — Clap Runner's synthesized sounds on the shell's AudioContext.
//
// One master GainNode is the volume / mute knob; the noise bursts are white
// noise through a swept BiquadFilterNode each.

const BASE_GAIN = 0.5;

export function createSfx(getCtx) {
    let ctx = null;
    let master = null;
    let volume = 0.8;
    let muted = false;
    let glide = null;           // { osc, gain }

    function ready() {
        if (master) return true;
        ctx = getCtx();
        if (!ctx) return false;
        try {
            master = ctx.createGain();
            master.connect(ctx.destination);
            applyGain();
            return true;
        } catch (e) {
            master = null;
            return false;
        }
    }

    function applyGain() {
        if (master) master.gain.value = muted ? 0 : BASE_GAIN * volume;
    }

    /** Oscillator with a pitch sweep and an exponential decay. */
    function blip(type, f0, f1, vol, dur, at, linear) {
        const t = ctx.currentTime + (at || 0);
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(f0, t);
        if (f1 && f1 !== f0) {
            if (linear) osc.frequency.linearRampToValueAtTime(f1, t + dur * 0.8);
            else osc.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.8);
        }
        g.gain.setValueAtTime(vol, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        osc.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(t + dur + 0.02);
    }

    /** A second of white noise, made once: every burst plays from somewhere in it. */
    let white = null;
    function whiteNoise() {
        if (white) return white;
        white = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const data = white.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        return white;
    }

    /** Decaying noise (as (1 - t/dur)^shape) through a filter swept from f0 to f1. */
    function noise(dur, vol, shape, { type, f0, f1, sweep, Q }) {
        const t = ctx.currentTime;
        const src = ctx.createBufferSource();
        const filter = ctx.createBiquadFilter();
        const g = ctx.createGain();
        src.buffer = whiteNoise();
        src.loop = true;
        filter.type = type;
        filter.Q.value = Q;
        filter.frequency.setValueAtTime(f0, t);
        filter.frequency.exponentialRampToValueAtTime(f1, t + sweep);
        g.gain.setValueCurveAtTime(Array.from({ length: 33 }, (_, i) => vol * Math.pow(1 - i / 32, shape)), t, dur);
        src.connect(filter).connect(g).connect(master);
        src.start(t, Math.random());
        src.stop(t + dur);
    }

    const SOUNDS = {
        jump() { blip("sine", 220, 660, 0.4, 0.2); },
        superJump() {
            blip("triangle", 300, 1200, 0.5, 0.32);
            blip("sine", 140, 40, 0.6, 0.28);
        },
        slide() { noise(0.22, 0.9, 1, { type: "bandpass", f0: 1400, f1: 400, sweep: 0.2, Q: 3 }); },
        coin() {
            blip("sine", 987.77, 0, 0.3, 0.14);
            blip("sine", 1318.51, 0, 0.3, 0.14, 0.055);
        },
        multiplier() {
            [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => blip("triangle", f, 0, 0.25, 0.22, i * 0.04));
        },
        shield() { blip("sine", 300, 900, 0.35, 0.25, 0, true); },
        crash() { noise(0.4, 0.8, 1.5, { type: "lowpass", f0: 1000, f1: 100, sweep: 0.35, Q: -3 }); },
        gameOver() {
            [440, 415.3, 392, 349.23].forEach((f, i) => blip("triangle", f, 0, 0.35, 0.2, i * 0.12));
        },
        glideStart() {
            if (glide) return;
            const t = ctx.currentTime;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "triangle";
            osc.frequency.setValueAtTime(440, t);
            osc.frequency.linearRampToValueAtTime(520, t + 0.3);
            gain.gain.setValueAtTime(0.01, t);
            gain.gain.linearRampToValueAtTime(0.22, t + 0.08);
            osc.connect(gain);
            gain.connect(master);
            osc.start(t);
            glide = { osc, gain };
        },
        glideStop() {
            if (!glide) return;
            const t = ctx.currentTime;
            try {
                glide.gain.gain.linearRampToValueAtTime(0.001, t + 0.08);
                glide.osc.stop(t + 0.09);
            } catch (e) { /* already stopped */ }
            glide = null;
        },
    };

    return {
        /** Play a named cue; unknown names are ignored. */
        play(name) {
            const fn = SOUNDS[name];
            if (!fn || (muted && name !== "glideStop") || !ready()) return false;
            try { fn(); } catch (e) { return false; }
            return true;
        },
        setVolume(v) { volume = Math.max(0, Math.min(1, v)); applyGain(); },
        setMuted(m) {
            muted = !!m;
            if (muted) SOUNDS.glideStop();
            applyGain();
        },
        get muted() { return muted; },
        get gliding() { return !!glide; },
    };
}
