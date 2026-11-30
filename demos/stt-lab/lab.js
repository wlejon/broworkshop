// Speech-to-Text Lab — speak into the mic (or open a clip) and watch a bro.stt
// engine stream the transcript in. Two engines, one bench:
//
//   Parakeet-TDT  a transducer: each token is emitted AT an encoder frame, so
//                 the id stream carries its own timing (frame × frameSeconds),
//                 no alignment pass. The token table and the timeline pins
//                 show it. SentencePiece detokenizes the ids.
//   Qwen3-ASR     emits "language <Language><asr_text>transcript" as ONE
//                 autoregressive id stream, split here at model.asrTextId (the
//                 marker detokenizes to an empty string, so a text-level split
//                 cannot work). The language half feeds the language line. The
//                 context field biases recognition: its terms are tokenized
//                 with the Qwen BPE tokenizer (bro.lm.loadTokenizer; vocab.json
//                 + merges.txt sit in the model dir) and placed in the chat
//                 template's system block.
//
// Both decode on a native thread; onToken streams ids back here and cancel()
// is real. The input bar, transcript, timeline and token table are the speech
// labs' shared view (lib/kit/speech.js). Each engine's model loads the first
// time it is picked and stays loaded.

import { boot } from "/lib/kit/app.js";
import { ids } from "/lib/kit/dom.js";
import { segmented } from "/lib/kit/ui.js";
import { deviceBadge, modelRow } from "/lib/kit/ml.js";
import { clipInput, transcriptView, timelineView, tokenTable } from "/lib/kit/speech.js";

export const PARAKEET = ['brosoundml/weights/parakeet/0.6b-v3'];
export const QWEN_ASR = ['brosoundml/weights/qwen-asr/0.6B'];

/** Live app state (tests read it). */
export const lab = {
    engine: 'parakeet',
    parakeet: { model: null, tok: null, loading: false },   // bro.stt Parakeet + SentencePiece tokenizer
    qwen: { model: null, tok: null, loading: false },       // bro.stt QwenAsr + bro.lm Qwen BPE tokenizer
    running: false,     // a transcribe is in flight
    handle: null,       // its AsyncHandle
    result: null,       // last finished run: { engine, tokenIds, tokenFrames? }
    language: '',       // Qwen3-ASR's language line of the last run
    error: '',
    ui: null,           // { status, input, transcript, timeline, table, rows, engines }
    transcribe: null,
    setEngine: null,
};

const LABEL = { parakeet: 'Parakeet-TDT', qwen: 'Qwen3-ASR' };

export function start() {
    const { status } = boot();
    const badge = deviceBadge('#device');
    const el = ids('btn-transcribe', 'btn-cancel', 'run-meta', 'tokens-cap', 'context', 'lang');
    const transcript = transcriptView('#transcript', { placeholder: 'Load a model, then record or open a file.' });
    const timeline = timelineView('#timeline');
    const table = tokenTable('#tokens');
    const cur = () => lab[lab.engine];
    const ready = () => !!(cur().model && cur().tok);

    const input = clipInput('#input-bar', {
        onClip: (pcm) => {
            timeline.set({ clip: pcm, tokens: [] });
            showTokens(null);
            refresh();
            if (input.autorun && ready() && !lab.running) transcribe();
        },
        onError: (m) => status.error(m),
        onRecord: (on) => { if (on) status.busy('recording… speak, then stop'); },
    });

    const rows = {
        parakeet: modelRow('#model-parakeet', {
            loadId: 'btn-load-parakeet',
            fields: [{ id: 'model-parakeet-dir', label: 'model', what: 'Parakeet-TDT 0.6B', candidates: PARAKEET }],
            onLoad: ([dir]) => loadParakeet(dir),
            onMissing: (m) => { lab.error = m; status.error(m); },
        }),
        qwen: modelRow('#model-qwen', {
            loadId: 'btn-load-qwen',
            fields: [{ id: 'model-qwen-dir', label: 'model', what: 'Qwen3-ASR 0.6B', candidates: QWEN_ASR }],
            onLoad: ([dir]) => loadQwen(dir),
            onMissing: (m) => { lab.error = m; status.error(m); },
        }),
    };

    const engines = segmented('#engine', [['parakeet', LABEL.parakeet], ['qwen', LABEL.qwen]], {
        value: lab.engine, onChange: (v) => setEngine(v),
    });

    function refresh() {
        el.btnTranscribe.disabled = !ready() || !input.clip || lab.running;
        el.btnCancel.disabled = !lab.running;
    }

    /** Pick the engine; its model loads the first time. */
    function setEngine(id) {
        if (lab.running || !LABEL[id]) return;
        lab.engine = id;
        engines.value = id;
        document.body.dataset.engine = id;
        lab.result = null;
        transcript.set('');
        el.runMeta.textContent = '';
        showTokens(null);
        const e = cur();
        if (e.model && e.tok) status.ok(LABEL[id] + ' ready · record or open a clip');
        else if (!e.loading) rows[id].autoLoad();
        refresh();
    }

    function loaded(id) {
        if (lab.engine !== id) return;
        const m = lab[id].model;
        if (m.device) badge.set(m.device);
        status.ok(LABEL[id] + ' ready · record or open a clip');
        refresh();
        if (input.clip && input.autorun && !lab.running) transcribe();
    }

    // Model + SentencePiece tokenizer load in parallel, both async, so the UI
    // stays live during the weight upload.
    function loadParakeet(dir) {
        const e = lab.parakeet;
        e.model = null; e.tok = null; e.loading = true; lab.error = '';
        const row = rows.parakeet;
        row.busy(true);
        row.meta('');
        refresh();
        status.busy('loading Parakeet…');
        const fail = (what) => (err) => { e.loading = false; lab.error = what + ': ' + err; row.busy(false); status.error(lab.error); };
        const maybeReady = () => {
            if (!e.model || !e.tok) return;
            e.loading = false;
            row.busy(false);
            const m = e.model;
            row.meta((m.sampleRate / 1000) + ' kHz · vocab ' + m.vocabSize + ' · ' +
                     (m.frameSeconds * 1000).toFixed(0) + ' ms/frame · ' + e.tok.vocabCount + ' pieces');
            loaded('parakeet');
        };
        try {
            bro.stt.loadParakeet(dir, { onReady: (m) => { e.model = m; maybeReady(); }, onError: fail('model') });
            bro.stt.loadParakeetTokenizer(dir + '/tokenizer.json',
                { onReady: (t) => { e.tok = t; maybeReady(); }, onError: fail('tokenizer') });
        } catch (err) { fail('load')(err.message || err); }
    }

    function loadQwen(dir) {
        const e = lab.qwen;
        e.model = null; e.tok = null; e.loading = true; lab.error = '';
        const row = rows.qwen;
        row.busy(true);
        refresh();
        status.busy('loading Qwen3-ASR…');
        const fail = (m) => { e.loading = false; lab.error = m; row.busy(false); status.error(m); };
        try {
            e.tok = bro.lm.loadTokenizer({ vocabPath: dir + '/vocab.json', mergesPath: dir + '/merges.txt' });
        } catch (err) { fail('tokenizer: ' + (err.message || err)); return; }
        try {
            bro.stt.loadQwenAsr(dir, {
                onReady: (m) => {
                    e.model = m;
                    e.loading = false;
                    row.busy(false);
                    row.meta('asr_text id ' + m.asrTextId);
                    loaded('qwen');
                },
                onError: (err) => fail('load failed: ' + err),
            });
        } catch (err) { fail('load failed: ' + (err.message || err)); }
    }

    function showTokens(result) {
        const n = result && result.tokenFrames ? result.tokenIds.length : 0;
        el.tokensCap.hidden = !n;
        if (!n) { table.set([]); return; }
        const e = lab.parakeet, fs = e.model.frameSeconds, out = [];
        for (let i = 0; i < n; i++) {
            const id = result.tokenIds[i];
            out.push({ t: result.tokenFrames[i] * fs, piece: e.tok.decode([id]), id });
        }
        table.set(out);
        timeline.set({ clip: input.clip, tokens: out.map((r) => ({ t: r.t, text: r.piece })) });
    }

    // Qwen3-ASR: split the stream at the <asr_text> marker id.
    function renderQwen(stream, final) {
        const e = lab.qwen;
        const cut = stream.indexOf(e.model.asrTextId);
        const langIds = cut >= 0 ? stream.slice(0, cut) : stream;
        const textIds = cut >= 0 ? stream.slice(cut + 1) : [];
        const lang = e.tok.decode(langIds).replace(/^language\s*/i, '').trim();
        if (lang) { lab.language = lang; el.lang.textContent = lang; }
        transcript.set(e.tok.decode(textIds).trim(), !final);
    }

    function transcribe() {
        if (!ready()) { status.error('load a model first'); return; }
        if (!input.clip) { status.error('record or load audio first'); return; }
        if (lab.running) return;
        const engine = lab.engine, e = cur();
        const clip = input.clip;
        const stream = [];
        lab.running = true;
        lab.result = null;
        lab.language = '';
        el.lang.textContent = '—';
        transcript.set('', true);
        el.runMeta.textContent = '';
        refresh();
        status.busy('transcribing…');
        const t0 = Date.now();
        // Parakeet re-decodes the running id list each token: SentencePiece
        // detokenization is context-dependent at the boundary, so the whole
        // prefix (a few hundred ids) beats appending pieces.
        const show = (final) => (engine === 'qwen' ? renderQwen(stream, final) : transcript.set(e.tok.decode(stream), !final));
        const opts = {
            onToken: (id) => { stream.push(id); show(false); },
            onDone: (out, info) => {
                lab.running = false;
                lab.handle = null;
                refresh();
                if (info.error) { status.error('transcribe error: ' + info.error); return; }
                if (info.cancelled) { show(true); status.warn('cancelled'); return; }
                const secs = (Date.now() - t0) / 1000;
                const result = engine === 'qwen'
                    ? { engine, tokenIds: Array.from(out) }
                    : { engine, tokenIds: out.tokenIds, tokenFrames: out.tokenFrames };
                if (engine === 'qwen') renderQwen(result.tokenIds, true);
                else transcript.set(e.tok.decode(result.tokenIds).trim() || '(no speech)');
                el.runMeta.textContent = result.tokenIds.length + ' tokens · ' + secs.toFixed(2) + ' s · ' +
                    (clip.length / 16000 / Math.max(secs, 1e-3)).toFixed(1) + '× realtime';
                showTokens(result);
                lab.result = result;
                status.ok('done');
            },
        };
        const ctxText = el.context.value.trim();
        if (engine === 'qwen' && ctxText) opts.contextIds = e.tok.encode(ctxText);
        lab.handle = bro.stt.transcribe(e.model, clip, opts);
    }

    el.btnTranscribe.addEventListener('click', transcribe);
    el.btnCancel.addEventListener('click', () => { if (lab.handle) lab.handle.cancel(); });
    el.context.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') transcribe(); });

    lab.ui = { status, input, transcript, timeline, table, rows, engines };
    lab.transcribe = transcribe;
    lab.setEngine = setEngine;
    rows[lab.engine].autoLoad();
}
