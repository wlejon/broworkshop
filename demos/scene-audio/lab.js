// Sounds Around You: 3D sound driven entirely by the scene graph.
//
// bro can attach a broaudio playback to a scene node (node.attachAudioEmitter)
// and bind the audio listener to the active camera
// (scene.bindAudioListenerToCamera). Between them a moving sound in a 3D world
// costs zero per-frame audio code: the engine reads the node's world
// transform after tweens and animations, pushes position into the source,
// derives velocity by finite difference for Doppler, and does the same for the
// camera on the listener side. Nothing here calls setPlaybackSpatialPosition.
// (demos/spatial-audio is the other half: synth voices positioned by hand.)
//
//   audio_sources.js  every synthesized clip, plus the async Ogg decode
//   scene_setup.js    the stage and four moving sources, each a mesh node with
//                     an attached emitter and a drawn motion path
//   doppler.js        a jet flyby with how much higher or lower it sounds
//   mixer.js          a bus and a row for each sound
//   streaming.js      a 96 s Ogg played off disk, with its ring stats
//   midi.js           twelve notes in a ring around the listener, struck by
//                     button, key or MIDI controller
//
// Once a sound is attached to a node its SOURCE stops mattering: a synthesized
// buffer, a file decoded in the background, a file streamed off disk and a
// note struck on a keyboard are all the same playbackId to the emitter sync.
//
// This module owns the camera, listener binding, music and the frame loop, and
// exports the handles tests/test_smoke.js asserts on. main.js only imports it.

import { boot } from "/lib/kit/app.js";
import { h, $ } from "/lib/kit/dom.js";
import { readout, segmented, toggleButton } from "/lib/kit/ui.js";
import { transport } from "/lib/kit/audio-ui.js";
import { sceneViewport, Camera } from "/lib/kit/viewport3d.js";
import { buildClips, loadOggClipAsync } from "/app/audio_sources.js";
import { buildEnvironment, buildSources, tickSources, setPathsVisible } from "/app/scene_setup.js";
import {
    buildMixer, busId, routeSources, bindMixerHud, drawMeters,
    setBusSolo, clearSolo, anySoloed, mixerState,
} from "/app/mixer.js";
import {
    buildDoppler, bindDopplerHud, tickDoppler, drawDoppler, startFlyby,
    stopFlyby, setDopplerFactor, setDopplerPathVisible, dopplerState,
} from "/app/doppler.js";
import {
    buildStreaming, bindStreamingHud, drawStreamStats, seekStream,
    streamPositionSeconds, setStreamGain, setStreamPlaying, streamState,
} from "/app/streaming.js";
import {
    buildMidiPads, buildMidiInput, bindMidiHud, tickMidi, drawMidi,
    triggerNote, openPort, closePort, scanPorts, setRingRadius, midiState,
} from "/app/midi.js";

const app = boot();

// Framed from outside and above the pillar ring (radius 26): the car's
// 18-unit orbit, the bee's 2.6-unit one and the bird's overhead figure of
// eight are all in shot, so the relative scale of the three distances you
// are hearing reads.
const vp = sceneViewport('#stage', {
    orbit: { target: [0, 3, 0], dist: 52, fov: 52, near: 0.1, far: 400 },
    controls: { minDist: 3 },
});
const { scene, cam, canvas } = vp;
Camera.orbitLook(cam, 0, 42);   // pitch down to a three-quarter view

const ctx = new AudioContext();
// Five spatial sources plus music stack up unpredictably as the camera
// moves; a clipped mix would be blamed on the spatializer.
ctx.masterGain = 0.9;
ctx.setLimiterEnabled(true);
ctx.setLimiterThreshold(-1.0);
// A little room reverb makes distance readable: without early reflections a
// quiet source and a distant one sound identical.
ctx.setReverbEnabled(true);
ctx.setReverbRoomSize(0.55);
ctx.setReverbDamping(0.4);
ctx.setReverbMix(0.14);

const clips = buildClips(ctx);
const env = buildEnvironment(scene);
buildMixer(ctx);
const sources = buildSources(scene, ctx, clips);
routeSources(ctx, sources);
buildDoppler(scene, ctx, clips, busId('jet'));
buildStreaming(ctx, busId('music'));
buildMidiPads(scene, ctx, clips, busId('notes'));
buildMidiInput(ctx);

export const state = {
    listenerBound: true,
    showPaths: true,
    /** Tests set this false to freeze app-driven motion and move nodes themselves. */
    autoTick: true,
    /** Which music plays: 'ram' or 'stream'. */
    transport: 'ram',
};

// --- Where you listen from ----------------------------------------------------
//
// Bound, the engine pushes camera position, orientation and velocity into the
// listener every frame and this app has no listener code at all. Unbound, the
// listener stays at the marker in the middle: looking around stops changing
// the mix while the picture keeps moving.

export const STATIC_LISTENER = { pos: [0, 1.5, 0], fwd: [0, 0, -1], up: [0, 1, 0] };
const listenFrom = segmented('#listenFrom', { camera: 'Where I look from', middle: 'The middle' }, {
    small: false, onChange: (v) => setListenerBound(v === 'camera'),
});

export function setListenerBound(on) {
    state.listenerBound = on;
    listenFrom.value = on ? 'camera' : 'middle';
    scene.bindAudioListenerToCamera(on);
    if (!on) {
        // Park the listener at the marker facing -Z, velocity zeroed so a stale
        // camera velocity cannot keep Dopplering.
        ctx.setListenerPosition(...STATIC_LISTENER.pos);
        ctx.setListenerOrientation(...STATIC_LISTENER.fwd, ...STATIC_LISTENER.up);
        ctx.setListenerVelocity(0, 0, 0);
    }
}
setListenerBound(true);

// --- Music --------------------------------------------------------------------
//
// Two pieces, one heard at a time, neither of them placed in space: a 24 s clip
// in memory and a 96 s file played off disk. One slider seeks either; the time
// is the engine's own seconds counter, never a JS timer, so a seek that
// silently failed would show as the slider snapping back.

const MUSIC_GAIN = { ram: 0.55, stream: 0.8 };
export const musicPlayback = ctx.playClip(clips.music.id, MUSIC_GAIN.ram, true);
ctx.setPlaybackBus(musicPlayback, busId('music'));
let ramPlaying = true;

const MUSIC = {
    ram: {
        duration: () => clips.music.seconds,
        position: () => ctx.getPlaybackPositionSeconds(musicPlayback),
        seek: (t) => ctx.seekPlayback(musicPlayback, Math.max(0, Math.min(clips.music.seconds, t))),
        setPlaying: (on) => { ramPlaying = on; ctx.setPlaybackPlaying(musicPlayback, on); },
        playing: () => ramPlaying,
    },
    stream: {
        duration: () => streamState.seconds,
        position: streamPositionSeconds,
        seek: seekStream,
        setPlaying: setStreamPlaying,
        playing: () => streamState.playing,
    },
};
const deck = transport({ toggle: '#musicToggle', seek: '#musicSeek', time: '#musicTime' }, MUSIC.ram);
const musicChoice = segmented('#transportSrc', { ram: 'Melody', stream: 'Ambience' }, {
    value: 'ram', onChange: (v) => setTransportSource(v),
});

/** Live position of the music heard, in seconds. */
export function transportPosition() { return MUSIC[state.transport].position(); }

/** Hear 'ram' or 'stream' (stream only when its file opened); the other falls silent. */
export function setTransportSource(which) {
    if (which === 'stream' && streamState.id < 0) {
        app.status.set('The ambience did not open: ' + streamState.error, 'err');
        which = 'ram';
    }
    state.transport = which;
    musicChoice.value = which;
    ctx.setPlaybackGain(musicPlayback, which === 'ram' ? MUSIC_GAIN.ram : 0);
    setStreamGain(which === 'stream' ? MUSIC_GAIN.stream : 0);
    deck.setSource(MUSIC[which]);
    return which;
}

/** Seek the music heard, clamped to its length. Returns the target. */
export function seekMusic(seconds) {
    if (state.transport === 'stream') return seekStream(seconds);
    const t = Math.max(0, Math.min(clips.music.seconds, seconds));
    ctx.seekPlayback(musicPlayback, t);
    return t;
}

// --- A file decoded in the background -----------------------------------------
//
// createClipFromFileAsync runs the Ogg decode and the resample to the engine
// rate on a background thread and resolves a promise; the frame loop never
// stops. The synchronous createClipFromFile would do it all on this thread.

export const oggState = { status: 'loading', clip: null, error: null, playback: -1 };
const chime = readout('#oggReadout', { state: 'File', length: 'Length', took: 'Opened in' });
chime.set('state', 'opening');

/** Resolves when the async load settles, so the test can await the real thing. */
export const oggReady = loadOggClipAsync(ctx).then((clip) => {
    oggState.status = 'ready';
    oggState.clip = clip;
    chime.set({ state: 'ready', length: clip.seconds.toFixed(1) + ' s', took: clip.ms.toFixed(0) + ' ms' });
    return clip;
}).catch((e) => {
    // Reported, not swallowed: the engine's rejection names the cause.
    oggState.status = 'error';
    oggState.error = e.message;
    chime.set('state', e.message);
    return null;
});

/** Play the decoded Ogg once through the music bus (the test measures that bus). */
export function auditionOgg(gain = 0.8) {
    if (oggState.status !== 'ready') return -1;
    if (oggState.playback >= 0) ctx.stopPlayback(oggState.playback);
    oggState.playback = ctx.playClip(oggState.clip.id, gain, false);
    ctx.setPlaybackBus(oggState.playback, busId('music'));
    return oggState.playback;
}

export function stopOgg() {
    if (oggState.playback >= 0) {
        ctx.stopPlayback(oggState.playback);
        oggState.playback = -1;
    }
}
$('#oggPlay').addEventListener('click', () => auditionOgg());

// --- Panels and keys ----------------------------------------------------------

bindMixerHud(ctx);
bindDopplerHud(ctx);
bindStreamingHud();
bindMidiHud(app.status);

const more = $('#more');
toggleButton('#details', { onChange: (on) => { more.hidden = !on; } });

// Each moving thing can be held still: the honest way to check that a sound
// you placed by ear really was where you thought. The machine never moves.
for (const s of sources) {
    if (s.key === 'machine') continue;
    const box = h('input', { type: 'checkbox', checked: true, onchange: () => { s.moving = box.checked; } });
    $('#moving').appendChild(h('label.k-field', null, box, ' ' + s.label));
}
$('#showPaths').addEventListener('change', (e) => {
    state.showPaths = e.target.checked;
    setPathsVisible(sources, state.showPaths);
    setDopplerPathVisible(state.showPaths);
});

// F flies the jet, L changes where you listen from. The bottom key row is a
// twelve-key octave of notes, through the same triggerNote a controller calls.
const KEY_ROW = 'zsxdcvgbhnjm';
document.addEventListener('keydown', (ev) => {
    if (ev.repeat || ev.ctrlKey || ev.altKey || ev.metaKey) return;
    if (ev.target && /^(SELECT|TEXTAREA)$/.test(ev.target.tagName)) return;
    const key = ev.key.toLowerCase();
    if (key === 'f') { ev.preventDefault(); startFlyby(); return; }
    if (key === 'l') { ev.preventDefault(); setListenerBound(!state.listenerBound); return; }
    const k = KEY_ROW.indexOf(key);
    if (k >= 0) { ev.preventDefault(); triggerNote(60 + k, 0.9); }
});

// --- Frame loop ---------------------------------------------------------------
//
// Everything spatial is node motion. The only per-frame audio calls are READS
// (the Doppler ratio, bus meters, music position). No position, no velocity,
// no listener: the engine owns all three.

const you = readout('#youReadout', { at: 'At', facing: 'Facing', delay: 'Sound delay' });
// The device buffer over the device rate, taken when the output opened: a lower
// bound, and exactly 0 with no device.
you.set('delay', ctx.outputLatency > 0 ? (ctx.outputLatency * 1000).toFixed(1) + ' ms' : 'no speakers');
let slow = 0;

vp.onFrame((dt) => {
    if (state.autoTick) {
        tickSources(sources, dt);
        tickDoppler(dt);
    }
    // processEvents() is a poll: a frame that skips it is a frame where a note
    // never arrives, and the notes must keep fading even while the test has
    // frozen the scene.
    tickMidi(dt);

    // The jet's curve gets every frame (its value is the shape of a fast
    // transient); the readouts refresh at a readable rate.
    drawDoppler();
    if ((slow++ % 5) !== 0) return;
    drawMeters();
    drawMidi();
    deck.update();
    if (more.hidden) return;
    drawStreamStats();
    const view = Camera.orbitViewOpts(cam, canvas);
    const p = state.listenerBound ? view.position : STATIC_LISTENER.pos;
    const t = view.target || [0, 0, 0];
    const f = state.listenerBound ? normalize([t[0] - p[0], t[1] - p[1], t[2] - p[2]]) : STATIC_LISTENER.fwd;
    you.set({ at: fmt3(p), facing: fmt3(f) });
});

function normalize(v) {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
}
function fmt3(v) {
    return v[0].toFixed(1) + ', ' + v[1].toFixed(1) + ', ' + v[2].toFixed(1);
}

export {
    scene, ctx, cam, canvas, clips, sources, env,
    mixerState, dopplerState,
    busId, setBusSolo, clearSolo, anySoloed,
    startFlyby, stopFlyby, setDopplerFactor, tickDoppler,
    tickSources, setPathsVisible,
    streamState, seekStream, streamPositionSeconds, setStreamPlaying,
    midiState, triggerNote, openPort, closePort, scanPorts, setRingRadius, tickMidi,
};
