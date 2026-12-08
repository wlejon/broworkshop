// The Now Playing bar: one transport for whichever stream is on air, shown on
// every tab, so what is playing never depends on where you are in the app.
//
// "Home" is the engine of the tab you are on (Live Map -> Live Flow, Song
// Radio -> Song Radio; the Crate keeps the last one). The bar shows the
// stream that is playing, or home's standby when none is; its big button
// stops home when home is playing, hands over to home when the other one is,
// and starts home otherwise.

import { $ } from "/lib/kit/dom.js";
import { PROGRAM_RATE } from "./player.js";

const fmtClock = (sec) => {
    const s = Math.max(0, Math.floor(sec));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};

const MODE_NAME = { flow: 'Live Map', songs: 'Song Radio' };

function setText(el, val) {
    const s = String(val == null ? '' : val);
    if (el && el.textContent !== s) el.textContent = s;
}
function setClass(el, cls) {
    if (el && el.className !== cls) el.className = cls;
}
function setWidth(el, pct) {
    const w = Math.max(0, Math.min(100, pct)).toFixed(1) + '%';
    if (el && el.style.width !== w) el.style.width = w;
}

/**
 * deps: { songRadio, endlessRadio, workspace(), loaded(), separatorReady(),
 *         play(mode), stop(mode), togglePause(), replayPrevious(), skip(), save(), pin() }
 * save() and pin() act on the stream on air (source()).
 */
export function createNowPlaying(deps) {
    const el = {};
    for (const id of ['play', 'pause', 'prev', 'skip', 'state', 'mode', 'eta', 'title', 'sub', 'prog', 'prog-gen',
        'prog-play', 'time', 'note', 'len', 'keep', 'save', 'stems', 'clip-30', 'pin', 'more', 'restyle']) {
        el[id] = $('#np-' + id);
    }
    let lastHome = 'flow';

    function home() {
        const ws = deps.workspace();
        if (ws === 'flow' || ws === 'songs') lastHome = ws;
        return lastHome;
    }
    function running(mode) {
        return mode === 'flow' ? deps.endlessRadio.running : deps.songRadio.running;
    }
    /** The stream on air, else home. */
    function source() {
        if (deps.endlessRadio.running) return 'flow';
        if (deps.songRadio.running) return 'songs';
        return home();
    }

    function renderPlayButton(h, snapStopping) {
        const other = h === 'flow' ? 'songs' : 'flow';
        const b = el.play;
        if (running(h)) {
            setClass(b, 'np-play stop');
            setText(b, snapStopping ? '…' : '■');
            b.title = 'Stop ' + MODE_NAME[h];
            b.disabled = !!snapStopping;
        } else if (running(other)) {
            setClass(b, 'np-play switch');
            setText(b, '▶');
            b.title = 'Switch to ' + MODE_NAME[h];
            b.disabled = false;
        } else {
            setClass(b, 'np-play');
            setText(b, '▶');
            b.title = h === 'flow' ? 'Play Live (Space)' : 'Tune In (Space)';
            b.disabled = !deps.loaded();
        }
    }

    function renderFlow(loaded) {
        const snap = deps.endlessRadio.snapshot();
        const morphing = !!(snap.plannedEta || snap.steeringPending);
        setText(el.state, !snap.running ? (loaded ? 'STANDBY' : 'OFF') : (snap.paused ? 'PAUSED' : 'LIVE'));
        setClass(el.state, 'state-chip ' + (!snap.running ? '' : (snap.paused ? 'paused' : 'live')));
        setText(el.title, snap.running ? (snap.currentTag || 'Live Flow') : (loaded ? 'Click the map to play' : 'Loading YuE2…'));
        setText(el.sub, snap.running
            ? (snap.plannedEta
                ? 'Morphing → ' + snap.plannedEta.tag + ' in ' + snap.etaRemaining.toFixed(1) + 's'
                : (snap.steeringPending ? 'Preparing → ' + snap.steeringPending.tag + '…' : 'Endless · drag spots any time to morph'))
            : 'One continuous piece that follows the map');
        el.eta.hidden = !(snap.running && morphing);
        if (snap.plannedEta) setText(el.eta, '→ ' + Math.ceil(snap.etaRemaining) + 's');
        else if (snap.steeringPending) setText(el.eta, 'queuing…');

        el.prog.classList.add('morph');
        let pct = 0;
        if (snap.running && snap.plannedEta && snap.etaTotal > 0) pct = Math.max(5, (1 - snap.etaRemaining / snap.etaTotal) * 100);
        else if (snap.running && snap.steeringPending) pct = 15 + 20 * (0.5 + 0.5 * Math.sin(performance.now() * 0.008));
        setWidth(el['prog-play'], pct);
        setWidth(el['prog-gen'], 0);

        setText(el.time, fmtClock(snap.playhead / PROGRAM_RATE));
        setText(el.len, '');
        setText(el.note, snap.running ? 'buffer ' + snap.aheadSeconds.toFixed(1) + 's' : '');

        el.pause.disabled = !snap.running;
        setText(el.pause, snap.paused ? '▶' : '❚❚');
        el.prev.hidden = true;
        el.skip.hidden = true;

        el.keep.hidden = true;
        el.stems.hidden = true;
        el.more.hidden = true;
        el.restyle.hidden = true;
        el['clip-30'].hidden = false;
        el['clip-30'].disabled = !snap.running;
        setText(el.save, '♥ 60s');
        el.save.title = 'Save the last 60 s to the Crate (S)';
        el.save.disabled = !snap.running;
        el.pin.disabled = !snap.running || !snap.hasTokens;
        return snap.stopping;
    }

    function renderSongs(loaded) {
        const snap = deps.songRadio.snapshot();
        const air = snap.airRow;
        const isPreview = !!(air && air.preview && !snap.airKept);
        el.eta.hidden = !(snap.running && snap.retuning);
        setText(el.eta, 'new spot…');
        el.prog.classList.remove('morph');

        if (!snap.running) {
            setText(el.state, loaded ? 'STANDBY' : 'OFF AIR');
            setClass(el.state, 'state-chip');
            setText(el.title, loaded ? 'Ready to tune in' : 'Loading YuE2…');
            setText(el.sub, 'Whole tracks, each built from your map point');
            setText(el.time, '0:00');
            setText(el.len, '');
            setText(el.note, '');
            setWidth(el['prog-play'], 0);
            setWidth(el['prog-gen'], 0);
        } else if (air) {
            setText(el.state, snap.paused ? 'PAUSED' : (isPreview ? 'PREVIEW' : 'ON AIR'));
            setClass(el.state, 'state-chip ' + (snap.paused ? 'paused' : 'live'));
            setText(el.title, (snap.airConcept && snap.airConcept.title) || air.tag || ('Track #' + air.index));
            setText(el.sub, snap.airTags || '');
            const playedSec = Math.max(0, (snap.playhead - air.start) / PROGRAM_RATE);
            const genSec = air.decodedFrames / 25;
            const totSec = air.preview
                ? air.previewFrames / 25
                : (air.semanticDone ? air.semanticFrames / 25 : Math.max(genSec, air.estimateFrames / 25, 1));
            setText(el.time, fmtClock(playedSec));
            setText(el.len, (air.semanticDone || air.preview ? '' : '~') + fmtClock(totSec));
            setWidth(el['prog-play'], (playedSec / Math.max(1, totSec)) * 100);
            setWidth(el['prog-gen'], (genSec / Math.max(1, totSec)) * 100);
            const saveLabel = snap.airSave
                ? (snap.airSave.state === 'saved' ? 'saved ✓' : snap.airSave.state === 'waiting' ? 'saving…' : 'save failed')
                : '';
            setText(el.note, [isPreview ? 'preview' : '', saveLabel].filter(Boolean).join(' · '));
            if (snap.skipWait) {
                const w = snap.skipWait, n = w.next;
                const nTot = n ? (n.preview ? n.previewFrames : Math.max(n.estimateFrames, 1)) : 0;
                // Tokens come first, so they show progress before any audio decodes.
                const pct = n && nTot ? Math.min(99, Math.round((Math.max(n.semanticFrames, n.decodedFrames) / nTot) * 100)) : 0;
                setText(el.state, 'SKIPPING');
                setClass(el.state, 'state-chip wait');
                setText(el.sub, 'Next: ' + ((w.concept && w.concept.title) || 'building…') +
                    ' · still generating' + (n ? ' ' + pct + '%' : '') + ' · plays the moment it is ready');
            }
        } else {
            setText(el.state, 'TUNING');
            setClass(el.state, 'state-chip paused');
            setText(el.title, 'Building the first track…');
            setText(el.sub, snap.retuning ? 'New map point' : 'First audio in a few seconds');
            setText(el.note, '');
        }

        const onAir = snap.running && snap.onAir >= 0;
        el.pause.disabled = !snap.running;
        setText(el.pause, snap.paused ? '▶' : '❚❚');
        el.prev.hidden = false;
        el.skip.hidden = false;
        el.prev.disabled = !snap.running || !snap.played.length;
        el.skip.disabled = !snap.running || snap.stopping;
        el.skip.classList.toggle('waiting', !!snap.skipWait);
        el.skip.title = snap.skipWait ? 'Waiting for the next track to finish building' : 'Next track (N)';

        el['clip-30'].hidden = true;
        el.keep.hidden = !isPreview;
        el.stems.hidden = false;
        el.more.hidden = false;
        el.restyle.hidden = false;
        setText(el.save, '♥ Save');
        el.save.title = 'Save this track as a 24-bit WAV (S)';
        el.save.disabled = !onAir || (snap.airSave && snap.airSave.state === 'waiting');
        el.stems.disabled = el.save.disabled || !deps.separatorReady();
        el.pin.disabled = !onAir;
        el.more.disabled = !onAir;
        el.restyle.disabled = !onAir;
        return snap.stopping;
    }

    function render() {
        const loaded = deps.loaded();
        const src = source();
        setText(el.mode, MODE_NAME[src]);
        const stopping = src === 'flow' ? renderFlow(loaded) : renderSongs(loaded);
        renderPlayButton(home(), stopping && src === home());
    }

    function bind() {
        el.play.addEventListener('click', () => {
            const h = home();
            if (running(h)) deps.stop(h);
            else deps.play(h);
        });
        el.pause.addEventListener('click', () => deps.togglePause());
        el.prev.addEventListener('click', () => deps.replayPrevious());
        el.skip.addEventListener('click', () => deps.skip());
        el.keep.addEventListener('click', () => deps.songRadio.keep());
        el.save.addEventListener('click', () => deps.save());
        el.stems.addEventListener('click', () => deps.songRadio.save(deps.songRadio.onAir, true));
        el['clip-30'].addEventListener('click', () => deps.endlessRadio.saveClip(30));
        el.pin.addEventListener('click', () => deps.pin());
        el.more.addEventListener('click', () => deps.songRadio.moreLikeThis());
        el.restyle.addEventListener('click', () => deps.songRadio.restyleCurrent());
    }

    return { render, bind, source, home };
}
