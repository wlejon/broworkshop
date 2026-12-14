// Procedural Studio SFX + Open-Dataset Voice Playback + Live Mic Input (`bro.mic`)

export class StudioAudio {
    constructor(wavPath) {
        this.wavPath = wavPath;
        this.ctx = null;
        this.sfxEnabled = true;
        this.voicePlaying = false;
        this.voiceClipId = null;
        this.voicePlaybackId = null;
        this.micActive = false;
        this.micRms = 0;
        this.micBuffer = new Float32Array(256);
    }

    _ensureCtx() {
        if (!this.ctx && typeof AudioContext !== 'undefined') {
            try {
                this.ctx = new AudioContext();
            } catch (_) {
                this.ctx = null;
            }
        }
        return this.ctx;
    }

    playBonk() {
        if (!this.sfxEnabled) return;
        const ctx = this._ensureCtx();
        if (!ctx) return;
        try {
            const now = ctx.currentTime;
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(340, now);
            osc.frequency.exponentialRampToValueAtTime(115, now + 0.14);
            g.gain.setValueAtTime(0.28, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
            osc.connect(g).connect(ctx.destination);
            osc.start(now);
            osc.stop(now + 0.19);
        } catch (_) {}
    }

    playEmote(kind) {
        if (!this.sfxEnabled) return;
        const ctx = this._ensureCtx();
        if (!ctx) return;
        const notes = {
            happy:     [523.25, 659.25, 783.99],
            surprised: [440, 880],
            angry:     [196, 155.56],
            sad:       [392, 329.63, 293.66],
        };
        const seq = notes[kind];
        if (!seq) return;
        try {
            const now = ctx.currentTime;
            seq.forEach((hz, i) => {
                const osc = ctx.createOscillator();
                const g = ctx.createGain();
                osc.type = kind === 'angry' ? 'sawtooth' : 'sine';
                const t0 = now + i * 0.055;
                osc.frequency.setValueAtTime(hz, t0);
                g.gain.setValueAtTime(0.11, t0);
                g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.16);
                osc.connect(g).connect(ctx.destination);
                osc.start(t0);
                osc.stop(t0 + 0.17);
            });
        } catch (_) {}
    }

    playShutter() {
        if (!this.sfxEnabled) return;
        const ctx = this._ensureCtx();
        if (!ctx) return;
        try {
            const now = ctx.currentTime;
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = 'square';
            osc.frequency.setValueAtTime(1200, now);
            osc.frequency.exponentialRampToValueAtTime(320, now + 0.045);
            g.gain.setValueAtTime(0.08, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
            osc.connect(g).connect(ctx.destination);
            osc.start(now);
            osc.stop(now + 0.06);
        } catch (_) {}
    }

    toggleDatasetVoice() {
        const ctx = this._ensureCtx();
        if (!ctx) return false;
        if (this.voicePlaying) {
            this.stopDatasetVoice();
            return false;
        }
        try {
            if (typeof ctx.createClipFromFile === 'function' && typeof ctx.playClip === 'function') {
                if (this.voiceClipId == null) {
                    this.voiceClipId = ctx.createClipFromFile(this.wavPath);
                }
                if (this.voiceClipId >= 0) {
                    this.voicePlaybackId = ctx.playClip(this.voiceClipId, { loop: true, gain: 0.55 });
                    this.voicePlaying = true;
                    return true;
                }
            }
        } catch (err) {
            console.warn('[audio] dataset voice playback failed:', err.message);
        }
        return false;
    }

    stopDatasetVoice() {
        if (this.ctx && this.voicePlaybackId != null && typeof this.ctx.stopPlayback === 'function') {
            try { this.ctx.stopPlayback(this.voicePlaybackId); } catch (_) {}
        }
        this.voicePlaybackId = null;
        this.voicePlaying = false;
    }

    listMics() {
        try {
            return typeof bro.mic?.devices === 'function' ? bro.mic.devices() : [];
        } catch (_) {
            return [];
        }
    }

    startMic(deviceName = undefined) {
        if (!bro.mic || typeof bro.mic.start !== 'function') return false;
        this.stopMic();
        try {
            const opts = { sampleRate: 16000, chunkSize: 320 };
            if (deviceName) opts.device = deviceName;
            bro.mic.start(opts, (pcm) => {
                if (!pcm || !pcm.length) return;
                let sq = 0;
                const n = Math.min(pcm.length, this.micBuffer.length);
                for (let i = 0; i < pcm.length; i++) sq += pcm[i] * pcm[i];
                for (let i = 0; i < n; i++) this.micBuffer[i] = pcm[i];
                this.micRms = Math.sqrt(sq / pcm.length);
            });
            this.micActive = true;
            return true;
        } catch (err) {
            console.warn('[audio] bro.mic.start failed:', err.message);
            return false;
        }
    }

    stopMic() {
        if (this.micActive && bro.mic && typeof bro.mic.stop === 'function') {
            try { bro.mic.stop(); } catch (_) {}
        }
        this.micActive = false;
        this.micRms = 0;
    }

    dispose() {
        this.stopDatasetVoice();
        this.stopMic();
    }
}
