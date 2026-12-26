// app.js — Media Inspector: open a media file, play it in <video>, and lay
// what is inside it (bro.media.peaks, bro.media.thumbnails) under the
// player as a waveform and a filmstrip that follow the playhead.
//
//   analysis.js / analysis-worker.js   bro.media decodes in a worker
//   waveform.js   the peaks lane (scrub, select, zoom)
//   filmstrip.js  the thumbnails lane
//   player.js     the <video> transport
//
// main.js imports this module; tests import it and drive `inspector`.

import { boot } from "/lib/kit/app.js";
import { $ } from "/lib/kit/dom.js";
import { readout, toggleButton } from "/lib/kit/ui.js";
import { params, bindControl } from "/lib/kit/params.js";
import { appPath, baseName, pickFile } from "/lib/kit/ml.js";
import { createAnalyzer, peakStats, aspectRatio, decibels, timecode, DEFAULT_OPTS } from "./analysis.js";
import { createWaveform } from "./waveform.js";
import { createFilmstrip } from "./filmstrip.js";
import { createPlayer } from "./player.js";

/** A short clip with picture and sound, relative to this app. */
export const SAMPLE = '../../demos/video_demo/hello.webm';
const fs = require('fs');

const app = boot({ menu: { file: [{ id: 'file.open', label: 'Open...', accel: 'Ctrl+O' }],
    handlers: { 'file.open': () => browse() } } });

// --- state + parts ----------------------------------------------------------------

const opts = Object.assign({}, DEFAULT_OPTS);
const NOTHING = { path: '', duration: 0, info: null, tracks: [], peaks: null, strip: null, span: { from: 0, to: 0 } };
const doc = Object.assign({}, NOTHING);
const analyzer = createAnalyzer();

const waveform = createWaveform($('#waveform'), {
    onSeek: (t) => player.seek(t),
    onView: () => paintZoom(),
    onSelect: () => paintZoom(),
});
const filmstrip = createFilmstrip($('#filmstrip'), { onSeek: (t) => player.seek(t) });
const player = createPlayer($('#video'), {
    onTime: (t, d) => {
        waveform.setPlayhead(t);
        filmstrip.setPlayhead(t);
        $('#time-now').textContent = timecode(t);
        $('#time-total').textContent = timecode(d || doc.duration);
    },
    onState: (st) => {
        $('#play').textContent = st === 'playing' ? 'Pause' : 'Play';
        if (st === 'error') app.status.error('Could not play it');
    },
});

// --- inspecting ---------------------------------------------------------------------

/**
 * Open `path` (app-relative or absolute): load it into the player and
 * analyse the whole file. Resolves true when anything could be read.
 */
async function inspect(path) {
    if (!path) return false;
    const abs = appPath(path), name = baseName(abs);
    if (!fs.existsSync(abs)) {
        app.status.error('Could not find ' + name);
        return false;
    }
    Object.assign(doc, NOTHING, { path: abs });
    app.status.busy('Opening ' + name);
    let info = null;
    try { info = await player.load(abs); } catch (_) { /* the analysis may read what the player does not */ }
    if (doc.path !== abs) return false;                 // another file was opened meanwhile
    doc.info = info;
    doc.duration = info ? info.duration : 0;
    const probed = bro.media.probe(abs);
    doc.tracks = probed ? probed.tracks : [];
    const ok = await runAnalysis({});
    if (doc.path !== abs) return false;
    if (!ok && !info) {
        Object.assign(doc, NOTHING);
        showParts();
        app.status.error('Could not read ' + name);
        return false;
    }
    showParts();
    return true;
}

/** The name, the lanes and the facts there is something to show for. */
function showParts() {
    // The strip says whether there is a picture; the element's own
    // videoWidth is not reliable for sound-only files.
    const open = !!doc.path, picture = !!doc.strip;
    $('#doc-name').textContent = open ? baseName(doc.path) : 'Media Inspector';
    $('#empty').hidden = open;
    $('#lanes').hidden = !open;
    $('#facts').hidden = !open;
    $('#video').hidden = !picture;
    $('#audio-stage').hidden = !open || picture;
    for (const id of ['#picture-lane', '#video-panel', '#step-back', '#step-fwd']) $(id).hidden = !picture;
    waveform.render();
    filmstrip.render();
}

/**
 * Analyse `span` ({} = whole file, { from, to } = a region) of the open file
 * with the current parameters. Resolves true when peaks or a strip came back.
 */
async function runAnalysis(span) {
    if (!doc.path) return false;
    const from = span.from || 0, to = span.to || 0;
    app.status.busy('Reading ' + baseName(doc.path));
    let r;
    try {
        r = await analyzer.analyze(doc.path, Object.assign({}, opts, { from, to }));
    } catch (e) {
        if (e.abandoned) return false;                 // a newer analysis took over
        app.status.error('Could not read it: ' + e.message);
        return false;
    }
    doc.peaks = r.peaks;
    doc.strip = r.strip;
    if (r.peaks && r.peaks.duration) doc.duration = Math.max(doc.duration, r.peaks.duration);
    doc.span = { from, to: to || doc.duration };
    waveform.setData(r.peaks, doc.duration);
    filmstrip.setData(r.strip, doc.span, doc.duration);
    waveform.setPlayhead(player.time);
    filmstrip.setPlayhead(player.time);
    $('#reset-span').hidden = !partOnly();
    renderMeta();
    $('#time-total').textContent = timecode(doc.duration);
    app.status.set('');
    return !!(r.peaks || r.strip);
}

const partOnly = () => doc.span.from > 0 || doc.span.to < doc.duration;

// --- facts ----------------------------------------------------------------------------

const videoMeta = readout('#video-meta', {
    kind: 'kind', size: 'size', aspect: 'shape', fps: 'frames a second', rot: 'turned',
});
const audioMeta = readout('#audio-meta', {
    kind: 'kind', dur: 'length', ch: 'channels', rate: 'samples a second', max: 'loudest', rms: 'on average',
});

/** "VP9", "Opus": the codec of the first track of `kind`. */
function codecOf(kind) {
    const t = doc.tracks.find((x) => x.kind === kind);
    if (!t) return '—';
    return t.codec === 'opus' || t.codec === 'vorbis' ? t.codec[0].toUpperCase() + t.codec.slice(1)
        : (t.codec || t.codecName || '—').toUpperCase();
}

function renderMeta() {
    const p = doc.peaks, ps = peakStats(p), info = doc.info, s = doc.strip;
    audioMeta.set(p ? {
        kind: codecOf('audio'), dur: timecode(p.duration),
        ch: p.channels === 1 ? 'mono' : p.channels === 2 ? 'stereo' : p.channels,
        rate: p.sampleRate.toLocaleString(),
        max: decibels(Math.max(ps.max, -ps.min)), rms: decibels(ps.rmsAvg),
    } : { kind: 'none', dur: '', ch: '', rate: '', max: '', rms: '' });
    for (const k of ['dur', 'ch', 'rate', 'max', 'rms']) audioMeta.row(k).hidden = !p;

    // Picture size from the element when a strip proves there is a picture.
    const vw = s ? (info && info.width) || s.width : 0, vh = s ? (info && info.height) || s.height : 0;
    const rot = info ? info.rotation : s ? s.rotation : 0;
    videoMeta.set({
        kind: codecOf('video'),
        size: vw && vh ? vw + ' × ' + vh : '—',
        aspect: vw && vh ? aspectRatio(vw, vh) : '—',
        fps: info && info.frameRate ? String(+info.frameRate.toFixed(2)) : '—',
        rot: rot + '°',
    });
    videoMeta.row('rot').hidden = !rot;
}

function paintZoom() {
    const v = waveform.view, span = v.to - v.from;
    $('#zoom').textContent = (span > 0 && doc.duration > 0 ? Math.max(1, doc.duration / span) : 1).toFixed(1) + 'x';
    $('#zoom-region').disabled = !waveform.selection;
}

// --- controls ---------------------------------------------------------------------------

function browse() {
    const f = pickFile('Video or sound|webm;mkv;mp4;mov;ogg;opus;mp3;wav;flac;m4a');
    if (f) inspect(f.replace(/\\/g, '/'));
}
$('#open').addEventListener('click', browse);
$('#empty-open').addEventListener('click', browse);
$('#empty-sample').addEventListener('click', () => inspect(SAMPLE));

$('#play').addEventListener('click', () => player.toggle());
$('#step-back').addEventListener('click', () => player.step(-1));
$('#step-fwd').addEventListener('click', () => player.step(1));
const loop = toggleButton('#loop', { onChange: (on) => { player.loop = on; } });
$('#rate').addEventListener('change', () => { player.rate = parseFloat($('#rate').value) || 1; });
const mute = toggleButton('#mute', { labels: ['Mute', 'Unmute'], onChange: (on) => { player.muted = on; } });
bindControl('#volume', { onChange: (v) => { player.volume = v; if (v > 0) mute.on = false; } });

$('#zoom-in').addEventListener('click', () => waveform.zoom(1.5));
$('#zoom-out').addEventListener('click', () => waveform.zoom(1 / 1.5));
$('#zoom-fit').addEventListener('click', () => waveform.fit());
/** Read the marked part alone: full bucket and thumbnail resolution over just that span. */
function zoomRegion() {
    const sel = waveform.selection;
    return sel ? runAnalysis(sel) : Promise.resolve(false);
}
$('#zoom-region').addEventListener('click', zoomRegion);

params('#analysis-params', opts, {
    buckets: { type: 'number', min: 64, max: 8192, step: 64, label: 'sound steps' },
    count: { type: 'number', min: 4, max: 64, step: 4, label: 'pictures' },
    height: { type: 'number', min: 24, max: 240, step: 8, label: 'picture height' },
});
$('#reanalyze').addEventListener('click', () => runAnalysis(partOnly() ? doc.span : {}));
$('#reset-span').addEventListener('click', () => runAnalysis({}));

window.addEventListener('keydown', (e) => {
    const tag = e.target && e.target.tagName;
    if (!doc.path || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.key === ' ') { e.preventDefault(); player.toggle(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); player.seek(player.time - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); player.seek(player.time + 1); }
    else if (e.key === 'Home') { e.preventDefault(); player.seek(0); }
    else if (e.key === 'Escape') waveform.fit();
});

const zone = $('#drop-zone'), dropOverlay = $('#drop-overlay');
zone.addEventListener('dragover', (e) => { e.preventDefault(); dropOverlay.classList.add('show'); });
zone.addEventListener('dragleave', (e) => { e.preventDefault(); dropOverlay.classList.remove('show'); });
zone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropOverlay.classList.remove('show');
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    const p = f ? (f.path || f.name || '').replace(/\\/g, '/') : '';
    if (p) inspect(p);
});
window.addEventListener('resize', () => { waveform.render(); filmstrip.render(); });

// --- go ------------------------------------------------------------------------------------

showParts();

/** Handles for tests. */
export const inspector = {
    waveform, filmstrip, player, analyzer, doc, opts, loop, mute,
    inspect, runAnalysis, zoomRegion, audioMeta, videoMeta,
    get status() { return app.status; },
};
