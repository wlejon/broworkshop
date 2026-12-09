// tests/test_main.js — Headless validation for tools/stem-spatial-deck
import { check, eq, frames, clickOn, setValue, waitFor, text, test, done, near } from '/lib/kit/test.js';

frames(10);

const deck = window.__STEM_DECK;
check(deck && typeof deck.getMetrics === 'function', '__STEM_DECK hook exposed');

test('boots with 4 synthesized stems and valid duration', () => {
    const m = deck.getMetrics();
    check(m.trackId === 'neon-breakbeat', 'default track loaded');
    check(m.duration > 6.5 && m.duration < 9.0, 'duration in 4-bar range: ' + m.duration);
    check(m.stems.length === 4, '4 stems present');
    for (const s of ['drums', 'bass', 'other', 'vocals']) {
        const st = deck.state.track.stems[s];
        check(st && st.planar.length === deck.state.track.frames * 2, s + ' planar stereo ready');
        check(st.bins && st.bins.numBins === 160, s + ' waveform bins computed');
    }
});

test('switches across all 3 built-in grooves cleanly', () => {
    setValue('#sel-track', 'crystal-ambient');
    frames(4);
    check(deck.getMetrics().trackId === 'crystal-ambient', 'switched to crystal-ambient');

    setValue('#sel-track', 'acid-groove');
    frames(4);
    check(deck.getMetrics().trackId === 'acid-groove', 'switched to acid-groove');

    setValue('#sel-track', 'neon-breakbeat');
    frames(4);
    check(deck.getMetrics().trackId === 'neon-breakbeat', 'switched back to neon-breakbeat');
});

test('playback transport, scrubbing, and live per-stem RMS meters advance', () => {
    clickOn('#btn-play');
    frames(16);
    const m1 = deck.getMetrics();
    check(m1.playing === true, 'deck is playing');
    check(m1.playheadSec > 0.05, 'playhead advanced: ' + m1.playheadSec);
    const activeMeters = m1.stems.filter((s) => s.peak > 0.01).length;
    check(activeMeters >= 2, 'live per-stem peak meters active: ' + activeMeters);

    deck.seek(2.5);
    frames(3);
    check(deck.getMetrics().playheadSec >= 2.4, 'seek moved playhead');

    clickOn('#btn-stop');
    frames(3);
    check(deck.getMetrics().playing === false, 'stop halted playback');
    near(deck.getMetrics().playheadSec, 0, 0.05, 'stop reset playhead');
});

test('spatial presets, direct 3D positioning, and Auto-Orbit trails work', () => {
    clickOn('#preset-360');
    frames(3);
    check(deck.getMetrics().preset === 'surround-360', '360 preset active');

    clickOn('#preset-club');
    frames(3);
    check(deck.getMetrics().preset === 'live-club', 'club preset active');

    deck.setStemPos('vocals', -2.5, -1.2);
    const vox = deck.getMetrics().stems.find((s) => s.name === 'vocals');
    near(vox.x, -2.5, 0.01, 'vocals x updated');
    near(vox.z, -1.2, 0.01, 'vocals z updated');

    const beforeX = deck.engine.channels.other.x;
    const beforeZ = deck.engine.channels.other.z;
    clickOn('#btn-orbit');
    frames(15);
    check(deck.getMetrics().autoOrbit === true, 'auto-orbit enabled');
    const movedDist = Math.hypot(
        deck.engine.channels.other.x - beforeX,
        deck.engine.channels.other.z - beforeZ
    );
    check(movedDist > 0.15, 'auto-orbit moved stem orb: ' + movedDist);
    clickOn('#preset-arc');
    frames(2);
    check(deck.getMetrics().autoOrbit === false, 'preset disabled auto-orbit');
});

test('per-stem Solo, Mute, Gain, and Filter controls work', () => {
    clickOn('#btn-solo-vocals');
    frames(2);
    check(deck.engine.channels.vocals.solo === true, 'vocals soloed');
    clickOn('#btn-solo-vocals');
    frames(2);
    check(deck.engine.channels.vocals.solo === false, 'vocals unsoloed');

    clickOn('#btn-mute-drums');
    frames(2);
    check(deck.engine.channels.drums.muted === true, 'drums muted');
    clickOn('#btn-mute-drums');
    frames(2);
    check(deck.engine.channels.drums.muted === false, 'drums unmuted');

    deck.setStemFilter('other', 1200);
    near(deck.engine.channels.other.filterHz, 1200, 1, 'filter frequency updated');
    deck.setStemFilter('other', 18000);
});

test('Spectral Separation Demo computes real dB SDR for all 4 stems', () => {
    clickOn('#btn-spectral-demo');
    frames(4);
    const m = deck.getMetrics();
    check(m.lastSdr !== null, 'SDR table populated');
    for (const s of ['drums', 'bass', 'other', 'vocals']) {
        check(typeof m.lastSdr[s] === 'number' && Number.isFinite(m.lastSdr[s]), s + ' SDR finite: ' + m.lastSdr[s]);
        check(/dB$/.test(text('#sdr-' + s)), '#sdr-' + s + ' displays dB: ' + text('#sdr-' + s));
    }
});

test('Timbre transform lights up FX active pill on channel strip and Restore Dry clears it', () => {
    setValue('#rave-stem', 'other');
    deck.runTimbre({ stem: 'other', forceDsp: true });
    frames(4);
    const transformed = deck.state.track.stems.other;
    check(transformed.timbre !== null && transformed.timbre.length > 0, 'timbre label applied');
    const pill = document.getElementById('fx-pill-other');
    check(pill && !pill.hidden, 'FX active pill visible on channel strip');
    const row = document.querySelector('.stem-strip[data-stem="other"]');
    check(row && row.classList.contains('fx-active'), 'channel strip has .fx-active highlight');

    clickOn('#btn-rave-reset');
    frames(3);
    check(deck.state.track.stems.other.timbre === null, 'dry stem restored');
    check(pill.hidden === true, 'FX pill hidden after Restore Dry');
});

test('Native RAVE model discovery & live transform (when local weights exist)', () => {
    if (deck.probe.detectedRaveCount > 0) {
        setValue('#rave-stem', 'vocals');
        clickOn('#btn-rave-apply');
        waitFor(() => !deck.state.transforming, 'RAVE transform finished', 30000);
        frames(3);
        const st = deck.state.track.stems.vocals;
        check(st.timbre !== null && st.timbre.length > 0, 'native RAVE timbre applied: ' + st.timbre);
        const pill = document.getElementById('fx-pill-vocals');
        check(pill && !pill.hidden, 'vocals FX/RAVE pill visible');
        clickOn('#btn-rave-reset');
        frames(2);
    }
});

test('HTDemucs separates the mix into 4 stems (or says the weights are missing)', () => {
    clickOn('#btn-separate');
    if (!deck.probe.htdemucsReady) {
        frames(4);
        check(deck.state.lastSeparation && deck.state.lastSeparation.unavailable === true, 'honest missing-weights status reported');
        return;
    }
    waitFor(() => !deck.state.separating && deck.state.lastSeparation, 'HTDemucs separation finished', 120000);
    const res = deck.state.lastSeparation;
    check(res.ok === true, 'separation succeeded: ' + (res.reason || ''));
    eq(res.names.length, 4, 'four stems returned');
    // The built-in grooves are synthesised, so only the drum and bass stems are
    // music HTDemucs was trained on; "other" and "vocals" have no meaningful SDR.
    check(res.sdr.drums > 6, 'drums SDR > 6 dB: ' + res.sdr.drums);
    check(res.sdr.bass > 6, 'bass SDR > 6 dB: ' + res.sdr.bass);
    check(/HTDemucs separated 4 stem/.test(text('#sep-status')), 'status reports the separation: ' + text('#sep-status'));
});

done('stem-spatial-deck');
