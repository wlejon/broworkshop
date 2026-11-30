// Input Lab — the microphone panel: broaudio's chunkFrames tap via bro.mic.
//
// bro.mic.start({ chunkFrames, targetRate, agc, onChunk }) registers a broaudio
// mic tap. broaudio owns the resampler + AGC + fixed-size chunk slicing; we get
// exactly one onChunk per chunkFrames samples at targetRate. At 16 kHz / 160
// frames that is one chunk every 10 ms, a steady 100 chunks/sec. Each chunk's
// peak draws one column of the scrolling scope, so the cadence is visible.
//
// The tap opens on Start, not at boot: an input dashboard should not grab the
// microphone just by launching. Headless: with no audio device,
// start({ live: false }) opens no device and a script drives the same tap
// with bro.mic.feed() (tests/test_mic.js).

import { ids } from "/lib/kit/dom.js";
import { stats } from "/lib/kit/ui.js";
import { peakScope } from "/lib/kit/audio-ui.js";

export const CHUNK_FRAMES = 160;     // 10 ms at 16 kHz
export const TARGET_RATE = 16000;

/** Live state, read by the test. */
export const mic = {
    running: false,
    live: true,
    chunks: 0,          // onChunk calls since the last start
    lastPeak: 0,
    scope: null,
    start: null, stop: null,
};

let el = null, readouts = null, status = null;

export function initMicPanel(statusLine) {
    status = statusLine;
    el = ids('micToggle', 'micAgc', 'micCfg');
    readouts = stats('#micStats');
    mic.scope = peakScope('#micScope');
    el.micCfg.textContent = (TARGET_RATE / 1000) + ' kHz · ' + CHUNK_FRAMES + ' frames/chunk · ' +
        (CHUNK_FRAMES / TARGET_RATE * 1000) + ' ms cadence';

    /** Open the tap. live: false opens no device (feed it with bro.mic.feed). */
    mic.start = (opts) => {
        if (mic.running) mic.stop();
        mic.live = !(opts && opts.live === false);
        mic.chunks = 0;
        try {
            bro.mic.start({
                chunkFrames: CHUNK_FRAMES, targetRate: TARGET_RATE, agc: el.micAgc.checked, live: mic.live,
                onChunk: (c) => { mic.chunks++; mic.lastPeak = c.peak; mic.scope.push(c.peak); },
            });
        } catch (e) {
            status.error('mic: ' + (e.message || e));
            return false;
        }
        mic.running = true;
        el.micToggle.textContent = 'Stop';
        el.micToggle.classList.add('active');
        status.ok(mic.live ? 'mic capturing' : 'mic tap open (fed, no device)');
        return true;
    };

    mic.stop = () => {
        if (!mic.running) return;
        bro.mic.stop();
        mic.running = false;
        el.micToggle.textContent = 'Start';
        el.micToggle.classList.remove('active');
        status.set('mic stopped');
    };

    el.micToggle.addEventListener('click', () => (mic.running ? mic.stop() : mic.start({ live: mic.live })));
    // AGC is a start option: reopen the tap with the new setting.
    el.micAgc.addEventListener('change', () => { if (mic.running) mic.start({ live: mic.live }); });
}

/** Per frame: the scope, and the tap's own counters. */
export function tickMicPanel() {
    mic.scope.draw();
    if (!mic.running) return;
    const s = bro.mic.stats();
    if (s) {
        readouts.set({
            chunkCount: s.chunkCount, chunkFrames: s.chunkFrames,
            rollingPeak: s.rollingPeak.toFixed(3), dropped: s.dropped,
        });
    }
}
