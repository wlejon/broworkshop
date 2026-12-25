// YuE2 Radio — Live Genre Embedding Atlas & Studio Generative Radio.
//
// Hero cartographic map computed directly from YuE2-3B's model.embed_tokens
// (`yue.embedTags`), paired with low-latency Live Flow morphing, Song Radio
// auto-cut retuning, live track pinning (`embedCodecs`), and 4-stem Ableton export.

import { $, h, clear } from "/lib/kit/dom.js";
import { frameLoop } from "/lib/kit/ui.js";
import { pickFolderAsync } from "/lib/kit/ml.js";
import { findWeights } from "/lib/kit/weights.js";
import { prefStore } from "/lib/kit/prefs.js";
import { createModelDownload, findInstalled } from "./lib/model_download.js";
import { programPlayer, stemPlayer } from "./lib/player.js";
import { radioVisual } from "./lib/visual.js";
import { createNowPlaying } from "./lib/now_playing.js";
import { surfaceStore } from "./lib/embed_surface.js";
import { createFallbackAtlas, buildAtlasFromModel } from "./lib/genre_atlas.js";
import { createDirector } from "./lib/director.js";
import { createSongRadio } from "./lib/song_radio.js";
import { createEndlessRadio, BRANCH_PRESETS } from "./lib/endless_radio.js";
import { createLibrary } from "./lib/library.js";
import { buildControlSurface } from "./lib/surface_ui.js";
import { saveDir, setSaveDir, exportPrefs, setExportPrefs } from "./lib/takes.js";

// ── Lightweight Studio Status & Log ──────────────────────────────────────────
function createStatus() {
    const el = $('#status-toast');
    let timer = 0;
    const set = (msg, cls) => {
        if (!el) return;
        el.textContent = msg || '';
        el.className = 'status-toast' + (cls ? ' ' + cls : '');
        if (timer) clearTimeout(timer);
        if (msg && cls !== 'busy') timer = setTimeout(() => { if (el.textContent === msg) el.textContent = ''; }, 5000);
    };
    return {
        set: (m) => set(m, ''),
        ok: (m) => set(m, 'ok'),
        warn: (m) => set(m, 'warn'),
        error: (m) => set(m, 'err'),
        busy: (m) => set(m, 'warn'),
    };
}

function createLog() {
    const host = $('#log');
    return {
        add(msg, cls) {
            if (!host) return;
            const d = new Date();
            const ts = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0');
            host.prepend(h('div' + (cls ? '.' + cls : ''), null, '[' + ts + '] ' + msg));
            while (host.children.length > 80) host.lastChild.remove();
        },
    };
}

const status = createStatus();
const log = createLog();

// ── State & Models ───────────────────────────────────────────────────────────
let yue = null, vae = null, sep = null;
let workspace = 'flow'; // Land directly on Live Map for instant effortless listening!
let pendingStreamStart = null; // 'flow' | 'songs' — seamless auto-switch when user clicks Play on the other mode
let genreAtlas = createFallbackAtlas('genres');
let instAtlas = createFallbackAtlas('instruments');

const store = surfaceStore();
let activeState = store.get(store.activeId());
const director = createDirector({ getAtlases: () => ({ genres: genreAtlas, instruments: instAtlas }) });
const progPlayer = programPlayer();
const libPlayer = stemPlayer();
const replayPlayer = stemPlayer();

// Model folders: the ones last loaded or picked, else the ones found on disk.
const modelPrefs = prefStore('yue2-radio.models', { model: '', vae: '', sep: '', arWeights: 'int8', showPanel: false });
const dirOk = (d) => { try { return !!d && require('node:fs').existsSync(d); } catch { return false; } };
// They lie outside the app: until it may read files they are looked for when asked for.
const mayLook = () => !bro.app.permissions.undecided.includes('files');
let modelFound = '', vaeFound = '', sepFound = '', looked = false;
function findModels() {
    looked = true;
    modelFound = dirOk(modelPrefs.data.model) ? modelPrefs.data.model
        : (findWeights(['YuE2-3B'], 'qwen.tiktoken') || findInstalled('model'));
    vaeFound = dirOk(modelPrefs.data.vae) ? modelPrefs.data.vae
        : (findWeights(['brosoundml/weights/yue2-vae', 'yue2-vae'], 'model.safetensors') || findInstalled('vae'));
    sepFound = dirOk(modelPrefs.data.sep) ? modelPrefs.data.sep
        : (findWeights(['brosoundml/weights/htdemucs_ft', 'htdemucs_ft'], 'config.json') || findInstalled('sep'));
    if (modelFound) $('#model-dir').value = modelFound;
    if (vaeFound) $('#vae-dir').value = vaeFound;
    if (sepFound) $('#sep-dir').value = sepFound;
}
if (mayLook()) findModels();
$('#ar-weights').value = modelPrefs.data.arWeights || 'int8';

function setModelsPanel(show) {
    $('#engine-popover').hidden = !show;
    $('#btn-engine-toggle').classList.toggle('open', show);
}
setModelsPanel(modelPrefs.data.showPanel === true);

function setEnginePill(label, cls) {
    $('#engine-label').textContent = label;
    $('#engine-dot').className = 'pill-dot' + (cls ? ' ' + cls : '');
}
// Until YuE2 and the VAE are loaded the pill reads "Load models" (red), and
// clicking it downloads whatever is missing and loads them.
let coreLoading = false;
const LOAD_MODELS = 'Load models';
function showLoadModels() {
    setEnginePill(LOAD_MODELS, 'err');
    $('#btn-engine-toggle').title = 'YuE2 is not loaded: click to download (if needed) and load it';
}

function loadCoreModels(modelDir, vaeDir) {
    if (!bro.music || bro.music.available === false) {
        status.error('bro.music unavailable');
        setEnginePill('Unavailable', 'err');
        return;
    }
    if (!modelDir || !vaeDir) {
        status.warn('Set the YuE2-3B and VAE model folders');
        setModelsPanel(true);
        return;
    }
    if (songRadio.running || endlessRadio.running) {
        status.warn('Stop active stream before reloading models');
        return;
    }
    // Free the weights already loaded (several GB of VRAM) before loading
    // again, so a reload never holds two copies.
    for (const m of [yue, vae]) {
        try { if (m && m.loaded) m.dispose(); } catch (e) { log.add('Unload: ' + e.message, 'warn'); }
    }
    yue = null; vae = null;
    coreLoading = true;
    $('#btn-load-core').disabled = true;
    $('#core-status').textContent = 'loading…';
    $('#core-status').className = 'chip warn';
    setEnginePill('Loading…', 'warn');
    status.busy('Loading YuE2-3B + VAE…');
    const t0 = performance.now();
    let pending = 2;
    const done = () => {
        if (--pending) return;
        coreLoading = false;
        $('#btn-load-core').disabled = false;
        if (yue && vae) {
            modelPrefs.set({ model: modelDir, vae: vaeDir, arWeights: $('#ar-weights').value });
            const sec = ((performance.now() - t0) / 1000).toFixed(1);
            try {
                const ta = performance.now();
                genreAtlas = buildAtlasFromModel(yue, 'genres');
                instAtlas = buildAtlasFromModel(yue, 'instruments');
                surface.refreshAtlases(genreAtlas, instAtlas);
                log.add(`Mapped ${genreAtlas.points.length} genres + ${instAtlas.points.length} instruments from YuE2 embed_tokens in ${(performance.now() - ta).toFixed(0)}ms`, 'ok');
            } catch (e) {
                log.add('Atlas projection fallback: ' + e.message, 'warn');
            }
            $('#core-status').textContent = yue.device + ' · ' + yue.arWeights;
            $('#core-status').className = 'chip ok';
            setEnginePill(yue.device + ' · Ready', 'ok');
            $('#btn-engine-toggle').title = 'Models, folders, stream and visualizer settings';
            status.ok('Ready (' + sec + 's) — click any genre on the map to play live!');
            log.add('Loaded YuE2 (' + yue.device + ', ' + yue.arWeights + ') + VAE in ' + sec + 's', 'ok');
        } else {
            $('#core-status').textContent = 'error';
            $('#core-status').className = 'chip err';
            showLoadModels();
        }
        syncUi();
    };
    bro.music.loadYuE2(modelDir, {
        arWeights: $('#ar-weights').value,
        onReady: (m) => { yue = m; done(); },
        onError: (e) => { status.error('YuE2: ' + e); log.add('YuE2: ' + e, 'err'); done(); },
    });
    bro.music.loadVae(vaeDir, {
        decoderOnly: true,
        onReady: (v) => { vae = v; done(); },
        onError: (e) => { status.error('VAE: ' + e); log.add('VAE: ' + e, 'err'); done(); },
    });
}

function loadSeparator(dir) {
    if (!bro.music || typeof bro.music.loadSeparator !== 'function') {
        status.error('HTDemucs separator unavailable');
        return;
    }
    if (!dir) { status.warn('Set HTDemucs folder path first'); return; }
    $('#btn-sep-load').disabled = true;
    $('#sep-badge').textContent = 'loading…';
    $('#sep-badge').className = 'chip warn';
    bro.music.loadSeparator(dir, {
        onReady: (s) => {
            sep = s;
            modelPrefs.set({ sep: dir });
            $('#btn-sep-load').disabled = false;
            $('#sep-badge').textContent = s.device;
            $('#sep-badge').className = 'chip ok';
            log.add('HTDemucs 4-stem separator loaded on ' + s.device, 'ok');
            syncUi();
        },
        onError: (e) => {
            $('#btn-sep-load').disabled = false;
            $('#sep-badge').textContent = 'error';
            $('#sep-badge').className = 'chip err';
            status.error('HTDemucs: ' + e);
            log.add('HTDemucs: ' + e, 'err');
        },
    });
}

// ── Controllers ──────────────────────────────────────────────────────────────
let library = null;

const songRadio = createSongRadio({
    models: () => ({ yue, vae }),
    station: () => activeState,
    director,
    player: progPlayer,
    canStart: () => !endlessRadio.running && (!library || !library.busy),
    onRunning: (running) => {
        if (!running && pendingStreamStart === 'flow') {
            pendingStreamStart = null;
            setTimeout(() => endlessRadio.start(), 0);
        }
        syncUi();
    },
    onChange: () => renderSongRadio(),
    onSaved: (info) => {
        if (library) {
            library.refreshList();
            if (info.wantStems && sep && sep.loaded) {
                const it = library.items.find((x) => x.stem === info.stem);
                if (it) library.runStemExport(it);
            }
        }
    },
    log, status,
});

const endlessRadio = createEndlessRadio({
    models: () => ({ yue, vae }),
    station: () => activeState,
    director,
    player: progPlayer,
    canStart: () => !songRadio.running && (!library || !library.busy),
    onRunning: (running) => {
        if (!running && pendingStreamStart === 'songs') {
            pendingStreamStart = null;
            setTimeout(() => songRadio.start(), 0);
        }
        syncUi();
    },
    onChange: () => renderEndless(),
    onSaved: () => { if (library) library.refreshList(); },
    log, status,
});

function pinLiveFlowSound() {
    if (!yue || !yue.loaded) { status.warn('Wait for YuE2 model to load first'); return; }
    const tokens = endlessRadio.getLastTokens();
    if (!tokens || tokens.length < 12) { status.warn('Wait for the first live chunk to sample (~2s)'); return; }
    try {
        const embed = yue.embedCodecs(tokens, 12);
        const snap = endlessRadio.snapshot();
        const label = (snap.currentTag || 'Live Sound').slice(0, 24);
        surface.addAnchor({ label, kind: 'audio', source: 'Live Flow · ' + label, embed });
        status.ok('Pinned live sound ◆ "' + label + '" onto the map');
    } catch (e) { status.error('Pin Sound: ' + e.message); }
}

function pinTrackByIndex(songIndex) {
    const c = songRadio.conceptOf(songIndex);
    const take = songRadio.getTake(songIndex);
    let embed = null, kind = 'embed';
    if (yue && yue.loaded && take && take.semantic && take.semantic.length >= 12) {
        try { embed = yue.embedCodecs(take.semantic, 12); kind = 'audio'; } catch (_) {}
    }
    if (!embed && c && c.tagEmbeds) {
        embed = Float32Array.from(c.tagEmbeds);
        kind = 'atlas';
    }
    if (!embed && yue && yue.loaded && c && c.style) {
        try { embed = yue.embedTags(c.style, 12); kind = 'text'; } catch (_) {}
    }
    if (!embed) { status.warn('No embedding available yet for this track'); return; }
    const label = (c && c.title) || ('Track #' + songIndex);
    surface.addAnchor({ label, kind, source: (c && c.surfaceLabel) || label, embed });
    status.ok('Pinned ◆ "' + label + '" onto the map');
}

library = createLibrary({
    models: () => ({ yue, vae, sep }),
    stemPlayer: libPlayer,
    canUseYue: () => !songRadio.running && !endlessRadio.running,
    onSeedRadio: (item, take) => {
        if (yue && yue.loaded && take && take.semantic && take.semantic.length >= 12) {
            try {
                const emb = yue.embedCodecs(take.semantic, 12);
                surface.addAnchor({ label: item.title, kind: 'audio', source: item.title, embed: emb });
                switchWorkspace('flow');
                status.ok('Pinned "' + item.title + '" onto the map');
                return;
            } catch (_) {}
        }
        activeState.promptMode = 'override';
        activeState.promptText = item.style || item.title;
        $('#nl-drawer').hidden = false;
        $('#btn-nl-toggle').classList.add('on');
        surface.syncFromState();
        switchWorkspace('flow');
        applySurfaceChange({ userAction: true, force: true });
    },
    onRestyleRadio: (item, take) => {
        switchWorkspace('songs');
        const abc = take && take.plan ? take.plan.abc : (take && take.abc ? take.abc : '');
        const rc = director.restyleScoreOf({ title: item.title, instrumental: true }, abc, activeState);
        if (songRadio.running) {
            songRadio.requestCustom({ title: rc.title, style: '', tagEmbeds: rc.tagEmbeds, vocalMode: 'instrumental', cot: 'full', abc });
        } else {
            status.ok('Prepared score re-voicing of "' + item.title + '"');
        }
    },
    log, status,
});

const surface = buildControlSurface({
    store,
    state: () => activeState,
    getAtlases: () => ({ genres: genreAtlas, instruments: instAtlas }),
    status,
    // A typed sound's [12, 2048] tag embedding; null until YuE2 is loaded.
    embedText: (text) => (yue && yue.loaded ? yue.embedTags(text, 12) : null),
    // The music's pulse (lib/visual.js); the visualizer is made further down.
    pulse: () => { try { return vis.pulse(); } catch (_) { return null; } },
    modelReady: () => !!(yue && yue.loaded),
    onSelectPreset: (id) => {
        store.setActive(id);
        activeState = store.get(id);
        surface.syncFromState();
        applySurfaceChange({ userAction: true, force: true });
    },
    onSurfaceChanged: (meta) => applySurfaceChange(meta || {}),
    onPinTextAnchor: (text, kind, opts) => {
        if (!yue || !yue.loaded) { status.warn('Wait for YuE2 model to load first'); return false; }
        try {
            const emb = yue.embedTags(text, 12);
            const map = surface.addAnchor({ label: text.slice(0, 24), kind: kind || 'text', source: text, embed: emb });
            if (!(opts && opts.fromSearch)) $('#nl-prompt').value = '';
            status.ok('Placed ◆ "' + text.slice(0, 24) + '" on the ' + (map === 'instruments' ? 'Instruments' : 'Genres') + ' map');
            return true;
        } catch (e) { status.error('embedTags: ' + e.message); return false; }
    },
    onKnob: (name, val) => {
        if (endlessRadio.running) endlessRadio.setKnob(name, val);
        else if (songRadio.running) songRadio.setKnob(name, val);
        else activeState.knobs[name] = val;
    },
});

function applySurfaceChange(meta) {
    const liveOn = activeState.liveAuto !== false;
    const shouldAct = meta.force || liveOn;
    if (!shouldAct) return;

    // Song-Radio-only settings (Score) leave Live Flow alone.
    if (meta.songsOnly && !songRadio.running) return;

    // 1. If a stream is already running, live-update it immediately!
    if (endlessRadio.running) {
        const useRaw = activeState.promptMode === 'override' && activeState.promptText && activeState.promptText.trim();
        if (useRaw) {
            endlessRadio.steerNow({
                style: activeState.promptText.trim(),
                tagEmbeds: null,
                tag: activeState.promptText.trim().slice(0, 32),
                knobs: Object.assign({}, activeState.knobs),
                coords: activeState.coords.slice(),
            });
        } else {
            const built = director.compileEmbeds(activeState, Math.random, { noDrift: true });
            endlessRadio.steerNow({
                style: '',
                tagEmbeds: built.tagEmbeds,
                tag: built.label,
                knobs: Object.assign({}, activeState.knobs),
                coords: built.coords,
                instCoords: built.instCoords,
            });
        }
        renderEndless();
        return;
    }

    if (songRadio.running) {
        songRadio.applyAllKnobs(activeState.knobs);
        songRadio.flushAndRetune('map', liveOn); // liveOn -> auto-crossfade to fresh track when ready!
        renderSongRadio();
        return;
    }

    // 2. Auto-start listening on first map click/drag when models are ready & Live Updates is ON!
    if (meta.userAction && liveOn && yue && vae && !library.busy && !globalThis.advanceTime) {
        replayPlayer.stop();
        if (workspace === 'flow') endlessRadio.start();
        else if (workspace === 'songs') songRadio.start();
    }
}

const vis = radioVisual($('#np-vis'), $('#vis-ctl'));

// ── Workspace & Header Wiring ────────────────────────────────────────────────
function switchWorkspace(ws) {
    workspace = ws;
    document.body.className = 'studio-app ws-' + ws;
    for (const b of document.querySelectorAll('#ws-nav button')) b.classList.toggle('active', b.dataset.ws === ws);
    for (const d of document.querySelectorAll('[data-dock-pane]')) d.hidden = d.dataset.dockPane !== ws;
    const libPane = document.querySelector('[data-ws-pane="library"]');
    if (libPane) libPane.hidden = ws !== 'library';
    const driftRow = $('#drift-row');
    if (driftRow) driftRow.hidden = ws !== 'songs';

    if (ws === 'library') library.refreshList();
    else {
        libPlayer.pause();
        surface.redrawMap();
    }
    syncUi();
}

for (const b of document.querySelectorAll('#ws-nav button')) {
    b.addEventListener('click', () => switchWorkspace(b.dataset.ws));
}

$('#btn-help-toggle').addEventListener('click', () => {
    const bar = $('#help-bar');
    bar.hidden = !bar.hidden;
    $('#btn-help-toggle').classList.toggle('on', !bar.hidden);
    surface.redrawMap();
});
$('#btn-engine-toggle').addEventListener('click', () => {
    if (!(yue && vae) && !coreLoading && !modelDownload.busy && bro.music && bro.music.available !== false) {
        startModels();
        return;
    }
    const show = $('#engine-popover').hidden;
    setModelsPanel(show);
    modelPrefs.set({ showPanel: show });
    surface.redrawMap();
});
// Picking the second folder of a pair that is now complete loads them.
const loadIfSet = () => {
    const m = $('#model-dir').value.trim(), v = $('#vae-dir').value.trim();
    if (dirOk(m) && dirOk(v) && !(yue && vae)) loadCoreModels(m, v);
};
// Missing weights: a Download button in the Models panel fetches them.
const modelDownload = createModelDownload({
    missing: () => ['model', 'vae'].filter((k) => !dirOk($(k === 'model' ? '#model-dir' : '#vae-dir').value.trim())),
    onInstalled: (k, dir) => {
        $(k === 'model' ? '#model-dir' : '#vae-dir').value = dir;
        modelPrefs.set({ [k]: dir });
    },
    onAllInstalled: loadIfSet,
    onProgress: (frac) => setEnginePill('Downloading ' + Math.floor(frac * 100) + '%', 'warn'),
    onFailed: () => showLoadModels(),
    status, log,
});
// The pill's "Load models": fetch what is missing (the download loads them
// when it is done), else load the folders that are set.
function startModels() {
    if (!looked) { findModels(); library.refreshList(); modelDownload.refresh(); }
    if (modelDownload.download && ['#model-dir', '#vae-dir'].some((id) => !dirOk($(id).value.trim()))) {
        setEnginePill('Downloading…', 'warn');
        modelDownload.download();
        return;
    }
    loadCoreModels($('#model-dir').value.trim(), $('#vae-dir').value.trim());
}
for (const id of ['#model-dir', '#vae-dir']) $(id).addEventListener('input', () => modelDownload.refresh());
$('#btn-model-pick').addEventListener('click', async () => {
    const d = await pickFolderAsync($('#model-dir').value || undefined);
    if (d) { $('#model-dir').value = d; modelPrefs.set({ model: d }); modelDownload.refresh(); loadIfSet(); }
});
$('#btn-vae-pick').addEventListener('click', async () => {
    const d = await pickFolderAsync($('#vae-dir').value || undefined);
    if (d) { $('#vae-dir').value = d; modelPrefs.set({ vae: d }); modelDownload.refresh(); loadIfSet(); }
});
$('#btn-load-core').addEventListener('click', () => loadCoreModels($('#model-dir').value.trim(), $('#vae-dir').value.trim()));
$('#btn-sep-pick').addEventListener('click', async () => {
    const d = await pickFolderAsync($('#sep-dir').value || undefined);
    if (d) $('#sep-dir').value = d;
});
$('#btn-sep-load').addEventListener('click', () => loadSeparator($('#sep-dir').value.trim()));

const setMasterVol = (v) => { progPlayer.setVolume(v); libPlayer.setVolume(v); replayPlayer.setVolume(v); };
const setMasterMute = (m) => {
    progPlayer.setMuted(m); libPlayer.setMuted(m); replayPlayer.setMuted(m);
    $('#btn-mute').textContent = m ? 'MUTE' : 'VOL';
};
$('#master-vol').addEventListener('input', (e) => setMasterVol(parseFloat(e.target.value)));
$('#btn-mute').addEventListener('click', () => setMasterMute(!progPlayer.muted));

function showSaveDir() { $('#save-dir-label').textContent = saveDir(); $('#save-dir-label').title = saveDir(); }
showSaveDir();
$('#btn-save-dir').addEventListener('click', async () => {
    const d = await pickFolderAsync(saveDir());
    if (d) { setSaveDir(d); showSaveDir(); library.refreshList(); }
});

// ── Song Radio dock: Up Next & Recently Played ───────────────────────────────
let editingAbcSong = -1;
let lastQueueKey = '', lastPlayedKey = '';

function replayFromMemory(songIndex, title) {
    const a = songRadio.getAudio(songIndex);
    if (!a) { status.warn('Audio for "' + title + '" is no longer in memory'); return; }
    progPlayer.setPaused(true);
    replayPlayer.load(a, null);
    replayPlayer.play(0);
    status.ok('Replaying "' + title + '" (live radio paused)');
    syncUi();
}

function renderSongRadio() {
    const snap = songRadio.snapshot();
    $('#nav-dot-songs').hidden = !snap.running;
    $('#sr-queue-meta').textContent = snap.readyAhead + '/' + snap.queue.length + ' ready';

    const qKey = snap.queue.map((q) => q.row.index + ':' + (q.row.ready ? 1 : 0) + ':' + Math.floor(q.row.decodedFrames / 25) + ':' + (q.abc ? 1 : 0)).join(',');
    if (qKey !== lastQueueKey) {
        lastQueueKey = qKey;
        const host = clear($('#sr-queue'));
        if (!snap.queue.length) host.appendChild(h('div.empty-hint', null, snap.running ? 'Building next previews…' : 'Click the map or press Tune In'));
        for (const item of snap.queue) {
            const r = item.row, c = item.concept;
            const title = (c && c.title) || r.tag || ('#' + r.index);
            const sub = c ? [c.surfaceLabel || '', c.instrumental ? 'Inst' : 'Wordless'].filter(Boolean).join(' · ') : '';
            const pct = r.ready ? 100 : (r.previewFrames > 0 ? Math.min(99, Math.round((r.decodedFrames / r.previewFrames) * 100)) : (r.planned ? 25 : 8));
            host.appendChild(h('div.q-card' + (r.ready ? '.ready' : ''), null,
                h('div.q-main', null,
                    h('div.q-title', null, title),
                    h('div.q-sub', null, sub || (r.ready ? 'ready' : 'building…')),
                    h('div.q-bar', null, h('div.q-bar-fill', { style: 'width:' + pct + '%' }))),
                h('button.btn.xs' + (r.ready ? '.mint' : ''), { title: 'Jump directly', onclick: () => songRadio.skipTo(r.index) }, 'Jump'),
                item.abc ? h('button.btn.xs.ghost', { title: 'Edit ABC score', onclick: () => openAbcModal(r.index, title, item.abc) }, 'ABC') : null,
                h('button.btn.xs.danger-ghost', { title: 'Drop', onclick: () => songRadio.drop(r.index) }, '×')));
        }
    }

    const pKey = snap.played.map((p) => p.index + ':' + (p.saved ? 1 : 0)).join(',');
    if (pKey !== lastPlayedKey) {
        lastPlayedKey = pKey;
        const ph = clear($('#sr-played'));
        if (!snap.played.length) ph.appendChild(h('div.empty-hint', null, 'No tracks played yet'));
        for (const p of snap.played) {
            ph.appendChild(h('div.played-card', null,
                h('div.q-main', null, h('div.q-title', null, p.title), h('div.q-sub', null, p.tags)),
                h('button.btn.xs.mint', { title: 'Pin onto map', onclick: () => pinTrackByIndex(p.index) }, '⊕'),
                h('button.btn.xs', { onclick: () => replayFromMemory(p.index, p.title) }, '▶'),
                p.saved ? h('span.chip.ok', null, '✓') : h('button.btn.xs.accent-soft', { onclick: () => songRadio.save(p.index, false) }, '♥')));
        }
    }
}

function openAbcModal(songIndex, title, abc) {
    editingAbcSong = songIndex;
    $('#abc-modal-title').textContent = 'ABC Score · ' + title;
    $('#abc-modal-text').value = abc;
    $('#abc-modal').hidden = false;
}
$('#abc-modal-close').addEventListener('click', () => { $('#abc-modal').hidden = true; editingAbcSong = -1; });
$('#abc-modal-apply').addEventListener('click', () => {
    if (editingAbcSong >= 0) songRadio.setPlan(editingAbcSong, $('#abc-modal-text').value);
    $('#abc-modal').hidden = true;
    editingAbcSong = -1;
});

$('#sr-autokeep').addEventListener('change', (e) => songRadio.setKeepUnSkipped(e.target.checked));

$('#sr-req-toggle').addEventListener('click', () => { $('#sr-req-box').hidden = !$('#sr-req-box').hidden; });
$('#sr-req-send').addEventListener('click', () => {
    const style = $('#sr-req-style').value.trim();
    if (!style) { status.warn('Enter a description for your request'); return; }
    songRadio.requestCustom({
        style,
        title: $('#sr-req-title').value.trim(),
        vocalMode: $('#sr-req-vocal').value,
        customLyrics: $('#sr-req-lyrics').value.trim(),
    });
    $('#sr-req-style').value = '';
    $('#sr-req-title').value = '';
    $('#sr-req-box').hidden = true;
});

// Stream settings in Engine popover
$('#opt-ahead').addEventListener('change', (e) => songRadio.setAheadSongs(parseInt(e.target.value, 10) || 3));
$('#opt-preview').addEventListener('change', (e) => songRadio.setPreviewSeconds(parseFloat(e.target.value) || 0));
$('#opt-prev-ode').addEventListener('change', (e) => songRadio.setPreviewOdeSteps(parseInt(e.target.value, 10) || 16));
$('#opt-full-ode').addEventListener('change', (e) => songRadio.setFullOdeSteps(parseInt(e.target.value, 10) || 32));
$('#opt-autostems').checked = !!exportPrefs().autoStems;
$('#opt-autostems').addEventListener('change', (e) => setExportPrefs({ autoStems: e.target.checked }));

// ── Transport: play, stop, hand over between the two engines ─────────────────
const ENGINES = { flow: endlessRadio, songs: songRadio };
const MODE_NAME = { flow: 'Live Map', songs: 'Song Radio' };

/** Start `mode`; if the other engine is on air it stops first and `mode` starts when it has. */
function playMode(mode) {
    replayPlayer.stop();
    const other = mode === 'flow' ? 'songs' : 'flow';
    if (ENGINES[mode].running) return;
    if (ENGINES[other].running) {
        pendingStreamStart = mode;
        ENGINES[other].stop();
        status.busy('Switching from ' + MODE_NAME[other] + ' to ' + MODE_NAME[mode] + '…');
        return;
    }
    ENGINES[mode].start();
}

function togglePause() {
    replayPlayer.stop();
    progPlayer.setPaused(!progPlayer.paused);
    nowPlaying.render();
}

const nowPlaying = createNowPlaying({
    songRadio, endlessRadio,
    workspace: () => workspace,
    loaded: () => !!(yue && vae),
    loading: () => coreLoading,
    separatorReady: () => !!(sep && sep.loaded),
    play: playMode,
    stop: (mode) => ENGINES[mode].stop(),
    togglePause,
    replayPrevious: () => { const p = songRadio.snapshot().played[0]; if (p) replayFromMemory(p.index, p.title); },
    skip: () => { replayPlayer.stop(); songRadio.skip(); },
    save: () => {
        if (nowPlaying.source() === 'flow') endlessRadio.saveClip(60);
        else songRadio.save(songRadio.onAir, false);
    },
    pin: () => {
        if (nowPlaying.source() === 'flow') pinLiveFlowSound();
        else pinTrackByIndex(songRadio.onAir);
    },
});
nowPlaying.bind();

// ── Live Map dock: branches & score lock ─────────────────────────────────────
const bpHost = clear($('#fl-branch-presets'));
for (const bp of BRANCH_PRESETS) {
    bpHost.appendChild(h('button.btn.xs', { onclick: () => endlessRadio.openBranch(bp) }, '+ ' + bp.label));
}

let lastBranchKey = '';
function renderEndless() {
    const snap = endlessRadio.snapshot();
    $('#nav-dot-flow').hidden = !snap.running;
    $('#fl-branch-add').disabled = !snap.running;
    const scoreState = snap.scoreLocked ? 'score locked' : 'free tempo';
    if ($('#fl-score-state').textContent !== scoreState) $('#fl-score-state').textContent = scoreState;

    const bKey = snap.branches.map((b) => b.id + ':' + b.rendered + ':' + (b.committing ? 1 : 0)).join(',');
    if (bKey !== lastBranchKey) {
        lastBranchKey = bKey;
        const bh = clear($('#fl-branches'));
        if (!snap.branches.length) bh.appendChild(h('div.empty-hint', null, 'Play Live, then fork a parallel branch to audition transitions'));
        for (const b of snap.branches) {
            bh.appendChild(h('div.branch-card', null,
                h('div.q-main', null, h('div.q-title', null, '#' + b.id + ' ' + (b.tag || 'Branch')), h('div.q-sub', null, b.rendered + ' chunks')),
                b.committing ? h('span.chip.ok', null, 'committing…') : h('button.btn.xs.accent', { onclick: () => endlessRadio.commitBranch(b.id) }, 'Commit'),
                h('button.btn.xs.danger-ghost', { onclick: () => endlessRadio.discardBranch(b.id) }, '×')));
        }
    }
}

$('#fl-branch-add').addEventListener('click', () => {
    const s = $('#fl-branch-custom').value.trim();
    if (!s) return;
    endlessRadio.openBranch({ style: s, label: s.split(',')[0].trim() || 'Custom' });
    $('#fl-branch-custom').value = '';
});
$('#fl-score-apply').addEventListener('click', () => endlessRadio.setScoreLock($('#fl-score').value));
$('#fl-score-clear').addEventListener('click', () => { $('#fl-score').value = ''; endlessRadio.setScoreLock(null); });

// ── Keyboard Shortcuts ───────────────────────────────────────────────────────
window.addEventListener('keydown', (e) => {
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const onAir = endlessRadio.running || songRadio.running;
    const key = e.key.toLowerCase();
    if (e.code === 'Space') {
        e.preventDefault();
        if (onAir) togglePause();
        else if (workspace === 'library') $('#lib-play').click();
        else if (yue && vae) playMode(nowPlaying.home());
    } else if (key === 'p' && onAir) {
        if (!$('#np-pin').disabled) $('#np-pin').click();
    } else if (key === 's' && onAir) {
        if (!$('#np-save').disabled) $('#np-save').click();
    } else if (key === 'n' && songRadio.running) {
        replayPlayer.stop();
        songRadio.skip();
    } else if (key === 'm' && songRadio.running) {
        songRadio.moreLikeThis();
    }
});

function syncMapLiveOverlay() {
    if (endlessRadio.running) {
        const snap = endlessRadio.snapshot();
        surface.setOnAir(snap.onAirCoords, snap.onAirInstCoords);
        if (snap.plannedEta) {
            surface.setEta({
                active: true,
                remainingSec: snap.etaRemaining,
                totalSec: snap.etaTotal,
                label: snap.plannedEta.tag,
            });
        } else if (snap.steeringPending) {
            surface.setEta({
                active: true,
                remainingSec: 0,
                totalSec: 0,
                label: 'queuing…',
            });
        } else {
            surface.setEta(null);
        }
    } else if (songRadio.running) {
        const snap = songRadio.snapshot();
        surface.setOnAir(
            snap.airConcept && snap.airConcept.coords && snap.airConcept.coords.length ? snap.airConcept.coords : null,
            snap.airConcept && snap.airConcept.instCoords ? snap.airConcept.instCoords : null
        );
        surface.setEta(snap.retuning ? {
            active: true,
            remainingSec: 0,
            totalSec: 0,
            label: 'switching…',
        } : null);
    } else {
        surface.setOnAir(null, null);
        surface.setEta(null);
    }
}

function syncUi() {
    renderSongRadio();
    renderEndless();
    $('#brand-dot').classList.toggle('live', songRadio.running || endlessRadio.running);
    nowPlaying.render();
    syncMapLiveOverlay();
}

// ── Boot & Frame Loop ────────────────────────────────────────────────────────
surface.bind();
library.bind();
switchWorkspace('flow');

frameLoop((dt) => {
    songRadio.tick();
    endlessRadio.tick();
    replayPlayer.tick();
    library.tick();
    syncMapLiveOverlay();
    vis.tick(dt);
    nowPlaying.render();

    if (endlessRadio.running) renderEndless();
    if (songRadio.running) renderSongRadio();
    // The maps carry the on-air marker and morph ring, so they redraw every frame while a stream plays.
    if (workspace !== 'library' && (endlessRadio.running || songRadio.running)) {
        surface.redrawMap();
    } else if (workspace !== 'library') {
        surface.redrawMapsIfResized();
    }
});

// Expose clean test hooks
globalThis.__yue2Radio = {
    store, director, songRadio, endlessRadio, library, surface, switchWorkspace, nowPlaying,
    programPlayer: progPlayer,
    pulse: () => vis.pulse(),
    modelsReady: () => !!(yue && vae),
    atlases: () => ({ genres: genreAtlas, instruments: instAtlas }),
    modelDownload,
    yue: () => yue,
    state: () => activeState,
    atlas: () => genreAtlas,
    instAtlas: () => instAtlas,
};

if (!bro.music || bro.music.available === false) {
    setEnginePill('No Music', 'err');
    status.error('bro.music is unavailable in this build');
} else if (modelFound && vaeFound) {
    if (!globalThis.advanceTime) {
        loadCoreModels(modelFound, vaeFound);
        if (sepFound) loadSeparator(sepFound);
    } else {
        showLoadModels();
    }
} else {
    showLoadModels();
    if (looked) status.warn('YuE2 is not on this machine: click Load models to download it');
}
