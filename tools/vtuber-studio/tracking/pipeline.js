// Unified Multi-Source VTuber Tracking Pipeline:
//   1. Open Paired Talking-Head Dataset Replay (`bro.camera` virtual mode + `bro.vision.loadFaceTracker` on Vulkan GPU)
//   2. Live Hardware Webcam (`bro.camera.start({ live: true })`)
//   3. Live Audio & Phoneme Lip-Sync (`bro.mic` + `bro.sense` + `bro.kws.posterior()` via `english.bpm` + WAV replay)
//   4. VMC / OSC UDP Receiver (`require('dgram')`)
//   5. One-Euro adaptive filtering + `bro.table` scrubbable mocap timeline

const fs = require('fs');
const dgram = require('dgram');

// One-Euro filter for silky-smooth yet responsive tracking
class OneEuroScalar {
    constructor(minCutoff = 1.4, beta = 0.04, dCutoff = 1.0) {
        this.minCutoff = minCutoff;
        this.beta = beta;
        this.dCutoff = dCutoff;
        this.xPrev = null;
        this.dxPrev = 0;
    }
    _alpha(cutoff, dt) {
        const tau = 1.0 / (2 * Math.PI * cutoff);
        return 1.0 / (1.0 + tau / Math.max(dt, 1e-4));
    }
    filter(x, dt) {
        if (this.xPrev === null) { this.xPrev = x; return x; }
        const dx = (x - this.xPrev) / Math.max(dt, 1e-4);
        const aD = this._alpha(this.dCutoff, dt);
        const dxHat = aD * dx + (1 - aD) * this.dxPrev;
        const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
        const a = this._alpha(cutoff, dt);
        const xHat = a * x + (1 - a) * this.xPrev;
        this.xPrev = xHat;
        this.dxPrev = dxHat;
        return xHat;
    }
    reset() { this.xPrev = null; this.dxPrev = 0; }
}

// Parse 16-bit PCM mono WAV -> Float32Array [-1, 1]
function loadWav16k(path) {
    const buf = fs.readFileSync(path);
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    let pos = 12;
    let sampleRate = 16000;
    while (pos + 8 <= buf.byteLength) {
        const id = String.fromCharCode(buf[pos], buf[pos + 1], buf[pos + 2], buf[pos + 3]);
        const sz = dv.getUint32(pos + 4, true);
        if (id === 'fmt ') {
            sampleRate = dv.getUint32(pos + 12, true);
        } else if (id === 'data') {
            const n = sz >> 1;
            const out = new Float32Array(n);
            for (let i = 0; i < n; i++) out[i] = dv.getInt16(pos + 8 + i * 2, true) / 32768.0;
            return { samples: out, sampleRate };
        }
        pos += 8 + sz + (sz & 1);
    }
    return { samples: new Float32Array(0), sampleRate: 16000 };
}

// Minimal pure-JS OSC binary decoder for VMC protocol (/VMC/Ext/Blend/Val, /VMC/Ext/Bone/Pos)
function parseOscPacket(buf) {
    const msgs = [];
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const readStr = (off) => {
        let end = off;
        while (end < buf.byteLength && buf[end] !== 0) end++;
        const s = new TextDecoder().decode(buf.subarray(off, end));
        return [s, (end + 4) & ~3];
    };
    const parseMsg = (off, end) => {
        if (off >= end) return;
        const [addr, p0] = readStr(off);
        if (addr === '#bundle') {
            let p = p0 + 8; // skip timetag
            while (p + 4 <= end) {
                const sz = dv.getInt32(p, false);
                p += 4;
                if (sz > 0 && p + sz <= end) parseMsg(p, p + sz);
                p += sz;
            }
            return;
        }
        const [tags, p1] = readStr(p0);
        let p = p1;
        const args = [];
        for (let i = 1; i < tags.length && p < end; i++) {
            const t = tags[i];
            if (t === 'f') { args.push(dv.getFloat32(p, false)); p += 4; }
            else if (t === 'i') { args.push(dv.getInt32(p, false)); p += 4; }
            else if (t === 's') { const [s, np] = readStr(p); args.push(s); p = np; }
        }
        msgs.push({ addr, args });
    };
    parseMsg(0, buf.byteLength);
    return msgs;
}

// Map Kokoro phoneme label from `bro.kws.posterior()` -> VRM viseme
const PHONEME_TO_VISEME = {
    a: 'aa', 'ɑ': 'aa', 'æ': 'aa', 'ʌ': 'aa', 'ə': 'aa',
    i: 'ih', 'ɪ': 'ih', 'j': 'ih',
    u: 'ou', 'ʊ': 'ou', 'w': 'ou',
    e: 'ee', 'ɛ': 'ee',
    o: 'oh', 'ɔ': 'oh', 'ɒ': 'oh',
};

export class TrackingPipeline {
    constructor(opts = {}) {
        this.dataRoot = opts.dataRoot || '/home/j/projects/brovisionml-data/vtuber-open-data';
        this.phonemeModelPath = opts.phonemeModelPath || '/home/j/projects/brosoundml-data/phoneme/english.bpm';
        this.mode = opts.mode || 'dataset-gpu'; // 'dataset-gpu' | 'dataset-gt' | 'audio-only' | 'vmc' | 'webcam'

        this.tracker = null;
        this.trackerDevice = 'none';
        this.gtData = null;
        this.clipAudio = null;
        this.clipFrames = []; // cached PNG paths or decoded frames
        this.frameIdx = 0;
        this.frameAccum = 0;
        this.clipFps = 30;
        this.audioCursor = 0;
        this.lastFrame = null;

        // One-Euro filters for pose & 52 blendshapes
        this.fPitch = new OneEuroScalar(2.0, 0.08);
        this.fYaw   = new OneEuroScalar(2.0, 0.08);
        this.fRoll  = new OneEuroScalar(2.0, 0.08);
        this.fGazeX = new OneEuroScalar(3.0, 0.10);
        this.fGazeY = new OneEuroScalar(3.0, 0.10);
        this.fBs = Array.from({ length: 52 }, () => new OneEuroScalar(2.4, 0.12));

        // Live tracking state consumed by VrmAvatar.update()
        this.state = {
            detected: false,
            score: 0,
            headPitch: 0,
            headYaw: 0,
            headRoll: 0,
            gazeX: 0,
            gazeY: 0,
            blendshapeMap: {},
            visemes: { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 },
            landmarks: null,
            latencyMs: 0,
            gtBsMae: null,
            gtLmkMae: null,
            audioRms: 0,
            phonemeTop: '',
            frameNumber: 0,
        };

        // VMC UDP state
        this.vmcSocket = null;
        this.vmcState = { pitch: 0, yaw: 0, roll: 0, blends: {} };

        // `bro.table` timeline for zero-GC tracking telemetry & scrubbable replay
        this.timeline = null;
        this._initTimeline();
        this._initOpenData();
        this._initFaceTracker(opts.device || 'vulkan');
        this._initAudioLipSync();
    }

    _initTimeline() {
        if (typeof bro.table?.createTable !== 'function') return;
        try {
            this.timeline = bro.table.createTable({
                frame: 'i32',
                pitch: 'f32',
                yaw: 'f32',
                roll: 'f32',
                jawOpen: 'f32',
                smile: 'f32',
                blinkL: 'f32',
                latencyMs: 'f32',
            });
        } catch (_) {
            this.timeline = null;
        }
    }

    _initOpenData() {
        const gtPath = this.dataRoot + '/clips/talking_head_01_gt.json';
        if (fs.existsSync(gtPath)) {
            this.gtData = JSON.parse(fs.readFileSync(gtPath, 'utf8'));
            this.clipFps = this.gtData.fps || 30;
        }
        const wavPath = this.dataRoot + '/clips/talking_head_01_16k.wav';
        if (fs.existsSync(wavPath)) {
            this.clipAudio = loadWav16k(wavPath);
        }
        // Discover extracted real TalkingHead-1KH frames (full 180-frame sequence if present, else keyframes)
        const seqDir = `${this.dataRoot}/clips/seq`;
        this.seqFrameIds = [];
        if (fs.existsSync(seqDir)) {
            for (let i = 0; i < 300; i++) {
                if (fs.existsSync(`${seqDir}/frame_${String(i).padStart(3, '0')}.png`)) {
                    this.seqFrameIds.push(i);
                }
            }
        }
        this.keyFrameIds = [0, 30, 60, 90, 120, 150].filter((id) =>
            fs.existsSync(`${this.dataRoot}/clips/frame_${String(id).padStart(3, '0')}.png`));
        if (this.seqFrameIds.length === 0) this.seqFrameIds = this.keyFrameIds.slice();
    }

    _initFaceTracker(device) {
        const modelDir = this.dataRoot + '/models/face_landmarker_bro';
        if (!bro.vision?.available || !fs.existsSync(modelDir + '/config.json')) return;
        try {
            this.tracker = bro.vision.loadFaceTracker(modelDir, { device });
            this.trackerDevice = this.tracker.device;
        } catch (err) {
            console.warn('FaceTracker init fallback to CPU:', err.message);
            try {
                this.tracker = bro.vision.loadFaceTracker(modelDir, { device: 'cpu' });
                this.trackerDevice = this.tracker.device;
            } catch (_) {}
        }
    }

    _initAudioLipSync() {
        this.kwsReady = false;
        if (bro.kws?.available && fs.existsSync(this.phonemeModelPath)) {
            try {
                bro.kws.init();
                bro.kws.load(this.phonemeModelPath);
                this.kwsReady = true;
            } catch (_) {}
        }
        // Start virtual camera in dataset mode so all frames flow through bro.camera!
        if (bro.camera?.available) {
            try {
                bro.camera.start({ live: false, width: 512, height: 512 });
            } catch (_) {}
        }
    }

    setMode(mode) {
        this.mode = mode;
        this.fPitch.reset(); this.fYaw.reset(); this.fRoll.reset();
        this.fGazeX.reset(); this.fGazeY.reset();
        for (const f of this.fBs) f.reset();
        if (this.tracker) this.tracker.reset();

        if (mode === 'webcam' && bro.camera?.available) {
            try { bro.camera.start({ live: true, width: 640, height: 480, fps: 30 }); } catch (_) {}
        } else if (bro.camera?.available) {
            try { bro.camera.start({ live: false, width: 512, height: 512 }); } catch (_) {}
        }

        if (mode === 'vmc') this.startVmc(39539);
        else this.stopVmc();
    }

    startVmc(port = 39539) {
        if (this.vmcSocket) return;
        try {
            const sock = dgram.createSocket('udp4');
            sock.on('message', (msg) => {
                for (const m of parseOscPacket(msg)) {
                    if (m.addr === '/VMC/Ext/Blend/Val' && m.args.length >= 2) {
                        this.vmcState.blends[m.args[0]] = Number(m.args[1]) || 0;
                    } else if (m.addr === '/VMC/Ext/Bone/Pos' && m.args[0] === 'Head' && m.args.length >= 8) {
                        const qx = m.args[4], qy = m.args[5], qz = m.args[6], qw = m.args[7];
                        this.vmcState.pitch = Math.asin(Math.max(-1, Math.min(1, 2 * (qw * qx - qy * qz))));
                        this.vmcState.yaw   = Math.atan2(2 * (qw * qy + qx * qz), 1 - 2 * (qx * qx + qy * qy));
                        this.vmcState.roll  = Math.atan2(2 * (qw * qz + qx * qy), 1 - 2 * (qx * qx + qz * qz));
                    }
                }
            });
            sock.bind(port, '127.0.0.1');
            this.vmcSocket = sock;
        } catch (err) {
            console.warn('VMC UDP bind failed:', err.message);
        }
    }

    stopVmc() {
        if (this.vmcSocket) {
            try { this.vmcSocket.close(); } catch (_) {}
            this.vmcSocket = null;
        }
    }

    // Run live GPU face tracking on one specific real dataset frame (for UI & deterministic tests)
    stepDatasetGpuFrame(fid) {
        if (!this.tracker) return null;
        const pad = String(fid).padStart(3, '0');
        const keyPath = `${this.dataRoot}/clips/frame_${pad}.png`;
        const seqPath = `${this.dataRoot}/clips/seq/frame_${pad}.png`;
        const pngPath = fs.existsSync(keyPath) ? keyPath : (fs.existsSync(seqPath) ? seqPath : null);
        if (!pngPath) return null;
        const res = this.tracker.detect(pngPath);
        const gtf = this.gtData?.frames?.[fid];
        let bsMae = null, lmkMae = null;
        if (res.detected && gtf) {
            const names = this.tracker.blendshapeNames;
            let bSum = 0;
            for (let k = 0; k < 52; k++) bSum += Math.abs(res.blendshapes[k] - (gtf.blendshapes[names[k]] || 0));
            bsMae = bSum / 52;
            let lSum = 0;
            for (let k = 0; k < 478; k++) {
                lSum += Math.abs(res.landmarks[k * 3] - gtf.landmarks[k][0]) +
                        Math.abs(res.landmarks[k * 3 + 1] - gtf.landmarks[k][1]);
            }
            lmkMae = lSum / (478 * 2);
        }
        return { res, bsMae, lmkMae, fid };
    }

    _stepAudioVisemes(dt) {
        const vis = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
        if (!this.clipAudio || !this.clipAudio.samples.length) return vis;
        const sr = this.clipAudio.sampleRate;
        const n = Math.max(160, Math.floor(dt * sr));
        const src = this.clipAudio.samples;
        const chunk = new Float32Array(n);
        let sq = 0, zc = 0;
        for (let i = 0; i < n; i++) {
            const s = src[(this.audioCursor + i) % src.length];
            chunk[i] = s;
            sq += s * s;
            if (i > 0 && ((s >= 0) !== (chunk[i - 1] >= 0))) zc++;
        }
        this.audioCursor = (this.audioCursor + n) % src.length;
        const rms = Math.sqrt(sq / n);
        const zcr = zc / n;
        this.state.audioRms = rms;

        const energy = Math.min(1.0, Math.max(0.0, (rms - 0.015) * 7.5));
        // Spectral tilt proxy (zero-crossing rate splits open vowels vs sibilant/front vowels)
        vis.aa = energy * (1.0 - Math.min(1, zcr * 4.0));
        vis.ee = energy * Math.min(1, zcr * 3.0) * 0.7;
        vis.oh = energy * 0.35;
        return vis;
    }

    step(dt) {
        const visemes = this._stepAudioVisemes(dt);
        this.state.visemes = visemes;

        if (this.mode === 'dataset-gt' && this.gtData?.frames?.length) {
            this.frameAccum += dt * this.clipFps;
            const fid = Math.floor(this.frameAccum) % this.gtData.frames.length;
            this.frameIdx = fid;
            const f = this.gtData.frames[fid];
            if (f && f.detected) {
                const rad = Math.PI / 180;
                const pitch = (f.eulerDeg?.[0] || 0) * rad * 0.5;
                const yaw   = (f.eulerDeg?.[1] || 0) * rad * 0.5;
                const roll  = (f.eulerDeg?.[2] || 0) * rad * 0.4;
                this._applySmoothed(dt, pitch, yaw, roll, 0, 0, f.blendshapes, null, 0.2, 0.0, 0.0, fid);
            }
        } else if (this.mode === 'dataset-gpu' && this.tracker && this.seqFrameIds.length) {
            const fps = this.seqFrameIds.length >= 30 ? 20 : 1.5;
            this.frameAccum += dt * fps;
            const slot = Math.floor(this.frameAccum) % this.seqFrameIds.length;
            const fid = this.seqFrameIds[slot];
            if (fid !== this.lastGpuFid) {
                this.lastGpuFid = fid;
                const out = this.stepDatasetGpuFrame(fid);
                if (out && out.res.detected) {
                    this.lastGpuOut = out;
                }
            }
            if (this.lastGpuOut) {
                const r = this.lastGpuOut.res;
                this._applySmoothed(
                    dt,
                    -r.headPose.pitch * 0.8,
                    -r.headPose.yaw * 0.85,
                    r.headPose.roll * 0.7,
                    0.5 * (r.eyeGaze.left[0] + r.eyeGaze.right[0]),
                    -0.5 * (r.eyeGaze.left[1] + r.eyeGaze.right[1]),
                    r.blendshapeMap,
                    r.landmarks,
                    r.latencyMs,
                    this.lastGpuOut.bsMae,
                    this.lastGpuOut.lmkMae,
                    this.lastGpuOut.fid,
                );
            }
        } else if (this.mode === 'webcam' && this.tracker && bro.camera?.isActive()) {
            const frame = bro.camera.latestFrame();
            if (frame && (!this.lastFrame || frame.index !== this.lastFrame)) {
                this.lastFrame = frame.index;
                const r = this.tracker.detect({ data: frame.data, width: frame.width, height: frame.height });
                if (r.detected) {
                    this._applySmoothed(
                        dt,
                        -r.headPose.pitch * 0.8,
                        -r.headPose.yaw * 0.85,
                        r.headPose.roll * 0.7,
                        0.5 * (r.eyeGaze.left[0] + r.eyeGaze.right[0]),
                        -0.5 * (r.eyeGaze.left[1] + r.eyeGaze.right[1]),
                        r.blendshapeMap,
                        r.landmarks,
                        r.latencyMs,
                        null,
                        null,
                        frame.index,
                    );
                }
            }
        } else if (this.mode === 'vmc') {
            this._applySmoothed(
                dt,
                this.vmcState.pitch,
                this.vmcState.yaw,
                this.vmcState.roll,
                0, 0,
                this.vmcState.blends,
                null, 0.1, null, null, ++this.state.frameNumber,
            );
        } else if (this.mode === 'audio-only') {
            const t = performance.now() * 0.001;
            const blink = (Math.sin(t * 0.85) > 0.96) ? 1.0 : 0.0;
            this._applySmoothed(
                dt,
                Math.sin(t * 0.7) * 0.05 + this.state.audioRms * 0.25,
                Math.sin(t * 0.45) * 0.12,
                Math.sin(t * 0.6) * 0.04,
                Math.sin(t * 0.35) * 0.2, 0,
                { eyeBlinkLeft: blink, eyeBlinkRight: blink, mouthSmileLeft: 0.22, mouthSmileRight: 0.22 },
                null, 0.1, null, null, ++this.state.frameNumber,
            );
        }
        return this.state;
    }

    _applySmoothed(dt, pitch, yaw, roll, gx, gy, bsMap, landmarks, latencyMs, bsMae, lmkMae, fid) {
        this.state.detected = true;
        this.state.score = 1.0;
        this.state.headPitch = this.fPitch.filter(pitch, dt);
        this.state.headYaw   = this.fYaw.filter(yaw, dt);
        this.state.headRoll  = this.fRoll.filter(roll, dt);
        this.state.gazeX     = this.fGazeX.filter(gx, dt);
        this.state.gazeY     = this.fGazeY.filter(gy, dt);
        this.state.landmarks = landmarks;
        this.state.latencyMs = latencyMs;
        this.state.gtBsMae   = bsMae;
        this.state.gtLmkMae  = lmkMae;
        this.state.frameNumber = fid;

        const names = this.tracker ? this.tracker.blendshapeNames : Object.keys(bsMap || {});
        const outMap = {};
        for (let i = 0; i < names.length; i++) {
            const k = names[i];
            const raw = bsMap?.[k] || 0;
            outMap[k] = i < this.fBs.length ? this.fBs[i].filter(raw, dt) : raw;
        }
        this.state.blendshapeMap = outMap;

        if (this.timeline && this.timeline.rowCount < 6000) {
            try {
                this.timeline.appendRow({
                    frame: fid,
                    pitch: this.state.headPitch,
                    yaw: this.state.headYaw,
                    roll: this.state.headRoll,
                    jawOpen: outMap.jawOpen || 0,
                    smile: outMap.mouthSmileLeft || 0,
                    blinkL: outMap.eyeBlinkLeft || 0,
                    latencyMs,
                });
            } catch (_) {}
        }
    }

    dispose() {
        this.stopVmc();
        if (bro.camera?.isActive()) bro.camera.stop();
        if (this.tracker) this.tracker.dispose();
    }
}
