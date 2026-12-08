// reference_ab.js — the granite stone heard two ways in the scene: its game
// voices (the stone's and the concrete pedestal's), or the physics reference
// (bro.ear.reference: Thornton contact, the sphere's exact modes and
// radiation) played at each of its contacts.
//
// The reference is rendered for single impacts over a ladder of impact
// speeds when the mode is switched on. Each physics step the tracked stones'
// vertical velocity is read; a sharp upward change is a contact, and the clip
// nearest its approach speed plays at the contact point, scaled to the exact
// speed. It goes through most of what the world voices go through: the
// impacts bus, the same distance law, air, propagation delay and reverb send,
// but not the scene's early reflections, which are per world voice. The game's
// stone and pedestal voices are silenced meanwhile (materials with their
// loudness at -120 dB), so only the reference is heard from those bodies.

import { lab, onStep } from "/app/lab.js";

// The stone and what it lands on, as dropMaterial('stone') makes them.
const SPEC = { material: 'stone', floor: 'concrete', radius: 0.34, mass: 14, duration: 0.6 };
// Impact speeds rendered, m/s: a factor of 1.25 apart.
const SPEEDS = Array.from({ length: 18 }, (_, k) => 0.25 * Math.pow(1.25, k));
// Pressure of the reference (Pa at 1 m) to engine units, matched by ear
// measurement in the live scene from the default camera: the reference's
// 2.11 m drop at the median loudness of the game's (about -47 LUFS there;
// the game's own drop varies by about 10 dB from one drop to the next).
const REF_GAIN = 2.15e-3;
// How far a pressure grows with impact speed between two rendered speeds.
const SPEED_EXPONENT = 1.2;

const state = {
    mode: 'game',
    clips: null,           // per SPEEDS entry: engine clip id
    tracked: new Map(),    // body id -> last vertical velocity
    silent: false,
    log: [],               // recent contacts heard: {speed, clipSpeed}
};

function ensureSilentMaterials() {
    if (state.silent) return;
    bro.audio.registerMaterial('stone_ref_silent', { base: 'stone', loudnessDb: -120 });
    bro.audio.registerMaterial('concrete_ref_silent', { base: 'concrete', loudnessDb: -120 });
    state.silent = true;
}

function renderBank() {
    if (state.clips) return;
    state.clips = SPEEDS.map((v) => {
        const r = bro.ear.reference({ ...SPEC, speed: v });
        return lab.ctx.createClip(r.pressure.samples, 1, r.pressure.sampleRate);
    });
}

function applyMaterials() {
    const ref = state.mode === 'reference';
    const ped = lab.arena && lab.arena.pedestalBodies ? lab.arena.pedestalBodies.concrete : undefined;
    if (ped !== undefined) bro.audio.setBodyMaterial(lab.world, ped, ref ? 'concrete_ref_silent' : 'concrete');
    for (const id of state.tracked.keys()) {
        if (lab.world.hasBody(id)) bro.audio.setBodyMaterial(lab.world, id, ref ? 'stone_ref_silent' : 'stone');
    }
}

// 'game' or 'reference'. Switching to the reference renders its clips the
// first time (a few seconds).
export function setSoundMode(mode) {
    state.mode = mode === 'reference' ? 'reference' : 'game';
    if (state.mode === 'reference') {
        ensureSilentMaterials();
        renderBank();
    }
    applyMaterials();
}

export function soundMode() { return state.mode; }

// Follows a stone made by dropMaterial('stone').
export function track(bodyId) {
    state.tracked.set(bodyId, 0);
    if (state.mode === 'reference') bro.audio.setBodyMaterial(lab.world, bodyId, 'stone_ref_silent');
}

export function recentContacts() { return state.log; }

function play(speed, position) {
    let k = 0;
    for (let i = 1; i < SPEEDS.length; ++i) {
        if (Math.abs(Math.log(SPEEDS[i] / speed)) < Math.abs(Math.log(SPEEDS[k] / speed))) k = i;
    }
    const ctx = lab.ctx;
    const gain = REF_GAIN * Math.pow(speed / SPEEDS[k], SPEED_EXPONENT);
    const pb = ctx.playClipAt(state.clips[k], ctx.currentTime + 0.02, gain, false);
    if (pb <= 0) return;
    ctx.setPlaybackSpatialEnabled(pb, true);
    ctx.setPlaybackSpatialPosition(pb, position[0], position[1], position[2]);
    ctx.setPlaybackSpatialRefDistance(pb, 2.0);
    ctx.setPlaybackSpatialRolloff(pb, 1.0);
    ctx.setPlaybackSpatialAirAbsorption(pb, true);
    ctx.setPlaybackSpatialPropagationDelay(pb, true);
    const st = bro.audio.stats();
    if (st.buses.impacts > 0) ctx.setPlaybackBus(pb, st.buses.impacts);
    if (st.buses.reverb > 0) ctx.setPlaybackSend(pb, st.buses.reverb, bro.audio.acousticsStats().reverbSend);
    state.log.push({ speed, clipSpeed: SPEEDS[k] });
    if (state.log.length > 16) state.log.shift();
}

onStep((h) => {
    if (!lab.world) return;
    // Reset Arena rebuilds the world and its pedestals: give the new ones their voices.
    if (lab.arena !== state.arena) {
        state.arena = lab.arena;
        if (state.mode === 'reference') applyMaterials();
    }
    for (const [id, vyPrev] of state.tracked) {
        if (!lab.world.hasBody(id)) { state.tracked.delete(id); continue; }
        const vy = lab.world.velocity(id)[1];
        state.tracked.set(id, vy);
        // A contact turns a fall around within the step; gravity alone changes vy by g h.
        const approach = -vyPrev;
        if (state.mode !== 'reference' || !state.clips || approach < 0.2) continue;
        if (vy - vyPrev > 0.5 * approach + 9.81 * h) {
            const p = lab.world.pose(id);
            play(approach, [p[0], p[1] - SPEC.radius, p[2]]);
        }
    }
});
