// Diarization Lab — who is speaking, on any audio source, two ways.
//
// Streaming (bro.diar.loadSortformer). Live: bro.listen.open(source) gives an
// independent 16 kHz stream (the mic, the whole-system output, or one app's
// audio). Each tick pulls the new audio and, once a full context window has
// arrived, pushes it through a Sortformer streaming session
// (model.createSession(); session.feed(window, isLast)). Every flush
// continues the session's Arrival-Order Speaker Cache, so labels stay stable
// across windows, and returns per-80 ms-frame activity for up to four
// speakers. The window ("context") is the latency/accuracy dial: Sortformer
// separates speakers by attending over a span of audio, so it has to HEAR
// enough of each voice; short windows collapse similar voices into one slot.
//
// Clustering (bro.diar.loadClusterDiarizer), for the voices Sortformer
// merges (two women in the same pitch range): Sortformer activity as VAD,
// ECAPA x-vectors per speech span, centered-cosine clustering. The cosine
// threshold is the "how different is different" knob Sortformer never had.
// The clusterer is OFFLINE (it re-clusters a whole clip), so the live path
// retains the source audio and, every couple of seconds, re-diarizes the
// whole capture so far: the speaker count grows and settles as it hears
// more. bro.listen delivers clean 16 kHz, so the raw retained PCM goes
// straight in (a decode/resample round trip would blur the speaker margin).
//
// Offline, a recorded take or an audio file goes through the method's
// whole-clip call into the same speaker view. Input bars, speaker cards and
// lanes are the speech labs' shared view (lib/kit/speech.js).

import { boot } from "/lib/kit/app.js";
import { ids } from "/lib/kit/dom.js";
import { bindControl } from "/lib/kit/params.js";
import { stats, segmented } from "/lib/kit/ui.js";
import { deviceBadge, modelRow } from "/lib/kit/ml.js";
import { clipInput, liveInput, speakerView, diarFrames, peak, SPEECH_RATE } from "/lib/kit/speech.js";

export const SORTFORMER = ['brosoundml-data/sortformer/4spk-v2.1', 'brosoundml/weights/sortformer/4spk-v2.1'];
export const ENCODER = ['brosoundml-data/qwen-tts/speaker-encoder'];

const MAX_FRAMES = 1800;          // streaming: ~144 s of 80 ms columns
const TICK_MS = 250;              // streaming: poll cadence
const RERUN_MS = 2500;            // clustering: live re-diarize cadence
const MIN_CAPTURE_SEC = 3.0;      // clustering: a couple of windows before the first run
const LABEL = { stream: 'Streaming · Sortformer', cluster: 'Clustering · x-vectors' };

/** Live app state (tests read it and drive feedWindow / diarize). */
export const lab = {
    method: 'stream',
    stream: {
        model: null, loading: false,
        session: null,       // live streaming session
        frames: [],          // Float32Array(numSpeakers) per 80 ms frame
        totalFrames: 0,      // frames emitted since the last clear
        audioSeconds: 0,
        windowSec: 4,
        lastFrame: -1,       // cursor into the live stream's retained ring
        lastFeedMs: 0,
        result: null,        // last offline Diarization
    },
    cluster: {
        model: null, loading: false,
        cosine: 0.40,
        startFrame: -1,      // capture start in the live stream's retained ring
        lastMs: 0,
        capturedSec: 0,
        result: null,        // last Diarization
    },
    busy: false,             // a whole-clip diarize is in flight
    error: '',
    ui: null,
    feedWindow: null, diarize: null, clear: null, setMethod: null,
};

export function start() {
    const { status } = boot();
    const badge = deviceBadge('#device');
    const el = ids('btn-diarize', 'btn-clear', 'ctx', 'thresh', 'cos');
    const readouts = {
        stream: stats('#stats-stream', { frames: 'frames', audio: 'diarized', feed: 'last window', rtf: 'RTF' }),
        cluster: stats('#stats-cluster', { spk: 'speakers', audio: 'diarized', took: 'took', cos: 'cosine' }),
    };
    const speakers = speakerView('#speakers', '#lanes', { threshold: +el.thresh.value, empty: 'load a model, then listen or diarize a clip' });
    const S = lab.stream, C = lab.cluster;
    const cur = () => lab[lab.method];
    let ticker = 0;

    const input = clipInput('#input-bar', {
        onClip: () => { refresh(); if (input.autorun && cur().model) diarizeClip(); },
        onError: (m) => status.error(m),
        onRecord: (on) => { if (on) status.busy('recording… speak, then stop'); },
    });
    const live = liveInput('#live-bar', {
        onStart: (stream, spec) => {
            if (lab.method === 'stream') {
                S.session = S.model.createSession();
                S.lastFrame = -1;
                ticker = setInterval(tick, TICK_MS);
                status.ok('listening to ' + spec.label + ' · ' + S.windowSec + ' s context per update');
            } else {
                C.startFrame = stream.frame();       // diarize everything from now on
                ticker = setInterval(rerun, RERUN_MS);
                status.ok('listening to ' + spec.label + ' · re-diarizing the whole capture every ' + (RERUN_MS / 1000) + ' s');
            }
            refresh();
        },
        onStop: () => {
            clearInterval(ticker); ticker = 0;
            S.session = null;
            status.set('stopped');
            refresh();
        },
        onError: (m) => status.error(m),
    });
    const rows = {
        stream: modelRow('#model-stream', {
            loadId: 'btn-load-stream',
            fields: [{ id: 'model-dir', label: 'model', what: 'Sortformer 4spk-v2.1', candidates: SORTFORMER }],
            onLoad: ([dir]) => loadStream(dir),
            onMissing: (m) => { lab.error = m; status.error(m); },
        }),
        cluster: modelRow('#model-cluster', {
            loadId: 'btn-load-cluster',
            fields: [
                { id: 'sort-dir', label: 'sortformer', what: 'Sortformer 4spk-v2.1 (VAD)', candidates: SORTFORMER, width: 320 },
                { id: 'enc-dir', label: 'encoder', what: 'ECAPA speaker encoder', candidates: ENCODER,
                  probe: 'model.safetensors', width: 320 },
            ],
            onLoad: ([sortDir, encDir]) => loadCluster(sortDir, encDir),
            onMissing: (m) => { lab.error = m; status.error(m); },
        }),
    };
    const methods = segmented('#method', [['stream', LABEL.stream], ['cluster', LABEL.cluster]], {
        value: lab.method, onChange: (v) => setMethod(v),
    });

    bindControl(el.ctx, {
        onChange: (v) => {
            S.windowSec = +v;
            if (live.running && lab.method === 'stream') status.ok('context window: ' + S.windowSec + ' s per update');
        },
    });
    bindControl(el.thresh, { out: '#thresh-val', fmt: (v) => (+v).toFixed(2), onChange: (v) => { speakers.threshold = +v; } });
    bindControl(el.cos, { out: '#cos-val', fmt: (v) => (+v).toFixed(2), onChange: (v) => { C.cosine = +v; } });
    // Re-cluster when the knob settles, so its effect shows at once.
    el.cos.addEventListener('change', () => {
        if (live.running) captureNow();
        else if (input.clip && C.result) diarizeClip();
    });

    function refresh() {
        el.btnDiarize.disabled = !cur().model || !input.clip || lab.busy;
        live.enabled = !!cur().model && !lab.busy;
    }

    /** Pick the method; its model loads the first time. Stops a live capture. */
    function setMethod(id) {
        if (!LABEL[id] || lab.busy) return;
        if (live.running) live.stop();
        lab.method = id;
        methods.value = id;
        document.body.dataset.method = id;
        clearAll();
        const m = cur();
        if (m.model) status.ok(LABEL[id] + ' ready · listen to a source, or diarize a clip');
        else if (!m.loading) rows[id].autoLoad();
        refresh();
    }

    function loaded(id, m) {
        if (lab.method !== id) return;
        if (m.device) badge.set(m.device);
        status.ok(LABEL[id] + ' ready · listen to a source, or diarize a clip');
        refresh();
        if (input.clip && input.autorun) diarizeClip();
    }

    function loadStream(dir) {
        S.model = null; S.loading = true; lab.error = '';
        const row = rows.stream;
        row.busy(true);
        refresh();
        status.busy('loading Sortformer…');
        const fail = (m) => { S.loading = false; lab.error = 'load failed: ' + m; row.busy(false); status.error(lab.error); };
        try {
            bro.diar.loadSortformer(dir, {
                onReady: (m) => {
                    S.model = m; S.loading = false;
                    row.busy(false);
                    row.meta(m.numSpeakers + ' speakers · frame ' + (m.frameSeconds * 1000) + ' ms · enc ' +
                             m.fcDModel + 'd / head ' + m.tfDModel + 'd');
                    if (lab.method === 'stream') speakers.set([], m.numSpeakers, m.frameSeconds);
                    loaded('stream', m);
                },
                onError: fail,
            });
        } catch (e) { fail(e.message || e); }
    }

    function loadCluster(sortDir, encDir) {
        C.model = null; C.loading = true; lab.error = '';
        const row = rows.cluster;
        row.busy(true);
        refresh();
        status.busy('loading Sortformer VAD + speaker encoder…');
        const fail = (m) => { C.loading = false; lab.error = 'load failed: ' + m; row.busy(false); status.error(lab.error); };
        try {
            bro.diar.loadClusterDiarizer(sortDir, encDir, {
                onReady: (m) => {
                    C.model = m; C.loading = false;
                    row.busy(false);
                    row.meta('Sortformer VAD + ECAPA x-vectors');
                    loaded('cluster', m);
                },
                onError: fail,
            });
        } catch (e) { fail(e.message || e); }
    }

    // ── streaming, live: pull a context window, feed it ───────────────────
    function tick() {
        const s = live.stream;
        if (!s || !S.session) return;
        if (!s.valid) { status.warn('source ended'); live.stop(); return; }
        const newest = s.frame();
        if (S.lastFrame < 0) { S.lastFrame = newest; return; }             // skip the startup backlog
        const hop = (s.info().hop) || 160;
        if ((newest - S.lastFrame) * hop < SPEECH_RATE * S.windowSec) return;
        const pcm = s.audio(S.lastFrame, newest);
        S.lastFrame = newest;
        if (!pcm || !pcm.length) return;
        live.level(peak(pcm));
        feedWindow(pcm);
    }

    // One window of 16 kHz PCM through the live session, folded into the view.
    function feedWindow(pcm) {
        if (!S.session) S.session = S.model.createSession();
        const t0 = Date.now();
        let d;
        try { d = S.session.feed({ samples: pcm, sampleRate: SPEECH_RATE }, true); }
        catch (e) { status.error('feed: ' + (e.message || e)); return null; }
        S.lastFeedMs = Date.now() - t0;
        const n = d.numSpeakers;
        for (let f = 0; f < d.numFrames; f++) S.frames.push(d.probs.slice(f * n, (f + 1) * n));
        if (S.frames.length > MAX_FRAMES) S.frames.splice(0, S.frames.length - MAX_FRAMES);
        S.totalFrames += d.numFrames;
        S.audioSeconds += pcm.length / SPEECH_RATE;
        speakers.set(S.frames, n, S.model.frameSeconds);
        const win = pcm.length / SPEECH_RATE;
        readouts.stream.set({ frames: S.totalFrames, audio: S.audioSeconds.toFixed(1) + ' s',
                              feed: S.lastFeedMs + ' ms', rtf: win ? (S.lastFeedMs / 1000 / win).toFixed(3) : '—' });
        return d;
    }

    // ── clustering, live: pull the whole capture, cluster it ──────────────
    function captureNow() {
        const s = live.stream;
        if (!s || !s.valid) return null;
        const newest = s.frame(), hop = (s.info().hop) || 160;
        if ((newest - C.startFrame) * hop < SPEECH_RATE * MIN_CAPTURE_SEC) return null;
        const pcm = s.audio(C.startFrame, newest);
        if (pcm && pcm.length) { live.level(peak(pcm)); clusterPcm(pcm, 'live capture'); }
        return pcm;
    }
    function rerun() {
        const s = live.stream;
        if (!s) return;
        if (!s.valid) { status.warn('source ended'); live.stop(); return; }
        if (!lab.busy) captureNow();
    }

    /** Cluster one 16 kHz buffer and render it. */
    function clusterPcm(pcm, label) {
        if (!C.model || lab.busy || !pcm) return false;
        lab.busy = true;
        refresh();
        if (!live.running) status.busy('diarizing ' + label + '…');
        const t0 = Date.now(), cos = C.cosine;
        bro.diar.clusterDiarize(C.model, { samples: pcm, sampleRate: SPEECH_RATE }, {
            clusterThreshold: cos,
            onDone: (res, info) => {
                lab.busy = false;
                refresh();
                if (!res || (info && (info.error || info.cancelled))) {
                    status.error('diarize: ' + ((info && info.error) || 'cancelled'));
                    return;
                }
                C.lastMs = Date.now() - t0;
                C.capturedSec = pcm.length / SPEECH_RATE;
                C.result = res;
                speakers.set(diarFrames(res), res.numSpeakers, res.frameSeconds);
                readouts.cluster.set({ spk: res.numSpeakers, audio: C.capturedSec.toFixed(1) + ' s',
                                       took: C.lastMs + ' ms', cos: cos.toFixed(2) });
                if (!live.running) status.ok(label + ' · ' + res.numSpeakers + ' speaker(s)');
            },
        });
        return true;
    }

    // ── streaming, offline: the whole clip at once ────────────────────────
    function streamClip(clip, label) {
        if (!S.model || lab.busy || !clip) return false;
        lab.busy = true;
        S.result = null;
        refresh();
        status.busy('diarizing ' + label + '…');
        const t0 = Date.now();
        bro.diar.diarize(S.model, { samples: clip, sampleRate: SPEECH_RATE }, {
            onDone: (res, info) => {
                lab.busy = false;
                refresh();
                if (!res || (info && (info.error || info.cancelled))) {
                    status.error('diarize: ' + ((info && info.error) || 'cancelled'));
                    return;
                }
                const ms = Date.now() - t0, secs = clip.length / SPEECH_RATE;
                S.frames = diarFrames(res);
                S.totalFrames = res.numFrames;
                S.audioSeconds = secs;
                speakers.set(S.frames, res.numSpeakers, res.frameSeconds);
                readouts.stream.set({ frames: res.numFrames, audio: secs.toFixed(1) + ' s', feed: ms + ' ms',
                                      rtf: (ms / 1000 / secs).toFixed(3) });
                S.result = res;
                status.ok(label + ' · ' + speakers.totals().filter((t) => t > 0).length + ' active speaker(s)');
            },
        });
        return true;
    }

    /** The source clip (or any 16 kHz buffer) through the current method. */
    function diarizeClip(pcm, label) {
        const clip = pcm || input.clip, name = label || input.label;
        return lab.method === 'stream' ? streamClip(clip, name) : clusterPcm(clip, name);
    }

    function clearAll() {
        S.frames = []; S.totalFrames = 0; S.audioSeconds = 0; S.result = null;
        if (S.session) { try { S.session.reset(); } catch (e) { /* stale */ } }
        S.lastFrame = -1;
        C.result = null; C.capturedSec = 0;
        const s = live.stream;
        if (s && s.valid) C.startFrame = s.frame();     // restart the capture window
        if (lab.method === 'stream' && S.model) speakers.set([], S.model.numSpeakers, S.model.frameSeconds);
        else speakers.set([], 0);
        speakers.threshold = lab.method === 'stream' ? +el.thresh.value : 0.5;
        readouts.stream.set({ frames: 0, audio: '0.0 s', feed: '—', rtf: '—' });
        readouts.cluster.set({ spk: 0, audio: '0.0 s', took: '—', cos: C.cosine.toFixed(2) });
        status.set('cleared');
    }

    el.btnDiarize.addEventListener('click', () => diarizeClip());
    el.btnClear.addEventListener('click', clearAll);

    bro.diar.init();
    lab.ui = { status, input, live, speakers, rows, methods };
    lab.feedWindow = feedWindow;
    lab.diarize = diarizeClip;
    lab.clear = clearAll;
    lab.setMethod = setMethod;
    rows[lab.method].autoLoad();
}
