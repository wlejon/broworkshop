// YuE2 Radio — Dedicated Instrumental & Wordless Generative Radio + Ableton Stem Studio.
//
// Three cohesive workspaces over upgraded bro.music (YuE2Stream, YuE2Endless, HTDemucs):
//   1. Song Radio    skip-heavy discovery with prebuilt previews, instant skip-to,
//                    pause/resume, replay, live energy, retune-now, taste memory & score restyle
//   2. Endless Flow  continuous 10s-chunk stream with live steering, branching & 24-bit clip save
//   3. Library       playable saved tracks, studio-grade HTDemucs Ableton stem packs
//                    (2/4-shift equivariant, 24/32-bit WAV, beat grid) + 4-stem mixer + quick polish

import { boot } from "/lib/kit/app.js";
import { $, h, clear } from "/lib/kit/dom.js";
import { logView, frameLoop, stats } from "/lib/kit/ui.js";
import { deviceBadge, modelRow, pickFolderAsync } from "/lib/kit/ml.js";
import { findWeights } from "/lib/kit/weights.js";
import { programPlayer, stemPlayer, PROGRAM_RATE } from "./lib/player.js";
import { radioVisual } from "./lib/visual.js";
import { stationStore, VOCAB } from "./lib/stations.js";
import { createDirector } from "./lib/director.js";
import { createSongRadio } from "./lib/song_radio.js";
import { createEndlessRadio, BRANCH_PRESETS } from "./lib/endless_radio.js";
import { createLibrary } from "./lib/library.js";
import { buildVibeControls } from "./lib/vibe_ui.js";
import { saveDir, setSaveDir, exportPrefs, setExportPrefs } from "./lib/takes.js";

const { status } = boot();
const log = logView('#log', { newestFirst: true, time: true });
const badge = deviceBadge('#device');
const stat = stats('#stats', { model: 'YuE2', vae: 'VAE', sep: 'Stems', mode: 'State' });

// ── State & Models ───────────────────────────────────────────────────────────
let yue = null, vae = null, sep = null;
let workspace = 'songs';
let activeStation = null;

const stations = stationStore();
activeStation = stations.get(stations.activeId());
const director = createDirector();
const progPlayer = programPlayer();
const libPlayer = stemPlayer();
const replayPlayer = stemPlayer();

// ── Model Loader ─────────────────────────────────────────────────────────────
const models = modelRow('#modelbar', {
    fields: [
        { id: 'model-dir', label: 'YuE2', what: 'YuE2-3B', candidates: ['YuE2-3B'], probe: 'qwen.tiktoken', width: 280 },
        { id: 'vae-dir', label: 'VAE', what: 'YuE2-Vae', candidates: ['brosoundml/weights/yue2-vae'], probe: 'model.safetensors', width: 280 },
    ],
    onLoad: ([modelDir, vaeDir]) => loadCoreModels(modelDir, vaeDir),
    onMissing: (msg) => status.warn(msg),
});

const arSel = h('select#ar-weights', { title: 'AR decode weight precision (applies on Load)' },
    h('option', { value: 'int8', selected: true }, 'AR int8 (fast)'),
    h('option', { value: 'bf16' }, 'AR bf16 (ref)'),
    h('option', { value: 'fp8' }, 'AR fp8'));
const loadBtn = $('#btn-load');
if (loadBtn) loadBtn.parentNode.insertBefore(arSel, loadBtn);

const sepFound = findWeights(['brosoundml/weights/htdemucs_ft', 'htdemucs_ft'], 'config.json');
if (sepFound) $('#sep-dir').value = sepFound;

function loadCoreModels(modelDir, vaeDir) {
    if (!bro.music || bro.music.available === false) { status.error('bro.music unavailable'); return; }
    if (songRadio.running || endlessRadio.running) { status.warn('Stop active stream before reloading models'); return; }
    yue = null; vae = null;
    models.busy(true);
    badge.set('loading…', 'warn');
    status.busy('Loading YuE2-3B + VAE…');
    const t0 = performance.now();
    let pending = 2;
    const done = () => {
        if (--pending) return;
        models.busy(false);
        const ok = !!(yue && vae);
        stat.set({ model: yue ? yue.device : '—', vae: vae ? vae.device : '—' });
        if (ok) {
            badge.set(yue.device);
            status.ok('Models ready (' + ((performance.now() - t0) / 1000).toFixed(1) + 's)');
            log.add('Loaded YuE2 (' + yue.device + ', ' + yue.arWeights + ') + VAE in ' + ((performance.now() - t0) / 1000).toFixed(1) + 's', 'ok');
            $('#model-drawer').classList.add('collapsed');
        } else {
            badge.set('load failed', 'err');
        }
        syncUi();
    };
    bro.music.loadYuE2(modelDir, { arWeights: arSel.value, onReady: (m) => { yue = m; done(); },
        onError: (e) => { status.error('YuE2: ' + e); log.add('YuE2: ' + e, 'err'); done(); } });
    bro.music.loadVae(vaeDir, { decoderOnly: true, onReady: (v) => { vae = v; done(); },
        onError: (e) => { status.error('VAE: ' + e); log.add('VAE: ' + e, 'err'); done(); } });
}

function loadSeparator(dir) {
    if (!bro.music || typeof bro.music.loadSeparator !== 'function') { status.error('HTDemucs separator unavailable'); return; }
    if (!dir) { status.warn('Set HTDemucs folder path first'); return; }
    $('#btn-sep-load').disabled = true;
    $('#sep-badge').textContent = 'loading…';
    $('#sep-badge').className = 'k-badge warn';
    bro.music.loadSeparator(dir, {
        onReady: (s) => {
            sep = s;
            $('#btn-sep-load').disabled = false;
            $('#sep-badge').textContent = 'ready (' + s.device + ')';
            $('#sep-badge').className = 'k-badge ok';
            stat.set('sep', s.device);
            log.add('HTDemucs 4-stem separator loaded on ' + s.device, 'ok');
        },
        onError: (e) => {
            $('#btn-sep-load').disabled = false;
            $('#sep-badge').textContent = 'error';
            $('#sep-badge').className = 'k-badge err';
            status.error('HTDemucs: ' + e);
            log.add('HTDemucs: ' + e, 'err');
        },
    });
}

// ── Controllers ──────────────────────────────────────────────────────────────
let library = null;
const songRadio = createSongRadio({
    models: () => ({ yue, vae }),
    station: () => activeStation,
    director,
    player: progPlayer,
    canStart: () => !endlessRadio.running && (!library || !library.busy),
    onRunning: (on) => { stat.set('mode', on ? 'Song Radio' : 'Idle'); syncUi(); },
    onChange: () => { renderSongRadio(); vibeUi.renderTaste(); },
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
    station: () => activeStation,
    player: progPlayer,
    canStart: () => !songRadio.running && (!library || !library.busy),
    onRunning: (on) => { stat.set('mode', on ? 'Endless Flow' : 'Idle'); syncUi(); },
    onChange: () => renderEndless(),
    onSaved: (info) => { if (library) library.refreshList(); },
    log, status,
});

library = createLibrary({
    models: () => ({ yue, vae, sep }),
    stemPlayer: libPlayer,
    canUseYue: () => !songRadio.running && !endlessRadio.running,
    onSeedRadio: (item) => {
        activeStation.vibePrompt = item.style || item.title;
        vibeUi.syncFromStation();
        switchWorkspace('songs');
        if (songRadio.running) songRadio.flushAndRetune('seeded from ' + item.title);
        else status.ok('Station vibe seeded from "' + item.title + '"');
    },
    onRestyleRadio: (item, take) => {
        switchWorkspace('songs');
        const abc = take && take.plan ? take.plan.abc : (take && take.abc ? take.abc : '');
        const rc = director.restyleScoreOf({ title: item.title, genre: '', mood: '', instrumental: true }, abc, '', activeStation);
        if (songRadio.running) {
            songRadio.requestCustom({ title: rc.title, style: rc.style, vocalMode: 'wordless', abc });
        } else {
            activeStation.vibePrompt = rc.style;
            vibeUi.syncFromStation();
            status.ok('Prepared restyle of "' + item.title + '" — press Start Radio');
        }
    },
    log, status,
});

const vibeUi = buildVibeControls({
    stations,
    station: () => activeStation,
    director,
    status,
    onSelectStation: (id) => {
        stations.setActive(id);
        activeStation = stations.get(id);
        vibeUi.syncFromStation();
        if (activeStation.mode === 'endless' && workspace === 'songs' && !songRadio.running) switchWorkspace('flow');
        else if (activeStation.mode === 'songs' && workspace === 'flow' && !endlessRadio.running) switchWorkspace('songs');
        if (songRadio.running) {
            songRadio.applyAllKnobs(activeStation.knobs);
            songRadio.flushAndRetune(activeStation.name);
        } else if (endlessRadio.running) {
            endlessRadio.steerNow({
                style: endlessRadio.buildStationStyle(activeStation),
                tag: activeStation.name,
                knobs: Object.assign({}, activeStation.knobs),
            });
        }
        renderSongRadio();
    },
    onStationMutated: (typing) => {
        if (!typing && endlessRadio.running) {
            endlessRadio.steerNow({ style: endlessRadio.buildStationStyle(activeStation), tag: activeStation.name });
        }
    },
    onKnob: (name, val) => {
        if (songRadio.running) songRadio.setKnob(name, val);
        else if (endlessRadio.running) endlessRadio.setKnob(name, val);
        else activeStation.knobs[name] = val;
    },
    onRetuneNow: () => {
        if (songRadio.running) {
            songRadio.applyAllKnobs(activeStation.knobs);
            songRadio.flushAndRetune('manual retune');
        } else if (endlessRadio.running) {
            endlessRadio.steerNow({
                style: endlessRadio.buildStationStyle(activeStation),
                tag: activeStation.name,
                knobs: Object.assign({}, activeStation.knobs),
            });
        } else {
            status.ok('Vibe ready for next Start');
        }
    },
});

const srVis = radioVisual($('#sr-vis'), $('#sr-vis-ctl'));
const flVis = radioVisual($('#fl-vis'), $('#fl-vis-ctl'));

// ── Workspace & Global Controls ──────────────────────────────────────────────
function switchWorkspace(ws) {
    workspace = ws;
    document.body.className = 'k-app ws-' + ws;
    for (const b of document.querySelectorAll('#ws-nav button')) b.classList.toggle('active', b.dataset.ws === ws);
    for (const p of document.querySelectorAll('.ws-pane')) p.hidden = p.dataset.wsPane !== ws;
    if (ws === 'library') library.refreshList();
    else libPlayer.pause();
}

for (const b of document.querySelectorAll('#ws-nav button')) {
    b.addEventListener('click', () => switchWorkspace(b.dataset.ws));
}

$('#btn-models-toggle').addEventListener('click', () => $('#model-drawer').classList.toggle('collapsed'));
$('#btn-sep-pick').addEventListener('click', async () => {
    const d = await pickFolderAsync($('#sep-dir').value || undefined);
    if (d) $('#sep-dir').value = d;
});
$('#btn-sep-load').addEventListener('click', () => loadSeparator($('#sep-dir').value.trim()));

const setMasterVol = (v) => { progPlayer.setVolume(v); libPlayer.setVolume(v); replayPlayer.setVolume(v); };
const setMasterMute = (m) => {
    progPlayer.setMuted(m); libPlayer.setMuted(m); replayPlayer.setMuted(m);
    $('#btn-mute').textContent = m ? '🔇' : '🔊';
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
const restyleSel = $('#sr-restyle-genre');
for (const g of VOCAB.genres) restyleSel.appendChild(h('option', { value: g }, g));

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
    $('#sr-start').hidden = snap.running;
    $('#sr-stop').hidden = !snap.running;
    $('#sr-start').disabled = !loaded || endlessRadio.running;
    $('#sr-stop').textContent = snap.stopping ? 'Stopping…' : '■ Stop';
    $('#sr-pause').disabled = !snap.running;
    $('#sr-pause').textContent = snap.paused ? '▶ Resume' : '⏸ Pause';
    $('#sr-skip').disabled = !snap.running || snap.stopping;
    $('#sr-prev').disabled = !snap.running || !snap.played.length;
    $('#sr-save').disabled = !snap.running || snap.onAir < 0 || (snap.airSave && snap.airSave.state === 'waiting');
    $('#sr-save-stems').disabled = $('#sr-save').disabled || !sep || !sep.loaded;
    $('#sr-more').disabled = !snap.running || snap.onAir < 0;
    $('#sr-restyle').disabled = !snap.running || snap.onAir < 0;
    $('#sr-less').disabled = !snap.running || snap.onAir < 0;
    $('#sr-station-badge').textContent = activeStation.name;

    const air = snap.airRow, ac = snap.airConcept;
    if (!snap.running) {
        $('#sr-state').textContent = 'off'; $('#sr-state').className = 'k-badge';
        $('#sr-title').textContent = 'Ready to tune in';
        $('#sr-tags').textContent = activeStation.name + ' · ' + (activeStation.vibePrompt || 'Instrumental & wordless radio');
        $('#sr-prog-gen').style.width = '0%'; $('#sr-prog-play').style.width = '0%';
        $('#sr-time').textContent = '0:00'; $('#sr-len').textContent = '—'; $('#sr-note').textContent = '';
        $('#sr-keep').hidden = true;
    } else if (!air) {
        $('#sr-state').textContent = 'tuning in…'; $('#sr-state').className = 'k-badge warn';
        $('#sr-title').textContent = ac ? ac.title : 'Tuning in…';
        $('#sr-tags').textContent = snap.airTags || 'Building first preview…';
        $('#sr-keep').hidden = true;
    } else {
        const whole = !air.preview;
        const lenFr = whole ? (air.semanticDone ? air.semanticFrames : Math.max(air.estimateFrames || 0, air.latentFrames)) : air.previewFrames;
        const len = Math.max(1, lenFr) / 25;
        const t = Math.max(0, (snap.playhead - air.start) / PROGRAM_RATE);
        const gen = Math.max(air.decodedFrames, air.latentFrames) / 25;
        $('#sr-title').textContent = (ac && ac.title) || air.tag || ('#' + air.index);
        $('#sr-tags').textContent = snap.airTags || air.tag;
        $('#sr-prog-play').style.width = Math.min(100, (t / len) * 100) + '%';
        $('#sr-prog-gen').style.width = Math.min(100, (gen / len) * 100) + '%';
        $('#sr-time').textContent = fmtClock(t);
        $('#sr-len').textContent = (whole && !air.semanticDone ? '~' : '') + fmtClock(len);
        const done = air.built || (air.semanticDone && air.latentFrames >= air.semanticFrames);
        $('#sr-state').textContent = snap.paused ? 'paused' : (whole ? (done ? 'full track' : 'building full') : 'preview');
        $('#sr-state').className = 'k-badge ' + (snap.paused ? 'warn' : (whole ? 'ok' : ''));
        $('#sr-note').textContent = whole ? (done ? 'ready' : 'generating ' + Math.round(Math.min(100, (gen / len) * 100)) + '%')
                                          : (snap.airKept ? 'expanding to full track…' : 'preview — keep or skip');
        $('#sr-keep').hidden = whole || snap.airKept;
    }
    const sv = snap.airSave;
    $('#sr-save').textContent = sv ? (sv.state === 'waiting' ? 'Saving…' : sv.state === 'saved' ? 'Saved ✓' : 'Retry Save') : '♥ Save';

    // Queue list
    $('#sr-queue-meta').textContent = snap.readyAhead + ' ready · ' + snap.queue.length + ' queued';
    const qKey = snap.queue.map((q) => q.row.index + ':' + (q.row.ready ? 'r' : q.row.planned ? 'b' : 'w') + ':' + (q.abc ? 1 : 0)).join(',') + '|' + editingAbcSong;
    if (qKey !== lastQueueKey) {
        lastQueueKey = qKey;
        const qHost = clear($('#sr-queue'));
        if (!snap.queue.length) {
            qHost.appendChild(h('div.dim.empty-msg', null, snap.running ? 'Building next tracks…' : 'Start radio to build previews ahead'));
        }
        for (const q of snap.queue) {
            const r = q.row, c = q.concept;
            const stText = r.ready ? 'ready' : (r.planned ? 'building' : 'queued');
            const card = h('div.q-card' + (r.ready ? '.ready' : ''), null,
                h('div.q-card-head', null,
                    h('span.q-card-title', null, '#' + r.index + ' ' + ((c && c.title) || r.tag)),
                    h('span.mini-badge' + (r.ready ? '.ok' : ''), null, stText),
                    h('button.k-link', { title: 'Jump directly to this track now', onclick: () => songRadio.skipTo(r.index) }, '▶ play'),
                    q.abc ? h('button.k-link', { title: 'Edit ABC score', onclick: () => { editingAbcSong = editingAbcSong === r.index ? -1 : r.index; lastQueueKey = ''; renderSongRadio(); } }, 'ABC') : null,
                    h('button.k-link.danger-link', { title: 'Drop from queue', onclick: () => songRadio.drop(r.index) }, '✕')),
                h('div.q-card-tags', null, c ? [c.genre, c.mood, c.instrumental ? 'instrumental' : 'wordless', c.bpm ? c.bpm + ' bpm' : ''].filter(Boolean).join(' · ') : r.tag));
            if (editingAbcSong === r.index && q.abc) {
                const ta = h('textarea', { rows: 6, spellcheck: false }, q.abc);
                ta.value = q.abc;
                card.appendChild(h('div.q-abc-edit', null, ta,
                    h('div.k-row', null,
                        h('button.small.primary', { onclick: () => { songRadio.setPlan(r.index, ta.value); editingAbcSong = -1; lastQueueKey = ''; renderSongRadio(); } }, 'Apply Score'),
                        h('button.k-link', { onclick: () => { editingAbcSong = -1; lastQueueKey = ''; renderSongRadio(); } }, 'cancel'))));
            }
            qHost.appendChild(card);
        }
    }

    // Recently Played
    const pKey = snap.played.map((p) => p.index + ':' + (p.saved ? 1 : 0)).join(',');
    if (pKey !== lastPlayedKey) {
        lastPlayedKey = pKey;
        const pHost = clear($('#sr-played'));
        if (!snap.played.length) pHost.appendChild(h('div.dim.empty-msg', null, 'Nothing played yet'));
        for (const p of snap.played) {
            pHost.appendChild(h('div.played-row', null,
                h('div.played-row-main', null,
                    h('div.played-row-title', null, p.title),
                    h('div.played-row-tags', null, p.tags)),
                h('button.k-link', { title: 'Replay from memory', onclick: () => replayFromMemory(p.index, p.title) }, '▶'),
                h('button.k-link', { title: 'Queue a similar track next', onclick: () => songRadio.moreLikeThis(p.index) }, '✦'),
                h('button.k-link', { disabled: p.saved, onclick: () => songRadio.save(p.index, false) }, p.saved ? 'saved ✓' : 'save')));
        }
    }
}

$('#sr-start').addEventListener('click', () => { replayPlayer.stop(); songRadio.start(); });
$('#sr-stop').addEventListener('click', () => songRadio.stop());
$('#sr-pause').addEventListener('click', () => {
    if (replayPlayer.playing) replayPlayer.stop();
    progPlayer.setPaused(!progPlayer.paused);
    renderSongRadio();
});
$('#sr-skip').addEventListener('click', () => { replayPlayer.stop(); if (progPlayer.paused) progPlayer.setPaused(false); songRadio.skip(false); });
$('#sr-prev').addEventListener('click', () => {
    const snap = songRadio.snapshot();
    if (snap.played.length) replayFromMemory(snap.played[0].index, snap.played[0].title);
});
$('#sr-keep').addEventListener('click', () => songRadio.keep(songRadio.onAir, 'user kept'));
$('#sr-save').addEventListener('click', () => songRadio.save(songRadio.onAir, false));
$('#sr-save-stems').addEventListener('click', () => songRadio.save(songRadio.onAir, true));
$('#sr-more').addEventListener('click', () => songRadio.moreLikeThis(songRadio.onAir));
$('#sr-restyle').addEventListener('click', () => songRadio.restyleCurrent($('#sr-restyle-genre').value, songRadio.onAir));
$('#sr-less').addEventListener('click', () => { replayPlayer.stop(); songRadio.skip(true); });
$('#sr-autokeep').addEventListener('change', (e) => songRadio.setKeepUnSkipped(e.target.checked));

$('#sr-req-toggle').addEventListener('click', () => { $('#sr-req-box').hidden = !$('#sr-req-box').hidden; });
$('#sr-req-send').addEventListener('click', () => {
    const style = $('#sr-req-style').value.trim();
    if (!style) { status.warn('Enter a style prompt for your request'); return; }
    songRadio.requestCustom({
        title: $('#sr-req-title').value.trim(),
        style,
        vocalMode: $('#sr-req-vocal').value,
        customLyrics: $('#sr-req-lyrics').value,
    });
    $('#sr-req-style').value = ''; $('#sr-req-title').value = ''; $('#sr-req-lyrics').value = '';
    $('#sr-req-box').hidden = true;
});

$('#opt-ahead').addEventListener('change', (e) => songRadio.setAheadSongs(parseInt(e.target.value, 10) || 3));
$('#opt-preview').addEventListener('change', (e) => songRadio.setPreviewSeconds(parseInt(e.target.value, 10) || 0));
$('#opt-prev-ode').addEventListener('change', (e) => songRadio.setPreviewOdeSteps(parseInt(e.target.value, 10) || 16));
$('#opt-full-ode').addEventListener('change', (e) => songRadio.setFullOdeSteps(parseInt(e.target.value, 10) || 32));
$('#opt-autostems').checked = !!exportPrefs().autoStems;
$('#opt-autostems').addEventListener('change', (e) => setExportPrefs({ autoStems: e.target.checked }));

// ── Endless Flow View & Wiring ───────────────────────────────────────────────
const bpHost = clear($('#fl-branch-presets'));
for (const p of BRANCH_PRESETS) {
    bpHost.appendChild(h('button.small.fl-bpreset', { onclick: () => endlessRadio.openBranch(p) }, '+ ' + p.label));
}

let lastBranchKey = '';
function renderEndless() {
    const snap = endlessRadio.snapshot();
    const loaded = !!(yue && vae);
    $('#fl-start').hidden = snap.running;
    $('#fl-stop').hidden = !snap.running;
    $('#fl-start').disabled = !loaded || songRadio.running;
    $('#fl-stop').textContent = snap.stopping ? 'Stopping…' : '■ Stop Flow';
    $('#fl-pause').disabled = !snap.running;
    $('#fl-pause').textContent = snap.paused ? '▶ Resume' : '⏸ Pause';
    for (const id of ['#fl-clip-30', '#fl-clip-60', '#fl-clip-120', '#fl-steer-go', '#fl-branch-add']) {
        $(id).disabled = !snap.running || snap.stopping;
    }
    for (const b of document.querySelectorAll('.fl-bpreset')) b.disabled = !snap.running || snap.stopping;

    $('#fl-state').textContent = !snap.running ? 'off' : (snap.paused ? 'paused' : 'flowing');
    $('#fl-state').className = 'k-badge ' + (!snap.running ? '' : (snap.paused ? 'warn' : 'ok'));
    $('#fl-title').textContent = snap.running ? (snap.currentTag || 'Endless Flow') : 'Continuous Seamless Stream';
    $('#fl-style').textContent = snap.running ? snap.currentStyle : 'Live-steered 10s chunks · instant energy · parallel branching · 3-min rolling clip capture';
    $('#fl-time').textContent = fmtClock(snap.playhead / PROGRAM_RATE);
    $('#fl-ahead').textContent = snap.running ? ('buffered ' + snap.aheadSeconds.toFixed(1) + ' s · chunk #' + snap.playingChunk) : '';
    $('#fl-eta').hidden = !snap.plannedEta;
    if (snap.plannedEta) $('#fl-eta').textContent = '→ "' + snap.plannedEta.tag + '" in ' + Math.ceil(snap.etaRemaining) + 's';
    $('#fl-score-state').textContent = snap.scoreLocked ? 'score locked (beat-matched bridges)' : 'unlocked (free tempo)';

    const bKey = snap.branches.map((b) => b.id + ':' + b.rendered + ':' + (b.committing ? 1 : 0)).join(',');
    if (bKey !== lastBranchKey) {
        lastBranchKey = bKey;
        const bh = clear($('#fl-branches'));
        if (!snap.branches.length) {
            bh.appendChild(h('div.dim.empty-msg', null, 'No active branches — click a direction above while Flow is live'));
        }
        for (const b of snap.branches) {
            bh.appendChild(h('div.branch-card' + (b.committing ? '.committing' : ''), null,
                h('b', null, '#' + b.id + ' ' + (b.tag || 'Branch')),
                h('span.dim', null, b.rendered + ' chunks built'),
                h('div.k-spacer'),
                b.committing
                    ? h('span.mini-badge.ok', null, 'committing…')
                    : h('button.small.primary', { onclick: () => endlessRadio.commitBranch(b.id) }, 'Commit'),
                h('button.k-link.danger-link', { onclick: () => endlessRadio.discardBranch(b.id) }, 'discard')));
        }
    }
}

$('#fl-start').addEventListener('click', () => { replayPlayer.stop(); endlessRadio.start(); });
$('#fl-stop').addEventListener('click', () => endlessRadio.stop());
$('#fl-pause').addEventListener('click', () => { progPlayer.setPaused(!progPlayer.paused); renderEndless(); });
$('#fl-clip-30').addEventListener('click', () => endlessRadio.saveClip(30));
$('#fl-clip-60').addEventListener('click', () => endlessRadio.saveClip(60));
$('#fl-clip-120').addEventListener('click', () => endlessRadio.saveClip(120));
$('#fl-vocalise').addEventListener('change', (e) => endlessRadio.setVocaliseMode(e.target.value));
$('#fl-steer-go').addEventListener('click', () => {
    const s = $('#fl-steer-input').value.trim();
    if (!s) return;
    endlessRadio.steerNow({ style: s, tag: s.split(',')[0].trim() || 'Live Steer' });
    $('#fl-steer-input').value = '';
});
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
        if (workspace === 'songs' && songRadio.running) { progPlayer.setPaused(!progPlayer.paused); renderSongRadio(); }
        else if (workspace === 'flow' && endlessRadio.running) { progPlayer.setPaused(!progPlayer.paused); renderEndless(); }
        else if (workspace === 'library') $('#lib-play').click();
    } else if ((e.key === 'n' || e.key === 'N') && workspace === 'songs' && songRadio.running) {
        songRadio.skip(false);
    } else if ((e.key === 's' || e.key === 'S') && workspace === 'songs' && songRadio.running) {
        songRadio.save(songRadio.onAir, false);
    } else if ((e.key === 'm' || e.key === 'M') && workspace === 'songs' && songRadio.running) {
        songRadio.moreLikeThis(songRadio.onAir);
    }
});

function syncUi() {
    renderSongRadio();
    renderEndless();
}

// ── Boot & Frame Loop ────────────────────────────────────────────────────────
vibeUi.bind();
library.bind();
syncUi();

frameLoop((dt) => {
    songRadio.tick();
    endlessRadio.tick();
    replayPlayer.tick();
    library.tick();
    if (workspace === 'songs') {
        srVis.tick(dt);
        if (songRadio.running) renderSongRadio();
    } else if (workspace === 'flow') {
        flVis.tick(dt);
        if (endlessRadio.running) renderEndless();
    }
});

// Expose clean test hooks
globalThis.__yue2Radio = { stations, director, songRadio, endlessRadio, library, switchWorkspace, station: () => activeStation };

if (!bro.music || bro.music.available === false) {
    status.error('bro.music is unavailable in this build');
} else if (models.found) {
    if (!globalThis.advanceTime) {
        models.load();
        if (sepFound) loadSeparator(sepFound);
    } else {
        status.set('ready to load');
    }
} else {
    status.warn(models.check());
}
