// YuE2 Radio — Live Genre Embedding Atlas & Studio Generative Radio.
//
// Hero cartographic map computed directly from YuE2-3B's model.embed_tokens
// (`yue.embedTags`), paired with low-latency Live Flow morphing, Song Radio
// auto-cut retuning, live track pinning (`embedCodecs`), and 4-stem Ableton export.

import { $, h, clear } from "/lib/kit/dom.js";
import { frameLoop } from "/lib/kit/ui.js";
import { pickFolderAsync } from "/lib/kit/ml.js";
import { findWeights } from "/lib/kit/weights.js";
import { programPlayer, stemPlayer, PROGRAM_RATE } from "./lib/player.js";
import { radioVisual } from "./lib/visual.js";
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

function setText(el, val) {
    const s = String(val == null ? '' : val);
    if (el && el.textContent !== s) el.textContent = s;
}
function setClass(el, cls) {
    if (el && el.className !== cls) el.className = cls;
}

const store = surfaceStore();
let activeState = store.get(store.activeId());
const director = createDirector({ getAtlases: () => ({ genres: genreAtlas, instruments: instAtlas }) });
const progPlayer = programPlayer();
const libPlayer = stemPlayer();
const replayPlayer = stemPlayer();

const modelFound = findWeights(['YuE2-3B'], 'qwen.tiktoken');
const vaeFound = findWeights(['brosoundml/weights/yue2-vae', 'yue2-vae'], 'model.safetensors');
const sepFound = findWeights(['brosoundml/weights/htdemucs_ft', 'htdemucs_ft'], 'config.json');
if (modelFound) $('#model-dir').value = modelFound;
if (vaeFound) $('#vae-dir').value = vaeFound;
if (sepFound) $('#sep-dir').value = sepFound;

function setEnginePill(label, cls) {
    $('#engine-label').textContent = label;
    $('#engine-dot').className = 'pill-dot' + (cls ? ' ' + cls : '');
}

function loadCoreModels(modelDir, vaeDir) {
    if (!bro.music || bro.music.available === false) {
        status.error('bro.music unavailable');
        setEnginePill('Unavailable', 'err');
        return;
    }
    if (!modelDir || !vaeDir) {
        status.warn('Set YuE2-3B and VAE model folders in Engine settings');
        $('#engine-popover').hidden = false;
        return;
    }
    if (songRadio.running || endlessRadio.running) {
        status.warn('Stop active stream before reloading models');
        return;
    }
    yue = null; vae = null;
    $('#btn-load-core').disabled = true;
    $('#core-status').textContent = 'loading…';
    $('#core-status').className = 'chip warn';
    setEnginePill('Loading…', 'warn');
    status.busy('Loading YuE2-3B + VAE…');
    const t0 = performance.now();
    let pending = 2;
    const done = () => {
        if (--pending) return;
        $('#btn-load-core').disabled = false;
        if (yue && vae) {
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
            status.ok('Ready (' + sec + 's) — click any genre on the map to play live!');
            log.add('Loaded YuE2 (' + yue.device + ', ' + yue.arWeights + ') + VAE in ' + sec + 's', 'ok');
        } else {
            $('#core-status').textContent = 'error';
            $('#core-status').className = 'chip err';
            setEnginePill('Load Error', 'err');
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
    onSelectPreset: (id) => {
        store.setActive(id);
        activeState = store.get(id);
        surface.syncFromState();
        applySurfaceChange({ userAction: true, force: true });
    },
    onSurfaceChanged: (meta) => applySurfaceChange(meta || {}),
    onPinTextAnchor: (text, kind) => {
        if (!yue || !yue.loaded) { status.warn('Wait for YuE2 model to load first'); return; }
        try {
            const emb = yue.embedTags(text, 12);
            surface.addAnchor({ label: text.slice(0, 24), kind: kind || 'text', source: text, embed: emb });
            if (kind !== 'genre') $('#nl-prompt').value = '';
            status.ok('Placed ◆ "' + text.slice(0, 24) + '" on the map');
        } catch (e) { status.error('embedTags: ' + e.message); }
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

const srVis = radioVisual($('#sr-vis'), $('#sr-vis-ctl'));
const flVis = radioVisual($('#fl-vis'), $('#fl-vis-ctl'));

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
    const pop = $('#engine-popover');
    pop.hidden = !pop.hidden;
    $('#btn-engine-toggle').classList.toggle('open', !pop.hidden);
    surface.redrawMap();
});
$('#btn-model-pick').addEventListener('click', async () => {
    const d = await pickFolderAsync($('#model-dir').value || undefined);
    if (d) $('#model-dir').value = d;
});
$('#btn-vae-pick').addEventListener('click', async () => {
    const d = await pickFolderAsync($('#vae-dir').value || undefined);
    if (d) $('#vae-dir').value = d;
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

// ── Song Radio View & Wiring ─────────────────────────────────────────────────
let editingAbcSong = -1;
let lastQueueKey = '', lastPlayedKey = '';

const fmtClock = (sec) => {
    const s = Math.max(0, Math.floor(sec));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};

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
    const loaded = !!(yue && vae);
    $('#brand-dot').classList.toggle('live', snap.running || endlessRadio.running);
    $('#nav-dot-songs').hidden = !snap.running;
    $('#sr-start').hidden = snap.running;
    $('#sr-stop').hidden = !snap.running;
    $('#sr-start').disabled = !loaded;
    setText($('#sr-stop'), snap.stopping ? 'Stopping…' : '■ Stop');
    $('#sr-pause').disabled = !snap.running;
    $('#sr-pause').textContent = snap.paused ? '▶' : '⏸';
    $('#sr-skip').disabled = !snap.running || snap.stopping;
    $('#sr-prev').disabled = !snap.running || !snap.played.length;
    $('#sr-save').disabled = !snap.running || snap.onAir < 0 || (snap.airSave && snap.airSave.state === 'waiting');
    $('#sr-save-stems').disabled = $('#sr-save').disabled || !sep || !sep.loaded;
    $('#sr-pin').disabled = !snap.running || snap.onAir < 0;
    $('#sr-more').disabled = !snap.running || snap.onAir < 0;
    $('#sr-restyle').disabled = !snap.running || snap.onAir < 0;

    const air = snap.airRow;
    const isPreview = !!(air && air.preview && !snap.airKept);
    $('#sr-keep').hidden = !isPreview;
    $('#sr-station-badge').textContent = activeState.name;

    if (!snap.running) {
        $('#sr-state').textContent = loaded ? 'STANDBY' : 'OFF AIR';
        $('#sr-state').className = 'state-chip';
        $('#sr-title').textContent = loaded ? 'Ready to tune in' : 'Loading YuE2 engine…';
        $('#sr-tags').textContent = loaded ? 'Click any genre on the map or press Tune In' : 'Open Engine in the top right if needed';
        $('#sr-time').textContent = '0:00';
        $('#sr-len').textContent = '—';
        $('#sr-note').textContent = '';
        $('#sr-prog-play').style.width = '0%';
        $('#sr-prog-gen').style.width = '0%';
    } else if (air) {
        $('#sr-state').textContent = snap.paused ? 'PAUSED' : (isPreview ? 'PREVIEW' : 'ON AIR');
        $('#sr-state').className = 'state-chip ' + (snap.paused ? 'paused' : 'live');
        $('#sr-title').textContent = (snap.airConcept && snap.airConcept.title) || air.tag || ('Track #' + air.index);
        $('#sr-tags').textContent = snap.airTags || '';
        const playedSec = Math.max(0, (snap.playhead - air.start) / PROGRAM_RATE);
        const genSec = air.decodedFrames / 25;
        const totSec = air.preview
            ? air.previewFrames / 25
            : (air.semanticDone ? air.semanticFrames / 25 : Math.max(genSec, air.estimateFrames / 25, 1));
        $('#sr-time').textContent = fmtClock(playedSec);
        $('#sr-len').textContent = (air.semanticDone || air.preview ? '' : '~') + fmtClock(totSec);
        $('#sr-prog-play').style.width = Math.min(100, (playedSec / Math.max(1, totSec)) * 100) + '%';
        $('#sr-prog-gen').style.width = Math.min(100, (genSec / Math.max(1, totSec)) * 100) + '%';
        const saveLabel = snap.airSave
            ? (snap.airSave.state === 'saved' ? 'saved ✓' : snap.airSave.state === 'waiting' ? 'saving…' : 'save failed')
            : '';
        $('#sr-note').textContent = [snap.retuning ? 'building new spot…' : (isPreview ? 'preview' : 'playing'), saveLabel].filter(Boolean).join(' · ');
    } else {
        $('#sr-state').textContent = 'TUNING';
        $('#sr-state').className = 'state-chip paused';
        $('#sr-title').textContent = 'Synthesizing track…';
        $('#sr-tags').textContent = 'First audio arrives in ~4 seconds on CUDA';
        $('#sr-note').textContent = '';
    }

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

$('#sr-start').addEventListener('click', () => {
    replayPlayer.stop();
    if (endlessRadio.running) {
        pendingStreamStart = 'songs';
        endlessRadio.stop();
        status.busy('Switching from Live Map to Song Radio…');
        return;
    }
    songRadio.start();
});
$('#sr-stop').addEventListener('click', () => songRadio.stop());
$('#sr-pause').addEventListener('click', () => { replayPlayer.stop(); progPlayer.setPaused(!progPlayer.paused); renderSongRadio(); });
$('#sr-skip').addEventListener('click', () => { replayPlayer.stop(); songRadio.skip(); });
$('#sr-prev').addEventListener('click', () => { const p = songRadio.snapshot().played[0]; if (p) replayFromMemory(p.index, p.title); });
$('#sr-keep').addEventListener('click', () => songRadio.keep());
$('#sr-save').addEventListener('click', () => songRadio.save(songRadio.onAir, false));
$('#sr-save-stems').addEventListener('click', () => songRadio.save(songRadio.onAir, true));
$('#sr-pin').addEventListener('click', () => pinTrackByIndex(songRadio.onAir));
$('#sr-more').addEventListener('click', () => songRadio.moreLikeThis());
$('#sr-restyle').addEventListener('click', () => songRadio.restyleCurrent());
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

// ── Live Flow View & Wiring ──────────────────────────────────────────────────
const bpHost = clear($('#fl-branch-presets'));
for (const bp of BRANCH_PRESETS) {
    bpHost.appendChild(h('button.btn.xs', { onclick: () => endlessRadio.openBranch(bp) }, '+ ' + bp.label));
}

let lastBranchKey = '';
function renderEndless() {
    const snap = endlessRadio.snapshot();
    const loaded = !!(yue && vae);
    $('#brand-dot').classList.toggle('live', songRadio.running || snap.running);
    $('#nav-dot-flow').hidden = !snap.running;
    $('#fl-start').hidden = snap.running;
    $('#fl-stop').hidden = !snap.running;
    $('#fl-start').disabled = !loaded;
    setText($('#fl-stop'), snap.stopping ? 'Stopping…' : '■ Stop');
    $('#fl-pause').disabled = !snap.running;
    setText($('#fl-pause'), snap.paused ? '▶' : '⏸');
    $('#fl-pin').disabled = !snap.running || !snap.hasTokens;
    $('#fl-clip-30').disabled = !snap.running;
    $('#fl-clip-60').disabled = !snap.running;
    $('#fl-branch-add').disabled = !snap.running;

    setText($('#fl-state'), !snap.running ? (loaded ? 'STANDBY' : 'OFF') : (snap.paused ? 'PAUSED' : 'LIVE'));
    setClass($('#fl-state'), 'state-chip ' + (!snap.running ? '' : (snap.paused ? 'paused' : 'live')));
    setText($('#fl-title'), snap.running ? (snap.currentTag || 'Live Flow') : (loaded ? 'Click the map to play live' : 'Loading YuE2…'));
    const morphing = !!(snap.plannedEta || snap.steeringPending);
    const styleSub = snap.running
        ? (snap.plannedEta
            ? ('Morphing → ' + snap.plannedEta.tag + ' in ' + snap.etaRemaining.toFixed(1) + 's')
            : (snap.steeringPending
                ? ('Preparing → ' + snap.steeringPending.tag + '…')
                : 'Streaming 5s live chunks · drag spots anytime to morph'))
        : 'Drag anywhere between genres or instruments to begin continuous music';
    setText($('#fl-style'), styleSub);
    setText($('#fl-time'), fmtClock(snap.playhead / PROGRAM_RATE));
    setText($('#fl-ahead'), snap.running ? ('buf ' + snap.aheadSeconds.toFixed(1) + 's · #' + snap.playingChunk) : '');

    $('#fl-eta').hidden = !morphing;
    if (snap.plannedEta) setText($('#fl-eta'), '→ ' + Math.ceil(snap.etaRemaining) + 's');
    else if (snap.steeringPending) setText($('#fl-eta'), 'queuing…');

    const mb = $('#fl-morph-bar'), mf = $('#fl-morph-fill');
    if (mb && mf) {
        mb.hidden = !(snap.running && morphing);
        if (snap.plannedEta && snap.etaTotal > 0) {
            const pct = Math.max(5, Math.min(100, (1 - snap.etaRemaining / snap.etaTotal) * 100));
            mf.style.width = pct.toFixed(1) + '%';
        } else if (snap.steeringPending) {
            const pulse = 15 + 20 * (0.5 + 0.5 * Math.sin(performance.now() * 0.008));
            mf.style.width = pulse.toFixed(1) + '%';
        }
    }
    setText($('#fl-score-state'), snap.scoreLocked ? 'score locked' : 'free tempo');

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

$('#fl-start').addEventListener('click', () => {
    replayPlayer.stop();
    if (songRadio.running) {
        pendingStreamStart = 'flow';
        songRadio.stop();
        status.busy('Switching from Song Radio to Live Map…');
        return;
    }
    endlessRadio.start();
});
$('#fl-stop').addEventListener('click', () => endlessRadio.stop());
$('#fl-pause').addEventListener('click', () => { progPlayer.setPaused(!progPlayer.paused); renderEndless(); });
$('#fl-pin').addEventListener('click', () => pinLiveFlowSound());
$('#fl-clip-30').addEventListener('click', () => endlessRadio.saveClip(30));
$('#fl-clip-60').addEventListener('click', () => endlessRadio.saveClip(60));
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
    if (e.code === 'Space') {
        e.preventDefault();
        if (workspace === 'flow') {
            if (endlessRadio.running) { progPlayer.setPaused(!progPlayer.paused); renderEndless(); }
            else if (yue && vae) endlessRadio.start();
        } else if (workspace === 'songs') {
            if (songRadio.running) { progPlayer.setPaused(!progPlayer.paused); renderSongRadio(); }
            else if (yue && vae) songRadio.start();
        } else if (workspace === 'library') $('#lib-play').click();
    } else if ((e.key === 'p' || e.key === 'P') && workspace === 'flow' && endlessRadio.running) {
        pinLiveFlowSound();
    } else if ((e.key === 'n' || e.key === 'N') && workspace === 'songs' && songRadio.running) {
        songRadio.skip();
    } else if ((e.key === 's' || e.key === 'S')) {
        if (workspace === 'flow' && endlessRadio.running) endlessRadio.saveClip(60);
        else if (workspace === 'songs' && songRadio.running) songRadio.save(songRadio.onAir, false);
    } else if ((e.key === 'm' || e.key === 'M') && workspace === 'songs' && songRadio.running) {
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
    if (workspace === 'flow') flVis.tick(dt);
    else if (workspace === 'songs') srVis.tick(dt);

    if (endlessRadio.running) renderEndless();
    if (songRadio.running) renderSongRadio();
    // Always redraw active maps whenever any stream is running, regardless of active tab or mouse hover!
    if (workspace !== 'library' && (endlessRadio.running || songRadio.running)) {
        surface.redrawMap();
    }
});

// Expose clean test hooks
globalThis.__yue2Radio = {
    store, director, songRadio, endlessRadio, library, surface, switchWorkspace,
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
        setEnginePill('Ready', 'ok');
    }
} else {
    setEnginePill('Setup Needed', 'warn');
    status.warn('Click Engine to point at YuE2-3B & VAE folders');
}
